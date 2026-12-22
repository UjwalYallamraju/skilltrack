// Tests for the numbers SkillTrack shows: targets, leave, holidays, streak inputs and summaries.
// Run with: npm test
import { describe, expect, it } from 'vitest'
import {
  buildIndex, consistency, lastWeekSummary, leaderboard, personStats, relDay, scopeIds, targetLabel,
  syncHealth, teammateIds, topicStats, trackingStart,
} from './insights'
import { mondayOf, rangeOf } from './ranges'

// Monday 14 Dec 2026 … Sunday 20 Dec 2026; "today" is Monday 21 Dec
const TODAY = '2026-12-21'
const person = (id, extra = {}) => ({ id, full_name: id, email: `${id}@codetantra.in`, role: 'trainer', daily_target: 2, min_medium: 0, leetcode_username: id, created_at: '2026-11-01T04:00:00Z', ...extra })
let n = 0
const solve = (user_id, solved_on, difficulty = 'Easy', tags = null) => ({ id: `s${n++}`, user_id, solved_on, difficulty, tags, problem_slug: `p${n}`, created_at: `${solved_on}T10:00:00Z` })
const data = (over = {}) => ({ people: [], groups: [], solves: [], lc: [], leave: [], holidays: [], settings: {}, ...over })

describe('daily target', () => {
  it('is met with enough problems', () => {
    const p = person('a')
    const idx = buildIndex(data({ people: [p], solves: [solve('a', '2026-12-18'), solve('a', '2026-12-18')] }), TODAY)
    expect(idx.met(p, '2026-12-18')).toBe(true)
    expect(idx.met(p, '2026-12-17')).toBe(false)
  })
  it('needs the Medium+ part when one is set', () => {
    const p = person('a', { min_medium: 1 })
    const d = data({ people: [p], solves: [solve('a', '2026-12-18'), solve('a', '2026-12-18')] })
    expect(buildIndex(d, TODAY).met(p, '2026-12-18')).toBe(false)
    d.solves.push(solve('a', '2026-12-18', 'Hard'))
    expect(buildIndex(d, TODAY).met(p, '2026-12-18')).toBe(true)
  })
  it('never asks for more Medium+ than the target itself', () => {
    const p = person('a', { daily_target: 1, min_medium: 3 })
    const idx = buildIndex(data({ people: [p], solves: [solve('a', '2026-12-18', 'Medium')] }), TODAY)
    expect(idx.met(p, '2026-12-18')).toBe(true)
  })
  it('is never met with no target', () => {
    const p = person('a', { daily_target: 0 })
    const idx = buildIndex(data({ people: [p], solves: [solve('a', '2026-12-18')] }), TODAY)
    expect(idx.met(p, '2026-12-18')).toBe(false)
  })
  it('has a readable label', () => {
    expect(targetLabel(person('a'))).toBe('2/day')
    expect(targetLabel(person('a', { min_medium: 1 }))).toBe('2/day · 1 Medium+')
    expect(targetLabel(person('a', { daily_target: 0 }))).toBe('No target')
  })
})

describe('working days', () => {
  const p = person('a')
  const idx = buildIndex(data({
    people: [p],
    holidays: [{ day: '2026-12-16', name: 'Fest' }],
    leave: [{ user_id: 'a', day: '2026-12-17' }],
  }), TODAY)
  it('skips weekends, holidays and leave', () => {
    expect(idx.workday('a', '2026-12-15')).toBe(true)
    expect(idx.workday('a', '2026-12-16')).toBe(false)
    expect(idx.workday('a', '2026-12-17')).toBe(false)
    expect(idx.workday('a', '2026-12-19')).toBe(false)
    expect(idx.workday('b', '2026-12-17')).toBe(true) // leave is per person
  })
  it('says why a day is off', () => {
    expect(idx.offReason('a', '2026-12-16')).toBe('holiday: Fest')
    expect(idx.offReason('a', '2026-12-17')).toBe('on leave')
    expect(idx.offReason('a', '2026-12-20')).toBe('weekend')
    expect(idx.offReason('a', '2026-12-15')).toBe(null)
  })
  it('finds the previous working day', () => {
    expect(idx.prevWorkday('a', '2026-12-21')).toBe('2026-12-18') // Mon -> Fri
    expect(idx.prevWorkday('a', '2026-12-18')).toBe('2026-12-15') // skips leave and holiday
  })
})

describe('days on target (consistency)', () => {
  it('counts only working days since the trainer started', () => {
    const p = person('a', { created_at: '2026-12-15T04:00:00Z' })
    const solves = ['2026-12-15', '2026-12-16', '2026-12-18'].flatMap((d) => [solve('a', d), solve('a', d)])
    const idx = buildIndex(data({ people: [p], solves, leave: [{ user_id: 'a', day: '2026-12-17' }] }), TODAY)
    // Mon 14 is before joining, Thu 17 is leave: 3 working days, all met
    expect(consistency([p], '2026-12-14', '2026-12-20', idx)).toEqual({ slots: 3, met: 3, pct: 100 })
  })
  it('is empty with no target', () => {
    const p = person('a', { daily_target: 0 })
    expect(consistency([p], '2026-12-14', '2026-12-18', buildIndex(data({ people: [p] }), TODAY)).pct).toBe(null)
  })
})

