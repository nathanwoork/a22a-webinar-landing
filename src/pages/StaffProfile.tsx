import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Send, BadgeCheck, Clock, LogOut, Upload, FileText, Trash2, ExternalLink, Plus, Pencil, Undo2,
  UserPlus, TrendingUp, Award, Mail, Printer, CheckCircle2, Circle, CalendarDays, ListOrdered,
} from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { askConfirm } from '../components/confirm'
import { db } from '../lib/db'
import { Card, Avatar, StatusBadge, Tabs, Modal, Field, Input, Select, Textarea, Empty, Badge, Menu, Stat } from '../components/ui'
import { SalaryChangeModal, LeaveModal, UploadDocModal, ShareFormModal } from '../components/Modals'
import { ALL_FORM_FIELDS, FORM_SECTIONS } from '../lib/formFields'
import { LETTER_TYPES, letterToHTML } from '../lib/templates'
import { printLabel, usePrintLetter } from './Letters'
import { JDBadge, JDBody, JDModal } from './JobDescriptions'
import { journeyFor } from '../lib/journeys'
import { TodoModal, TodoRow } from './Todo'
import { setChecklistTask, useTodos, type TodoItem } from '../lib/todos'
import { leaveBalance } from '../lib/leave'
import { LeaveSetupModal } from '../components/LeaveBalances'
import {
  staffStatus, currentPosition, currentSalary, probationEnd, serviceLabel, fmtDate, NO_DATA, fmtMoney, addDays, addMonths, parts,
  nextAnniversary, between, diffDays, onboardingTasks, TRACKED_DOCS, hasDocument, offboardingTasks, DOC_TYPES, LEAVE_TYPES, 
  leaveDaysInRange, iso, dobFromIC, salaryAsOf, salaryIsStale, jobDescriptionFor, type JobDescription, type Staff, type Checklist, type StaffDoc, type LeaveRecord, type SalaryChange, type Letter,
} from '../../supabase/functions/_shared/hr.ts'

type Tab = 'overview' | 'work' | 'leave' | 'papers' | 'details'
/** Names used in links, including ones from before the tabs were merged. */
const TAB: Record<string, Tab> = { overview: 'overview', summary: 'overview', work: 'work', pay: 'work', job: 'work', letters: 'work', leave: 'leave', papers: 'papers', documents: 'papers', checklist: 'papers', details: 'details' }

export default function StaffProfile() {
  const { id } = useParams()
  const { staff } = useData()
  const { items } = useTodos()
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>(TAB[params.get('tab') || ''] || 'overview')
  const [modal, setModal] = useState<string | null>(params.get('share') ? 'share' : null)
  const nav = useNavigate()
  const s = staff.find((x) => x.id === id)

  // "Start a task" opens the matching form straight away.
  const task = params.get('do')
  useEffect(() => {
    if (!task) return
    if (['confirm', 'extend', 'leaving', 'todo'].includes(task)) setModal(task)
    params.delete('do')
    setParams(params, { replace: true })
  }, [task, id]) // eslint-disable-line

  // Links that point at another tab of the profile already on screen.
  const asked = params.get('tab')
  useEffect(() => { if (asked) setTab(TAB[asked] || 'overview') }, [asked, id])

  useEffect(() => { if (params.get('share')) { params.delete('share'); setParams(params, { replace: true }) } }, []) // eslint-disable-line

  if (!s) return <Empty title="Staff not found"><Link to="/staff">Back to staff list</Link></Empty>
  const tasks = items.filter((t) => t.staff_id === s.id && !t.done)

  return (
    <>
      <button className="link back" onClick={() => nav(-1)}><ArrowLeft size={16} /> Back</button>
      <ProfileHeader s={s} setModal={setModal} />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => { setTab(t); setParams({ tab: t }, { replace: true }) }}
        tabs={[
          { key: 'overview', label: tasks.length ? `Overview (${tasks.length} to do)` : 'Overview' },
          { key: 'work', label: 'Job & pay' },
          { key: 'leave', label: 'Leave' },
          { key: 'papers', label: 'Papers' },
          { key: 'details', label: 'Details' },
        ]}
      />
      <div className="tab-body">
        {tab === 'overview' && <Summary s={s} tasks={tasks} />}
        {tab === 'work' && <><Pay s={s} /><LettersTab s={s} /><JobTab s={s} /></>}
        {tab === 'leave' && <LeaveTab s={s} />}
        {tab === 'papers' && <>{db.mode === 'claude' ? <FolderDocs s={s} /> : <Documents s={s} />}<ChecklistTab s={s} /></>}
        {tab === 'details' && <Details s={s} />}
      </div>

      {modal === 'leave' && <LeaveModal staffId={s.id} onClose={() => setModal(null)} />}
      {modal === 'pay' && <SalaryChangeModal staffId={s.id} onClose={() => setModal(null)} />}
      {modal === 'todo' && <TodoModal staffId={s.id} onClose={() => setModal(null)} />}
      {modal === 'share' && <ShareFormModal staff={s} onClose={() => setModal(null)} />}
      {modal === 'confirm' && <ConfirmModal s={s} onClose={() => setModal(null)} />}
      {modal === 'extend' && <ExtendModal s={s} onClose={() => setModal(null)} />}
      {modal === 'leaving' && <LeavingModal s={s} onClose={() => setModal(null)} />}
    </>
  )
}

