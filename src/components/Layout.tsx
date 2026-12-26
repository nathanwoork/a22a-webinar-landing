import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Home, Users, FileText, CalendarDays, BarChart3, Settings as Cog, Search, LogOut, TrendingUp, Menu, FlaskConical, Briefcase, Network, FolderCheck, Lock, Scale, BookOpen, SquareCheckBig, Plus, CornerDownRight, ArrowLeftRight } from 'lucide-react'
import { useData } from '../lib/store'
import { db } from '../lib/db'
import { dueSoon, useTodos } from '../lib/todos'
import { Avatar, StatusBadge } from './ui'
import QuickActions from './QuickActions'
import { currentPosition, staffStatus } from '../../supabase/functions/_shared/hr.ts'

const NAV = [
  { group: '', items: [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/todo', label: 'To-do', icon: SquareCheckBig, Plus, CornerDownRight },
  ] },
  { group: 'People', items: [
    { to: '/staff', label: 'Staff', icon: Users },
    { to: '/org', label: 'Team structure', icon: Network },
    { to: '/roles', label: 'Job descriptions', icon: Briefcase },
    { to: '/documents', label: 'Staff documents', icon: FolderCheck },
  ] },
  { group: 'Day to day', items: [
    { to: '/moves', label: 'Joining & leaving', icon: ArrowLeftRight },
    { to: '/leave', label: 'Leave & MC', icon: CalendarDays },
    { to: '/salary', label: 'Pay changes', icon: TrendingUp },
    { to: '/letters', label: 'Letters', icon: FileText },
  ] },
  { group: 'Company', items: [
    { to: '/compliance', label: 'Compliance', icon: Scale },
    { to: '/guide', label: 'Good to know', icon: BookOpen },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    { to: '/settings', label: 'Settings', icon: Cog },
  ] },
]

/** Things people look for by what they are, not by which page holds them. */
const PLACES: { label: string; hint: string; to: string; words: string }[] = [
  { label: 'Record leave or MC', hint: 'Leave & MC', to: '/leave?add=1', words: 'annual medical sick emergency unpaid maternity paternity hospital absent holiday cuti' },
  { label: 'Leave balances', hint: 'Leave & MC', to: '/leave', words: 'annual days left remaining carry forward carried over entitlement mc baki cuti' },
  { label: 'Details to confirm', hint: 'To-do', to: '/todo?show=question', words: 'questions review unclear missing' },
  { label: 'Record a raise or promotion', hint: 'Pay changes', to: '/salary?add=1', words: 'increment salary pay adjustment gaji' },
  { label: 'Add new staff', hint: 'Staff', to: '/staff/new', words: 'join joining hire onboarding new employee' },
  { label: 'Joining and leaving steps', hint: 'Joining & leaving', to: '/moves', words: 'onboarding offboarding new hire resign resignation last day exit checklist cp22 cp22a clearance' },
  { label: 'Staff on probation', hint: 'Staff', to: '/staff?status=probation', words: 'confirm confirmation extend' },
  { label: 'Staff who have left', hint: 'Staff', to: '/staff?status=left', words: 'resigned resignation terminated former ex-staff' },
  { label: 'Write a letter', hint: 'Letters', to: '/letters', words: 'offer warning show cause resignation acceptance certificate of service confirmation misconduct discipline' },
  { label: 'Missing staff documents', hint: 'Staff documents', to: '/documents', words: 'ic resume certificate handbook tp3 cp22 stamping contract file' },
  { label: 'Overtime calculator', hint: 'Good to know', to: '/guide?tab=calc', words: 'ot rest day public holiday rate pay' },
  { label: 'Notice and lay-off calculator', hint: 'Good to know', to: '/guide?tab=calc', words: 'termination retrenchment benefit resign' },
  { label: 'Leave, hours and contribution rules', hint: 'Good to know', to: '/guide?tab=rules', words: 'epf kwsp socso perkeso eis retirement law entitlement dismissal employment act' },
  { label: 'Coming law changes', hint: 'Good to know', to: '/guide?tab=changes', words: 'minimum wage 2027 budget' },
  { label: 'Legal deadlines', hint: 'Compliance', to: '/compliance?tab=deadlines', words: 'ea form e lhdn epf socso pcb tax jkkp due' },
  { label: 'Company duties checklist', hint: 'Compliance', to: '/compliance?tab=duties', words: 'osha safety harassment notice cidb hrd corp pdpa' },
  { label: 'Form E figures and headcount', hint: 'Reports', to: '/reports', words: 'borang turnover payroll cost statistics' },
  { label: 'Public holidays and work week', hint: 'Settings', to: '/settings', words: 'company address signatory' },
  { label: 'Letter templates', hint: 'Settings', to: '/settings?tab=templates', words: 'wording edit' },
  { label: 'Download a backup', hint: 'Settings', to: '/settings?tab=connection', words: 'export storage' },
]

