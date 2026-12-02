import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { useData } from '../lib/store'
import { PageHead, Card, Stat, Empty, downloadFile, toCSV } from '../components/ui'
import { formEReport, fmtDate, parts, currentPosition, MONTHS, iso, monthRange, type Staff } from '../../supabase/functions/_shared/hr.ts'

export default function Reports() {
  const { staff, changes, today, settings } = useData()
  const thisYear = parts(today).y
  // Form E for year X is filed by 31 March of year X+1, so default to last year in Jan–Mar.
  const [year, setYear] = useState(parts(today).m <= 3 ? thisYear - 1 : thisYear)
  const rep = formEReport(staff, year)
  const minYear = Math.min(thisYear, ...staff.map((s) => parts(s.join_date).y))
  const years = Array.from({ length: thisYear - minYear + 1 }, (_, i) => thisYear - i)

  // Monthly headcount (staff employed on the last day of each month)
  const monthly = MONTHS.map((name, i) => {
    const { from, to } = monthRange(year, i + 1)
    return {
      name: name.slice(0, 3),
      headcount: staff.filter((s) => s.join_date <= to && (!s.end_date || s.end_date >= to)).length,
      joined: staff.filter((s) => s.join_date >= from && s.join_date <= to).length,
      left: staff.filter((s) => s.end_date && s.end_date >= from && s.end_date <= to).length,
      future: to > today && from > today,
    }
  })
  const maxHc = Math.max(1, ...monthly.map((x) => x.headcount))

  const exportCSV = () => {
    const rows = (title: string, list: Staff[], dateKey: 'join_date' | 'end_date') => [
      [title, list.length], ['Name', 'IC', 'Position', dateKey === 'join_date' ? 'Join date' : 'Last day', dateKey === 'end_date' ? 'Reason' : ''],
      ...list.map((s) => [s.full_name, s.ic_no, currentPosition(s, changes, iso(year, 12, 31)), s[dateKey], dateKey === 'end_date' ? s.end_type : '']), [],
    ]
    downloadFile(`form-e-${year}.csv`, toCSV([
      [`${settings.company_name} — Form E summary for ${year}`], [],
      ['Employees at 1 Jan', rep.atStart.length], ['New employees during year', rep.joined.length], ['Employees who left during year', rep.left.length], ['Employees at 31 Dec', rep.atEnd.length], [],
      ...rows('New employees', rep.joined, 'join_date'),
      ...rows('Employees who left', rep.left, 'end_date'),
      ...rows(`Employees at 31 Dec ${year}`, rep.atEnd, 'join_date'),
    ]), 'text/csv')
  }

  const List = ({ title, list, kind }: { title: string; list: Staff[]; kind: 'join' | 'leave' | 'all' }) => (
    <Card title={`${title} (${list.length})`}>
      {list.length === 0 ? <Empty title="None" /> : (
        <table className="table compact">
          <thead><tr><th>Name</th><th>IC</th><th>Position</th><th>{kind === 'leave' ? 'Last day' : 'Joined'}</th>{kind === 'leave' && <th>Reason</th>}</tr></thead>
          <tbody>
            {[...list].sort((a, b) => (kind === 'leave' ? (a.end_date || '').localeCompare(b.end_date || '') : a.join_date.localeCompare(b.join_date))).map((s) => (
              <tr key={s.id}>
                <td><Link to={`/staff/${s.id}`}>{s.full_name}</Link></td>
                <td className="nowrap">{s.ic_no || '—'}</td>
                <td>{currentPosition(s, changes, iso(year, 12, 31))}</td>
                <td className="nowrap">{fmtDate(kind === 'leave' ? s.end_date : s.join_date)}</td>
                {kind === 'leave' && <td>{s.end_type || '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )

  return (
    <>
      <PageHead title="Reports" sub="Form E (Borang E) summary: how many staff joined and left in a year. Submit to LHDN by 31 March." actions={<>
        <select className="input" value={year} onChange={(e) => setYear(+e.target.value)} aria-label="Year">{years.map((y) => <option key={y}>{y}</option>)}</select>
        <button className="btn" onClick={exportCSV}><Download size={16} /> Export CSV</button>
        <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print</button>
      </>} />
      <div className="print-only"><h2>{settings.company_name} — Form E summary {year}</h2></div>

      <div className="stats">
        <Stat label={`Employees at 1 Jan ${year}`} value={rep.atStart.length} tone="grey" />
        <Stat label="New employees" value={`+${rep.joined.length}`} tone="green" />
        <Stat label="Employees who left" value={`−${rep.left.length}`} tone="red" />
        <Stat label={`Employees at 31 Dec ${year}`} value={rep.atEnd.length} tone="blue" hint={year === thisYear ? 'Projected (includes known future dates)' : undefined} />
      </div>

      <Card title={`Headcount by month · ${year}`}>
        <div className="bars" role="img" aria-label={`Headcount by month in ${year}`}>
          {monthly.map((x) => (
            <div key={x.name} className={`bar-col ${x.future ? 'future' : ''}`} title={`${x.name}: ${x.headcount} staff, +${x.joined} joined, −${x.left} left`}>
              <div className="bar-num">{x.headcount}</div>
              <div className="bar" style={{ height: `${(x.headcount / maxHc) * 100}%` }} />
              <div className="bar-label">{x.name}</div>
              <div className="bar-delta small">{x.joined ? <span className="ok">+{x.joined}</span> : null}{x.left ? <span className="bad"> −{x.left}</span> : null}</div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid-2">
        <List title="New employees" list={rep.joined} kind="join" />
        <List title="Employees who left" list={rep.left} kind="leave" />
      </div>
      <List title={`All employees at 31 Dec ${year}`} list={rep.atEnd} kind="all" />
    </>
  )
}
