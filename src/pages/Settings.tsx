import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarArrowDown, Download, Trash2, Plus, RotateCcw, Database, Mail } from 'lucide-react'
import { useData, useDownload, useToast } from '../lib/store'
import { askConfirm } from '../components/confirm'
import { db, getConnection, saveConnection, clearConnection, resetDemo, type Settings as S, type LetterTemplate } from '../lib/db'
import { PageHead, Card, Field, Input, Textarea, Tabs, Badge } from '../components/ui'
import { DEFAULT_HOLIDAYS } from '../lib/workweek'
import { LETTER_TYPES, DEFAULT_TEMPLATES } from '../lib/templates'
import { buildICS, calendarEvents } from '../../supabase/functions/_shared/hr.ts'

type Tab = 'company' | 'templates' | 'team' | 'reminders' | 'connection'

export default function SettingsPage() {
  const [params] = useSearchParams()
  const claude = db.mode === 'claude'
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'company')
  return (
    <>
      <PageHead title="Settings" />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { key: 'company', label: 'Company' },
        { key: 'templates', label: 'Letter templates' },
        ...(claude ? [] : [{ key: 'team' as const, label: 'Team' }]),
        { key: 'reminders', label: claude ? 'Calendar' : 'Calendar & email' },
        { key: 'connection', label: claude ? 'Storage & backup' : 'Connection & backup' },
      ]} />
      <div className="tab-body">
        {tab === 'company' && <Company />}
        {tab === 'templates' && <Templates />}
        {tab === 'team' && <Team />}
        {tab === 'reminders' && <Reminders />}
        {tab === 'connection' && <Connection />}
      </div>
    </>
  )
}

function Company() {
  const { settings, reload } = useData()
  const toast = useToast()
  const [f, setF] = useState<S>(settings)
  const set = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: k === 'default_probation' ? Number(e.target.value) : e.target.value })
  const save = async () => {
    try { await db.saveSettings(f); await reload(); toast('Settings saved') } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <>
    <Card title="Company details (used on letters)">
      <div className="form-grid">
        <Field label="Company name"><Input value={f.company_name} onChange={set('company_name')} /></Field>
        <Field label="Registration no."><Input value={f.company_reg} onChange={set('company_reg')} placeholder="202301012345 (1234567-X)" /></Field>
        <Field label="Address" wide><Textarea value={f.company_address} onChange={set('company_address')} rows={3} /></Field>
        <Field label="Phone"><Input value={f.company_phone} onChange={set('company_phone')} /></Field>
        <Field label="Email"><Input value={f.company_email} onChange={set('company_email')} /></Field>
        <Field label="Letter signatory name"><Input value={f.signatory_name} onChange={set('signatory_name')} /></Field>
        <Field label="Signatory title"><Input value={f.signatory_title} onChange={set('signatory_title')} /></Field>
        <Field label="Default probation (months)"><Input type="number" min={0} value={f.default_probation} onChange={set('default_probation')} /></Field>
      </div>
      <div className="form-actions"><button className="btn btn-primary" onClick={save}>Save</button></div>
    </Card>
    <Card title="Leave balances">
      <div className="form-grid">
        <Field label="Unused annual leave at year end" hint="The Employment Act gives 12 months after each year of service to use it">
          <select className="input" value={f.leave_carry} onChange={(e) => setF({ ...f, leave_carry: e.target.value as S['leave_carry'] })}>
            <option value="year">Carries over for one more year</option><option value="march">Carries over until 31 March</option><option value="none">Does not carry over</option>
          </select>
        </Field>
        <Field label="Emergency leave">
          <select className="input" value={f.emergency_uses_annual ? 'annual' : 'own'} onChange={(e) => setF({ ...f, emergency_uses_annual: e.target.value === 'annual' })}>
            <option value="own">Counted on its own</option><option value="annual">Comes out of annual leave</option>
          </select>
        </Field>
        <Field label="All leave is recorded here from" hint="For earlier years, balances need the days taken typed in"><Input type="number" min={2000} max={2100} value={f.leave_start_year} onChange={(e) => setF({ ...f, leave_start_year: Number(e.target.value) })} /></Field>
      </div>
      <div className="form-actions"><button className="btn btn-primary" onClick={save}>Save</button></div>
    </Card>
    <Card title="Working days & public holidays">
      <p className="muted small" style={{ marginTop: 0 }}>Leave days skip rest days and the holidays below. When a holiday falls on a Sunday, the next working day counts as the holiday. Dates the government marks as subject to change may move, so edit them here.</p>
      <div className="form-grid">
        <Field label="Usual work week">
          <select className="input" value={f.work_week} onChange={(e) => setF({ ...f, work_week: e.target.value as S['work_week'] })}>
            <option value="5">5 days (Mon to Fri)</option><option value="5.5">5.5 days (Saturday is half a day)</option><option value="6">6 days (Mon to Sat)</option>
          </select>
        </Field>
        <Field label="Departments working Mon to Sat" hint="Separate with commas, spelled as on staff profiles"><Input value={f.six_day_departments} onChange={set('six_day_departments')} placeholder="Site Supervision, Factory" /></Field>
        <Field label="Public holidays: one per line, date then name" wide><Textarea rows={10} value={f.holidays} onChange={set('holidays')} /></Field>
      </div>
      <div className="form-actions"><button className="btn" onClick={() => setF({ ...f, holidays: DEFAULT_HOLIDAYS })}>Reset to Kuala Lumpur 2026–2027</button><button className="btn btn-primary" onClick={save}>Save</button></div>
    </Card>
    </>
  )
}

