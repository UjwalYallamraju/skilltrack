// Pure functions that turn raw rows into LeetCode numbers. No React, no network.
import { addDays, daysBetween, istDay, isWeekend, todayIST } from './dates'

export const QUIET_WEEKDAYS = 3 // flag someone after this many working days with no problems
export const STALE_SYNC_HOURS = 6

export function mondayOf(iso) {
  const dow = (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7
  return addDays(iso, -dow)
}
export function relDay(iso, today = todayIST()) {
  if (!iso) return 'never'
  const n = daysBetween(iso, today)
  if (n <= 0) return 'today'
  if (n === 1) return 'yesterday'
  if (n < 7) return `${n} days ago`
  if (n < 14) return 'last week'
  if (n < 60) return `${Math.floor(n / 7)} weeks ago`
  return `${Math.floor(n / 30)} months ago`
}
export const isHard = (difficulty) => difficulty === 'Medium' || difficulty === 'Hard'
export const targetLabel = (p) => (p.daily_target > 0 ? `${p.daily_target}/day${p.min_medium > 0 ? ` · ${Math.min(p.min_medium, p.daily_target)} Medium+` : ''}` : 'No target')

// Which people does this user look after? Admins are never tracked.
export function scopeIds(profile, data) {
  const { people, groups } = data
  const admins = new Set(people.filter((p) => p.role === 'admin').map((p) => p.id))
  if (profile.role === 'admin') return new Set(people.filter((p) => !admins.has(p.id)).map((p) => p.id))
  const led = groups.filter((g) => g.members.some((m) => m.user_id === profile.id && m.is_lead))
  return new Set(led.flatMap((g) => g.members.map((m) => m.user_id)).filter((id) => id !== profile.id && !admins.has(id)))
}
// People who share a group with me (what a trainer sees), including me
export function teammateIds(profile, data) {
  const mine = data.groups.filter((g) => g.members.some((m) => m.user_id === profile.id))
  const admins = new Set(data.people.filter((p) => p.role === 'admin').map((p) => p.id))
  return new Set([profile.id, ...mine.flatMap((g) => g.members.map((m) => m.user_id))].filter((id) => !admins.has(id)))
}
export function groupsOf(userId, groups) {
  return groups.filter((g) => g.members.some((m) => m.user_id === userId))
}

// Tracking starts on the day someone joined SkillTrack or their first synced problem,
// whichever is earlier (LeetCode history synced on sign-up counts too).
export function trackingStart(p, firstSolve) {
  const joined = istDay(p.created_at)
  return firstSolve && firstSolve < joined ? firstSolve : joined
}

// Index raw rows once per render
export function buildIndex(data, today = todayIST()) {
  const byDay = new Map() // `${user}|${day}` -> { n, harder }
  const lastSolve = new Map()
  const firstSolve = new Map()
  for (const s of data.solves) {
    const k = `${s.user_id}|${s.solved_on}`
    const v = byDay.get(k) || byDay.set(k, { n: 0, harder: 0 }).get(k)
    v.n++
    if (isHard(s.difficulty)) v.harder++
    if (!lastSolve.has(s.user_id) || s.solved_on > lastSolve.get(s.user_id)) lastSolve.set(s.user_id, s.solved_on)
    if (!firstSolve.has(s.user_id) || s.solved_on < firstSolve.get(s.user_id)) firstSolve.set(s.user_id, s.solved_on)
  }
  const leave = new Map((data.leave || []).map((l) => [`${l.user_id}|${l.day}`, l]))
  const holidays = new Map((data.holidays || []).map((h) => [h.day, h]))
  const lcBy = new Map(data.lc.map((r) => [r.user_id, r]))
  const personBy = new Map(data.people.map((p) => [p.id, p]))
  const idx = {
    today, personBy, lcBy,
    solved: (u, d) => byDay.get(`${u}|${d}`)?.n || 0,
    harder: (u, d) => byDay.get(`${u}|${d}`)?.harder || 0,
    lastSolve: (u) => lastSolve.get(u) || null,
    startOf: (p) => trackingStart(p, firstSolve.get(p.id)),
    holiday: (d) => holidays.get(d) || null,
    leave: (u, d) => leave.get(`${u}|${d}`) || null,
  }
  // A working day for this person: a weekday that's not a holiday or their leave
  idx.workday = (u, d) => !isWeekend(d) && !idx.holiday(d) && !idx.leave(u, d)
  idx.offReason = (u, d) => (isWeekend(d) ? 'weekend' : idx.holiday(d) ? `holiday: ${idx.holiday(d).name}` : idx.leave(u, d) ? 'on leave' : null)
  // Target met: enough problems, and enough of them Medium or Hard
  idx.met = (p, d) => p.daily_target > 0 && idx.solved(p.id, d) >= p.daily_target && idx.harder(p.id, d) >= Math.min(p.min_medium || 0, p.daily_target)
  idx.prevWorkday = (u, d) => { let x = addDays(d, -1); for (let i = 0; i < 60 && !idx.workday(u, x); i++) x = addDays(x, -1); return x }
  return idx
}

export function personStats(p, idx) {
  const { today } = idx
  const joined = idx.startOf(p)
  const lc = idx.lcBy.get(p.id)
  const lastActive = idx.lastSolve(p.id)
  let quiet = 0
  for (let d = addDays(lastActive || joined, 1); d < today; d = addDays(d, 1)) if (idx.workday(p.id, d)) quiet++
  const prevDay = idx.prevWorkday(p.id, today)
  const last7 = Array.from({ length: 7 }, (_, i) => { const day = addDays(today, i - 6); return { day, n: idx.solved(p.id, day), off: idx.offReason(p.id, day) } })
  const syncedAt = lc?.synced_at || null
  const syncStale = !!p.leetcode_username && (!!lc?.sync_error || !syncedAt || (Date.now() - new Date(syncedAt).getTime()) / 3.6e6 > STALE_SYNC_HOURS)
  return {
    joined, lastActive, quiet,
    target: p.daily_target,
    minMedium: Math.min(p.min_medium || 0, p.daily_target || 0),
    today: idx.solved(p.id, today),
    todayHarder: idx.harder(p.id, today),
    todayMet: idx.met(p, today),
    todayOff: idx.offReason(p.id, today),
    yesterdayDay: prevDay,
    yesterday: idx.solved(p.id, prevDay),
    missedYesterday: p.daily_target > 0 && joined <= prevDay && !idx.met(p, prevDay),
    streak: lc?.streak ?? 0,
    totalSolved: lc?.total ?? 0,
    last7,
    week: last7.reduce((s, x) => s + x.n, 0),
    syncedAt, syncError: lc?.sync_error || null, syncStale,
  }
}

// Share of (person × working day) slots on target between from..to (inclusive)
export function consistency(list, from, to, idx) {
  let slots = 0, met = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const p of list) {
      if (p.daily_target <= 0 || d < idx.startOf(p) || !idx.workday(p.id, d)) continue
      slots++
      if (idx.met(p, d)) met++
    }
  }
  return { slots, met, pct: slots ? (100 * met) / slots : null }
}

