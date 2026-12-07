import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { MODE_HOME, MODE_LABEL, useAuth } from '../../lib/auth'
import { ErrorNote, Field } from '../../components/ui'
import DeleteAccount from '../../components/DeleteAccount'

export default function Account() {
  const { user, availableModes, setMode, signOut, refresh } = useAuth()
  const nav = useNavigate()
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('first_name, last_name, full_name').eq('id', user.id).maybeSingle().then(({ data }) => {
      setFirst(data?.first_name ?? (data?.full_name ?? '').split(' ')[0] ?? '')
      setLast(data?.last_name ?? '')
    })
  }, [user?.id])

  async function save() {
    setError(null)
    if (!first.trim() || !last.trim()) return setError('Enter your first and last name.')
    const { error } = await supabase.from('profiles').update({ first_name: first.trim(), last_name: last.trim(), full_name: `${first.trim()} ${last.trim()}` }).eq('id', user!.id)
    if (error) return setError(error.message)
    await refresh()
    setMsg('Saved')
  }

  return (
    <div className="page max-w-lg space-y-4">
      <h1 className="h1">Account</h1>
      <div className="card space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="First name"><input className="input" value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
          <Field label="Last name"><input className="input" value={last} onChange={(e) => setLast(e.target.value)} /></Field>
        </div>
        <p className="text-sm text-slate-500">{user?.email}</p>
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <button className="btn-primary" onClick={save}>Save</button>
      </div>

      <div className="card space-y-2">
        <p className="font-bold">Memberships</p>
        <p className="text-sm text-slate-500">See your memberships, renewal dates, and stop or resume renewing.</p>
        <Link to="/memberships" className="btn-outline w-full">My memberships</Link>
      </div>

      {availableModes.length > 1 && (
        <div className="card space-y-2">
          <p className="font-bold">Switch area</p>
          {availableModes.filter((m) => m !== 'fan').map((m) => (
            <button key={m} className="btn-outline w-full justify-start" onClick={() => { setMode(m); nav(MODE_HOME[m]) }}>
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      )}

      <div className="card space-y-2">
        <p className="font-bold">Run a club?</p>
        <Link to="/create-club" className="btn-outline w-full">Create a club</Link>
      </div>

      <button className="btn-outline w-full text-red-600" onClick={async () => { await signOut(); nav('/') }}>
        Sign out
      </button>

      <DeleteAccount />
    </div>
  )
}
