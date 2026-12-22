import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowUp, Download, RefreshCw, Search, TriangleAlert, Users } from 'lucide-react'
import { useMe } from '../lib/me'
import { useTeamData } from '../lib/queries'
import { buildIndex, groupsOf, lastWeekSummary, leaderboard, personStats, relDay, scopeIds, syncHealth, targetLabel, teammateIds } from '../lib/insights'
import { fmtDateTime } from '../lib/dates'
import { Link } from 'react-router-dom'
import { download, syncMany, toCsv } from '../lib/data'
import { useRefresh } from '../lib/queries'
import { LastWeekCard, LeaderboardCard } from '../components/summary'
import { todayIST } from '../lib/dates'
import { StreakPill, WeekBars } from '../components/leetcode'
import { PersonLink } from '../components/people'
import { Button, EmptyState, ErrorNote, PageHeader, PageSkeleton, useFeedback } from '../components/ui'

const COLS = [
  { id: 'name', label: 'Trainer', sort: (r) => (r.p.full_name || '').toLowerCase() },
  { id: 'today', label: 'Today', sort: (r) => (r.s.target ? r.s.today / r.s.target : -1), num: true },
  { id: 'streak', label: 'Streak', sort: (r) => r.s.streak, num: true },
  { id: 'week', label: 'Last 7 days', sort: (r) => r.s.week, num: true },
  { id: 'total', label: 'Total solved', sort: (r) => r.s.totalSolved, num: true },
  { id: 'active', label: 'Last solved', sort: (r) => r.s.lastActive || '' },
]

