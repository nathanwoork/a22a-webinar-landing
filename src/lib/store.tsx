import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db, DEFAULT_SETTINGS, type LetterTemplate, type Settings } from './db'
import { saveFile } from './browser'
import { DEFAULT_TEMPLATES } from './templates'
import type { ComplianceCheck } from './compliance'
import type { OwnTodo } from './todos'
import { answeredByRecord, todayISO, type JobDescription, type ReviewItem, type Letter, type LeaveRecord, type SalaryChange, type Staff, type StaffDoc } from '../../supabase/functions/_shared/hr.ts'

interface Data {
  loading: boolean
  error: string | null
  today: string
  staff: Staff[]
  changes: SalaryChange[]
  leave: LeaveRecord[]
  docs: StaffDoc[]
  letters: Letter[]
  templates: LetterTemplate[]
  jds: JobDescription[]
  review: ReviewItem[]
  checks: ComplianceCheck[]
  todos: OwnTodo[]
  settings: Settings
  reload: () => Promise<void>
}

/** Closes questions that the staff record already answers. */
function settle(review: ReviewItem[], staff: Staff[]) {
  const byId = new Map(staff.map((s) => [s.id, s]))
  return review.map((r) => (!r.done && answeredByRecord(r, byId.get(r.staff_id || '')) ? { ...r, done: true, answer: r.answer || 'Filled in on the staff record.' } : r))
}

const Ctx = createContext<Data | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<Data, 'reload' | 'today'>>({
    loading: true, error: null, staff: [], changes: [], leave: [], docs: [], letters: [], templates: [], jds: [], review: [], checks: [], todos: [], settings: DEFAULT_SETTINGS,
  })

  const [today, setToday] = useState(todayISO)

  const load = useCallback(async (quiet: boolean) => {
    try {
      const [staff, changes, leave, docs, letters, templates, jds, review, checks, todos, settings] = await Promise.all([
        db.list<Staff>('staff'),
        db.list<SalaryChange>('salary_changes'),
        db.list<LeaveRecord>('leave_records'),
        db.list<StaffDoc>('staff_docs'),
        db.list<Letter>('letters'),
        db.list<LetterTemplate>('letter_templates'),
        db.list<JobDescription>('job_descriptions'),
        db.list<ReviewItem>('review_items'),
        // Older databases don't have this table until schema.sql is run again.
        db.list<ComplianceCheck>('compliance_checks').catch((e) => { if (db.mode === 'supabase') return []; throw e }),
        db.list<OwnTodo>('todos').catch((e) => { if (db.mode === 'supabase') return []; throw e }),
        db.getSettings(),
      ])
      // First run on a fresh database: seed the default letter templates.
      let tpl = templates
      if (!tpl.length && db.mode === 'claude') tpl = DEFAULT_TEMPLATES.map((t) => ({ ...t, id: t.letter_type }))
      else if (!tpl.length) tpl = await Promise.all(DEFAULT_TEMPLATES.map((t) => db.insert<LetterTemplate>('letter_templates', t)))
      setState({ loading: false, error: null, staff: staff.map((s) => ({ ...s, join_date: s.join_date || '' })), changes, leave, docs, letters, templates: tpl, jds, review: settle(review, staff), checks, todos, settings })
    } catch (e) {
      // A failed background refresh must not replace the page someone is working on.
      if (quiet) return
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }))
    }
  }, [])

  const reload = useCallback(() => load(false), [load])

  useEffect(() => { reload(); return db.subscribe?.(reload) }, [reload])

  // A page left open moves on to the next day by itself, and picks up what colleagues saved.
  useEffect(() => {
    let last = Date.now()
    const refresh = () => {
      setToday(todayISO())
      if (document.hidden || Date.now() - last < 60_000) return
      last = Date.now()
      load(true)
    }
    const timer = setInterval(refresh, 5 * 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [load])

  const value = useMemo(() => ({ ...state, reload, today }), [state, reload, today])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useData() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData outside DataProvider')
  return v
}

// ---------- Toasts ----------

type Toast = { id: number; text: string; kind: 'ok' | 'error' }
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'error') => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

/** Saves a generated file and says so when it can't. */
export function useDownload() {
  const toast = useToast()
  return async (name: string, content: string, type?: string) => {
    if (!await saveFile(name, content, type)) toast('The file was not saved.', 'error')
  }
}
