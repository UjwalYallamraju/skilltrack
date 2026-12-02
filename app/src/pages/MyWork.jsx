import { useMemo } from 'react'
import { useMe } from '../lib/me'
import { useTeamData } from '../lib/queries'
import { buildIndex, personStats } from '../lib/insights'
import { MyLeetCode, RecentProblems } from '../components/leetcode'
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
    return { p, s: personStats(p, idx), lc: idx.lcBy.get(profile.id) }
  }, [data, profile])

  if (error) return <ErrorNote error={error} />
  if (!view) return <PageSkeleton />
  const { p, s, lc } = view
  const first = (profile.full_name || '').split(' ')[0]

  return (
    <>
      <PageHeader title={first ? `Hi ${first}` : 'My LeetCode'}
        subtitle={p.daily_target ? `Your daily target is ${p.daily_target} problem${p.daily_target === 1 ? '' : 's'} on weekdays` : 'No daily target set yet'} />
      <div className="flex flex-col gap-5">
        <MyLeetCode profile={p} stats={s} lcRow={lc} solves={data.solves} reloadProfile={me.reloadProfile} />
        <RecentProblems personId={p.id} solves={data.solves} target={p.daily_target} />
      </div>
    </>
  )
}