function Templates() {
  const { templates, reload } = useData()
  const toast = useToast()
  const [sel, setSel] = useState(templates[0]?.id || '')
  const t = templates.find((x) => x.id === sel)
  const [body, setBody] = useState(t?.body || '')
  const [name, setName] = useState(t?.name || '')
  useEffect(() => { setBody(t?.body || ''); setName(t?.name || '') }, [sel]) // eslint-disable-line

  const save = async () => {
    if (!t) return
    await db.update<LetterTemplate>('letter_templates', t.id, { body, name })
    await reload()
    toast('Template saved')
  }
  const restore = async () => {
    const d = DEFAULT_TEMPLATES.find((x) => x.letter_type === t?.letter_type)
    if (d && await askConfirm('Replace with the original wording?')) { setBody(d.body); setName(d.name) }
  }
  return (
    <div className="tpl-layout">
      <Card title="Templates">
        <ul className="tpl-list">
          {templates.map((x) => <li key={x.id}><button className={`tpl-item ${x.id === sel ? 'on' : ''}`} onClick={() => setSel(x.id)}>{x.name}<span className="muted small">{LETTER_TYPES.find((l) => l.key === x.letter_type)?.label}</span></button></li>)}
        </ul>
      </Card>
      {t && (
        <Card title="Edit template" action={<button className="btn btn-sm btn-ghost" onClick={restore}><RotateCcw size={14} /> Restore original</button>}>
          <Field label="Title"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Wording">
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={26} className="input mono" />
          </Field>
          <p className="muted small">
            Auto-filled: <code>{'{{staff_name}} {{ic_no}} {{position}} {{department}} {{join_date}} {{salary}} {{probation_months}} {{probation_end}} {{confirmation_date}} {{address}} {{salutation}} {{date}} {{ref_no}} {{company_name}} {{signatory_name}} {{signatory_title}}'}</code>.
            Any other <code>{'{{name}}'}</code> becomes an input box when you issue the letter. Use <code>**bold**</code>, and a line with <code>---</code> for a divider.
          </p>
          <div className="form-actions"><button className="btn btn-primary" onClick={save}>Save template</button></div>
        </Card>
      )}
    </div>
  )
}

