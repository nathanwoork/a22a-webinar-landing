import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, BadgeCheck, CalendarDays, Clock, FileText, LogOut, SquareCheckBig, TrendingUp, UserPlus } from 'lucide-react'
import { useData } from '../lib/store'
import { Avatar, Empty, Input, Modal } from './ui'
import { currentPosition, fmtDate, probationEnd, staffStatus, type Staff, type StaffStatus } from '../../supabase/functions/_shared/hr.ts'

interface Action {
  key: string
  icon: typeof UserPlus
  label: string
  hint: string
  /** Where it goes. Given a person when the task is about one. */
  to: (id: string) => string
  /** Asks who it is about first, and lists only people it can apply to. */
  who?: (st: StaffStatus, s: Staff) => boolean
}

const onProbation = (st: StaffStatus) => st === 'probation' || st === 'upcoming'

const ACTIONS: Action[] = [
  { key: 'join', icon: UserPlus, label: 'Someone is joining', hint: 'Creates their record, then guides you through each step', to: () => '/staff/new' },
  { key: 'leave', icon: CalendarDays, label: 'Someone is on leave or MC', hint: 'Records the days and warns if they go over', to: () => '/leave?add=1' },
  { key: 'pay', icon: TrendingUp, label: 'Someone gets a raise or promotion', hint: 'Records the new pay, then prepares the letter', to: () => '/salary?add=1' },
  { key: 'confirm', icon: BadgeCheck, label: 'Someone passed probation', hint: 'Confirms them, then prepares the letter', to: (id) => `/staff/${id}?do=confirm`, who: onProbation },
  { key: 'extend', icon: Clock, label: 'Someone needs a longer probation', hint: 'Moves the end date, then prepares the letter', to: (id) => `/staff/${id}?do=extend`, who: onProbation },
  { key: 'leaving', icon: LogOut, label: 'Someone is leaving', hint: 'Guides you from the last day to the final pay', to: (id) => `/staff/${id}/leaving`, who: (st, s) => st !== 'left' && !s.end_date },
  { key: 'conduct', icon: AlertTriangle, label: 'There is a conduct problem', hint: 'Starts a show cause letter, the first step before a warning', to: (id) => `/letters?staff=${id}&type=show_cause`, who: (st) => st !== 'left' },
  { key: 'letter', icon: FileText, label: 'I need another letter', hint: 'Offer, warning, certificate of service and more', to: () => '/letters' },
  { key: 'todo', icon: SquareCheckBig, label: 'Remind me about something', hint: 'Adds your own to-do, with a date if you like', to: () => '/todo?add=1' },
]

export default function QuickActions({ first, onClose }: { first?: string; onClose: () => void }) {
  const { staff, changes, today } = useData()
  const nav = useNavigate()
  const [picked, setPicked] = useState<Action | null>(ACTIONS.find((a) => a.key === first) || null)
  const [q, setQ] = useState('')
  const go = (to: string) => { onClose(); nav(to) }
  const people = picked?.who
    ? staff.filter((s) => picked.who!(staffStatus(s, today), s) && `${s.full_name} ${s.preferred_name || ''} ${currentPosition(s, changes, today)}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.full_name.localeCompare(b.full_name))
    : []

  return (
    <Modal title={picked ? picked.label : 'What do you need to do?'} onClose={onClose} wide={!picked}>
      {!picked ? (
        <div className="quick">
          {ACTIONS.map((a) => (
            <button key={a.key} className="quick-item" onClick={() => (a.who ? setPicked(a) : go(a.to('')))}>
              <a.icon size={20} />
              <span><strong>{a.label}</strong><span className="muted small">{a.hint}</span></span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <button className="link small" onClick={() => { setPicked(null); setQ('') }}><ArrowLeft size={14} /> All tasks</button>
          <div style={{ margin: '10px 0' }}><Input autoFocus placeholder="Who is it? Type a name" aria-label="Who is it?" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="quick-people">
            {people.map((s) => (
              <button key={s.id} className="search-item" onClick={() => go(picked.to(s.id))}>
                <Avatar name={s.full_name} size={30} />
                <span className="grow"><strong>{s.full_name}</strong><span className="muted small">{currentPosition(s, changes, today)}{onProbation(staffStatus(s, today)) ? ` · probation ends ${fmtDate(probationEnd(s))}` : ''}</span></span>
              </button>
            ))}
            {!people.length && <Empty title={q ? 'No name matches' : 'Nobody this applies to right now'} />}
          </div>
        </>
      )}
    </Modal>
  )
}
