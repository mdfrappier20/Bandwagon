import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, uploadClubImage } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { DEFAULT_TZ, TIME_ZONES, slugify } from '../../lib/format'
import { BrandPreview, ColorField, ImagePicker } from '../../components/Branding'
import { ErrorNote, Field } from '../../components/ui'

export default function CreateClub() {
  const nav = useNavigate()
  const { refresh, setMode, setActiveClubId } = useAuth()
  const guess = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ
  const zones = TIME_ZONES.includes(guess) ? TIME_ZONES : [guess, ...TIME_ZONES]

  const [f, setF] = useState({
    name: '',
    slug: '',
    sport: '',
    address: '',
    timezone: guess,
    primary: '#0C336A',
    secondary: '#F59E0B',
    feeMode: 'absorb' as 'absorb' | 'pass_on',
  })
  const [crest, setCrest] = useState<File | null>(null)
  const [header, setHeader] = useState<File | null>(null)
  const [slugEdited, setSlugEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const hex = /^#[0-9A-Fa-f]{6}$/
      if (!hex.test(f.primary) || !hex.test(f.secondary)) throw new Error('Colours must look like #0C336A.')
      const { data: club, error: e1 } = await supabase
        .from('clubs')
        .insert({ name: f.name.trim(), slug: f.slug, sport: f.sport || null, primary_color: f.primary, secondary_color: f.secondary })
        .select('id')
        .single()
      if (e1) throw new Error(e1.message.includes('clubs_slug_key') ? 'That web address is taken. Try another.' : e1.message)

      const patch: Record<string, string> = {}
      if (crest) patch.logo_path = await uploadClubImage(club.id, crest, 'crest')
      if (header) patch.header_image_path = await uploadClubImage(club.id, header, 'header')
      if (Object.keys(patch).length) await supabase.from('clubs').update(patch).eq('id', club.id)

      // The club's own choice: absorb the 2% platform fee, or pass it on to fans as a booking fee.
      const b = await supabase.from('club_billing').update({ fee_mode: f.feeMode }).eq('club_id', club.id)
      if (b.error) throw b.error
      await supabase.from('club_settings').update({ timezone: f.timezone, address: f.address || null }).eq('club_id', club.id)

      await refresh()
      setActiveClubId(club.id)
      setMode('admin')
      nav('/admin', { replace: true })
    } catch (err: any) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="page max-w-xl space-y-6">
      <div>
        <h1 className="h1">Create your club</h1>
        <p className="text-slate-600">You can change all of this later in Settings.</p>
      </div>

      <section className="card space-y-4">
        <h2 className="h2">Club details</h2>
        <Field label="Club name">
          <input
            className="input"
            required
            value={f.name}
            onChange={(e) => {
              set('name', e.target.value)
              if (!slugEdited) set('slug', slugify(e.target.value))
            }}
          />
        </Field>
        <Field label="Web address" hint={`bandwagon.example/club/${f.slug || 'your-club'}`}>
          <input
            className="input"
            required
            pattern="[a-z0-9\-]{2,60}"
            value={f.slug}
            onChange={(e) => {
              setSlugEdited(true)
              set('slug', slugify(e.target.value))
            }}
          />
        </Field>
        <Field label="Sport">
          <input className="input" placeholder="Soccer, volleyball, basketball…" value={f.sport} onChange={(e) => set('sport', e.target.value)} />
        </Field>
        <Field label="Address">
          <input className="input" autoComplete="street-address" value={f.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Time zone" hint="Game times are shown in this time zone.">
          <select className="input" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}>
            {zones.map((z) => <option key={z}>{z}</option>)}
          </select>
        </Field>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">Your brand</h2>
        <p className="text-sm text-slate-500">Your colours and crest brand your club page, tickets and admin screens.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ColorField label="Primary colour" value={f.primary} onChange={(v) => set('primary', v)} />
          <ColorField label="Secondary colour" value={f.secondary} onChange={(v) => set('secondary', v)} />
        </div>
        <BrandPreview primary={f.primary} secondary={f.secondary} name={f.name} />
        <ImagePicker label="Club logo / crest" hint="PNG with a transparent background works best. Max 2 MB." file={crest} onFile={setCrest} />
        <ImagePicker label="Club page banner (optional)" hint="1200 × 675 px (16:9), under 2 MB." file={header} onFile={setHeader} />
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Bandwagon's 2% fee</h2>
        <p className="text-sm text-slate-500">Bandwagon charges a flat 2% on ticket sales (card processing fees are separate). Who pays it?</p>
        {([
          ['absorb', 'Absorb the 2% fee', 'Fans pay $10.00 for a $10 ticket. You receive $9.80.'],
          ['pass_on', 'Pass it on to fans as a booking fee', 'Fans pay $10.20 ($10.00 + $0.20 booking fee). You receive the full $10.00.'],
        ] as const).map(([v, title, ex]) => (
          <label key={v} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${f.feeMode === v ? 'border-brand bg-brand/5' : 'border-slate-200'}`}>
            <input type="radio" name="feeMode" className="mt-1 h-5 w-5" checked={f.feeMode === v} onChange={() => set('feeMode', v)} />
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="block text-sm text-slate-500">{ex}</span>
            </span>
          </label>
        ))}
      </section>

      <ErrorNote error={error} />
      <button className="btn-primary w-full py-3 text-base" disabled={busy}>{busy ? 'Creating…' : 'Create club'}</button>
    </form>
  )
}
