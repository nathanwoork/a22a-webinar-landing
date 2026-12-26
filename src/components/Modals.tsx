import { useState } from 'react'
import { awayTogether, leaveBalance } from '../lib/leave'
import { useNavigate } from 'react-router-dom'
import { Copy, MessageCircle, Mail, RefreshCw } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { calendarFor } from '../lib/workweek'
import { MIN_WAGE } from '../lib/compliance'
import { db, storagePath, getConnection, isPublicKey } from '../lib/db'
import { Modal, Field, Input, Select, Textarea } from './ui'
import {
  currentPosition, currentSalary, suggestDays, LEAVE_TYPES, DOC_TYPES, parts, addMonths, iso, between, fmtMoney, leaveDaysInRange, 
  type Staff, type SalaryChange, type ChangeType, type LeaveRecord, type LeaveType, type StaffDoc,
} from '../../supabase/functions/_shared/hr.ts'

// ---------- Salary / position change ----------

export function SalaryChangeModal({ staffId, onClose }: { staffId?: string; onClose: () => void }) {
  const { staff, changes, today, reload } = useData()
  const toast = useToast()
  const nav = useNavigate()
  const current = staff.filter((s) => !s.end_date || s.end_date >= today).sort((a, b) => a.full_name.localeCompare(b.full_name))
  const [sid, setSid] = useState(staffId || '')
  const s = staff.find((x) => x.id === sid)
  const firstOfNext = addMonths(iso(parts(today).y, parts(today).m, 1), 1)
  const [f, setF] = useState({
    change_type: 'increment' as ChangeType,
    old_salary: s ? String(currentSalary(s, changes, today) ?? '') : '',
    new_salary: '',
    new_position: '',
    signed_date: today,
    effective_date: firstOfNext,
    notes: '',
  })
  const [letter, setLetter] = useState(true)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  const pick = (id: string) => {
    setSid(id)
    const p = staff.find((x) => x.id === id)
    setF((x) => ({ ...x, old_salary: p ? String(currentSalary(p, changes, today) ?? '') : '' }))
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!s) return
    setBusy(true)
    try {
      const row: Partial<SalaryChange> = {
        staff_id: s.id,
        change_type: f.change_type,
        old_salary: f.old_salary ? Number(f.old_salary) : null,
        new_salary: f.new_salary ? Number(f.new_salary) : null,
        old_position: f.change_type === 'promotion' ? currentPosition(s, changes, today) : null,
        new_position: f.change_type === 'promotion' ? f.new_position || null : null,
        signed_date: f.signed_date || null,
        effective_date: f.effective_date,
        payroll_updated: false,
        notes: f.notes || null,
      }
      await db.insert('salary_changes', row)
      await reload()
      toast('Change recorded — you will be reminded when it takes effect')
      onClose()
      if (letter && (f.change_type === 'increment' || f.change_type === 'promotion')) {
        const p = new URLSearchParams({ staff: s.id, type: f.change_type, old_salary: f.old_salary, new_salary: f.new_salary, effective_date: f.effective_date, new_position: f.new_position })
        nav(`/letters?${p}`)
      }
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Record increment / promotion" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="salform" disabled={busy || !s}>Save</button></>}>
      <form id="salform" onSubmit={save} className="form-grid">
        {!staffId && (
          <Field label="Staff *" wide>
            <Select required value={sid} onChange={(e) => pick(e.target.value)}>
              <option value="">Select staff…</option>
              {current.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Type">
          <Select value={f.change_type} onChange={set('change_type')}>
            <option value="increment">Increment</option><option value="promotion">Promotion</option>
            <option value="adjustment">Adjustment</option><option value="decrement">Decrement</option>
          </Select>
        </Field>
        {f.change_type === 'promotion' && <Field label="New position *"><Input required value={f.new_position} onChange={set('new_position')} placeholder={s ? `Currently ${currentPosition(s, changes, today)}` : ''} /></Field>}
        <Field label="Current salary (RM)"><Input type="number" step="0.01" value={f.old_salary} onChange={set('old_salary')} /></Field>
        <Field label="New salary (RM) *"><Input type="number" step="0.01" required={f.change_type !== 'promotion'} value={f.new_salary} onChange={set('new_salary')} /></Field>
        {Number(f.new_salary) > 0 && Number(f.new_salary) < MIN_WAGE && <p className="warn-note field-wide" role="status">This is below the minimum wage of {fmtMoney(MIN_WAGE)} a month.</p>}
        <Field label="Letter signed on"><Input type="date" value={f.signed_date} onChange={set('signed_date')} /></Field>
        <Field label="New rate effective from *" hint="Payroll month the new rate starts"><Input type="date" required value={f.effective_date} onChange={set('effective_date')} /></Field>
        <Field label="Notes" wide><Input value={f.notes} onChange={set('notes')} placeholder="e.g. Annual review 2026" /></Field>
        {(f.change_type === 'increment' || f.change_type === 'promotion') && (
          <label className="check field-wide"><input type="checkbox" checked={letter} onChange={(e) => setLetter(e.target.checked)} /> Prepare the {f.change_type} letter next</label>
        )}
      </form>
    </Modal>
  )
}

// ---------- Leave ----------

export function LeaveModal({ staffId, record, onClose }: { staffId?: string; record?: LeaveRecord; onClose: () => void }) {
  const { staff, leave, today, settings, reload } = useData()
  const toast = useToast()
  const current = staff.filter((s) => !s.end_date || s.end_date >= addMonths(today, -2)).sort((a, b) => a.full_name.localeCompare(b.full_name))
  const [f, setF] = useState({
    staff_id: record?.staff_id || staffId || '',
    leave_type: (record?.leave_type || 'annual') as LeaveType,
    start_date: record?.start_date || today,
    end_date: record?.end_date || today,
    days: String(record?.days ?? 1),
    reason: record?.reason || '',
  })
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  const calendar = (id: string) => calendarFor(settings, staff.find((x) => x.id === id)?.department)
  const others = leave.filter((l) => l.id !== record?.id)
  const usesAnnual = f.leave_type === 'annual' || (f.leave_type === 'emergency' && settings.emergency_uses_annual)
  const person = staff.find((x) => x.id === f.staff_id)
  const balance = person && leaveBalance(person, others, settings, parts(f.start_date).y, today)
  const together = person && f.leave_type === 'annual' ? awayTogether(person, staff, others, f.start_date, f.end_date) : []
  // Warns, but never blocks, when a record goes past the legal or company limit.
  const warning = (() => {
    const s = staff.find((x) => x.id === f.staff_id)
    const n = Number(f.days) || 0
    if (!s || !n) return ''
    const y = parts(f.start_date).y
    const served = s.join_date && f.start_date > s.join_date ? between(s.join_date, f.start_date).years : 0
    const b = leaveBalance(s, others, settings, y, today)
    if (usesAnnual && b.tracked && n > b.left) return `This is ${Math.round((n - b.left) * 10) / 10} more than the ${b.left} annual days left for ${y}. Extra days are normally unpaid.`
    if (f.leave_type === 'mc' && n > b.sick.left) return `This brings MC for ${y} to ${b.sick.taken + n} days, above the entitlement of ${b.sick.entitled}.`
    if (f.leave_type === 'hospitalisation') {
      const used = others.filter((l) => l.staff_id === s.id && l.leave_type === 'hospitalisation').reduce((t, l) => t + leaveDaysInRange(l, iso(y, 1, 1), iso(y, 12, 31)), 0) + n
      if (used > 60) return `This brings hospitalisation leave for ${y} to ${used} days, above the entitlement of 60.`
    }
    if (f.leave_type === 'maternity' && n < 98) return 'Maternity leave is at least 98 days in a row, counting rest days and public holidays. Change the number of days if this is the whole leave.'
    if (f.leave_type === 'paternity' && n < 7) return 'Paternity leave is 7 days in a row, counting rest days and public holidays.'
    if (f.leave_type === 'paternity' && s.join_date && served < 1) return 'Paid paternity leave needs at least 12 months of service.'
    return ''
  })()

  const setDates = (k: 'start_date' | 'end_date', v: string) => {
    const n = { ...f, [k]: v }
    if (n.end_date < n.start_date) n.end_date = n.start_date
    n.days = String(suggestDays(n.start_date, n.end_date, calendar(n.staff_id)))
    setF(n)
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      let doc_path = record?.doc_path || null
      if (file) doc_path = await db.upload(storagePath(`leave/${f.staff_id}`, file), file)
      const row = { staff_id: f.staff_id, leave_type: f.leave_type, start_date: f.start_date, end_date: f.end_date, days: Number(f.days), reason: f.reason || null, doc_path }
      if (record) await db.update('leave_records', record.id, row)
      else await db.insert('leave_records', row)
      await reload()
      toast(record ? 'Leave updated' : 'Leave recorded')
      onClose()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={record ? 'Edit leave' : 'Record leave / MC'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="leaveform" disabled={busy}>Save</button></>}>
      <form id="leaveform" onSubmit={save} className="form-grid">
        {!staffId && (
          <Field label="Staff *" wide>
            <Select required value={f.staff_id} onChange={(e) => setF({ ...f, staff_id: e.target.value, days: String(suggestDays(f.start_date, f.end_date, calendar(e.target.value))) })}>
              <option value="">Select staff…</option>
              {current.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Leave type" wide>
          <div className="seg">
            {LEAVE_TYPES.map((t) => (
              <button type="button" key={t.key} className={`seg-btn lt-${t.key} ${f.leave_type === t.key ? 'on' : ''}`} onClick={() => setF({ ...f, leave_type: t.key })}>{t.label}</button>
            ))}
          </div>
        </Field>
        <Field label="From"><Input type="date" required value={f.start_date} onChange={(e) => setDates('start_date', e.target.value)} /></Field>
        <Field label="To"><Input type="date" required value={f.end_date} min={f.start_date} onChange={(e) => setDates('end_date', e.target.value)} /></Field>
        <Field label="Number of days" hint="Skips rest days and public holidays. Use 0.5 for a half day."><Input type="number" step="0.5" min="0" required value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
        {balance && usesAnnual && <p className="leave-now field-wide">{balance.tracked
          ? <><strong>{balance.left}</strong> annual days left for {balance.year}, <strong>{Math.round((balance.left - (Number(f.days) || 0)) * 10) / 10}</strong> after this.{balance.now < balance.left && ` ${Math.max(0, balance.now)} earned so far and not used.`}</>
          : `Leave for ${balance.year} was not entered before, so the balance is not known.`}</p>}
        {balance && f.leave_type === 'mc' && <p className="leave-now field-wide"><strong>{balance.sick.left}</strong> MC days left for {balance.year}.</p>}
        {together.length > 0 && <p className="warn-note field-wide" role="status">Also away from {person!.department} on those days: {together.map((x) => x.preferred_name || x.full_name).join(', ')}.</p>}
        {warning && <p className="warn-note field-wide" role="status">{warning}</p>}
        {db.mode !== 'claude' && <Field label={f.leave_type === 'mc' || f.leave_type === 'hospitalisation' ? 'MC / medical slip' : 'Attachment'}>
          <Input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </Field>}
        <Field label="Reason / remarks" wide><Textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} rows={2} /></Field>
      </form>
    </Modal>
  )
}

// ---------- Document upload ----------

export function UploadDocModal({ staff, defaultType, onClose }: { staff: Staff; defaultType?: string; onClose: () => void }) {
  const { today, reload } = useData()
  const toast = useToast()
  const [type, setType] = useState(defaultType || 'ic')
  const [year, setYear] = useState(String(parts(today).y - 1))
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      for (const file of files) {
        const path = await db.upload(storagePath(`staff/${staff.id}`, file), file)
        await db.insert<StaffDoc>('staff_docs', { staff_id: staff.id, doc_type: type, year: type === 'ea_form' ? Number(year) : null, file_name: file.name, file_path: path, uploaded_at: new Date().toISOString() })
      }
      await reload()
      toast(`${files.length} file${files.length > 1 ? 's' : ''} uploaded`)
      onClose()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Upload document · ${staff.preferred_name || staff.full_name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="docform" disabled={busy || !files.length}>{busy ? 'Uploading…' : 'Upload'}</button></>}>
      <form id="docform" onSubmit={save} className="form-grid">
        <Field label="Document type">
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {DOC_TYPES.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
          </Select>
        </Field>
        {type === 'ea_form' && <Field label="EA form for year"><Input type="number" value={year} onChange={(e) => setYear(e.target.value)} /></Field>}
        <Field label="File(s)" wide><Input type="file" multiple accept="image/*,.pdf,.doc,.docx" required onChange={(e) => setFiles(Array.from(e.target.files || []))} /></Field>
      </form>
    </Modal>
  )
}

// ---------- Share employment form ----------

export const formLink = (token: string) => {
  const c = getConnection()
  // The project address lives in this browser only, so the link has to carry it to the new hire's phone.
  const q = c?.source === 'browser' && isPublicKey(c.key) ? `?c=${encodeURIComponent(btoa(JSON.stringify({ u: c.url, k: c.key })))}` : ''
  return `${location.origin}${location.pathname}#/form/${token}${q}`
}

export function ShareFormModal({ staff, onClose }: { staff: Staff; onClose: () => void }) {
  const { settings, today, reload } = useData()
  const toast = useToast()
  const [token, setToken] = useState(staff.form_token || '')
  const link = token ? formLink(token) : ''
  const first = staff.preferred_name || staff.full_name.split(' ')[0]
  const message = `Hi ${first}, welcome to ${settings.company_name}! Before your first day, please fill in your employment form and upload your IC, resume and certificates here: ${link}`
  const phone = (staff.phone || '').replace(/\D/g, '').replace(/^0/, '60')

  const regenerate = async () => {
    const t = crypto.randomUUID()
    await db.update<Staff>('staff', staff.id, { form_token: t, form_sent_at: today, form_submitted_at: null })
    setToken(t)
    await reload()
    toast('New link created. The old link no longer works.')
  }

  return (
    <Modal title="Send employment form" onClose={onClose} footer={<button className="btn" onClick={onClose}>Done</button>}>
      {!token ? (
        <div>
          <p>No form link yet for {staff.full_name}.</p>
          <button className="btn btn-primary" onClick={regenerate}>Create form link</button>
        </div>
      ) : (
        <>
          {staff.form_submitted_at && <p className="ok-text">Form already submitted on {staff.form_submitted_at.slice(0, 10)}. Create a new link if they need to resubmit.</p>}
          <Field label="Private link (anyone with this link can fill in the form once)">
            <div className="copy-row">
              <Input readOnly value={link} onFocus={(e) => e.target.select()} />
              <button className="btn" onClick={() => { navigator.clipboard.writeText(link); toast('Link copied') }}><Copy size={16} /> Copy</button>
            </div>
          </Field>
          <div className="share-btns">
            <a className="btn btn-wa" href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Send via WhatsApp</a>
            <a className="btn" href={`mailto:${staff.email || ''}?subject=${encodeURIComponent(`Employment form — ${settings.company_name}`)}&body=${encodeURIComponent(message)}`}><Mail size={16} /> Send via email</a>
            <button className="btn btn-ghost" onClick={() => { navigator.clipboard.writeText(message); toast('Message copied') }}><Copy size={16} /> Copy message</button>
          </div>
          <p className="muted small" style={{ marginTop: 16 }}>
            <button className="link" onClick={regenerate}><RefreshCw size={12} /> Create a new link</button> (cancels the old one)
          </p>
        </>
      )}
    </Modal>
  )
}
