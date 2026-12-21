import { useState } from 'react'
import { Award, CalendarCheck, ChevronDown, ChevronUp, Trophy } from 'lucide-react'
import { fmtDate } from '../lib/dates'
import { PersonLink } from './people'
import { Card } from './ui'

const names = (rows, n = 6) => {
  const list = rows.slice(0, n).map((r) => (r.p || r).full_name || (r.p || r).email)
  return list.join(', ') + (rows.length > n ? ` and ${rows.length - n} more` : '')
}
const pct = (v) => (v == null ? '—' : `${Math.round(v)}%`)

// Monday's catch-up for leads: last Mon–Fri in a few lines
export function LastWeekCard({ summary: w }) {
  const [open, setOpen] = useState(true)
  const line = (tone, label, rows, render) => rows.length > 0 && (
    <li className="py-2 border-t border-line first:border-t-0 text-sm flex flex-wrap gap-x-2">
      <span className={`font-semibold ${tone}`}>{label} ({rows.length})</span>
      <span className="text-ink-2">{render ? render(rows) : names(rows)}</span>
    </li>
  )
  return (
    <Card title={<span className="flex items-center gap-2"><CalendarCheck size={16} aria-hidden />Last week</span>}
      subtitle={`${fmtDate(w.from, { day: 'numeric', month: 'short' })} – ${fmtDate(w.to, { day: 'numeric', month: 'short' })} · ${w.solved} problems · ${pct(w.pct)} of working days on target`}
      actions={<button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-muted hover:text-ink bg-transparent border-0 cursor-pointer p-1" aria-label={open ? 'Collapse last week' : 'Expand last week'}>{open ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}</button>}
      bodyClass="px-5 pb-4 pt-2">
      {open && (
        <ul className="list-none p-0 m-0">
          {line('text-ok-fg', 'Hit every day', w.hitAll)}
          {line('text-warn-fg', 'Missed some days', w.missed, (rows) => rows.slice(0, 6).map((r) => `${r.p.full_name} ${r.c.met}/${r.c.slots}`).join(', ') + (rows.length > 6 ? ` and ${rows.length - 6} more` : ''))}
          {line('text-bad-fg', 'Solved nothing', w.quiet)}
          {line('text-muted', 'On leave', w.onLeave, (rows) => rows.map((r) => `${r.p.full_name} (${r.leaveDays} day${r.leaveDays === 1 ? '' : 's'})`).join(', '))}
          {line('text-muted', 'LeetCode not linked', w.notLinked)}
          {!w.hitAll.length && !w.missed.length && !w.quiet.length && <li className="py-2 text-sm text-muted">No working days with a target last week.</li>}
        </ul>
      )}
    </Card>
  )
}

// This week's top solvers and milestones
export function LeaderboardCard({ board }) {
  return (
    <Card title={<span className="flex items-center gap-2"><Trophy size={16} aria-hidden />This week</span>}
      subtitle={`Most problems since Monday ${fmtDate(board.from, { day: 'numeric', month: 'short' })}`} bodyClass="px-5 pb-4 pt-2">
      {board.top.length === 0 ? <p className="m-0 py-2 text-sm text-muted">No problems solved yet this week.</p> : (
        <ol className="list-none p-0 m-0">
          {board.top.map((r, i) => (
            <li key={r.p.id} className="flex items-center gap-3 py-1.5 border-t border-line first:border-t-0">
              <span className={`w-6 text-center text-sm font-semibold tabular-nums ${i === 0 ? 'text-warn-fg' : 'text-muted'}`}>{i + 1}</span>
              <div className="flex-1 min-w-0"><PersonLink person={r.p} size={28} /></div>
              <span className="text-sm tabular-nums"><b>{r.n}</b> <span className="text-xs text-muted">({r.harder} Medium+)</span></span>
            </li>
          ))}
        </ol>
      )}
      {board.milestones.length > 0 && (
        <div className="mt-3 pt-3 border-t border-line flex flex-col gap-1.5">
          {board.milestones.slice(0, 5).map((m) => (
            <div key={m.key} className="flex items-center gap-2 text-sm"><Award size={15} className="text-warn-fg flex-none" aria-hidden /><span><b>{m.p.full_name}</b> {m.text}</span></div>
          ))}
        </div>
      )}
    </Card>
  )
}
