import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ListPlus } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { leaveBalance } from '../lib/leave'
import { Badge, Card, Empty, Input, Modal } from './ui'
import { isActive, iso, parts, type Staff } from '../../supabase/functions/_shared/hr.ts'

/** People who had leave in that year: still here, or leaving during it. */
export const onLeaveList = (staff: Staff[], year: number, today: string) => staff
  .filter((s) => (isActive(s, today) || (s.end_date && s.end_date >= iso(year, 1, 1) && s.end_date >= today)) && !(s.join_date > iso(year, 12, 31)))
  .sort((a, b) => a.full_name.localeCompare(b.full_name))

export function LeaveBalances({ year, setYear, onSetup }: { year: number; setYear: (y: number) => void; onSetup: () => void }) {
  const { staff, leave, settings, today } = useData()
  const [dept, setDept] = useState('')
  const [find, setFind] = useState('')
  const now = parts(today).y
  const all = onLeaveList(staff, year, today)
  const depts = Array.from(new Set(all.map((s) => s.department).filter(Boolean) as string[])).sort()
  const rows = all.filter((s) => (!dept || s.department === dept) && s.full_name.toLowerCase().includes(find.trim().toLowerCase())).map((s) => ({ s, b: leaveBalance(s, leave, settings, year, today) }))
  const unknown = all.filter((s) => !leaveBalance(s, leave, settings, year, today).tracked).length
  const years = Array.from(new Set([now + 1, now, now - 1]))
  return (
    <Card title="Leave balances" action={<div className="row-gap">
      <select className="input input-sm" value={year} onChange={(e) => setYear(+e.target.value)} aria-label="Year">{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      <button className="btn btn-sm" onClick={onSetup}><ListPlus size={14} /> Enter days taken</button>
    </div>}>
      {unknown > 0 && <div className="callout"><strong>{unknown} {unknown === 1 ? 'person has' : 'people have'} no {year} leave entered yet.</strong> Type in the days each person took to see what is left and what carries over. <button className="link" onClick={onSetup}>Enter {year} totals</button></div>}
      <div className="row-gap leave-filter no-print">
        <Input className="input input-sm" type="search" placeholder="Find a person" aria-label="Find a person" value={find} onChange={(e) => setFind(e.target.value)} />
        <select className="input input-sm" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</select>
      </div>
      {!rows.length ? <Empty title="Nobody matches" /> : <div className="table-wrap"><table className="table compact">
        <thead><tr><th>Staff</th><th className="num">Annual left</th><th className="num" title="Earned month by month up to today, less days used">Earned, not used</th><th className="num">Entitled</th><th className="num">Carried over</th><th className="num">Taken</th><th className="num">Booked</th><th className="num">MC left</th></tr></thead>
        <tbody>{rows.map(({ s, b }) => (
          <tr key={s.id}>
            <td><Link to={`/staff/${s.id}?tab=leave`}>{s.full_name}</Link>{b.assumed && <div className="muted small">No join date, so the lowest entitlement is used</div>}</td>
            <td className="num">{!b.tracked ? <span className="muted">Not known</span> : b.left < 0 ? <Badge tone="red">{b.left}</Badge> : <strong>{b.left}</strong>}</td>
            <td className="num">{b.tracked ? b.now : '·'}</td>
            <td className="num">{b.entitled}</td>
            <td className="num">{b.tracked && b.carryUnknown ? <span className="muted" title={`Enter the days taken in ${year - 1} first`}>Not known</span> : b.carried || '·'}</td>
            <td className="num">{b.taken || '·'}</td>
            <td className="num">{b.booked || '·'}</td>
            <td className="num">{!b.tracked ? '·' : b.sick.left < 0 ? <Badge tone="red">{b.sick.left}</Badge> : b.sick.left}</td>
          </tr>
        ))}</tbody>
      </table></div>}
      <p className="muted small">{year === now ? 'Annual left covers the whole year, after leave already booked. ' : ''}Entitled follows length of service, or the figure set on the person's profile, and is reduced for people who join or leave during the year.</p>
    </Card>
  )
}

type Row = { annual_taken: string; mc_taken: string; carried: string }

/** One table to type in the days people used before leave was recorded here. */
export function LeaveSetupModal({ year: first, staffId, onClose }: { year: number; staffId?: string; onClose: () => void }) {
  const { staff, leave, settings, today, reload } = useData()
  const toast = useToast()
  const [year, setYear] = useState(first)
  const [busy, setBusy] = useState(false)
  const [edits, setEdits] = useState<Record<string, Partial<Row>>>({})
  const list = staffId ? staff.filter((s) => s.id === staffId) : onLeaveList(staff, year, today)
  const saved = (s: Staff): Row => {
    const v = s.leave_setup?.[year]
    return { annual_taken: String(v?.annual_taken ?? ''), mc_taken: String(v?.mc_taken ?? ''), carried: String(v?.carried ?? '') }
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      let n = 0
      for (const s of list) {
        const e = edits[s.id], was = saved(s)
        if (!e || (Object.keys(e) as (keyof Row)[]).every((k) => e[k] === was[k])) continue
        const v = { ...was, ...e }
        const num = (x: string) => (x.trim() === '' ? null : Number(x))
        await db.update<Staff>('staff', s.id, { leave_setup: { ...(s.leave_setup || {}), [year]: { annual_taken: num(v.annual_taken), mc_taken: num(v.mc_taken), carried: num(v.carried) } } })
        n++
      }
      await reload()
      toast(n ? `Saved for ${n} ${n === 1 ? 'person' : 'people'}` : 'Nothing changed')
      onClose()
    } catch (err) { toast((err as Error).message, 'error') } finally { setBusy(false) }
  }
  const cell = (s: Staff, k: keyof Row, label: string) => (
    <td className="num"><Input className="input input-sm num-in" type="number" min={0} max={366} step={0.5} inputMode="decimal" aria-label={`${label}: ${s.full_name}`} value={edits[s.id]?.[k] ?? saved(s)[k]} onChange={(e) => setEdits({ ...edits, [s.id]: { ...edits[s.id], [k]: e.target.value } })} /></td>
  )
  const now = parts(today).y
  return (
    <Modal wide title={`Days taken in ${year}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="leavesetup" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      <form id="leavesetup" onSubmit={save}>
        <p className="muted" style={{ marginTop: 0 }}>Type 0 if someone took none. Leave a box empty if you don't know yet, and come back to it later. Don't count days already recorded here, as they are added for you.</p>
        <div className="row-gap" style={{ marginBottom: 10 }}><label className="small" htmlFor="setupyear">Year</label><select id="setupyear" className="input input-sm" value={year} onChange={(e) => { setYear(+e.target.value); setEdits({}) }}>{Array.from(new Set([first, now - 1, now, now + 1])).sort().map((y) => <option key={y}>{y}</option>)}</select></div>
        <div className="table-wrap"><table className="table compact">
          <thead><tr><th>Staff</th><th className="num">Annual taken</th><th className="num">MC taken</th><th className="num">Brought in from {year - 1}</th><th className="num">Already recorded</th></tr></thead>
          <tbody>{list.map((s) => {
            const b = leaveBalance({ ...s, leave_setup: null }, leave, settings, year, today)
            return <tr key={s.id}><td>{s.full_name}</td>{cell(s, 'annual_taken', 'Annual days taken')}{cell(s, 'mc_taken', 'MC days taken')}{cell(s, 'carried', `Days brought in from ${year - 1}`)}<td className="num muted">{b.taken + b.booked || '·'}</td></tr>
          })}</tbody>
        </table></div>
      </form>
    </Modal>
  )
}
