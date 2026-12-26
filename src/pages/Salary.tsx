import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Trash2, TrendingUp } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { askConfirm } from '../components/confirm'
import { db } from '../lib/db'
import { PageHead, Card, Badge, Empty, Stat } from '../components/ui'
import { SalaryChangeModal } from '../components/Modals'
import { MONTHS, fmtDate, fmtMoney, iso, monthRange, parts, addMonths, type SalaryChange } from '../../supabase/functions/_shared/hr.ts'

export default function Salary() {
  const { staff, changes, today, reload } = useData()
  const toast = useToast()
  const [add, setAdd] = useState(false)
  const [params, setParams] = useSearchParams()
  useEffect(() => { if (params.get('add')) { setAdd(true); setParams({}, { replace: true }) } }, [params]) // eslint-disable-line
  const t = parts(today)
  const [month, setMonth] = useState(iso(t.y, t.m, 1).slice(0, 7))
  const [y, m] = month.split('-').map(Number)
  const r = monthRange(y, m)
  const byId = new Map(staff.map((s) => [s.id, s]))

  const inMonth = changes.filter((c) => c.effective_date >= r.from && c.effective_date <= r.to).sort((a, b) => a.effective_date.localeCompare(b.effective_date))
  const signedInMonth = changes.filter((c) => c.signed_date && c.signed_date >= r.from && c.signed_date <= r.to)
  const pending = changes.filter((c) => c.payroll_updated === false && c.effective_date <= addMonths(today, 2)).sort((a, b) => a.effective_date.localeCompare(b.effective_date))
  const totalIncrease = inMonth.reduce((n, c) => n + ((c.new_salary || 0) - (c.old_salary || 0)), 0)
  const history = [...changes].sort((a, b) => b.effective_date.localeCompare(a.effective_date))

  const toggle = async (c: SalaryChange) => {
    try { await db.update<SalaryChange>('salary_changes', c.id, { payroll_updated: !c.payroll_updated }); await reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  const del = async (c: SalaryChange) => {
    if (!await askConfirm('Delete this record?')) return
    await db.remove('salary_changes', c.id)
    await reload()
  }

  const Row = ({ c }: { c: SalaryChange }) => {
    const s = byId.get(c.staff_id)
    return (
      <tr>
        <td><Link to={`/staff/${c.staff_id}`}><strong>{s?.full_name}</strong></Link>{c.notes && <div className="muted small">{c.notes}</div>}</td>
        <td className="cap">{c.change_type}{c.new_position ? <div className="muted small">→ {c.new_position}</div> : null}</td>
        <td className="nowrap">{fmtMoney(c.old_salary)} → <strong>{fmtMoney(c.new_salary)}</strong></td>
        <td className="nowrap">{fmtDate(c.signed_date)}</td>
        <td className="nowrap">{fmtDate(c.effective_date)} {c.effective_date > today && <Badge tone="blue">upcoming</Badge>}</td>
        <td><label className="check"><input type="checkbox" checked={!!c.payroll_updated} onChange={() => toggle(c)} /> {c.payroll_updated ? 'Updated' : c.payroll_updated === null ? 'Not known' : 'Pending'}</label></td>
        <td><button className="icon-btn" onClick={() => del(c)} title="Delete"><Trash2 size={14} /></button></td>
      </tr>
    )
  }
  const head = <thead><tr><th>Staff</th><th>Type</th><th>Salary</th><th>Letter signed</th><th>Effective</th><th>Payroll</th><th></th></tr></thead>

  return (
    <>
      <PageHead title="Pay changes" sub="Raises, promotions and other changes, by the payroll month they start." actions={
        <button className="btn btn-primary" onClick={() => setAdd(true)}><Plus size={16} /> Record a pay change</button>
      } />

      <div className="month-bar">
        <button className="btn btn-sm" onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}>‹</button>
        <input type="month" className="input input-sm" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <button className="btn btn-sm" onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}>›</button>
      </div>

      <div className="stats">
        <Stat label={`Staff with new rate in ${MONTHS[m - 1]} ${y}`} value={inMonth.length} icon={<TrendingUp size={20} />} tone="purple" />
        <Stat label="Total monthly increase" value={fmtMoney(totalIncrease)} tone="green" />
        <Stat label={`Letters signed in ${MONTHS[m - 1]}`} value={signedInMonth.length} tone="blue" />
        <Stat label="Payroll updates pending" value={pending.length} tone={pending.length ? 'amber' : 'grey'} />
      </div>

      <Card title={`New rates effective in ${MONTHS[m - 1]} ${y}`}>
        {inMonth.length === 0 ? <Empty title="No rate changes this month" /> : <div className="table-wrap"><table className="table">{head}<tbody>{inMonth.map((c) => <Row key={c.id} c={c} />)}</tbody></table></div>}
      </Card>

      {pending.length > 0 && (
        <Card title="Payroll not yet updated">
          <div className="table-wrap"><table className="table">{head}<tbody>{pending.map((c) => <Row key={c.id} c={c} />)}</tbody></table></div>
        </Card>
      )}

      <Card title="All history">
        {history.length === 0 ? <Empty title="No increments recorded yet" /> : <div className="table-wrap"><table className="table">{head}<tbody>{history.map((c) => <Row key={c.id} c={c} />)}</tbody></table></div>}
      </Card>
      {add && <SalaryChangeModal onClose={() => setAdd(false)} />}
    </>
  )
}
