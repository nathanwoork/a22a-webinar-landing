import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { useData, useDownload } from '../lib/store'
import { canPrint } from '../lib/browser'
import { PageHead, Card, Stat, Empty, toCSV } from '../components/ui'
import { formEReport, fmtDate, NO_DATA, fmtMoney, parts, currentPosition, currentSalary, salaryIsStale, isActive, between, addMonths, leaveDaysInRange, LEAVE_TYPES, MONTHS, iso, monthRange, type Staff } from '../../supabase/functions/_shared/hr.ts'

export default function Reports() {
  const { staff: all, changes, today, settings } = useData()
  const download = useDownload()
  // People whose status isn't settled can't be placed in a year, so they are left out and counted separately.
  const staff = all.filter((s) => !s.status_unclear)
  const unclear = all.length - staff.length
  const undated = staff.filter((s) => !s.join_date).length
  const thisYear = parts(today).y
  // Form E for year X is filed by 31 March of year X+1, so default to last year in Jan–Mar.
  const [year, setYear] = useState(parts(today).m <= 3 ? thisYear - 1 : thisYear)
  const rep = formEReport(staff, year)
  const minYear = Math.min(thisYear, ...staff.filter((s) => s.join_date).map((s) => parts(s.join_date).y))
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
    download(`form-e-${year}.csv`, toCSV([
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
                <td className="nowrap">{kind === 'leave' ? fmtDate(s.end_date) : s.join_date ? fmtDate(s.join_date) : NO_DATA}</td>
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
        {canPrint() && <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print</button>}
      </>} />
      <div className="print-only"><h2>{settings.company_name} — Form E summary {year}</h2></div>

      {(unclear > 0 || undated > 0) && <div className="callout">{[unclear > 0 && `${unclear} people marked "To confirm" are not counted.`, undated > 0 && `${undated} with no join date recorded ${undated > 1 ? 'are' : 'is'} counted as already employed.`].filter(Boolean).join(' ')} <Link to="/review">Settle these</Link> before using the figures for Form E.</div>}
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

      <YearFigures year={year} staff={staff} />

      <div className="grid-2">
        <List title="New employees" list={rep.joined} kind="join" />
        <List title="Employees who left" list={rep.left} kind="leave" />
      </div>
      <List title={`All employees at 31 Dec ${year}`} list={rep.atEnd} kind="all" />
    </>
  )
}

const short = (n: number) => (n >= 1e5 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)))

/** Turnover, leave and basic payroll for the year. */
function YearFigures({ year, staff }: { year: number; staff: Staff[] }) {
  const { changes, leave, today } = useData()
  const from = iso(year, 1, 1), to = iso(year, 12, 31)
  const byType = LEAVE_TYPES
    .map((t) => ({ ...t, days: Math.round(leave.filter((l) => l.leave_type === t.key).reduce((n, l) => n + Math.max(0, leaveDaysInRange(l, from, to)), 0) * 10) / 10 }))
    .filter((t) => t.days > 0)
  const maxDays = Math.max(1, ...byType.map((t) => t.days))
  const totalDays = Math.round(byType.reduce((n, t) => n + t.days, 0) * 10) / 10
  const payroll = MONTHS.map((name, i) => {
    const end = monthRange(year, i + 1).to
    const total = staff.filter((s) => s.join_date <= end && (!s.end_date || s.end_date >= end)).reduce((n, s) => n + (Number(currentSalary(s, changes, end)) || 0), 0)
    return { name: name.slice(0, 3), total, future: end > today }
  })
  const maxPay = Math.max(1, ...payroll.map((p) => p.total))
  const employed = (d: string) => staff.filter((s) => s.join_date <= d && (!s.end_date || s.end_date >= d)).length
  const leavers = staff.filter((s) => s.end_date && s.end_date >= from && s.end_date <= to).length
  const average = (employed(from) + employed(to)) / 2
  const latest = payroll.filter((p) => !p.future && p.total).pop()

  const active = staff.filter((s) => isActive(s, today))
  const noPay = active.filter((s) => currentSalary(s, changes, today) == null).length
  const stale = active.filter((s) => salaryIsStale(s, changes, today))
  const near60 = active
    .filter((s) => s.dob && between(s.dob, addMonths(today, 12)).years >= 60)
    .map((s) => ({ s, on: addMonths(s.dob!, 720) }))
    .sort((a, b) => a.on.localeCompare(b.on))

  return (
    <>
      <div className="stats">
        <Stat label={`Staff turnover in ${year}`} value={`${average ? Math.round((leavers / average) * 1000) / 10 : 0}%`} tone="red" hint={`${leavers} left, average headcount ${Math.round(average * 10) / 10}`} />
        <Stat label="Leave days taken" value={totalDays} tone="amber" hint="Across all leave types" />
        <Stat label="Leave days per person" value={average ? Math.round((totalDays / average) * 10) / 10 : 0} tone="grey" />
        <Stat label="Monthly basic payroll" value={latest ? fmtMoney(latest.total) : '—'} tone="blue" hint={latest ? `End of ${latest.name}${noPay ? `, without ${noPay} whose pay isn't recorded` : ''}` : undefined} />
      </div>
      <div className="grid-2">
        <Card title={`Leave days by type · ${year}`}>
          {byType.length ? (
            <div className="mw-rows" role="img" aria-label={`Leave days by type in ${year}`}>
              {byType.map((t) => <div key={t.key} className="mw-row"><span className="mw-lab">{t.label}</span><span className="mw-track"><span className={`mw-fill ${t.key === 'annual' ? 'mw-y' : ''}`} style={{ width: `${(t.days / maxDays) * 100}%` }} /></span><span className="mw-val">{t.days}</span></div>)}
            </div>
          ) : <p className="muted">No leave recorded in {year}.</p>}
        </Card>
        <Card title={`Basic payroll by month · ${year}`}>
          <div className="bars mw-pay" role="img" aria-label={`Total basic salary by month in ${year}`}>
            {payroll.map((p) => <div key={p.name} className={`bar-col ${p.future ? 'future' : ''}`} title={`${p.name}: ${fmtMoney(p.total)}`}><div className="bar-num">{p.total ? short(p.total) : ''}</div><div className="bar" style={{ height: `${(p.total / maxPay) * 100}%` }} /><div className="bar-label">{p.name}</div></div>)}
          </div>
        </Card>
        <Card title={`Aged 60 or turning 60 within a year (${near60.length})`}>
          {near60.length ? <table className="table compact"><thead><tr><th>Name</th><th>Turns 60 on</th></tr></thead><tbody>{near60.map(({ s, on }) => <tr key={s.id}><td><Link to={`/staff/${s.id}`}>{s.full_name}</Link></td><td className="nowrap">{fmtDate(on)}</td></tr>)}</tbody></table> : <p className="muted">Nobody.</p>}
          <p className="muted small">The staff handbook sets retirement at 60.</p>
        </Card>
        <Card title={`Pay figures over two years old (${stale.length})`}>
          {stale.length ? <><p className="muted small" style={{ marginTop: 0 }}>No newer pay letter is recorded, so payroll totals may be low.</p><div className="people-chips">{stale.map((s) => <Link key={s.id} to={`/staff/${s.id}?tab=pay`}>{s.full_name}</Link>)}</div></> : <p className="muted">None.</p>}
        </Card>
      </div>
    </>
  )
}