// Last Monday–Friday at a glance, for leads
export function lastWeekSummary(ids, idx, data) {
  const from = addDays(mondayOf(idx.today), -7)
  const to = addDays(from, 4)
  const list = [...ids].map((id) => idx.personBy.get(id)).filter(Boolean)
  const rows = list.map((p) => {
    const c = consistency([p], from, to, idx)
    const solved = data.solves.filter((s) => s.user_id === p.id && s.solved_on >= from && s.solved_on <= addDays(to, 2)).length
    let leaveDays = 0
    for (let d = from; d <= to; d = addDays(d, 1)) if (idx.leave(p.id, d)) leaveDays++
    return { p, c, solved, leaveDays }
  })
  const team = consistency(list, from, to, idx)
  return {
    from, to,
    solved: rows.reduce((s, r) => s + r.solved, 0),
    pct: team.pct,
    hitAll: rows.filter((r) => r.c.slots > 0 && r.c.met === r.c.slots).sort((a, b) => b.solved - a.solved),
    missed: rows.filter((r) => r.c.slots > 0 && r.c.met < r.c.slots && r.solved > 0).sort((a, b) => a.c.pct - b.c.pct),
    quiet: rows.filter((r) => r.solved === 0 && r.c.slots > 0),
    notLinked: list.filter((p) => !p.leetcode_username),
    onLeave: rows.filter((r) => r.leaveDays > 0),
  }
}

