import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Download, Users } from 'lucide-react'
import { useData, useDownload } from '../lib/store'
import { PageHead, Card, StatusBadge, Avatar, Empty, Input, toCSV } from '../components/ui'
import { currentPosition, currentSalary, fmtDate, NO_DATA, probationEnd, serviceLabel, staffStatus, STATUS_LABEL, type StaffStatus } from '../../supabase/functions/_shared/hr.ts'

export default function StaffList() {
  const { staff, changes, today } = useData()
  const nav = useNavigate()
  const download = useDownload()
  const [q, setQ] = useState('')
  const [params] = useSearchParams()
  const asked = (params.get('status') || 'current') as 'current' | 'joined' | StaffStatus | 'all'
  const [status, setStatus] = useState(asked)
  useEffect(() => { setStatus(asked) }, [asked])
  const [sort, setSort] = useState<'name' | 'newest' | 'longest'>('name')
  const [dept, setDept] = useState('')

  const depts = Array.from(new Set(staff.map((s) => s.department).filter(Boolean))) as string[]

  const rows = useMemo(() => {
    const t = q.toLowerCase()
    return staff
      .map((s) => ({ s, st: staffStatus(s, today) }))
      .filter(({ s, st }) =>
        (status === 'all' || (status === 'current' ? st !== 'left' : status === 'joined' ? !s.status_unclear && s.join_date.slice(0, 4) === today.slice(0, 4) && s.join_date <= today : st === status)) &&
        (!dept || s.department === dept) &&
        (!t || [s.full_name, s.preferred_name, s.ic_no, s.position, s.email].some((v) => v?.toLowerCase().includes(t))),
      )
      .sort((a, b) => (sort === 'newest' ? b.s.join_date.localeCompare(a.s.join_date) : sort === 'longest' ? (a.s.join_date || '9').localeCompare(b.s.join_date || '9') : 0) || a.s.full_name.localeCompare(b.s.full_name))
  }, [staff, q, status, dept, sort, today])

  const exportCSV = () => {
    download(`staff-list-${today}.csv`, toCSV([
      ['Name', 'Preferred name', 'IC', 'Position', 'Department', 'Type', 'Reports to', 'Join date', 'Confirmed', 'Contract ends', 'End date', 'Status', 'Current salary', 'Phone', 'Email'],
      ...rows.map(({ s, st }) => [s.full_name, s.preferred_name, s.ic_no, currentPosition(s, changes, today), s.department, s.employment_type, s.reports_to, s.join_date, s.confirmed_date, s.contract_end, s.end_date, STATUS_LABEL[st], currentSalary(s, changes, today), s.phone, s.email]),
    ]), 'text/csv')
  }

  return (
    <>
      <PageHead title="Staff" sub={`${rows.length} shown`} actions={<>
        <button className="btn" onClick={exportCSV}><Download size={16} /> Export CSV</button>
        <Link to="/staff/new" className="btn btn-primary"><Plus size={16} /> Add staff</Link>
      </>} />
      <Card>
        <div className="filters">
          <Input placeholder="Filter by name, IC, position…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="current">Current staff</option>
            <option value="joined">Joined this year</option>
            <option value="all">All (incl. left)</option>
            {(Object.keys(STATUS_LABEL) as StaffStatus[]).map((k) => <option key={k} value={k}>{STATUS_LABEL[k]}</option>)}
          </select>
          <select className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">All departments</option>
            {depts.map((d) => <option key={d}>{d}</option>)}
          </select>
          <select className="input" aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="name">Sort by name</option><option value="newest">Newest first</option><option value="longest">Longest serving first</option>
          </select>
        </div>
        {rows.length === 0 ? <Empty icon={<Users size={28} />} title="No staff match">Try another filter, or add a new staff member.</Empty> : (
          <div className="table-wrap">
            <table className="table hover">
              <thead><tr><th>Name</th><th>Position</th><th>Joined</th><th>Service</th><th>Status</th><th>Probation / confirmed</th></tr></thead>
              <tbody>
                {rows.map(({ s, st }) => (
                  <tr key={s.id} onClick={() => nav(`/staff/${s.id}`)} className="clickable">
                    <td>
                      <div className="name-cell">
                        <Avatar name={s.full_name} size={32} />
                        <div><Link to={`/staff/${s.id}`} onClick={(e) => e.stopPropagation()}><strong>{s.full_name}</strong></Link><div className="muted small">{s.preferred_name || s.reports_to && `Reports to ${s.reports_to}` || s.employment_type}</div></div>
                      </div>
                    </td>
                    <td>{currentPosition(s, changes, today)}<div className="muted small">{s.department}</div></td>
                    <td className="nowrap">{s.join_date ? fmtDate(s.join_date) : NO_DATA}</td>
                    <td className="nowrap">{serviceLabel(s.join_date, s.end_date && s.end_date < today ? s.end_date : today)}</td>
                    <td><StatusBadge status={st} /></td>
                    <td className="nowrap small">{s.confirmed_date ? `Confirmed ${fmtDate(s.confirmed_date)}` : st === 'left' || !s.join_date ? '—' : st === 'confirmed' ? 'Date not recorded' : `Ends ${fmtDate(probationEnd(s))}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
