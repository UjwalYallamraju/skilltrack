import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Search, Table2 } from 'lucide-react'
import { useMe } from '../lib/me'
import { HISTORY_DAYS, useTeamData } from '../lib/queries'
import { buildIndex, consistency, groupsOf, scopeIds, targetLabel, teammateIds } from '../lib/insights'
import { download, toCsv } from '../lib/data'
import { addDays, daysBetween, fmtDate, isWeekend, todayIST, weekdayShort } from '../lib/dates'
import { Avatar, Button, EmptyState, ErrorNote, PageHeader, PageSkeleton, Segmented } from '../components/ui'

const mondayOf = (iso) => addDays(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7))
const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '15', label: 'Last 15 days' },
  { value: 'week', label: 'This week' },
  { value: 'lastweek', label: 'Last week' },
  { value: 'month', label: 'This month' },
  { value: 'lastmonth', label: 'Last month' },
  { value: 'custom', label: 'Custom' },
]
function rangeOf(key, today, custom) {
  switch (key) {
    case '7': return [addDays(today, -6), today]
    case '15': return [addDays(today, -14), today]
    case 'week': return [mondayOf(today), today]
    case 'lastweek': { const m = addDays(mondayOf(today), -7); return [m, addDays(m, 6)] }
    case 'month': return [today.slice(0, 8) + '01', today]
    case 'lastmonth': { const first = today.slice(0, 8) + '01'; const end = addDays(first, -1); return [end.slice(0, 8) + '01', end] }
    default: return [custom.from, custom.to]
  }
}

// Colour of one day's cell: green when the target was met, amber when short on a working day
function tone(p, d, n, idx, start) {
  if (d < start) return 'text-faint'
  const off = idx.offReason(p.id, d)
  if (n > 0 && idx.met(p, d)) return 'bg-ok-bg text-ok-fg font-semibold'
  if (off) return n > 0 ? 'bg-soft text-ink' : 'text-faint'
  if (p.daily_target > 0 && d < idx.today) return n > 0 ? 'bg-warn-bg text-warn-fg font-semibold' : 'bg-bad-bg text-bad-fg'
  return n > 0 ? 'bg-soft text-ink font-semibold' : 'text-muted'
}

