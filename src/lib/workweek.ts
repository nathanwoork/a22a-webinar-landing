import { parseHolidays, type WorkCalendar } from '../../supabase/functions/_shared/hr.ts'
import type { Settings } from './db'

export type WorkWeek = '5' | '5.5' | '6'

// Kuala Lumpur public holidays, checked 2026-12-26 against the Prime Minister's Department lists and the extra day gazetted in March 2026.
// The second day of Hari Raya Haji is a state holiday elsewhere, not in Kuala Lumpur. Dates marked by the government as subject to change can move, so HR can edit them in Settings.
export const DEFAULT_HOLIDAYS = `2026-01-01 New Year's Day
2026-02-01 Federal Territory Day and Thaipusam
2026-02-17 Chinese New Year
2026-02-18 Chinese New Year (second day)
2026-03-07 Nuzul Al-Quran
2026-03-20 Hari Raya Aidilfitri (extra day declared)
2026-03-21 Hari Raya Aidilfitri
2026-03-22 Hari Raya Aidilfitri (second day)
2026-05-01 Labour Day
2026-05-27 Hari Raya Haji
2026-05-31 Wesak Day
2026-06-01 Agong's Birthday
2026-06-17 Awal Muharram
2026-08-25 Maulidur Rasul
2026-08-31 National Day
2026-09-16 Malaysia Day
2026-11-08 Deepavali
2026-12-25 Christmas Day
2027-01-01 New Year's Day
2027-01-22 Thaipusam
2027-02-01 Federal Territory Day
2027-02-06 Chinese New Year
2027-02-07 Chinese New Year (second day)
2027-02-24 Nuzul Al-Quran
2027-03-10 Hari Raya Aidilfitri
2027-03-11 Hari Raya Aidilfitri (second day)
2027-05-01 Labour Day
2027-05-17 Hari Raya Haji
2027-05-20 Wesak Day
2027-06-06 Awal Muharram
2027-06-07 Agong's Birthday
2027-08-15 Maulidur Rasul
2027-08-31 National Day
2027-09-16 Malaysia Day
2027-10-28 Deepavali
2027-12-25 Christmas Day`

/** Working days for a department: some departments (e.g. site teams) work Monday to Saturday. */
export function calendarFor(settings: Settings, department?: string | null): WorkCalendar {
  const six = settings.six_day_departments.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
  const week = department && six.includes(department.trim().toLowerCase()) ? '6' : settings.work_week
  return { sat: week === '6' ? 1 : week === '5.5' ? 0.5 : 0, holidays: parseHolidays(settings.holidays) }
}
