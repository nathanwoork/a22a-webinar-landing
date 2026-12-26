import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Printer, Save, FileText, Wand2 } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { canPrint, saveFile } from '../lib/browser'
import { db, type Settings } from '../lib/db'
import { PageHead, Card, Field, Input, Select, Textarea, Empty, Modal } from '../components/ui'
import { LETTER_TYPES, fillTemplate, placeholders, letterToHTML, PLACEHOLDER_LABELS, PLACEHOLDER_DEFAULTS } from '../lib/templates'
import { currentPosition, currentSalary, fmtLongDate, fmtMoney, fmtDate, probationEnd, addDays, parts, type Letter, type Staff } from '../../supabase/functions/_shared/hr.ts'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const letterPage = (content: string, s: Settings) => `<!doctype html><html><head><title>Letter</title><style>
    @page { size: A4; margin: 18mm 20mm; }
    body { font-family: Georgia, 'Times New Roman', serif; font-size: 11.5pt; line-height: 1.55; color: #111; max-width: 170mm; margin: 0 auto; }
    .lh { border-bottom: 2px solid #1c1a1a; padding-bottom: 10px; margin-bottom: 24px; }
    .lh h1 { font-family: Arial, sans-serif; font-size: 17pt; margin: 0; color: #1c1a1a; letter-spacing: .3px; }
    .lh .reg { font-size: 9pt; color: #555; font-family: Arial, sans-serif; }
    .lh .addr { font-size: 9pt; color: #444; font-family: Arial, sans-serif; white-space: pre-line; margin-top: 2px; }
    p { margin: 0 0 11px; } hr { border: 0; border-top: 1px dashed #999; margin: 28px 0 16px; break-before: auto; }
  </style></head><body>
    <div class="lh"><h1>${esc(s.company_name)}</h1>${s.company_reg ? `<div class="reg">${esc(s.company_reg)}</div>` : ''}<div class="addr">${esc([s.company_address, [s.company_phone, s.company_email].filter(Boolean).join(' · ')].filter(Boolean).join('\n'))}</div></div>
    ${letterToHTML(content)}
    <script>window.onload = () => { window.print() }</script>
  </body></html>`

/** Opens the print dialog, or saves a print-ready page where pop-ups are blocked (claude.ai). */
export function usePrintLetter() {
  const toast = useToast()
  return async (content: string, s: Settings, name = 'letter') => {
    if (!canPrint()) {
      const file = `${name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}.html`
      toast(await saveFile(file, letterPage(content, s), 'text/html') ? 'Saved. Open the file to print it or save it as PDF.' : 'The letter was not saved.')
      return
    }
    const w = window.open('', '_blank')
    if (!w) return toast('Please allow pop-ups to print letters.', 'error')
    w.document.write(letterPage(content, s))
    w.document.close()
  }
}
export const printLabel = () => (canPrint() ? 'Print / Save PDF' : 'Download to print')

function autoValues(s: Staff | undefined, settings: Settings, ctx: { changes: Parameters<typeof currentSalary>[1]; today: string; letters: Letter[] }) {
  const { today, changes } = ctx
  const initials = settings.company_name.split(/\s+/).filter((w) => /^[A-Z]/.test(w) && !/^(Sdn|Bhd|Berhad)\.?$/i.test(w)).map((w) => w[0]).join('') || 'HR'
  const v: Record<string, string> = {
    company_name: settings.company_name,
    company_address: settings.company_address,
    company_reg: settings.company_reg,
    signatory_name: settings.signatory_name,
    signatory_title: settings.signatory_title,
    date: fmtLongDate(today),
    ref_no: `${initials}/HR/${parts(today).y}/${String(ctx.letters.filter((l) => parts(l.issued_date).y === parts(today).y).length + 1).padStart(3, '0')}`,
  }
  if (!s) return v
  const first = s.preferred_name || s.full_name.split(/\s+/)[0]
  Object.assign(v, {
    staff_name: s.full_name.toUpperCase(),
    ic_no: s.ic_no || '',
    position: currentPosition(s, changes, today),
    department: s.department || '',
    join_date: fmtLongDate(s.join_date),
    salary: fmtMoney(currentSalary(s, changes, today)),
    old_salary: fmtMoney(currentSalary(s, changes, today)),
    probation_months: String(s.probation_months),
    probation_end: fmtLongDate(probationEnd(s)),
    confirmation_date: s.confirmed_date ? fmtLongDate(s.confirmed_date) : fmtLongDate(addDays(probationEnd(s), 1)),
    address: s.profile?.address || '',
    salutation: s.gender === 'Male' ? `Mr. ${first}` : s.gender === 'Female' ? `Ms. ${first}` : first,
    last_working_date: s.end_date ? fmtLongDate(s.end_date) : '',
  })
  return v
}

