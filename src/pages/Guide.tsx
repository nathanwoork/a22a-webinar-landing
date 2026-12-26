import { useState, type ReactNode } from 'react'
import { proratedLeave } from '../lib/leave'
import { Link, useSearchParams } from 'react-router-dom'
import { useData } from '../lib/store'
import { layoffBenefit, MIN_WAGE, NEXT_MIN_WAGE, noticeWeeks, OT_WAGE_LIMIT, overtimePay, RULES_CHECKED, STAMP_EXEMPT } from '../lib/compliance'
import { Card, Field, Input, PageHead, Select, Tabs } from '../components/ui'
import { between, currentSalary, fmtDate, fmtMoney, isActive, statutoryLeave } from '../../supabase/functions/_shared/hr.ts'

type Tab = 'rules' | 'calc' | 'changes' | 'sources'

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="table-wrap"><table className="table compact">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table></div>
  )
}

function Rules() {
  return (
    <div className="guide">
      <Card title="Leave the law requires">
        <Table head={['Service', 'Annual leave', 'Sick leave']} rows={[['Under 2 years', '8 days', '14 days'], ['2 to under 5 years', '12 days', '18 days'], ['5 years or more', '16 days', '22 days']]} />
        <ul>
          <li>Hospital stays: up to 60 days a year.</li>
          <li>Maternity: 98 days in a row. Pay needs 90 days of work in the nine months before the birth.</li>
          <li>Paternity: 7 days in a row for married fathers with 12 months of service, for up to five births.</li>
          <li>Public holidays: 11 paid days. Five are fixed: National Day, the Agong's birthday, Federal Territory Day (or the state ruler's birthday), Labour Day and Malaysia Day.</li>
        </ul>
      </Card>
      <Card title="Hours and overtime">
        <Table head={['Work done', 'Minimum pay for monthly staff']} rows={[
          ['Over normal hours', '1.5 times the hourly rate'], ['Rest day, up to half the normal hours', 'Half a day\'s wages extra'], ['Rest day, up to a full day', 'One day\'s wages extra'], ['Rest day, beyond normal hours', '2 times the hourly rate'],
          ['Public holiday, normal hours', 'Two days\' wages extra'], ['Public holiday, beyond normal hours', '3 times the hourly rate'],
        ]} />
        <ul>
          <li>The limit is 45 hours a week, and normally 8 hours a day. A day can be 9 hours if other days are shorter.</li>
          <li>After 5 hours in a row, staff need a break of at least 30 minutes. Shorter tea breaks may still count as working time.</li>
          <li>Overtime is capped at 104 hours a month.</li>
          <li>These rates cover pay up to {fmtMoney(OT_WAGE_LIMIT)}. Manual workers, vehicle drivers and people who supervise manual workers are covered at any pay.</li>
          <li>An hour's pay is the monthly wage, divided by 26, divided by the normal hours in a day.</li>
        </ul>
      </Card>
      <Card title="Monthly contributions">
        <Table head={['Fund', 'Company', 'Staff']} rows={[
          ['EPF, pay up to RM5,000', '13%', '11%'], ['EPF, pay above RM5,000', '12%', '11%'], ['EPF, Malaysian aged 60 to 74', '4%', 'None'], ['EPF, foreign worker', '2%', '2%'],
          ['SOCSO, under 60', 'About 1.75%', 'About 0.5%'], ['SOCSO, 60 and over', 'About 1.25%', 'None'], ['EIS, ages 18 to 60', '0.2%', '0.2%'], ['Lindung 24 Jam, if taking part', 'None', '0.75%'],
        ]} />
        <ul>
          <li>SOCSO, EIS and Lindung 24 Jam are worked out on pay up to RM6,000. Use the official tables for exact amounts.</li>
          <li>All are due by the 15th of the next month. Late SOCSO payments carry 6% yearly interest.</li>
          <li>Permanent residents aged 60 or over have different EPF rates. Check with KWSP.</li>
        </ul>
      </Card>
      <Card title="When someone joins">
        <ol>
          <li>Give a written contract with pay, hours, leave and notice.</li>
          <li>Stamp it within 30 days. It costs RM10. Contracts of {fmtMoney(STAMP_EXEMPT)} a month or less, signed from 1 January 2026, are exempt.</li>
          <li>Submit e-CP22 to LHDN within 30 days of the start date.</li>
          <li>Register them with EPF, SOCSO and EIS within 30 days.</li>
          <li>Ask for Form TP3 if they earned elsewhere this year.</li>
          <li>Get their Lindung 24 Jam choice, a signed handbook page, and a CIDB card if they work on site.</li>
        </ol>
      </Card>
      <Card title="When someone leaves">
        <ol>
          <li>Follow the notice in the contract. It must be the same length for both sides.</li>
          <li>If the contract is silent, the minimum is 4 weeks under 2 years of service, 6 weeks under 5 years, and 8 weeks after that.</li>
          <li>Submit CP22A at least 30 days before the last day. LHDN may not need it when tax was always deducted monthly and no leaving benefit is paid.</li>
          <li>Where CP22A applies, hold final pay until LHDN gives clearance or 90 days pass.</li>
          <li>Pay unused annual leave, and lay-off benefits within 7 days if they apply.</li>
        </ol>
      </Card>
      <Card title="Discipline and dismissal">
        <ul>
          <li>Give a show cause letter, hear the person out, and keep notes before any dismissal for misconduct.</li>
          <li>More than two working days away in a row can count as breaking the contract, unless there was a good reason and the person tried to tell you. Try to reach them and record it before ending the job.</li>
          <li>Confirmed staff, and sometimes those on probation, can file for unfair dismissal within 60 days.</li>
          <li>Pregnant staff are protected from dismissal, apart from narrow exceptions such as misconduct or the business closing.</li>
          <li>Forced resignation is treated as dismissal.</li>
        </ul>
      </Card>
      <Card title="Retirement">
        <ul>
          <li>Staff covered by the Minimum Retirement Age Act cannot be retired for age before 60.</li>
          <li>Fixed-term contracts of up to 24 months, foreign staff and people on probation are outside that Act. Longer contracts usually are not.</li>
          <li>There is no upper limit. After 60, put the new terms in writing.</li>
        </ul>
      </Card>
      <Card title="Safety at the factory and sites">
        <ul>
          <li>Five or more employees: appoint a trained safety and health coordinator.</li>
          <li>Forty or more at one workplace: set up a safety and health committee.</li>
          <li>Write a risk assessment for each site and for the factory.</li>
          <li>Report serious accidents to DOSH at once, and tell PERKESO within 48 hours.</li>
          <li>Site staff, site supervisors and project managers need a valid CIDB card.</li>
          <li>Fines can reach RM500,000, and directors can be held responsible.</li>
        </ul>
      </Card>
      <Card title="Records to keep">
        <ul>
          <li>Employee register and wage records: six years.</li>
          <li>SOCSO and EIS records: seven years.</li>
          <li>Payroll records for tax: seven years.</li>
          <li>IC numbers, pay and medical slips are personal data. Share them only with people who need them.</li>
        </ul>
      </Card>
    </div>
  )
}