function Team() {
  const toast = useToast()
  const [admins, setAdmins] = useState<{ id: string; email: string }[]>([])
  const [email, setEmail] = useState('')
  const load = () => db.list<{ id: string; email: string }>('admins').then(setAdmins).catch(() => {})
  useEffect(() => { load() }, [])
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await db.insert('admins', { email: email.trim().toLowerCase() }); setEmail(''); load(); toast('Added. Now create their login in Supabase.') } catch (err) { toast((err as Error).message, 'error') }
  }
  const del = async (id: string, em: string) => {
    if (admins.length <= 1) return toast('Keep at least one admin', 'error')
    if (!await askConfirm(`Remove ${em}? They will lose access immediately.`)) return
    await db.remove('admins', id)
    load()
  }
  return (
    <>
    <Card title="Who can access the dashboard">
      {db.mode === 'demo' && <p className="warn-text">Demo mode has no logins. Team access works once Supabase is connected.</p>}
      <p className="muted">Only emails on this list can open the dashboard. To let a colleague in, add their email here first. Then, in Supabase, open <em>Authentication → Users → Add user</em>, use the same email and give them a first password.</p>
      <ul className="team">
        {admins.map((a) => <li key={a.id}><Mail size={16} className="muted" /> <span className="grow">{a.email}</span><button className="icon-btn" onClick={() => del(a.id, a.email)} title="Remove"><Trash2 size={14} /></button></li>)}
      </ul>
      <form className="copy-row" onSubmit={add}>
        <Input type="email" required placeholder="colleague@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn-primary"><Plus size={16} /> Add admin</button>
      </form>
    </Card>
    {db.mode === 'supabase' && <Password />}
    </>
  )
}

function Password() {
  const toast = useToast()
  const [pw, setPw] = useState('')
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await db.changePassword(pw); setPw(''); toast('Password changed') } catch (err) { toast((err as Error).message, 'error') }
  }
  return (
    <Card title="Change your password">
      <form className="copy-row" onSubmit={save}>
        <Input type="password" required minLength={12} autoComplete="new-password" placeholder="At least 12 characters" aria-label="New password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn btn-primary">Change password</button>
      </form>
    </Card>
  )
}

function Reminders() {
  const { staff, changes, today, settings, reload } = useData()
  const toast = useToast()
  const download = useDownload()
  const [digest, setDigest] = useState(settings.digest_email)
  const exportICS = () => download('midor-hr-reminders.ics', buildICS(calendarEvents(staff, changes, today), `${settings.company_name} HR`), 'text/calendar')
  const conn = getConnection()
  const feedUrl = conn && settings.calendar_token ? `${conn.url.replace(/\/$/, '')}/functions/v1/calendar-feed?token=${settings.calendar_token}` : ''
  const newFeed = async () => {
    const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
    await db.saveSettings({ ...settings, calendar_token: token })
    await reload()
    toast('Feed link created')
  }
  const sendNow = async () => {
    try { await db.invoke('reminder-digest'); toast('Reminder email sent') } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <div className="grid-2">
      <Card title="Google Calendar">
        <p>Add birthdays (repeating yearly), work anniversaries, probation end dates, CP22/CP22A due dates and rate changes to your Google Calendar.</p>
        <ol className="steps">
          <li>Download the calendar file below.</li>
          <li>In Google Calendar on a computer: <strong>Settings → Import & export → Import</strong>, then choose the file and your calendar.</li>
          <li>Re-import after adding new staff. Events with the same ID are updated, not duplicated.</li>
        </ol>
        <button className="btn btn-primary" onClick={exportICS}><CalendarArrowDown size={16} /> Download calendar file (.ics)</button>
        <p className="muted small" style={{ marginTop: 12 }}>Each reminder on the dashboard also has a calendar button to add that single item.</p>
        {conn && (
          <>
            <hr />
            <p><strong>Auto-updating calendar (optional)</strong></p>
            <p className="muted small">After you deploy the <code>calendar-feed</code> function (see README), create a private feed link. In Google Calendar choose <em>Other calendars → + → From URL</em> and paste it. Google refreshes it every few hours.</p>
            {settings.calendar_token ? (
              <div className="copy-row">
                <Input readOnly value={feedUrl} onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={() => { navigator.clipboard.writeText(feedUrl); toast('Copied') }}>Copy</button>
              </div>
            ) : null}
            <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={newFeed}>{settings.calendar_token ? 'Replace feed link (old link stops working)' : 'Create feed link'}</button>
          </>
        )}
      </Card>
      {db.mode !== 'claude' && <Card title="Email reminders">
        <p>A weekly email listing everything due in the next 30 days: probation, birthdays, anniversaries, CP22/CP22A, rate changes and missing forms.</p>
        <Field label="Send reminder emails to" hint="Separate several emails with commas">
          <Input value={digest} onChange={(e) => setDigest(e.target.value)} placeholder="you@company.com" />
        </Field>
        <div className="row-gap">
          <button className="btn btn-primary" onClick={async () => { await db.saveSettings({ ...settings, digest_email: digest }); await reload(); toast('Saved') }}>Save</button>
          {db.mode === 'supabase' && <button className="btn" onClick={sendNow}><Mail size={16} /> Send test email now</button>}
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          {db.mode === 'demo' ? <Badge tone="amber">Needs Supabase</Badge> : null} The email is sent by the <code>reminder-digest</code> function. It needs a free Resend account; the one-time setup is in the README, section "Email reminders".
        </p>
      </Card>}
    </div>
  )
}

