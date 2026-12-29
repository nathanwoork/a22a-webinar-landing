import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { useData, useDownload, useToast } from '../lib/store'
import { db } from '../lib/db'
import { checkedFinding, complianceFindings, deadlines, deadlinesFrom, findingKey, dutyState, DUTIES, RULES_CHECKED, type ComplianceCheck, type Finding, type Level } from '../lib/compliance'
import { Badge, Card, PageHead, Stat, Tabs, toCSV } from '../components/ui'
import { addDays, addMonths, buildICS, diffDays, fmtDate, iso, parts } from '../../supabase/functions/_shared/hr.ts'

const LEVEL: Record<Level, { label: string; tone: string }> = {
  fix: { label: 'Fix', tone: 'red' }, check: { label: 'Check', tone: 'amber' }, info: { label: 'Know', tone: 'blue' }, ok: { label: 'OK', tone: 'green' },
}

function FindingRow({ f, checked, onCheck }: { f: Finding; checked?: ComplianceCheck; onCheck: (on: boolean) => void }) {
  const [all, setAll] = useState(false)
  const list = all ? f.people : f.people.slice(0, 8)
  return (
    <li className="finding">
      {checked ? <Badge tone="green">Checked</Badge> : <Badge tone={LEVEL[f.level].tone}>{LEVEL[f.level].label}</Badge>}
      <div className="grow">
        <h3>{f.title}{f.people.length > 0 && f.level !== 'ok' && ` (${f.people.length})`}</h3>
        <p>{f.why}{f.action && <> <strong>{f.action}</strong></>}</p>
        <p className="muted small">{f.law}</p>
        {f.level === 'check' && <label className="check-line small"><input type="checkbox" checked={!!checked} onChange={(e) => onCheck(e.target.checked)} /> {checked ? `Checked ${fmtDate(checked.done_on)}. It opens again if the people on it change.` : 'I have checked this'}</label>}
        {list.length > 0 && (
          <div className="people-chips">
            {list.map((p) => <Link key={p.id} to={`/staff/${p.id}`}>{p.name}{p.note && <span className="muted"> · {p.note}</span>}</Link>)}
            {f.people.length > 8 && <button className="link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${f.people.length}`}</button>}
          </div>
        )}
      </div>
    </li>
  )
}

export default function Compliance() {
  const { staff, changes, leave, docs, checks, today, reload, settings } = useData()
  const toast = useToast()
  const download = useDownload()
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const tab = asked === 'deadlines' || asked === 'duties' ? asked : 'staff'
  const setTab = (t: 'staff' | 'deadlines' | 'duties') => setParams({ tab: t }, { replace: true })
  const [busy, setBusy] = useState('')
  const findings = useMemo(() => complianceFindings({ settings, staff, changes, leave, docs, today }), [settings, staff, changes, leave, docs, today])
  const { y, m } = parts(today)
  const list = deadlines(deadlinesFrom(today), addMonths(today, 6)).filter((d) => d.date >= iso(y, m, 1) || !checks.some((c) => c.key === d.key))
  const doneKeys = new Map(checks.map((c) => [c.key, c]))
  const open = list.filter((d) => !doneKeys.has(d.key))
  const soon = open.filter((d) => d.date >= today && diffDays(today, d.date) <= 30)
  const duties = DUTIES.flatMap((g) => g.items)
  const confirmed = duties.filter((d) => dutyState(d.key, d.repeat, checks, today).current).length
  const n = (l: Level) => findings.filter((f) => f.level === l && !checkedFinding(f, checks)).length

  const run = async (key: string, job: () => Promise<unknown>) => {
    setBusy(key)
    try { await job(); await reload() } catch (e) { toast((e as Error).message, 'error') } finally { setBusy('') }
  }
  const tick = (key: string, on: boolean) => run(key, async () => {
    const mine = checks.filter((c) => c.key === key)
    if (on) await db.insert<ComplianceCheck>('compliance_checks', { key, done_on: today })
    else for (const c of mine) await db.remove('compliance_checks', c.id)
  })
  const exportCSV = () => download(`compliance-${today}.csv`, toCSV([
    ['Type', 'Result', 'Item', 'Staff or date', 'Note', 'Law'],
    ...findings.flatMap((f) => (f.people.length ? f.people : [{ id: '', name: '', note: '' }]).map((p) => ['Staff records', LEVEL[f.level].label, f.title, p.name, p.note || '', f.law])),
    ...list.map((d) => ['Deadline', doneKeys.has(d.key) ? 'Done' : 'Open', d.title, fmtDate(d.date), d.detail, '']),
    ...duties.map((d) => { const s = dutyState(d.key, d.repeat, checks, today); return ['Company duty', s.current ? 'Confirmed' : 'Not confirmed', d.title, s.last ? fmtDate(s.last.done_on) : '', d.detail, d.law] }),
  ]), 'text/csv')
  const exportICS = () => download('midor-legal-deadlines.ics', buildICS(deadlines(today, addDays(today, 365)).map((d) => ({ uid: `law-${d.key}`, date: d.date, title: d.title, description: d.detail })), `${settings.company_name} deadlines`), 'text/calendar')

  return (
    <>
      <PageHead title="Compliance" sub={`Malaysian labour, tax and safety rules, checked against your records. Rules last checked ${fmtDate(RULES_CHECKED)}.`}
        actions={<><Link className="btn" to="/todo?show=legal">See as to-dos</Link><Link className="btn" to="/guide">Read the rules</Link><button className="btn" onClick={exportCSV}><Download size={16} /> Export CSV</button></>} />
      <div className="stats">
        <Stat label="Points to fix" value={n('fix')} tone="amber" />
        <Stat label="Points to check" value={n('check')} tone="blue" />
        <Stat label="Deadlines in 30 days" value={soon.length} tone="blue" />
        <Stat label="Company duties confirmed" value={`${confirmed} of ${duties.length}`} tone="green" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'staff', label: 'Staff records' }, { key: 'deadlines', label: 'Deadlines' }, { key: 'duties', label: 'Company duties' }]} />
      {tab === 'staff' && <Card><ul className="findings">{findings.map((f) => <FindingRow key={f.key} f={f} checked={checkedFinding(f, checks)} onCheck={(on) => tick(findingKey(f), on)} />)}</ul></Card>}
      {tab === 'deadlines' && (
        <Card title="This month and the next six" action={<button className="btn btn-sm" onClick={exportICS}>Download calendar</button>}>
          <ul className="review-list">
            {list.map((d) => {
              const c = doneKeys.get(d.key), past = d.date < today
              return (
                <li key={d.key} className={c ? 'done' : ''}>
                  <input type="checkbox" checked={!!c} disabled={busy === d.key} onChange={(e) => tick(d.key, e.target.checked)} aria-label={`Done: ${d.title}`} />
                  <div className="grow"><div className="rq">{d.title}</div><div className="muted small">{d.detail}</div></div>
                  <div className="when"><div>{fmtDate(d.date)}</div><div className="muted small">{c ? `Ticked ${fmtDate(c.done_on)}` : past ? 'Date passed: tick if done' : diffDays(today, d.date) === 0 ? 'Today' : `in ${diffDays(today, d.date)} days`}</div></div>
                </li>
              )
            })}
          </ul>
          <p className="muted small">When a date falls on a weekend or public holiday, pay or file before it.</p>
        </Card>
      )}
      {tab === 'duties' && DUTIES.map((g) => (
        <Card key={g.group} title={g.group}>
          <ul className="review-list">
            {g.items.map((d) => {
              const s = dutyState(d.key, d.repeat, checks, today)
              return (
                <li key={d.key}>
                  <input type="checkbox" checked={s.current} disabled={busy === d.key} onChange={(e) => tick(d.key, e.target.checked)} aria-label={`Confirmed: ${d.title}`} />
                  <div className="grow"><div className="rq">{d.title}</div><div className="muted small">{d.detail}</div><div className="muted small">{d.law}</div></div>
                  <div className="when small">{s.current ? <>Confirmed {fmtDate(s.last!.done_on)}<div className="muted">Look again {fmtDate(s.next)}</div></> : s.last ? <Badge tone="amber">Due for another look</Badge> : <Badge>Not confirmed</Badge>}</div>
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
      <p className="muted small">These checks are a guide, not legal advice. They only see what is recorded here. For a dispute or an unusual case, ask JTKSM or a lawyer.</p>
    </>
  )
}
