import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  ChartColumn, ChevronsUpDown, Code, Ellipsis, LogOut, Monitor, Moon, Search, Sun, User, Users,
  LockKeyhole, Settings, Table2,
} from 'lucide-react'
import { useMe } from '../lib/me'
import { useGroups, useProfiles } from '../lib/queries'
import { useTheme } from '../lib/theme'
import { Avatar, Modal } from './ui'

function useNav() {
  const me = useMe()
  return [
    ...(me.isManager ? [{ to: '/team', label: 'Trainers', icon: Users }, { to: '/daily', label: 'Daily table', icon: Table2 }] : []),
    ...(me.realAdmin ? [] : [{ to: '/my', label: 'My LeetCode', icon: Code }]),
    ...(me.isManager ? [] : [{ to: '/team', label: 'Team', icon: Users }, { to: '/daily', label: 'Daily table', icon: Table2 }]),
    { to: '/reports', label: 'Reports', icon: ChartColumn },
    ...(me.realAdmin ? [{ to: '/my', label: 'My progress', icon: LockKeyhole }] : []),
    ...(me.isManager ? [{ to: '/settings', label: 'Settings', icon: Settings }] : []),
  ]
}

function NavItems({ items, onNavigate }) {
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((it) => (
        <NavLink key={it.to} to={it.to} onClick={onNavigate}
          className={({ isActive }) => `flex items-center gap-3 h-10 px-3 rounded-lg text-sm no-underline transition-colors ${isActive ? 'bg-accent-soft text-accent-dark font-semibold' : 'text-ink-2 hover:bg-soft hover:text-ink'}`}>
          <it.icon size={18} aria-hidden />
          <span className="flex-1">{it.label}</span>
          {it.badge > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-accent text-white text-[11px] font-semibold flex items-center justify-center">{it.badge}</span>}
        </NavLink>
      ))}
    </nav>
  )
}

function Choice({ label, value, onChange, options }) {
  return (
    <div className="px-2.5 py-1.5">
      <div className="text-[11px] font-semibold text-muted mb-1.5">{label}</div>
      <div role="radiogroup" aria-label={label} className="grid gap-0.5 bg-soft p-0.5 rounded-lg" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={`h-8 rounded-md text-xs flex items-center justify-center gap-1 cursor-pointer border-0 ${value === o.value ? 'bg-white text-ink font-semibold shadow-sm' : 'bg-transparent text-muted hover:text-ink'}`}>
            {o.icon && <o.icon size={13} aria-hidden />}{o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

// Your name at the bottom of the sidebar: profile, theme, role view and sign out live here
function UserMenu({ compact = false }) {
  const { profile, isAdmin, isLead, mode, canManage, realAdmin, setMode, signOut } = useMe()
  const [theme, setTheme] = useTheme()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])
  const role = isAdmin ? 'Admin' : isLead ? 'Group lead' : canManage ? 'Trainer view' : 'Trainer'
  const go = (to) => { setOpen(false); navigate(to) }
  return (
    <div ref={ref} className="relative">
      {compact ? (
        <button onClick={() => setOpen((o) => !o)} aria-label="Account menu" aria-expanded={open} className="w-10 h-10 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer">
          <Avatar name={profile.full_name || profile.email} size={32} />
        </button>
      ) : (
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
          className="w-full flex items-center gap-3 p-2 rounded-xl border border-line bg-white hover:bg-soft cursor-pointer text-left">
          <Avatar name={profile.full_name || profile.email} size={32} />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold truncate">{profile.full_name || profile.email}</span>
            <span className="block text-xs text-muted">{role}</span>
          </span>
          <ChevronsUpDown size={15} className="text-faint" aria-hidden />
        </button>
      )}
      {open && (
        <div role="menu" className={`pop-in absolute z-50 w-[264px] bg-white border border-line rounded-xl shadow-[var(--shadow-pop)] p-1 ${compact ? 'right-0 top-full mt-2' : 'left-0 bottom-full mb-2'}`}>
          <div className="px-2.5 pt-2 pb-2 border-b border-line mb-1">
            <div className="text-sm font-semibold truncate">{profile.full_name}</div>
            <div className="text-xs text-muted truncate">{profile.email}</div>
          </div>
          {canManage && !realAdmin && (
            <Choice label="Viewing as" value={mode} onChange={(m) => { setMode(m); go(m === 'trainer' ? '/my' : '/team') }}
              options={[{ value: 'manager', label: realAdmin ? 'Admin' : 'Group lead' }, { value: 'trainer', label: 'Trainer' }]} />
          )}
          <Choice label="Theme" value={theme} onChange={setTheme}
            options={[{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'Auto', icon: Monitor }]} />
          <div className="border-t border-line mt-1 pt-1">
            <button role="menuitem" onClick={() => go('/profile')} className="w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-sm text-ink bg-transparent border-0 cursor-pointer hover:bg-soft"><User size={16} className="text-muted" aria-hidden />Profile</button>
            <button role="menuitem" onClick={signOut} className="w-full flex items-center gap-2.5 h-9 px-2.5 rounded-lg text-sm text-ink bg-transparent border-0 cursor-pointer hover:bg-soft"><LogOut size={16} className="text-muted" aria-hidden />Sign out</button>
          </div>
        </div>
      )}
    </div>
  )
}

function SearchButton({ onOpen }) {
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
  return (
    <button onClick={onOpen} className="w-full h-9 flex items-center gap-2 px-3 rounded-lg border border-line bg-white text-muted text-[13px] cursor-pointer hover:border-edge">
      <Search size={15} aria-hidden /><span className="flex-1 text-left">Find a person…</span>
      <kbd className="text-[11px] font-sans bg-soft rounded px-1.5 py-0.5">{mac ? '⌘' : 'Ctrl'} K</kbd>
    </button>
  )
}

function PeopleSearch({ onClose }) {
  const people = useProfiles().data || []
  const groups = useGroups().data || []
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const list = people.filter((p) => p.role !== 'admin' && `${p.full_name} ${p.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8)
  const go = (p) => { onClose(); navigate(`/people/${encodeURIComponent(p.id)}`) }
  return (
    <Modal title="Find a person" onClose={onClose}>
      <input className="input" placeholder="Type a name or email" value={q} autoFocus
        onChange={(e) => { setQ(e.target.value); setI(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, list.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
          if (e.key === 'Enter' && list[i]) go(list[i])
        }} aria-label="Search people" />
      <ul className="list-none p-0 m-0 mt-3 flex flex-col">
        {list.map((p, k) => (
          <li key={p.id}>
            <button onClick={() => go(p)} onMouseEnter={() => setI(k)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left border-0 cursor-pointer ${k === i ? 'bg-soft' : 'bg-transparent'}`}>
              <Avatar name={p.full_name || p.email} size={30} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold truncate">{p.full_name || p.email}</span>
                <span className="block text-xs text-muted truncate">{groups.filter((g) => g.members.some((m) => m.user_id === p.id)).map((g) => g.name).join(', ') || p.email}</span>
              </span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="text-sm text-muted px-3 py-4">No one matches “{q}”.</li>}
      </ul>
    </Modal>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-1">
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="8" fill="#3B4BD8" /><path d="M8 21l6-6 4 4 6-8" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span className="font-semibold text-[17px] tracking-tight">SkillTrack</span>
    </div>
  )
}

