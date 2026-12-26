// The guided joining and leaving steps. Ticks are kept in the staff checklist, so the to-do list and profile show the same.
import type { useData } from './store'
import { layoffBenefit, proratedLeave, STAMP_EXEMPT } from './compliance'
import {
  between, currentSalary, diffDays, fmtDate, fmtMoney, hasDocument, iso, leaveDaysInRange, NOT_NEEDED, offboardingTasks, onboardingTasks, parts,
  probationEnd, staffStatus, statutoryLeave, type Staff,
} from '../../supabase/functions/_shared/hr.ts'

type Data = Pick<ReturnType<typeof useData>, 'changes' | 'leave' | 'docs' | 'today'>
export type JourneyKind = 'joining' | 'leaving'

export interface StepAction { label: string; to?: string; href?: string; form?: 'leaving' }
export interface Step {
  key: string
  group: string
  title: string
  detail: string
  due?: string
  done: boolean
  skipped?: boolean
  done_on?: string | null
  /** Saved tick. Without it the step completes by itself when the record is filled in. */
  field?: 'checklist' | 'offboarding'
  /** May not apply to everyone, so it can be marked as not needed. */
  optional?: boolean
  /** Papers ticked one by one. */
  parts?: { key: string; label: string; done: boolean }[]
  actions?: StepAction[]
}

export function joiningSteps(s: Staff, { changes, docs, today }: Data): Step[] {
  const me = `/staff/${s.id}`, back = `&back=${me}/joining`
  const missing = [!s.ic_no && 'IC number', !s.phone && 'phone', currentSalary(s, changes, today) == null && 'pay', !s.department && 'department'].filter(Boolean)
  const task = new Map(onboardingTasks(s).map((t) => [t.key, t]))
  const tick = (key: string, group: string, detail: string, extra: Partial<Step> = {}): Step[] => {
    const t = task.get(key), item = s.checklist?.[key]
    if (!t) return []
    return [{ key, group, title: t.label, detail, due: t.due, done: !!item?.done, done_on: item?.date, skipped: item?.note === NOT_NEEDED, field: 'checklist', ...extra }]
  }
  const papers = [{ key: 'ic', label: 'IC' }, { key: 'resume', label: 'Resume' }, { key: 'certificate', label: 'Certificates' }].map((p) => ({ ...p, done: hasDocument(s, p.key, docs) }))
  const end = probationEnd(s)
  const exempt = s.starting_salary != null && s.starting_salary <= STAMP_EXEMPT
  return [
    { key: 'details', group: 'Before the first day', title: 'Fill in their details', detail: missing.length ? `Still missing: ${missing.join(', ')}.` : 'The main details are on record.', done: !missing.length, actions: [{ label: 'Open details', to: `${me}?tab=details` }] },
    ...tick('offer_letter', 'Before the first day', 'Write it here, print it and get it signed. Saving the letter ticks this step.', { title: 'Send the offer letter', actions: [{ label: 'Write the letter', to: `/letters?staff=${s.id}&type=offer${back}` }] }),
    { key: 'papers', group: 'Before the first day', title: 'Collect their papers', detail: 'Tick each copy once it is in the staff folder.', done: papers.every((p) => p.done), field: 'checklist', parts: papers },
    ...tick('cidb', 'Before the first day', 'Anyone working on a construction site needs a valid card, including supervisors and project managers.', { optional: true }),
    ...tick('handbook', 'First week', 'Keep the signed acknowledgement page in the staff folder.', { title: 'Give the handbook and get it signed' }),
    ...tick('tp3', 'First week', 'It tells payroll what they earned elsewhere this year. Not needed if this is their first job this year.', { optional: true }),
    ...tick('stamping', 'First 30 days', exempt
      ? `Contracts of ${fmtMoney(STAMP_EXEMPT)} a month or less are exempt. If fixed allowances take the pay above that, stamp it.`
      : 'Costs RM10, within 30 days of signing. The date shown assumes it was signed on the start date.', { optional: true, actions: [{ label: 'Open e-Duti Setem', href: 'https://mytax.hasil.gov.my/' }] }),
    ...tick('cp22', 'First 30 days', 'Send e-CP22 on MyTax and keep the slip.', { title: 'Tell LHDN they joined (CP22)', actions: [{ label: 'Open MyTax', href: 'https://mytax.hasil.gov.my/' }] }),
    ...tick('epf_socso', 'First 30 days', 'Also file their Lindung 24 Jam choice. Foreign workers must join it, and EIS does not cover them.', { actions: [{ label: 'See the rates', to: '/guide?tab=rules' }] }),
    {
      key: 'probation', group: 'End of probation', title: 'Confirm them or extend probation', due: end || undefined, done: !!s.confirmed_date, done_on: s.confirmed_date,
      detail: s.confirmed_date ? 'Confirmed.' : 'Speak to their manager two weeks before. Both choices lead on to the letter.',
      actions: s.confirmed_date ? [] : [{ label: 'Confirm', to: `${me}?do=confirm` }, { label: 'Extend', to: `${me}?do=extend` }],
    },
  ]
}

