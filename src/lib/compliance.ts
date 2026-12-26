// Labour-law checks and company deadlines. Figures were checked on RULES_CHECKED; review them when the law changes.
import {
  addDays, addMonths, between, currentPosition, currentSalary, diffDays, fmtDate, fmtMoney, hasDocument, isActive, iso, leaveDaysInRange, parts,
  probationEnd, salaryIsStale, staffStatus, statutoryLeave, MONTHS, type LeaveRecord, type Reminder, type SalaryChange, type Staff, type StaffDoc,
} from '../../supabase/functions/_shared/hr.ts'

export const RULES_CHECKED = '2026-12-26'

export const MIN_WAGE = 1700
/** Announced in Budget 2027. Takes effect only once a new Minimum Wages Order is gazetted. */
export const NEXT_MIN_WAGE = { amount: 2000, from: '2027-06-01', label: 'June 2027' }
/** Overtime, rest-day, holiday and lay-off pay apply up to this wage, and at any wage for manual work. */
export const OT_WAGE_LIMIT = 4000
/** Employment contracts at or below this monthly wage are exempt from stamp duty from 1 January 2026. */
export const STAMP_EXEMPT = 3000

const MANUAL = /driver|welder|worker|technician|mechanic|operator|cleaner|carpenter|plumber|labourer|storekeeper/i
const OVERSEES_MANUAL = /site supervisor|foreman|m ?& ?e supervisor/i

export type Level = 'fix' | 'check' | 'info' | 'ok'
export interface Finding {
  key: string
  level: Level
  title: string
  why: string
  action?: string
  law: string
  people: { id: string; name: string; note?: string }[]
}

interface Input { staff: Staff[]; changes: SalaryChange[]; leave: LeaveRecord[]; docs: StaffDoc[]; today: string }

export function overtimeCover(s: Staff, changes: SalaryChange[], today: string): 'wage' | 'manual' | 'maybe' | 'no' | 'unknown' {
  const title = currentPosition(s, changes, today)
  if (MANUAL.test(title)) return 'manual'
  const pay = currentSalary(s, changes, today)
  if (pay == null) return 'unknown'
  if (pay <= OT_WAGE_LIMIT) return 'wage'
  return OVERSEES_MANUAL.test(title) ? 'maybe' : 'no'
}

