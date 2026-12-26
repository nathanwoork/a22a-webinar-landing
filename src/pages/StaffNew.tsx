import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useToast } from '../lib/store'
import { MIN_WAGE } from '../lib/compliance'
import { db } from '../lib/db'
import { PageHead, Card, Field, Input, Select, Textarea } from '../components/ui'
import { dobFromIC, genderFromIC, type Staff } from '../../supabase/functions/_shared/hr.ts'

export default function StaffNew() {
  const { settings, staff, today, reload } = useData()
  const nav = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [sendForm, setSendForm] = useState(db.mode !== 'claude')
  const [f, setF] = useState({
    full_name: '', preferred_name: '', ic_no: '', email: '', phone: '', position: '', department: '',
    employment_type: 'Permanent', join_date: today, probation_months: String(settings.default_probation || 3), starting_salary: '', notes: '',
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const depts = Array.from(new Set(staff.map((s) => s.department).filter(Boolean))) as string[]

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const row: Partial<Staff> = {
        full_name: f.full_name.trim(),
        preferred_name: f.preferred_name.trim() || null,
        ic_no: f.ic_no.trim() || null,
        dob: dobFromIC(f.ic_no, today),
        gender: genderFromIC(f.ic_no),
        email: f.email.trim() || null,
        phone: f.phone.trim() || null,
        position: f.position.trim(),
        department: f.department.trim() || null,
        employment_type: f.employment_type,
        join_date: f.join_date,
        probation_months: Number(f.probation_months) || 0,
        starting_salary: f.starting_salary ? Number(f.starting_salary) : null,
        notes: f.notes.trim() || null,
        checklist: {},
        ...(sendForm ? { form_token: crypto.randomUUID(), form_sent_at: today } : {}),
      }
      const s = await db.insert<Staff>('staff', row)
      await reload()
      toast('Staff profile created')
      nav(sendForm ? `/staff/${s.id}?share=1` : `/staff/${s.id}/joining`)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead title="Add new staff" sub={db.mode === 'claude' ? 'Create the record first. The joining steps open next, with the letters and forms in order.' : 'Create the profile now. The new hire can fill in the rest through the employment form link.'} />
      <form onSubmit={save}>
        <Card title="Basic details">
          <div className="form-grid">
            <Field label="Full name (as per IC) *"><Input required value={f.full_name} onChange={set('full_name')} /></Field>
            <Field label="Preferred name"><Input value={f.preferred_name} onChange={set('preferred_name')} /></Field>
            <Field label="IC number" hint={f.ic_no && dobFromIC(f.ic_no, today) ? `Birthday detected: ${dobFromIC(f.ic_no, today)}` : 'Birthday is read from the IC automatically'}>
              <Input value={f.ic_no} onChange={set('ic_no')} placeholder="900101-14-5678" />
            </Field>
            <Field label="Phone (for WhatsApp)"><Input value={f.phone} onChange={set('phone')} placeholder="012-345 6789" /></Field>
            <Field label="Email"><Input type="email" value={f.email} onChange={set('email')} /></Field>
          </div>
        </Card>
        <Card title="Job">
          <div className="form-grid">
            <Field label="Position *"><Input required value={f.position} onChange={set('position')} /></Field>
            <Field label="Department">
              <Input list="depts" value={f.department} onChange={set('department')} />
              <datalist id="depts">{depts.map((d) => <option key={d} value={d} />)}</datalist>
            </Field>
            <Field label="Employment type">
              <Select value={f.employment_type} onChange={set('employment_type')}>
                <option>Permanent</option><option>Contract</option><option>Part-time</option><option>Intern</option>
              </Select>
            </Field>
            <Field label="Join date *"><Input type="date" required value={f.join_date} onChange={set('join_date')} /></Field>
            <Field label="Probation (months)"><Input type="number" min={0} max={24} value={f.probation_months} onChange={set('probation_months')} /></Field>
            <Field label="Starting basic salary (RM)"><Input type="number" min={0} step="0.01" value={f.starting_salary} onChange={set('starting_salary')} /></Field>
            {Number(f.starting_salary) > 0 && Number(f.starting_salary) < MIN_WAGE && <p className="warn-note field-wide" role="status">This is below the minimum wage of RM {MIN_WAGE.toLocaleString()} a month.</p>}
            <Field label="Notes" wide><Textarea value={f.notes} onChange={set('notes')} /></Field>
          </div>
        </Card>
        {db.mode !== 'claude' && <Card>
          <label className="check big">
            <input type="checkbox" checked={sendForm} onChange={(e) => setSendForm(e.target.checked)} />
            <span><strong>Create an employment form link</strong><br /><span className="muted small">You'll get a private link to send by WhatsApp or email. The new hire fills in their personal, bank, EPF/SOCSO and tax details, and uploads their IC, resume, certificates and TP3.</span></span>
          </label>
        </Card>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={() => nav(-1)}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create profile'}</button>
        </div>
      </form>
    </>
  )
}
