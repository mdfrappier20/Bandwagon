import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { callFn } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ErrorNote, Modal } from './ui'

export default function DeleteAccount() {
  const { signOut } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [erase, setErase] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function go() {
    setBusy(true)
    setError(null)
    try {
      await callFn('delete-account', { confirm: text.trim(), erase_data: erase })
      await signOut().catch(() => undefined)
      nav('/', { replace: true })
      window.location.reload()
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="card space-y-2 border-red-200">
      <p className="font-bold">Delete account</p>
      <p className="text-sm text-slate-500">Permanently delete your login and profile. This can't be undone.</p>
      <button className="btn-outline w-full text-red-600" onClick={() => setOpen(true)}>Delete my account</button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Delete account">
        <h3 className="text-lg font-extrabold">Delete your account?</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>You'll be signed out and can't sign in again.</li>
          <li>Memberships stop renewing. No refunds are given automatically.</li>
          <li>Tickets you hold for upcoming games will stop working. Ask the club for a refund first if you need one.</li>
          <li>Records of purchases are kept without your account for the club's accounting and tax needs.</li>
        </ul>
        <label className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={erase} onChange={(e) => setErase(e.target.checked)} />
          <span>
            <strong>Also erase my personal data (GDPR)</strong>
            <span className="mt-1 block text-slate-500">I request that my name, email and contact details are removed from Bandwagon and from the clubs I've dealt with, except what the law requires us to keep.</span>
          </span>
        </label>
        <label className="mt-4 block text-sm">
          Type <strong>DELETE</strong> to confirm
          <input className="input mt-1" value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" />
        </label>
        <div className="mt-3"><ErrorNote error={error} /></div>
        <div className="mt-3 flex gap-2">
          <button className="btn-secondary flex-1" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
          <button className="btn-primary flex-1 !bg-red-600" onClick={go} disabled={busy || text.trim() !== 'DELETE'}>{busy ? 'Deleting…' : 'Delete account'}</button>
        </div>
      </Modal>
    </div>
  )
}
