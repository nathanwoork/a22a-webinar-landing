import { useEffect, useState } from 'react'
import { Modal } from './ui'

type Ask = { text: string; yes: string; resolve: (ok: boolean) => void }
let show: (a: Ask) => void = (a) => a.resolve(false)

/** In-page replacement for window.confirm, which is blocked inside claude.ai. */
export const askConfirm = (text: string, yes = 'Yes, continue') => new Promise<boolean>((resolve) => show({ text, yes, resolve }))

export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null)
  useEffect(() => { show = setAsk }, [])
  if (!ask) return null
  const done = (ok: boolean) => { setAsk(null); ask.resolve(ok) }
  return (
    <Modal title="Please confirm" onClose={() => done(false)} footer={<>
      <button className="btn" onClick={() => done(false)}>Cancel</button>
      <button className="btn btn-danger" autoFocus onClick={() => done(true)}>{ask.yes}</button>
    </>}>
      <p style={{ margin: 0 }}>{ask.text}</p>
    </Modal>
  )
}
