import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { callFn, publicImage, supabase, uploadClubImage } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { DEFAULT_TZ, TIME_ZONES, centsToDollars, dollarsToCents, formatMoney, localInputToUtc, utcToLocalInput } from '../../lib/format'
import { SOCIALS, normalizeSocial, safeWebsite, type SocialKey } from '../../lib/social'
import { BrandPreview, ColorField, ImagePicker } from '../../components/Branding'
import { FACILITIES } from '../../lib/venue'
import { RichEditor } from '../../components/RichText'
import SportSelect from '../../components/SportSelect'
import PromoCodes from './PromoCodes'
import ClubLinks from './ClubLinks'
import Donations from './Donations'
import DeleteAccount from '../../components/DeleteAccount'
import { Crest, Empty, ErrorNote, Field, Spinner, Toggle, useAsync } from '../../components/ui'

type Tab = 'details' | 'branding' | 'teams' | 'tickets' | 'season' | 'memberships' | 'promos' | 'donations' | 'venues' | 'sponsors' | 'links' | 'social' | 'integrations' | 'payments' | 'admin' | 'account'
const TABS: [Tab, string][] = [['details', 'Club details'], ['branding', 'Branding'], ['teams', 'Teams'], ['tickets', 'Ticket types'], ['season', 'Season tickets'], ['memberships', 'Memberships'], ['promos', 'Promo codes'], ['donations', 'Donations'], ['venues', 'Venues'], ['sponsors', 'Sponsors'], ['links', 'Links'], ['social', 'Social & feeds'], ['integrations', 'Integrations'], ['payments', 'Payments'], ['admin', 'Users'], ['account', 'My account']]

// How many of a tab's fields are filled in, for the small "3/7" shown beside the tab name. Tabs that are lists (teams, tickets and so on) have none.
function useProgress(clubId: string, refreshKey: string) {
  const [p, setP] = useState<Partial<Record<Tab, [number, number] | number>>>({})
  useEffect(() => {
    let live = true
    ;(async () => {
      const count = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('club_id', clubId)
      const [c, s, b, teams, tickets, season, plans, promos, venues, sponsors, clubLinks] = await Promise.all([
        supabase.from('clubs').select('sport, logo_path, header_image_path').eq('id', clubId).maybeSingle(),
        supabase.from('club_settings').select('*').eq('club_id', clubId).maybeSingle(),
        supabase.from('club_billing').select('stripe_charges_enabled, stripe_payouts_enabled').eq('club_id', clubId).maybeSingle(),
        count('club_teams'),
        count('club_ticket_types'),
        count('season_passes'),
        count('membership_plans'),
        count('promo_codes'),
        count('club_venues'),
        count('club_sponsors'),
        count('club_links'),
      ])
      if (!live) return
      const filled = (o: any, keys: string[]) => keys.filter((k) => (typeof o?.[k] === 'string' ? o[k].trim() !== '' : !!o?.[k])).length
      const club: any = c.data
      const set: any = s.data
      const detailKeys = ['description', 'address', 'contact_email', 'contact_phone', 'refund_policy']
      const adKeys = ['ga4_measurement_id', 'google_ads_id', 'meta_pixel_id', 'tiktok_pixel_id', 'snap_pixel_id', 'openai_pixel_id']
      const links = (set?.social_links ?? {}) as Record<string, string>
      setP({
        details: [filled(club, ['sport']) + filled(set, detailKeys), detailKeys.length + 1],
        branding: [filled(club, ['logo_path', 'header_image_path']), 2],
        social: [SOCIALS.filter((x) => (links[x.key] ?? '').trim() !== '').length + (set?.website_url ? 1 : 0), SOCIALS.length + 1],
        integrations: [filled(set, adKeys), adKeys.length],
        payments: [(b.data as any)?.stripe_charges_enabled && (b.data as any)?.stripe_payouts_enabled ? 1 : 0, 1],
        teams: teams.count ?? 0,
        tickets: tickets.count ?? 0,
        season: season.count ?? 0,
        memberships: plans.count ?? 0,
        promos: promos.count ?? 0,
        venues: venues.count ?? 0,
        sponsors: sponsors.count ?? 0,
        links: clubLinks.count ?? 0,
      })
    })()
    return () => {
      live = false
    }
  }, [clubId, refreshKey])
  return p
}

