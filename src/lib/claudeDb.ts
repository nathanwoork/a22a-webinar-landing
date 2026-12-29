// Storage adapter for the private claude.ai artifact: rows live in the artifact's own database.
// Used only when the page is built with VITE_STORAGE=claude, so the public build never touches it.
import type { Session } from '@supabase/supabase-js'
import { DEFAULT_SETTINGS, type DB, type Settings, type Table } from './db'

type Row = Record<string, unknown> & { id: string }
interface Snap { id: string; data(): Record<string, unknown> | undefined }
interface ClaudeStore {
  doc(path: string): { set(d: object): Promise<void>; update(d: object): Promise<void>; delete(): Promise<void> }
  collection(path: string): {
    onSnapshot(next: (s: { docs: Snap[]; metadata: { fromCache: boolean } }) => void, error?: (e: { message: string }) => void): () => void
  }
}
interface Downloads { save(r: { filename: string; data: string | Blob }): Promise<unknown> }
declare global {
  interface Window { claude?: { use(name: string): Promise<unknown> } }
}

const LOAD_LIMIT_MS = 10_000
const wait = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms))
const clean = <T extends object>(o: T): T => JSON.parse(JSON.stringify(o))

export async function claudeUse<T>(name: string, ms = LOAD_LIMIT_MS): Promise<T | null> {
  if (!window.claude?.use) return null
  return (await Promise.race([window.claude.use(name), wait(ms)])) as T | null
}

export const claudeDownloads = () => claudeUse<Downloads>('downloads')

/** One live subscription per collection, shared by every reader. */
class LiveCollection {
  rows = new Map<string, Row>()
  private confirmed = false
  private failure: string | null = null
  private waiting: (() => void)[] = []

  constructor(store: ClaudeStore, private name: string, private changed: () => void) {
    store.collection(name).onSnapshot((snap) => {
      // A cached view can be older than what another device saved, so wait for a confirmed one first.
      if (snap.metadata.fromCache && !this.confirmed) return
      const first = !this.confirmed
      this.confirmed = true
      this.failure = null
      this.rows = new Map(snap.docs.map((d) => [d.id, { ...d.data(), id: d.id } as Row]))
      const w = this.waiting
      this.waiting = []
      w.forEach((f) => f())
      if (!first || !w.length) this.changed()
    }, (e) => {
      this.failure = e.message || 'The private storage stopped responding.'
      const w = this.waiting
      this.waiting = []
      w.forEach((f) => f())
    })
  }

  async all(): Promise<Row[]> {
    if (!this.confirmed && !this.failure) {
      await Promise.race([new Promise<void>((r) => this.waiting.push(r)), wait(LOAD_LIMIT_MS)])
    }
    if (this.failure) throw new Error(this.failure)
    if (!this.confirmed) this.waiting = [] // a late answer now triggers a refresh instead
    if (!this.confirmed) throw new Error(`The private storage hasn't answered yet (${this.name}). It will load by itself once it does.`)
    return [...this.rows.values()].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id.localeCompare(b.id))
  }
}

export function claudeDB(store: ClaudeStore): DB {
  const listeners = new Set<() => void>()
  let timer = 0
  const changed = () => {
    clearTimeout(timer)
    timer = window.setTimeout(() => listeners.forEach((f) => f()), 80)
  }
  const live = new Map<string, LiveCollection>()
  const col = (name: string) => {
    let c = live.get(name)
    if (!c) live.set(name, (c = new LiveCollection(store, name, changed)))
    return c
  }
  // Writes to the same document go out one at a time.
  const queue = new Map<string, Promise<unknown>>()
  const inOrder = <T>(path: string, job: () => Promise<T>): Promise<T> => {
    const next = (queue.get(path) || Promise.resolve()).catch(() => {}).then(job)
    queue.set(path, next)
    return next
  }
  const noFiles = async (): Promise<never> => { throw new Error('Files are not stored here. Keep them in the staff folder.') }
  const noForm = async (): Promise<never> => { throw new Error('Employment form links need the Supabase version.') }

  return {
    mode: 'claude',
    async list(table: Table, eq) {
      const rows = await col(table).all()
      return rows.filter((r) => Object.entries(eq || {}).every(([k, v]) => r[k] === v)) as never
    },
    async get(table, id) {
      return ((await col(table).all()).find((r) => r.id === id) || null) as never
    },
    async insert(table, row) {
      const id = (row as { id?: string }).id || crypto.randomUUID()
      const r = clean({ created_at: new Date().toISOString(), ...(row as object), id }) as Row
      await inOrder(`${table}/${id}`, () => store.doc(`${table}/${id}`).set(r))
      col(table).rows.set(id, r)
      return r as never
    },
    async update(table, id, patch) {
      const c = col(table)
      const p = clean(patch as object)
      await inOrder(`${table}/${id}`, () => store.doc(`${table}/${id}`).update(p))
      const r = { ...(c.rows.get(id) || {}), ...p, id } as Row
      c.rows.set(id, r)
      return r as never
    },
    async remove(table, id) {
      await inOrder(`${table}/${id}`, () => store.doc(`${table}/${id}`).delete())
      col(table).rows.delete(id)
    },
    async getSettings() {
      const row = (await col('settings').all()).find((r) => r.id === 'main')
      return { ...DEFAULT_SETTINGS, ...((row?.data as object) || {}) } as Settings
    },
    async saveSettings(s) {
      await inOrder('settings/main', () => store.doc('settings/main').set(clean({ data: s })))
      col('settings').rows.set('main', { id: 'main', data: s })
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => { listeners.delete(cb) }
    },
    upload: noFiles,
    async fileUrl() { return '' },
    async removeFile() {},
    invoke: noForm,
    async getPublicForm() { return null },
    submitPublicForm: noForm,
    async session() { return { user: { email: '' } } as unknown as Session },
    onAuth() { return () => {} },
    async signIn() {},
    async changePassword() {},
    async signUp() {},
    async resetPassword() {},
    async signOut() {},
    async isAdmin() { return true },
  }
}
