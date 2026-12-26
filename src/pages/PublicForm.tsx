import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, Upload, X } from 'lucide-react'
import { db, type PublicFormInfo } from '../lib/db'
import { FORM_SECTIONS, FORM_UPLOADS } from '../lib/formFields'
import { Field, Input, Select, Textarea } from '../components/ui'
import { dobFromIC, genderFromIC, fmtLongDate } from '../../supabase/functions/_shared/hr.ts'

const MAX_MB = 10

export default function PublicForm() {
  const { token = '' } = useParams()
  const [info, setInfo] = useState<PublicFormInfo | null | undefined>(undefined)
  const [data, setData] = useState<Record<string, string>>({})
  const [files, setFiles] = useState<Record<string, File[]>>({})
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  useEffect(() => {
    db.getPublicForm(token).then((i) => {
      setInfo(i)
      if (i) setData((d) => ({ full_name: i.full_name, nationality: 'Malaysian', worked_this_year: 'No', ...d }))
    }).catch(() => setInfo(null))
  }, [token])

  const set = (k: string, v: string) => {
    const n = { ...data, [k]: v }
    if (k === 'ic_no') {
      const dob = dobFromIC(v)
      const g = genderFromIC(v)
      if (dob && !data.dob) n.dob = dob
      if (g && !data.gender) n.gender = g
    }
    setData(n)
  }

  const addFiles = (type: string, list: FileList | null) => {
    if (!list) return
    const arr = Array.from(list)
    const big = arr.find((f) => f.size > MAX_MB * 1024 * 1024)
    if (big) return setErr(`${big.name} is larger than ${MAX_MB} MB. Please upload a smaller file or photo.`)
    setErr('')
    setFiles({ ...files, [type]: [...(files[type] || []), ...arr] })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const missing = FORM_UPLOADS.filter((u) => u.required && !(files[u.doc_type] || []).length)
    if (missing.length) return setErr(`Please upload: ${missing.map((m) => m.label).join(', ')}`)
    if (data.worked_this_year === 'Yes' && !(files.tp3 || []).length) return setErr('You worked for another employer this year. Please upload Form TP3 (ask HR if you need a copy).')
    if (!consent) return setErr('Please tick the consent box.')
    setBusy(true)
    setErr('')
    try {
      const list = Object.entries(files).flatMap(([doc_type, fs]) => fs.map((file) => ({ doc_type, file })))
      await db.submitPublicForm(token, data, list)
      setDone(true)
      window.scrollTo(0, 0)
    } catch (e2) {
      setErr((e2 as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (info === undefined) return <div className="splash">Loading…</div>
  if (info === null) return <div className="public"><div className="card public-card"><h2>Link not valid</h2><p className="muted">This form link has expired or was replaced. Please ask HR for a new link.</p></div></div>
  if (done || info.submitted) return (
    <div className="public">
      <div className="card public-card center">
        <CheckCircle2 size={48} className="ok" />
        <h2>{done ? 'Thank you!' : 'Already submitted'}</h2>
        <p>Your employment form has been {done ? 'sent' : 'received'} to HR at {info.company_name}.{done ? ' You may close this page.' : ' If you need to change anything, please contact HR.'}</p>
      </div>
    </div>
  )

  return (
    <div className="public">
      <form className="public-form" onSubmit={submit}>
        <div className="card public-card public-hero">
          <span className="brand-mark">{info.company_name[0]}</span>
          <h1>Employment form</h1>
          <p>Welcome to <strong>{info.company_name}</strong>, {info.full_name.split(' ')[0]}! You're joining as <strong>{info.position}</strong> on <strong>{fmtLongDate(info.join_date)}</strong>.</p>
          <p className="muted small">Please fill in your details and upload the documents below. It takes about 5 minutes. Fields marked * are required.</p>
        </div>

        {FORM_SECTIONS.map((sec) => (
          <div key={sec.title} className="card public-card">
            <h2>{sec.title}</h2>
            <div className="form-grid">
              {sec.fields.map((f) => (
                <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} wide={f.type === 'textarea'}>
                  {f.type === 'select' ? (
                    <Select required={f.required} value={data[f.key] || ''} onChange={(e) => set(f.key, e.target.value)}>
                      <option value="">Select…</option>
                      {f.options!.map((o) => <option key={o}>{o}</option>)}
                    </Select>
                  ) : f.type === 'textarea' ? (
                    <Textarea required={f.required} value={data[f.key] || ''} onChange={(e) => set(f.key, e.target.value)} />
                  ) : (
                    <Input type={f.type || 'text'} required={f.required} placeholder={f.placeholder} value={data[f.key] || ''} onChange={(e) => set(f.key, e.target.value)} />
                  )}
                </Field>
              ))}
            </div>
          </div>
        ))}

        <div className="card public-card">
          <h2>Documents</h2>
          <p className="muted small">Photos taken with your phone are fine. PDF or image, up to {MAX_MB} MB each.</p>
          {FORM_UPLOADS.map((u) => (
            <div key={u.doc_type} className="upload-row">
              <div className="grow">
                <strong>{u.label}{u.required || (u.doc_type === 'tp3' && data.worked_this_year === 'Yes') ? ' *' : ''}</strong>
                {u.hint && <div className="muted small">{u.hint}</div>}
                {(files[u.doc_type] || []).map((f, i) => (
                  <div key={i} className="file-chip">{f.name}<button type="button" onClick={() => setFiles({ ...files, [u.doc_type]: files[u.doc_type].filter((_, j) => j !== i) })} aria-label="Remove"><X size={12} /></button></div>
                ))}
              </div>
              <label className="btn btn-sm">
                <Upload size={14} /> Add file
                <input type="file" hidden multiple accept="image/*,.pdf" onChange={(e) => { addFiles(u.doc_type, e.target.files); e.target.value = '' }} />
              </label>
            </div>
          ))}
        </div>

        <div className="card public-card">
          <label className="check big">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span className="small">I confirm the information above is true. I consent to {info.company_name} processing my personal data for employment, payroll and statutory purposes (EPF, SOCSO, EIS, LHDN), in line with the Personal Data Protection Act 2010.</span>
          </label>
          {err && <p className="error-text">{err}</p>}
          <button className="btn btn-primary full" disabled={busy}>{busy ? 'Submitting… please wait' : 'Submit form'}</button>
        </div>
      </form>
    </div>
  )
}