export default function Settings() {
  const { activeClub } = useAuth()
  const [params, setParams] = useSearchParams()
  const [menu, setMenu] = useState(false)
  const raw = params.get('tab')
  const tab = ((raw === 'team' ? 'admin' : raw) as Tab) || 'details'
  const current = TABS.find(([k]) => k === tab)?.[1] ?? 'Settings'
  const progress = useProgress(activeClub!.club_id, tab)
  const go = (k: Tab) => {
    setParams({ tab: k })
    setMenu(false)
  }
  const item = (k: Tab, label: string) => (
    <button
      key={k}
      role="tab"
      aria-selected={tab === k}
      onClick={() => go(k)}
      className={`flex min-h-[44px] w-full items-center rounded-xl px-3 text-left text-sm font-semibold ${tab === k ? 'bg-ink text-white' : 'text-slate-600 hover:bg-slate-100'}`}
    >
      <span className="flex-1">{label}</span>
      {progress[k] !== undefined && (
        <span className={`ml-2 text-[11px] font-medium ${tab === k ? 'text-white/70' : Array.isArray(progress[k]) && progress[k]![0] >= progress[k]![1] ? 'text-green-600' : 'text-slate-400'}`}>
          {Array.isArray(progress[k]) ? `${progress[k]![0]}/${progress[k]![1]}` : progress[k]}
        </span>
      )}
    </button>
  )
  return (
    <div className="page max-w-5xl">
      <div className="mb-4 flex items-center justify-between gap-3 lg:mb-6">
        <div className="min-w-0">
          <h1 className="h1">Settings</h1>
          <p className="truncate text-sm font-semibold text-slate-500 lg:hidden">{current}</p>
        </div>
        <div className="relative lg:hidden">
          <button
            className="btn-outline min-h-[44px] min-w-[44px] px-3"
            aria-label="Jump to a settings section"
            aria-expanded={menu}
            onClick={() => setMenu((v) => !v)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M8 6h13M8 12h13M8 18h13" />
              <circle cx="3.5" cy="6" r="1" fill="currentColor" />
              <circle cx="3.5" cy="12" r="1" fill="currentColor" />
              <circle cx="3.5" cy="18" r="1" fill="currentColor" />
            </svg>
          </button>
          {menu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} aria-hidden="true" />
              <div className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg" role="tablist">
                {TABS.map(([k, label]) => item(k, label))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <nav className="hidden lg:block" aria-label="Settings sections">
          <div className="sticky top-4 space-y-1" role="tablist">
            {TABS.map(([k, label]) => item(k, label))}
          </div>
        </nav>
        <div className="max-w-2xl space-y-4">
          {tab === 'details' && <Details />}
          {tab === 'branding' && <Branding />}
          {tab === 'teams' && <Teams />}
          {tab === 'tickets' && <TicketTypes />}
          {tab === 'season' && <SeasonTickets />}
          {tab === 'memberships' && <Memberships />}
          {tab === 'promos' && <PromoCodes />}
          {tab === 'donations' && <Donations />}
          {tab === 'venues' && <Venues />}
          {tab === 'sponsors' && <Sponsors />}
          {tab === 'links' && <ClubLinks />}
          {tab === 'social' && <SocialTab />}
          {tab === 'integrations' && <Integrations />}
          {tab === 'payments' && <Payments />}
          {tab === 'admin' && <AdminTab />}
          {tab === 'account' && <DeleteAccount />}
        </div>
      </div>
    </div>
  )
}

function useClubRows() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const q = useAsync(async () => {
    const [c, s, b] = await Promise.all([
      supabase.from('clubs').select('*').eq('id', clubId).single(),
      supabase.from('club_settings').select('*').eq('club_id', clubId).single(),
      supabase.from('club_billing').select('*').eq('club_id', clubId).single(),
    ])
    if (c.error) throw c.error
    return { club: c.data, settings: s.data, billing: b.data }
  }, [clubId])
  return { clubId, ...q }
}

function Details() {
  const { clubId, data, loading, error: loadError } = useClubRows()
  const { refresh } = useAuth()
  const [f, setF] = useState<any>(null)
  const [pub, setPub] = useState(true)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (data) setPub(data.club.is_public !== false)
    if (data) setF({ name: data.club.name, sport: data.club.sport ?? '', ...Object.fromEntries(['timezone', 'description', 'contact_email', 'contact_phone', 'address', 'refund_policy'].map((k) => [k, data.settings?.[k] ?? (k === 'timezone' ? DEFAULT_TZ : '')])) })
  }, [data])

  if (loading || !f) return loadError ? <ErrorNote error={loadError} /> : <Spinner />
  const set = (k: string, v: string) => setF((s: any) => ({ ...s, [k]: v }))

  async function save() {
    setError(null)
    const a = await supabase.from('clubs').update({ name: f.name, sport: f.sport || null }).eq('id', clubId)
    const b = await supabase
      .from('club_settings')
      .update({
        timezone: f.timezone,
        description: f.description || null,
        contact_email: f.contact_email || null,
        contact_phone: f.contact_phone || null,
        address: f.address || null,
        refund_policy: f.refund_policy || null,
        updated_at: new Date().toISOString(),
      })
      .eq('club_id', clubId)
    if (a.error || b.error) return setError((a.error || b.error)!.message)
    await refresh()
    setMsg('Saved')
    setTimeout(() => setMsg(null), 2500)
  }

  async function togglePublic(v: boolean) {
    setError(null)
    const { error } = await supabase.from('clubs').update({ is_public: v }).eq('id', clubId)
    if (error) return setError(error.message)
    setPub(v)
    setMsg(v ? 'Your club is public.' : 'Your club is hidden from the public.')
    setTimeout(() => setMsg(null), 3500)
  }

  const zones = TIME_ZONES.includes(f.timezone) ? TIME_ZONES : [f.timezone, ...TIME_ZONES]
  return (
    <>
    <div className="card space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold">Visible to the public</p>
        <Toggle label="Club visible to the public" checked={pub} onChange={togglePublic} />
      </div>
      <p className="text-sm text-slate-500">
        {pub
          ? 'Fans can find your club in Browse and open your page and buy tickets.'
          : 'Hidden. Your club is left out of Browse, and the club page and online sales are closed to everyone except your team. Existing tickets and memberships keep working.'}
      </p>
    </div>
    <div className="card space-y-4">
      <Field label="Club name"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <Field label="Sport"><SportSelect value={f.sport} onChange={(v) => set('sport', v)} optional /></Field>
      <Field label="About"><textarea className="input min-h-[96px] py-2" value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
      <Field label="Address"><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
      <Field label="Time zone">
        <select className="input" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select>
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Support email (replies go here)"><input className="input" type="email" value={f.contact_email} onChange={(e) => set('contact_email', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" type="tel" value={f.contact_phone} onChange={(e) => set('contact_phone', e.target.value)} /></Field>
      </div>
      <Field label="Refund policy"><textarea className="input min-h-[80px] py-2" value={f.refund_policy} onChange={(e) => set('refund_policy', e.target.value)} /></Field>
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-primary" onClick={save}>Save changes</button>
    </div>
    </>
  )
}

function Branding() {
  const { clubId, data, loading } = useClubRows()
  const { refresh } = useAuth()
  const [primary, setPrimary] = useState('#0C336A')
  const [secondary, setSecondary] = useState('#F59E0B')
  const [crest, setCrest] = useState<File | null>(null)
  const [header, setHeader] = useState<File | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (data) {
      setPrimary(data.club.primary_color)
      setSecondary(data.club.secondary_color)
    }
  }, [data])
  if (loading || !data) return <Spinner />

  async function save() {
    setError(null)
    try {
      const hex = /^#[0-9A-Fa-f]{6}$/
      if (!hex.test(primary) || !hex.test(secondary)) throw new Error('Colours must look like #0C336A.')
      const patch: Record<string, string> = { primary_color: primary, secondary_color: secondary }
      if (crest) patch.logo_path = await uploadClubImage(clubId, crest, 'crest')
      if (header) patch.header_image_path = await uploadClubImage(clubId, header, 'header')
      const { error } = await supabase.from('clubs').update(patch).eq('id', clubId)
      if (error) throw error
      await refresh()
      setCrest(null)
      setHeader(null)
      setMsg('Saved. Your new branding is live.')
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div className="card space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ColorField label="Primary colour" value={primary} onChange={setPrimary} />
        <ColorField label="Secondary colour" value={secondary} onChange={setSecondary} />
      </div>
      <BrandPreview primary={primary} secondary={secondary} name={data.club.name} />
      <ImagePicker label="Club logo / crest" currentPath={data.club.logo_path} file={crest} onFile={setCrest} hint="PNG with a transparent background works best." />
      <ImagePicker label="Club page banner" wide currentPath={data.club.header_image_path} file={header} onFile={setHeader} hint="1200 × 400 px (3:1), JPG, PNG or WebP under 2 MB. Design it with the club name and logo in mind: the whole banner is shown on your club page, uncropped." />
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-primary" onClick={save}>Save branding</button>
    </div>
  )
}