const STREAK_MILESTONES = [5, 10, 20, 30, 50, 75, 100, 150, 200]
const TOTAL_MILESTONES = [50, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000]
// This week's top solvers and anyone who passed a milestone
export function leaderboard(ids, idx, data) {
  const from = mondayOf(idx.today)
  const list = [...ids].map((id) => idx.personBy.get(id)).filter(Boolean)
  const week = list.map((p) => {
    const mine = data.solves.filter((s) => s.user_id === p.id && s.solved_on >= from)
    return { p, n: mine.length, harder: mine.filter((s) => isHard(s.difficulty)).length }
  }).filter((r) => r.n > 0).sort((a, b) => b.n - a.n || b.harder - a.harder || (a.p.full_name || '').localeCompare(b.p.full_name || ''))
  const milestones = []
  for (const p of list) {
    const lc = idx.lcBy.get(p.id)
    if (!lc) continue
    if (STREAK_MILESTONES.includes(lc.streak)) milestones.push({ key: `s-${p.id}`, p, text: `${lc.streak}-day streak` })
    const weekCount = data.solves.filter((s) => s.user_id === p.id && s.solved_on >= from).length
    const passed = TOTAL_MILESTONES.filter((m) => lc.total >= m && lc.total - weekCount < m).pop()
    if (passed) milestones.push({ key: `t-${p.id}`, p, text: `passed ${passed} problems solved` })
  }
  return { from, top: week.slice(0, 5), milestones }
}

// Topics a person has practised in the synced history, and common ones they haven't
export const CORE_TOPICS = ['Array', 'String', 'Hash Table', 'Two Pointers', 'Sliding Window', 'Binary Search', 'Stack', 'Linked List',
  'Tree', 'Graph', 'Heap (Priority Queue)', 'Greedy', 'Dynamic Programming', 'Backtracking', 'Sorting', 'Bit Manipulation']
export function topicStats(personId, solves) {
  const counts = new Map()
  let tagged = 0, untagged = 0
  const seen = new Set()
  for (const s of solves) {
    if (s.user_id !== personId || seen.has(s.problem_slug)) continue
    seen.add(s.problem_slug)
    if (!s.tags) { untagged++; continue }
    tagged++
    for (const t of s.tags) counts.set(t, (counts.get(t) || 0) + 1)
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const gaps = CORE_TOPICS.filter((t) => !counts.has(t))
  return { top, gaps, tagged, untagged }
}

// Is the LeetCode sync working? It runs every 30 minutes, so nothing new for 2 hours means it has stopped.
export const SYNC_DOWN_HOURS = 2
export function syncHealth(lcRows, people, now = Date.now()) {
  const tracked = new Set(people.filter((p) => p.role !== 'admin' && p.leetcode_username).map((p) => p.id))
  const rows = lcRows.filter((r) => tracked.has(r.user_id))
  const hoursSince = (t) => (t ? (now - new Date(t).getTime()) / 3.6e6 : Infinity)
  const last = rows.map((r) => r.synced_at).filter(Boolean).sort().pop() || null
  const failing = rows.filter((r) => r.sync_error)
  const stale = rows.filter((r) => !r.sync_error && hoursSince(r.synced_at) > STALE_SYNC_HOURS)
  let level = 'ok'
  if (tracked.size > 0 && (hoursSince(last) > SYNC_DOWN_HOURS || failing.length >= Math.max(2, tracked.size / 2))) level = 'down'
  else if (failing.length || stale.length) level = 'some'
  return { level, linked: tracked.size, lastSuccess: last, failing, stale, hoursSinceLast: hoursSince(last) }
}
