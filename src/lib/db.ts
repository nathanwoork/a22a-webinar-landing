import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js'
import { demoData } from './demo'
import { DEFAULT_TEMPLATES } from './templates'
import { claudeDB, claudeUse } from './claudeDb'
import { DEFAULT_HOLIDAYS, type WorkWeek } from './workweek'

export type Table = 'staff' | 'salary_changes' | 'leave_records' | 'staff_docs' | 'letters' | 'letter_templates' | 'admins' | 'job_descriptions' | 'review_items' | 'compliance_checks' | 'todos'

export interface Settings {
  company_name: string
  company_reg: string
  company_address: string
  company_phone: string
  company_email: string
  signatory_name: string
  signatory_title: string
  default_probation: number
  digest_email: string
  work_week: WorkWeek
  /** Comma-separated departments that work Monday to Saturday. */
  six_day_departments: string
  /** One "YYYY-MM-DD name" per line. */
  holidays: string
  /** First year with all leave recorded here. Balances for earlier years need the days taken typed in. */
  leave_start_year: number
  /** Unused annual leave: usable for one more year, until 31 March, or not at all. */
  leave_carry: 'year' | 'march' | 'none'
  /** Emergency leave comes out of the annual leave balance. */
  emergency_uses_annual: boolean
  calendar_token?: string
}

export const DEFAULT_SETTINGS: Settings = {
  company_name: 'Midor Sdn. Bhd.',
  company_reg: '',
  company_address: '',
  company_phone: '',
  company_email: '',
  signatory_name: '',
  signatory_title: 'Human Resources',
  default_probation: 3,
  digest_email: '',
  work_week: '5',
  six_day_departments: '',
  holidays: DEFAULT_HOLIDAYS,
  leave_start_year: 2027,
  leave_carry: 'year',
  emergency_uses_annual: false,
}

export interface LetterTemplate { id: string; letter_type: string; name: string; body: string }

export interface PublicFormInfo { full_name: string; position: string; join_date: string; company_name: string; submitted: boolean }

// Browser storage that falls back to memory where localStorage is blocked (private mode, sandboxed previews).
const mem: Record<string, string> = {}
const store = {
  getItem(k: string) { try { return localStorage.getItem(k) } catch { return mem[k] ?? null } },
  setItem(k: string, v: string) {
    try { localStorage.setItem(k, v) } catch (e) {
      if (e instanceof DOMException && /quota/i.test(e.name)) throw e
      mem[k] = v
    }
  },
  removeItem(k: string) { try { localStorage.removeItem(k) } catch { /* ignore */ } delete mem[k] },
}

// ---------- Connection config ----------
// Order: build-time env vars → values saved in this browser (Settings → Connection) → demo mode.

const LS_CONN = 'midor.connection'

/** Only the anon/publishable key may ever travel in a link. */
export function isPublicKey(key: string) {
  if (/^sb_publishable_/.test(key)) return true
  try {
    const part = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))).role === 'anon'
  } catch { return false }
}

export function getConnection(): { url: string; key: string; source: 'env' | 'browser' | 'link' } | null {
  // A site built for one database never lets a link point it at another.
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key) return { url, key, source: 'env' }
  // An employment-form link can carry the project address, so it opens on a new hire's phone.
  try {
    const m = location.hash.match(/^#\/form\/[^?]+\?(?:.*&)?c=([^&]+)/)
    const c = m && JSON.parse(atob(decodeURIComponent(m[1])))
    if (c?.u && c?.k && isPublicKey(c.k)) return { url: c.u, key: c.k, source: 'link' }
  } catch { /* ignore */ }
  try {
    const saved = JSON.parse(store.getItem(LS_CONN) || 'null')
    if (saved?.url && saved?.key) return { ...saved, source: 'browser' }
  } catch { /* ignore */ }
  return null
}

export function saveConnection(url: string, key: string) {
  store.setItem(LS_CONN, JSON.stringify({ url: url.trim(), key: key.trim() }))
}

export function clearConnection() {
  store.removeItem(LS_CONN)
}

// ---------- Interface ----------