// Phones: a bottom tab bar with the main pages; the rest sit under "More"
function BottomBar({ items }) {
  const [more, setMore] = useState(false)
  const main = items.length > 5 ? items.slice(0, 4) : items
  const rest = items.length > 5 ? items.slice(4) : []
  const loc = useLocation()
  useEffect(() => setMore(false), [loc.pathname])
  const tab = 'flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[11px] no-underline relative'
  return (
    <>
      <nav aria-label="Main" className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white border-t border-line flex pb-[env(safe-area-inset-bottom)]">
        {main.map((it) => (
          <NavLink key={it.to} to={it.to} className={({ isActive }) => `${tab} ${isActive ? 'text-accent font-semibold' : 'text-muted'}`}>
            <it.icon size={20} aria-hidden />{it.label}
            {it.badge > 0 && <span className="absolute top-2 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-accent text-white text-[10px] font-semibold flex items-center justify-center">{it.badge}</span>}
          </NavLink>
        ))}
        {rest.length > 0 && (
          <button onClick={() => setMore((m) => !m)} aria-expanded={more} className={`${tab} bg-transparent border-0 cursor-pointer ${rest.some((r) => loc.pathname.startsWith(r.to)) ? 'text-accent font-semibold' : 'text-muted'}`}>
            <Ellipsis size={20} aria-hidden />More
          </button>
        )}
      </nav>
      {more && (
        <div className="lg:hidden fixed inset-0 z-20 bg-[rgba(17,24,39,.35)]" onMouseDown={(e) => e.target === e.currentTarget && setMore(false)}>
          <div className="pop-in absolute right-2 bottom-[72px] w-56 bg-white border border-line rounded-xl shadow-[var(--shadow-pop)] p-1">
            {rest.map((it) => (
              <NavLink key={it.to} to={it.to} className={({ isActive }) => `flex items-center gap-3 h-10 px-3 rounded-lg text-sm no-underline ${isActive ? 'bg-accent-soft text-accent-dark font-semibold' : 'text-ink hover:bg-soft'}`}>
                <it.icon size={18} aria-hidden />{it.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

export default function Shell({ children }) {
  const [search, setSearch] = useState(false)
  const loc = useLocation()
  const items = useNav()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  useEffect(() => {
    const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="min-h-screen">
      {/* desktop sidebar */}
      <aside className="no-print hidden lg:flex flex-col gap-5 fixed inset-y-0 left-0 w-[248px] border-r border-line bg-sidebar px-4 py-5">
        <Brand />
        <SearchButton onOpen={() => setSearch(true)} />
        <NavItems items={items} />
        <div className="mt-auto"><UserMenu /></div>
      </aside>

      {/* mobile top bar */}
      <div className="no-print lg:hidden sticky top-0 z-30 flex items-center gap-1 h-14 px-3 bg-white/95 backdrop-blur border-b border-line">
        <Brand />
        <button onClick={() => setSearch(true)} aria-label="Find a person" className="ml-auto w-10 h-10 rounded-lg flex items-center justify-center hover:bg-soft bg-transparent border-0 cursor-pointer"><Search size={19} aria-hidden /></button>
        <UserMenu compact />
      </div>
      <BottomBar items={items} />

      <main className="lg:pl-[248px] pb-20 lg:pb-0">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8">{children}</div>
      </main>
      {search && <PeopleSearch onClose={() => setSearch(false)} />}
    </div>
  )
}
