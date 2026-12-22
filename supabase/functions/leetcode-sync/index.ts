// SkillTrack: pull public LeetCode stats + recent accepted problems into the database.
// POST {}                      -> sync every trainer with a LeetCode username (used by the schedule)
// POST { user_id: "…" }        -> sync one trainer ("Sync" button)
// POST { user_ids: ["…", …] }  -> sync several trainers ("Sync everyone" button for leads)
// Who may call it: the schedule (with the secret kept in private.settings), or a signed-in user
// (Clerk token): anyone for themselves, group leads for their members, admins for everyone but other admins.
// Only public LeetCode data is read, and each person is synced at most once every 2 minutes.
// LeetCode's public API returns only the last 20 accepted solutions, so the schedule runs often.
import postgres from 'npm:postgres@3.4.5'
import { createLocalJWKSet, jwtVerify } from 'npm:jose@5.9.6'

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 })
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function leetcode(query: string, variables: Record<string, unknown>) {
  const res = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Referer: 'https://leetcode.com',
      'User-Agent': 'Mozilla/5.0 (SkillTrack team tracker)',
    },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`LeetCode answered ${res.status}`)
  const body = await res.json()
  if (body.errors?.length) throw new Error(body.errors[0].message)
  return body.data
}

const PROFILE_Q = `query p($username: String!) {
  matchedUser(username: $username) { submitStatsGlobal { acSubmissionNum { difficulty count } } }
  recentAcSubmissionList(username: $username, limit: 20) { title titleSlug timestamp }
}`
const QUESTION_Q = `query q($titleSlug: String!) { question(titleSlug: $titleSlug) { difficulty topicTags { name } } }`

// ---------- who is calling ----------
const CLERK_ISSUER = 'https://cuddly-glowworm-2300.clerk.accounts.dev'
// Clerk's public signing keys, refreshed every 10 minutes (or sooner if a token uses an unknown key)
let keys: { at: number; set: ReturnType<typeof createLocalJWKSet> } | null = null
async function clerkKeys(force = false) {
  if (!keys || force || Date.now() - keys.at > 600_000) {
    const res = await fetch(`${CLERK_ISSUER}/.well-known/jwks.json`)
    if (!res.ok) throw new Error('Could not load Clerk keys')
    keys = { at: Date.now(), set: createLocalJWKSet(await res.json()) }
  }
  return keys.set
}
let cachedSecret: string | null = null
async function scheduleSecret() {
  if (cachedSecret) return cachedSecret
  const r = await sql`select value from private.settings where key = 'sync_secret'`
  cachedSecret = r[0]?.value ?? null
  return cachedSecret
}
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
type Caller = { kind: 'schedule' } | { kind: 'user'; id: string; admin: boolean }
async function whoIsCalling(req: Request): Promise<Caller | null> {
  const secret = req.headers.get('x-sync-secret')
  if (secret) {
    const real = await scheduleSecret()
    return real && sameText(secret, real) ? { kind: 'schedule' } : null
  }
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  try {
    let payload
    try { payload = (await jwtVerify(token, await clerkKeys(), { issuer: CLERK_ISSUER })).payload }
    catch (e) {
      if ((e as { code?: string })?.code !== 'ERR_JWKS_NO_MATCHING_KEY') throw e
      payload = (await jwtVerify(token, await clerkKeys(true), { issuer: CLERK_ISSUER })).payload  // Clerk rotated its keys
    }
    if (!payload.sub) return null
    const me = await sql`select id, role from public.profiles where id = ${payload.sub}`
    if (!me[0]) return null
    return { kind: 'user', id: me[0].id, admin: me[0].role === 'admin' }
  } catch {
    return null
  }
}
// The people (of those asked for) this user may sync: themselves, members of groups they lead,
// or (for admins) anyone except other admins, whose progress is private
async function allowedIds(caller: { id: string; admin: boolean }, ids: string[]) {
  if (caller.admin) {
    const rows = await sql`select id from public.profiles where id = any(${ids}) and (id = ${caller.id} or role <> 'admin')`
    return rows.map((r: { id: string }) => r.id)
  }
  const rows = await sql`
    select p.id from public.profiles p
    where p.id = any(${ids})
      and (p.id = ${caller.id}
           or (p.role <> 'admin'
               and exists (select 1 from public.group_members l join public.group_members m on m.group_id = l.group_id
                           where l.user_id = ${caller.id} and l.is_lead and m.user_id = p.id)))`
  return rows.map((r: { id: string }) => r.id)
}

const istDate = (unixSeconds: number) => new Date((unixSeconds + 19800) * 1000).toISOString().slice(0, 10)

// Difficulty and topics for a problem: reuse what we already stored, otherwise ask LeetCode once
const questionCache = new Map<string, { difficulty: string | null; tags: string[] | null }>()
async function questionInfo(slug: string) {
  if (questionCache.has(slug)) return questionCache.get(slug)!
  const known = await sql`select difficulty, tags from public.leetcode_solves
                          where problem_slug = ${slug} and difficulty is not null and tags is not null limit 1`
  let info = known[0] ? { difficulty: known[0].difficulty, tags: known[0].tags } : null
  if (!info) {
    try {
      const q = (await leetcode(QUESTION_Q, { titleSlug: slug })).question
      info = { difficulty: q?.difficulty ?? null, tags: q ? (q.topicTags ?? []).map((t: { name: string }) => t.name) : null }
    } catch { info = { difficulty: null, tags: null } }
  }
  questionCache.set(slug, info)
  return info
}

