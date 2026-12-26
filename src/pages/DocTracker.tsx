import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import { useData, useDownload } from '../lib/store'
import { Card, PageHead, toCSV } from '../components/ui'
import { hasDocument, NOT_NEEDED, staffStatus, TRACKED_DOCS } from '../../supabase/functions/_shared/hr.ts'

export default function DocTracker() {
  const { staff, docs, today } = useData()
  const download = useDownload()
  const [missing, setMissing] = useState('')
  const [dept, setDept] = useState('')
  const [recent, setRecent] = useState(false)
  const depts = Array.from(new Set(staff.map((s) => s.department).filter(Boolean))).sort() as string[]
  const rows = staff
    .filter((s) => staffStatus(s, today) !== 'left' && (!dept || s.department === dept) && (!recent || s.join_date >= `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`))
    .map((s) => ({ s, has: Object.fromEntries(TRACKED_DOCS.map((d) => [d.key, hasDocument(s, d.key, docs)])) }))
    .filter((r) => !missing || !r.has[missing])
    .sort((a, b) => a.s.full_name.localeCompare(b.s.full_name))
  const exportCSV = () => download(`documents-${today}.csv`, toCSV([
    ['Staff', 'Department', ...TRACKED_DOCS.map((d) => d.label)],
    ...rows.map(({ s, has }) => [s.full_name, s.department, ...TRACKED_DOCS.map((d) => (has[d.key] ? 'Yes' : 'Missing'))]),
  ]), 'text/csv')
  return (
    <>
      <PageHead title="Staff documents" sub="Which papers are on file for each person." actions={<button className="btn" onClick={exportCSV}><Download size={16} /> Export CSV</button>} />
      <Card>
        <div className="filters">
          <select className="input" value={missing} onChange={(e) => setMissing(e.target.value)} aria-label="Missing document"><option value="">Everyone</option>{TRACKED_DOCS.map((d) => <option key={d.key} value={d.key}>Missing {d.label}</option>)}</select>
          <select className="input" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
          <label className="check"><input type="checkbox" checked={recent} onChange={(e) => setRecent(e.target.checked)} /> Joined in the last 12 months</label>
        </div>
        <div className="table-wrap">
          <table className="table hover">
            <thead><tr><th>Staff ({rows.length})</th>{TRACKED_DOCS.map((d) => <th key={d.key} className="vert">{d.label}</th>)}</tr></thead>
            <tbody>{rows.map(({ s, has }) => (
              <tr key={s.id}>
                <td><Link to={`/staff/${s.id}?tab=documents`}><strong>{s.full_name}</strong></Link><div className="muted small">{s.department}</div></td>
                {TRACKED_DOCS.map((d) => <td key={d.key} className="c">{s.checklist?.[d.task || d.key]?.note === NOT_NEEDED ? <span className="doc-no small">Not needed</span> : has[d.key] ? <span className="doc-yes" title="On file">✓</span> : <span className="doc-no small">Missing</span>}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="muted small">A missing mark means no such paper was found on file. Long-serving staff may have joined before CP22 copies, handbooks or TP3 forms were kept.</p>
      </Card>
    </>
  )
}
