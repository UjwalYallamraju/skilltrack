import { useMemo } from 'react'
import { useMe } from '../lib/me'
import { useTeamData } from '../lib/queries'
import { buildIndex, personStats, targetLabel } from '../lib/insights'
import { LockKeyhole } from 'lucide-react'
import { LeavePanel, MyLeetCode, RecentProblems, TargetEditor, TopicsCard } from '../components/leetcode'
import { ErrorNote, PageHeader, PageSkeleton } from '../components/ui'

// My own LeetCode: today's count, streak, sync and manual logging
export default function MyWork() {
  const me = useMe()
  const { profile } = me
  const { data, error } = useTeamData()

  const view = useMemo(() => {
    if (!data) return null
    const idx = buildIndex(data)
    const p = data.people.find((x) => x.id === profile.id) || profile
    return { idx, p, s: personStats(p, idx), lc: idx.lcBy.get(profile.id) }
  }, [data, profile])

  if (error) return <ErrorNote error={error} />
  if (!view) return <PageSkeleton />
  const { idx, p, s, lc } = view
  const first = (profile.full_name || '').split(' ')[0]

  return (
    <>
      {me.realAdmin ? (
        <>
          <PageHeader title="My progress" subtitle={p.daily_target ? `Your daily target: ${targetLabel(p)} on working days` : 'Set yourself a daily target to start a streak'}
            actions={<TargetEditor person={p} />} />
          <p className="m-0 -mt-3 mb-5 text-[13px] text-muted flex items-center gap-1.5">
            <LockKeyhole size={14} aria-hidden className="flex-none" />Private: only you can see this page and your LeetCode data. Other admins, group leads and trainers can't, and you're not included in Trainers, Reports, the Daily table or the leaderboard.
          </p>
        </>
      ) : (
        <PageHeader title={first ? `Hi ${first}` : 'My LeetCode'}
          subtitle={p.daily_target ? `Your daily target: ${targetLabel(p)} on working days` : 'No daily target set yet'} />
      )}
      <div className="flex flex-col gap-5">
        <MyLeetCode profile={p} stats={s} lcRow={lc} solves={data.solves} reloadProfile={me.reloadProfile} offReason={(d) => idx.offReason(p.id, d)} />
        <TopicsCard personId={p.id} solves={data.solves} />
        <LeavePanel person={p} leave={data.leave} holidays={data.holidays} canEdit self />
        <RecentProblems personId={p.id} solves={data.solves} target={p.daily_target} />
      </div>
    </>
  )
}
