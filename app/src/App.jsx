import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth, useClerk, useUser } from '@clerk/react'
import { setTokenGetter } from './lib/supabase'
import { ensureProfile, getMyMemberships } from './lib/data'
import { MeContext } from './lib/me'
import { queryClient } from './lib/queries'
import Auth, { NoAccess } from './pages/Auth'
import Shell from './components/Shell'
import { PageSkeleton } from './components/ui'
import ErrorBoundary from './components/ErrorBoundary'
import { installErrorReporting } from './lib/errors'

const Team = lazy(() => import('./pages/Team'))
const Daily = lazy(() => import('./pages/Daily'))
const Person = lazy(() => import('./pages/Person'))
const MyWork = lazy(() => import('./pages/MyWork'))
const Reports = lazy(() => import('./pages/Reports'))
const Profile = lazy(() => import('./pages/Profile'))
const Settings = lazy(() => import('./pages/Settings'))

export default function App() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth()
  const { user } = useUser()
  const { signOut } = useClerk()
  const loc = useLocation()
  const [profile, setProfile] = useState(null)
  const [denied, setDenied] = useState(null)

  useEffect(() => { installErrorReporting() }, [])

  // Every Supabase request carries the Clerk session token
  useEffect(() => { setTokenGetter(() => getToken()) }, [getToken])

  // Fetch (or create on first sign-in) my SkillTrack profile
  const loadProfile = useCallback(async () => {
    if (!isSignedIn) { setProfile(null); setDenied(null); return }
    try {
      const data = await ensureProfile(user?.fullName)
      const memberships = await getMyMemberships(data.id).catch(() => [])
      setDenied(null)
      setProfile({
        ...data,
        groupNames: memberships.map((m) => m.group?.name).filter(Boolean),
        leadGroupIds: memberships.filter((m) => m.is_lead).map((m) => m.group_id),
      })
    } catch (e) {
      setDenied(e.message); setProfile(null)
    }
  }, [isSignedIn, userId, user?.fullName])
  useEffect(() => { loadProfile() }, [loadProfile])

  // Admins and group leads are trainers too: they can switch to the trainer view
  const [mode, setModeState] = useState(() => { try { return localStorage.getItem('skilltrack-mode') || 'manager' } catch { return 'manager' } })
  const setMode = useCallback((m) => { setModeState(m); try { localStorage.setItem('skilltrack-mode', m) } catch { /* ignore */ } }, [])

  const me = useMemo(() => {
    if (!profile) return null
    const realAdmin = profile.role === 'admin'
    const realLead = profile.leadGroupIds.length > 0
    const canManage = realAdmin || realLead
    // Admins aren't tracked themselves, so only group leads can switch to the trainer view
    const trainerView = realLead && !realAdmin && mode === 'trainer'
    return {
      profile,
      isAdmin: realAdmin && !trainerView,
      isLead: realLead && !trainerView,
      isManager: canManage && !trainerView,
      canManage, realAdmin, realLead, mode: trainerView ? 'trainer' : 'manager', setMode,
      reloadProfile: loadProfile,
      signOut: () => { queryClient.clear(); signOut() },
    }
  }, [profile, loadProfile, signOut, mode, setMode])

  if (!isLoaded) return <div className="p-10"><PageSkeleton /></div>
  if (!isSignedIn) return <Auth />
  if (denied) return <NoAccess message={denied} onSignOut={() => signOut()} />
  if (!me) return <div className="p-10"><PageSkeleton /></div>

  const home = me.isManager ? '/team' : '/my'
  return (
    <MeContext.Provider value={me}>
      <Shell>
        <ErrorBoundary resetKey={loc.pathname}>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/" element={<Navigate to={home} replace />} />
            <Route path="/team" element={<Team />} />
            <Route path="/daily" element={<Daily />} />
            <Route path="/people/:id" element={<Person />} />
            {!me.realAdmin && <Route path="/my" element={<MyWork />} />}
            <Route path="/reports" element={<Reports />} />
            <Route path="/profile" element={<Profile />} />
            {me.isManager && <Route path="/settings/*" element={<Settings />} />}
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </Shell>
    </MeContext.Provider>
  )
}
