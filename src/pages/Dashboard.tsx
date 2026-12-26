import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Users, Hourglass, UserPlus, UserMinus, Cake, Award, TrendingUp, FileText, CalendarPlus, AlertTriangle, ClipboardList, Mail, LogOut, Receipt, CheckCircle2 } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { complianceFindings } from '../lib/compliance'
import { dueSoon, useTodos } from '../lib/todos'
import { TodoRow } from './Todo'
import { Card, Stat, PageHead, Badge, Empty, Avatar, Tabs } from '../components/ui'
import {
  computeReminders, isActive, staffStatus, parts, monthRange, MONTHS, fmtDate, fmtMoney, LEAVE_TYPES,
  REMINDER_LABEL, addDays, addMonths, iso, diffDays, type Reminder, type ReminderKind, type SalaryChange,
} from '../../supabase/functions/_shared/hr.ts'

export const KIND_ICON: Record<ReminderKind, typeof Users> = {
  probation: Hourglass, birthday: Cake, anniversary: Award, rate_change: TrendingUp, cp22: Receipt, cp22a: Receipt,
  onboarding: ClipboardList, form: Mail, ea_form: FileText, last_day: LogOut, joining: UserPlus, contract: FileText,
}

const PEOPLE_DATES: ReminderKind[] = ['birthday', 'anniversary', 'joining', 'last_day']

export function gcalLink(r: { title: string; date: string; detail?: string }) {
  const d = r.date.replace(/-/g, '')
  const next = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)).toISOString().slice(0, 10).replace(/-/g, '')
  const p = new URLSearchParams({ action: 'TEMPLATE', text: r.title, dates: `${d}/${next}`, details: r.detail || '' })
  return `https://calendar.google.com/calendar/render?${p}`
}

export default function Dashboard() {
  const { staff, changes, leave, docs, review, jds, settings, today, reload } = useData()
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

  // To-dos have their own card, so this one is only about people.
  const reminders = useMemo(() => computeReminders(staff, changes, docs, today, horizon).filter((r) => PEOPLE_DATES.includes(r.kind)), [staff, changes, docs, today, horizon])
  const { items } = useTodos()
  const dueCount = dueSoon(items, today).length
  const open = items.filter((t) => !t.done)
  const next = [...open.filter((t) => t.due && diffDays(today, t.due) <= 30), ...open.filter((t) => !t.due && (t.source === 'own' || t.source === 'staff'))].slice(0, 7)
  const toFix = useMemo(() => complianceFindings({ settings, staff, changes, leave, docs, today }).filter((f) => f.level === 'fix').length, [settings, staff, changes, leave, docs, today])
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

  // Who is away, today and in the coming week
  const weekEnd = addDays(today, 7)
  const away = leave.filter((l) => l.end_date >= today && l.start_date <= weekEnd && byId.has(l.staff_id)).sort((a, b) => a.start_date.localeCompare(b.start_date))
  const awayNow = away.filter((l) => l.start_date <= today).length

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <>
      <PageHead
        title={greet}
        sub={dueCount ? `${dueCount} ${dueCount > 1 ? 'things are' : 'thing is'} due this week or past the date · ${fmtDate(today)}` : `Nothing is due this week · ${fmtDate(today)}`}
      />

      <div className="stats">
        <Stat to="/staff" label="Active staff" value={active.length} hint={unclear.length ? `Plus ${unclear.length} to confirm` : undefined} icon={<Users size={20} />} tone="blue" />
        <Stat to="/staff?status=probation" label="On probation" value={probation.length} icon={<Hourglass size={20} />} tone="amber" />
        <Stat to="/staff?status=joined" label={`Joined in ${y}`} value={joinedYear.length} icon={<UserPlus size={20} />} tone="green" />
        <Stat to="/staff?status=left" label={`Left in ${y}`} value={leftYear.length} icon={<UserMinus size={20} />} tone="grey" />
      </div>

      <div className="cols-2">
        <div className="col">
        <Card title="Do next" action={<Link to="/todo" className="link">All {open.length} to-dos →</Link>}>
          {next.length === 0 ? <Empty icon={<CheckCircle2 size={28} />} title="Nothing due in the next 30 days" /> : <ul className="review-list">{next.map((t) => <TodoRow key={t.id} t={t} />)}</ul>}
          {(toFix > 0 || openReview > 0 || draftJds > 0) && <div className="when-ready">
            <strong className="small">Also open</strong>
            {toFix > 0 && <Link to="/compliance">{toFix} legal {toFix > 1 ? 'points' : 'point'} to fix</Link>}
            {openReview > 0 && <Link to="/todo?show=question">{openReview} details to confirm</Link>}
            {draftJds > 0 && <Link to="/todo?show=jd">{draftJds} job {draftJds > 1 ? 'descriptions' : 'description'} to review</Link>}
          </div>}
        </Card>
        <Card
          title={<>People dates <Badge tone="blue">{reminders.length}</Badge></>}
          action={
            <select className="input input-sm" value={horizon} onChange={(e) => setHorizon(+e.target.value)} aria-label="How far ahead">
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
            <Empty icon={<CheckCircle2 size={28} />} title="No dates in this window">Birthdays, work anniversaries, first days and last days show here.</Empty>
          ) : (
            <ul className="reminders">
              {shown.map((r) => <ReminderRow key={r.id} r={r} today={today} />)}
            </ul>
          )}
        </Card>
        </div>

        <div className="col">
        <Card title={awayNow ? `Away today (${awayNow})` : 'Away this week'} action={<Link to="/leave?add=1" className="link">Record leave →</Link>}>
          {away.length === 0 ? <Empty title="No leave recorded for the next 7 days" /> : (
            <ul className="people">
              {away.map((l) => { const p = byId.get(l.staff_id)!; return (
                <li key={l.id}>
                  <Avatar name={p.full_name} size={34} />
                  <div className="grow">
                    <Link to={`/staff/${p.id}?tab=leave`}><strong>{p.preferred_name || p.full_name}</strong></Link>
                    <div className="muted small">{LEAVE_TYPES.find((t) => t.key === l.leave_type)?.label}{p.department ? ` · ${p.department}` : ''}</div>
                  </div>
                  <span className={`date-pill ${l.start_date <= today ? 'today' : ''}`}>{l.start_date <= today ? `Back after ${fmtDate(l.end_date).slice(0, 5)}` : `From ${fmtDate(l.start_date).slice(0, 5)}`}</span>
                </li>
              ) })}
            </ul>
          )}
        </Card>

        <Card
          title={<>Pay changes · {MONTHS[rm - 1]}</>}
          action={<Tabs tabs={[{ key: 'this', label: `This month (${thisCount})` }, { key: 'next', label: `Next month (${nextCount})` }]} value={rateMonth} onChange={setRateMonth} />}
        >
          {rateChanges.length === 0 ? (
            <Empty title={`No pay changes start in ${MONTHS[rm - 1]}`}>Record them in <Link to="/salary">Pay changes</Link>.</Empty>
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
