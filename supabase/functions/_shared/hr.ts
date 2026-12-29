// Core HR logic shared by the web app and the Supabase edge functions.
// Pure TypeScript with no imports, so it runs in both the browser and Deno.
// All dates are ISO strings "YYYY-MM-DD" and are handled as calendar dates (no timezones).

// ---------- Types ----------

export type ChecklistItem = { done: boolean; date?: string | null; note?: string | null }
export type Checklist = Record<string, ChecklistItem>

export interface Staff {
  id: string
  full_name: string
  preferred_name?: string | null
  ic_no?: string | null
  email?: string | null
  phone?: string | null
  dob?: string | null
  gender?: string | null
  position: string
  department?: string | null
  employment_type?: string | null
  join_date: string
  probation_months: number
  confirmed_date?: string | null
  starting_salary?: number | null
  end_date?: string | null
  end_type?: string | null
  end_reason?: string | null
  annual_leave_override?: number | null
  /** Leave figures brought in by hand, by year: days carried in, and days taken before leave was recorded here. */
  leave_setup?: Record<string, { carried?: number | null; annual_taken?: number | null; mc_taken?: number | null }> | null
  checklist?: Checklist | null
  offboarding?: Checklist | null
  profile?: Record<string, string> | null
  form_token?: string | null
  form_sent_at?: string | null
  form_submitted_at?: string | null
  notes?: string | null
  /** Title held now, when the files don't say when it changed. Dated promotions still win. */
  current_title?: string | null
  reports_to?: string | null
  contract_end?: string | null
  allowances?: string | null
  /** Job description that applies to this person; otherwise matched by current title. */
  jd_id?: string | null
  /** The records don't settle whether this person still works here. */
  status_unclear?: boolean | null
  /** What is kept in the paper/PC folder for this person (names only, not the files). */
  folder?: { path: string; files: { name: string; kind: string }[] } | null
  created_at?: string
}

export interface JobDescription {
  id: string
  title: string
  department?: string | null
  reports_to?: string | null
  summary?: string | null
  responsibilities: string[]
  requirements?: string[] | null
  /** 'file' = wording taken from a company document; 'draft' = written for review. */
  source_type: 'file' | 'draft'
  source?: string | null
  reviewed?: boolean | null
  created_at?: string
}

export interface ReviewItem {
  id: string
  staff_id?: string | null
  question: string
  detail?: string | null
  done: boolean
  answer?: string | null
  /** Onboarding task this question is about. Ticking that task settles the question too. */
  task?: string | null
  /** Staff details that answer it. The question closes by itself once they are all filled in. */
  fields?: AskField[] | null
  done_on?: string | null
  created_at?: string
}

export type AskField = 'position' | 'join_date' | 'confirmed_date'
export const ASK_LABEL: Record<AskField, string> = { position: 'Role', join_date: 'Join date', confirmed_date: 'Confirmed on' }

export const hasDetail = (s: Staff, k: AskField) => ![undefined, null, '', NO_DATA, 'Not recorded'].includes(s[k])

/** True once the staff record itself holds what the question asks for. */
export function answeredByRecord(r: ReviewItem, s?: Staff) {
  return !!s && !!r.fields?.length && r.fields.every((k) => hasDetail(s, k))
}

export type ChangeType = 'increment' | 'promotion' | 'adjustment' | 'decrement'

export interface SalaryChange {
  id: string
  staff_id: string
  change_type: ChangeType
  old_salary?: number | null
  new_salary?: number | null
  old_position?: string | null
  new_position?: string | null
  signed_date?: string | null
  effective_date: string
  /** null = not known (e.g. imported history), so no payroll reminder is raised. */
  payroll_updated: boolean | null
  notes?: string | null
  created_at?: string
}

export type LeaveType =
  | 'annual' | 'mc' | 'emergency' | 'unpaid' | 'hospitalisation' | 'maternity' | 'paternity'

export interface LeaveRecord {
  id: string
  staff_id: string
  leave_type: LeaveType
  start_date: string
  end_date: string
  days: number
  reason?: string | null
  doc_path?: string | null
  created_at?: string
}

export interface StaffDoc {
  id: string
  staff_id: string
  doc_type: string
  year?: number | null
  file_name: string
  file_path: string
  uploaded_at?: string
}