function Payments() {
  const { clubId, data, loading, reload } = useClubRows()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [mode, setMode] = useState<'absorb' | 'pass_on'>('absorb')

  useEffect(() => {
    if (data?.billing) setMode(data.billing.fee_mode)
  }, [data])
  // After returning from Stripe's onboarding, pick up the new status automatically.
  useEffect(() => {
    const acct = data?.billing?.stripe_account_id
    if (acct && (!data?.billing?.stripe_charges_enabled || !data?.billing?.stripe_payouts_enabled)) {
      callFn('stripe-connect', { club_id: clubId, action: 'refresh', return_url: window.location.href })
        .then(() => reload())
        .catch(() => {
          /* Stripe not configured yet, or still onboarding: leave the manual button */
        })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.billing?.stripe_account_id])

  if (loading || !data?.billing) return <Spinner />
  const b = data.billing

  async function saveMode(m: 'absorb' | 'pass_on') {
    setMode(m)
    const { error } = await supabase.from('club_billing').update({ fee_mode: m }).eq('club_id', clubId)
    if (error) return setError(error.message)
    setMsg('Fee setting saved. It applies to new orders.')
    reload()
  }

  async function connect(action: 'onboard' | 'refresh') {
    setBusy(true)
    setError(null)
    try {
      const r = await callFn<{ url?: string; charges_enabled?: boolean; payouts_enabled?: boolean; status?: string; payouts_status?: string; details?: string[] }>('stripe-connect', { club_id: clubId, action, return_url: window.location.origin + '/admin/settings?tab=payments' })
      if (r.url) window.location.href = r.url
      else {
        if (action === 'refresh' && (!r.charges_enabled || !r.payouts_enabled)) setError(`Stripe says card payments are "${r.status ?? 'unknown'}" and payouts are "${r.payouts_status ?? 'unknown'}"${r.details?.length ? ` (${r.details.join(', ')})` : ''}. Both must be active before you can sell. Finish any remaining steps, then refresh again.`)
        reload()
      }
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h2 className="h2">Stripe</h2>
        {b.stripe_charges_enabled && b.stripe_payouts_enabled ? (
          <p className="font-semibold text-green-700">✓ Connected. You can take card payments and receive payouts.</p>
        ) : b.stripe_charges_enabled ? (
          <p className="text-slate-600">Card payments are on, but Stripe hasn't switched on payouts yet. You can't sell until it does. Continue Stripe setup to finish.</p>
        ) : b.stripe_account_id ? (
          <p className="text-slate-600">Stripe setup isn't finished yet. Continue to add the remaining details.</p>
        ) : (
          <p className="text-slate-600">Connect a Stripe account so ticket money goes straight to your club.</p>
        )}
        <ErrorNote error={error} />
        <div className="flex flex-wrap gap-2">
          {!(b.stripe_charges_enabled && b.stripe_payouts_enabled) && <button className="btn-primary" disabled={busy} onClick={() => connect('onboard')}>{b.stripe_account_id ? 'Continue Stripe setup' : 'Connect Stripe'}</button>}
          {b.stripe_account_id && <button className="btn-outline" disabled={busy} onClick={() => connect('refresh')}>Refresh status</button>}
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="h2">Bandwagon fee</h2>
        <p className="text-sm text-slate-600">
          {b.fee_waived ? 'Bandwagon has waived its fee for your club.' : `Bandwagon charges ${(b.platform_fee_bps / 100).toFixed(b.platform_fee_bps % 100 ? 1 : 0)}% on ticket sales.`} Card processing fees from Stripe are separate.
        </p>
        {!b.fee_waived && (
          <>
            {([
              ['absorb', 'Absorb the fee', 'Fans pay the ticket price. The fee comes out of your payout.'],
              ['pass_on', 'Pass it on to fans', 'Fans see a booking fee at checkout. You receive the full ticket price.'],
            ] as const).map(([v, title, ex]) => (
              <label key={v} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${mode === v ? 'border-brand bg-brand/5' : 'border-slate-200'}`}>
                <input type="radio" name="mode" className="mt-1 h-5 w-5" checked={mode === v} onChange={() => saveMode(v)} />
                <span><span className="block font-semibold">{title}</span><span className="block text-sm text-slate-500">{ex}</span></span>
              </label>
            ))}
          </>
        )}
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      </div>
    </div>
  )
}

function AdminTab() {
  const { activeClub, user } = useAuth()
  const clubId = activeClub!.club_id
  const isOwner = activeClub!.role === 'owner'
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'admin' | 'scanner'>('scanner')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const team = useAsync(async () => {
    const { data: members, error } = await supabase.from('club_members').select('user_id, role, created_at').eq('club_id', clubId)
    if (error) throw error
    // Members can read their own profile; owners see names through the team function.
    const r = await callFn<{ members: { user_id: string; email: string; full_name: string }[] }>('manage-team', { club_id: clubId, action: 'list' })
    const byId = new Map(r.members.map((m) => [m.user_id, m]))
    return (members ?? []).map((m: any) => ({ ...m, profile: byId.get(m.user_id) }))
  }, [clubId])

  async function add() {
    setError(null)
    setMsg(null)
    try {
      await callFn('manage-team', { club_id: clubId, action: 'add', email, role })
      setMsg(`${email} added.`)
      setEmail('')
      team.reload()
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function remove(userId: string) {
    if (!confirm('Remove this person from your club?')) return
    const { error } = await supabase.from('club_members').delete().eq('club_id', clubId).eq('user_id', userId)
    if (error) return setError(error.message)
    team.reload()
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2">
        <h2 className="h2">Club admins and staff</h2>
        {team.loading ? <Spinner /> : (team.data ?? []).map((m: any) => (
          <div key={m.user_id} className="flex min-h-[48px] items-center justify-between gap-2 border-b border-slate-100 last:border-0">
            <div className="min-w-0">
              <p className="truncate font-semibold">{m.profile?.full_name || m.profile?.email || m.user_id.slice(0, 8)}</p>
              <p className="truncate text-xs text-slate-500">{m.profile?.email}</p>
            </div>
            <span className="badge">{m.role}</span>
            {isOwner && m.role !== 'owner' && m.user_id !== user?.id && <button className="btn-outline min-h-[40px] px-3 text-red-600" onClick={() => remove(m.user_id)}>Remove</button>}
          </div>
        ))}
      </div>
      {isOwner && (
        <div className="card space-y-3">
          <h2 className="h2">Add someone</h2>
          <p className="text-sm text-slate-500">They need a Bandwagon account first. Admins manage the club; scanners can only scan tickets.</p>
          <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Role">
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as any)}>
              <option value="scanner">Scanner (gate staff)</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
          <ErrorNote error={error} />
          {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
          <button className="btn-primary" onClick={add} disabled={!email}>Add to club</button>
        </div>
      )}
    </div>
  )
}

function Teams() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [name, setName] = useState('')
  const [sport, setSport] = useState('')
  const [logo, setLogo] = useState<File | null>(null)
  const [currentLogo, setCurrentLogo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const teams = useAsync(async () => {
    const { data, error } = await supabase.from('club_teams').select('*').eq('club_id', clubId).order('sort_order').order('name')
    if (error) throw error
    return data ?? []
  }, [clubId])

  function startNew() {
    setEditing('new'); setName(''); setSport(''); setLogo(null); setCurrentLogo(null); setError(null)
  }
  function startEdit(t: any) {
    setEditing(t.id); setName(t.name); setSport(t.sport ?? ''); setLogo(null); setCurrentLogo(t.logo_path); setError(null)
  }

  async function save() {
    if (!name.trim()) return setError('Give the team a name.')
    setBusy(true)
    setError(null)
    try {
      const logo_path = logo ? await uploadClubImage(clubId, logo, 'team') : currentLogo
      const row = { club_id: clubId, name: name.trim(), sport: sport.trim() || null, logo_path }
      const res = editing === 'new'
        ? await supabase.from('club_teams').insert(row)
        : await supabase.from('club_teams').update(row).eq('id', editing!)
      if (res.error) throw res.error
      setEditing(null)
      teams.reload()
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  async function remove(t: any) {
    if (!confirm(`Delete ${t.name}? Games already set up with this team keep their title but lose the team link.`)) return
    const { error } = await supabase.from('club_teams').delete().eq('id', t.id)
    if (error) return setError(error.message)
    teams.reload()
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">Your teams</h2>
          {editing === null && <button className="btn-primary min-h-[40px]" onClick={startNew}>+ Add team</button>}
        </div>
        <p className="text-sm text-slate-500">Add as many teams as you like. When you create a game, you pick one of these as the home or away side.</p>
        {teams.loading ? <Spinner /> : (teams.data ?? []).length === 0 && editing === null ? (
          <Empty title="No teams yet"><button className="font-semibold text-brand" onClick={startNew}>Add your first team</button></Empty>
        ) : (
          (teams.data ?? []).map((t: any) => (
            <div key={t.id} className="flex min-h-[56px] items-center gap-3 border-b border-slate-100 last:border-0">
              <Crest path={t.logo_path} name={t.name} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{t.name}</p>
                {t.sport && <p className="truncate text-xs text-slate-500">{t.sport}</p>}
              </div>
              <button className="btn-outline min-h-[40px] px-3" onClick={() => startEdit(t)}>Edit</button>
              <button className="btn-outline min-h-[40px] px-3 text-red-600" onClick={() => remove(t)}>Delete</button>
            </div>
          ))
        )}
      </div>
      {editing !== null && (
        <div className="card space-y-3">
          <h2 className="h2">{editing === 'new' ? 'New team' : 'Edit team'}</h2>
          <Field label="Team name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. First Team, U18s, Women's" /></Field>
          <Field label="Sport (optional)"><SportSelect key={String(editing)} value={sport} onChange={setSport} optional /></Field>
          <ImagePicker label="Team logo (optional)" hint="PNG with a transparent background works best. Max 2 MB." currentPath={currentLogo} file={logo} onFile={setLogo} />
          <ErrorNote error={error} />
          <div className="flex gap-2">
            <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save team'}</button>
            <button className="btn-outline" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}


/* ---------- Ticket types: set once here, available on every game ---------- */

interface TypeRow {
  id?: string
  name: string
  description: string
  price: string
  max_per_order: string
  kind: string
  active: boolean
}
const blankType = (): TypeRow => ({ name: '', description: '', price: '0.00', max_per_order: '10', kind: 'general', active: true })

function TicketTypes() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<TypeRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('club_ticket_types').select('*').eq('club_id', clubId).order('sort_order').order('created_at')
    if (error) return setError(error.message)
    setRows(
      (data ?? []).map((r: any) => ({
        id: r.id,
        name: r.name,
        description: r.description ?? '',
        price: centsToDollars(r.price_cents),
        max_per_order: String(r.max_per_order),
        kind: r.kind,
        active: r.active,
      })),
    )
  }
  useEffect(() => {
    load()
  }, [clubId])

  const patch = (i: number, p: Partial<TypeRow>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    setMsg(null)
    if (!r.name.trim()) return setError('Ticket types need a name.')
    const row = {
      club_id: clubId,
      name: r.name.trim(),
      description: r.description.trim() || null,
      price_cents: dollarsToCents(r.price),
      max_per_order: Math.max(1, parseInt(r.max_per_order, 10) || 10),
      kind: r.kind,
      active: r.active,
      sort_order: i,
    }
    const res = r.id
      ? await supabase.from('club_ticket_types').update(row).eq('id', r.id).select('id').single()
      : await supabase.from('club_ticket_types').insert(row).select('id').single()
    if (res.error) return setError(res.error.message)
    patch(i, { id: res.data.id })
    setMsg(`${row.name} saved. It is now on every upcoming game.`)
    setTimeout(() => setMsg(null), 4000)
  }

  if (!rows) return error ? <ErrorNote error={error} /> : <Spinner />

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Set up your ticket types once, for example Adult, Youth or Family. They are added to every game automatically. Changing a price or name
        updates your upcoming games; past games and tickets already sold are not affected. Capacity is still set per game.
      </p>
      {rows.length === 0 && <Empty title="No ticket types yet">Add your first one below, for example "Adult".</Empty>}
      {rows.map((r, i) => (
        <div key={r.id ?? `new-${i}`} className="card space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Name"><input className="input" value={r.name} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
            <Field label="Price ($)"><input className="input" inputMode="decimal" value={r.price} onChange={(e) => patch(i, { price: e.target.value })} /></Field>
            <Field label="Max per order"><input className="input" inputMode="numeric" value={r.max_per_order} onChange={(e) => patch(i, { max_per_order: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Kind">
              <select className="input" value={r.kind} onChange={(e) => patch(i, { kind: e.target.value })}>
                {['general', 'family', 'vip', 'hospitality', 'accessible'].map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Description (optional)"><input className="input" value={r.description} onChange={(e) => patch(i, { description: e.target.value })} /></Field>
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm">Available <Toggle label={`${r.name || 'Ticket type'} available`} checked={r.active} onChange={(v) => patch(i, { active: v })} /></label>
            <div className="flex items-center gap-3">
              {r.id && <span className="text-sm text-slate-500">{formatMoney(dollarsToCents(r.price))}</span>}
              <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
            </div>
          </div>
        </div>
      ))}
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), blankType()])}>+ Add ticket type</button>
    </div>
  )
}

/* ---------- Social links, YouTube ---------- */

function Integrations() {
  const { clubId, data, loading, reload } = useClubRows()
  const [id, setId] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (data?.settings) setId((data.settings.ga4_measurement_id as string | null) ?? '')
  }, [data])
  if (loading || !data) return <Spinner />

  async function save() {
    setError(null)
    setMsg(null)
    const v = id.trim().toUpperCase()
    if (v && !/^G-[A-Z0-9]{4,20}$/.test(v)) return setError('A GA4 Measurement ID looks like G-ABC123DEF4. You can find it in Google Analytics under Admin, Data streams.')
    const { error } = await supabase.from('club_settings').update({ ga4_measurement_id: v || null }).eq('club_id', clubId)
    if (error) return setError(error.message)
    setId(v)
    reload()
    setMsg(v ? 'Saved. Analytics is now running on your club pages.' : 'Analytics removed from your club pages.')
    setTimeout(() => setMsg(null), 4000)
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div>
          <p className="font-bold">Google Analytics 4</p>
          <p className="text-sm text-slate-500">Add your Measurement ID and Bandwagon measures your club pages and ticket sales in your own Google Analytics property.</p>
        </div>
        <Field label="Measurement ID"><input className="input" placeholder="G-XXXXXXXXXX" autoCapitalize="characters" value={id} onChange={(e) => setId(e.target.value)} /></Field>
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <button className="btn-primary" onClick={save}>Save</button>
      </div>
      <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p className="font-bold">Do this once in Google Analytics so sales are credited correctly</p>
        <p>Fans pay on Stripe's page and then come back to your site. Without this step, GA4 can count that return as a visit from Stripe and attribute your sales to "stripe.com / referral" instead of where the fan really came from (Google, Instagram, email and so on).</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>In Google Analytics, open <strong>Admin</strong>, then <strong>Data streams</strong>, and choose your website stream.</li>
          <li>Click <strong>Configure tag settings</strong>, then <strong>Show all</strong>, then <strong>List unwanted referrals</strong>.</li>
          <li>Choose <strong>Add condition</strong>, set it to <strong>Referral domain contains</strong>, and paste the domain below.</li>
          <li>Click <strong>Save</strong>. It applies to new visits within a day.</li>
        </ol>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded-lg bg-white px-3 py-2 font-mono text-sm">checkout.stripe.com</code>
          <button
            className="btn-outline min-h-[40px] px-3"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText('checkout.stripe.com')
                setMsg('Copied checkout.stripe.com')
                setTimeout(() => setMsg(null), 2500)
              } catch {
                /* the domain is shown above to copy by hand */
              }
            }}
          >
            Copy
          </button>
        </div>
        <p className="text-xs text-amber-900">Google calls this the unwanted referrals list. The "configure your domains" cross-domain setting is a different one and won't work here, because Stripe's page can't carry your analytics tag.</p>
      </div>
      <div className="card space-y-2 text-sm text-slate-600">
        <p className="font-bold text-ink">What gets sent</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>page_view</strong> for your club page, each tab, game pages and checkout.</li>
          <li><strong>view_item</strong> when a fan opens a game, with its ticket types and prices.</li>
          <li><strong>begin_checkout</strong> when a fan heads to payment for tickets, a season ticket or a membership.</li>
          <li><strong>purchase</strong> when payment is confirmed, with the order number, total, booking fee and items. These are standard GA4 e-commerce events, so Monetization reports work.</li>
        </ul>
        <p className="font-bold text-ink">Good to know</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Payment happens on Stripe's own page, so Bandwagon reports the purchase when the fan comes back to your confirmation page. A fan who closes the tab right after paying may not be counted.</li>
          <li>Renewals, refunds and door sales happen away from the website, so they are not reported.</li>
          <li>Events appear within a few minutes in Reports, Realtime. Use DebugView to check them.</li>
          <li><strong>Fans are asked first.</strong> Bandwagon shows a cookie banner and only loads Google Analytics for fans who accept. Fans who decline, and browsers sending the Global Privacy Control signal, are not measured, so your numbers will be lower than your real traffic.</li>
          <li>Advertising features (Google signals and ad personalization) are switched off for your club pages.</li>
          <li>You are the owner of your Google Analytics data, so mention analytics in your own privacy notice too.</li>
        </ul>
      </div>
      <AdPixels />
    </div>
  )
}

/* ---------- Advertising pixels: Google Ads, Meta, TikTok, Snapchat, OpenAI ---------- */

const AD_FIELDS: { key: string; label: string; placeholder: string; re: RegExp; hint: string; transform?: (v: string) => string }[] = [
  { key: 'google_ads_id', label: 'Google Ads conversion ID', placeholder: 'AW-123456789', re: /^AW-[0-9]{6,15}$/, hint: 'In Google Ads, open Goals, Conversions, then your website conversion action and "Tag setup". The ID starts with AW-.', transform: (v) => v.toUpperCase() },
  { key: 'google_ads_label', label: 'Google Ads conversion label', placeholder: 'AbC-D_efG-h12', re: /^[A-Za-z0-9_-]{6,40}$/, hint: 'Shown next to the ID in the same place. Needed to count purchases as conversions.' },
  { key: 'meta_pixel_id', label: 'Meta (Facebook and Instagram) Pixel ID', placeholder: '1234567890123456', re: /^[0-9]{8,20}$/, hint: 'In Meta Events Manager, choose your data source (Pixel). The ID is the number under its name.' },
  { key: 'tiktok_pixel_id', label: 'TikTok Pixel ID', placeholder: 'C1ABC2DEF3GHI4JKL5MN', re: /^[A-Z0-9]{10,30}$/, hint: 'In TikTok Ads Manager, open Tools, Events, then your web events data source.', transform: (v) => v.toUpperCase() },
  { key: 'snap_pixel_id', label: 'Snapchat Pixel ID', placeholder: '12345678-abcd-1234-abcd-1234567890ab', re: /^[0-9a-fA-F-]{36}$/, hint: 'In Snapchat Ads Manager, open Events Manager and choose your Snap Pixel. The ID is a long code with dashes.' },
  { key: 'openai_pixel_id', label: 'OpenAI Ads (ChatGPT) Pixel ID', placeholder: 'Your Pixel ID', re: /^[A-Za-z0-9_-]{6,64}$/, hint: 'In OpenAI Ads Manager, open Conversions, create a data source for your website and copy its Pixel ID.' },
]

function AdPixels() {
  const { clubId, data, loading, reload } = useClubRows()
  const [vals, setVals] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!data?.settings) return
    const v: Record<string, string> = {}
    for (const f of AD_FIELDS) v[f.key] = ((data.settings as any)[f.key] as string | null) ?? ''
    setVals(v)
  }, [data])
  if (loading || !data) return <Spinner />

  async function save() {
    setError(null)
    setMsg(null)
    const out: Record<string, string | null> = {}
    for (const f of AD_FIELDS) {
      const raw = (vals[f.key] ?? '').trim()
      const v = f.transform ? f.transform(raw) : raw
      if (v && !f.re.test(v)) return setError(`${f.label} doesn't look right. ${f.hint}`)
      out[f.key] = v || null
    }
    if (out.google_ads_label && !out.google_ads_id) return setError('Add the Google Ads conversion ID too, or clear the label.')
    const { error } = await supabase.from('club_settings').update(out).eq('club_id', clubId)
    if (error) return setError(error.message)
    reload()
    setMsg('Saved. Pixels run for fans who accept advertising cookies.')
    setTimeout(() => setMsg(null), 4000)
  }

  return (
    <>
      <div className="card space-y-3">
        <div>
          <p className="font-bold">Advertising pixels</p>
          <p className="text-sm text-slate-500">Add your own ad account pixels so Google, Meta, TikTok, Snapchat and OpenAI can see which ads lead to ticket sales on your club pages. Leave any you don't use empty.</p>
        </div>
        {AD_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input className="input" placeholder={f.placeholder} autoCapitalize="off" autoCorrect="off" spellCheck={false} value={vals[f.key] ?? ''} onChange={(e) => setVals((p) => ({ ...p, [f.key]: e.target.value }))} />
            <span className="mt-1 block text-xs text-slate-500">{f.hint}</span>
          </Field>
        ))}
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <button className="btn-primary" onClick={save}>Save</button>
      </div>
      <div className="card space-y-2 text-sm text-slate-600">
        <p className="font-bold text-ink">What gets sent</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>A page view for your club page, each tab, game pages and checkout.</li>
          <li>When a fan opens a game, starts checkout, and when payment is confirmed. Purchases include the order total, currency and items, so ad platforms can optimize for sales.</li>
          <li>Google Ads counts a sale as a conversion only if you add the conversion label.</li>
        </ul>
        <p className="font-bold text-ink">Good to know</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Fans are asked first.</strong> Pixels load only for fans who accept advertising cookies in Bandwagon's cookie banner. Fans who decline, and browsers sending the Global Privacy Control signal, are not measured, so your ad reports will show fewer conversions than really happened.</li>
          <li>Payment happens on Stripe's page, so a purchase is reported when the fan returns to your confirmation page. A fan who closes the tab right after paying may not be counted. Renewals, refunds and door sales are not reported.</li>
          <li>Only your own pixels run, and only on your club's pages. Bandwagon never sends one club's visitors to another club's pixel.</li>
          <li>Snapchat sends every event to every pixel on a page, so if a visitor browses two clubs that both use Snapchat in one visit, only the first club's pixel runs.</li>
          <li>You are responsible for your ad accounts and their terms, including a privacy notice that mentions advertising. These pixels send personal information (such as IP address and purchase details) to the ad platforms.</li>
          <li>Use each platform's test tool to check events: Google Tag Assistant, Meta Pixel Helper, TikTok Pixel Helper, Snap Pixel Helper, and OpenAI's Ads Manager event view. Accept advertising cookies on your own browser first.</li>
        </ul>
      </div>
    </>
  )
}

function SocialTab() {
  const { clubId, data, loading, reload } = useClubRows()
  const [links, setLinks] = useState<Record<string, string>>({})
  // 'club' edits the club's default links; a team id edits that team's own links.
  const [scope, setScope] = useState<string>('club')
  const [teams, setTeams] = useState<{ id: string; name: string; social_links: Record<string, string>; website_url: string }[]>([])
  const [website, setWebsite] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ytInput, setYtInput] = useState('')
  const [ytBusy, setYtBusy] = useState(false)

  useEffect(() => {
    supabase.from('club_teams').select('id, name, social_links, website_url').eq('club_id', clubId).eq('active', true).order('sort_order').order('name').then(({ data: t }) => {
      setTeams(((t ?? []) as any[]).map((x) => ({ id: x.id, name: x.name, social_links: x.social_links ?? {}, website_url: x.website_url ?? '' })))
    })
  }, [clubId])
  const clubLinks = ((data?.settings?.social_links as Record<string, string>) ?? {}) as Record<string, string>
  useEffect(() => {
    if (!data?.settings) return
    setLinks(scope === 'club' ? clubLinks : teams.find((t) => t.id === scope)?.social_links ?? {})
    setWebsite(scope === 'club' ? ((data.settings.website_url as string | null) ?? '') : teams.find((t) => t.id === scope)?.website_url ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, scope, teams])
  if (loading || !data) return <Spinner />
  const connected = data.settings?.youtube_channel_id as string | null

  async function saveLinks() {
    setError(null)
    setMsg(null)
    try {
      const clean: Record<string, string> = {}
      for (const s of SOCIALS) {
        const v = normalizeSocial(s.key, links[s.key] ?? '')
        if (v) clean[s.key] = v
      }
      if (website.trim() && !safeWebsite(website)) throw new Error("That website address doesn't look right.")
      const site = safeWebsite(website)
      const { error } = scope === 'club'
        ? await supabase.from('club_settings').update({ social_links: clean, website_url: site }).eq('club_id', clubId)
        : await supabase.from('club_teams').update({ social_links: clean, website_url: site }).eq('id', scope).eq('club_id', clubId)
      if (error) throw error
      setLinks(clean)
      setWebsite(site ?? '')
      if (scope !== 'club') setTeams((l) => l.map((t) => (t.id === scope ? { ...t, social_links: clean, website_url: site ?? '' } : t)))
      else reload()
      setMsg(scope === 'club' ? 'Website and social links saved.' : `Links for ${teams.find((t) => t.id === scope)?.name} saved.`)
      setTimeout(() => setMsg(null), 3000)
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function connectYoutube() {
    setError(null)
    setMsg(null)
    setYtBusy(true)
    try {
      await callFn('club-feed', { action: 'connect', club_id: clubId, input: ytInput || clubLinks.youtube || '' })
      setYtInput('')
      reload()
      setMsg('YouTube connected. A YouTube tab now shows on your club page.')
    } catch (e: any) {
      setError(e.message)
    }
    setYtBusy(false)
  }

  async function disconnectYoutube() {
    setError(null)
    setYtBusy(true)
    try {
      await callFn('club-feed', { action: 'disconnect', club_id: clubId })
      reload()
      setMsg('YouTube disconnected. The YouTube tab is hidden.')
    } catch (e: any) {
      setError(e.message)
    }
    setYtBusy(false)
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h2 className="h2">Website &amp; social links</h2>
        <p className="text-sm text-slate-500">Shown as buttons at the top of your club page. Paste a link or just your handle.</p>
        {teams.length > 1 && (
          <Field label="Links for" hint="Each team can have its own website and links. A team with none uses the club's, and if only one set is filled in, it is shown for every team.">
            <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="club">All teams (club default)</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}{Object.values(t.social_links ?? {}).some((v) => String(v).trim()) || t.website_url ? ' ✓' : ''}</option>)}
            </select>
          </Field>
        )}
        <Field label="Website"><input className="input" inputMode="url" placeholder="example.com" value={website} onChange={(e) => setWebsite(e.target.value)} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SOCIALS.map((s) => (
            <Field key={s.key} label={s.label}>
              <input className="input" placeholder={s.placeholder} value={links[s.key] ?? ''} onChange={(e) => setLinks((l) => ({ ...l, [s.key as SocialKey]: e.target.value }))} />
            </Field>
          ))}
        </div>
        <button className="btn-primary" onClick={saveLinks}>{scope === 'club' ? 'Save links' : `Save ${teams.find((t) => t.id === scope)?.name ?? 'team'}`}</button>
      </div>

      <div className="card space-y-3">
        <h2 className="h2">YouTube videos</h2>
        <p className="text-sm text-slate-500">Connect your channel to show your latest videos on a <strong>YouTube</strong> tab on your club page.</p>
        {connected ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-green-700">Connected. Your YouTube tab is showing.</p>
            <button className="btn-outline min-h-[40px]" onClick={disconnectYoutube} disabled={ytBusy}>Disconnect</button>
          </div>
        ) : (
          <div className="space-y-2">
            <Field label="YouTube channel link" hint="For example https://www.youtube.com/@yourclub. Save your links first to reuse the YouTube one above.">
              <input className="input" placeholder={clubLinks.youtube || 'https://www.youtube.com/@yourclub'} value={ytInput} onChange={(e) => setYtInput(e.target.value)} />
            </Field>
            <button className="btn-primary" onClick={connectYoutube} disabled={ytBusy}>{ytBusy ? 'Connecting…' : 'Connect YouTube'}</button>
          </div>
        )}
      </div>

      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
    </div>
  )
}


/* ---------- Season tickets: options, prices and benefits, plus the on-sale switch ---------- */

interface SeasonRow {
  id?: string
  key: string
  name: string
  price: string
  benefits: string
  active: boolean
  validUntil: string
  savedUntil?: string
  createdAt?: string
  saleStarts: string
}

/** Season ticket options grouped by the year they were added to the year they expire, newest first.
 *  Groups use saved values, so a row only moves when it is saved. Unsaved rows sit in their own group at the top. */
function seasonGroups(rows: SeasonRow[]) {
  const now = new Date().getFullYear()
  const map = new Map<string, { key: string; label: string; start: number; end: number; items: { r: SeasonRow; i: number }[] }>()
  rows.forEach((r, i) => {
    let key: string, label: string, start: number, end: number
    if (!r.id) {
      key = 'new'; label = 'New (not saved yet)'; start = Infinity; end = Infinity
    } else {
      start = r.createdAt ? new Date(r.createdAt).getFullYear() : now
      const until = r.savedUntil ? Number(r.savedUntil.slice(0, 4)) : null
      end = until ?? Infinity
      key = `${start}-${until ?? 'open'}`
      label = until === null ? `${start} – no end date` : until === start ? String(start) : `${start} – ${until}`
    }
    if (!map.has(key)) map.set(key, { key, label, start, end, items: [] })
    map.get(key)!.items.push({ r, i })
  })
  return [...map.values()].sort((a, b) => b.end - a.end || b.start - a.start)
}

function SeasonTickets() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [onSale, setOnSale] = useState<boolean | null>(null)
  const [tz, setTz] = useState(DEFAULT_TZ)
  const [rows, setRows] = useState<SeasonRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      const [s, p] = await Promise.all([
        supabase.from('club_settings').select('season_tickets_on_sale, timezone').eq('club_id', clubId).maybeSingle(),
        supabase.from('season_passes').select('*').eq('club_id', clubId).order('sort_order').order('created_at'),
      ])
      if (s.error || p.error) return setError((s.error ?? p.error)!.message)
      setOnSale(!!s.data?.season_tickets_on_sale)
      const zone = s.data?.timezone ?? DEFAULT_TZ
      setTz(zone)
      setRows(
        (p.data ?? []).map((r: any) => ({
          id: r.id,
          key: r.id,
          name: r.name,
          price: centsToDollars(r.price_cents),
          benefits: r.benefits_html ?? '',
          active: r.active,
          validUntil: r.valid_until ?? '',
          savedUntil: r.valid_until ?? '',
          saleStarts: r.sale_starts_at ? utcToLocalInput(r.sale_starts_at, zone) : '',
          createdAt: r.created_at,
        })),
      )
    })()
  }, [clubId])

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(null), 4000)
  }
  const patch = (i: number, p: Partial<SeasonRow>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function toggleSale(v: boolean) {
    setError(null)
    const { error } = await supabase.from('club_settings').update({ season_tickets_on_sale: v }).eq('club_id', clubId)
    if (error) return setError(error.message)
    setOnSale(v)
    flash(v ? 'Season tickets are on sale.' : 'Season tickets are off sale. Your options are saved.')
  }

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.name.trim()) return setError('Give the season ticket a name.')
    if (r.saleStarts && r.validUntil && r.saleStarts.slice(0, 10) > r.validUntil) return setError('The on-sale date must be on or before the valid-through date.')
    if (r.id && r.validUntil && r.validUntil !== (r.savedUntil ?? '') && !window.confirm(`Existing holders of "${r.name.trim()}" will lose their unused tickets for games after ${r.validUntil}. Save this end date?`)) return
    const row = {
      club_id: clubId,
      name: r.name.trim(),
      price_cents: dollarsToCents(r.price),
      benefits_html: r.benefits || null,
      active: r.active,
      valid_until: r.validUntil || null,
      sale_starts_at: r.saleStarts ? localInputToUtc(r.saleStarts, tz) : null,
      sort_order: i,
    }
    const res = r.id
      ? await supabase.from('season_passes').update(row).eq('id', r.id).select('id').single()
      : await supabase.from('season_passes').insert(row).select('id').single()
    if (res.error) return setError(res.error.message)
    patch(i, { id: res.data.id, savedUntil: r.validUntil, createdAt: r.createdAt ?? new Date().toISOString() })
    flash(`${row.name} saved.`)
  }

  async function remove(i: number) {
    const r = rows![i]
    if (!r.id) return setRows((l) => l!.filter((_, j) => j !== i))
    if (!window.confirm(`Delete "${r.name}"? This cannot be undone.`)) return
    setError(null)
    const { error } = await supabase.from('season_passes').delete().eq('id', r.id)
    if (error) return setError('This season ticket can\'t be deleted because it has been sold. Turn off "Show on club page" instead.')
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows || onSale === null) return error ? <ErrorNote error={error} /> : <Spinner />

  return (
    <div className="space-y-3">
      <div className="card flex items-center justify-between gap-4">
        <div>
          <p className="font-bold">Season tickets on sale</p>
          <p className="text-sm text-slate-500">
            {onSale
              ? 'Fans can see your season ticket options on your club page.'
              : 'Off. Your options stay saved, and your club page says season tickets are not on sale yet.'}
          </p>
        </div>
        <Toggle label="Season tickets on sale" checked={onSale} onChange={toggleSale} />
      </div>

      {rows.length === 0 && <Empty title="No season tickets yet">Add your first option below, for example "Adult season ticket".</Empty>}

      {seasonGroups(rows).map((g, gi) => (
        <details key={g.key} open={gi === 0 || g.key === 'new'} className="group space-y-3">
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-xl bg-slate-100 px-4 py-2 font-bold [&::-webkit-details-marker]:hidden">
            <span>{g.label} <span className="font-normal text-slate-500">· {g.items.length} option{g.items.length === 1 ? '' : 's'}</span></span>
            <span aria-hidden className="text-lg leading-none transition-transform group-open:rotate-180">⌄</span>
          </summary>
          <div className="mt-3 space-y-3">
          {g.items.map(({ r, i }) => (
            <div key={r.key} className="card space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Name"><input className="input" value={r.name} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
                <Field label="Price ($)"><input className="input" inputMode="decimal" value={r.price} onChange={(e) => patch(i, { price: e.target.value })} /></Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="On sale from (optional)">
                  <input className="input" type="datetime-local" value={r.saleStarts} onChange={(e) => patch(i, { saleStarts: e.target.value })} />
                </Field>
                <Field label="Valid through (optional)">
                  <input className="input" type="date" value={r.validUntil} onChange={(e) => patch(i, { validUntil: e.target.value })} />
                </Field>
              </div>
              <p className="-mt-1 text-xs text-slate-500">{r.saleStarts ? `Fans can see it now and buy it from this date and time (${tz.replace(/_/g, ' ')}).` : 'Leave "On sale from" empty to sell it straight away.'}</p>
              <p className="-mt-1 text-xs text-slate-500">
                {r.validUntil
                  ? 'Valid through the end of this day. After it, this season ticket stops being sold and games after it are not added. When you save, existing holders lose their unused tickets for any games after this date.'
                  : 'Leave empty if it has no end date. Games you add later are added to season ticket holders automatically.'}
              </p>
              <RichEditor label="Benefits" value={r.benefits} onChange={(html) => patch(i, { benefits: html })} />
              <div className="flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm">Show on club page <Toggle label={`${r.name || 'Season ticket'} shown`} checked={r.active} onChange={(v) => patch(i, { active: v })} /></label>
                <div className="flex items-center gap-2">
                  <button className="min-h-[40px] px-2 text-sm font-semibold text-red-600" onClick={() => remove(i)}>Delete</button>
                  <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
                </div>
              </div>
            </div>
          ))}
          </div>
        </details>
      ))}

      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), { key: `new-${Date.now()}`, name: '', price: '0.00', benefits: '', active: true, validUntil: '', saleStarts: '' }])}>+ Add season ticket</button>
    </div>
  )
}


