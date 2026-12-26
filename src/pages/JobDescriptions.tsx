import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Briefcase, Check, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useData, useToast } from '../lib/store'
import { db } from '../lib/db'
import { askConfirm } from '../components/confirm'
import { Badge, Card, Empty, Field, Input, Modal, PageHead, Textarea } from '../components/ui'
import { jobDescriptionFor, staffStatus, type JobDescription } from '../../supabase/functions/_shared/hr.ts'

export function JDBadge({ jd }: { jd: JobDescription }) {
  if (jd.source_type === 'file') return <Badge tone="green">From file</Badge>
  return jd.reviewed ? <Badge tone="green">Reviewed</Badge> : <Badge tone="amber">Draft to review</Badge>
}

const lines = (t: string) => t.split('\n').map((l) => l.replace(/^[\s•*\-–]+/, '').trim()).filter(Boolean)

export function jdText(jd: JobDescription) {
  return [
    jd.title.toUpperCase(),
    jd.reports_to ? `Reports to: ${jd.reports_to}` : '',
    jd.summary || '',
    'KEY RESPONSIBILITIES', ...jd.responsibilities.map((r) => `- ${r}`),
    ...(jd.requirements?.length ? ['QUALIFICATIONS & SKILLS', ...jd.requirements.map((r) => `- ${r}`)] : []),
  ].filter(Boolean).join('\n')
}

export function JDBody({ jd }: { jd: JobDescription }) {
  return (
    <div className="jd-body">
      {jd.summary && <p>{jd.summary}</p>}
      <h3>Key responsibilities</h3>
      <ul>{jd.responsibilities.map((r, i) => <li key={i}>{r}</li>)}</ul>
      {!!jd.requirements?.length && <><h3>Qualifications and skills</h3><ul>{jd.requirements.map((r, i) => <li key={i}>{r}</li>)}</ul></>}
      {jd.source && <p className="muted small" style={{ marginTop: 16 }}>{jd.source_type === 'file' ? 'Taken from' : 'Basis'}: {jd.source}</p>}
    </div>
  )
}