export function complianceFindings({ staff, changes, leave, docs, today }: Input): Finding[] {
  const active = staff.filter((s) => isActive(s, today))
  const who = (list: Staff[], note?: (s: Staff) => string | undefined) =>
    list.map((s) => ({ id: s.id, name: s.full_name, note: note?.(s) })).sort((a, b) => a.name.localeCompare(b.name))
  const pay = (s: Staff) => currentSalary(s, changes, today)
  const out: Finding[] = []
  /** Adds the finding, or a passed check when nobody is affected and `okTitle` is given. */
  const add = (f: Finding, okTitle?: string) => {
    if (f.people.length) out.push(f)
    else if (okTitle) out.push({ ...f, level: 'ok', title: okTitle, action: undefined })
  }

  const below = active.filter((s) => pay(s) != null && pay(s)! < MIN_WAGE)
  const belowNow = below.filter((s) => !salaryIsStale(s, changes, today))
  const belowOld = below.filter((s) => salaryIsStale(s, changes, today))
  add({
    key: 'min-wage', level: 'fix', title: 'Pay is below the minimum wage', law: 'Minimum Wages Order 2024',
    why: `Basic pay must be at least ${fmtMoney(MIN_WAGE)} a month.`, action: 'Raise the pay and record the change.', people: who(belowNow, (s) => fmtMoney(pay(s))),
  }, belowOld.length ? undefined : 'Recorded pay meets the minimum wage')
  add({
    key: 'min-wage-old', level: 'check', title: 'Old pay figure is below the minimum wage', law: 'Minimum Wages Order 2024',
    why: `The only pay on record is more than two years old and under ${fmtMoney(MIN_WAGE)}. It has probably changed since.`, action: 'Record the current pay.', people: who(belowOld, (s) => fmtMoney(pay(s))),
  })
  if (today < NEXT_MIN_WAGE.from) add({
    key: 'min-wage-next', level: 'info', title: `Pay is below the ${fmtMoney(NEXT_MIN_WAGE.amount)} planned for ${NEXT_MIN_WAGE.label}`, law: 'Budget 2027, not yet gazetted',
    why: 'Companies with yearly sales under RM50 million are due to be exempt, counted across the group.', action: 'Check whether the company is exempt, and budget for any change.',
    people: who(active.filter((s) => pay(s) != null && pay(s)! >= MIN_WAGE && pay(s)! < NEXT_MIN_WAGE.amount), (s) => fmtMoney(pay(s))),
  })

  add({
    key: 'cp22', level: 'fix', title: 'No CP22 on file for a recent joiner', law: 'Income Tax Act 1967, s.83(2)', why: 'LHDN must be told within 30 days of the start date.',
    action: 'Submit e-CP22 on MyTax, then tick it on the profile.',
    people: who(active.filter((s) => s.join_date && diffDays(s.join_date, today) <= 365 && !hasDocument(s, 'cp22', docs)), (s) => `Due ${fmtDate(addDays(s.join_date, 30))}`),
  }, 'CP22 is on file for everyone who joined in the last 12 months')

  add({
    key: 'stamping', level: 'fix', title: 'Contract stamping not found', law: 'Stamp Act 1949',
    why: `Contracts signed from 1 January 2026 need RM10 stamping within 30 days, or a late penalty applies. Contracts of ${fmtMoney(STAMP_EXEMPT)} a month or less are exempt.`,
    action: 'Stamp on e-Duti Setem and keep the certificate. The date runs from signing, so check the contract.',
    people: who(active.filter((s) => s.join_date >= '2026-01-01' && Number(s.starting_salary) > STAMP_EXEMPT && !hasDocument(s, 'stamping', docs)), (s) => `Due by ${fmtDate(addDays(s.join_date, 30))} if signed on the start date`),
  }, 'Contracts that need stamping since January 2026 have it on file')

  add({
    key: 'probation', level: 'fix', title: 'Probation has ended with no decision recorded', law: 'Contract terms', why: 'Someone kept on past probation without a letter can be treated as confirmed.',
    action: 'Issue a confirmation or an extension letter.', people: who(active.filter((s) => staffStatus(s, today) === 'probation' && probationEnd(s) < today), (s) => `Ended ${fmtDate(probationEnd(s))}`),
  }, 'No probation is overdue')

  add({
    key: 'contract', level: 'fix', title: 'Fixed-term contract ended or ends within 60 days', law: 'Contract terms; Industrial Relations Act 1967',
    why: 'Working on without a new contract, or renewing again and again, can make the job permanent in law.', action: 'Renew, convert to permanent or record the leaving date.',
    people: who(active.filter((s) => s.contract_end && !s.end_date && diffDays(today, s.contract_end) <= 60), (s) => `Ends ${fmtDate(s.contract_end)}`),
  }, 'No fixed-term contract ends in the next 60 days')

  const missing = (s: Staff) => [!s.ic_no && 'IC', !s.dob && 'date of birth', !s.join_date && 'start date', pay(s) == null && 'pay', (!currentPosition(s, changes, today) || currentPosition(s, changes, today) === 'Not recorded') && 'job title'].filter(Boolean)
  add({
    key: 'register', level: 'check', title: 'Employee register is incomplete', law: 'Employment Act 1955, s.61', why: 'The company must keep a register of employees and hold it for at least six years. Home addresses belong in it too, but are not checked here.',
    action: 'Fill in the missing details on each profile.', people: who(active.filter((s) => missing(s).length), (s) => `Missing ${missing(s).join(', ')}`),
  }, 'Every profile has the main register details')

  const year = parts(today).y, from = iso(year, 1, 1), to = iso(year, 12, 31)
  const over: { id: string; name: string; note?: string }[] = []
  for (const s of active) {
    const used = (k: string) => leave.filter((l) => l.staff_id === s.id && l.leave_type === k).reduce((n, l) => n + leaveDaysInRange(l, from, to), 0)
    const min = statutoryLeave(s.join_date ? between(s.join_date, today).years : 0)
    const annual = s.annual_leave_override ?? min.annual
    const notes = [
      used('annual') > annual && `annual ${used('annual')} of ${annual}`, used('mc') > min.sick && `sick ${used('mc')} of ${min.sick}`,
      used('hospitalisation') > 60 && `hospitalisation ${used('hospitalisation')} of 60`,
    ].filter(Boolean)
    if (notes.length) over.push({ id: s.id, name: s.full_name, note: notes.join(', ') })
  }
  add({ key: 'leave-over', level: 'check', title: 'Leave taken is above the entitlement', law: 'Employment Act 1955, s.60E and s.60F', why: 'Days above the entitlement are normally unpaid unless the company allows more.', action: 'Check the records, or convert the extra days.', people: over }, 'No recorded leave is above the entitlement')

  const cover = active.map((s) => ({ s, c: overtimeCover(s, changes, today) }))
  add({
    key: 'overtime', level: 'info', title: 'Entitled to overtime, rest-day and holiday pay', law: 'Employment Act 1955, First Schedule',
    why: `The law covers pay up to ${fmtMoney(OT_WAGE_LIMIT)} a month, and manual workers and vehicle drivers at any pay.`, action: 'Keep their hours and use the overtime calculator in Good to know.',
    people: who(cover.filter((x) => x.c === 'wage' || x.c === 'manual').map((x) => x.s), (s) => (overtimeCover(s, changes, today) === 'manual' ? 'Manual work or driving' : fmtMoney(pay(s)))),
  })
  add({
    key: 'overtime-maybe', level: 'check', title: 'May be entitled to overtime despite higher pay', law: 'Employment Act 1955, First Schedule',
    why: 'People who supervise manual workers can be covered at any pay. It depends on what they really do.', action: 'Ask JTKSM or a lawyer, and note the answer.',
    people: who(cover.filter((x) => x.c === 'maybe').map((x) => x.s), (s) => fmtMoney(pay(s))),
  })

  const age = (s: Staff) => (s.dob ? between(s.dob, today).years : 0)
  add({
    key: 'over-60', level: 'check', title: 'Aged 60 or over: contributions change', law: 'EPF Act 1991; Act 4; Act 800',
    why: 'For Malaysians, employer EPF is 4% with no staff share, SOCSO moves to the employer-only category, and EIS stops.', action: 'Check payroll uses these rates, and put work past 60 in writing.',
    people: who(active.filter((s) => age(s) >= 60), (s) => `Age ${age(s)}`),
  })
  add({
    key: 'turning-60', level: 'info', title: 'Turns 60 within 12 months', law: 'Minimum Retirement Age Act 2012', why: 'Staff covered by the Act cannot be retired for age before 60.', action: 'Agree early whether they will retire or stay on.',
    people: who(active.filter((s) => s.dob && age(s) < 60 && addMonths(s.dob, 720) <= addMonths(today, 12)), (s) => `On ${fmtDate(addMonths(s.dob!, 720))}`),
  })

  add({
    key: 'leaving', level: 'fix', title: 'Leaver has open legal steps', law: 'Income Tax Act 1967, s.83(3)', why: 'CP22A is normally due at least 30 days before the last day. Where it applies, hold money owed until LHDN clears it or 90 days pass.',
    action: 'Finish the leaving checklist on the profile.',
    people: who(staff.filter((s) => !s.status_unclear && s.end_date && diffDays(s.end_date, today) <= 120 && (!s.offboarding?.cp22a?.done || !s.offboarding?.final_pay?.done)), (s) => `Last day ${fmtDate(s.end_date)}`),
  }, 'No leaver has open legal steps')

  add({
    key: 'unclear', level: 'check', title: 'Employment status is not settled', law: 'Affects every rule on this page', why: 'These people are left out of every other check until you confirm whether they still work here.', action: 'Settle them under To confirm.',
    people: who(staff.filter((s) => s.status_unclear)),
  })

  const safety = active.filter((s) => /osh|safety/i.test(currentPosition(s, changes, today)))
  if (active.length >= 5) out.push({
    key: 'osh', level: safety.length ? 'ok' : 'fix', title: safety.length ? 'A safety role is on the staff list' : 'No safety coordinator found', law: 'Occupational Safety and Health Act 1994, s.29A',
    why: 'An employer with five or more employees must appoint a safety and health coordinator, unless it must have a safety officer instead.', action: safety.length ? undefined : 'Appoint a trained coordinator in writing.', people: who(safety, (s) => currentPosition(s, changes, today)),
  })
  const rank: Record<Level, number> = { fix: 0, check: 1, info: 2, ok: 3 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

// ---------- Company deadlines ----------

export interface ComplianceCheck { id: string; key: string; done_on: string; note?: string | null; created_at?: string }
export interface Deadline { key: string; date: string; title: string; detail: string }

/** Recurring filings and payments due between two dates. Dates on a rest day are not moved. */
export function deadlines(from: string, to: string): Deadline[] {
  const out: Deadline[] = []
  const f = parts(from), t = parts(to)
  for (let y = f.y, m = f.m; y < t.y || (y === t.y && m <= t.m); m === 12 ? (y++, m = 1) : m++) {
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1
    const period = `${py}-${String(pm).padStart(2, '0')}`, name = `${MONTHS[pm - 1]} ${py}`
    out.push(
      { key: `wages-${period}`, date: iso(y, m, 7), title: `Pay ${name} wages`, detail: 'Wages are due within 7 days after the wage period ends, with a payslip.' },
      { key: `statutory-${period}`, date: iso(y, m, 15), title: `Pay ${name} contributions and tax`, detail: 'EPF, SOCSO, EIS, Lindung 24 Jam, PCB, and the HRD Corp levy if registered.' },
    )
    if (m === 1) out.push({ key: `jkkp8-${y - 1}`, date: iso(y, 1, 31), title: `Send the ${y - 1} accident summary (JKKP 8)`, detail: 'Filed on MyKKP. Confirm the date with DOSH.' })
    if (m === 2) out.push({ key: `ea-${y - 1}`, date: addDays(iso(y, 3, 1), -1), title: `Give staff their ${y - 1} EA forms`, detail: 'Each person who worked in the year needs one.' })
    if (m === 3) out.push({ key: `form-e-${y - 1}`, date: iso(y, 3, 31), title: `File Form E and CP8D for ${y - 1}`, detail: 'Filed on MyTax. LHDN sometimes gives extra time for e-filing.' })
    if (m === 12) out.push({ key: `holidays-${y + 1}`, date: iso(y, 12, 31), title: `Post the ${y + 1} public holiday list`, detail: 'The five fixed holidays plus the six the company picks must be shown before the year starts.' })
  }
  return out.filter((d) => d.date >= from && d.date <= to).sort((a, b) => a.date.localeCompare(b.date))
}

/** Ties a "checked" tick to the people it covered, so the point opens again when they change. */
export function findingKey(f: Finding) {
  let h = 5381
  for (const c of f.people.map((p) => `${p.id}|${p.note || ''}`).sort().join()) h = (h * 33 + c.charCodeAt(0)) >>> 0
  return `finding-${f.key}-${h.toString(36)}`
}
export const checkedFinding = (f: Finding, checks: ComplianceCheck[]) =>
  f.level === 'check' ? checks.find((c) => c.key === findingKey(f)) : undefined

export function deadlineReminders(checks: ComplianceCheck[], today: string, days: number): Reminder[] {
  const done = new Set(checks.map((c) => c.key))
  return deadlines(today, addDays(today, days)).filter((d) => !done.has(d.key)).map((d) => ({
    id: `law-${d.key}`, kind: 'compliance' as const, date: d.date, title: d.title, detail: d.detail, urgent: diffDays(today, d.date) <= 7,
  }))
}

/** One-off company duties that records alone can't prove. `repeat` = months before it should be looked at again. */
export const DUTIES: { group: string; items: { key: string; title: string; detail: string; law: string; repeat: number }[] }[] = [
  { group: 'Pay and hours', items: [
    { key: 'payslip', title: 'Every payslip shows pay, allowances, overtime and each deduction', detail: 'Show Lindung 24 Jam on its own line for people who take part.', law: 'Employment Regulations 1957', repeat: 12 },
    { key: 'bank', title: 'Wages go into a bank account in the employee\'s name', detail: 'Cash is allowed only in limited cases, on written request.', law: 'Employment Act 1955, s.25', repeat: 12 },
    { key: 'deductions', title: 'Deductions, advances and loans stay within the limits', detail: 'Total deductions normally cannot pass 50% of the month\'s wages.', law: 'Employment Act 1955, s.24', repeat: 12 },
    { key: 'hours', title: 'Rosters stay within 45 hours a week', detail: 'Overtime is capped at 104 hours a month. Everyone gets one rest day a week.', law: 'Employment Act 1955, s.59 and s.60A', repeat: 6 },
  ] },
  { group: 'Policies and notices', items: [
    { key: 'harassment', title: 'The sexual harassment notice is on display', detail: 'Put it where staff can see it, at the office, factory and sites.', law: 'Employment Act 1955, s.81H', repeat: 12 },
    { key: 'flexible', title: 'There is a way to handle flexible work requests', detail: 'Answer in writing within 60 days, with reasons if refused.', law: 'Employment Act 1955, s.60P and s.60Q', repeat: 12 },
    { key: 'inquiry', title: 'No one is dismissed for misconduct without an inquiry', detail: 'Suspension during an inquiry is at most two weeks, on at least half pay.', law: 'Employment Act 1955, s.14', repeat: 12 },
    { key: 'privacy', title: 'Staff have a privacy notice and records are locked down', detail: 'A serious data breach may have to be reported within 72 hours.', law: 'Personal Data Protection Act 2010', repeat: 12 },
  ] },
  { group: 'Safety', items: [
    { key: 'osh-coordinator', title: 'The safety coordinator is appointed in writing and trained', detail: 'Needed from five employees.', law: 'OSHA 1994, s.29A', repeat: 12 },
    { key: 'hirarc', title: 'Risk assessments are written for the factory and each site', detail: 'Redo them when the work changes.', law: 'OSHA 1994, s.18B', repeat: 6 },
    { key: 'committee', title: 'A safety committee meets if a workplace has 40 or more people', detail: 'Keep the minutes.', law: 'OSHA 1994, s.30', repeat: 3 },
    { key: 'cidb', title: 'Everyone working on site holds a valid CIDB card', detail: 'This includes site supervisors and project managers. Renewal opens 60 days before expiry.', law: 'CIDB Act 1994 (Act 520), s.33', repeat: 6 },
  ] },
  { group: 'Registrations', items: [
    { key: 'perkeso', title: 'Every new hire is registered with PERKESO and EPF', detail: 'Register within 30 days of the start date.', law: 'Act 4, Act 800 and EPF Act 1991', repeat: 3 },
    { key: 'lindung', title: 'Lindung 24 Jam choices are on file', detail: 'Voluntary for Malaysians since July 2026, still required for foreign workers. Keep each opt-out PDF.', law: 'PERKESO rules', repeat: 6 },
    { key: 'hrd', title: 'HRD Corp registration is confirmed', detail: 'Required at 10 or more Malaysian employees in covered industries, at 1% of wages.', law: 'PSMB Act 2001', repeat: 12 },
    { key: 'foreign', title: 'Foreign workers have approval, permits and matching jobs', detail: 'Approval is needed before hiring. Skip if there are none.', law: 'Employment Act 1955, s.60K', repeat: 6 },
  ] },
]

export function dutyState(key: string, repeat: number, checks: ComplianceCheck[], today: string) {
  const last = checks.filter((c) => c.key === key).sort((a, b) => a.done_on.localeCompare(b.done_on)).pop()
  const next = last ? addMonths(last.done_on, repeat) : ''
  return { last, next, current: !!last && next > today }
}

// ---------- Calculators ----------

const r2 = (n: number) => Math.round(n * 100) / 100

/** Monthly pay: ordinary day = wage / 26, ordinary hour = day / normal hours. */
export function overtimePay(monthly: number, normalHours: number, kind: 'normal' | 'rest' | 'holiday', hours: number) {
  const day = monthly / 26, hour = day / (normalHours || 8)
  if (kind === 'normal') return { day: r2(day), hour: r2(hour), within: 0, extra: r2(hour * 1.5 * hours), total: r2(hour * 1.5 * hours) }
  const inside = Math.min(hours, normalHours), beyond = Math.max(0, hours - normalHours)
  const within = hours <= 0 ? 0 : kind === 'rest' ? (inside <= normalHours / 2 ? day / 2 : day) : day * 2
  const extra = hour * (kind === 'rest' ? 2 : 3) * beyond
  return { day: r2(day), hour: r2(hour), within: r2(within), extra: r2(extra), total: r2(within + extra) }
}

export const noticeWeeks = (years: number) => (years < 2 ? 4 : years < 5 ? 6 : 8)

/** Statutory minimum lay-off benefit. Part years count to the nearest month. */
export function layoffBenefit(monthly: number, from: string, to: string) {
  if (!from || !to || to < from) return { months: 0, rate: 0, amount: 0 }
  const b = between(from, to)
  const months = b.years * 12 + b.months + (b.days >= 15 ? 1 : 0)
  if (b.years < 1) return { months, rate: 0, amount: 0 }
  const rate = b.years < 2 ? 10 : b.years < 5 ? 15 : 20
  return { months, rate, amount: r2((monthly * 12 / 365) * rate * (months / 12)) }
}

/** Annual leave earned for part of a year: half a day or more rounds up, less is dropped. */
export function proratedLeave(yearly: number, months: number) {
  return Math.floor((yearly * Math.min(12, Math.max(0, months))) / 12 + 0.5)
}
