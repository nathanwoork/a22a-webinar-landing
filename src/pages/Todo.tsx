import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, CheckCircle2, CircleDot, Pencil, Plus } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { SOURCE_LABEL, useTodos, type OwnTodo, type TodoItem, type TodoSource } from '../lib/todos'
import { Card, Empty, Field, Input, Modal, PageHead, Select, Tabs, Textarea } from '../components/ui'
import { ASK_LABEL, diffDays, fmtDate, hasDetail, type AskField, type ReviewItem, type Staff } from '../../supabase/functions/_shared/hr.ts'

/** Only web addresses are kept, so a saved link can never run code. */
const webLink = (v: string) => {
  const t = v.trim()
  if (!t) return null
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch { return undefined }
}

/** Fills in the staff detail a question asks for, right in the list. */
function DetailInput({ s, k }: { s: Staff; k: AskField }) {
  const { reload } = useData()
  const toast = useToast()
  const [v, setV] = useState(hasDetail(s, k) ? String(s[k]) : '')
  const save = async () => {
    const next = v.trim()
    if (!next || next === s[k]) return
    try { await db.update<Staff>('staff', s.id, { [k]: next }); await reload(); toast('Saved to the staff record') } catch (e) { toast((e as Error).message, 'error') }
  }
  return <Field label={ASK_LABEL[k]}><Input className="input input-sm" type={k === 'position' ? 'text' : 'date'} value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></Field>
}

