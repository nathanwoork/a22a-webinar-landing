import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users, Hourglass, UserPlus, UserMinus, Cake, Award, TrendingUp, FileText, CalendarPlus, CalendarDays, AlertTriangle, Scale, SquareCheckBig, ClipboardList, Mail, LogOut, Receipt, CheckCircle2, Plus } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { complianceFindings, deadlineReminders } from '../lib/compliance'
import { dueSoon, todoReminders, useTodos } from '../lib/todos'
import { Card, Stat, PageHead, Badge, Empty, Avatar, Tabs } from '../components/ui'
import {
  computeReminders, isActive, staffStatus, parts, monthRange, MONTHS, fmtDate, fmtMoney, leaveDaysInRange, LEAVE_TYPES,
  nextAnniversary, REMINDER_LABEL, addMonths, iso, diffDays, type Reminder, type ReminderKind, type SalaryChange,
} from '../../supabase/functions/_shared/hr.ts'

export const KIND_ICON: Record<ReminderKind, typeof Users> = {
  probation: Hourglass, birthday: Cake, anniversary: Award, rate_change: TrendingUp, cp22: Receipt, cp22a: Receipt,
  onboarding: ClipboardList, form: Mail, ea_form: FileText, last_day: LogOut, joining: UserPlus, contract: FileText, compliance: Scale, todo: SquareCheckBig,
}

export function gcalLink(r: { title: string; date: string; detail?: string }) {
  const d = r.date.replace(/-/g, '')
  const next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)).toISOString().slice(0, 10).replace(/-/g, '')
  const p = new URLSearchParams({ action: 'TEMPLATE', text: r.title, dates: `${d}/${next}`, details: r.detail || '' })
  return `https://calendar.google.com/calendar/render?${p}`
}

