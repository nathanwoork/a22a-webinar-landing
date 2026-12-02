import { useState } from 'react'
import { db } from '../lib/db'
import { Field, Input } from '../components/ui'

export default function Login({ notAdmin }: { notAdmin?: string }) {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'in') await db.signIn(email, pw)
      if (mode === 'up') { await db.signUp(email, pw); setMsg({ text: 'Account created. Check your email to confirm, then sign in. An existing admin must add your email in Settings → Team before you can see data.' }) }
      if (mode === 'reset') { await db.resetPassword(email); setMsg({ text: 'Password reset email sent.' }) }
    } catch (err) {
      setMsg({ text: (err as Error).message, err: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <form className="login card" onSubmit={submit}>
        <div className="brand" style={{ padding: 0, marginBottom: 8 }}>
          <span className="brand-mark">M</span>
          <div><div className="brand-name">Midor HR Dashboard</div><div className="brand-sub">Staff records, reminders & letters</div></div>
        </div>
        {notAdmin ? (
          <>
            <p><strong>{notAdmin}</strong> is signed in but isn't on the admin list yet.</p>
            <p className="muted small">Ask an existing admin to add this email in <em>Settings → Team</em>. If you are setting up for the first time, add yourself with the SQL at the bottom of <code>supabase/schema.sql</code>.</p>
            <button type="button" className="btn" onClick={() => db.signOut()}>Sign out</button>
          </>
        ) : (
          <>
            <h2>{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Reset password'}</h2>
            <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
            {mode !== 'reset' && <Field label="Password"><Input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} /></Field>}
            {msg && <p className={msg.err ? 'error-text' : 'ok-text'}>{msg.text}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
            <div className="login-links">
              {mode !== 'in' && <button type="button" className="link" onClick={() => setMode('in')}>Back to sign in</button>}
              {mode === 'in' && <button type="button" className="link" onClick={() => setMode('up')}>Create an account</button>}
              {mode === 'in' && <button type="button" className="link" onClick={() => setMode('reset')}>Forgot password?</button>}
            </div>
          </>
        )}
      </form>
    </div>
  )
}
