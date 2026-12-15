import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { ErrorNote, Field, Spinner } from '../../components/ui'
import { FB_RE, GA_RE } from '../../lib/platformAnalytics'

const FB_FIELDS = [
  { key: 'apiKey', label: 'API key', placeholder: 'AIza…' },
  { key: 'projectId', label: 'Project ID', placeholder: 'my-project-123' },
  { key: 'appId', label: 'App ID', placeholder: '1:1234567890:web:abc123…' },
  { key: 'measurementId', label: 'Measurement ID', placeholder: 'G-XXXXXXXXXX' },
  { key: 'authDomain', label: 'Auth domain (optional)', placeholder: 'my-project-123.firebaseapp.com' },
] as const
type FbKey = (typeof FB_FIELDS)[number]['key']

export default function HQAnalytics() {
  const [loaded, setLoaded] = useState(false)
  const [ga, setGa] = useState('')
  const [fb, setFb] = useState<Record<FbKey, string>>({ apiKey: '', projectId: '', appId: '', measurementId: '', authDomain: '' })
  const [paste, setPaste] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('platform_settings').select('key, value').in('key', ['ga4_measurement_id', 'firebase_config']).then(({ data, error }) => {
      if (error) setError(error.message)
      const row = (k: string) => (data ?? []).find((r: any) => r.key === k)?.value
      const c: any = row('firebase_config') ?? {}
      setGa(typeof row('ga4_measurement_id') === 'string' ? row('ga4_measurement_id') : '')
      setFb({ apiKey: c.apiKey ?? '', projectId: c.projectId ?? '', appId: c.appId ?? '', measurementId: c.measurementId ?? '', authDomain: c.authDomain ?? '' })
      setLoaded(true)
    })
  }, [])

  // Paste the firebaseConfig snippet from the Firebase console and the fields fill themselves in.
  function fromPaste(text: string) {
    setPaste(text)
    const next = { ...fb }
    for (const f of FB_FIELDS) {
      const m = text.match(new RegExp(`${f.key}\\s*:\\s*["']([^"']+)["']`))
      if (m) next[f.key] = m[1]
    }
    setFb(next)
  }

  async function save() {
    setError(null)
    setMsg(null)
    const g = ga.trim().toUpperCase()
    if (g && !GA_RE.test(g)) return setError('The GA4 measurement ID looks like G-XXXXXXXXXX.')
    const any = FB_FIELDS.some((f) => fb[f.key].trim())
    let cfg: Record<string, string> | null = null
    if (any) {
      cfg = {}
      for (const f of FB_FIELDS) {
        const v = fb[f.key].trim()
        if (!v) {
          if (f.key !== 'authDomain') return setError(`Firebase needs the ${f.label.toLowerCase()}, or clear every Firebase field to turn it off.`)
          continue
        }
        if (!FB_RE[f.key].test(v)) return setError(`The Firebase ${f.label.toLowerCase()} doesn't look right.`)
        cfg[f.key] = v
      }
    }
    const now = new Date().toISOString()
    const { error } = await supabase.from('platform_settings').upsert([
      { key: 'ga4_measurement_id', value: g, updated_at: now },
      { key: 'firebase_config', value: cfg ?? {}, updated_at: now },
    ])
    if (error) return setError(error.message)
    setGa(g)
    setMsg('Saved. Visitors who accept analytics cookies are measured from their next page load.')
  }

  if (!loaded) return error ? <div className="p-4"><ErrorNote error={error} /></div> : <Spinner />
  return (
    <div className="max-w-2xl space-y-4 p-4">
      <h1 className="h1">Site analytics</h1>
      <p className="text-sm text-slate-600">
        Measures every page on bandwagontickets.com, including club pages, checkout, and the admin areas. It is separate from each club's own Google Analytics.
        Nothing loads until a visitor accepts analytics cookies, and then it loads after the page has finished, so it doesn't slow the site down.
      </p>

      <div className="card space-y-3">
        <h2 className="h2">Google Analytics 4</h2>
        <Field label="Measurement ID" hint="In GA4: Admin, Data streams, your web stream. It starts with G-.">
          <input className="input max-w-xs" placeholder="G-XXXXXXXXXX" value={ga} onChange={(e) => setGa(e.target.value)} autoCapitalize="characters" />
        </Field>
      </div>

      <div className="card space-y-3">
        <h2 className="h2">Firebase Analytics</h2>
        <p className="text-sm text-slate-500">Use this if you want the site in your Firebase project. If its measurement ID is the same as the GA4 one above, only GA4 runs, so visits aren't counted twice.</p>
        <Field label="Paste your firebaseConfig (optional)" hint="Copy the config snippet from Firebase, Project settings, Your apps, and the fields below fill in.">
          <textarea className="input min-h-[90px] font-mono text-xs" value={paste} onChange={(e) => fromPaste(e.target.value)} placeholder={'const firebaseConfig = {\n  apiKey: "AIza…",\n  …\n}'} />
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FB_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <input className="input" placeholder={f.placeholder} value={fb[f.key]} onChange={(e) => setFb((s) => ({ ...s, [f.key]: e.target.value }))} />
            </Field>
          ))}
        </div>
        <p className="text-xs text-slate-500">These values are public by design, like any site that uses Firebase, so it's safe for them to appear in the page. Clear every field to turn Firebase off.</p>
      </div>

      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-primary" onClick={save}>Save</button>
      <p className="text-xs text-slate-500">To check it, accept analytics cookies on the site, then look for your visit under Realtime in Google Analytics.</p>
    </div>
  )
}