export default function Team() {
  const me = useMe()
  const nav = useNavigate()
  const { data, error } = useTeamData()
  const [q, setQ] = useState('')
  const [groupId, setGroupId] = useState('all')
  const [sort, setSort] = useState({ id: 'today', dir: -1 })
  const [syncing, setSyncing] = useState(false)
  const { toast } = useFeedback()
  const refresh = useRefresh()

  const view = useMemo(() => {
    if (!data) return null
    const idx = buildIndex(data)
    // Managers see the people they look after; trainers see teammates in their groups (RLS already limits rows)
    const ids = me.isManager ? scopeIds(me.profile, data) : teammateIds(me.profile, data)
    const groups = me.isAdmin ? data.groups : data.groups.filter((g) => g.members.some((m) => m.user_id === me.profile.id))
    const rows = data.people.filter((p) => ids.has(p.id) || (!me.isManager && p.id === me.profile.id)).map((p) => {
      const s = personStats(p, idx)
      return { p, s, groups: groupsOf(p.id, data.groups) }
    })
    const board = data.settings?.show_leaderboard === false ? null : leaderboard(ids, idx, data)
    const health = me.isManager ? syncHealth(data.lc, data.people.filter((p) => ids.has(p.id))) : null
    return { health, rows, groups, board, week: me.isManager && ids.size ? lastWeekSummary(ids, idx, data) : null }
  }, [data, me])

  if (error) return <ErrorNote error={error} />
  if (!view) return <PageSkeleton />

  const needle = q.trim().toLowerCase()
  const col = COLS.find((c) => c.id === sort.id)
  const rows = view.rows
    .filter((r) => groupId === 'all' || r.groups.some((g) => g.id === groupId))
    .filter((r) => !needle || `${r.p.full_name} ${r.p.email} ${r.p.leetcode_username || ''}`.toLowerCase().includes(needle))
    .sort((a, b) => { const x = col.sort(a), y = col.sort(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })

  async function syncEveryone() {
    const ids = view.rows.filter((r) => r.p.leetcode_username).map((r) => r.p.id)
    if (!ids.length) return toast('No one here has linked LeetCode yet', 'bad')
    setSyncing(true)
    try { const r = await syncMany(ids); toast(r?.message || 'Synced'); await refresh('solves', 'lcSummary') }
    catch (e) { toast(e.message, 'bad') } finally { setSyncing(false) }
  }
  function exportCsv() {
    download(`team-${todayIST()}.csv`, toCsv(rows, [
      { label: 'Name', get: (r) => r.p.full_name }, { label: 'Email', get: (r) => r.p.email },
      { label: 'Groups', get: (r) => r.groups.map((g) => g.name).join('; ') }, { label: 'LeetCode', get: (r) => r.p.leetcode_username || '' },
      { label: 'Daily target', get: (r) => r.s.target }, { label: 'Medium+ per day', get: (r) => r.s.minMedium }, { label: 'Solved today', get: (r) => r.s.today }, { label: 'Streak', get: (r) => r.s.streak },
      { label: 'Last 7 days', get: (r) => r.s.week }, { label: 'Total solved', get: (r) => r.s.totalSolved },
      { label: 'Last solved', get: (r) => r.s.lastActive || '' },
      { label: 'Sync problem', get: (r) => (r.s.syncStale ? r.s.syncError || 'not synced recently' : '') },
    ]))
  }
  const th = (c) => (
    <th key={c.id} scope="col" aria-sort={sort.id === c.id ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}
      className={`px-4 py-2.5 text-xs font-semibold text-muted whitespace-nowrap ${c.num ? 'text-left' : 'text-left'}`}>
      <button className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer text-muted hover:text-ink font-semibold text-xs"
        onClick={() => setSort((s) => ({ id: c.id, dir: s.id === c.id ? -s.dir : c.num ? -1 : 1 }))}>
        {c.label}{sort.id === c.id && (sort.dir > 0 ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
      </button>
    </th>
  )

  return (
    <>
      <PageHeader title="Trainers" subtitle={me.isManager ? `LeetCode for the ${view.rows.length} people you look after` : 'LeetCode across your groups'}
        actions={<>
          {me.isManager && <Button variant="secondary" icon={RefreshCw} loading={syncing} onClick={syncEveryone}>Sync everyone</Button>}
          <Button variant="secondary" icon={Download} onClick={exportCsv}>Export CSV</Button>
        </>} />

      {view.health?.level === 'down' && (
        <div role="alert" className="mb-5 rounded-xl px-4 py-3 bg-bad-bg text-bad-fg text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
          <TriangleAlert size={16} aria-hidden className="flex-none" />
          <span className="flex-1 min-w-[240px]"><b>LeetCode sync isn't working.</b> {view.health.lastSuccess ? `Nothing has synced since ${fmtDateTime(view.health.lastSuccess)}, so today's numbers may be behind.` : 'Nothing has synced yet.'}</span>
          {me.isAdmin && <Link to="/settings/health" className="font-semibold text-bad-fg">See details</Link>}
        </div>
      )}
      {(view.week || view.board) && (
        <div className={`grid gap-5 mb-5 ${view.week && view.board ? 'lg:grid-cols-[3fr_2fr]' : ''}`}>
          {view.week && <LastWeekCard summary={view.week} />}
          {view.board && <LeaderboardCard board={view.board} />}
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        <label className="relative flex-1 min-w-[220px] max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <input className="input pl-9" placeholder="Search by name, email or LeetCode" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        </label>
        {view.groups.length > 1 && (
          <select className="input w-auto" value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Group">
            <option value="all">All groups</option>
            {view.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState icon={Users} title={view.rows.length ? 'No one matches' : 'No one here yet'}>
          {view.rows.length ? 'Try a different search or group.' : me.isManager ? 'Add trainers to the groups you lead.' : "You're not in a group yet. Ask your lead to add you."}
        </EmptyState></div>
      ) : <>
        {/* Desktop table */}
        <div className="card overflow-hidden hidden md:block">
          <table className="w-full border-collapse">
            <thead className="bg-canvas border-b border-line"><tr>{COLS.map(th)}</tr></thead>
            <tbody>
              {rows.map(({ p, s, groups }) => (
                <tr key={p.id} className="border-t border-line first:border-t-0 hover:bg-canvas cursor-pointer" onClick={(e) => { if (!e.target.closest('a')) nav(`/people/${encodeURIComponent(p.id)}`) }}>
                  <td className="px-4 py-3"><PersonLink person={p} sub={groups.map((g) => g.name).join(', ') || 'No group'} /></td>
                  <td className="px-4 py-3 text-sm tabular-nums">
                    {s.todayOff && s.todayOff !== 'weekend' && !s.today ? <span className="text-muted">{s.todayOff === 'on leave' ? 'On leave' : 'Holiday'}</span>
                      : s.target > 0 ? <span title={targetLabel(p)} className={s.todayMet ? 'text-ok-fg font-semibold' : ''}>{s.today}/{s.target}{s.minMedium > 0 && <span className="block text-[11px] font-normal text-muted">{s.todayHarder}/{s.minMedium} Medium+</span>}</span>
                      : <span className="text-faint">No target</span>}
                  </td>
                  <td className="px-4 py-3"><StreakPill streak={s.streak} /></td>
                  <td className="px-4 py-3"><div className="flex items-center gap-2"><WeekBars days={s.last7} target={s.target} /><span className="text-xs text-muted tabular-nums">{s.week}</span></div></td>
                  <td className="px-4 py-3 text-sm tabular-nums">{s.totalSolved}</td>
                  <td className="px-4 py-3 text-sm text-muted whitespace-nowrap">{relDay(s.lastActive)}{!p.leetcode_username ? <span className="block text-xs text-warn-fg">LeetCode not linked</span>
                    : s.syncStale && <span className="flex items-center gap-1 text-xs text-warn-fg" title={s.syncError || ''}><TriangleAlert size={12} aria-hidden />{s.syncError ? 'Sync failing' : 'Not synced recently'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <ul className="md:hidden list-none p-0 m-0 flex flex-col gap-3">
          {rows.map(({ p, s, groups }) => (
            <li key={p.id} className="card p-4 flex flex-col gap-3">
              <div className="flex justify-between gap-3"><PersonLink person={p} sub={groups.map((g) => g.name).join(', ') || 'No group'} /><StreakPill streak={s.streak} /></div>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span>Today <b className={s.todayMet ? 'text-ok-fg' : ''}>{s.today}/{s.target}</b>{s.todayOff && s.todayOff !== 'weekend' && <span className="text-muted"> · {s.todayOff === 'on leave' ? 'on leave' : 'holiday'}</span>}</span>
                <WeekBars days={s.last7} target={s.target} />
                <span className="text-muted text-xs">{relDay(s.lastActive)}</span>
              </div>
            </li>
          ))}
        </ul>
      </>}
    </>
  )
}
