import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { MODE_HOME, MODE_LABEL, useAuth } from '../../lib/auth'
import { ErrorNote, Field } from '../../components/ui'

export default function Account() {
  const { user, fullName, availableModes, setMode, signOut, refresh } = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState(fullName)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setError(null)
    const { error } = await supabase.from('profiles').update({ full_name: name }).eq('id', user!.id)
    if (error) return setError(error.message)
    await refresh()
    setMsg('Saved')
  }

  return (
    <div className="page max-w-lg space-y-4">
      <h1 className="h1">Account</h1>
      <div className="card space-y-3">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <p className="text-sm text-slate-500">{user?.email}</p>
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <button className="btn-primary" onClick={save}>Save</button>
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
    </div>
  )
}