/* ---------- Memberships: yearly subscription options, prices and benefits, plus the on-sale switch ---------- */

interface MemberRow {
  id?: string
  key: string
  name: string
  price: string
  benefits: string
  discount: string
  seats: string
  active: boolean
}

function Memberships() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [onSale, setOnSale] = useState<boolean | null>(null)
  const [rows, setRows] = useState<MemberRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      const [s, p] = await Promise.all([
        supabase.from('club_settings').select('memberships_on_sale').eq('club_id', clubId).maybeSingle(),
        supabase.from('membership_plans').select('*').eq('club_id', clubId).order('sort_order').order('created_at'),
      ])
      if (s.error || p.error) return setError((s.error ?? p.error)!.message)
      setOnSale(!!s.data?.memberships_on_sale)
      setRows(
        (p.data ?? []).map((r: any) => ({
          id: r.id,
          key: r.id,
          name: r.name,
          price: centsToDollars(r.price_cents),
          benefits: r.benefits_html ?? '',
          discount: String(r.ticket_discount_percent ?? 0),
          seats: String(r.included_season_tickets ?? 0),
          active: r.active,
        })),
      )
    })()
  }, [clubId])

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(null), 4000)
  }
  const patch = (i: number, p: Partial<MemberRow>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function toggleSale(v: boolean) {
    setError(null)
    const { error } = await supabase.from('club_settings').update({ memberships_on_sale: v }).eq('club_id', clubId)
    if (error) return setError(error.message)
    setOnSale(v)
    flash(v ? 'Memberships are on sale.' : 'Memberships are off sale. Your options are saved.')
  }

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.name.trim()) return setError('Give the membership a name.')
    const disc = Math.round(Number(r.discount || 0))
    if (!(disc >= 0 && disc <= 100)) return setError('The ticket discount must be between 0 and 100.')
    const seats = Math.round(Number(r.seats || 0))
    if (!(seats >= 0 && seats <= 20)) return setError('Included season tickets must be between 0 and 20.')
    const row = {
      club_id: clubId,
      name: r.name.trim(),
      price_cents: dollarsToCents(r.price),
      ticket_discount_percent: disc,
      included_season_tickets: seats,
      benefits_html: r.benefits || null,
      active: r.active,
      sort_order: i,
    }
    const res = r.id
      ? await supabase.from('membership_plans').update(row).eq('id', r.id).select('id').single()
      : await supabase.from('membership_plans').insert(row).select('id').single()
    if (res.error) return setError(res.error.message)
    patch(i, { id: res.data.id })
    flash(`${row.name} saved.`)
  }

  async function remove(i: number) {
    const r = rows![i]
    if (!r.id) return setRows((l) => l!.filter((_, j) => j !== i))
    if (!window.confirm(`Delete "${r.name}"? This cannot be undone.`)) return
    setError(null)
    const { error } = await supabase.from('membership_plans').delete().eq('id', r.id)
    if (error) return setError('This membership can\'t be deleted because people have joined. Turn off "Show on club page" instead.')
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows || onSale === null) return error ? <ErrorNote error={error} /> : <Spinner />

  return (
    <div className="space-y-3">
      <div className="card flex items-center justify-between gap-4">
        <div>
          <p className="font-bold">Memberships on sale</p>
          <p className="text-sm text-slate-500">
            {onSale
              ? 'Fans can see and join your memberships on your club page.'
              : 'Off. Your options stay saved, and your club page says memberships are not on sale yet.'}
          </p>
        </div>
        <Toggle label="Memberships on sale" checked={onSale} onChange={toggleSale} />
      </div>

      {rows.length === 0 && <Empty title="No memberships yet">Add your first option below, for example "Supporter membership". Members are billed once a year until they cancel.</Empty>}

      {rows.map((r, i) => (
        <div key={r.key} className="card space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Name"><input className="input" value={r.name} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
            <Field label="Price per year ($)"><input className="input" inputMode="decimal" value={r.price} onChange={(e) => patch(i, { price: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Single-game ticket discount (%)" hint="Percent off single-game tickets for members. 0 for none.">
              <input className="input" inputMode="numeric" placeholder="0" value={r.discount} onChange={(e) => patch(i, { discount: e.target.value.replace(/[^0-9]/g, '') })} />
            </Field>
            <Field label="Season tickets included" hint="Seats added to the member's wallet for every game, including games added later. 0 for none.">
              <input className="input" inputMode="numeric" placeholder="0" value={r.seats} onChange={(e) => patch(i, { seats: e.target.value.replace(/[^0-9]/g, '') })} />
            </Field>
          </div>
          <RichEditor label="Benefits" value={r.benefits} onChange={(html) => patch(i, { benefits: html })} />
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">Show on club page <Toggle label={`${r.name || 'Membership'} shown`} checked={r.active} onChange={(v) => patch(i, { active: v })} /></label>
            <div className="flex items-center gap-2">
              <button className="min-h-[40px] px-2 text-sm font-semibold text-red-600" onClick={() => remove(i)}>Delete</button>
              <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
            </div>
          </div>
        </div>
      ))}

      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), { key: `new-${Date.now()}`, name: '', price: '0.00', benefits: '', discount: '0', seats: '0', active: true }])}>+ Add membership</button>
    </div>
  )
}