export default function JobDescriptions() {
  const { jds, staff, changes, today, reload } = useData()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<'all' | 'file' | 'draft'>('all')
  const [edit, setEdit] = useState<JobDescription | 'new' | null>(null)

  const sorted = [...jds].sort((a, b) => (a.department || '').localeCompare(b.department || '') || a.title.localeCompare(b.title))
  const shown = sorted.filter((j) => (only === 'all' || (only === 'draft' ? j.source_type === 'draft' && !j.reviewed : j.source_type === 'file')) && `${j.title} ${j.department || ''}`.toLowerCase().includes(q.toLowerCase()))
  const sel = shown.find((j) => j.id === params.get('role')) || shown[0]
  const holders = sel ? staff.filter((s) => staffStatus(s, today) !== 'left' && jobDescriptionFor(s, jds, changes, today)?.id === sel.id) : []
  const drafts = jds.filter((j) => j.source_type === 'draft' && !j.reviewed).length

  const approve = async (j: JobDescription) => {
    try { await db.update<JobDescription>('job_descriptions', j.id, { reviewed: true }); await reload(); toast('Marked as reviewed') } catch (e) { toast((e as Error).message, 'error') }
  }
  const del = async (j: JobDescription) => {
    if (!await askConfirm(`Delete the ${j.title} job description?`, 'Delete')) return
    try { await db.remove('job_descriptions', j.id); await reload() } catch (e) { toast((e as Error).message, 'error') }
  }
  const copy = async (j: JobDescription) => {
    try { await navigator.clipboard.writeText(jdText(j)); toast('Copied') } catch { toast('Copying is blocked here. Select the text instead.', 'error') }
  }

  return (
    <>
      <PageHead title="Job descriptions" sub={drafts ? `${jds.length} roles · ${drafts} drafts waiting for review` : `${jds.length} roles`} actions={<button className="btn btn-primary" onClick={() => setEdit('new')}><Plus size={16} /> Add role</button>} />
      <div className="jd-layout">
        <Card>
          <div className="form-grid one" style={{ marginBottom: 10 }}>
            <Input placeholder="Find a role…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a role" />
            <select className="input" value={only} onChange={(e) => setOnly(e.target.value as typeof only)} aria-label="Show">
              <option value="all">All roles</option><option value="file">From company files</option><option value="draft">Drafts to review</option>
            </select>
          </div>
          {!shown.length ? <Empty icon={<Briefcase size={26} />} title="No roles here" /> : (
            <ul className="jd-list">
              {shown.map((j) => (
                <li key={j.id}><button className={`jd-item ${j.id === sel?.id ? 'on' : ''}`} onClick={() => setParams({ role: j.id }, { replace: true })}>
                  <strong>{j.title}</strong>
                  <span className="muted small">{j.department || 'No department'} <JDBadge jd={j} /></span>
                </button></li>
              ))}
            </ul>
          )}
        </Card>
        {sel && (
          <Card title={<>{sel.title} <JDBadge jd={sel} /></>} action={<div className="row-gap">
            {sel.source_type === 'draft' && !sel.reviewed && <button className="btn btn-sm btn-primary" onClick={() => approve(sel)}><Check size={14} /> Mark reviewed</button>}
            <button className="btn btn-sm" onClick={() => copy(sel)}><Copy size={14} /> Copy</button>
            <button className="btn btn-sm" onClick={() => setEdit(sel)}><Pencil size={14} /> Edit</button>
            <button className="icon-btn" onClick={() => del(sel)} title="Delete"><Trash2 size={14} /></button>
          </div>}>
            <p className="muted small" style={{ marginTop: 0 }}>{[sel.department, sel.reports_to && `Reports to ${sel.reports_to}`].filter(Boolean).join(' · ')}</p>
            <JDBody jd={sel} />
            <h3 style={{ margin: '18px 0 8px' }}>Who holds this role ({holders.length})</h3>
            {holders.length ? <div className="people-chips">{holders.map((s) => <Link key={s.id} to={`/staff/${s.id}?tab=job`}>{s.full_name}</Link>)}</div> : <p className="muted small">Nobody at the moment.</p>}
          </Card>
        )}
      </div>
      {edit && <JDModal jd={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  )
}

export function JDModal({ jd, onClose, onSaved }: { jd?: JobDescription; onClose: () => void; onSaved?: (j: JobDescription) => Promise<void> }) {
  const { staff, reload } = useData()
  const toast = useToast()
  const [f, setF] = useState({ title: '', department: '', reports_to: '', summary: '', responsibilities: '', requirements: '' })
  useEffect(() => {
    if (jd) setF({ title: jd.title, department: jd.department || '', reports_to: jd.reports_to || '', summary: jd.summary || '', responsibilities: jd.responsibilities.join('\n'), requirements: (jd.requirements || []).join('\n') })
  }, [jd?.id]) // eslint-disable-line
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const depts = Array.from(new Set(staff.map((s) => s.department).filter(Boolean))) as string[]
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const row = { title: f.title.trim(), department: f.department.trim() || null, reports_to: f.reports_to.trim() || null, summary: f.summary.trim() || null, responsibilities: lines(f.responsibilities), requirements: lines(f.requirements) }
    try {
      const saved = jd
        // Edited wording is no longer word for word what the file says.
        ? await db.update<JobDescription>('job_descriptions', jd.id, { ...row, reviewed: true, ...(jd.source_type === 'file' ? { source_type: 'draft', source: `${jd.source || 'Company file'}, edited here` } : {}) })
        : await db.insert<JobDescription>('job_descriptions', { ...row, source_type: 'draft', source: 'Written here', reviewed: true })
      await onSaved?.(saved)
      await reload()
      toast('Job description saved')
      onClose()
    } catch (err) { toast((err as Error).message, 'error') }
  }
  return (
    <Modal wide title={jd ? `Edit ${jd.title}` : 'Add role'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" form="jdform">Save</button></>}>
      <form id="jdform" className="form-grid" onSubmit={save}>
        <Field label="Job title *" hint="Staff whose current position matches this title get it automatically"><Input required value={f.title} onChange={set('title')} /></Field>
        <Field label="Department"><Input list="jd-depts" value={f.department} onChange={set('department')} /><datalist id="jd-depts">{depts.map((d) => <option key={d} value={d} />)}</datalist></Field>
        <Field label="Reports to" wide><Input value={f.reports_to} onChange={set('reports_to')} /></Field>
        <Field label="Summary" wide><Textarea rows={2} value={f.summary} onChange={set('summary')} /></Field>
        <Field label="Responsibilities, one per line *" wide><Textarea required rows={10} value={f.responsibilities} onChange={set('responsibilities')} /></Field>
        <Field label="Qualifications and skills, one per line" wide><Textarea rows={5} value={f.requirements} onChange={set('requirements')} /></Field>
      </form>
    </Modal>
  )
}
