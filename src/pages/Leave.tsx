import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Download, Printer, Pencil, Trash2 } from 'lucide-react'
import { useData, useDownload } from '../lib/store'
import { askConfirm } from '../components/confirm'
import { canPrint } from '../lib/browser'
import { db } from '../lib/db'
import { PageHead, Card, Empty, Tabs, toCSV } from '../components/ui'
import { LeaveModal } from '../components/Modals'
import { LeaveBalances, LeaveSetupModal } from '../components/LeaveBalances'
import { LEAVE_TYPES, MONTHS, addMonths, fmtDate, leaveDaysInRange, monthRange, parts, iso, type LeaveRecord } from '../../supabase/functions/_shared/hr.ts'

export default function Leave() {
  const { staff, leave, today, settings, reload } = useData()
  const download = useDownload()
  const [params, setParams] = useSearchParams()
  const [add, setAdd] = useState(params.get('add') === '1')
  useEffect(() => { if (params.get('add')) setAdd(true) }, [params])
  const [edit, setEdit] = useState<LeaveRecord | null>(null)
  const t = parts(today)
  const tab = params.get('tab') === 'month' ? 'month' : 'balances'
  const [year, setYear] = useState(t.y)
  const setup = Number(params.get('setup')) || 0
  const setSetup = (v: number) => { if (v) params.set('setup', String(v)); else params.delete('setup'); setParams(params, { replace: true }) }
  const [month, setMonth] = useState(iso(t.y, t.m, 1).slice(0, 7))
  const [y, m] = month.split('-').map(Number)
  const r = monthRange(y, m)
  const byId = new Map(staff.map((s) => [s.id, s]))

  const records = leave.filter((l) => leaveDaysInRange(l, r.from, r.to) > 0).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const staffIds = Array.from(new Set(records.map((l) => l.staff_id))).sort((a, b) => (byId.get(a)?.full_name || '').localeCompare(byId.get(b)?.full_name || ''))
  const cell = (sid: string, type: string) => records.filter((l) => l.staff_id === sid && l.leave_type === type).reduce((n, l) => n + leaveDaysInRange(l, r.from, r.to), 0)
  const typesUsed = LEAVE_TYPES.filter((lt) => records.some((l) => l.leave_type === lt.key))
  const cols = typesUsed.length ? typesUsed : LEAVE_TYPES.slice(0, 3)
  const round = (n: number) => Math.round(n * 10) / 10

  const exportCSV = () => {
    download(`leave-summary-${month}.csv`, toCSV([
      [`Leave summary — ${MONTHS[m - 1]} ${y}`],
      ['Staff', ...LEAVE_TYPES.map((lt) => lt.label), 'Total'],
      ...staffIds.map((sid) => {
        const v = LEAVE_TYPES.map((lt) => round(cell(sid, lt.key)))
        return [byId.get(sid)?.full_name, ...v, round(v.reduce((a, b) => a + b, 0))]
      }),
      [],
      ['Details'],
      ['Staff', 'Type', 'From', 'To', 'Days (this month)', 'Reason'],
      ...records.map((l) => [byId.get(l.staff_id)?.full_name, LEAVE_TYPES.find((x) => x.key === l.leave_type)?.label, l.start_date, l.end_date, leaveDaysInRange(l, r.from, r.to), l.reason]),
    ]), 'text/csv')
  }

  const del = async (l: LeaveRecord) => {
    if (!await askConfirm('Delete this leave record?')) return
    await db.remove('leave_records', l.id)
    await reload()
  }

  return (
    <>
      <PageHead title="Leave & MC" sub="Record each application. Balances and the monthly summary update themselves." actions={<>
        {tab === 'month' && <button className="btn" onClick={exportCSV}><Download size={16} /> Export CSV</button>}
        {tab === 'month' && canPrint() && <button className="btn" onClick={() => window.print()}><Printer size={16} /> Print</button>}
        <button className="btn btn-primary" onClick={() => setAdd(true)}><Plus size={16} /> Record leave / MC</button>
      </>} />

      <Tabs value={tab} onChange={(k) => setParams(k === 'month' ? { tab: k } : {}, { replace: true })} tabs={[{ key: 'balances', label: 'Balances' }, { key: 'month', label: 'By month' }]} />
      <div className="tab-body">
      {tab === 'balances' ? <LeaveBalances year={year} setYear={setYear} onSetup={() => setSetup(year)} /> : <>
      <div className="month-bar no-print">
        <button className="btn btn-sm" onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}>‹</button>
        <input type="month" className="input input-sm" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <button className="btn btn-sm" onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}>›</button>
      </div>

      <div className="print-only"><h2>{settings.company_name} — Leave summary {MONTHS[m - 1]} {y}</h2></div>

      <div className="leave-mini" style={{ marginBottom: 16 }}>
        {LEAVE_TYPES.map((lt) => {
          const d = round(records.filter((l) => l.leave_type === lt.key).reduce((n, l) => n + leaveDaysInRange(l, r.from, r.to), 0))
          return <div key={lt.key} className={`leave-chip lt-${lt.key} ${d ? '' : 'zero'}`}><strong>{d}</strong><span>{lt.label}</span></div>
        })}
      </div>

      <Card title={`Monthly summary · ${MONTHS[m - 1]} ${y}`}>
        {staffIds.length === 0 ? <Empty title="No leave recorded this month" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Staff</th>{cols.map((lt) => <th key={lt.key} className="num">{lt.label}</th>)}<th className="num">Total days</th></tr></thead>
              <tbody>
                {staffIds.map((sid) => {
                  const v = cols.map((lt) => round(cell(sid, lt.key)))
                  return (
                    <tr key={sid}>
                      <td><Link to={`/staff/${sid}?tab=leave`}>{byId.get(sid)?.full_name}</Link></td>
                      {v.map((d, i) => <td key={i} className="num">{d || '·'}</td>)}
                      <td className="num"><strong>{round(v.reduce((a, b) => a + b, 0))}</strong></td>
                    </tr>
                  )
                })}
                <tr className="total-row">
                  <td>Total</td>
                  {cols.map((lt) => <td key={lt.key} className="num">{round(staffIds.reduce((n, sid) => n + cell(sid, lt.key), 0)) || '·'}</td>)}
                  <td className="num">{round(staffIds.reduce((n, sid) => n + cols.reduce((k, lt) => k + cell(sid, lt.key), 0), 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Applications this month">
        {records.length === 0 ? <Empty title="Nothing yet" /> : (
          <table className="table">
            <thead><tr><th>Staff</th><th>Type</th><th>Dates</th><th className="num">Days</th><th>Reason</th><th className="no-print"></th></tr></thead>
            <tbody>
              {records.map((l) => (
                <tr key={l.id}>
                  <td>{byId.get(l.staff_id)?.full_name}</td>
                  <td><span className={`lt-tag lt-${l.leave_type}`}>{LEAVE_TYPES.find((x) => x.key === l.leave_type)?.short}</span></td>
                  <td className="nowrap">{fmtDate(l.start_date)}{l.end_date !== l.start_date ? ` – ${fmtDate(l.end_date)}` : ''}</td>
                  <td className="num">{l.days}</td>
                  <td>{l.reason || '—'}</td>
                  <td className="nowrap no-print">
                    <button className="icon-btn" onClick={() => setEdit(l)} title="Edit"><Pencil size={14} /></button>
                    <button className="icon-btn" onClick={() => del(l)} title="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      </>}
      </div>
      {setup > 0 && <LeaveSetupModal year={setup} onClose={() => setSetup(0)} />}
      {add && <LeaveModal onClose={() => { setAdd(false); if (params.get('add')) { params.delete('add'); setParams(params, { replace: true }) } }} />}
      {edit && <LeaveModal record={edit} onClose={() => setEdit(null)} />}
    </>
  )
}