/* ---------- Venues: name, address, services offered and rules ---------- */

interface VenueRow {
  id?: string
  key: string
  name: string
  address: string
  facilities: string[]
  rules: string
}

function Venues() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<VenueRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('club_venues').select('*').eq('club_id', clubId).order('sort_order').order('created_at').then(({ data, error }) => {
      if (error) return setError(error.message)
      setRows((data ?? []).map((r: any) => ({ id: r.id, key: r.id, name: r.name, address: r.address ?? '', facilities: r.facilities ?? [], rules: r.rules_html ?? '' })))
    })
  }, [clubId])

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(null), 4000)
  }
  const patch = (i: number, p: Partial<VenueRow>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))
  const tick = (i: number, k: string) => {
    const cur = rows![i].facilities
    patch(i, { facilities: cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k] })
  }

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.name.trim()) return setError('Give the venue a name.')
    const row = {
      club_id: clubId,
      name: r.name.trim(),
      address: r.address.trim() || null,
      facilities: r.facilities,
      rules_html: r.rules || null,
      sort_order: i,
    }
    const res = r.id
      ? await supabase.from('club_venues').update(row).eq('id', r.id).select('id').single()
      : await supabase.from('club_venues').insert(row).select('id').single()
    if (res.error) return setError(res.error.message)
    patch(i, { id: res.data.id })
    flash(`${row.name} saved.`)
  }

  async function remove(i: number) {
    const r = rows![i]
    if (!r.id) return setRows((l) => l!.filter((_, j) => j !== i))
    if (!window.confirm(`Delete "${r.name}"? This cannot be undone.`)) return
    const { error } = await supabase.from('club_venues').delete().eq('id', r.id)
    if (error) return setError(error.message)
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows) return error ? <ErrorNote error={error} /> : <Spinner />

  return (
    <div className="space-y-3">
      {rows.length === 0 && <Empty title="No venues yet">Add the grounds where you play. Fans see them on a Venue tab on your club page.</Empty>}
      {rows.map((r, i) => (
        <div key={r.key} className="card space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Venue name"><input className="input" value={r.name} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
            <Field label="Address"><input className="input" value={r.address} placeholder="Street, city, state" onChange={(e) => patch(i, { address: e.target.value })} /></Field>
          </div>
          <div>
            <span className="label">Available facilities</span>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {FACILITIES.map((f) => (
                <label key={f.key} className="flex min-h-[40px] cursor-pointer items-center gap-3 text-[15px]">
                  <input type="checkbox" className="h-5 w-5 rounded border-slate-300 accent-brand" checked={r.facilities.includes(f.key)} onChange={() => tick(i, f.key)} />
                  {f.label}
                </label>
              ))}
            </div>
          </div>
          <RichEditor label="Venue rules" value={r.rules} onChange={(html) => patch(i, { rules: html })} />
          <div className="flex items-center justify-end gap-2">
            <button className="min-h-[40px] px-2 text-sm font-semibold text-red-600" onClick={() => remove(i)}>Delete</button>
            <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
          </div>
        </div>
      ))}
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), { key: `new-${Date.now()}`, name: '', address: '', facilities: [], rules: '' }])}>+ Add venue</button>
    </div>
  )
}