export default function Daily() {
  const me = useMe()
  const { data, error } = useTeamData()
  const today = todayIST()
  const earliest = addDays(today, -(HISTORY_DAYS - 1))
  const [range, setRange] = useState('15')
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today })
  const [groupId, setGroupId] = useState('all')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('total')
  const scroller = useRef(null)

  const [from0, to] = rangeOf(range, today, custom)
  const from = from0 < earliest ? earliest : from0
  const end = to < today ? to : addDays(today, -1) // on-target % leaves out today, still in progress
  const days = useMemo(() => {
    const out = []
    for (let d = from; d <= to && out.length < 120; d = addDays(d, 1)) out.push(d)
    return out
  }, [from, to])

  const view = useMemo(() => {
    if (!data) return null
    const idx = buildIndex(data)
    const ids = me.isManager ? scopeIds(me.profile, data) : teammateIds(me.profile, data)
    const groups = me.isAdmin ? data.groups : data.groups.filter((g) => g.members.some((m) => m.user_id === me.profile.id))
    const people = data.people.filter((p) => ids.has(p.id))
    return { idx, groups, people }
  }, [data, me])

  // open scrolled to the newest days on narrow screens
  useEffect(() => { const el = scroller.current; if (el) el.scrollLeft = el.scrollWidth }, [from, to, !!view])

  if (error) return <ErrorNote error={error} />
  if (!view) return <PageSkeleton />
  const { idx, groups } = view

  const needle = q.trim().toLowerCase()
  const people = view.people
    .filter((p) => groupId === 'all' || groupsOf(p.id, data.groups).some((g) => g.id === groupId))
    .filter((p) => !needle || `${p.full_name} ${p.email} ${p.leetcode_username || ''}`.toLowerCase().includes(needle))
  const rows = people.map((p) => {
    const counts = days.map((d) => idx.solved(p.id, d))
    const c = consistency([p], from, end, idx)
    return { p, counts, total: counts.reduce((s, n) => s + n, 0), activeDays: counts.filter((n) => n > 0).length, c, start: idx.startOf(p) }
  }).sort((a, b) => sort === 'name' ? (a.p.full_name || '').localeCompare(b.p.full_name || '') : sort === 'target' ? (b.c.pct ?? -1) - (a.c.pct ?? -1) || b.total - a.total : b.total - a.total || (a.p.full_name || '').localeCompare(b.p.full_name || ''))
  const dayTotals = days.map((_, i) => rows.reduce((s, r) => s + r.counts[i], 0))
  const grand = dayTotals.reduce((s, n) => s + n, 0)
  const pct = (v) => (v == null ? '—' : `${Math.round(v)}%`)

  function exportCsv() {
    download(`leetcode-daily-${from}-to-${to}.csv`, toCsv(rows, [
      { label: 'Trainer', get: (r) => r.p.full_name || r.p.email },
      { label: 'Email', get: (r) => r.p.email },
      { label: 'Daily target', get: (r) => targetLabel(r.p) },
      ...days.map((d, i) => ({ label: d, get: (r) => (d < r.start ? '' : idx.offReason(r.p.id, d) && idx.offReason(r.p.id, d) !== 'weekend' && !r.counts[i] ? (idx.leave(r.p.id, d) ? 'Leave' : 'Holiday') : r.counts[i]) })),
      { label: 'Total', get: (r) => r.total },
      { label: 'Days with a solve', get: (r) => r.activeDays },
      { label: 'Working days on target', get: (r) => (r.c.slots ? `${r.c.met}/${r.c.slots}` : '') },
    ]))
  }

  const monthChange = (i) => i === 0 || days[i].slice(5, 7) !== days[i - 1].slice(5, 7)
  return (
    <>
      <PageHeader title="Daily table" subtitle={`Problems solved each day · ${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(to, { day: 'numeric', month: 'short', year: 'numeric' })} · ${days.length} day${days.length === 1 ? '' : 's'}`}
        actions={<Button variant="secondary" icon={Download} onClick={exportCsv}>Export CSV</Button>} />

      <div className="flex flex-col gap-3 mb-4 no-print">
        <div className="overflow-x-auto"><Segmented label="Date range" value={range} onChange={setRange} options={RANGES} /></div>
        <div className="flex flex-wrap gap-2 items-end">
          {range === 'custom' && <>
            <label className="label">From<input type="date" className="input w-auto" value={custom.from} min={earliest} max={custom.to} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
            <label className="label">To<input type="date" className="input w-auto" value={custom.to} min={custom.from} max={today} onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
          </>}
          <label className="relative flex-1 min-w-[200px] max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
            <input className="input pl-9" placeholder="Search trainers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search trainers" />
          </label>
          {groups.length > 1 && (
            <select className="input w-auto" value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Group">
              <option value="all">All groups</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          )}
          <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            <option value="total">Most problems first</option>
            <option value="target">Best on target first</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        {range === 'custom' && daysBetween(from, to) >= 120 && <p className="m-0 text-xs text-warn-fg">Showing the first 120 days of that range.</p>}
        {from0 < earliest && <p className="m-0 text-xs text-muted">History goes back to {fmtDate(earliest)}.</p>}
      </div>

      {rows.length === 0 ? (
        <div className="card"><EmptyState icon={Table2} title={view.people.length ? 'No one matches' : 'No one here yet'}>{view.people.length ? 'Try a different search or group.' : 'Trainers appear here once they are in your groups.'}</EmptyState></div>
      ) : (
        <div ref={scroller} className="card overflow-x-auto">
          <table className="border-collapse text-sm w-max min-w-full">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="sticky left-0 z-10 bg-white text-left text-xs text-muted font-semibold px-4 py-2 min-w-[190px]">Trainer</th>
                {days.map((d, i) => (
                  <th key={d} scope="col" className={`px-0.5 py-1.5 font-normal text-center min-w-[36px] ${isWeekend(d) ? 'bg-canvas' : ''} ${monthChange(i) && i > 0 ? 'border-l border-line' : ''}`}>
                    <div className="text-[10px] text-faint leading-tight">{monthChange(i) ? fmtDate(d, { month: 'short' }) : weekdayShort(d).slice(0, 2)}</div>
                    <div className={`text-xs leading-tight ${d === today ? 'text-accent font-semibold' : 'text-ink-2'}`}>{Number(d.slice(8, 10))}</div>
                    {idx.holiday(d) && <div className="text-[9px] text-muted leading-tight" title={idx.holiday(d).name}>Hol</div>}
                  </th>
                ))}
                <th scope="col" className="sticky right-0 z-10 bg-white text-right text-xs text-muted font-semibold px-3 py-2 border-l border-line whitespace-nowrap">Total</th>
                <th scope="col" className="text-right text-xs text-muted font-semibold px-4 py-2 whitespace-nowrap">On target</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.p.id} className="border-t border-line hover:bg-canvas">
                  <td className="sticky left-0 z-10 bg-white px-4 py-1.5">
                    <Link to={`/people/${encodeURIComponent(r.p.id)}`} className="flex items-center gap-2.5 no-underline text-ink min-w-0">
                      <Avatar name={r.p.full_name || r.p.email} size={26} />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold truncate max-w-[150px]">{r.p.full_name || r.p.email}</span>
                        <span className="block text-[11px] text-muted">{targetLabel(r.p)}</span>
                      </span>
                    </Link>
                  </td>
                  {days.map((d, i) => {
                    const n = r.counts[i]
                    const away = n === 0 && d >= r.start && (idx.leave(r.p.id, d) ? 'L' : idx.holiday(d) && !isWeekend(d) ? 'H' : null)
                    const off = idx.offReason(r.p.id, d)
                    return (
                      <td key={d} className={`p-0.5 text-center ${isWeekend(d) ? 'bg-canvas' : ''} ${monthChange(i) && i > 0 ? 'border-l border-line' : ''}`}>
                        <span title={`${r.p.full_name} · ${weekdayShort(d)} ${fmtDate(d)}: ${n} problem${n === 1 ? '' : 's'}${off ? ` (${off})` : ''}${d < r.start ? ' (before joining)' : ''}`}
                          className={`flex items-center justify-center h-7 rounded-md text-xs tabular-nums ${away ? 'text-muted border border-dashed border-edge' : tone(r.p, d, n, idx, r.start)}`}>
                          {away || (d < r.start ? '' : d > today ? '' : n)}
                        </span>
                      </td>
                    )
                  })}
                  <td className="sticky right-0 z-10 bg-white text-right px-3 font-semibold tabular-nums border-l border-line">{r.total}</td>
                  <td className="text-right px-4 tabular-nums whitespace-nowrap">{r.c.slots ? <><b>{pct(r.c.pct)}</b> <span className="text-xs text-muted">{r.c.met}/{r.c.slots}</span></> : <span className="text-faint">—</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-line">
                <td className="sticky left-0 z-10 bg-white px-4 py-2 text-xs font-semibold text-muted">All ({rows.length})</td>
                {dayTotals.map((n, i) => <td key={days[i]} className={`text-center text-xs font-semibold tabular-nums text-ink-2 ${isWeekend(days[i]) ? 'bg-canvas' : ''} ${monthChange(i) && i > 0 ? 'border-l border-line' : ''}`}>{n || ''}</td>)}
                <td className="sticky right-0 z-10 bg-white text-right px-3 font-semibold tabular-nums border-l border-line">{grand}</td>
                <td className="text-right px-4 tabular-nums text-xs text-muted whitespace-nowrap">{(() => { const c = consistency(people, from, end, idx); return c.slots ? pct(c.pct) : '—' })()}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3 text-xs text-muted" aria-label="Legend">
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-ok-bg" />Target met</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-warn-bg" />Below target</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-bad-bg" />Nothing solved on a working day</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded border border-dashed border-edge text-[9px] flex items-center justify-center">L</span>Leave · H holiday</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-4 rounded bg-canvas border border-line" />Weekend</span>
        <span>Today counts as in progress. "On target" leaves out today, weekends, holidays and leave.</span>
      </div>
    </>
  )
}
