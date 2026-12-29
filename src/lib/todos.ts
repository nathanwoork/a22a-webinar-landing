// One list of everything that is still open. Only a person's own to-dos are stored; the rest are read
// straight from the record they belong to, so a tick here and a tick there are the same tick.
import { useMemo } from 'react'
import { useData } from './store'
import { db } from './db'
import { checkedFinding, complianceFindings, deadlines, deadlinesFrom, dutyState, DUTIES, findingKey, STAMP_EXEMPT, type ComplianceCheck } from './compliance'
import {
  addDays, answeredByRecord, diffDays, fmtDate, fmtMoney, isActive, iso, NOT_NEEDED, offboardingTasks, onboardingTasks, parts, probationEnd, staffStatus,
  type Checklist, type JobDescription, type ReviewItem, type SalaryChange, type Staff,
} from '../../supabase/functions/_shared/hr.ts'

export interface OwnTodo {
  id: string
  title: string
  detail?: string | null
  due?: string | null
  staff_id?: string | null
  url?: string | null
  done: boolean
  done_on?: string | null
  created_at?: string
}

export type TodoSource = 'own' | 'staff' | 'legal' | 'question' | 'jd'
export const SOURCE_LABEL: Record<TodoSource, string> = { own: 'My own', staff: 'Staff tasks', legal: 'Legal', question: 'To confirm', jd: 'Job descriptions' }

export interface TodoItem {
  id: string
  source: TodoSource
  title: string
  detail?: string | null
  due?: string | null
  done: boolean
  done_on?: string | null
  staff_id?: string | null
  /** Page that holds the original record. */
  to?: string
  toLabel?: string
  own?: OwnTodo
  /** A question about the records, with room for the answer. */
  ask?: ReviewItem
  /** Saves the tick on the original record. Missing when the item clears by itself once the record is fixed. */
  tick?: (done: boolean) => Promise<unknown>
}

/** Ticks an onboarding or leaving task, and settles any question that asks about that same task. */
export async function setChecklistTask(s: Staff, field: 'checklist' | 'offboarding', key: string, done: boolean, review: ReviewItem[], today: string, note?: string) {
  const cur: Checklist = { ...(s[field] || {}) }
  const old = cur[key]?.note
  cur[key] = { ...(cur[key] || {}), done, date: done ? today : null, note: note ?? (old === NOT_NEEDED ? null : old ?? null) }
  await db.update<Staff>('staff', s.id, { [field]: cur } as Partial<Staff>)
  if (field !== 'checklist') return
  for (const r of review) if (r.staff_id === s.id && r.task === key && r.done !== done) await db.update<ReviewItem>('review_items', r.id, { done, done_on: done ? today : null })
}

async function setCheck(key: string, on: boolean, checks: ComplianceCheck[], today: string) {
  if (on) await db.insert<ComplianceCheck>('compliance_checks', { key, done_on: today })
  else for (const c of checks) if (c.key === key) await db.remove('compliance_checks', c.id)
}

type Data = Omit<ReturnType<typeof useData>, 'reload'>