function ProfileHeader({ s, setModal }: { s: Staff; setModal: (m: string) => void }) {
  const data = useData()
  const { changes, today, reload } = data
  const journey = journeyFor(s, data)
  const toast = useToast()
  const nav = useNavigate()
  const st = staffStatus(s, today)
  const trial = st === 'probation' || st === 'upcoming'
  const stillHere = async () => {
    try { await db.update<Staff>('staff', s.id, { status_unclear: false }); await reload(); toast('Marked as still employed') } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <div className="profile-head card">
      <Avatar name={s.full_name} size={64} />
      <div className="grow">
        <h1>{s.full_name} <StatusBadge status={st} /></h1>
        <div className="muted">{currentPosition(s, changes, today)}{s.department ? ` · ${s.department}` : ''}{s.employment_type ? ` · ${s.employment_type}` : ''}</div>
        <div className="profile-facts">
          <span><CalendarDays size={14} /> {s.join_date ? `Joined ${fmtDate(s.join_date)}` : `Join date: ${NO_DATA.toLowerCase()}`}</span>
          {s.reports_to && <span><UserPlus size={14} /> Reports to {s.reports_to}</span>}
          {s.contract_end && <span><FileText size={14} /> Contract to {fmtDate(s.contract_end)}</span>}
          {s.join_date && <span><Clock size={14} /> {serviceLabel(s.join_date, s.end_date && s.end_date < today ? s.end_date : today)}</span>}
          {s.phone && <span>📱 {s.phone}</span>}
          {s.email && <span><Mail size={14} /> {s.email}</span>}
        </div>
      </div>
      <div className="profile-actions">
        {st === 'unclear' && <button className="btn btn-primary" onClick={stillHere}><BadgeCheck size={16} /> Still employed</button>}
        {journey && <Link className="btn btn-primary" to={`/staff/${s.id}/${journey.kind}`}><ListOrdered size={16} /> {journey.kind === 'joining' ? 'Joining' : 'Leaving'} steps ({journey.done} of {journey.total})</Link>}
        <Menu label="Actions" items={[
          ...(st === 'left' ? [] : [
            { label: 'Record leave or MC', icon: <CalendarDays size={16} />, onClick: () => setModal('leave') },
            { label: 'Record a raise or promotion', icon: <TrendingUp size={16} />, onClick: () => setModal('pay') },
          ]),
          { label: 'Write a letter', icon: <FileText size={16} />, onClick: () => nav(`/letters?staff=${s.id}`) },
          { label: 'Add a to-do', icon: <Plus size={16} />, onClick: () => setModal('todo') },
          ...(trial ? [
            { label: 'Confirm after probation', icon: <BadgeCheck size={16} />, onClick: () => setModal('confirm') },
            { label: 'Extend probation', icon: <Clock size={16} />, onClick: () => setModal('extend') },
          ] : []),
          ...(db.mode !== 'claude' && !s.form_submitted_at && st !== 'left' ? [{ label: s.form_token ? 'Resend the form' : 'Send the form', icon: <Send size={16} />, onClick: () => setModal('share') }] : []),
          { label: s.end_date ? 'Edit leaving' : 'Record leaving', icon: <LogOut size={16} />, onClick: () => setModal('leaving') },
        ]} />
      </div>
    </div>
  )
}

// ---------- Summary / timeline ----------

