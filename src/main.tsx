import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import './styles.css'
import './theme.css'
import { db, initDB } from './lib/db'
import { DataProvider, ToastProvider, useData } from './lib/store'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import StaffList from './pages/StaffList'
import StaffNew from './pages/StaffNew'
import StaffProfile from './pages/StaffProfile'
import Salary from './pages/Salary'
import Letters from './pages/Letters'
import Leave from './pages/Leave'
import Reports from './pages/Reports'
import SettingsPage from './pages/Settings'
import JobDescriptions from './pages/JobDescriptions'
import Org from './pages/Org'
import DocTracker from './pages/DocTracker'
import Compliance from './pages/Compliance'
import Guide from './pages/Guide'
import Todo from './pages/Todo'
import { JourneyPage, Journeys } from './pages/Journey'
import { ConfirmHost } from './components/confirm'
import PublicForm from './pages/PublicForm'

function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [admin, setAdmin] = useState<boolean | undefined>(undefined)

  useEffect(() => {
    db.session().then(setSession)
    return db.onAuth(setSession)
  }, [])
  useEffect(() => {
    if (session) db.isAdmin().then(setAdmin)
    else setAdmin(undefined)
  }, [session])

  if (session === undefined || (session && admin === undefined)) return <div className="splash">Loading…</div>
  if (!session) return <Login />
  if (!admin) return <Login notAdmin={session.user.email || ''} />

  return (
    <DataProvider>
      <Layout userEmail={session.user.email}>
        <Gate>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/staff" element={<StaffList />} />
            <Route path="/staff/new" element={<StaffNew />} />
            <Route path="/staff/:id/joining" element={<JourneyPage kind="joining" />} />
            <Route path="/staff/:id/leaving" element={<JourneyPage kind="leaving" />} />
            <Route path="/moves" element={<Journeys />} />
            <Route path="/staff/:id" element={<StaffProfile />} />
            <Route path="/roles" element={<JobDescriptions />} />
            <Route path="/org" element={<Org />} />
            <Route path="/documents" element={<DocTracker />} />
            <Route path="/review" element={<Navigate to="/todo?show=question" replace />} />
            <Route path="/todo" element={<Todo />} />
            <Route path="/compliance" element={<Compliance />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/salary" element={<Salary />} />
            <Route path="/letters" element={<Letters />} />
            <Route path="/leave" element={<Leave />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
        </Gate>
      </Layout>
    </DataProvider>
  )
}

function Gate({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useData()
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  if (loading) return <div className="splash">Loading staff data…</div>
  if (error) return (
    <div className="card" style={{ maxWidth: 640 }}>
      <h2>Couldn't load data</h2>
      <p className="muted">{error}</p>
      {db.mode === 'supabase' && <p className="muted small">If you just connected Supabase, make sure you ran <code>supabase/schema.sql</code> in the SQL editor.</p>}
      <button className="btn" onClick={reload}>Try again</button>
    </div>
  )
  return <>{children}</>
}

function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <Routes>
          <Route path="/form/:token" element={<PublicForm />} />
          <Route path="/*" element={<Admin />} />
        </Routes>
        <ConfirmHost />
      </ToastProvider>
    </HashRouter>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<div className="splash">Loading…</div>)
initDB()
  .then(() => root.render(<StrictMode><App /></StrictMode>))
  .catch((e: Error) => root.render(
    <div className="splash"><div className="card" style={{ maxWidth: 520, textAlign: 'left' }}><h2>Couldn't open the dashboard</h2><p className="muted">{e.message}</p></div></div>,
  ))