async function syncOne(p: { id: string; leetcode_username: string }) {
  const data = await leetcode(PROFILE_Q, { username: p.leetcode_username })
  if (!data.matchedUser) throw new Error(`LeetCode user "${p.leetcode_username}" not found`)

  const counts: Record<string, number> = {}
  for (const r of data.matchedUser.submitStatsGlobal.acSubmissionNum) counts[r.difficulty] = r.count

  const recent: { title: string; titleSlug: string; timestamp: string }[] = data.recentAcSubmissionList ?? []
  let added = 0
  for (const s of recent) {
    const day = istDate(Number(s.timestamp))
    const { difficulty, tags } = await questionInfo(s.titleSlug)
    const r = await sql`
      insert into public.leetcode_solves (user_id, problem_slug, title, difficulty, solved_on, source, tags)
      values (${p.id}, ${s.titleSlug}, ${s.title}, ${difficulty}, ${day}, 'sync', ${tags})
      on conflict (user_id, problem_slug, solved_on) do update
        set difficulty = coalesce(leetcode_solves.difficulty, excluded.difficulty),
            tags = coalesce(leetcode_solves.tags, excluded.tags)
      returning (xmax = 0) as inserted`
    if (r[0]?.inserted) added++
  }

  await sql`
    insert into public.leetcode_stats (user_id, easy, medium, hard, synced_at, last_attempt_at, sync_error)
    values (${p.id}, ${counts.Easy ?? 0}, ${counts.Medium ?? 0}, ${counts.Hard ?? 0}, now(), now(), null)
    on conflict (user_id) do update set easy = excluded.easy, medium = excluded.medium, hard = excluded.hard,
      synced_at = now(), last_attempt_at = now(), sync_error = null`
  return { user: p.leetcode_username, ok: true, added }
}

async function recordFailure(id: string, error: string) {
  await sql`
    insert into public.leetcode_stats (user_id, synced_at, last_attempt_at, sync_error)
    values (${id}, null, now(), ${error.slice(0, 300)})
    on conflict (user_id) do update set last_attempt_at = now(), sync_error = excluded.sync_error`
}

// Older problems were saved before topics were collected: fill a few in on each run
async function backfillTopics(limit = 25) {
  const slugs = await sql`select distinct problem_slug from public.leetcode_solves where tags is null limit ${limit}`
  let filled = 0
  for (const { problem_slug } of slugs) {
    const { difficulty, tags } = await questionInfo(problem_slug)
    if (!tags) continue
    await sql`update public.leetcode_solves set tags = ${tags}, difficulty = coalesce(difficulty, ${difficulty})
              where problem_slug = ${problem_slug} and tags is null`
    filled++
    await sleep(250)
  }
  return filled
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const caller = await whoIsCalling(req)
    if (!caller) return json({ error: 'Sign in to sync with LeetCode.' }, 401)
    const body = await req.json().catch(() => ({}))
    const one: string | undefined = typeof body?.user_id === 'string' ? body.user_id : undefined
    const many: string[] | null = Array.isArray(body?.user_ids) ? body.user_ids.filter((x: unknown) => typeof x === 'string').slice(0, 200) : null
    let ids = one ? [one] : many
    if (caller.kind === 'user') {
      if (!ids) {
        if (!caller.admin) return json({ error: 'Only admins can sync everyone at once.' }, 403)
        // everyone except other admins, whose progress is private
        ids = (await sql`select id from public.profiles where leetcode_username is not null and (role <> 'admin' or id = ${caller.id})`)
          .map((r: { id: string }) => r.id)
      } else {
        const allowed = await allowedIds(caller, ids)
        if (one && allowed.length === 0) return json({ error: 'You can only sync yourself or people in your groups.' }, 403)
        ids = allowed
      }
    }
    const people = ids
      ? await sql`select p.id, p.leetcode_username from public.profiles p
                  left join public.leetcode_stats s on s.user_id = p.id
                  where p.id = any(${ids}) and p.leetcode_username is not null
                    and (s.last_attempt_at is null or s.last_attempt_at < now() - interval '2 minutes')`
      : await sql`select p.id, p.leetcode_username from public.profiles p
                  left join public.leetcode_stats s on s.user_id = p.id
                  where p.leetcode_username is not null
                    and (s.last_attempt_at is null or s.last_attempt_at < now() - interval '2 minutes')`

    if (one && people.length === 0) return json({ message: 'Already up to date (synced in the last 2 minutes).' })

    const results = []
    for (const p of people) {
      try { results.push(await syncOne(p as any)) }
      catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        await recordFailure(p.id, error).catch(() => {})
        results.push({ user: p.leetcode_username, ok: false, error })
      }
      await sleep(400)
    }
    const filled = caller.kind === 'schedule' ? await backfillTopics().catch(() => 0) : 0

    const ok = results.filter((r: any) => r.ok)
    const newProblems = ok.reduce((s: number, r: any) => s + (r.added || 0), 0)
    const first = results[0] as any
    const message = one
      ? first?.ok ? `Synced with LeetCode${first.added ? ` · ${first.added} new problem${first.added === 1 ? '' : 's'}` : ''}.` : `Sync failed: ${first?.error}`
      : results.length === 0
        ? 'Everyone was synced in the last 2 minutes.'
        : `Synced ${ok.length} of ${results.length} trainer${results.length === 1 ? '' : 's'}${newProblems ? ` · ${newProblems} new problem${newProblems === 1 ? '' : 's'}` : ''}.`
    return json({ message, results, topics_filled: filled })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