export interface DB {
  mode: 'demo' | 'supabase' | 'claude'
  list<T>(table: Table, eq?: Record<string, unknown>): Promise<T[]>
  get<T>(table: Table, id: string): Promise<T | null>
  insert<T>(table: Table, row: Partial<T>): Promise<T>
  update<T>(table: Table, id: string, patch: Partial<T>): Promise<T>
  remove(table: Table, id: string): Promise<void>
  getSettings(): Promise<Settings>
  saveSettings(s: Settings): Promise<void>
  /** Calls back when rows change in another tab or device. */
  subscribe?(cb: () => void): () => void
  upload(path: string, file: File): Promise<string>
  fileUrl(path: string): Promise<string>
  removeFile(path: string): Promise<void>
  invoke(fn: string): Promise<void>
  getPublicForm(token: string): Promise<PublicFormInfo | null>
  submitPublicForm(token: string, data: Record<string, string>, files: { doc_type: string; file: File }[]): Promise<void>
  // auth
  session(): Promise<Session | null>
  onAuth(cb: (s: Session | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<void>
  resetPassword(email: string): Promise<void>
  /** For the person signed in. */
  changePassword(password: string): Promise<void>
  signOut(): Promise<void>
  isAdmin(): Promise<boolean>
}

const uid = () => crypto.randomUUID()
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, '_').slice(-80)
export const storagePath = (folder: string, file: File) => `${folder}/${Date.now()}-${safeName(file.name)}`

// ---------- Supabase ----------

function supabaseDB(url: string, key: string): DB {
  const sb: SupabaseClient = createClient(url, key)
  const BUCKET = 'staff-files'
  const check = <T>(r: { data: T; error: { message: string } | null }) => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  return {
    mode: 'supabase',
    async list(table, eq) {
      // The server sends at most 1,000 rows at a time.
      const out: unknown[] = []
      for (let from = 0; ; from += 1000) {
        let q = sb.from(table).select('*')
        for (const [k, v] of Object.entries(eq || {})) q = q.eq(k, v as string)
        const page = check(await q.order('created_at', { ascending: true }).order('id').range(from, from + 999)) as unknown[]
        out.push(...page)
        if (page.length < 1000) return out as never
      }
    },
    async get(table, id) {
      return check(await sb.from(table).select('*').eq('id', id).maybeSingle()) as never
    },
    async insert(table, row) {
      return check(await sb.from(table).insert(row as object).select().single()) as never
    },
    async update(table, id, patch) {
      return check(await sb.from(table).update(patch as object).eq('id', id).select().single()) as never
    },
    async remove(table, id) {
      check(await sb.from(table).delete().eq('id', id))
    },
    async getSettings() {
      const r = check(await sb.from('settings').select('data').eq('id', 1).maybeSingle()) as { data: Settings } | null
      return { ...DEFAULT_SETTINGS, ...(r?.data || {}) }
    },
    async saveSettings(s) {
      check(await sb.from('settings').upsert({ id: 1, data: s }))
    },
    async upload(path, file) {
      check(await sb.storage.from(BUCKET).upload(path, file, { upsert: false }))
      return path
    },
    async fileUrl(path) {
      const r = check(await sb.storage.from(BUCKET).createSignedUrl(path, 600))
      return r?.signedUrl || ""
    },
    async removeFile(path) {
      check(await sb.storage.from(BUCKET).remove([path]))
    },
    async invoke(fn) {
      const { error } = await sb.functions.invoke(fn, { body: {} })
      if (error) throw new Error(`${error.message}. Is the ${fn} function deployed? See README.`)
    },
    async getPublicForm(token) {
      const r = check(await sb.rpc('get_employment_form', { p_token: token })) as PublicFormInfo[] | PublicFormInfo | null
      const row = Array.isArray(r) ? r[0] : r
      return row || null
    },
    async submitPublicForm(token, data, files) {
      const uploaded: { doc_type: string; file_name: string; file_path: string }[] = []
      for (const f of files) {
        const path = storagePath(`intake/${token}`, f.file)
        check(await sb.storage.from(BUCKET).upload(path, f.file))
        uploaded.push({ doc_type: f.doc_type, file_name: f.file.name, file_path: path })
      }
      check(await sb.rpc('submit_employment_form', { p_token: token, p_data: data, p_files: uploaded }))
    },
    async session() {
      return (await sb.auth.getSession()).data.session
    },
    onAuth(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(s))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message)
    },
    async signUp(email, password) {
      const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
      if (error) throw new Error(error.message)
    },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })
      if (error) throw new Error(error.message)
    },
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw new Error(error.message)
    },
    async signOut() {
      await sb.auth.signOut()
    },
    async isAdmin() {
      const r = await sb.rpc('is_admin')
      return r.data === true
    },
  }
}

// ---------- Demo (browser storage) ----------

const LS_DATA = 'midor.demo.v1'
type Store = Record<string, Record<string, unknown>[]> & { __settings?: unknown; __files?: unknown }

