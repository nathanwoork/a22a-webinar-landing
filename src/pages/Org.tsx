import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/store'
import { Avatar, Card, PageHead, StatusBadge, Tabs } from '../components/ui'
import { currentPosition, staffStatus, type Staff } from '../../supabase/functions/_shared/hr.ts'

const norm = (n: string) => n.trim().toLowerCase()

export default function Org() {
  const { staff, changes, today } = useData()
  const [view, setView] = useState<'dept' | 'line'>('dept')
  const current = staff.filter((s) => staffStatus(s, today) !== 'left').sort((a, b) => a.full_name.localeCompare(b.full_name))

  const Person = ({ s }: { s: Staff }) => {
    const st = staffStatus(s, today)
    return (
      <div className="org-node">
        <Avatar name={s.full_name} size={32} />
        <div className="grow"><Link to={`/staff/${s.id}`}><strong>{s.full_name}</strong></Link><div className="muted small">{currentPosition(s, changes, today)}</div></div>
        {st !== 'confirmed' && <StatusBadge status={st} />}
      </div>
    )
  }

  const depts = Array.from(new Set(current.map((s) => s.department || 'No department'))).sort()

  // Reporting lines: a manager is matched by name; managers without a staff profile still head their own branch.
  const byName = new Map(current.map((s) => [norm(s.full_name), s]))
  const reports = (name: string) => current.filter((s) => s.reports_to && norm(s.reports_to) === norm(name))
  const outside = Array.from(new Set(current.map((s) => s.reports_to).filter((n): n is string => !!n && !byName.has(norm(n))))).sort()
  const topStaff = current.filter((s) => !s.reports_to && reports(s.full_name).length)
  const unlinked = current.filter((s) => !s.reports_to && !reports(s.full_name).length)
  const Branch = ({ name, seen }: { name: string; seen: string[] }) => {
    const list = reports(name).filter((s) => !seen.includes(s.id))
    if (!list.length) return null
    return <ul className="org">{list.map((s) => <li key={s.id}><Person s={s} /><Branch name={s.full_name} seen={[...seen, s.id]} /></li>)}</ul>
  }

  return (
    <>
      <PageHead title="Team structure" sub={`${current.length} people in ${depts.length} departments`} />
      <Tabs value={view} onChange={setView} tabs={[{ key: 'dept', label: 'By department' }, { key: 'line', label: 'By reporting line' }]} />
      <div className="tab-body">
        {view === 'dept' ? (
          <div className="dept-grid">
            {depts.map((d) => {
              const list = current.filter((s) => (s.department || 'No department') === d)
              return <Card key={d} title={`${d} (${list.length})`}>{list.map((s) => <Person key={s.id} s={s} />)}</Card>
            })}
          </div>
        ) : (
          <>
            {outside.map((n) => (
              <Card key={n} title={n} action={<span className="muted small">No staff profile</span>}><Branch name={n} seen={[]} /></Card>
            ))}
            {topStaff.map((s) => <Card key={s.id}><Person s={s} /><Branch name={s.full_name} seen={[s.id]} /></Card>)}
            {!!unlinked.length && <Card title={`No reporting line recorded (${unlinked.length})`}><p className="muted small" style={{ marginTop: 0 }}>Set "Reports to" on the Details tab of each profile.</p><div className="people-chips">{unlinked.map((s) => <Link key={s.id} to={`/staff/${s.id}?tab=details`}>{s.full_name}</Link>)}</div></Card>}
          </>
        )}
      </div>
    </>
  )
}
