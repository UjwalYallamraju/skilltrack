import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Code, ExternalLink, Flame, Mail, Trophy, UserX } from 'lucide-react'
import { useMe } from '../lib/me'
import { useTeamData } from '../lib/queries'
import { buildIndex, groupsOf, personStats, relDay } from '../lib/insights'
import { canReview } from '../lib/permissions'
import * as api from '../lib/data'
import { fmtDateTime, weekdayShort } from '../lib/dates'
import { useAction } from '../components/goals'
import { Heatmap, RecentProblems } from '../components/leetcode'
import { Avatar, Badge, Button, Card, EmptyState, ErrorNote, PageSkeleton, StatTile } from '../components/ui'

// One trainer's LeetCode page
export default function Person() {
  const { id } = useParams()
  const me = useMe()
  const { data, error } = useTeamData()
  const person = data?.people.find((p) => p.id === id)
  const lead = !!person && canReview(me, person.id, data.groups)

  const view = useMemo(() => {
    if (!data || !person) return null
    const idx = buildIndex(data)
    return { s: personStats(person, idx), groups: groupsOf(person.id, data.groups), lc: idx.lcBy.get(person.id) }
  }, [data, person])

  if (error) return <ErrorNote error={error} />
  if (!data) return <PageSkeleton />
  if (!person) return <div className="card"><EmptyState icon={UserX} title="Person not found" action={<Link to="/team"><Button variant="secondary">Back to trainers</Button></Link>}>They may have left, or they're not in a group you can see.</EmptyState></div>

  const { s, groups, lc } = view
  return (
    <>
      <Link to="/team" className="inline-flex items-center gap-1 text-sm text-muted no-underline hover:text-ink mb-4 no-print"><ArrowLeft size={15} aria-hidden />Trainers</Link>

      <header className="card p-5 flex flex-wrap items-center gap-4 mb-5">
        <Avatar name={person.full_name || person.email} size={56} />
        <div className="flex-1 min-w-[220px]">
          <h1 className="m-0 text-[22px] font-semibold tracking-tight">{person.full_name || person.email}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-[13px] text-muted">
            <a href={`mailto:${person.email}`} className="inline-flex items-center gap-1 text-muted"><Mail size={14} aria-hidden />{person.email}</a>
            {person.leetcode_username
              ? <a href={`https://leetcode.com/u/${person.leetcode_username}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-muted"><Code size={14} aria-hidden />@{person.leetcode_username}<ExternalLink size={12} aria-hidden /></a>
              : <span className="text-warn-fg">LeetCode not linked</span>}
            <span>Last solved {relDay(s.lastActive)}</span>
          </div>
          {groups.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2">{groups.map((g) => <Badge key={g.id}>{g.name}</Badge>)}</div>}
        </div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5" aria-label="Summary">
        <StatTile icon={Code} label="Today" value={`${s.today}/${s.target}`} hint={s.target ? (s.today >= s.target ? 'Target met' : `${weekdayShort(s.yesterdayDay)}: ${s.yesterday}`) : 'No daily target'} />
        <StatTile icon={Flame} label="Weekday streak" value={s.streak} hint="Weekends don't break it" />
        <StatTile icon={Trophy} label="Last 7 days" value={s.week} hint="problems solved" />
        <StatTile icon={Code} label="Total solved" value={lc?.total ?? 0} hint={lc ? `${lc.easy} easy · ${lc.medium} medium · ${lc.hard} hard` : '—'} />
      </section>

      <div className="flex flex-col gap-5">
        <Card title="Activity" subtitle={lc?.synced_at ? `Synced ${fmtDateTime(lc.synced_at)}` : 'Daily problems over the last 26 weeks'}
          actions={lead && <TargetEditor person={person} />}>
          <Heatmap personId={person.id} solves={data.solves} target={s.target} weeks={26} joined={s.joined} />
        </Card>

        <RecentProblems personId={person.id} solves={data.solves} target={s.target} />
      </div>
    </>
  )
}

function TargetEditor({ person }) {
  const [v, setV] = useState(String(person.daily_target))
  const run = useAction()
  const dirty = Number(v) !== person.daily_target
  return (
    <form className="flex items-center gap-2 no-print" onSubmit={(e) => { e.preventDefault(); run(() => api.updateProfile(person.id, { daily_target: Number(v) }), 'Daily target updated', ['profiles', 'lcSummary']) }}>
      <label className="text-xs text-muted" htmlFor="target">Daily target</label>
      <select id="target" className="input h-8 w-[76px] py-0 pl-3 pr-7" value={v} onChange={(e) => setV(e.target.value)}>
        {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
      {dirty && <Button size="sm" type="submit">Save</Button>}
    </form>
  )
}