export default function Layout({ children, userEmail }: { children: ReactNode; userEmail?: string }) {
  const { settings } = useData()
  const { items, today } = useTodos()
  const due = dueSoon(items, today).length
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState(false)
  // The guided steps sit under a person's address but belong to Joining & leaving.
  const guided = /^\/staff\/[^/]+\/(joining|leaving)$/.test(useLocation().pathname)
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
          {NAV.map(({ group, items: links }) => <div key={group} className="nav-group">{group && <div className="nav-head">{group}</div>}{links.map(({ to, label, icon: Icon, end }: { to: string; label: string; icon: typeof Home; end?: boolean }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${(guided ? to === '/moves' : isActive) ? 'active' : ''}`}>
              <Icon size={18} /> {label}
              {to === '/todo' && due > 0 && <span className="nav-count" title="Due within 7 days or passed">{due}</span>}
            </NavLink>
          ))}</div>)}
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
          <SearchBox />
          <button className="btn btn-primary start-task" aria-label="Start a task" onClick={() => setStart(true)}><Plus size={16} /> <span>Start a task</span></button>
          <div className="topbar-user muted">{userEmail}</div>
        </header>
        <main className="content">{children}</main>
        {start && <QuickActions onClose={() => setStart(false)} />}
      </div>
    </div>
  )
}

function SearchBox() {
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
    ).slice(0, 7)
  }, [q, staff])
  const places = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 1)
    if (!words.length) return []
    // Each typed word has to start a word of the entry, so "ot" finds overtime but not "promotion".
    const starts = (text: string, w: string) => text.toLowerCase().split(/[^a-z\d]+/).some((x) => x.startsWith(w))
    return PLACES.filter((p) => words.every((w) => starts(`${p.label} ${p.hint} ${p.words}`, w))).slice(0, 5)
  }, [q])
  const targets = [...results.map((s) => `/staff/${s.id}`), ...places.map((p) => p.to)]

  const go = (to: string) => { setQ(''); ref.current?.blur(); nav(to) }

  return (
    <div className="search">
      <Search size={18} className="search-icon" />
      <input
        ref={ref}
        value={q}
        placeholder="Find a person, or type what you need: leave, overtime, EA…"
        onChange={(e) => { setQ(e.target.value); setIdx(0) }}
        onFocus={() => setFocus(true)}
        onBlur={() => setTimeout(() => setFocus(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, targets.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
          if (e.key === 'Enter' && targets[idx]) go(targets[idx])
          if (e.key === 'Escape') { setQ(''); ref.current?.blur() }
        }}
        aria-label="Search staff and tasks"
      />
      {focus && q && (
        <div className="search-results">
          {targets.length === 0 && <div className="search-empty muted">Nothing found. Try a name, or a word like leave or letter.</div>}
          {results.map((s, i) => (
            <button key={s.id} className={`search-item ${i === idx ? 'hl' : ''}`} onMouseDown={() => go(`/staff/${s.id}`)}>
              <Avatar name={s.full_name} size={30} />
              <span className="grow">
                <strong>{s.full_name}</strong>
                <span className="muted small">{currentPosition(s, changes, today)}{s.department ? ` · ${s.department}` : ''}</span>
              </span>
              <StatusBadge status={staffStatus(s, today)} />
            </button>
          ))}
          {places.map((p, i) => (
            <button key={p.label} className={`search-item ${results.length + i === idx ? 'hl' : ''}`} onMouseDown={() => go(p.to)}>
              <span className="place-icon"><CornerDownRight size={16} /></span>
              <span className="grow"><strong>{p.label}</strong><span className="muted small">{p.hint}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