export function TodoRow({ t, onProfile }: { t: TodoItem; onProfile?: boolean }) {
  const { staff, today, reload } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [answer, setAnswer] = useState(t.ask?.answer || '')
  const about = staff.find((s) => s.id === t.staff_id)
  const person = !onProfile && staff.find((s) => s.id === t.staff_id)
  const named = !!person && !t.title.includes(person.preferred_name || person.full_name)
  const days = t.due ? diffDays(today, t.due) : null
  const tick = async (done: boolean) => {
    setBusy(true)
    try {
      if (t.ask) await db.update<ReviewItem>('review_items', t.ask.id, { done, done_on: done ? today : null, answer: answer.trim() || null })
      else await t.tick!(done)
      await reload()
    } catch (e) { toast((e as Error).message, 'error') } finally { setBusy(false) }
  }
  const keepAnswer = async () => {
    if (!t.ask || answer.trim() === (t.ask.answer || '')) return
    try { await db.update<ReviewItem>('review_items', t.ask.id, { answer: answer.trim() || null }); await reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  const url = t.own?.url ? webLink(t.own.url) : null
  return (
    <li className={t.done ? 'done' : ''}>
      {t.tick
        ? <input type="checkbox" checked={t.done} disabled={busy} onChange={(e) => tick(e.target.checked)} aria-label={`Done: ${t.title}`} />
        : <span className="todo-auto" title="Clears by itself once the record is updated"><CircleDot size={17} /></span>}
      <div className="grow">
        <div className="rq">{t.title}</div>
        {t.detail && <div className="muted small pre">{t.detail}</div>}
        {t.ask?.fields?.length && about && !t.done ? <div className="todo-fields">{t.ask.fields.map((k) => <DetailInput key={k} s={about} k={k} />)}</div> : null}
        {t.ask && !t.done && !t.ask.fields?.length && <Input className="input input-sm todo-answer" placeholder="Type the answer, then tick it off" aria-label={`Answer: ${t.title}`} value={answer} onChange={(e) => setAnswer(e.target.value)} onBlur={keepAnswer} />}
        <div className="todo-links small">
          <span className="muted">{SOURCE_LABEL[t.source]}</span>
          {named && <Link to={`/staff/${t.staff_id}`}>{person ? person.full_name : ''}</Link>}
          {t.to && !(onProfile && t.to === `/staff/${t.staff_id}`) && !(named && t.to === `/staff/${t.staff_id}`) && <Link to={t.to}>{t.toLabel}</Link>}
          {url && <a href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')} <ArrowUpRight size={13} /></a>}
          {t.own && <button className="link small" onClick={() => setEdit(true)}><Pencil size={12} /> Edit</button>}
        </div>
      </div>
      <div className="when small">
        {t.done ? t.done_on && <span className="muted">Done {fmtDate(t.done_on)}</span> : days !== null && <>
          <div>{fmtDate(t.due)}</div>
          <div className={days < 0 ? 'warn-text' : 'muted'}>{days < 0 ? `${-days} day${days === -1 ? '' : 's'} ago` : days === 0 ? 'Today' : `in ${days} day${days === 1 ? '' : 's'}`}</div>
        </>}
      </div>
      {edit && <TodoModal todo={t.own} onClose={() => setEdit(false)} />}
    </li>
  )
}

export function TodoModal({ todo, staffId, onClose }: { todo?: OwnTodo; staffId?: string; onClose: () => void }) {
  const { staff, reload } = useData()
  const toast = useToast()
  const [f, setF] = useState({ title: todo?.title || '', detail: todo?.detail || '', due: todo?.due || '', staff_id: todo?.staff_id || staffId || '', url: todo?.url || '' })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value })
  const run = async (job: () => Promise<unknown>, said: string) => {
    try { await job(); await reload(); toast(said); onClose() } catch (e) { toast((e as Error).message, 'error') }
  }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const url = webLink(f.url)
    if (url === undefined) return toast('The link should be a web address, such as https://drive.google.com/…', 'error')
    const row = { title: f.title.trim(), detail: f.detail.trim() || null, due: f.due || null, staff_id: f.staff_id || null, url }
    if (!row.title) return
    run(() => (todo ? db.update<OwnTodo>('todos', todo.id, row) : db.insert<OwnTodo>('todos', { ...row, done: false, done_on: null })), todo ? 'To-do saved' : 'To-do added')
  }
  return (
    <Modal title={todo ? 'Edit to-do' : 'Add to-do'} onClose={onClose} footer={<>
      {todo && <button className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={() => run(() => db.remove('todos', todo.id), 'To-do deleted')}>Delete</button>}
      <button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="todoform">Save</button>
    </>}>
      <form id="todoform" className="form-grid" onSubmit={save}>
        <Field label="What needs doing *" wide><Input required autoFocus value={f.title} onChange={set('title')} /></Field>
        <Field label="Due date" hint="Shows on the home page as it gets close"><Input type="date" value={f.due} onChange={set('due')} /></Field>
        <Field label="About" hint="Also shows on their profile"><Select value={f.staff_id} onChange={set('staff_id')}><option value="">Nobody in particular</option>{[...staff].sort((a, b) => a.full_name.localeCompare(b.full_name)).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
        <Field label="Link" hint="A file, folder or website that goes with it" wide><Input inputMode="url" placeholder="https://" value={f.url} onChange={set('url')} /></Field>
        <Field label="Notes" wide><Textarea value={f.detail} onChange={set('detail')} /></Field>
      </form>
    </Modal>
  )
}

function Group({ title, list }: { title: string; list: TodoItem[] }) {
  const [all, setAll] = useState(false)
  if (!list.length) return null
  return (
    <Card title={`${title} (${list.length})`}>
      <ul className="review-list">{(all ? list : list.slice(0, 10)).map((t) => <TodoRow key={t.id} t={t} />)}</ul>
      {list.length > 10 && <button className="link small" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </Card>
  )
}

export default function Todo() {
  const { items, today } = useTodos()
  const [params, setParams] = useSearchParams()
  const { staff } = useData()
  const names = new Map(staff.map((s) => [s.id, s.full_name]))
  const [find, setFind] = useState('')
  const [add, setAdd] = useState(false)
  const show = (params.get('show') || 'all') as TodoSource | 'all'
  const view = params.get('view') === 'done' ? 'done' : 'open'
  const go = (patch: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...patch }, { replace: true })
  useEffect(() => { if (params.get('add')) { setAdd(true); params.delete('add'); setParams(params, { replace: true }) } }, [params]) // eslint-disable-line

  const open = items.filter((t) => !t.done), done = items.filter((t) => t.done)
  const pool = view === 'open' ? open : done
  const q = find.trim().toLowerCase()
  const list = pool.filter((t) => (show === 'all' || t.source === show) && (!q || `${t.title} ${t.detail || ''} ${names.get(t.staff_id || '') || ''}`.toLowerCase().includes(q)))
  // Questions read best person by person, starting with people who may have left.
  const people = staff.filter((s) => list.some((t) => t.staff_id === s.id)).sort((a, b) => Number(!!b.status_unclear) - Number(!!a.status_unclear) || a.full_name.localeCompare(b.full_name))
  const days = (t: TodoItem) => (t.due ? diffDays(today, t.due) : null)
  const within = (a: number, b: number) => list.filter((t) => { const d = days(t); return d !== null && d >= a && d <= b })
  const undated = list.filter((t) => !t.due)

  return (
    <>
      <PageHead title="To-do" sub="Everything still open, in one list: tasks, legal dates and details to confirm. A tick here also updates the record it belongs to."
        actions={<button className="btn btn-primary" onClick={() => setAdd(true)}><Plus size={16} /> Add to-do</button>} />
      <Tabs value={view} onChange={(v) => go({ view: v })} tabs={[{ key: 'open', label: `Open (${open.length})` }, { key: 'done', label: `Done (${done.length})` }]} />
      <div className="tab-body">
        <div className="chips">
          {(['all', ...Object.keys(SOURCE_LABEL)] as (TodoSource | 'all')[]).map((k) => (
            <button key={k} className={`chip ${show === k ? 'on' : ''}`} aria-pressed={show === k} onClick={() => go({ show: k })}>
              {k === 'all' ? 'All' : SOURCE_LABEL[k]} {k === 'all' ? pool.length : pool.filter((t) => t.source === k).length}
            </button>
          ))}
        </div>
        <Input className="input input-sm todo-find" type="search" placeholder="Find a person or task in this list" aria-label="Find in this list" value={find} onChange={(e) => setFind(e.target.value)} />
        {!list.length && <Card><Empty icon={<CheckCircle2 size={28} />} title={q ? 'No match' : view === 'open' ? 'Nothing open here' : 'Nothing ticked yet'}>{show === 'own' && view === 'open' && 'Add a to-do and it will show here.'}</Empty></Card>}
        {view === 'done' ? <Group key={show} title="Done" list={[...list].sort((a, b) => (b.done_on || '').localeCompare(a.done_on || ''))} /> : show === 'question' ? <div>
          <Group title="Whole company" list={list.filter((t) => !t.staff_id)} />
          {people.map((s) => <Group key={s.id} title={s.full_name} list={list.filter((t) => t.staff_id === s.id)} />)}
        </div> : <div key={show}>
          <Group title="Date passed" list={within(-99999, -1)} />
          <Group title="Next 7 days" list={within(0, 7)} />
          <Group title="Later" list={within(8, 99999)} />
          {(Object.keys(SOURCE_LABEL) as TodoSource[]).map((k) => <Group key={k} title={`No date: ${SOURCE_LABEL[k].toLowerCase()}`} list={undated.filter((t) => t.source === k)} />)}
        </div>}
      </div>
      {add && <TodoModal onClose={() => setAdd(false)} />}
    </>
  )
}
