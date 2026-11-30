import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { MODE_HOME, MODE_LABEL, defaultLanding, useAuth } from '../../lib/auth'
import { ErrorNote, Field, Spinner } from '../../components/ui'

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0C336A] px-4 py-8">
      <Link to="/" className="mb-6 flex items-center gap-3 text-white">
        <img src="/logo-mark-white.png" alt="" className="h-12 w-12" />
        <span className="text-2xl font-extrabold tracking-tight">Bandwagon</span>
      </Link>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <h1 className="h1 mb-4">{title}</h1>
        {children}
      </div>
    </div>
  )
}

export function Login() {
  const [params] = useSearchParams()
  const next = params.get('next')
  const nav = useNavigate()
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (auth.loading) return <Spinner />
  if (auth.user) return <Navigate to={next ?? defaultLanding(auth)} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return setError(error.message)
    nav(next ?? '/choose', { replace: true })
  }

  return (
    <Frame title="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="flex justify-between text-sm">
          <Link className="font-semibold text-brand" to="/forgot-password">Forgot password?</Link>
          <Link className="font-semibold text-brand" to={`/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Create account</Link>
        </div>
      </form>
    </Frame>
  )
}

export function Signup() {
  const [params] = useSearchParams()
  const next = params.get('next')
  const nav = useNavigate()
  // After confirming their email, new people land on Home, unless they were in the middle of picking a game.
  const confirmTarget = next && /^\/(fixture|club|checkout)\//.test(next) ? next : '/'
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters for your password.')
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { first_name: first.trim(), last_name: last.trim(), full_name: `${first.trim()} ${last.trim()}` }, emailRedirectTo: window.location.origin + confirmTarget },
    })
    setBusy(false)
    if (error) return setError(error.message)
    if (data.session) nav(confirmTarget, { replace: true })
    else setSent(true) // email confirmation is switched on
  }

  if (sent)
    return (
      <Frame title="Check your email">
        <p className="text-sm text-slate-600">We sent a confirmation link to <strong>{email}</strong>. Open it to finish creating your account.</p>
      </Frame>
    )

  return (
    <Frame title="Create your account">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input className="input" autoComplete="given-name" required value={first} onChange={(e) => setFirst(e.target.value)} />
          </Field>
          <Field label="Last name">
            <input className="input" autoComplete="family-name" required value={last} onChange={(e) => setLast(e.target.value)} />
          </Field>
        </div>
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <input className="input" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="text-center text-sm">
          Already have an account? <Link className="font-semibold text-brand" to="/login">Sign in</Link>
        </p>
      </form>
    </Frame>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/reset-password' })
    if (error) setError(error.message)
    else setSent(true)
  }
  return (
    <Frame title="Reset password">
      {sent ? (
        <p className="text-sm text-slate-600">If an account exists for {email}, a reset link is on its way.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <ErrorNote error={error} />
          <button className="btn-primary w-full">Send reset link</button>
          <Link className="block text-center text-sm font-semibold text-brand" to="/login">Back to sign in</Link>
        </form>
      )}
    </Frame>
  )
}

export function ResetPassword() {
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('Use at least 8 characters.')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setError(error.message)
    else nav('/choose', { replace: true })
  }
  return (
    <Frame title="Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password">
          <input className="input" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <button className="btn-primary w-full">Save password</button>
      </form>
    </Frame>
  )
}

/** After login: club admins pick Fan view or Club admin. Everyone else is sent straight to their area. */
export function Choose() {
  const auth = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const forced = params.get('switch') === '1'
  if (auth.loading) return <Spinner />
  if (!auth.user) return <Navigate to="/login" replace />

  const landing = defaultLanding(auth)
  if (!forced && landing !== '/choose') return <Navigate to={landing} replace />

  return (
    <Frame title="Where to?">
      <div className="space-y-3">
        {auth.availableModes
          .filter((m) => m !== 'scan' || auth.adminClubs.length === 0)
          .map((m) => (
            <button
              key={m}
              className="btn-outline w-full justify-start py-4 text-base"
              onClick={() => {
                auth.setMode(m)
                nav(MODE_HOME[m])
              }}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        <p className="pt-1 text-center text-xs text-slate-500">You can switch any time from the account menu.</p>
      </div>
    </Frame>
  )
}

/** Opened from the link in Bandwagon's confirmation and password-reset emails. */
export function ConfirmEmail() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return // the link works once, so never run twice (React strict mode)
    ran.current = true
    const token_hash = params.get('token_hash')
    const type = params.get('type') as 'signup' | 'recovery' | 'invite' | 'magiclink' | 'email_change' | 'email' | null
    if (!token_hash || !type) return setError('This link is not valid. Please request a new email.')
    // Only ever send people to a page on this site.
    let dest = '/'
    const raw = params.get('redirect_to') ?? params.get('next')
    if (raw) {
      try {
        const u = new URL(raw, window.location.origin)
        if (u.origin === window.location.origin) dest = u.pathname + u.search
      } catch {
        /* ignore a malformed address */
      }
    }
    if (type === 'recovery') dest = '/reset-password'
    supabase.auth.verifyOtp({ token_hash, type }).then(({ error }) => {
      if (error) setError('This link has expired or was already used. Please sign in, or request a new email.')
      else nav(dest, { replace: true })
    })
  }, [])

  return (
    <Frame title={error ? 'Link problem' : 'Confirming…'}>
      {error ? (
        <div className="space-y-4">
          <ErrorNote error={error} />
          <Link to="/login" className="btn-primary w-full">Go to sign in</Link>
        </div>
      ) : (
        <Spinner />
      )}
    </Frame>
  )
}
