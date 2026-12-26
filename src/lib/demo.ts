import { addDays, addMonths, iso, parts, todayISO, type Checklist } from '../../supabase/functions/_shared/hr.ts'

// Sample data for demo mode. Dates are relative to today so every reminder type shows up.

const done = (date: string): Checklist[string] => ({ done: true, date })
const allDone = (d: string): Checklist => ({ offer_letter: done(d), stamping: done(d), handbook: done(d), tp3: done(d), cp22: done(d) })

export function demoData() {
  const t = todayISO()
  const { y, m } = parts(t)
  const now = new Date().toISOString()
  const id = () => crypto.randomUUID()
  const thisMonth = (d: number) => iso(y, m, d)
  const nextMonth1 = addMonths(iso(y, m, 1), 1)

  const S = {
    aisyah: id(), wei: id(), ravi: id(), mei: id(), farid: id(), jason: id(), nurul: id(), kumar: id(),
  }

  const staff = [
    { id: S.aisyah, full_name: 'Nur Aisyah binti Rahman', preferred_name: 'Aisyah', ic_no: '920314-10-5678', email: 'aisyah@example.com', phone: '012-345 6789', dob: '1992-03-14', gender: 'Female', position: 'Operations Executive', department: 'Operations', employment_type: 'Permanent', join_date: addMonths(t, -50), probation_months: 3, confirmed_date: addMonths(t, -47), starting_salary: 3200, checklist: allDone(addMonths(t, -50)), created_at: now },
    { id: S.wei, full_name: 'Tan Wei Ling', preferred_name: 'Wei Ling', ic_no: '950822-14-6622', email: 'weiling@example.com', phone: '016-222 1188', dob: iso(1995, m, Math.min(parts(t).d + 6, 28)), gender: 'Female', position: 'Account Assistant', department: 'Finance', employment_type: 'Permanent', join_date: addMonths(t, -28), probation_months: 3, confirmed_date: addMonths(t, -25), starting_salary: 2800, checklist: allDone(addMonths(t, -28)), created_at: now },
    { id: S.ravi, full_name: 'Ravi a/l Subramaniam', preferred_name: 'Ravi', ic_no: '880105-08-5431', email: 'ravi@example.com', phone: '019-876 5432', dob: '1988-01-05', gender: 'Male', position: 'Sales Executive', department: 'Sales', employment_type: 'Permanent', join_date: addDays(addMonths(t, -36), 9), probation_months: 3, confirmed_date: addMonths(t, -33), starting_salary: 3000, checklist: allDone(addMonths(t, -36)), created_at: now },
    { id: S.mei, full_name: 'Lim Mei Xuan', preferred_name: 'Mei', ic_no: '010611-10-7788', email: 'mei@example.com', phone: '011-2233 4455', dob: '2001-06-11', gender: 'Female', position: 'Marketing Executive', department: 'Marketing', employment_type: 'Permanent', join_date: addDays(addMonths(t, -3), 12), probation_months: 3, starting_salary: 3000, checklist: allDone(addDays(addMonths(t, -3), 12)), created_at: now },
    { id: S.farid, full_name: 'Muhammad Farid bin Ismail', preferred_name: 'Farid', ic_no: '990420-01-5123', email: 'farid@example.com', phone: '013-456 7890', dob: '1999-04-20', gender: 'Male', position: 'Customer Service Executive', department: 'Operations', employment_type: 'Permanent', join_date: addDays(t, -12), probation_months: 3, starting_salary: 2600, checklist: { offer_letter: done(addDays(t, -20)), stamping: { done: false } }, form_token: crypto.randomUUID(), form_sent_at: addDays(t, -18), created_at: now },
    { id: S.jason, full_name: 'Jason Wong Kah Hoe', preferred_name: 'Jason', ic_no: '930918-12-5543', email: 'jason@example.com', phone: '017-889 0011', dob: '1993-09-18', gender: 'Male', position: 'Graphic Designer', department: 'Marketing', employment_type: 'Permanent', join_date: addMonths(t, -20), probation_months: 3, confirmed_date: addMonths(t, -17), starting_salary: 3100, checklist: allDone(addMonths(t, -20)), end_date: addDays(t, 20), end_type: 'Resignation', end_reason: 'Further studies', offboarding: {}, created_at: now },
    { id: S.nurul, full_name: 'Nurul Huda binti Zainal', preferred_name: 'Huda', ic_no: '970203-03-5520', email: 'huda@example.com', phone: '014-778 3321', dob: '1997-02-03', gender: 'Female', position: 'Admin Assistant', department: 'Admin', employment_type: 'Contract', join_date: iso(y - 2, 5, 2), probation_months: 3, confirmed_date: iso(y - 2, 8, 2), starting_salary: 2400, checklist: allDone(iso(y - 2, 5, 2)), end_date: iso(y, Math.max(1, m - 4), 15), end_type: 'Resignation', end_reason: 'Relocated', offboarding: { cp22a: done(iso(y, Math.max(1, m - 5), 10)), acceptance_letter: done(iso(y, Math.max(1, m - 5), 10)), final_pay: done(iso(y, Math.max(1, m - 4), 28)), property: done(iso(y, Math.max(1, m - 4), 15)), access: done(iso(y, Math.max(1, m - 4), 15)) }, created_at: now },
    { id: S.kumar, full_name: 'Kumaresan a/l Muthu', preferred_name: 'Kumar', ic_no: '900707-07-5351', email: '', phone: '012-998 7766', position: 'Warehouse Supervisor', department: 'Operations', employment_type: 'Permanent', join_date: addDays(t, 14), probation_months: 6, starting_salary: 3500, checklist: { offer_letter: done(addDays(t, -7)) }, form_token: crypto.randomUUID(), form_sent_at: addDays(t, -6), created_at: now },
  ]

  const salary_changes = [
    { id: id(), staff_id: S.aisyah, change_type: 'increment', old_salary: 3200, new_salary: 3500, signed_date: addMonths(t, -26), effective_date: addMonths(t, -26), payroll_updated: true, created_at: now },
    { id: id(), staff_id: S.aisyah, change_type: 'promotion', old_salary: 3500, new_salary: 4200, old_position: 'Operations Executive', new_position: 'Senior Operations Executive', signed_date: addMonths(t, -12), effective_date: addMonths(t, -12), payroll_updated: true, created_at: now },
    { id: id(), staff_id: S.wei, change_type: 'increment', old_salary: 2800, new_salary: 3000, signed_date: thisMonth(1), effective_date: nextMonth1, payroll_updated: false, notes: 'Annual review', created_at: now },
    { id: id(), staff_id: S.ravi, change_type: 'increment', old_salary: 3000, new_salary: 3300, signed_date: thisMonth(1), effective_date: nextMonth1, payroll_updated: false, notes: 'Annual review', created_at: now },
    { id: id(), staff_id: S.jason, change_type: 'increment', old_salary: 3100, new_salary: 3300, signed_date: addMonths(t, -8), effective_date: addMonths(t, -8), payroll_updated: true, created_at: now },
  ]

  const leave_records = [
    { id: id(), staff_id: S.aisyah, leave_type: 'annual', start_date: thisMonth(3), end_date: thisMonth(4), days: 2, reason: 'Family trip', created_at: now },
    { id: id(), staff_id: S.wei, leave_type: 'mc', start_date: thisMonth(2), end_date: thisMonth(2), days: 1, reason: 'Fever', created_at: now },
    { id: id(), staff_id: S.ravi, leave_type: 'emergency', start_date: thisMonth(1), end_date: thisMonth(1), days: 0.5, reason: 'Car breakdown', created_at: now },
    { id: id(), staff_id: S.mei, leave_type: 'mc', start_date: thisMonth(1), end_date: thisMonth(2), days: 2, reason: 'Flu', created_at: now },
    { id: id(), staff_id: S.aisyah, leave_type: 'annual', start_date: addMonths(thisMonth(10), -1), end_date: addMonths(thisMonth(12), -1), days: 3, created_at: now },
    { id: id(), staff_id: S.jason, leave_type: 'unpaid', start_date: addMonths(thisMonth(5), -1), end_date: addMonths(thisMonth(5), -1), days: 1, created_at: now },
  ]

  const letters = [
    { id: id(), staff_id: S.aisyah, letter_type: 'promotion', title: 'Promotion Letter', content: 'Sample promotion letter (demo).', issued_date: addMonths(t, -12), created_at: now },
    { id: id(), staff_id: S.wei, letter_type: 'increment', title: 'Salary Increment Letter', content: 'Sample increment letter (demo).', issued_date: thisMonth(1), created_at: now },
  ]

  // Extra details so the newer pages have something to show
  const more: Record<string, object> = {
    [S.wei]: { reports_to: 'Nur Aisyah binti Rahman' },
    [S.farid]: { reports_to: 'Nur Aisyah binti Rahman' },
    [S.kumar]: { reports_to: 'Nur Aisyah binti Rahman', allowances: 'Petrol RM200 a month' },
    [S.jason]: { reports_to: 'Lim Mei Xuan' },
    [S.ravi]: { employment_type: 'Contract', contract_end: addDays(t, 45), folder: { path: 'Sample folder\\Ravi', files: [{ name: 'IC.pdf', kind: 'ic' }, { name: 'Resume.pdf', kind: 'resume' }] } },
  }
  const job_descriptions = [
    { id: id(), title: 'Account Assistant', department: 'Finance', reports_to: 'Finance Manager', summary: 'Keeps day-to-day accounts accurate and up to date.', responsibilities: ['Post supplier invoices and payments', 'Reconcile bank accounts every month', 'File vouchers and receipts'], requirements: ['Diploma in accounting or similar'], source_type: 'file', source: 'Sample job description', reviewed: true, created_at: now },
    { id: id(), title: 'Sales Executive', department: 'Sales', reports_to: 'Sales Manager', summary: 'Finds and looks after customers.', responsibilities: ['Follow up enquiries within one working day', 'Prepare quotations', 'Visit customers and record outcomes'], requirements: [], source_type: 'draft', source: 'Sample draft', reviewed: false, created_at: now },
  ]
  const review_items = [
    { id: id(), staff_id: S.mei, question: 'Certificate copy is missing. Has it been handed in?', done: false, created_at: now },
  ]

  return { staff: staff.map((s) => ({ ...s, ...more[s.id] })), salary_changes, leave_records, letters, staff_docs: [], admins: [], job_descriptions, review_items }
}
