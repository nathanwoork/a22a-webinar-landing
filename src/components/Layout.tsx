import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Home, Users, FileText, CalendarDays, BarChart3, Settings as Cog, Search, LogOut, TrendingUp, Menu, FlaskConical, Briefcase, Network, FolderCheck, ListChecks, Lock, Scale, BookOpen, SquareCheckBig } from 'lucide-react'
import { useData } from '../lib/store'
import { db } from '../lib/db'
import { dueSoon, useTodos } from '../lib/todos'
import { Avatar, StatusBadge } from './ui'
import { currentPosition, staffStatus } from '../../supabase/functions/_shared/hr.ts'

const NAV = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/todo', label: 'To-do', icon: SquareCheckBig },
  { to: '/staff', label: 'Staff', icon: Users },
  { to: '/roles', label: 'Job descriptions', icon: Briefcase },
  { to: '/org', label: 'Team structure', icon: Network },
  { to: '/salary', label: 'Increments', icon: TrendingUp },
  { to: '/letters', label: 'Letters', icon: FileText },
  { to: '/leave', label: 'Leave & MC', icon: CalendarDays },
  { to: '/documents', label: 'Documents', icon: FolderCheck },
  { to: '/compliance', label: 'Compliance', icon: Scale },
  { to: '/guide', label: 'Good to know', icon: BookOpen },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/review', label: 'To confirm', icon: ListChecks },
  { to: '/settings', label: 'Settings', icon: Cog },
]

export default function Layout({ children, userEmail }: { children: ReactNode; userEmail?: string }) {
  const { settings, review } = useData()
  const open_ = review.filter((r) => !r.done).length
  const { items, today } = useTodos()
  const due = dueSoon(items, today).length
  const [open, setOpen] = useState(false)
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
        <div className="brand">
          <span className="brand-mark">M</span>
          <div>
            <div className="brand-name">Midor HR</div>
            <div className="brand-sub">{settings.company_name}</div>
          </div>
        </div>
        <nav>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={18} /> {label}
              {to === '/todo' && due > 0 && <span className="nav-count" title="Due within 7 days or passed">{due}</span>}
              {to === '/review' && open_ > 0 && <span className="nav-count">{open_}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          {db.mode === 'demo' && (
            <NavLink to="/settings?tab=connection" className="demo-pill"><FlaskConical size={14} /> Demo mode — sample data</NavLink>
          )}
          {db.mode === 'claude' && <NavLink to="/settings?tab=connection" className="small"><Lock size={13} /> Private storage</NavLink>}
          {userEmail && db.mode === 'supabase' && (
            <button className="nav-link" onClick={() => db.signOut()} title={userEmail}><LogOut size={18} /> Sign out</button>
          )}
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn mobile-only" onClick={() => setOpen(!open)} aria-label="Menu"><Menu size={20} /></button>
          <StaffSearch />
          <div className="topbar-user muted">{userEmail}</div>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  )
}

function StaffSearch() {
  const { staff, changes, today } = useData()
  const [q, setQ] = useState('')
  const [focus, setFocus] = useState(false)
  const [idx, setIdx] = useState(0)
  const nav = useNavigate()
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const results = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const digits = t.replace(/\D/g, '')
    return staff.filter((s) =>
      [s.full_name, s.preferred_name, s.position, s.department, s.email].some((v) => v?.toLowerCase().includes(t)) ||
      (digits.length >= 3 && (s.ic_no || '').replace(/\D/g, '').includes(digits)),
    ).slice(0, 8)
  }, [q, staff])

  const go = (id: string) => { setQ(''); ref.current?.blur(); nav(`/staff/${id}`) }

  return (
    <div className="search">
      <Search size={18} className="search-icon" />
      <input
        ref={ref}
        value={q}
        placeholder="Search staff by name, IC, position…  ( / )"
        onChange={(e) => { setQ(e.target.value); setIdx(0) }}
        onFocus={() => setFocus(true)}
        onBlur={() => setTimeout(() => setFocus(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, results.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
          if (e.key === 'Enter' && results[idx]) go(results[idx].id)
          if (e.key === 'Escape') { setQ(''); ref.current?.blur() }
        }}
        aria-label="Search staff"
      />
      {focus && q && (
        <div className="search-results">
          {results.length === 0 && <div className="search-empty muted">No staff found</div>}
          {results.map((s, i) => (
            <button key={s.id} className={`search-item ${i === idx ? 'hl' : ''}`} onMouseDown={() => go(s.id)}>
              <Avatar name={s.full_name} size={30} />
              <span className="grow">
                <strong>{s.full_name}</strong>
                <span className="muted small">{currentPosition(s, changes, today)}{s.department ? ` · ${s.department}` : ''}</span>
              </span>
              <StatusBadge status={staffStatus(s, today)} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