export default function Dashboard() {
  const { staff, changes, leave, docs, review, jds, checks, todos, today, reload } = useData()
  const toast = useToast()
  const { y, m } = parts(today)
  const [horizon, setHorizon] = useState(30)
  const [filter, setFilter] = useState<ReminderKind | 'all'>('all')
  const [rateMonth, setRateMonth] = useState<'this' | 'next'>('this')

  const active = staff.filter((s) => isActive(s, today))
  const unclear = staff.filter((s) => s.status_unclear)
  const openReview = review.filter((r) => !r.done).length
  const draftJds = jds.filter((j) => j.source_type === 'draft' && !j.reviewed).length
  const depts = Object.entries(active.reduce<Record<string, number>>((n, s) => { const d = s.department || 'No department'; n[d] = (n[d] || 0) + 1; return n }, {})).sort((a, b) => b[1] - a[1])
  const probation = staff.filter((s) => staffStatus(s, today) === 'probation')
  const joinedYear = staff.filter((s) => !s.status_unclear && parts(s.join_date).y === y && s.join_date <= today)
  const leftYear = staff.filter((s) => s.end_date && parts(s.end_date).y === y && s.end_date < today)

  const reminders = useMemo(() => [...computeReminders(staff, changes, docs, today, horizon), ...deadlineReminders(checks, today, horizon), ...todoReminders(todos, today, horizon)].sort((a, b) => a.date.localeCompare(b.date)), [staff, changes, docs, checks, todos, today, horizon])
  const dueCount = dueSoon(useTodos().items, today).length
  const toFix = useMemo(() => complianceFindings({ staff, changes, leave, docs, today }).filter((f) => f.level === 'fix').length, [staff, changes, leave, docs, today])
  const kinds = Array.from(new Set(reminders.map((r) => r.kind)))
  const shown = filter === 'all' ? reminders : reminders.filter((r) => r.kind === filter)

  // Rate changes by effective month
  const countIn = (start: string) => {
    const { y: cy, m: cm } = parts(start)
    const r = monthRange(cy, cm)
    return changes.filter((c) => c.effective_date >= r.from && c.effective_date <= r.to && c.new_salary != null).length
  }
  const thisCount = countIn(iso(y, m, 1))
  const nextCount = countIn(addMonths(iso(y, m, 1), 1))
  const monthStart = rateMonth === 'this' ? iso(y, m, 1) : addMonths(iso(y, m, 1), 1)
  const { y: ry, m: rm } = parts(monthStart)
  const range = monthRange(ry, rm)
  const rateChanges = changes
    .filter((c) => c.effective_date >= range.from && c.effective_date <= range.to && c.new_salary != null)
    .sort((a, b) => a.effective_date.localeCompare(b.effective_date))
  const byId = new Map(staff.map((s) => [s.id, s]))

  const togglePayroll = async (c: SalaryChange) => {
    try {
      await db.update<SalaryChange>('salary_changes', c.id, { payroll_updated: !c.payroll_updated })
      await reload()
    } catch (e) { toast((e as Error).message, 'error') }
  }

  // Celebrations this month
  const thisMonth = monthRange(y, m)
  const celebrations = staff
    .filter((s) => isActive(s, today))
    .flatMap((s) => {
      const out: { s: typeof s; kind: 'birthday' | 'anniversary'; date: string; label: string }[] = []
      if (s.dob) {
        const b = nextAnniversary(s.dob, thisMonth.from)
        if (b <= thisMonth.to) out.push({ s, kind: 'birthday', date: b, label: `Turns ${parts(b).y - parts(s.dob).y}` })
      }
      if (!s.join_date) return out
      const a = nextAnniversary(s.join_date, thisMonth.from)
      const yrs = parts(a).y - parts(s.join_date).y
      if (a <= thisMonth.to && yrs >= 1) out.push({ s, kind: 'anniversary', date: a, label: `${yrs} year${yrs > 1 ? 's' : ''} of service` })
      return out
    })
    .sort((a, b) => a.date.localeCompare(b.date))

  // Leave this month
  const leaveTotals = LEAVE_TYPES.map((t) => ({
    ...t, days: leave.filter((l) => l.leave_type === t.key).reduce((n, l) => n + leaveDaysInRange(l, thisMonth.from, thisMonth.to), 0),
  })).filter((t) => t.days > 0)

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <>
      <PageHead
        title={greet}
        sub={`Here's what needs your attention · ${fmtDate(today)}`}
        actions={<>
          <Link to="/leave?add=1" className="btn"><CalendarDays size={16} /> Record leave</Link>
          <Link to="/letters" className="btn"><FileText size={16} /> Issue letter</Link>
          <Link to="/staff/new" className="btn btn-primary"><Plus size={16} /> Add staff</Link>
        </>}
      />

      {(dueCount > 0 || openReview > 0 || draftJds > 0 || toFix > 0) && (
        <div className="callout"><strong>Needs your attention</strong><ul>
          {dueCount > 0 && <li><Link to="/todo">{dueCount} {dueCount > 1 ? 'to-dos are' : 'to-do is'} due within 7 days or past the date</Link>.</li>}
          {toFix > 0 && <li><Link to="/compliance">{toFix} legal {toFix > 1 ? 'points' : 'point'} to fix</Link> on the Compliance page.</li>}
          {openReview > 0 && <li><Link to="/review">{openReview} details to confirm</Link> that the staff files don't settle.</li>}
          {draftJds > 0 && <li><Link to="/roles">{draftJds} job descriptions are drafts</Link> waiting for your review.</li>}
        </ul></div>
      )}

      <div className="stats">
        <Stat label="Active staff" value={active.length} hint={unclear.length ? `Plus ${unclear.length} to confirm` : undefined} icon={<Users size={20} />} tone="blue" />
        <Stat label="On probation" value={probation.length} icon={<Hourglass size={20} />} tone="amber" />
        <Stat label={`Joined in ${y}`} value={joinedYear.length} icon={<UserPlus size={20} />} tone="green" />
        <Stat label={`Left in ${y}`} value={leftYear.length} icon={<UserMinus size={20} />} tone="grey" />
      </div>

      <div className="cols-2">
        <div className="col">
        <Card
          title={<>Reminders <Badge tone="blue">{reminders.length}</Badge></>}
          action={
            <select className="input input-sm" value={horizon} onChange={(e) => setHorizon(+e.target.value)} aria-label="Reminder window">
              <option value={7}>Next 7 days</option>
              <option value={30}>Next 30 days</option>
              <option value={60}>Next 60 days</option>
              <option value={90}>Next 90 days</option>
            </select>
          }
        >
          {kinds.length > 1 && (
            <div className="chips">
              <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All</button>
              {kinds.map((k) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{REMINDER_LABEL[k]}</button>)}
            </div>
          )}
          {shown.length === 0 ? (
            <Empty icon={<CheckCircle2 size={28} />} title="All clear">Nothing due in this window.</Empty>
          ) : (
            <ul className="reminders">
              {shown.map((r) => <ReminderRow key={r.id} r={r} today={today} />)}
            </ul>
          )}
        </Card>
        </div>

        <div className="col">
        <Card
          title={<>Rate changes · {MONTHS[rm - 1]}</>}
          action={<Tabs tabs={[{ key: 'this', label: `This month (${thisCount})` }, { key: 'next', label: `Next month (${nextCount})` }]} value={rateMonth} onChange={setRateMonth} />}
        >
          {rateChanges.length === 0 ? (
            <Empty title={`No rate changes effective in ${MONTHS[rm - 1]}`}>Record increments in <Link to="/salary">Increments</Link>.</Empty>
          ) : (
            <div className="table-wrap"><table className="table compact">
              <thead><tr><th>Staff</th><th>Old → New</th><th>Effective</th><th title="Payroll updated">Payroll</th></tr></thead>
              <tbody>
                {rateChanges.map((c) => {
                  const s = byId.get(c.staff_id)
                  return (
                    <tr key={c.id}>
                      <td><Link to={`/staff/${c.staff_id}`}>{s?.preferred_name || s?.full_name}</Link><div className="muted small">{c.change_type}{c.signed_date ? ` · signed ${fmtDate(c.signed_date)}` : ''}</div></td>
                      <td className="nowrap">{fmtMoney(c.old_salary)} → <strong>{fmtMoney(c.new_salary)}</strong></td>
                      <td className="nowrap">{fmtDate(c.effective_date)}</td>
                      <td><label className="check"><input type="checkbox" checked={!!c.payroll_updated} onChange={() => togglePayroll(c)} /> {c.payroll_updated ? 'Done' : c.payroll_updated === null ? 'Not known' : 'To do'}</label></td>
                    </tr>
                  )
                })}
              </tbody>
            </table></div>
          )}
        </Card>

        {depts.length > 0 && <Card title="Headcount by department" action={<Link to="/org" className="link">Team structure →</Link>}>
          <div className="mw-rows">{depts.map(([d, n]) => <div className="mw-row" key={d}><span className="mw-lab">{d}</span><span className="mw-track"><span className="mw-fill mw-y" style={{ width: `${(n / depts[0][1]) * 100}%` }} /></span><span className="mw-val">{n}</span></div>)}</div>
        </Card>}

        <Card title={`Celebrations in ${MONTHS[m - 1]}`}>
          {celebrations.length === 0 ? <Empty title="No birthdays or anniversaries this month" /> : (
            <ul className="people">
              {celebrations.map((c) => (
                <li key={c.kind + c.s.id}>
                  <Avatar name={c.s.full_name} size={34} />
                  <div className="grow">
                    <Link to={`/staff/${c.s.id}`}><strong>{c.s.preferred_name || c.s.full_name}</strong></Link>
                    <div className="muted small">{c.kind === 'birthday' ? '🎂 Birthday' : '🏅 Work anniversary'} · {c.label}</div>
                  </div>
                  <span className={`date-pill ${c.date === today ? 'today' : c.date < today ? 'past' : ''}`}>{c.date === today ? 'Today' : fmtDate(c.date).slice(0, 5)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Leave & MC · ${MONTHS[m - 1]}`} action={<Link to="/leave" className="link">Monthly summary →</Link>}>
          {leaveTotals.length === 0 ? <Empty title="No leave recorded this month" /> : (
            <div className="leave-mini">
              {leaveTotals.map((t) => (
                <div key={t.key} className={`leave-chip lt-${t.key}`}><strong>{t.days}</strong><span>{t.label}</span></div>
              ))}
            </div>
          )}
        </Card>
        </div>
      </div>
    </>
  )
}

export function ReminderRow({ r, today }: { r: Reminder; today: string }) {
  const Icon = KIND_ICON[r.kind]
  const days = diffDays(today, r.date)
  const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 0 ? `in ${days} days` : `${-days} days ago`
  return (
    <li className={`reminder k-${r.kind} ${r.urgent ? 'urgent' : ''}`}>
      <span className="reminder-icon"><Icon size={16} /></span>
      <div className="grow">
        <div className="reminder-title">
          {r.staff_id ? <Link to={`/staff/${r.staff_id}`}>{r.title}</Link> : r.title}
          {r.urgent && <AlertTriangle size={14} className="urgent-icon" aria-label="Urgent" />}
        </div>
        {r.detail && <div className="muted small">{r.detail}</div>}
      </div>
      <div className="reminder-when">
        <span className="small">{fmtDate(r.date)}</span>
        <span className="muted small">{when}</span>
      </div>
      <a className="icon-btn" href={gcalLink(r)} target="_blank" rel="noreferrer" title="Add to Google Calendar"><CalendarPlus size={16} /></a>
    </li>
  )
}