describe('person stats', () => {
  it('reports today, last 7 days and missed yesterday', () => {
    const p = person('a')
    const idx = buildIndex(data({ people: [p], solves: [solve('a', TODAY), solve('a', '2026-12-18')], lc: [{ user_id: 'a', streak: 0, total: 40, synced_at: new Date().toISOString() }] }), TODAY)
    const s = personStats(p, idx)
    expect(s.today).toBe(1)
    expect(s.todayMet).toBe(false)
    expect(s.week).toBe(2)
    expect(s.yesterdayDay).toBe('2026-12-18')
    expect(s.missedYesterday).toBe(true)
    expect(s.totalSolved).toBe(40)
    expect(s.syncStale).toBe(false)
  })
  it('flags a failing or old sync', () => {
    const p = person('a')
    const old = new Date(Date.now() - 7 * 3.6e6).toISOString()
    expect(personStats(p, buildIndex(data({ people: [p], lc: [{ user_id: 'a', synced_at: old }] }), TODAY)).syncStale).toBe(true)
    expect(personStats(p, buildIndex(data({ people: [p], lc: [{ user_id: 'a', synced_at: new Date().toISOString(), sync_error: 'LeetCode answered 429' }] }), TODAY)).syncStale).toBe(true)
  })
  it('counts quiet working days', () => {
    const p = person('a')
    const idx = buildIndex(data({ people: [p], solves: [solve('a', '2026-12-15')] }), TODAY)
    expect(personStats(p, idx).quiet).toBe(3) // Wed, Thu, Fri
  })
})

describe('who sees whom', () => {
  const people = [person('admin', { role: 'admin' }), person('lead'), person('t1'), person('t2'), person('t3')]
  const groups = [
    { id: 'g1', name: 'G1', members: [{ user_id: 'lead', is_lead: true }, { user_id: 't1', is_lead: false }, { user_id: 'admin', is_lead: false }] },
    { id: 'g2', name: 'G2', members: [{ user_id: 't2', is_lead: false }, { user_id: 't3', is_lead: false }] },
  ]
  const d = data({ people, groups })
  it('admins see every trainer but are never tracked themselves', () => {
    expect([...scopeIds(people[0], d)].sort()).toEqual(['lead', 't1', 't2', 't3'])
  })
  it('leads see the members of groups they lead, not themselves', () => {
    expect([...scopeIds(people[1], d)]).toEqual(['t1'])
  })
  it('trainers see their groupmates and themselves', () => {
    expect([...teammateIds(people[3], d)].sort()).toEqual(['t2', 't3'])
    expect(teammateIds(people[2], d).has('admin')).toBe(false)
  })
})

describe('tracking start', () => {
  it('uses the first synced problem when it is earlier than joining', () => {
    expect(trackingStart(person('a', { created_at: '2026-12-10T04:00:00Z' }), '2026-11-20')).toBe('2026-11-20')
    expect(trackingStart(person('a', { created_at: '2026-12-10T04:00:00Z' }), '2026-12-12')).toBe('2026-12-10')
  })
  it('uses the IST day of joining', () => {
    expect(trackingStart(person('a', { created_at: '2026-12-09T20:00:00Z' }))).toBe('2026-12-10') // 1:30 am IST
  })
})

describe('last week summary', () => {
  it('splits trainers into hit every day, missed some, solved nothing, on leave', () => {
    const people = [person('hit'), person('miss'), person('none'), person('away')]
    const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']
    const solves = [
      ...week.flatMap((d) => [solve('hit', d), solve('hit', d)]),
      ...week.slice(0, 3).flatMap((d) => [solve('miss', d), solve('miss', d)]),
      ...week.slice(3).flatMap((d) => [solve('away', d), solve('away', d)]),
    ]
    const leave = week.slice(0, 3).map((day) => ({ user_id: 'away', day }))
    const d = data({ people, solves, leave })
    const w = lastWeekSummary(new Set(people.map((p) => p.id)), buildIndex(d, TODAY), d)
    expect([w.from, w.to]).toEqual(['2026-12-14', '2026-12-18'])
    expect(w.hitAll.map((r) => r.p.id).sort()).toEqual(['away', 'hit'])
    expect(w.missed.map((r) => [r.p.id, r.c.met, r.c.slots])).toEqual([['miss', 3, 5]])
    expect(w.quiet.map((r) => r.p.id)).toEqual(['none'])
    expect(w.onLeave.map((r) => [r.p.id, r.leaveDays])).toEqual([['away', 3]])
  })
})