function Calculators() {
  const { staff, changes, today } = useData()
  const people = staff.filter((s) => isActive(s, today)).sort((a, b) => a.full_name.localeCompare(b.full_name))
  const [sid, setSid] = useState('')
  const [pay, setPay] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(today)
  const [ot, setOt] = useState({ kind: 'normal' as 'normal' | 'rest' | 'holiday', hours: '2', normal: '8' })
  const [months, setMonths] = useState('6')
  const pick = (id: string) => {
    setSid(id)
    const s = people.find((x) => x.id === id)
    if (s) { setPay(String(currentSalary(s, changes, today) ?? '')); setFrom(s.join_date || '') }
  }
  const p = Number(pay) || 0
  const o = overtimePay(p, Number(ot.normal) || 8, ot.kind, Number(ot.hours) || 0)
  const years = from && to >= from ? between(from, to).years : 0
  const lay = layoffBenefit(p, from, to)
  const yearly = statutoryLeave(years).annual
  return (
    <>
      <Card title="Who is this for?">
        <div className="form-grid">
          <Field label="Staff member" hint="Fills in pay and start date"><Select value={sid} onChange={(e) => pick(e.target.value)}><option value="">Type the figures myself</option>{people.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
          <Field label="Basic monthly pay (RM)" hint="Add fixed allowances that count as wages"><Input type="number" min="0" value={pay} onChange={(e) => setPay(e.target.value)} /></Field>
          <Field label="Start date"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Last day or today"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </Card>
      <div className="guide">
        <Card title="Overtime, rest day and holiday pay">
          <div className="form-grid">
            <Field label="Work done on"><Select value={ot.kind} onChange={(e) => setOt({ ...ot, kind: e.target.value as typeof ot.kind })}><option value="normal">A normal day, extra hours</option><option value="rest">A rest day</option><option value="holiday">A public holiday</option></Select></Field>
            <Field label="Hours worked"><Input type="number" min="0" step="0.5" value={ot.hours} onChange={(e) => setOt({ ...ot, hours: e.target.value })} /></Field>
            <Field label="Normal hours a day"><Input type="number" min="1" max="9" step="0.5" value={ot.normal} onChange={(e) => setOt({ ...ot, normal: e.target.value })} /></Field>
          </div>
          <p className="calc-result" aria-live="polite">{p ? fmtMoney(o.total) : 'Enter the pay above'}</p>
          {p > 0 && <p className="muted small">On top of the monthly pay. One day is {fmtMoney(o.day)} and one hour is {fmtMoney(o.hour)}.{p > OT_WAGE_LIMIT && ` Above ${fmtMoney(OT_WAGE_LIMIT)}, this is required only for manual workers, drivers and people who supervise manual workers.`}</p>}
        </Card>
        <Card title="Lay-off benefit">
          <p className="calc-result" aria-live="polite">{p && from ? fmtMoney(lay.amount) : 'Enter pay and start date above'}</p>
          {p > 0 && from && <p className="muted small">{lay.rate ? `${lay.rate} days' wages for each year, over ${lay.months} months.` : 'Not due before 12 months of service.'} This is the legal minimum when the company ends the job, not for resignation, misconduct or retirement.{p > OT_WAGE_LIMIT && ' At this pay it is set by the contract, unless the job is manual work.'}</p>}
        </Card>
        <Card title="Notice period">
          <p className="calc-result" aria-live="polite">{from ? `${noticeWeeks(years)} weeks` : 'Enter the start date above'}</p>
          <p className="muted small">Used only when the contract does not state a notice period.</p>
        </Card>
        <Card title="Annual leave for part of a year">
          <Field label="Full months worked in the year"><Input type="number" min="0" max="12" value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
          <p className="calc-result" aria-live="polite">{proratedLeave(yearly, Number(months) || 0)} days</p>
          <p className="muted small">Based on the legal minimum of {yearly} days a year{from ? ' for this length of service' : ''}.</p>
        </Card>
      </div>
      <p className="muted small">These are estimates. Check the figures before you pay anyone.</p>
    </>
  )
}

const CHANGES: { when: string; title: string; text: ReactNode; status: string }[] = [
  { when: NEXT_MIN_WAGE.label, title: `Minimum wage goes up to ${fmtMoney(NEXT_MIN_WAGE.amount)}`, status: 'Announced, not yet law', text: `Now ${fmtMoney(MIN_WAGE)}. Companies with yearly sales under RM50 million are due to be exempt, with group sales added together. Wait for the new order to confirm the details.` },
  { when: 'June 2027', title: 'Starting pay guideline of RM2,500', status: 'Proposed', text: 'For graduate-level roles and holders of SKM Level 1 and 2. It starts as advice, and the government plans to make it law later.' },
  { when: 'June 2027', title: 'Government monitoring of wage payments', status: 'Proposed', text: 'A system to check minimum wage and on-time pay. Reporting rules are not out yet.' },
  { when: '1 January 2028', title: 'Stamp duty self-assessment widens', status: 'In stages', text: 'Companies will work out and declare more of their own stamp duty. Ask LHDN whether employment contracts fall in this stage.' },
  { when: '1 June 2028', title: 'Lindung 24 Jam rises from 0.75% to 1%', status: 'Scheduled', text: 'Paid by staff who take part. It rises again to 1.25% in June 2031.' },
  { when: 'Under discussion', title: 'Retirement age above 60', status: 'No change yet', text: 'The government has been studying 65. The legal minimum is still 60.' },
]

const LINKS: [string, string, string][] = [
  ['Employment Act 1955', 'https://jtksm.mohr.gov.my/sites/default/files/2023-11/Akta%20Kerja%201955%20(Akta%20265).pdf', 'Leave, hours, pay, notice, registers'],
  ['JTKSM: lay-off benefits', 'https://jtksm.mohr.gov.my/en/frequently-asked-questions/employees-retrenchment', 'Rates and payment time'],
  ['LHDN: employer duties', 'https://www.hasil.gov.my/en/majikan/tanggungjawab-majikan/', 'CP22, CP22A, EA and Form E'],
  ['LHDN: stamping employment contracts', 'https://www.hasil.gov.my/wp-content/uploads/FAQ_Stamping_Employment_Contracts.pdf', 'Questions and answers'],
  ['PwC tax booklet: stamp duty', 'https://www.pwc.com/my/en/publications/mtb/stamp-duty.html', 'RM3,000 exemption, deadline and penalties'],
  ['PERKESO booklet', 'https://perkeso.gov.my/images/dokumen/risalah/2025-BOOKLET_PERKESO_BI.pdf', 'SOCSO and EIS'],
  ['Lindung 24 Jam becomes voluntary', 'https://www.activpayroll.com/news-articles/malaysia-makes-lindung-24-jam-voluntary-key-considerations-for-employers', 'July 2026 change'],
  ['Contribution rates 2026', 'https://hrmsystem.my/en/guides/epf-socso-eis-contribution-rates-2026/', 'EPF, SOCSO, EIS and HRD levy'],
  ['Budget 2027 for employers', 'https://www.biposervice.com/wp-content/uploads/2026/10/MY-Post-Budget-2027-Whitepaper.pdf', 'Minimum wage and starting pay'],
  ['Safety law changes', 'https://www.hsfkramer.com/it/notes/employment/2024-05/compliance-check-malaysia-recent-updates-to-statutory-health-and-safety-duties-at-work', 'Coordinator, risk assessment and fines'],
  ['CIDB personnel registration', 'https://www.cidb.gov.my/eng/construction-personnel-registration/', 'Who needs a card'],
  ['Minimum retirement age', 'https://negaraku.md/en/employment/minimum-retirement-age-malaysia/', 'Who is covered'],
]

export default function Guide() {
  const [q, setQ] = useSearchParams()
  const tab = (['rules', 'calc', 'changes', 'sources'].includes(q.get('tab') || '') ? q.get('tab') : 'rules') as Tab
  return (
    <>
      <PageHead title="Good to know" sub={`Malaysian employment rules in plain words. Last checked ${fmtDate(RULES_CHECKED)}.`} actions={<Link className="btn" to="/compliance">Check our records</Link>} />
      <Tabs value={tab} onChange={(t) => setQ({ tab: t }, { replace: true })} tabs={[{ key: 'rules', label: 'Rules' }, { key: 'calc', label: 'Calculators' }, { key: 'changes', label: 'What is changing' }, { key: 'sources', label: 'Sources and contacts' }]} />
      {tab === 'rules' && <Rules />}
      {tab === 'calc' && <Calculators />}
      {tab === 'changes' && <Card title="Coming changes"><ul className="findings">{CHANGES.map((c) => <li key={c.title} className="finding"><div className="change-when">{c.when}</div><div className="grow"><h3>{c.title}</h3><p>{c.text}</p><p className="muted small">{c.status}</p></div></li>)}</ul></Card>}
      {tab === 'sources' && (
        <>
          <Card title="Who to ask">
            <Table head={['About', 'Office', 'Phone']} rows={[['Pay, hours, leave, dismissal', 'JTKSM (Labour Department)', 'See jtksm.mohr.gov.my'], ['EPF', 'KWSP', '03-8922 6000'], ['SOCSO, EIS, Lindung 24 Jam', 'PERKESO', '1-300-22-8000'], ['Tax and stamping', 'LHDN', 'See hasil.gov.my'], ['Workplace safety', 'DOSH (JKKP)', 'See dosh.gov.my']]} />
          </Card>
          <Card title="Where this comes from">
            <ul className="source-list">{LINKS.map(([t, u, d]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{t}</a> <span className="muted">{d}</span></li>)}</ul>
            <p className="muted small">Some points come from law firm and payroll guides because the official pages could not be opened when this was checked. Confirm accident reporting times and the yearly accident summary date with DOSH and PERKESO.</p>
          </Card>
        </>
      )}
      <p className="muted small">A guide only, not legal advice. Contracts and the staff handbook can give more than the law, but not less.</p>
    </>
  )
}