function Connection() {
  const toast = useToast()
  const { staff, changes, leave, docs, letters, templates, jds, review, checks, todos, settings } = useData()
  const download = useDownload()
  const conn = getConnection()
  const [url, setUrl] = useState(conn?.source === 'browser' ? conn.url : '')
  const [key, setKey] = useState(conn?.source === 'browser' ? conn.key : '')
  const connect = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url.trim())) return toast('URL should look like https://xxxx.supabase.co', 'error')
    saveConnection(url, key)
    location.reload()
  }
  const backup = () => download(`midor-hr-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exported_at: new Date().toISOString(), settings, staff, salary_changes: changes, leave_records: leave, staff_docs: docs, letters, letter_templates: templates, job_descriptions: jds, review_items: review, compliance_checks: checks, todos }, null, 2), 'application/json')

  if (db.mode === 'claude') return (
    <div className="grid-2">
      <Card title={<>Storage <Badge tone="green">Private</Badge></>}>
        <p>Staff records are kept in this page's own private database on claude.ai, not in the page's code. Only the owner, and anyone the owner invites as an Editor, can read or change them.</p>
        <p className="muted small">Files such as ICs and signed letters stay in the staff folder on the office PC. This page records only their names.</p>
      </Card>
      <Card title="Backup">
        <p>Download everything (staff, pay changes, leave, letters, job descriptions, settings) as one file. It contains personal data, so keep it somewhere safe.</p>
        <button className="btn" onClick={backup}><Download size={16} /> Download backup</button>
      </Card>
    </div>
  )

  return (
    <div className="grid-2">
      <Card title={<>Database <Badge tone={db.mode === 'demo' ? 'amber' : 'green'}>{db.mode === 'demo' ? 'Demo mode' : 'Supabase connected'}</Badge></>}>
        {db.mode === 'demo' ? (
          <>
            <p>You're using <strong>sample data stored in this browser</strong>. Nothing is shared, and clearing the browser erases it. Connect a free Supabase project to use it for real: secure login, file storage, and employment form links that work on new hires' phones.</p>
            <p className="muted small">Setup steps are in the README (about 10 minutes). Then paste your project URL and <em>anon public</em> key:</p>
          </>
        ) : (
          <p>Connected to <code>{conn?.url}</code>{conn?.source === 'env' ? ' (set at build time)' : ' (saved in this browser)'}.</p>
        )}
        {conn?.source !== 'env' && (
          <form onSubmit={connect} className="form-grid one">
            <Field label="Supabase project URL"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd1234.supabase.co" required /></Field>
            <Field label="Anon public key" hint="Settings → API in Supabase. This key is safe to use in the browser; your data is protected by login + the admin list."><Input value={key} onChange={(e) => setKey(e.target.value)} required /></Field>
            <div className="row-gap">
              <button className="btn btn-primary"><Database size={16} /> {db.mode === 'demo' ? 'Connect' : 'Update'}</button>
              {conn?.source === 'browser' && <button type="button" className="btn btn-ghost" onClick={() => { clearConnection(); location.reload() }}>Disconnect (back to demo)</button>}
            </div>
          </form>
        )}
      </Card>
      <Card title="Backup">
        <p>Download everything (staff, increments, leave, letters, settings) as a JSON file. Uploaded files stay in storage and aren't included.</p>
        <button className="btn" onClick={backup}><Download size={16} /> Download backup</button>
        {db.mode === 'demo' && <>
          <hr />
          <p className="muted small">Reset the demo to fresh sample data.</p>
          <button className="btn btn-danger" onClick={async () => { if (await askConfirm('Erase demo data and reload sample data?')) { resetDemo(); location.reload() } }}><RotateCcw size={16} /> Reset demo data</button>
        </>}
      </Card>
    </div>
  )
}