export interface Letter {
  id: string
  staff_id: string
  letter_type: string
  title: string
  content: string
  issued_date: string
  created_at?: string
}

// ---------- Labels ----------

export const LEAVE_TYPES: { key: LeaveType; label: string; short: string }[] = [
  { key: 'annual', label: 'Annual leave', short: 'AL' },
  { key: 'mc', label: 'Medical leave (MC)', short: 'MC' },
  { key: 'emergency', label: 'Emergency leave', short: 'EL' },
  { key: 'unpaid', label: 'Unpaid leave', short: 'UL' },
  { key: 'hospitalisation', label: 'Hospitalisation', short: 'HL' },
  { key: 'maternity', label: 'Maternity leave', short: 'ML' },
  { key: 'paternity', label: 'Paternity leave', short: 'PL' },
]

export interface StaffTask { key: string; label: string; hint?: string; due?: string }

/** Joining tasks that apply to this person, in the order they are done. */
export function onboardingTasks(s: Staff): StaffTask[] {
  const month = s.join_date ? addDays(s.join_date, 30) : undefined
  const onSite = /site|foreman|project manager|m ?& ?e supervisor/i.test(`${s.current_title || s.position} ${s.department || ''}`)
  return [
    { key: 'offer_letter', label: 'Prepare offer letter', due: s.join_date || undefined },
    { key: 'handbook', label: 'Give staff handbook and get it signed' },
    { key: 'tp3', label: 'Get Form TP3', hint: 'Previous employment income this year' },
    ...(onSite ? [{ key: 'cidb', label: 'Check CIDB card', hint: 'Needed before working on a construction site' }] : []),
    { key: 'stamping', label: 'Stamp employment contract', hint: 'LHDN e-Duti Setem, within 30 days of signing', due: month },
    { key: 'cp22', label: 'Submit CP22 to LHDN', hint: 'Within 30 days of joining', due: month },
    { key: 'epf_socso', label: 'Register with EPF, SOCSO and EIS', hint: 'SOCSO within 30 days of joining, EPF before the first contribution', due: month },
  ]
}

/** Leaving tasks that apply, given how the person is leaving. */
export function offboardingTasks(s: Staff): StaffTask[] {
  const end = s.end_date || undefined, death = s.end_type === 'Death', sacked = s.end_type === 'Termination'
  return [
    ...(sacked ? [{ key: 'fair_process', label: 'Check the dismissal was handled fairly', hint: 'Show cause letter, hearing and notes on file', due: end }] : []),
    ...(death ? [] : [{ key: 'acceptance_letter', label: s.end_type && s.end_type !== 'Resignation' ? 'Give the leaving terms in writing' : 'Issue resignation acceptance / release letter' }]),
    { key: 'cp22a', label: 'Submit CP22A to LHDN', hint: death ? 'Within 30 days of being told of the death' : 'At least 30 days before last day, where required', due: end && addDays(end, death ? 30 : -30) },
    ...(death ? [] : [{ key: 'handover', label: 'Hand over work', due: end }]),
    { key: 'property', label: 'Company property returned', due: end },
    { key: 'access', label: 'Remove system & email access', due: end },
    { key: 'final_pay', label: 'Process final salary & leave encashment', due: end },
    ...(sacked ? [{ key: 'benefit', label: 'Pay any lay-off benefit', hint: 'Within 7 days of the last day', due: end && addDays(end, 7) }] : []),
    { key: 'contributions', label: 'Stop EPF, SOCSO and EIS after the final pay' },
    ...(death ? [] : [{ key: 'service_letter', label: 'Give a certificate of service' }]),
  ]
}

/** Note saved on a task that was ticked because it does not apply. */
export const NOT_NEEDED = 'Not needed'

export const DOC_TYPES: { key: string; label: string; required?: boolean }[] = [
  { key: 'ic', label: 'IC (front & back)', required: true },
  { key: 'resume', label: 'Resume', required: true },
  { key: 'certificate', label: 'Certificates', required: true },
  { key: 'tp3', label: 'Form TP3' },
  { key: 'contract', label: 'Signed contract' },
  { key: 'ea_form', label: 'EA Form' },
  { key: 'other', label: 'Other' },
]

// ---------- Date helpers ----------