/** What is owed for the last year of service, from the leave recorded here. */
export function finalPay(s: Staff, { changes, leave }: Data) {
  if (!s.end_date || !s.join_date || s.end_date < s.join_date) return null
  const y = parts(s.end_date).y, from = s.join_date > iso(y, 1, 1) ? s.join_date : iso(y, 1, 1)
  const span = between(from, iso(y, parts(s.end_date).m, parts(s.end_date).d))
  const months = Math.min(12, span.years * 12 + span.months + (span.days >= 30 || (parts(s.end_date).m === 12 && parts(s.end_date).d === 31) ? 1 : 0))
  const yearly = s.annual_leave_override ?? statutoryLeave(between(s.join_date, s.end_date).years).annual
  const earned = proratedLeave(yearly, months)
  const taken = Math.round(leave.filter((l) => l.staff_id === s.id && l.leave_type === 'annual').reduce((n, l) => n + leaveDaysInRange(l, iso(y, 1, 1), s.end_date!), 0) * 10) / 10
  const pay = currentSalary(s, changes, s.end_date)
  const left = Math.max(0, Math.round((earned - taken) * 10) / 10)
  return { months, earned, taken, left, amount: pay == null ? null : Math.round((pay / 26) * left * 100) / 100 }
}

export function leavingSteps(s: Staff, data: Data): Step[] {
  const { changes } = data
  const me = `/staff/${s.id}`, back = `&back=${me}/leaving`
  const task = new Map(offboardingTasks(s).map((t) => [t.key, t]))
  const death = s.end_type === 'Death', resigned = !s.end_type || s.end_type === 'Resignation'
  const tick = (key: string, group: string, detail: string, extra: Partial<Step> = {}): Step[] => {
    const t = task.get(key), item = s.offboarding?.[key]
    if (!t) return []
    return [{ key, group, title: t.label, detail, due: t.due, done: !!item?.done, done_on: item?.date, skipped: item?.note === NOT_NEEDED, field: 'offboarding', ...extra }]
  }
  const given = s.end_date && resigned && s.profile?.resignation_date ? diffDays(s.profile.resignation_date, s.end_date) : null
  const owed = finalPay(s, data)
  const pay = currentSalary(s, changes, s.end_date || data.today)
  const benefit = s.end_date && s.join_date && pay != null ? layoffBenefit(pay, s.join_date, s.end_date) : null
  return [
    {
      key: 'record', group: 'Start here', title: 'Record the last day and the reason', done: !!s.end_date,
      detail: s.end_date ? `${s.end_type || 'Leaving'}, last day ${fmtDate(s.end_date)}.${given != null && given >= 0 ? ` That is ${given} days after the resignation letter. Check it against the notice in the contract.` : ''}` : 'The other steps and their dates depend on this.',
      actions: [{ label: s.end_date ? 'Change' : 'Record leaving', form: 'leaving' }],
    },
    ...tick('fair_process', 'Before the last day', 'For misconduct, have the show cause letter, their reply and notes of the hearing on file. A dismissed person has 60 days to file a claim.', { actions: [{ label: 'Write a show cause letter', to: `/letters?staff=${s.id}&type=show_cause${back}` }, { label: 'Read the rules', to: '/guide?tab=rules' }] }),
    ...tick('acceptance_letter', 'Before the last day', resigned ? 'Confirms the last day in writing. Saving the letter ticks this step.' : 'State the last day, the reason and what will be paid. Keep a signed copy.', resigned ? { title: 'Accept the resignation in writing', actions: [{ label: 'Write the letter', to: `/letters?staff=${s.id}&type=resignation_acceptance&last_working_date=${s.end_date || ''}&resignation_date=${s.profile?.resignation_date || ''}${back}` }] } : {}),
    ...tick('cp22a', death ? 'After' : 'Before the last day', death
      ? 'Send it on MyTax within 30 days of being told. Hold any money owed until LHDN replies or 90 days pass.'
      : 'Send it on MyTax. It may not be needed if their tax was always deducted monthly, or their pay was too low for it, and they will keep working in Malaysia. Where it applies, hold the final pay until LHDN clears it or 90 days pass. If they are leaving Malaysia for over three months, send CP21 instead.', { title: death ? 'Tell LHDN (CP22A)' : 'Tell LHDN they are leaving (CP22A)', optional: true, actions: [{ label: 'Open MyTax', href: 'https://mytax.hasil.gov.my/' }] }),
    ...tick('handover', 'Before the last day', 'Agree who takes over each job, client and file.', { title: 'Hand over their work' }),
    ...tick('property', death ? 'After' : 'On the last day', 'Laptop, phone, keys, access card, vehicle, tools and company cards.', { title: 'Get company property back' }),
    ...tick('access', death ? 'After' : 'On the last day', 'Email, shared folders, attendance app, bank and supplier accounts.', { title: 'Remove system and email access' }),
    ...tick('final_pay', death ? 'After' : 'On the last day', [
      'Salary to the last day, unused annual leave, overtime and claims, less any notice owed.',
      owed ? `Estimate for this year: annual leave earned ${owed.earned}, recorded as taken ${owed.taken}, days left ${owed.left}${owed.amount != null ? `, about ${fmtMoney(owed.amount)}` : ''}. It counts only leave recorded here.` : '',
      'Give them their EA form too, or by the end of February.',
    ].filter(Boolean).join(' '), { title: 'Work out the final pay', actions: [{ label: 'See their leave', to: `${me}?tab=leave` }] }),
    ...tick('benefit', 'After', benefit?.rate
      ? `Due when the company ends the job for reasons other than misconduct. The legal minimum would be about ${fmtMoney(benefit.amount)}. Above RM4,000 a month it depends on the contract, unless the job is manual work.`
      : 'Due only after 12 months of service, when the company ends the job for reasons other than misconduct.', { optional: true, actions: [{ label: 'Open the calculator', to: '/guide?tab=calc' }] }),
    ...tick('contributions', 'After', 'Pay the last contributions by the 15th of the next month, then take them off the list.'),
    ...tick('service_letter', 'After', 'States their job and dates of service. Saving the letter ticks this step.', { optional: true, actions: [{ label: 'Write the letter', to: `/letters?staff=${s.id}&type=service${back}` }] }),
  ]
}

export const stepsFor = (kind: JourneyKind, s: Staff, data: Data) => (kind === 'joining' ? joiningSteps(s, data) : leavingSteps(s, data))

/** The set of steps this person is in the middle of, if any. */
export function journeyFor(s: Staff, data: Data) {
  const st = staffStatus(s, data.today)
  let kind: JourneyKind | null = null
  if (st !== 'unclear') {
    if (s.end_date) kind = diffDays(s.end_date, data.today) <= 120 ? 'leaving' : null
    else if (st === 'upcoming' || st === 'probation' || (s.join_date && diffDays(s.join_date, data.today) <= 60)) kind = 'joining'
  }
  if (!kind) return null
  const steps = stepsFor(kind, s, data)
  const done = steps.filter((x) => x.done).length
  if (done === steps.length) return null
  return { kind, steps, done, total: steps.length, next: steps.find((x) => !x.done)! }
}
