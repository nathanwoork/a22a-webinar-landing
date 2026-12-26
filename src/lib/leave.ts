// Leave balances. Leave runs by calendar year and is earned month by month, as the law pro-rates it.
import type { Settings } from './db'
import { addDays, between, iso, leaveDaysInRange, parts, statutoryLeave, type LeaveRecord, type LeaveType, type Staff } from '../../supabase/functions/_shared/hr.ts'

/** Annual leave earned for part of a year: half a day or more rounds up, less is dropped. */
export function proratedLeave(yearly: number, months: number) {
  return Math.floor((yearly * Math.min(12, Math.max(0, months))) / 12 + 0.5)
}

/** Full months from one date to another, counting both days. */
function monthsServed(from: string, to: string) {
  if (to < from) return 0
  const b = between(from, addDays(to, 1))
  return b.years * 12 + b.months
}

export type LeaveSettings = Pick<Settings, 'leave_start_year' | 'leave_carry' | 'emergency_uses_annual'>
const round = (n: number) => Math.round(n * 10) / 10

export interface LeaveBalance {
  year: number
  /** False when this year's leave was never entered, so what is left is not known. */
  tracked: boolean
  /** The join date is missing, so the lowest legal entitlement is used. */
  assumed: boolean
  /** Annual days for the part of the year they work, before any carried over. */
  entitled: number
  /** Annual days earned up to today. */
  earned: number
  /** Days brought in from last year that can still be used or were used. */
  carried: number
  /** Last year's leave was never entered, so days carried over may be missing. */
  carryUnknown: boolean
  taken: number
  booked: number
  /** For the whole year, after leave already booked. */
  left: number
  /** Earned so far and not used. Below zero means leave was taken in advance. */
  now: number
  sick: { entitled: number; taken: number; left: number }
}

export function leaveBalance(s: Staff, leave: LeaveRecord[], set: LeaveSettings, year: number, today: string): LeaveBalance {
  const jan1 = iso(year, 1, 1), dec31 = iso(year, 12, 31)
  const start = s.join_date > jan1 ? s.join_date : jan1
  const end = s.end_date && s.end_date < dec31 ? s.end_date : dec31
  const min = statutoryLeave(s.join_date && s.join_date <= end ? between(s.join_date, end).years : 0)
  const yearly = s.annual_leave_override ?? min.annual
  const setup = s.leave_setup?.[year]
  const tracked = year >= set.leave_start_year || setup?.annual_taken != null
  const mine = leave.filter((l) => l.staff_id === s.id)
  const days = (types: LeaveType[], from: string, to: string) => (to < from ? 0 : mine.filter((l) => types.includes(l.leave_type)).reduce((n, l) => n + leaveDaysInRange(l, from, to), 0))
  const annual: LeaveType[] = set.emergency_uses_annual ? ['annual', 'emergency'] : ['annual']

  const upTo = today < dec31 ? today : dec31
  const taken = round((setup?.annual_taken || 0) + days(annual, jan1, upTo))
  const booked = round(days(annual, upTo < jan1 ? jan1 : addDays(upTo, 1), dec31))
  const entitled = proratedLeave(yearly, monthsServed(start, end))
  const earned = proratedLeave(yearly, monthsServed(start, today < end ? today : end))

  let carried = setup?.carried ?? 0, carryUnknown = false
  if (setup?.carried == null && set.leave_carry !== 'none' && (s.join_date ? s.join_date < jan1 : true)) {
    const lastTracked = year - 1 >= set.leave_start_year || s.leave_setup?.[year - 1]?.annual_taken != null
    carryUnknown = !lastTracked && !!s.join_date
    if (lastTracked) {
      const last = leaveBalance(s, leave, set, year - 1, iso(year - 1, 12, 31))
      // Carried days are used first, and only last year's own days move on.
      carried = Math.max(0, round(last.entitled - Math.max(0, last.taken - last.carried)))
    }
  }
  if (set.leave_carry === 'march' && today > iso(year, 3, 31)) carried = Math.min(carried, round((setup?.annual_taken || 0) + days(annual, jan1, iso(year, 3, 31))))

  const sickTaken = round((setup?.mc_taken || 0) + days(['mc'], jan1, dec31))
  return {
    year, tracked, assumed: !s.join_date && s.annual_leave_override == null, entitled, earned, carried, carryUnknown, taken, booked,
    left: round(entitled + carried - taken - booked), now: round(earned + carried - taken - booked),
    sick: { entitled: min.sick, taken: sickTaken, left: round(min.sick - sickTaken) },
  }
}

/** Others in the same department who are away on any of these days. */
export function awayTogether(s: Staff, staff: Staff[], leave: LeaveRecord[], from: string, to: string, skip?: string) {
  if (!s.department) return []
  return staff.filter((x) => x.id !== s.id && x.department === s.department && leave.some((l) => l.id !== skip && l.staff_id === x.id && l.start_date <= to && l.end_date >= from))
}