export function buildTodos({ staff, changes, leave, docs, jds, review, checks, todos, settings, today }: Data): TodoItem[] {
  const out: TodoItem[] = []
  const byId = new Map(staff.map((s) => [s.id, s]))
  const short = (s: Staff) => s.preferred_name || s.full_name

  for (const t of todos) out.push({
    id: `own-${t.id}`, source: 'own', title: t.title, detail: t.detail, due: t.due, done: t.done, done_on: t.done_on, staff_id: t.staff_id, own: t,
    ...(t.staff_id && byId.has(t.staff_id) ? { to: `/staff/${t.staff_id}`, toLabel: 'Staff record' } : {}),
    tick: (done) => db.update<OwnTodo>('todos', t.id, { done, done_on: done ? today : null }),
  })

  /** staff id + task, for tasks on this list, so linked questions and legal points are not listed twice. */
  const covered = new Set<string>()
  for (const s of staff) {
    const st = staffStatus(s, today)
    if (st === 'unclear') continue
    const base = { source: 'staff' as const, staff_id: s.id }
    const since = s.join_date ? diffDays(s.join_date, today) : Infinity
    if (st !== 'left') for (const t of onboardingTasks(s)) {
      const item = s.checklist?.[t.key]
      if (since > (t.key === 'cp22' && !item?.done ? 365 : 60)) continue
      const exempt = t.key === 'stamping' && s.join_date >= '2026-01-01' && s.starting_salary != null && s.starting_salary <= STAMP_EXEMPT
      if (exempt && !item?.done) continue
      covered.add(`${s.id}:${t.key}`)
      out.push({
        ...base, id: `onb-${s.id}-${t.key}`, title: `${t.label}: ${short(s)}`, due: t.key === 'offer_letter' ? null : t.due,
        detail: t.key === 'stamping' ? 'Due 30 days after signing. The date shown assumes it was signed on the start date.' : t.hint,
        done: !!item?.done, done_on: item?.date, to: `/staff/${s.id}/joining`, toLabel: 'Joining steps',
        tick: (done) => setChecklistTask(s, 'checklist', t.key, done, review, today),
      })
    }
    if (s.end_date && diffDays(s.end_date, today) <= 120) for (const t of offboardingTasks(s)) {
      const item = s.offboarding?.[t.key]
      out.push({
        ...base, id: `off-${s.id}-${t.key}`, title: `${t.label}: ${short(s)}`, detail: `Last day ${fmtDate(s.end_date)}`, due: t.due,
        done: !!item?.done, done_on: item?.date, to: `/staff/${s.id}/leaving`, toLabel: 'Leaving steps',
        tick: (done) => setChecklistTask(s, 'offboarding', t.key, done, review, today),
      })
    }
    if (st === 'probation' && diffDays(today, probationEnd(s)) <= 30) out.push({ ...base, id: `prob-${s.id}`, title: `Confirm or extend probation: ${short(s)}`, detail: 'Clears once you record the decision on the profile.', due: probationEnd(s), done: false, to: `/staff/${s.id}`, toLabel: 'Staff record' })
    if (st !== 'left' && s.contract_end && !s.end_date && diffDays(today, s.contract_end) <= 60) out.push({ ...base, id: `contract-${s.id}`, title: `Renew or end the contract: ${short(s)}`, detail: 'Clears once you change the contract end date or record leaving.', due: s.contract_end, done: false, to: `/staff/${s.id}?tab=details`, toLabel: 'Staff details' })
    if (st !== 'left' && s.form_token && !s.form_submitted_at) out.push({ ...base, id: `form-${s.id}`, title: `Get the employment form back: ${short(s)}`, detail: 'Clears once the form is submitted.', done: false, to: `/staff/${s.id}`, toLabel: 'Staff record' })
  }

  for (const c of changes) {
    const s = byId.get(c.staff_id)
    if (!s || c.payroll_updated == null || (c.payroll_updated && diffDays(c.effective_date, today) > 60)) continue
    out.push({
      id: `pay-${c.id}`, source: 'staff', staff_id: s.id, title: `Update payroll: ${short(s)}`, detail: `${fmtMoney(c.old_salary)} to ${fmtMoney(c.new_salary)}`, due: c.effective_date,
      done: c.payroll_updated, to: `/staff/${s.id}?tab=pay`, toLabel: 'Pay history', tick: (done) => db.update<SalaryChange>('salary_changes', c.id, { payroll_updated: done }),
    })
  }

  // Balances and carried-over days need the totals for the year before leave was recorded here.
  const last = settings.leave_start_year - 1
  const noLeave = diffDays(today, iso(last, 12, 31)) <= 45 && diffDays(iso(last, 12, 31), today) <= 366
    ? staff.filter((s) => isActive(s, today) && !(s.join_date > iso(last, 12, 31)) && s.leave_setup?.[last]?.annual_taken == null).length : 0
  if (noLeave && settings.leave_carry !== 'none') out.push({
    id: `leave-start-${last}`, source: 'staff', title: `Enter the leave taken in ${last} for ${noLeave} ${noLeave === 1 ? 'person' : 'people'}`, detail: `Works out what each person brings into ${last + 1}. Clears once everyone has a figure.`,
    due: iso(last + 1, 1, 15), done: false, to: `/leave?setup=${last}`, toLabel: 'Enter days taken',
  })

  const { y, m } = parts(today)
  // Leave counts depend on the holiday list, so next year's dates are needed before the year starts.
  for (const year of m >= 10 ? [y, y + 1] : [y]) {
    if (new RegExp(`^\\s*${year}-`, 'm').test(settings.holidays)) continue
    out.push({ id: `holidays-${year}`, source: 'legal', title: `Add the ${year} public holidays`, detail: 'Leave is counted from this list. Clears once the dates are in Settings.', due: iso(year - 1, 12, 15), done: false, to: '/settings', toLabel: 'Settings' })
  }

  for (const d of deadlines(deadlinesFrom(today), addDays(today, 60))) {
    const c = checks.find((x) => x.key === d.key)
    out.push({ id: `law-${d.key}`, source: 'legal', title: d.title, detail: d.detail, due: d.date, done: !!c, done_on: c?.done_on, to: '/compliance?tab=deadlines', toLabel: 'Deadlines', tick: (on) => setCheck(d.key, on, checks, today) })
  }
  // Points the staff tasks above already cover one by one.
  const listed = new Set(['cp22', 'probation', 'contract', 'leaving'])
  const asked = new Set(review.filter((r) => !r.done).map((r) => r.staff_id))
  for (const f of complianceFindings({ settings, staff, changes, leave, docs, today })) {
    if ((f.level !== 'fix' && f.level !== 'check') || listed.has(f.key)) continue
    const people = f.people.filter((p) => !(f.key === 'stamping' && covered.has(`${p.id}:stamping`)) && !(f.key === 'unclear' && asked.has(p.id)))
    if (f.people.length && !people.length) continue
    const c = checkedFinding(f, checks)
    const names = people.slice(0, 3).map((p) => p.name).join(', ') + (people.length > 3 ? ` and ${people.length - 3} more` : '')
    out.push({
      id: `find-${f.key}`, source: 'legal', title: f.title, detail: [f.action, names].filter(Boolean).join(' '), done: !!c, done_on: c?.done_on, to: '/compliance', toLabel: 'Compliance',
      tick: f.level === 'check' ? (on) => setCheck(findingKey(f), on, checks, today) : undefined,
    })
  }
  const left = DUTIES.flatMap((g) => g.items).filter((d) => !dutyState(d.key, d.repeat, checks, today).current).length
  if (left) out.push({ id: 'duties', source: 'legal', title: `Confirm ${left} company ${left > 1 ? 'duties' : 'duty'}`, detail: 'Tick each one on the Compliance page.', done: false, to: '/compliance?tab=duties', toLabel: 'Company duties' })

  for (const r of review) {
    if (r.task && covered.has(`${r.staff_id}:${r.task}`)) continue
    out.push({
      id: `ask-${r.id}`, source: 'question', title: r.question, detail: r.done && r.answer ? `Answer: ${r.answer}` : r.detail, done: r.done, done_on: r.done_on, staff_id: r.staff_id,
      ask: r, ...(r.staff_id && byId.has(r.staff_id) ? { to: `/staff/${r.staff_id}`, toLabel: 'Staff record' } : {}), tick: answeredByRecord(r, byId.get(r.staff_id || '')) ? undefined : (done) => db.update<ReviewItem>('review_items', r.id, { done, done_on: done ? today : null }),
    })
  }

  for (const j of jds) if (j.source_type === 'draft' && !(j.reviewed && j.source === 'Written here')) out.push({
    id: `jd-${j.id}`, source: 'jd', title: `Review the job description: ${j.title}`, detail: j.department, done: !!j.reviewed, to: `/roles?role=${j.id}`, toLabel: 'Job description',
    tick: (done) => db.update<JobDescription>('job_descriptions', j.id, { reviewed: done }),
  })

  return out.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
}

export function useTodos() {
  const d = useData()
  const items = useMemo(() => buildTodos(d), [d])
  return { items, today: d.today }
}

/** Open items that are past their date or due in the next 7 days. */
export const dueSoon = (items: TodoItem[], today: string) => items.filter((t) => !t.done && t.due && diffDays(today, t.due) <= 7)