function demoDB(): DB {
  const load = (): Store => {
    try {
      const s = JSON.parse(store.getItem(LS_DATA) || 'null')
      if (s) return s
    } catch { /* ignore */ }
    const fresh = { ...demoData(), letter_templates: DEFAULT_TEMPLATES.map((t) => ({ ...t, id: uid(), created_at: new Date().toISOString() })) } as unknown as Store
    store.setItem(LS_DATA, JSON.stringify(fresh))
    return fresh
  }
  const save = (s: Store) => {
    try {
      store.setItem(LS_DATA, JSON.stringify(s))
    } catch {
      throw new Error('Browser storage is full. In demo mode, files are kept in the browser — connect Supabase for real use.')
    }
  }
  const rows = (s: Store, t: string) => (s[t] ||= [])
  const files = (s: Store) => ((s.__files as Record<string, string>) ||= {})
  const delay = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 30))

  return {
    mode: 'demo',
    async list(table, eq) {
      const s = load()
      return delay(rows(s, table).filter((r) => Object.entries(eq || {}).every(([k, v]) => r[k] === v)) as never)
    },
    async get(table, id) {
      return delay((rows(load(), table).find((r) => r.id === id) as never) || null)
    },
    async insert(table, row) {
      const s = load()
      const r = { id: uid(), created_at: new Date().toISOString(), ...(row as object) }
      rows(s, table).push(r)
      save(s)
      return delay(r as never)
    },
    async update(table, id, patch) {
      const s = load()
      const list = rows(s, table)
      const i = list.findIndex((r) => r.id === id)
      if (i < 0) throw new Error('Not found')
      list[i] = { ...list[i], ...(patch as object) }
      save(s)
      return delay(list[i] as never)
    },
    async remove(table, id) {
      const s = load()
      s[table] = rows(s, table).filter((r) => r.id !== id)
      save(s)
    },
    async getSettings() {
      return { ...DEFAULT_SETTINGS, leave_start_year: new Date().getFullYear(), ...((load().__settings as object) || {}) }
    },
    async saveSettings(v) {
      const s = load()
      s.__settings = v
      save(s)
    },
    async upload(path, file) {
      if (file.size > 1.5 * 1024 * 1024) throw new Error('Demo mode keeps files in the browser, so the limit is 1.5 MB. Connect Supabase to upload larger files.')
      const dataUrl = await new Promise<string>((res, rej) => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result as string)
        fr.onerror = () => rej(fr.error)
        fr.readAsDataURL(file)
      })
      const s = load()
      files(s)[path] = dataUrl
      save(s)
      return path
    },
    async fileUrl(path) {
      return files(load())[path] || ''
    },
    async removeFile(path) {
      const s = load()
      delete files(s)[path]
      save(s)
    },
    async invoke() {
      throw new Error('Not available in demo mode')
    },
    async getPublicForm(token) {
      const s = load()
      const st = rows(s, 'staff').find((r) => r.form_token === token)
      if (!st) return null
      const set = { ...DEFAULT_SETTINGS, leave_start_year: new Date().getFullYear(), ...((s.__settings as object) || {}) }
      return { full_name: st.full_name as string, position: st.position as string, join_date: st.join_date as string, company_name: set.company_name, submitted: !!st.form_submitted_at }
    },
    async submitPublicForm(token, data, list) {
      const s = load()
      const st = rows(s, 'staff').find((r) => r.form_token === token)
      if (!st || st.form_submitted_at) throw new Error('This form link is no longer valid.')
      for (const f of list) {
        const path = await this.upload(storagePath(`intake/${token}`, f.file), f.file)
        const s2 = load()
        rows(s2, 'staff_docs').push({ id: uid(), staff_id: st.id, doc_type: f.doc_type, file_name: f.file.name, file_path: path, uploaded_at: new Date().toISOString(), created_at: new Date().toISOString() })
        save(s2)
      }
      const s3 = load()
      const target = rows(s3, 'staff').find((r) => r.form_token === token)!
      Object.assign(target, applyFormData(target, data))
      save(s3)
    },
    async session() {
      return { user: { email: 'demo@midor.local' } } as unknown as Session
    },
    onAuth() {
      return () => {}
    },
    async signIn() {},
    async signUp() {},
    async resetPassword() {},
    async changePassword() {},
    async signOut() {},
    async isAdmin() {
      return true
    },
  }
}

/** Maps employment-form answers onto staff columns (mirrors submit_employment_form in schema.sql). */
export function applyFormData(staff: Record<string, unknown>, data: Record<string, string>) {
  return {
    profile: { ...((staff.profile as object) || {}), ...data },
    full_name: data.full_name || staff.full_name,
    preferred_name: data.preferred_name || staff.preferred_name || null,
    ic_no: data.ic_no || staff.ic_no || null,
    dob: data.dob || staff.dob || null,
    gender: data.gender || staff.gender || null,
    phone: data.phone || staff.phone || null,
    email: data.email || staff.email || null,
    form_submitted_at: new Date().toISOString(),
  }
}

export function resetDemo() {
  store.removeItem(LS_DATA)
}

export let db: DB

/** Picks the storage for this build. Call once before rendering. */
export async function initDB() {
  if (import.meta.env.VITE_STORAGE === 'claude') {
    const store = await claudeUse<Parameters<typeof claudeDB>[0]>('db', 20_000)
    // Never fall back to sample data here: it could be mistaken for the real staff list.
    if (!store) throw new Error('The private staff storage could not be opened. Check that you are signed in to claude.ai, then reload the page.')
    db = claudeDB(store)
    return
  }
  const conn = getConnection()
  // A hosted site for real staff must never open with sample data instead.
  if (!conn && import.meta.env.VITE_STORAGE === 'supabase') throw new Error('The staff database is not connected to this site yet.')
  db = conn ? supabaseDB(conn.url, conn.key) : demoDB()
}
