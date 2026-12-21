// Cached data hooks (TanStack Query). Pages read through these; mutations call
// useRefresh() afterwards so every screen shows fresh numbers.
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import * as api from './data'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: true, retry: 1 } },
})

export const HISTORY_DAYS = 190

export const useProfiles = () => useQuery({ queryKey: ['profiles'], queryFn: api.getProfiles })
export const useGroups = () => useQuery({ queryKey: ['groups'], queryFn: api.getGroups })
export const useSolves = () => useQuery({ queryKey: ['solves'], queryFn: () => api.getSolvesSince(HISTORY_DAYS) })
export const useLcSummary = () => useQuery({ queryKey: ['lcSummary'], queryFn: api.getLeetcodeSummary })
export const useLeave = () => useQuery({ queryKey: ['leave'], queryFn: api.getLeave })
export const useHolidays = () => useQuery({ queryKey: ['holidays'], queryFn: api.getHolidays, staleTime: 10 * 60_000 })
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.getSettings, staleTime: 10 * 60_000 })

// Everything a LeetCode screen needs, loaded in parallel and cached
export function useTeamData() {
  const r = [useProfiles(), useGroups(), useSolves(), useLcSummary(), useLeave(), useHolidays(), useSettings()]
  const error = r.find((x) => x.error)?.error
  const loading = r.some((x) => x.isLoading)
  const [people, groups, solves, lc, leave, holidays, settings] = r.map((x) => x.data)
  return { loading, error, data: loading || error ? null : { people, groups, solves, lc, leave, holidays, settings } }
}

// Invalidate after a change. Pass keys to narrow it, or nothing to refresh all.
export function useRefresh() {
  const qc = useQueryClient()
  return (...keys) => (keys.length ? Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] }))) : qc.invalidateQueries())
}
