import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, CheckCircle2, Circle, UserMinus, UserPlus } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { setChecklistTask } from '../lib/todos'
import { journeyFor, stepsFor, type JourneyKind, type Step } from '../lib/journeys'
import { Avatar, Badge, Card, Empty, PageHead } from '../components/ui'
import QuickActions from '../components/QuickActions'
import { LeavingModal } from './StaffProfile'
import { currentPosition, diffDays, fmtDate, NOT_NEEDED, type Staff } from '../../supabase/functions/_shared/hr.ts'

function Progress({ done, total }: { done: number; total: number }) {
  return <div className="steps-bar" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label="Steps done"><span style={{ width: `${(done / total) * 100}%` }} /></div>
}

function StepRow({ step, s, isNext, locked, openForm }: { step: Step; s: Staff; isNext: boolean; locked: boolean; openForm: () => void }) {
  const { review, today, reload } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const days = step.due ? diffDays(today, step.due) : null
  const save = async (key: string, done: boolean, note?: string) => {
    setBusy(true)
    try { await setChecklistTask(s, step.field!, key, done, review, today, note); await reload() } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  return (
    <li className={`step ${step.done ? 'done' : ''} ${isNext ? 'next' : ''} ${locked ? 'locked' : ''}`}>
      {step.field && !step.parts
        ? <input type="checkbox" checked={step.done} disabled={busy || locked} onChange={(e) => save(step.key, e.target.checked)} aria-label={`Done: ${step.title}`} />
        : <span className="step-auto" title="Ticks itself once the record is filled in">{step.done ? <CheckCircle2 size={19} /> : <Circle size={19} />}</span>}
      <div className="grow">
        <h3>{step.title} {isNext && <Badge tone="blue">Next</Badge>}{step.skipped && <Badge>Not needed</Badge>}</h3>
        {(!step.done || !step.field) && <p className="small">{step.detail}</p>}
        {step.parts && <div className="step-parts">{step.parts.map((p) => <label key={p.key} className="check"><input type="checkbox" checked={p.done} disabled={busy || (p.done && !s.checklist?.[p.key]?.done)} onChange={(e) => save(p.key, e.target.checked)} /> {p.label}</label>)}</div>}
        {!locked && (!step.done || step.actions?.some((a) => a.form)) && <div className="step-actions">
          {step.actions?.map((a) => a.form
            ? <button key={a.label} className={`btn btn-sm ${isNext ? 'btn-primary' : ''}`} onClick={openForm}>{a.label}</button>
            : a.href
              ? <a key={a.label} className="btn btn-sm" href={a.href} target="_blank" rel="noreferrer">{a.label} <ArrowUpRight size={14} /></a>
              : <Link key={a.label} className={`btn btn-sm ${isNext && a === step.actions![0] ? 'btn-primary' : ''}`} to={a.to!}>{a.label}</Link>)}
          {step.optional && !step.done && <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => save(step.key, true, NOT_NEEDED)}>Not needed</button>}
        </div>}
      </div>
      <div className="when small">
        {step.done ? step.done_on && <span className="muted">Done {fmtDate(step.done_on)}</span> : days !== null && !locked && <>
          <div>By {fmtDate(step.due)}</div>
          <div className={days < 0 ? 'warn-text' : 'muted'}>{days < 0 ? `${-days} day${days === -1 ? '' : 's'} ago` : days === 0 ? 'Today' : `in ${days} day${days === 1 ? '' : 's'}`}</div>
        </>}
      </div>
    </li>
  )
}