describe('leaderboard', () => {
  it('ranks this week and spots milestones', () => {
    const people = [person('a'), person('b')]
    const solves = [solve('a', TODAY), solve('b', TODAY, 'Hard'), solve('b', TODAY), solve('a', '2026-12-18')]
    const lc = [{ user_id: 'a', streak: 10, total: 60 }, { user_id: 'b', streak: 3, total: 101 }]
    const d = data({ people, solves, lc })
    const b = leaderboard(new Set(['a', 'b']), buildIndex(d, TODAY), d)
    expect(b.from).toBe('2026-12-21')
    expect(b.top.map((r) => [r.p.id, r.n, r.harder])).toEqual([['b', 2, 1], ['a', 1, 0]])
    expect(b.milestones.map((m) => m.text).sort()).toEqual(['10-day streak', 'passed 100 problems solved'])
  })
})

describe('topics', () => {
  it('counts each problem once and lists core gaps', () => {
    const solves = [
      { ...solve('a', TODAY, 'Easy', ['Array', 'Hash Table']), problem_slug: 'two-sum' },
      { ...solve('a', '2026-12-18', 'Easy', ['Array', 'Hash Table']), problem_slug: 'two-sum' },
      { ...solve('a', '2026-12-18', 'Medium', ['Array', 'Dynamic Programming']), problem_slug: 'house-robber' },
      { ...solve('a', '2026-12-17', 'Easy', null), problem_slug: 'old' },
    ]
    const t = topicStats('a', solves)
    expect(t.top[0]).toEqual(['Array', 2])
    expect(t.tagged).toBe(2)
    expect(t.untagged).toBe(1)
    expect(t.gaps).toContain('Graph')
    expect(t.gaps).not.toContain('Array')
  })
})

describe('date ranges for the Daily table', () => {
  it('works out each filter', () => {
    expect(rangeOf('7', TODAY)).toEqual(['2026-12-15', TODAY])
    expect(rangeOf('15', TODAY)).toEqual(['2026-12-07', TODAY])
    expect(rangeOf('week', '2026-12-24')).toEqual(['2026-12-21', '2026-12-24'])
    expect(rangeOf('lastweek', '2026-12-24')).toEqual(['2026-12-14', '2026-12-20'])
    expect(rangeOf('month', TODAY)).toEqual(['2026-12-01', TODAY])
    expect(rangeOf('lastmonth', TODAY)).toEqual(['2026-11-01', '2026-11-30'])
    expect(rangeOf('lastmonth', '2026-03-05')).toEqual(['2026-02-01', '2026-02-28'])
    expect(rangeOf('lastmonth', '2027-01-10')).toEqual(['2026-12-01', '2026-12-31'])
    expect(rangeOf('custom', TODAY, { from: '2026-10-01', to: '2026-10-31' })).toEqual(['2026-10-01', '2026-10-31'])
  })
  it('treats Sunday as the end of the week', () => {
    expect(mondayOf('2026-12-20')).toBe('2026-12-14')
    expect(mondayOf('2026-12-21')).toBe('2026-12-21')
  })
  it('describes days relative to today', () => {
    expect(relDay(TODAY, TODAY)).toBe('today')
    expect(relDay('2026-12-20', TODAY)).toBe('yesterday')
    expect(relDay(null, TODAY)).toBe('never')
  })
})

describe('sync health', () => {
  const now = new Date('2026-12-21T06:00:00Z').getTime()
  const ago = (h) => new Date(now - h * 3.6e6).toISOString()
  const people = [person('a'), person('b'), person('c'), person('d'), person('x', { leetcode_username: null }), person('adm', { role: 'admin' })]
  it('is ok when recent syncs worked', () => {
    const lc = ['a', 'b', 'c', 'd'].map((id) => ({ user_id: id, synced_at: ago(0.3) }))
    expect(syncHealth(lc, people, now)).toMatchObject({ level: 'ok', linked: 4 })
  })
  it('flags a few failing trainers', () => {
    const lc = [{ user_id: 'a', synced_at: ago(0.3) }, { user_id: 'b', synced_at: ago(0.3) }, { user_id: 'c', synced_at: ago(0.3) }, { user_id: 'd', synced_at: ago(5), sync_error: 'LeetCode user "d" not found' }]
    const h = syncHealth(lc, people, now)
    expect(h.level).toBe('some')
    expect(h.failing.map((r) => r.user_id)).toEqual(['d'])
  })
  it('says the sync is down when nothing worked for 2 hours', () => {
    const lc = ['a', 'b', 'c', 'd'].map((id) => ({ user_id: id, synced_at: ago(3) }))
    expect(syncHealth(lc, people, now).level).toBe('down')
  })
  it('says the sync is down when half the team is failing', () => {
    const lc = ['a', 'b', 'c', 'd'].map((id, i) => ({ user_id: id, synced_at: ago(0.2), sync_error: i < 2 ? 'LeetCode answered 429' : null }))
    expect(syncHealth(lc, people, now).level).toBe('down')
  })
  it('ignores admins and people without LeetCode', () => {
    expect(syncHealth([], [person('x', { leetcode_username: null }), person('adm', { role: 'admin' })], now).level).toBe('ok')
  })
})