function Summary({ s, tasks }: { s: Staff; tasks: TodoItem[] }) {
  const { changes, letters, leave, settings, today } = useData()
  const [all, setAll] = useState(false)
  const [setup, setSetup] = useState(false)
  const st = staffStatus(s, today)
  const myChanges = changes.filter((c) => c.staff_id === s.id)
  const myLetters = letters.filter((l) => l.staff_id === s.id)
  type Ev = { date: string; icon: typeof UserPlus; tone: string; title: string; detail?: string; future?: boolean }
  const events: Ev[] = !s.join_date ? [] : [{ date: s.join_date, icon: UserPlus, tone: 'blue', title: 'Joined', detail: `${s.position}${s.starting_salary ? ` · ${fmtMoney(s.starting_salary)}` : ''}` }]
  if (s.confirmed_date) events.push({ date: s.confirmed_date, icon: BadgeCheck, tone: 'green', title: 'Confirmed', detail: !s.join_date ? '' : `After ${diffDays(s.join_date, s.confirmed_date) >= 0 ? serviceLabel(s.join_date, s.confirmed_date) : ''} probation` })
  else if (st === 'probation' || st === 'upcoming') events.push({ date: probationEnd(s), icon: Clock, tone: 'amber', title: 'Probation ends', detail: `${s.probation_months} months`, future: probationEnd(s) > today })
  for (const c of myChanges) {
    events.push({
      date: c.effective_date, icon: c.change_type === 'promotion' ? Award : TrendingUp, tone: 'purple', future: c.effective_date > today,
      title: c.change_type === 'promotion' ? `Promoted to ${c.new_position}` : c.change_type[0].toUpperCase() + c.change_type.slice(1),
      detail: `${fmtMoney(c.old_salary)} → ${fmtMoney(c.new_salary)}${c.signed_date ? ` · letter signed ${fmtDate(c.signed_date)}` : ''}`,
    })
  }
  for (const l of myLetters) {
    if (l.letter_type === 'increment' || l.letter_type === 'promotion') continue
    events.push({ date: l.issued_date, icon: FileText, tone: l.letter_type === 'warning' || l.letter_type === 'show_cause' ? 'red' : 'grey', title: l.title, detail: 'Letter issued' })
  }
  if (s.end_date) events.push({ date: s.end_date, icon: LogOut, tone: 'red', title: s.end_date < today ? 'Left the company' : 'Last working day', detail: [s.end_type, s.end_reason].filter(Boolean).join(' · '), future: s.end_date > today })
  events.sort((a, b) => a.date.localeCompare(b.date))

  const b = leaveBalance(s, leave, settings, parts(today).y, today)

  return (
    <div className="grid-2">
      <div className="stack">
      {tasks.length > 0 && <Card title={`To do (${tasks.length})`} action={<Link className="link small" to="/todo">All to-dos</Link>}>
        <ul className="review-list">{(all ? tasks : tasks.slice(0, 4)).map((t) => <TodoRow key={t.id} t={t} onProfile />)}</ul>
        {tasks.length > 4 && <button className="link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${tasks.length}`}</button>}
      </Card>}
      <Card title="Career timeline">
        <ol className="timeline">
          {events.map((e, i) => (
            <li key={i} className={`tl-item tone-${e.tone} ${e.future ? 'future' : ''}`}>
              <span className="tl-dot"><e.icon size={14} /></span>
              <div>
                <div className="tl-date">{fmtDate(e.date)}{e.future && <Badge tone="blue">upcoming</Badge>}</div>
                <div className="tl-title">{e.title}</div>
                {e.detail && <div className="muted small">{e.detail}</div>}
              </div>
            </li>
          ))}
        </ol>
      </Card>
      </div>
      <div className="stack">
      <Card title="At a glance">
        <dl className="facts">
          <dt>Current salary</dt><dd>{fmtMoney(currentSalary(s, changes, today))}{salaryAsOf(s, changes, today) && <div className={`small ${salaryIsStale(s, changes, today) ? 'warn-text' : 'muted'}`}>as of {fmtDate(salaryAsOf(s, changes, today))}{salaryIsStale(s, changes, today) ? ', may be out of date' : ''}</div>}</dd>
          {s.allowances && <><dt>Allowances</dt><dd>{s.allowances}</dd></>}
          <dt>Probation</dt><dd>{s.confirmed_date ? `Confirmed on ${fmtDate(s.confirmed_date)}` : st === 'confirmed' || !s.join_date ? 'Confirmation date not recorded' : `${s.probation_months} months · ends ${fmtDate(probationEnd(s))}`}</dd>
          <dt>Birthday</dt><dd>{s.dob ? `${fmtDate(s.dob)} · age ${between(s.dob, today).years} · next ${fmtDate(nextAnniversary(s.dob, today))}` : '—'}</dd>
          {st !== 'left' && <><dt>Annual leave left</dt><dd>{b.tracked ? <><strong>{b.left}</strong> of {b.entitled + b.carried} days in {b.year}</> : <>Not known. <button className="link" onClick={() => setSetup(true)}>Enter days taken in {b.year}</button></>}</dd></>}
          {st !== 'left' && b.tracked && <><dt>MC left</dt><dd>{b.sick.left} of {b.sick.entitled} days</dd></>}
          <dt>Next work anniversary</dt><dd>{st === 'left' || !s.join_date ? '—' : fmtDate(nextAnniversary(s.join_date, addDays(today, 1)))}</dd>
          {db.mode !== 'claude' && <><dt>Employment form</dt><dd>{s.form_submitted_at ? `Submitted ${fmtDate(s.form_submitted_at.slice(0, 10))}` : s.form_token ? 'Sent, waiting for reply' : 'Not sent'}</dd></>}
          {s.end_date && <><dt>Leaving</dt><dd>{s.end_type || 'Left'} · last day {fmtDate(s.end_date)}{s.end_reason ? ` · ${s.end_reason}` : ''}</dd></>}
        </dl>
      </Card>
      {s.notes && <Card title="Notes"><p className="pre">{s.notes}</p></Card>}
      </div>
      {setup && <LeaveSetupModal year={b.year} staffId={s.id} onClose={() => setSetup(false)} />}
    </div>
  )
}

// ---------- Checklist ----------

function ChecklistTab({ s }: { s: Staff }) {
  const { docs, review, today, reload } = useData()
  const [old, setOld] = useState(false)
  // Long finished for most people, so it stays folded away.
  const joined = old || (!!s.join_date && diffDays(s.join_date, today) <= 90)
  const toast = useToast()

  const toggle = async (field: 'checklist' | 'offboarding', key: string, done: boolean) => {
    try {
      await setChecklistTask(s, field, key, done, review, today)
      await reload()
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const setNote = async (field: 'checklist' | 'offboarding', key: string, note: string) => {
    const cur: Checklist = { ...(s[field] || {}) }
    cur[key] = { ...(cur[key] || { done: false }), note }
    await db.update<Staff>('staff', s.id, { [field]: cur } as Partial<Staff>)
    await reload()
  }

  const received = [
    ...DOC_TYPES.filter((d) => d.required).map((d) => ({ key: d.key, label: d.label, ok: hasDocument(s, d.key, docs) })),
    { key: 'form', label: 'Employment form', ok: !!s.form_submitted_at },
  ]


  return (
    <div className="grid-2">
      {!joined && <p className="small"><button className="link" onClick={() => setOld(true)}>Show the joining checklist</button> <span className="muted">from {fmtDate(s.join_date)}</span></p>}
      {joined && <Card title="Joining checklist">
        <ul className="checklist">
          {onboardingTasks(s).map((t) => {
            const item = s.checklist?.[t.key]
            return (
              <ChecklistRow key={t.key} label={t.label} hint={t.due && t.key !== 'offer_letter' ? `${t.hint} · due ${fmtDate(t.due)}` : t.hint} item={item}
                onToggle={(d) => toggle('checklist', t.key, d)} onNote={(n) => setNote('checklist', t.key, n)} />
            )
          })}
        </ul>
      </Card>}
      {db.mode !== 'claude' && <Card title="Information from the new hire">
        <ul className="checklist">
          {received.map((r) => (
            <li key={r.key} className={`cl-row ${r.ok ? 'done' : ''}`}>
              {r.ok ? <CheckCircle2 size={20} className="ok" /> : <Circle size={20} className="muted" />}
              <span className="grow">{r.label}</span>
              <span className="muted small">{r.ok ? 'Received' : r.key === 'form' && s.form_token ? 'Waiting' : 'Missing'}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">Ticks automatically when the new hire submits the employment form, or when you upload the document above.</p>
      </Card>}
      {s.end_date && (
        <Card title={`Leaving checklist, last day ${fmtDate(s.end_date)}`}>
          <ul className="checklist">
            {offboardingTasks(s).map((t) => (
              <ChecklistRow key={t.key} label={t.label} hint={t.key === 'cp22a' ? `${t.hint} · by ${fmtDate(t.due)}` : t.hint} item={s.offboarding?.[t.key]}
                onToggle={(d) => toggle('offboarding', t.key, d)} onNote={(n) => setNote('offboarding', t.key, n)} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

function ChecklistRow({ label, hint, item, onToggle, onNote }: { label: string; hint?: string; item?: Checklist[string]; onToggle: (d: boolean) => void; onNote: (n: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(item?.note || '')
  return (
    <li className={`cl-row ${item?.done ? 'done' : ''}`}>
      <input type="checkbox" checked={!!item?.done} onChange={(e) => onToggle(e.target.checked)} aria-label={label} />
      <div className="grow">
        <div>{label}</div>
        {hint && <div className="muted small">{hint}</div>}
        {editing ? (
          <div className="copy-row" style={{ marginTop: 6 }}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ref no., remarks…" autoFocus />
            <button className="btn btn-sm" onClick={() => { onNote(note); setEditing(false) }}>Save</button>
          </div>
        ) : item?.note ? <div className="small cl-note" onClick={() => setEditing(true)}>📝 {item.note}</div> : null}
      </div>
      {item?.done && item?.date && <span className="muted small nowrap">{fmtDate(item.date)}</span>}
      {!editing && <button className="icon-btn" onClick={() => setEditing(true)} title="Add note"><Pencil size={14} /></button>}
    </li>
  )
}

// ---------- Details (edit) ----------

function Details({ s }: { s: Staff }) {
  const { today, reload } = useData()
  const toast = useToast()
  const nav = useNavigate()
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState<Staff>(s)
  const [profile, setProfile] = useState<Record<string, string>>(s.profile || {})
  useEffect(() => { if (!edit) { setF(s); setProfile(s.profile || {}) } }, [s, edit]) // don't wipe typing when data refreshes

  const set = (k: keyof Staff) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const v = e.target.value
    setF({ ...f, [k]: v })
  }
  const save = async () => {
    try {
      await db.update<Staff>('staff', s.id, {
        full_name: f.full_name, preferred_name: f.preferred_name || null, ic_no: f.ic_no || null,
        dob: f.dob || dobFromIC(f.ic_no, today), gender: f.gender || null, email: f.email || null, phone: f.phone || null,
        position: f.position, department: f.department || null, employment_type: f.employment_type || null,
        join_date: f.join_date || (null as unknown as string), probation_months: Number(f.probation_months) || 0, confirmed_date: f.confirmed_date || null,
        starting_salary: f.starting_salary === null || (f.starting_salary as unknown) === '' ? null : Number(f.starting_salary),
        annual_leave_override: f.annual_leave_override === null || (f.annual_leave_override as unknown) === '' ? null : Number(f.annual_leave_override),
        current_title: f.current_title || null, reports_to: f.reports_to || null, contract_end: f.contract_end || null, allowances: f.allowances || null,
        notes: f.notes || null, profile,
      })
      await reload()
      setEdit(false)
      toast('Saved')
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const del = async () => {
    if (!await askConfirm(`Permanently delete ${s.full_name} and all their records? To keep history for Form E, use "Record leaving" instead.`)) return
    for (const t of ['salary_changes', 'leave_records', 'letters', 'staff_docs', 'review_items', 'todos'] as const) {
      const rows = await db.list<{ id: string; file_path?: string }>(t, { staff_id: s.id })
      for (const r of rows) {
        if (r.file_path) await db.removeFile(r.file_path).catch(() => {})
        await db.remove(t, r.id)
      }
    }
    await db.remove('staff', s.id)
    await reload()
    nav('/staff')
  }

  let blank = 0
  const F = ({ label, k, type = 'text' }: { label: string; k: keyof Staff; type?: string }) => (
    // called as a function (not <F/>) so inputs keep focus while typing
    !edit && !s[k] && s[k] !== 0 ? (blank++, null) : <Field label={label}>{edit ? <Input type={type} value={(f[k] as string) ?? ''} onChange={set(k)} /> : <div className="value">{type === 'date' ? fmtDate(s[k] as string) : (s[k] as string) || '—'}</div>}</Field>
  )

  return (
    <>
      <div className="form-actions" style={{ justifyContent: 'flex-end', marginTop: 0 }}>
        {edit ? <><button className="btn" onClick={() => { setEdit(false); setF(s); setProfile(s.profile || {}) }}>Cancel</button><button className="btn btn-primary" onClick={save}>Save changes</button></>
          : <button className="btn" onClick={() => setEdit(true)}><Pencil size={16} /> Edit details</button>}
      </div>
      <Card title="Employment">
        <div className="form-grid">
          {F({ label: 'Full name', k: 'full_name' })}
          {F({ label: 'Preferred name', k: 'preferred_name' })}
          {F({ label: 'IC number', k: 'ic_no' })}
          {F({ label: 'Date of birth', k: 'dob', type: 'date' })}
          {F({ label: 'Phone', k: 'phone' })}
          {F({ label: 'Email', k: 'email' })}
          {F({ label: 'Position at joining', k: 'position' })}
          {F({ label: 'Current title, if changed without a dated letter', k: 'current_title' })}
          {F({ label: 'Department', k: 'department' })}
          {F({ label: 'Reports to', k: 'reports_to' })}
          {F({ label: 'Employment type', k: 'employment_type' })}
          {F({ label: 'Join date', k: 'join_date', type: 'date' })}
          {F({ label: 'Probation (months)', k: 'probation_months', type: 'number' })}
          {F({ label: 'Confirmed on', k: 'confirmed_date', type: 'date' })}
          {F({ label: 'Contract ends', k: 'contract_end', type: 'date' })}
          {F({ label: 'Allowances', k: 'allowances' })}
          {F({ label: 'Starting salary (RM)', k: 'starting_salary', type: 'number' })}
          {F({ label: 'Annual leave entitlement override (days)', k: 'annual_leave_override', type: 'number' })}
          {(edit || s.notes) && <Field label="Notes" wide>{edit ? <Textarea value={f.notes || ''} onChange={set('notes')} /> : <div className="value pre">{s.notes || '—'}</div>}</Field>}
        </div>
      </Card>
      {FORM_SECTIONS.map((sec) => {
        const fields = sec.fields.filter((x) => !['full_name', 'preferred_name', 'ic_no', 'dob', 'phone', 'email'].includes(x.key))
        const shown = edit ? fields : fields.filter((x) => profile[x.key])
        blank += fields.length - shown.length
        if (!shown.length) return null
        return (
          <Card key={sec.title} title={`${sec.title}${s.form_submitted_at ? '' : ' (from employment form)'}`}>
            <div className="form-grid">
              {shown.map((fl) => (
                <Field key={fl.key} label={fl.label} wide={fl.type === 'textarea'}>
                  {edit ? <Input value={profile[fl.key] || ''} onChange={(e) => setProfile({ ...profile, [fl.key]: e.target.value })} />
                    : <div className="value pre">{profile[fl.key] || '—'}</div>}
                </Field>
              ))}
            </div>
          </Card>
        )
      })}
      {Object.keys(profile).filter((k) => !ALL_FORM_FIELDS.some((x) => x.key === k)).length > 0 && (
        <Card title="Other answers">
          <dl className="facts">{Object.entries(profile).filter(([k]) => !ALL_FORM_FIELDS.some((x) => x.key === k)).map(([k, v]) => <Fragment key={k}><dt>{k.replace(/_/g, ' ')}</dt><dd>{v}</dd></Fragment>)}</dl>
        </Card>
      )}
      {!edit && blank > 0 && <p className="muted small">{blank} blank {blank === 1 ? 'field is' : 'fields are'} hidden. Choose Edit details to fill them in.</p>}
      {edit && <Card title="Delete this person">
        <p className="muted small">Deleting removes the person from Form E counts and all history. For staff who leave, use <strong>Record leaving</strong> instead.</p>
        <button className="btn btn-danger" onClick={del}><Trash2 size={16} /> Delete staff permanently</button>
      </Card>}
    </>
  )
}

// ---------- Documents ----------

export function useOpenFile() {
  const toast = useToast()
  return async (path: string) => {
    const w = window.open('', '_blank')
    try {
      const url = await db.fileUrl(path)
      if (!url) throw new Error('File not found')
      if (url.startsWith('data:')) {
        // Browsers block navigating to data: URLs, so embed it instead.
        if (w) w.document.write(`<title>Document</title><iframe src="${url}" style="border:0;position:fixed;inset:0;width:100%;height:100%"></iframe>`)
      } else if (w) w.location.href = url
    } catch (e) {
      w?.close()
      toast((e as Error).message, 'error')
    }
  }
}

function Documents({ s }: { s: Staff }) {
  const { docs, reload, today } = useData()

  const toast = useToast()
  const open = useOpenFile()
  const [upload, setUpload] = useState<string | null>(null)
  const mine = docs.filter((d) => d.staff_id === s.id)

  const del = async (d: StaffDoc) => {
    if (!await askConfirm(`Delete ${d.file_name}?`)) return
    try {
      await db.removeFile(d.file_path).catch(() => {})
      await db.remove('staff_docs', d.id)
      await reload()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  const eaYears = Array.from(new Set([parts(today).y - 1, ...mine.filter((d) => d.doc_type === 'ea_form').map((d) => d.year!)])).filter((y) => y >= parts(s.join_date).y && (!s.end_date || y <= parts(s.end_date).y)).sort((a, b) => b - a)

  return (
    <div className="grid-2">
      <Card title="Documents" action={<button className="btn btn-primary btn-sm" onClick={() => setUpload('ic')}><Upload size={14} /> Upload</button>} className="span-rows">
        {DOC_TYPES.filter((t) => t.key !== 'ea_form').map((t) => {
          const list = mine.filter((d) => d.doc_type === t.key)
          return (
            <div key={t.key} className="doc-group">
              <div className="doc-group-head">
                <strong>{t.label}</strong>
                {t.required && !list.length && <Badge tone="red">missing</Badge>}
                <button className="link small" onClick={() => setUpload(t.key)}>+ add</button>
              </div>
              {list.map((d) => <DocRow key={d.id} d={d} onOpen={() => open(d.file_path)} onDelete={() => del(d)} />)}
            </div>
          )
        })}
      </Card>
      <Card title="EA forms" action={<button className="btn btn-sm" onClick={() => setUpload('ea_form')}><Upload size={14} /> Upload EA</button>}>
        {eaYears.length === 0 ? <Empty title="No EA forms yet" /> : eaYears.map((y) => {
          const list = mine.filter((d) => d.doc_type === 'ea_form' && d.year === y)
          return (
            <div key={y} className="doc-group">
              <div className="doc-group-head"><strong>EA {y}</strong>{!list.length && <Badge tone="amber">not uploaded</Badge>}</div>
              {list.map((d) => <DocRow key={d.id} d={d} onOpen={() => open(d.file_path)} onDelete={() => del(d)} />)}
            </div>
          )
        })}
      </Card>
      {upload && <UploadDocModal staff={s} defaultType={upload} onClose={() => setUpload(null)} />}
    </div>
  )
}

/** What the staff folder on the office PC holds, by name. The files themselves are not stored here. */
function FolderDocs({ s }: { s: Staff }) {
  const { docs } = useData()
  return (
    <div className="grid-2">
      <Card title="Key papers">
        <ul className="checklist">{TRACKED_DOCS.map((d) => {
          const ok = hasDocument(s, d.key, docs)
          return <li key={d.key} className={`cl-row ${ok ? 'done' : ''}`}>{ok ? <CheckCircle2 size={20} className="ok" /> : <Circle size={20} className="muted" />}<span className="grow">{d.label}</span><span className="muted small">{ok ? 'On file' : 'Not found'}</span></li>
        })}</ul>
      </Card>
      <Card title={`In the staff folder (${s.folder?.files.length || 0})`}>
        {s.folder ? <>
          <p className="muted small" style={{ marginTop: 0 }}>Kept on the office PC in <code>{s.folder.path}</code></p>
          {s.folder.files.map((f) => <div key={f.name} className="doc-row"><FileText size={16} className="muted" /><span className="grow ellipsis" title={f.name}>{f.name}</span></div>)}
        </> : <Empty title="No folder listed for this person" />}
      </Card>
    </div>
  )
}

function DocRow({ d, onOpen, onDelete }: { d: StaffDoc; onOpen: () => void; onDelete: () => void }) {
  return (
    <div className="doc-row">
      <FileText size={16} className="muted" />
      <button className="link grow ellipsis" onClick={onOpen}>{d.file_name}</button>
      <span className="muted small">{d.uploaded_at ? fmtDate(d.uploaded_at.slice(0, 10)) : ''}</span>
      <button className="icon-btn" onClick={onOpen} title="Open"><ExternalLink size={14} /></button>
      <button className="icon-btn" onClick={onDelete} title="Delete"><Trash2 size={14} /></button>
    </div>
  )
}

// ---------- Pay & position ----------

function Pay({ s }: { s: Staff }) {
  const { changes, today, reload } = useData()
  const toast = useToast()
  const [add, setAdd] = useState(false)
  const mine = changes.filter((c) => c.staff_id === s.id).sort((a, b) => b.effective_date.localeCompare(a.effective_date))
  const del = async (c: SalaryChange) => {
    if (!await askConfirm('Delete this record?')) return
    try { await db.remove('salary_changes', c.id); await reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  const toggle = async (c: SalaryChange) => { await db.update<SalaryChange>('salary_changes', c.id, { payroll_updated: !c.payroll_updated }); await reload() }

  return (
    <Card title={<>Pay & position history · now {fmtMoney(currentSalary(s, changes, today))}</>} action={<button className="btn btn-primary btn-sm" onClick={() => setAdd(true)}><Plus size={14} /> Record increment / promotion</button>}>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Effective</th><th>Type</th><th>Salary</th><th>Position</th><th>Letter signed</th><th>Payroll</th><th></th></tr></thead>
          <tbody>
            {mine.map((c) => (
              <tr key={c.id}>
                <td className="nowrap">{fmtDate(c.effective_date)} {c.effective_date > today && <Badge tone="blue">upcoming</Badge>}</td>
                <td className="cap">{c.change_type}</td>
                <td className="nowrap">{fmtMoney(c.old_salary)} → <strong>{fmtMoney(c.new_salary)}</strong>{c.old_salary && c.new_salary ? <span className="muted small"> (+{(((c.new_salary - c.old_salary) / c.old_salary) * 100).toFixed(1)}%)</span> : null}</td>
                <td>{c.new_position ? `${c.old_position || ''} → ${c.new_position}` : '—'}</td>
                <td className="nowrap">{fmtDate(c.signed_date)}</td>
                <td><label className="check"><input type="checkbox" checked={!!c.payroll_updated} onChange={() => toggle(c)} /> {c.payroll_updated ? 'Updated' : c.payroll_updated === null ? 'Not known' : 'Pending'}</label></td>
                <td><button className="icon-btn" onClick={() => del(c)} title="Delete"><Trash2 size={14} /></button></td>
              </tr>
            ))}
            <tr className="muted">
              <td className="nowrap">{s.join_date ? fmtDate(s.join_date) : NO_DATA}</td><td>Joined</td><td>{fmtMoney(s.starting_salary)}</td><td>{s.position}</td><td>—</td><td></td><td></td>
            </tr>
          </tbody>
        </table>
      </div>
      {add && <SalaryChangeModal staffId={s.id} onClose={() => setAdd(false)} />}
    </Card>
  )
}

// ---------- Letters ----------

function LettersTab({ s }: { s: Staff }) {
  const { letters, settings, reload } = useData()
  const printLetter = usePrintLetter()
  const [view, setView] = useState<Letter | null>(null)
  const mine = letters.filter((l) => l.staff_id === s.id).sort((a, b) => b.issued_date.localeCompare(a.issued_date))
  const label = (t: string) => LETTER_TYPES.find((x) => x.key === t)?.label || t
  return (
    <Card title="Letters issued" action={<Link to={`/letters?staff=${s.id}`} className="btn btn-primary btn-sm"><Plus size={14} /> Issue letter</Link>}>
      {mine.length === 0 ? <Empty icon={<FileText size={28} />} title="No letters issued yet" /> : (
        <table className="table hover">
          <thead><tr><th>Date</th><th>Letter</th><th>Type</th><th></th></tr></thead>
          <tbody>
            {mine.map((l) => (
              <tr key={l.id} className="clickable" onClick={() => setView(l)}>
                <td className="nowrap">{fmtDate(l.issued_date)}</td>
                <td><strong>{l.title}</strong></td>
                <td>{label(l.letter_type)}</td>
                <td className="nowrap"><button className="icon-btn" onClick={(e) => { e.stopPropagation(); printLetter(l.content, settings, `${l.title} ${s.full_name}`) }} title="Print / PDF"><Printer size={14} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view && (
        <Modal title={`${view.title} · ${fmtDate(view.issued_date)}`} onClose={() => setView(null)} wide footer={<>
          <button className="btn btn-danger" onClick={async () => { if (await askConfirm('Delete this letter record?')) { await db.remove('letters', view.id); await reload(); setView(null) } }}><Trash2 size={16} /> Delete</button>
          <button className="btn btn-primary" onClick={() => printLetter(view.content, settings, `${view.title} ${s.full_name}`)}><Printer size={16} /> {printLabel()}</button>
        </>}>
          <div className="letter-paper" dangerouslySetInnerHTML={{ __html: letterToHTML(view.content) }} />
        </Modal>
      )}
    </Card>
  )
}

// ---------- Leave ----------

function LeaveTab({ s }: { s: Staff }) {
  const { leave, today, settings, reload } = useData()
  const [add, setAdd] = useState(false)
  const [editRec, setEditRec] = useState<LeaveRecord | null>(null)
  const open = useOpenFile()
  const y = parts(today).y
  const [year, setYear] = useState(y)
  const mine = leave.filter((l) => l.staff_id === s.id && (parts(l.start_date).y === year || parts(l.end_date).y === year)).sort((a, b) => b.start_date.localeCompare(a.start_date))
  const b = leaveBalance(s, leave, settings, year, today)
  const used = (t: string) => Math.round(leave.filter((l) => l.staff_id === s.id && l.leave_type === t).reduce((n, l) => n + leaveDaysInRange(l, iso(year, 1, 1), iso(year, 12, 31)), 0) * 10) / 10
  const [setup, setSetup] = useState(false)

  const del = async (l: LeaveRecord) => {
    if (!await askConfirm('Delete this leave record?')) return
    await db.remove('leave_records', l.id)
    await reload()
  }

  const years = useMemo(() => {
    const set = new Set([y, y + 1, ...leave.filter((l) => l.staff_id === s.id).map((l) => parts(l.start_date).y)])
    return Array.from(set).sort((a, b) => b - a)
  }, [leave, s.id, y])

  return (
    <>
      <div className="stats">
        <Stat label={`Annual days left in ${year}`} value={b.tracked ? b.left : 'Not known'} hint={b.tracked ? `${b.entitled} entitled${b.carried ? `, ${b.carried} carried over` : ''}, ${b.taken} taken${b.booked ? `, ${b.booked} booked` : ''}` : 'Enter the days taken first'} tone="blue" />
        <Stat label="Earned, not used" value={b.tracked ? b.now : '·'} hint={b.now < 0 && b.tracked ? 'Leave was taken in advance' : 'Built up month by month so far'} tone="green" />
        <Stat label="MC days left" value={b.tracked ? b.sick.left : 'Not known'} hint={`${b.sick.entitled} entitled, ${b.sick.taken} taken`} tone="amber" />
        <Stat label="Emergency and unpaid" value={used('emergency') + used('unpaid')} hint={`${used('emergency')} emergency, ${used('unpaid')} unpaid`} tone="grey" />
      </div>
      {b.assumed && <p className="muted small">The join date is missing, so the lowest legal entitlement is used. Add it under Details.</p>}
      <Card title="Leave records" action={<div className="row-gap">
        <select className="input input-sm" value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn btn-sm" onClick={() => setSetup(true)}>Enter days taken</button>
        <button className="btn btn-primary btn-sm" onClick={() => setAdd(true)}><Plus size={14} /> Record leave</button>
      </div>}>
        {mine.length === 0 ? <Empty title={`No leave recorded in ${year}`} /> : (
          <table className="table">
            <thead><tr><th>Dates</th><th>Type</th><th>Days</th><th>Reason</th><th></th></tr></thead>
            <tbody>
              {mine.map((l) => (
                <tr key={l.id}>
                  <td className="nowrap">{fmtDate(l.start_date)}{l.end_date !== l.start_date ? ` – ${fmtDate(l.end_date)}` : ''}</td>
                  <td><span className={`lt-tag lt-${l.leave_type}`}>{LEAVE_TYPES.find((t) => t.key === l.leave_type)?.label}</span></td>
                  <td>{l.days}</td>
                  <td>{l.reason || '—'}{l.doc_path && <> · <button className="link small" onClick={() => open(l.doc_path!)}>slip</button></>}</td>
                  <td className="nowrap">
                    <button className="icon-btn" onClick={() => setEditRec(l)} title="Edit"><Pencil size={14} /></button>
                    <button className="icon-btn" onClick={() => del(l)} title="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {setup && <LeaveSetupModal year={year} staffId={s.id} onClose={() => setSetup(false)} />}
      {add && <LeaveModal staffId={s.id} onClose={() => setAdd(false)} />}
      {editRec && <LeaveModal staffId={s.id} record={editRec} onClose={() => setEditRec(null)} />}
    </>
  )
}

// ---------- Job description ----------

function JobTab({ s }: { s: Staff }) {
  const { jds, changes, today, reload } = useData()
  const toast = useToast()
  const [own, setOwn] = useState(false)
  const jd = jobDescriptionFor(s, jds, changes, today)
  const choose = async (id: string) => {
    try { await db.update<Staff>('staff', s.id, { jd_id: id || null }); await reload(); toast('Job description set') } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Card title={jd ? <>{jd.title} <JDBadge jd={jd} /></> : 'Job description'} action={<div className="row-gap">
      <select className="input input-sm" value={s.jd_id || ''} onChange={(e) => choose(e.target.value)} aria-label="Job description used">
        <option value="">Match by job title</option>
        {[...jds].sort((a, b) => a.title.localeCompare(b.title)).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
      </select>
      <button className="btn btn-sm" onClick={() => setOwn(true)}><Plus size={14} /> Write one for this person</button>
      {jd && <Link className="btn btn-sm" to={`/roles?role=${jd.id}`}>Open role</Link>}
    </div>}>
      {jd ? <JDBody jd={jd} /> : <Empty title="No job description matches this title yet">Choose one above or write one.</Empty>}
      {own && <JDModal onClose={() => setOwn(false)} onSaved={async (j: JobDescription) => { await db.update<Staff>('staff', s.id, { jd_id: j.id }) }} />}
    </Card>
  )
}

// ---------- Status modals ----------

function ConfirmModal({ s, onClose }: { s: Staff; onClose: () => void }) {
  const { reload } = useData()
  const toast = useToast()
  const nav = useNavigate()
  const [date, setDate] = useState(addDays(probationEnd(s), 1))
  const [letter, setLetter] = useState(true)
  const save = async () => {
    try {
      await db.update<Staff>('staff', s.id, { confirmed_date: date })
      await reload()
      toast(`${s.preferred_name || s.full_name} confirmed`)
      onClose()
      if (letter) nav(`/letters?staff=${s.id}&type=confirmation&confirmation_date=${date}`)
    } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Modal title={`Confirm ${s.preferred_name || s.full_name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Confirm employment</button></>}>
      <p className="muted">Probation of {s.probation_months} months ends on {fmtDate(probationEnd(s))}.</p>
      <Field label="Confirmed with effect from"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <label className="check"><input type="checkbox" checked={letter} onChange={(e) => setLetter(e.target.checked)} /> Prepare confirmation letter next</label>
    </Modal>
  )
}

function ExtendModal({ s, onClose }: { s: Staff; onClose: () => void }) {
  const { reload } = useData()
  const toast = useToast()
  const nav = useNavigate()
  const [months, setMonths] = useState('3')
  const [letter, setLetter] = useState(true)
  const oldEnd = probationEnd(s)
  const newEnd = addDays(addMonths(s.join_date, s.probation_months + Number(months || 0)), -1)
  const save = async () => {
    try {
      await db.update<Staff>('staff', s.id, { probation_months: s.probation_months + Number(months) })
      await reload()
      toast('Probation extended')
      onClose()
      if (letter) nav(`/letters?staff=${s.id}&type=probation_extension&probation_end=${oldEnd}&new_probation_end=${newEnd}&extension_months=${months}`)
    } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <Modal title="Extend probation" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Extend</button></>}>
      <Field label="Extend by (months)"><Input type="number" min={1} max={12} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
      <p>Probation will now end on <strong>{fmtDate(newEnd)}</strong> (was {fmtDate(oldEnd)}).</p>
      <label className="check"><input type="checkbox" checked={letter} onChange={(e) => setLetter(e.target.checked)} /> Prepare probation extension letter next</label>
    </Modal>
  )
}

/** `guided`: opened from the leaving steps, which offer the letter as a step of their own. */
export function LeavingModal({ s, guided, onClose }: { s: Staff; guided?: boolean; onClose: () => void }) {
  const { today, reload } = useData()
  const toast = useToast()
  const nav = useNavigate()
  const [f, setF] = useState({ end_type: s.end_type || 'Resignation', resignation_date: (s.profile?.resignation_date as string) || today, end_date: s.end_date || addMonths(today, 1), end_reason: s.end_reason || '' })
  const [letter, setLetter] = useState(!s.end_date && !guided)
  const save = async () => {
    try {
      await db.update<Staff>('staff', s.id, { status_unclear: false, end_type: f.end_type, end_date: f.end_date, end_reason: f.end_reason || null, offboarding: s.offboarding || {}, profile: { ...(s.profile || {}), resignation_date: f.resignation_date } })
      await reload()
      toast('Leaving recorded')
      onClose()
      if (letter && f.end_type === 'Resignation') nav(`/letters?staff=${s.id}&type=resignation_acceptance&resignation_date=${f.resignation_date}&last_working_date=${f.end_date}&back=/staff/${s.id}/leaving`)
      else if (!guided) nav(`/staff/${s.id}/leaving`)
    } catch (e) { toast((e as Error).message, 'error') }
  }
  const undo = async () => {
    if (!await askConfirm('Remove the leaving record? (e.g. resignation withdrawn)')) return
    await db.update<Staff>('staff', s.id, { end_date: null, end_type: null, end_reason: null })
    await reload()
    onClose()
  }
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  return (
    <Modal title={`${s.preferred_name || s.full_name} is leaving`} onClose={onClose} footer={<>
      {s.end_date && <button className="btn btn-ghost" onClick={undo}><Undo2 size={16} /> Undo leaving</button>}
      <button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Save</button>
    </>}>
      <div className="form-grid">
        <Field label="Reason for leaving">
          <Select value={f.end_type} onChange={set('end_type')}>
            <option>Resignation</option><option>Contract ended</option><option>Termination</option><option>Retirement</option><option>Mutual separation</option><option>Death</option><option>Other</option>
          </Select>
        </Field>
        {f.end_type === 'Resignation' && <Field label="Resignation letter date"><Input type="date" value={f.resignation_date} onChange={set('resignation_date')} /></Field>}
        <Field label="Last working day *"><Input type="date" required value={f.end_date} onChange={set('end_date')} /></Field>
        <Field label="Remarks" wide><Input value={f.end_reason} onChange={set('end_reason')} placeholder="e.g. Further studies" /></Field>
      </div>
      <p className="muted small">An offboarding checklist (CP22A, final pay, property return…) starts once you save.{f.end_type !== 'Death' && f.end_date && ` CP22A, where required, is due by ${fmtDate(addDays(f.end_date, -30))}.`}</p>
      {f.end_type === 'Retirement' && s.dob && between(s.dob, f.end_date || today).years < 60 && <p className="warn-note" role="status">They will be under 60 on that date. The law does not allow retiring most staff for their age before 60, unless they choose to retire early.</p>}
      {!guided && f.end_type === 'Resignation' && <label className="check"><input type="checkbox" checked={letter} onChange={(e) => setLetter(e.target.checked)} /> Prepare resignation acceptance letter next</label>}
    </Modal>
  )
}