export function JourneyPage({ kind }: { kind: JourneyKind }) {
  const { id } = useParams()
  const data = useData()
  const { staff, changes, today } = data
  const [form, setForm] = useState(false)
  const s = staff.find((x) => x.id === id)
  if (!s) return <Empty title="Staff not found"><Link to="/staff">Back to staff list</Link></Empty>
  const steps = stepsFor(kind, s, data)
  const done = steps.filter((x) => x.done).length
  const next = steps.find((x) => !x.done)
  const waiting = kind === 'leaving' && !s.end_date
  const groups = Array.from(new Set(steps.map((x) => x.group)))
  const first = s.preferred_name || s.full_name
  return (
    <>
      <Link className="link back" to="/moves"><ArrowLeft size={16} /> Joining &amp; leaving</Link>
      <PageHead title={kind === 'joining' ? `${first} is joining` : s.end_type === 'Death' ? `Final steps for ${first}` : `${first} is leaving`}
        sub={`${currentPosition(s, changes, today)} · ${kind === 'joining' ? `first day ${fmtDate(s.join_date)}` : s.end_date ? `last day ${fmtDate(s.end_date)}` : 'last day not recorded yet'}`}
        actions={<Link className="btn" to={`/staff/${s.id}`}>Open profile</Link>} />
      <Card>
        <div className="steps-head"><strong>{done === steps.length ? 'All steps done' : `${done} of ${steps.length} steps done`}</strong>{next && <span className="muted">Next: {next.title}</span>}</div>
        <Progress done={done} total={steps.length} />
      </Card>
      {groups.map((g) => (
        <Card key={g} title={g}>
          <ol className="steps-list">{steps.filter((x) => x.group === g).map((x) => <StepRow key={x.key} step={x} s={s} isNext={x === next} locked={waiting && x.key !== 'record'} openForm={() => setForm(true)} />)}</ol>
        </Card>
      ))}
      <p className="muted small">The same ticks show on the to-do list and the staff profile. This is a guide, not legal advice.</p>
      {form && <LeavingModal guided s={s} onClose={() => setForm(false)} />}
    </>
  )
}

/** Everyone who is part-way through joining or leaving. */
export function Journeys() {
  const data = useData()
  const { staff, changes, today } = data
  const [start, setStart] = useState(false)
  const all = staff.flatMap((s) => { const j = journeyFor(s, data); return j ? [{ s, ...j }] : [] })
  const list = (kind: JourneyKind) => {
    const rows = all.filter((x) => x.kind === kind).sort((a, b) => (kind === 'joining' ? b.s.join_date.localeCompare(a.s.join_date) : (a.s.end_date || '').localeCompare(b.s.end_date || '')))
    if (!rows.length) return <Empty icon={kind === 'joining' ? <UserPlus size={26} /> : <UserMinus size={26} />} title={kind === 'joining' ? 'Nobody is joining right now' : 'Nobody is leaving right now'} />
    return (
      <ul className="people journeys">
        {rows.map(({ s, done, total, next }) => (
          <li key={s.id}>
            <Avatar name={s.full_name} size={36} />
            <div className="grow">
              <Link to={`/staff/${s.id}/${kind}`}><strong>{s.full_name}</strong></Link>
              <div className="muted small">{currentPosition(s, changes, today)} · {kind === 'joining' ? `first day ${fmtDate(s.join_date)}` : `last day ${fmtDate(s.end_date)}`}</div>
              <Progress done={done} total={total} />
              <div className="small">{done} of {total} done. Next: {next.title}{next.due && ` by ${fmtDate(next.due)}`}</div>
            </div>
            <Link className="btn btn-sm" to={`/staff/${s.id}/${kind}`}>Continue</Link>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <>
      <PageHead title="Joining & leaving" sub="Everyone who still has steps open, and what comes next for each."
        actions={<><button className="btn" onClick={() => setStart(true)}><UserMinus size={16} /> Someone is leaving</button><Link className="btn btn-primary" to="/staff/new"><UserPlus size={16} /> Someone is joining</Link></>} />
      <Card title="Joining">{list('joining')}</Card>
      <Card title="Leaving">{list('leaving')}</Card>
      {start && <QuickActions first="leaving" onClose={() => setStart(false)} />}
    </>
  )
}