/* ---------- Sponsors: logo, name and website, shown at the bottom of every club page tab ---------- */

interface SponsorRow {
  id?: string
  key: string
  name: string
  website: string
  logoPath: string | null
  file: File | null
}

function Sponsors() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<SponsorRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('club_sponsors').select('*').eq('club_id', clubId).order('sort_order').order('created_at').then(({ data, error }) => {
      if (error) return setError(error.message)
      setRows((data ?? []).map((r: any) => ({ id: r.id, key: r.id, name: r.name, website: r.website_url ?? '', logoPath: r.logo_path, file: null })))
    })
  }, [clubId])

  const flash = (m: string) => {
    setMsg(m)
    setTimeout(() => setMsg(null), 4000)
  }
  const patch = (i: number, p: Partial<SponsorRow>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.name.trim()) return setError('Give the sponsor a name.')
    if (r.website.trim() && !safeWebsite(r.website)) return setError('That website address doesn\'t look right.')
    try {
      const logo_path = r.file ? await uploadClubImage(clubId, r.file, 'sponsor') : r.logoPath
      const row = { club_id: clubId, name: r.name.trim(), logo_path, website_url: safeWebsite(r.website), sort_order: i }
      const res = r.id
        ? await supabase.from('club_sponsors').update(row).eq('id', r.id).select('id').single()
        : await supabase.from('club_sponsors').insert(row).select('id').single()
      if (res.error) throw res.error
      patch(i, { id: res.data.id, logoPath: logo_path, file: null })
      flash(`${row.name} saved.`)
    } catch (e: any) {
      setError(e.message ?? 'Could not save.')
    }
  }

  async function remove(i: number) {
    const r = rows![i]
    if (!r.id) return setRows((l) => l!.filter((_, j) => j !== i))
    if (!window.confirm(`Remove "${r.name}"?`)) return
    const { error } = await supabase.from('club_sponsors').delete().eq('id', r.id)
    if (error) return setError(error.message)
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows) return error ? <ErrorNote error={error} /> : <Spinner />

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Sponsors show in a grid at the bottom of every section of your club page.</p>
      {rows.length === 0 && <Empty title="No sponsors yet">Add a sponsor's logo, name and website.</Empty>}
      {rows.map((r, i) => (
        <div key={r.key} className="card space-y-3">
          <ImagePicker label="Sponsor logo" hint="PNG with a transparent background works best. Max 2 MB." currentPath={r.logoPath} file={r.file} onFile={(f) => patch(i, { file: f })} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Sponsor name"><input className="input" value={r.name} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
            <Field label="Website"><input className="input" inputMode="url" placeholder="example.com" value={r.website} onChange={(e) => patch(i, { website: e.target.value })} /></Field>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button className="min-h-[40px] px-2 text-sm font-semibold text-red-600" onClick={() => remove(i)}>Delete</button>
            <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
          </div>
        </div>
      ))}
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), { key: `new-${Date.now()}`, name: '', website: '', logoPath: null, file: null }])}>+ Add sponsor</button>
    </div>
  )
}