/** Starts afresh when a link asks for another person or letter. */
export default function LettersRoute() {
  return <Letters key={useLocation().search} />
}

/** When to use each letter, shown once it is chosen. */
const WHEN: Record<string, string> = {
  offer: 'Send before the first day. Stamp the signed copy within 30 days.',
  confirmation: 'After probation. Record the confirmation on the profile first.',
  probation_extension: 'Give it before probation ends. Extend it on the profile first.',
  show_cause: 'The first step for misconduct. It asks for a written explanation before you decide anything.',
  warning: 'After a show cause letter, once you have read the reply.',
  increment: 'Record the pay change first, and the figures fill in here.',
  promotion: 'Record the pay change first, and the figures fill in here.',
  resignation_acceptance: 'After a resignation. Record the last day on the profile first.',
  service: 'For someone leaving, or on request.',
}

/** Joining or leaving step that a saved letter completes. */
const LETTER_STEP: Record<string, ['checklist' | 'offboarding', string] | undefined> = {
  offer: ['checklist', 'offer_letter'],
  resignation_acceptance: ['offboarding', 'acceptance_letter'],
  service: ['offboarding', 'service_letter'],
}

function Letters() {
  const { staff, templates, settings, changes, letters, today, reload } = useData()
  const toast = useToast()
  const printLetter = usePrintLetter()
  const [params] = useSearchParams()
  const nav = useNavigate()
  // Set by the joining and leaving steps, to return there once the letter is saved.
  const back = /^\/staff\/[\w-]+\/(joining|leaving)$/.test(params.get('back') || '') ? params.get('back')! : ''
  const [sid, setSid] = useState(params.get('staff') || '')
  const [type, setType] = useState(params.get('type') || '')
  const [extra, setExtra] = useState<Record<string, string>>({})
  const [text, setText] = useState('')
  const [issued, setIssued] = useState(today)
  const [view, setView] = useState<Letter | null>(null)
  const [filter, setFilter] = useState('')

  const s = staff.find((x) => x.id === sid)
  const tpl = templates.find((t) => t.letter_type === type)

  // Prefill from query string (e.g. coming from "Record increment")
  useEffect(() => {
    const v: Record<string, string> = {}
    params.forEach((val, k) => {
      if (['staff', 'type', 'back'].includes(k) || !val) return
      v[k] = /salary/.test(k) ? fmtMoney(Number(val)) : val // dates stay ISO (formatted when filled)
    })
    setExtra(v)
  }, []) // eslint-disable-line

  const auto = useMemo(() => autoValues(s, settings, { changes, today: issued, letters }), [s, settings, changes, issued, letters])
  const needed = tpl ? placeholders(tpl.body).filter((k) => !auto[k] || extra[k] !== undefined) : []
  const isDateKey = (k: string) => /date|_end$/.test(k)
  const formattedExtra = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, isDateKey(k) && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtLongDate(v) : v]))
  const values = { ...auto, ...Object.fromEntries(Object.entries(PLACEHOLDER_DEFAULTS).filter(([k]) => extra[k] === undefined)), ...formattedExtra }

  const generate = () => tpl && setText(fillTemplate(tpl.body, values))
  useEffect(() => { setText('') }, [sid, type])

  const missing = text ? placeholders(text) : []

  const save = async (print: boolean) => {
    if (!s || !tpl) return
    try {
      await db.insert<Letter>('letters', { staff_id: s.id, letter_type: tpl.letter_type, title: tpl.name, content: text, issued_date: issued })
      const step = LETTER_STEP[tpl.letter_type]
      if (step) await db.update<Staff>('staff', s.id, { [step[0]]: { ...(s[step[0]] || {}), [step[1]]: { done: true, date: issued } } })
      await reload()
      toast('Letter saved to staff profile')
      if (print) await printLetter(text, settings, `${tpl.name} ${s.full_name}`)
      setText('')
      if (back) nav(back)
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const sorted = [...staff].sort((a, b) => a.full_name.localeCompare(b.full_name))
  const byId = new Map(staff.map((x) => [x.id, x]))
  const recent = letters.filter((l) => !filter || l.letter_type === filter).sort((a, b) => b.issued_date.localeCompare(a.issued_date) || (b.created_at || '').localeCompare(a.created_at || ''))
  const label = (t: string) => LETTER_TYPES.find((x) => x.key === t)?.label || t

  return (
    <>
      {back && <Link className="link back" to={back}>← Back to the {back.endsWith('leaving') ? 'leaving' : 'joining'} steps</Link>}
      <PageHead title="Letters" sub="Offer, confirmation, show cause, warning, increment, promotion and more. Edit wording in Settings → Letter templates." />
      <div className="letter-layout">
        <Card title="1 · Choose">
          <div className="form-grid one">
            <Field label="Staff">
              <Select value={sid} onChange={(e) => setSid(e.target.value)}>
                <option value="">Select staff…</option>
                {sorted.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
              </Select>
            </Field>
            <Field label="Letter" hint={WHEN[type]}>
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Select letter…</option>
                {LETTER_TYPES.map((t) => <option key={t.key} value={t.key} disabled={!templates.some((x) => x.letter_type === t.key)}>{t.label}</option>)}
              </Select>
            </Field>
            <Field label="Letter date"><Input type="date" value={issued} onChange={(e) => setIssued(e.target.value)} /></Field>
          </div>
          {s && tpl && needed.length > 0 && (
            <>
              <h3 className="sub-h">2 · Fill in details</h3>
              <div className="form-grid one">
                {needed.map((k) => {
                  const isDate = isDateKey(k)
                  const isLong = /details|reason/.test(k)
                  const val = extra[k] ?? PLACEHOLDER_DEFAULTS[k] ?? ''
                  return (
                    <Field key={k} label={PLACEHOLDER_LABELS[k] || k.replace(/_/g, ' ')}>
                      {isLong ? <Textarea value={val} onChange={(e) => setExtra({ ...extra, [k]: e.target.value })} />
                        : isDate ? <Input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(val) ? val : ''} onChange={(e) => setExtra({ ...extra, [k]: e.target.value })} />
                          : <Input value={val} onChange={(e) => setExtra({ ...extra, [k]: e.target.value })} />}
                    </Field>
                  )
                })}
              </div>
            </>
          )}
          <button className="btn btn-primary full" disabled={!s || !tpl} onClick={generate}><Wand2 size={16} /> {text ? 'Regenerate letter' : 'Generate letter'}</button>
          {!settings.signatory_name && <p className="muted small">Tip: set the company address and signatory in <Link to="/settings">Settings</Link>.</p>}
        </Card>

        <Card title={text ? '3 · Review & edit' : 'Preview'} className="letter-preview-card">
          {!text ? <Empty icon={<FileText size={28} />} title="Choose a staff member and letter, then Generate" /> : (
            <>
              {missing.length > 0 && <p className="warn-text">Still blank: {missing.map((m) => `{{${m}}}`).join(', ')}. Fill them in on the left, or edit the text below.</p>}
              <div className="letter-split">
                <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={24} className="input mono" aria-label="Letter text" />
                <div className="letter-paper">
                  <div className="lh-preview"><strong>{settings.company_name}</strong><span>{settings.company_reg}</span></div>
                  <div dangerouslySetInnerHTML={{ __html: letterToHTML(text) }} />
                </div>
              </div>
              <div className="form-actions">
                <button className="btn" onClick={() => printLetter(text, settings, `${tpl?.name} ${s?.full_name}`)}><Printer size={16} /> {canPrint() ? 'Print only' : 'Download only'}</button>
                <button className="btn" onClick={() => save(false)}><Save size={16} /> Save to profile</button>
                <button className="btn btn-primary" onClick={() => save(true)}><Printer size={16} /> {canPrint() ? 'Save & print / PDF' : 'Save & download'}</button>
              </div>
            </>
          )}
        </Card>
      </div>

      <Card title="Issued letters" action={
        <select className="input input-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All types</option>
          {LETTER_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
      }>
        {recent.length === 0 ? <Empty title="No letters yet" /> : (
          <table className="table hover">
            <thead><tr><th>Date</th><th>Staff</th><th>Letter</th><th></th></tr></thead>
            <tbody>
              {recent.slice(0, 50).map((l) => (
                <tr key={l.id} className="clickable" onClick={() => setView(l)}>
                  <td className="nowrap">{fmtDate(l.issued_date)}</td>
                  <td><Link to={`/staff/${l.staff_id}`} onClick={(e) => e.stopPropagation()}>{byId.get(l.staff_id)?.full_name || '—'}</Link></td>
                  <td>{label(l.letter_type)}</td>
                  <td><button className="icon-btn" onClick={(e) => { e.stopPropagation(); printLetter(l.content, settings, `${l.title} ${byId.get(l.staff_id)?.full_name || ''}`) }} title="Print"><Printer size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {view && (
        <Modal title={`${view.title} · ${byId.get(view.staff_id)?.full_name || ''}`} onClose={() => setView(null)} wide footer={<button className="btn btn-primary" onClick={() => printLetter(view.content, settings, `${view.title} ${byId.get(view.staff_id)?.full_name || ''}`)}><Printer size={16} /> {printLabel()}</button>}>
          <div className="letter-paper" dangerouslySetInnerHTML={{ __html: letterToHTML(view.content) }} />
        </Modal>
      )}
    </>
  )
}