const pad = (n: number) => String(n).padStart(2, '0')

export function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return { y, m, d }
}

export function iso(y: number, m: number, d: number) {
  return `${y}-${pad(m)}-${pad(d)}`
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

function toUTC(s: string) {
  const { y, m, d } = parts(s)
  return Date.UTC(y, m - 1, d)
}

/** Today's date in the given IANA timezone (default Malaysia). */
export function todayISO(timeZone = 'Asia/Kuala_Lumpur') {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  return f.format(new Date())
}

export function addDays(s: string, n: number) {
  if (!s) return ''
  const t = new Date(toUTC(s) + n * 86400000)
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

/** Adds calendar months, clamping to the month end (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(s: string, n: number) {
  if (!s) return ''
  const { y, m, d } = parts(s)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)))
}

export function diffDays(a: string, b: string) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000)
}

export function fmtDate(s?: string | null) {
  if (!s) return '—'
  const { y, m, d } = parts(s)
  return `${pad(d)}/${pad(m)}/${y}`
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function fmtLongDate(s?: string | null) {
  if (!s) return '—'
  const { y, m, d } = parts(s)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

export function fmtMoney(n?: number | null) {
  if (n === null || n === undefined || isNaN(Number(n))) return '—'
  return 'RM ' + Number(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Whole years/months/days from a to b. */
export function between(a: string, b: string) {
  const A = parts(a), B = parts(b)
  let years = B.y - A.y, months = B.m - A.m, days = B.d - A.d
  if (days < 0) { months -= 1; days += daysInMonth(B.m === 1 ? B.y - 1 : B.y, B.m === 1 ? 12 : B.m - 1) }
  if (months < 0) { years -= 1; months += 12 }
  return { years, months, days }
}

/** Shown, and stored as the position, where a detail is missing from the records. */
export const NO_DATA = 'No data available'

export function serviceLabel(from: string, to: string) {
  if (!from) return NO_DATA
  if (diffDays(from, to) < 0) return 'Not started'
  const { years, months, days } = between(from, to)
  const out: string[] = []
  if (years) out.push(`${years} yr${years > 1 ? 's' : ''}`)
  if (months) out.push(`${months} mth${months > 1 ? 's' : ''}`)
  if (!years && !months) out.push(`${days} day${days === 1 ? '' : 's'}`)
  return out.join(' ')
}

/** Next occurrence (on or after `from`) of the month/day of `date`. 29 Feb falls on 28 Feb in other years. */
export function nextAnniversary(date: string, from: string) {
  const { m, d } = parts(date)
  const f = parts(from)
  const make = (y: number) => iso(y, m, Math.min(d, daysInMonth(y, m)))
  const thisYear = make(f.y)
  return diffDays(from, thisYear) >= 0 ? thisYear : make(f.y + 1)
}

/** Malaysian IC: YYMMDD-PB-###G. Returns date of birth if the first 6 digits are a valid date. */
export function dobFromIC(ic?: string | null, today = todayISO()) {
  const digits = (ic || '').replace(/\D/g, '')
  if (digits.length < 6) return null
  const yy = Number(digits.slice(0, 2)), mm = Number(digits.slice(2, 4)), dd = Number(digits.slice(4, 6))
  if (mm < 1 || mm > 12 || dd < 1) return null
  const cur = parts(today).y % 100
  const y = (yy > cur ? 1900 : 2000) + yy
  if (dd > daysInMonth(y, mm)) return null
  return iso(y, mm, dd)
}

export function genderFromIC(ic?: string | null) {
  const digits = (ic || '').replace(/\D/g, '')
  if (digits.length !== 12) return null
  return Number(digits[11]) % 2 === 0 ? 'Female' : 'Male'
}

// ---------- Staff status ----------

export type StaffStatus = 'upcoming' | 'probation' | 'confirmed' | 'notice' | 'left' | 'unclear'

export function probationEnd(s: Staff) {
  if (!s.join_date) return ''
  return addDays(addMonths(s.join_date, s.probation_months || 0), -1)
}

export function staffStatus(s: Staff, today: string): StaffStatus {
  if (s.status_unclear) return 'unclear'
  if (s.end_date && diffDays(s.end_date, today) > 0) return 'left'
  if (s.end_date) return 'notice'
  if (!s.join_date) return 'confirmed'
  if (diffDays(today, s.join_date) > 0) return 'upcoming'
  if (s.confirmed_date) return 'confirmed'
  // Long past any probation with no confirmation letter on file: treat as confirmed, date unknown.
  if (today > addMonths(s.join_date, Math.max(12, (s.probation_months || 0) + 6))) return 'confirmed'
  return 'probation'
}

export const STATUS_LABEL: Record<StaffStatus, string> = {
  upcoming: 'Joining soon',
  probation: 'Probation',
  confirmed: 'Confirmed',
  notice: 'Serving notice',
  left: 'Left',
  unclear: 'To confirm',
}

export function isActive(s: Staff, today: string) {
  const st = staffStatus(s, today)
  return st !== 'left' && st !== 'upcoming' && st !== 'unclear'
}

/** Salary/position changes that have taken effect by `today`, oldest first. */
function effectiveChanges(staffId: string, changes: SalaryChange[], today: string) {
  return changes
    .filter((c) => c.staff_id === staffId && diffDays(c.effective_date, today) >= 0)
    .sort((a, b) => a.effective_date.localeCompare(b.effective_date))
}

export function currentSalary(s: Staff, changes: SalaryChange[], today: string) {
  let v = s.starting_salary ?? null
  for (const c of effectiveChanges(s.id, changes, today)) if (c.new_salary != null) v = c.new_salary
  return v
}

export function currentPosition(s: Staff, changes: SalaryChange[], today: string) {
  let v = s.current_title || s.position
  for (const c of effectiveChanges(s.id, changes, today)) if (c.new_position) v = c.new_position
  return v
}

/** Date the current salary figure comes from, so old figures can be flagged. */
export function salaryAsOf(s: Staff, changes: SalaryChange[], today: string) {
  const c = effectiveChanges(s.id, changes, today).filter((x) => x.new_salary != null).pop()
  return c ? c.effective_date : s.starting_salary != null ? s.join_date : ''
}

/** True when the pay on record is more than two years old and probably out of date. */
export function salaryIsStale(s: Staff, changes: SalaryChange[], today: string) {
  const d = salaryAsOf(s, changes, today)
  return !!d && diffDays(d, today) > 730
}

/** The job description that applies: the one set on the person, else the one matching their title. */
export function jobDescriptionFor(s: Staff, jds: JobDescription[], changes: SalaryChange[], today: string) {
  const title = currentPosition(s, changes, today).trim().toLowerCase()
  return jds.find((j) => j.id === s.jd_id) || jds.find((j) => title && j.title.trim().toLowerCase() === title) || null
}

// ---------- Document tracker ----------

export const TRACKED_DOCS: { key: string; label: string; task?: string }[] = [
  { key: 'offer', label: 'Offer / contract', task: 'offer_letter' },
  { key: 'confirmation', label: 'Confirmation' },
  { key: 'stamping', label: 'Stamping', task: 'stamping' },
  { key: 'cp22', label: 'CP22', task: 'cp22' },
  { key: 'handbook', label: 'Handbook', task: 'handbook' },
  { key: 'tp3', label: 'TP3', task: 'tp3' },
  { key: 'ic', label: 'IC' },
  { key: 'resume', label: 'Resume' },
  { key: 'certificate', label: 'Certificate' },
]

export function hasDocument(s: Staff, key: string, docs: StaffDoc[]) {
  const task = TRACKED_DOCS.find((d) => d.key === key)?.task || key
  return !!s.folder?.files.some((f) => f.kind === key)
    || !!(task && s.checklist?.[task]?.done)
    || docs.some((d) => d.staff_id === s.id && (d.doc_type === key || (key === 'offer' && d.doc_type === 'contract')))
}

// ---------- Leave ----------

/** Statutory minimums under the Employment Act 1955 (s.60E, s.60F). */
export function statutoryLeave(serviceYears: number) {
  if (serviceYears < 2) return { annual: 8, sick: 14 }
  if (serviceYears < 5) return { annual: 12, sick: 18 }
  return { annual: 16, sick: 22 }
}

/** Days of a leave record that fall inside a given month (spread evenly over the date range). */
export function leaveDaysInRange(r: LeaveRecord, from: string, to: string) {
  const start = r.start_date > from ? r.start_date : from
  const end = r.end_date < to ? r.end_date : to
  const overlap = diffDays(start, end) + 1
  if (overlap <= 0) return 0
  const span = diffDays(r.start_date, r.end_date) + 1
  return Math.round(((Number(r.days) * overlap) / span) * 10) / 10
}

export function monthRange(year: number, month: number) {
  return { from: iso(year, month, 1), to: iso(year, month, daysInMonth(year, month)) }
}

/** `sat` is how much of a working day Saturday is (0, 0.5 or 1). */
export interface WorkCalendar { sat: number; holidays: Set<string> }

/** Working days between two dates: skips Sundays, rest Saturdays and public holidays. */
export function suggestDays(start: string, end: string, cal: WorkCalendar = { sat: 1, holidays: new Set() }) {
  let n = 0, guard = 0
  for (let d = start; d <= end && guard < 400; d = addDays(d, 1), guard++) {
    if (cal.holidays.has(d)) continue
    const wd = new Date(toUTC(d)).getUTCDay()
    n += wd === 0 ? 0 : wd === 6 ? cal.sat : 1
  }
  return Math.round(n * 10) / 10
}

/** Reads "YYYY-MM-DD name" lines. A holiday on a Sunday also makes the next free day a holiday. */
export function parseHolidays(text: string) {
  const list = text.split('\n').flatMap((l) => {
    const m = l.trim().match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/)
    return m ? [{ date: m[1], name: m[2] || 'Public holiday' }] : []
  })
  const set = new Set(list.map((h) => h.date))
  for (const d of list.map((h) => h.date).sort()) {
    if (new Date(toUTC(d)).getUTCDay() !== 0) continue
    let next = addDays(d, 1)
    while (set.has(next)) next = addDays(next, 1)
    set.add(next)
  }
  return set
}

// ---------- Reminders ----------

export type ReminderKind =
  | 'probation' | 'birthday' | 'anniversary' | 'rate_change' | 'cp22' | 'cp22a'
  | 'onboarding' | 'form' | 'ea_form' | 'last_day' | 'joining' | 'contract'

export interface Reminder {
  id: string
  kind: ReminderKind
  staff_id?: string
  staff_name?: string
  date: string
  title: string
  detail?: string
  urgent?: boolean
}

export const REMINDER_LABEL: Record<ReminderKind, string> = {
  probation: 'Probation due',
  birthday: 'Birthday',
  anniversary: 'Work anniversary',
  rate_change: 'Rate change',
  cp22: 'CP22',
  cp22a: 'CP22A',
  onboarding: 'Onboarding',
  form: 'Employment form',
  ea_form: 'EA form',
  last_day: 'Last day',
  joining: 'Joining',
  contract: 'Contract ends',
}

export function displayName(s: Staff) {
  return s.preferred_name ? `${s.full_name} (${s.preferred_name})` : s.full_name
}

export function computeReminders(
  staff: Staff[],
  changes: SalaryChange[],
  docs: StaffDoc[],
  today: string,
  horizonDays = 30,
): Reminder[] {
  const out: Reminder[] = []
  const horizon = addDays(today, horizonDays)
  const inWindow = (d: string) => d >= today && d <= horizon
  const { y: ty } = parts(today)

  for (const s of staff) {
    const st = staffStatus(s, today)
    if (st === 'left' || st === 'unclear') continue
    const name = s.preferred_name || s.full_name
    const base = { staff_id: s.id, staff_name: s.full_name }

    if (st === 'upcoming' && inWindow(s.join_date)) {
      out.push({ ...base, id: `join-${s.id}`, kind: 'joining', date: s.join_date, title: `${name} joins` })
    }

    // Probation
    if (st === 'probation') {
      const pe = probationEnd(s)
      if (pe <= horizon) {
        const overdue = pe < today
        out.push({
          ...base, id: `prob-${s.id}`, kind: 'probation', date: pe, urgent: overdue || diffDays(today, pe) <= 7,
          title: overdue ? `${name}'s probation ended — confirm or extend` : `${name}'s probation ends`,
          detail: `Joined ${fmtDate(s.join_date)} · ${s.probation_months}-month probation`,
        })
      }
    }

    // Birthday
    if (s.dob) {
      const b = nextAnniversary(s.dob, today)
      if (inWindow(b)) {
        const age = parts(b).y - parts(s.dob).y
        out.push({ ...base, id: `bday-${s.id}-${b}`, kind: 'birthday', date: b, title: `${name}'s birthday`, detail: `Turns ${age}` })
      }
    }

    // Fixed-term contract: flagged 60 days ahead so renewal can be decided in time
    if (s.contract_end && !s.end_date && diffDays(today, s.contract_end) <= Math.max(60, horizonDays)) {
      const over = s.contract_end < today
      out.push({
        ...base, id: `contract-${s.id}`, kind: 'contract', date: s.contract_end, urgent: over || diffDays(today, s.contract_end) <= 30,
        title: over ? `${name}'s contract has ended: renew, convert or record leaving` : `${name}'s contract ends`,
        detail: 'Decide whether to renew, convert to permanent or end',
      })
    }

    // Work anniversary
    if (st !== 'upcoming' && s.join_date) {
      const a = nextAnniversary(s.join_date, today)
      const yrs = parts(a).y - parts(s.join_date).y
      if (yrs >= 1 && inWindow(a)) {
        out.push({ ...base, id: `anniv-${s.id}-${a}`, kind: 'anniversary', date: a, title: `${name} — ${yrs} year${yrs > 1 ? 's' : ''} with us` })
      }
    }

    // CP22 within 30 days of joining. Older gaps show in the document tracker instead.
    const cl = s.checklist || {}
    if (!cl.cp22?.done && s.join_date && diffDays(s.join_date, today) <= 365) {
      const due = addDays(s.join_date, 30)
      if (due <= horizon) {
        out.push({ ...base, id: `cp22-${s.id}`, kind: 'cp22', date: due, urgent: diffDays(today, due) <= 7, title: `Submit CP22 for ${name}`, detail: `Due 30 days after joining (${fmtDate(s.join_date)})` })
      }
    }

    // Other onboarding tasks still open
    const openTasks = onboardingTasks(s).filter((t) => t.key !== 'cp22' && !cl[t.key]?.done)
    if (openTasks.length && s.join_date && diffDays(s.join_date, today) <= 60) {
      out.push({ ...base, id: `onb-${s.id}`, kind: 'onboarding', date: s.join_date < today ? today : s.join_date, title: `${name}: ${openTasks.length} onboarding task${openTasks.length > 1 ? 's' : ''} open`, detail: openTasks.map((t) => t.label).join(', ') })
    }

    // Employment form not yet returned
    if (s.form_token && !s.form_submitted_at) {
      out.push({ ...base, id: `form-${s.id}`, kind: 'form', date: today, title: `${name} hasn't submitted the employment form`, detail: s.form_sent_at ? `Link created ${fmtDate(s.form_sent_at)}` : undefined })
    }

    // Leaving: CP22A + last day
    if (s.end_date) {
      const off = s.offboarding || {}
      if (!off.cp22a?.done) {
        const due = addDays(s.end_date, -30)
        out.push({ ...base, id: `cp22a-${s.id}`, kind: 'cp22a', date: due < today ? today : due, urgent: true, title: `Submit CP22A for ${name}`, detail: `Last working day ${fmtDate(s.end_date)}` })
      }
      if (inWindow(s.end_date)) out.push({ ...base, id: `last-${s.id}`, kind: 'last_day', date: s.end_date, title: `${name}'s last working day` })
    }
  }

  // Rate changes taking effect in the window, or already effective but payroll not updated
  const byId = new Map(staff.map((s) => [s.id, s]))
  for (const c of changes) {
    const s = byId.get(c.staff_id)
    if (!s || c.payroll_updated !== false) continue
    if (c.effective_date <= horizon) {
      const overdue = c.effective_date <= today
      out.push({
        id: `rate-${c.id}`, kind: 'rate_change', staff_id: s.id, staff_name: s.full_name, date: overdue ? today : c.effective_date, urgent: overdue,
        title: `${s.preferred_name || s.full_name}: new rate ${overdue ? 'is effective — update payroll' : 'takes effect'}`,
        detail: `${fmtMoney(c.old_salary)} → ${fmtMoney(c.new_salary)} from ${fmtDate(c.effective_date)}`,
      })
    }
  }

  // EA forms for last year must reach staff by end of February
  const { m: tm } = parts(today)
  if (tm <= 2) {
    const year = ty - 1
    const due = iso(ty, 2, daysInMonth(ty, 2))
    const needing = staff.filter((s) => !s.status_unclear && s.join_date <= iso(year, 12, 31) && (!s.end_date || s.end_date >= iso(year, 1, 1)))
    const missing = needing.filter((s) => !docs.some((d) => d.staff_id === s.id && d.doc_type === 'ea_form' && d.year === year))
    if (missing.length) {
      out.push({ id: `ea-${year}`, kind: 'ea_form', date: due, urgent: true, title: `EA forms ${year}: ${missing.length} of ${needing.length} staff not uploaded`, detail: `Give EA forms to staff by ${fmtDate(due)}` })
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || Number(!!b.urgent) - Number(!!a.urgent))
}

// ---------- Form E ----------

export function formEReport(staff: Staff[], year: number) {
  const start = iso(year, 1, 1), end = iso(year, 12, 31)
  const employedAt = (d: string) => staff.filter((s) => s.join_date <= d && (!s.end_date || s.end_date >= d))
  const joined = staff.filter((s) => s.join_date >= start && s.join_date <= end)
  const left = staff.filter((s) => s.end_date && s.end_date >= start && s.end_date <= end)
  return {
    year,
    atStart: employedAt(start),
    joined,
    left,
    atEnd: employedAt(end),
  }
}

// ---------- Calendar (.ics) ----------

export function buildICS(events: { uid: string; date: string; title: string; description?: string; yearly?: boolean }[], calName = 'Midor HR') {
  const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Midor HR Dashboard//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(calName)}`]
  for (const e of events) {
    const d = e.date.replace(/-/g, '')
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@midor-hr`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, '')}`, `SUMMARY:${esc(e.title)}`)
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`)
    if (e.yearly) lines.push('RRULE:FREQ=YEARLY')
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

/** Calendar events for every staff member: yearly birthdays/anniversaries plus one-off due dates. */
export function calendarEvents(staff: Staff[], changes: SalaryChange[], today: string) {
  const ev: { uid: string; date: string; title: string; description?: string; yearly?: boolean }[] = []
  for (const s of staff) {
    const st = staffStatus(s, today)
    if (st === 'left' || st === 'unclear') continue
    const n = s.preferred_name || s.full_name
    if (s.dob) ev.push({ uid: `bday-${s.id}`, date: nextAnniversary(s.dob, today), title: `🎂 ${n}'s birthday`, yearly: true })
    if (s.join_date) {
      const firstAnniv = addMonths(s.join_date, 12)
      ev.push({ uid: `anniv-${s.id}`, date: firstAnniv > today ? firstAnniv : nextAnniversary(s.join_date, today), title: `🏅 ${n} work anniversary`, description: `Joined ${fmtDate(s.join_date)}`, yearly: true })
      if (st === 'probation' || st === 'upcoming') ev.push({ uid: `prob-${s.id}`, date: probationEnd(s), title: `⏳ ${n} probation ends`, description: 'Confirm or extend probation' })
      if (!s.checklist?.cp22?.done && diffDays(s.join_date, today) <= 365) ev.push({ uid: `cp22-${s.id}`, date: addDays(s.join_date, 30), title: `📄 CP22 due: ${n}` })
    }
    if (s.contract_end && !s.end_date) ev.push({ uid: `contract-${s.id}`, date: s.contract_end, title: `📝 ${n} contract ends` })
    if (s.end_date) {
      if (!s.offboarding?.cp22a?.done) ev.push({ uid: `cp22a-${s.id}`, date: addDays(s.end_date, -30), title: `📄 CP22A due: ${n}` })
      ev.push({ uid: `last-${s.id}`, date: s.end_date, title: `👋 ${n} last working day` })
    }
  }
  const byId = new Map(staff.map((s) => [s.id, s]))
  for (const c of changes) {
    const s = byId.get(c.staff_id)
    if (!s || c.payroll_updated !== false) continue
    ev.push({ uid: `rate-${c.id}`, date: c.effective_date, title: `💰 New rate: ${s.preferred_name || s.full_name}`, description: `${fmtMoney(c.old_salary)} → ${fmtMoney(c.new_salary)}` })
  }
  return ev
}
