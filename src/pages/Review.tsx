import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Plus } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { Card, Empty, Field, Input, PageHead, Select, Tabs } from '../components/ui'
import type { ReviewItem } from '../../supabase/functions/_shared/hr.ts'

export function ReviewRow({ item, showName }: { item: ReviewItem; showName?: boolean }) {
  const { staff, reload } = useData()
  const toast = useToast()
  const [answer, setAnswer] = useState(item.answer || '')
  const s = staff.find((x) => x.id === item.staff_id)
  const save = async (patch: Partial<ReviewItem>) => {
    try { await db.update<ReviewItem>('review_items', item.id, patch); await reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  return (
    <li className={item.done ? 'done' : ''}>
      <input type="checkbox" checked={item.done} onChange={(e) => save({ done: e.target.checked, answer: answer || null })} aria-label={`Settled: ${item.question}`} />
      <div className="grow">
        {showName && s && <Link to={`/staff/${s.id}`} className="small"><strong>{s.full_name}</strong></Link>}
        <div className="rq">{item.question}</div>
        {item.detail && <div className="muted small">{item.detail}</div>}
        {!item.done && <Input style={{ marginTop: 6 }} placeholder="Your answer (optional)" value={answer} onChange={(e) => setAnswer(e.target.value)} onBlur={() => answer !== (item.answer || '') && save({ answer: answer || null })} />}
        {item.done && item.answer && <div className="small">Answer: {item.answer}</div>}
      </div>
    </li>
  )
}

export default function Review() {
  const { review, staff, reload } = useData()
  const toast = useToast()
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [f, setF] = useState({ staff_id: '', question: '' })
  const open = review.filter((r) => !r.done), done = review.filter((r) => r.done)
  const list = tab === 'open' ? open : done
  const general = list.filter((r) => !r.staff_id)
  const people = staff.filter((s) => list.some((r) => r.staff_id === s.id)).sort((a, b) => Number(!!b.status_unclear) - Number(!!a.status_unclear) || a.full_name.localeCompare(b.full_name))
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    try { await db.insert<ReviewItem>('review_items', { staff_id: f.staff_id || null, question: f.question.trim(), done: false }); setF({ staff_id: '', question: '' }); await reload() } catch (err) { toast((err as Error).message, 'error') }
  }
  return (
    <>
      <PageHead title="To confirm" sub="Things the staff records don't settle. Tick each one off once you've checked it and updated the profile." />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'open', label: `Open (${open.length})` }, { key: 'done', label: `Settled (${done.length})` }]} />
      <div className="tab-body">
        {!list.length && <Card><Empty icon={<CheckCircle2 size={28} />} title={tab === 'open' ? 'Nothing left to confirm' : 'Nothing settled yet'} /></Card>}
        {!!general.length && <Card title="Whole company"><ul className="review-list">{general.map((r) => <ReviewRow key={r.id} item={r} />)}</ul></Card>}
        {people.map((s) => (
          <Card key={s.id} title={<Link to={`/staff/${s.id}`}>{s.full_name}</Link>} action={<span className="muted small">{s.department}</span>}>
            <ul className="review-list">{list.filter((r) => r.staff_id === s.id).map((r) => <ReviewRow key={r.id} item={r} />)}</ul>
          </Card>
        ))}
        {tab === 'open' && (
          <Card title="Add something to check">
            <form className="form-grid" onSubmit={add}>
              <Field label="About"><Select value={f.staff_id} onChange={(e) => setF({ ...f, staff_id: e.target.value })}><option value="">Whole company</option>{[...staff].sort((a, b) => a.full_name.localeCompare(b.full_name)).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
              <Field label="What needs checking"><Input required value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
              <div><button className="btn"><Plus size={16} /> Add</button></div>
            </form>
          </Card>
        )}
      </div>
    </>
  )
}
