import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { callFn, supabase, uploadClubImage } from '../../lib/supabase'
import { ImagePicker } from '../../components/Branding'
import { useAuth } from '../../lib/auth'
import { centsToDollars, dollarsToCents, fmtDate, fmtTime, formatMoney, localInputToUtc, utcToLocalInput, DEFAULT_TZ } from '../../lib/format'
import { GamesImport } from '../../components/GamesImport'
import { Empty, ErrorNote, Field, Modal, Spinner, Toggle, useAsync } from '../../components/ui'

const STATUS_LABEL: Record<string, string> = { draft: 'Hidden', on_sale: 'On sale', closed: 'Sales closed', cancelled: 'Cancelled' }

export function GamesList() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all' | 'cancelled'>('upcoming')
  const [q, setQ] = useState('')
  const [importing, setImporting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [delError, setDelError] = useState<string | null>(null)

  const d = useAsync(async () => {
    const [games, products, orders, settings, teams] = await Promise.all([
      supabase.from('games').select('id, title, opponent, competition, is_home, venue, starts_at, status').eq('club_id', clubId).order('starts_at'),
      supabase.from('ticket_products').select('game_id, sold_count').eq('club_id', clubId),
      supabase.from('orders').select('game_id, total_cents, refunded_cents').eq('club_id', clubId).in('status', ['paid', 'partially_refunded']),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
      supabase.from('club_teams').select('id, name').eq('club_id', clubId).eq('active', true).order('sort_order').order('name'),
    ])
    if (games.error) throw games.error
    return { games: games.data ?? [], products: products.data ?? [], orders: orders.data ?? [], tz: settings.data?.timezone ?? DEFAULT_TZ, teams: teams.data ?? [] }
  }, [clubId])

  async function toggle(g: any) {
    await supabase.from('games').update({ status: g.status === 'draft' ? 'on_sale' : 'draft' }).eq('id', g.id)
    d.reload()
  }

  async function deleteSelected(list: any[]) {
    const ids = list.filter((g) => picked.has(g.id)).map((g) => g.id)
    if (ids.length === 0) return
    if (!window.confirm(`Delete ${ids.length} game${ids.length === 1 ? '' : 's'}? This cannot be undone.`)) return
    setDeleting(true)
    setDelError(null)
    setNotice(null)
    let removed = 0
    const blocked: string[] = []
    const bulk = await supabase.from('games').delete().in('id', ids)
    if (!bulk.error) removed = ids.length
    else {
      // At least one game has tickets or orders. Delete one by one so the rest still go.
      for (const id of ids) {
        const r = await supabase.from('games').delete().eq('id', id)
        if (!r.error) removed++
        else if (r.error.code === '23503') blocked.push(list.find((g) => g.id === id)?.title ?? 'A game')
        else {
          setDelError(r.error.message)
          break
        }
      }
    }
    setDeleting(false)
    setPicked(new Set())
    setNotice(
      `${removed} game${removed === 1 ? '' : 's'} deleted.` +
        (blocked.length ? ` ${blocked.length} could not be deleted because tickets have been sold or issued for ${blocked.length === 1 ? 'it' : 'them'}: ${blocked.slice(0, 5).join(', ')}${blocked.length > 5 ? '…' : ''}. To call off a game that has sold tickets, open it and use Cancel game.` : ''),
    )
    d.reload()
  }

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { games, products, orders, tz, teams } = d.data!
  const now = Date.now()
  const rows = games
    // Cancelled games live in their own tab and stay out of the others.
    .filter((g: any) => (filter === 'cancelled') === (g.status === 'cancelled'))
    .filter((g: any) => (filter === 'all' || filter === 'cancelled' ? true : filter === 'upcoming' ? new Date(g.starts_at).getTime() >= now - 6 * 3600e3 : new Date(g.starts_at).getTime() < now - 6 * 3600e3))
    .filter((g: any) => !q || `${g.title} ${g.opponent ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="page space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="h1">Games</h1>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center [&>*]:justify-center [&>*]:whitespace-nowrap [&>*]:text-center">
          <button className="btn-outline" onClick={() => setImporting(true)}>Import CSV</button>
          <Link to="/admin/games/new" className="btn-primary">New game</Link>
        </div>
      </div>
      {notice && <p className="text-sm font-semibold text-green-700">{notice}</p>}
      <GamesImport
        open={importing}
        onClose={() => setImporting(false)}
        clubId={clubId}
        clubName={activeClub!.club.name}
        teams={teams}
        tz={tz}
        onDone={(n) => {
          setImporting(false)
          setNotice(`${n} game${n === 1 ? '' : 's'} imported.`)
          d.reload()
        }}
      />
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-xs" placeholder="Search games" aria-label="Search games" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
          {(['upcoming', 'past', 'all', 'cancelled'] as const).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={`${filter === k ? 'btn-primary' : 'btn-outline'} shrink-0 whitespace-nowrap capitalize`}>{k}</button>
          ))}
        </div>
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-h-[40px] items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5 accent-brand"
              checked={rows.every((g: any) => picked.has(g.id))}
              onChange={(e) => setPicked(e.target.checked ? new Set([...picked, ...rows.map((g: any) => g.id)]) : new Set([...picked].filter((id) => !rows.some((g: any) => g.id === id))))}
            />
            Select all {rows.length}
          </label>
          {picked.size > 0 && (
            <button className="min-h-[40px] rounded-xl bg-red-600 px-4 text-sm font-bold text-white disabled:opacity-60" disabled={deleting} onClick={() => deleteSelected(games)}>
              {deleting ? 'Deleting…' : `Delete ${picked.size} selected`}
            </button>
          )}
        </div>
      )}
      <ErrorNote error={delError} />
      {rows.length === 0 ? (
        <Empty title="No games here"><Link to="/admin/games/new" className="font-semibold text-brand">Create your first game</Link></Empty>
      ) : (
        <div className="space-y-2">
          {rows.map((g: any) => {
            const sold = products.filter((p: any) => p.game_id === g.id).reduce((s: number, p: any) => s + p.sold_count, 0)
            const rev = orders.filter((o: any) => o.game_id === g.id).reduce((s: number, o: any) => s + o.total_cents - o.refunded_cents, 0)
            return (
              <div key={g.id} className="card flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  aria-label={`Select ${g.title}`}
                  className="h-5 w-5 shrink-0 accent-brand"
                  checked={picked.has(g.id)}
                  onChange={(e) => setPicked((p) => { const n = new Set(p); e.target.checked ? n.add(g.id) : n.delete(g.id); return n })}
                />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-bold">{g.title}</p>
                  <p className="text-sm text-slate-500">
                    {fmtDate(g.starts_at, tz)} · {fmtTime(g.starts_at, tz)}{g.venue ? ` · ${g.venue}` : ''}
                  </p>
                  <p className="text-sm">
                    <span className="badge mr-2">{STATUS_LABEL[g.status]}</span>
                    {sold} sold · {formatMoney(rev)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {g.status !== 'cancelled' && (
                    <label className="flex items-center gap-2 text-sm">
                      Display <Toggle label={`Display ${g.title}`} checked={g.status !== 'draft'} onChange={() => toggle(g)} />
                    </label>
                  )}
                  <Link to={`/admin/games/${g.id}`} className="btn-outline min-h-[40px]">{g.status === 'cancelled' ? 'View' : 'Edit'}</Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface ProductRow {
  id?: string
  name: string
  description: string
  price: string
  quantity: string
  max_per_order: string
  kind: string
  active: boolean
  sold_count?: number
}

export function GameEdit() {
  const { id } = useParams()
  const isNew = id === 'new'
  const nav = useNavigate()
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const clubName = activeClub!.club.name
  const [oppLogo, setOppLogo] = useState<File | null>(null)
  const [currentOppLogo, setCurrentOppLogo] = useState<string | null>(null)
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([])
  const [venues, setVenues] = useState<{ id: string; name: string }[]>([])
  const [otherVenue, setOtherVenue] = useState(false)

  const [tz, setTz] = useState(DEFAULT_TZ)
  const [f, setF] = useState({ team_id: '', title: '', opponent: '', competition: '', is_home: true, venue: '', stream_url: '', starts: '', description: '', status: 'draft' })
  const [products, setProducts] = useState<ProductRow[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const set = (k: string, v: any) => setF((s) => ({ ...s, [k]: v }))

  useEffect(() => {
    ;(async () => {
      const { data: s } = await supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle()
      const zone = s?.timezone ?? DEFAULT_TZ
      setTz(zone)
      const t = await supabase.from('club_teams').select('id, name').eq('club_id', clubId).eq('active', true).order('sort_order').order('name')
      setTeams(t.data ?? [])
      const v = await supabase.from('club_venues').select('id, name').eq('club_id', clubId).order('sort_order').order('created_at')
      setVenues(v.data ?? [])
      if (isNew) return
      const [g, p] = await Promise.all([
        supabase.from('games').select('*').eq('id', id).eq('club_id', clubId).maybeSingle(),
        supabase.from('ticket_products').select('*').eq('game_id', id).order('sort_order').order('created_at'),
      ])
      if (!g.data) {
        setError('Game not found')
      } else {
        setCurrentOppLogo(g.data.opponent_logo_path ?? null)
        setF({
          team_id: g.data.team_id ?? '',
          title: g.data.title,
          opponent: g.data.opponent ?? '',
          competition: g.data.competition ?? '',
          is_home: g.data.is_home,
          venue: g.data.venue ?? '',
          stream_url: g.data.stream_url ?? '',
          starts: utcToLocalInput(g.data.starts_at, zone),
          description: g.data.description ?? '',
          status: g.data.status,
        })
        setProducts(
          (p.data ?? []).map((r: any) => ({
            id: r.id,
            name: r.name,
            description: r.description ?? '',
            price: centsToDollars(r.price_cents),
            quantity: r.quantity == null ? '' : String(r.quantity),
            max_per_order: String(r.max_per_order),
            kind: r.kind,
            active: r.active,
            sold_count: r.sold_count,
          })),
        )
      }
      setLoading(false)
    })()
  }, [id, clubId, isNew])

  // What the game is called if the title is left blank.
  const autoName = teams.find((t) => t.id === f.team_id)?.name ?? clubName
  const autoTitle = f.opponent.trim() ? (f.is_home ? `${autoName} vs ${f.opponent.trim()}` : `${f.opponent.trim()} vs ${autoName}`) : ''

  async function saveGame(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!f.starts) return setError('Choose a date and kick-off time.')
    if (teams.length > 0 && !f.team_id) return setError('Choose which of your teams is playing.')
    const teamName = teams.find((t) => t.id === f.team_id)?.name ?? clubName
    const title = f.title.trim() || (f.opponent ? (f.is_home ? `${teamName} vs ${f.opponent}` : `${f.opponent} vs ${teamName}`) : '')
    if (!title) return setError('Give the game a title or an opponent.')
    let opponent_logo_path = currentOppLogo
    if (oppLogo) {
      try {
        opponent_logo_path = await uploadClubImage(clubId, oppLogo, 'team')
      } catch (err: any) {
        return setError(err.message)
      }
    }
    let stream_url: string | null = null
    if (f.stream_url.trim()) {
      try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(f.stream_url.trim()) ? f.stream_url.trim() : `https://${f.stream_url.trim()}`)
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
        u.protocol = 'https:'
        stream_url = u.toString()
      } catch {
        return setError("That streaming link doesn't look right. Paste the full web address, like https://youtube.com/live/...")
      }
    }
    const row = {
      club_id: clubId,
      team_id: f.team_id || null,
      stream_url,
      opponent_logo_path,
      title,
      opponent: f.opponent || null,
      competition: f.competition || null,
      is_home: f.is_home,
      venue: f.venue || null,
      description: f.description || null,
      starts_at: localInputToUtc(f.starts, tz),
      status: f.status,
    }
    if (isNew) {
      const { data, error } = await supabase.from('games').insert(row).select('id').single()
      if (error) return setError(error.message)
      nav(`/admin/games/${data.id}`, { replace: true })
    } else {
      const { error } = await supabase.from('games').update(row).eq('id', id)
      if (error) return setError(error.message)
      setOppLogo(null)
      setCurrentOppLogo(opponent_logo_path)
      setSaved('Game saved')
      setTimeout(() => setSaved(null), 2500)
    }
  }

  async function saveProduct(i: number) {
    const p = products[i]
    setError(null)
    if (!p.id) return
    const row = { quantity: p.quantity === '' ? null : parseInt(p.quantity, 10), active: p.active }
    const { error } = await supabase.from('ticket_products').update(row).eq('id', p.id)
    if (error) return setError(error.message)
    setSaved(`${p.name} saved`)
    setTimeout(() => setSaved(null), 2500)
  }

  const patchProduct = (i: number, patch: Partial<ProductRow>) => setProducts((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  if (loading) return <Spinner />

  return (
    <div className="page max-w-2xl space-y-6">
      <Link to="/admin/games" className="text-sm font-semibold text-brand">← Games</Link>
      <h1 className="h1">{isNew ? 'New game' : 'Edit game'}</h1>

      <form onSubmit={saveGame} className="card space-y-4">
        <Field label="Your team">
          {teams.length > 0 ? (
            <select className="input" value={f.team_id} onChange={(e) => set('team_id', e.target.value)}>
              <option value="">Choose a team…</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          ) : (
            <p className="text-sm text-slate-500">You haven't added any teams yet. <Link to="/admin/settings?tab=teams" className="font-semibold text-brand">Add teams in Settings</Link> to choose one here.</p>
          )}
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Home or away" hint="Is your team at home or away for this match?">
            <select className="input" value={f.is_home ? 'home' : 'away'} onChange={(e) => set('is_home', e.target.value === 'home')}>
              <option value="home">Home</option>
              <option value="away">Away</option>
            </select>
          </Field>
          <Field label="Opposing team"><input className="input" value={f.opponent} onChange={(e) => set('opponent', e.target.value)} placeholder="Type the other team's name" /></Field>
        </div>
        <ImagePicker label="Opposing team logo (optional)" hint="If you don't add one, the Bandwagon logo is used." currentPath={currentOppLogo} placeholderSrc="/logo-mark.png" file={oppLogo} onFile={setOppLogo} />
        <Field label="Title (optional)">
          <input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={autoTitle || 'Filled in automatically from the teams'} />
          <div className="mt-2 flex gap-2 rounded-xl bg-brand/5 p-3 text-sm text-slate-700">
            <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-brand"><path fill="currentColor" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm3.7 6.3-4.4 4.4a1 1 0 0 1-1.4 0L6.3 11.1a1 1 0 1 1 1.4-1.4l.9.9 3.7-3.7a1 1 0 1 1 1.4 1.4z" /></svg>
            <p>
              <strong>You can skip this.</strong>{' '}
              {f.title.trim()
                ? 'Clear it to go back to the automatic name.'
                : autoTitle
                  ? <>This game will be called <strong>{autoTitle}</strong>.</>
                  : 'Pick your team and the opposing team and the game is named for you, like “Your team vs Opposing team” (flipped for away games).'}
            </p>
          </div>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date and kick-off" hint={`Time zone: ${tz}`}>
            <input className="input" type="datetime-local" required value={f.starts} onChange={(e) => set('starts', e.target.value)} />
          </Field>
          <Field label="Competition"><input className="input" value={f.competition} onChange={(e) => set('competition', e.target.value)} /></Field>
          {venues.length === 0 ? (
            <Field label="Venue"><input className="input" value={f.venue} onChange={(e) => set('venue', e.target.value)} /></Field>
          ) : (
            <Field label="Venue" hint="Pick one of your venues, or choose another venue for away games or one-offs.">
              <select
                className="input"
                value={otherVenue || (f.venue !== '' && !venues.some((v) => v.name === f.venue)) ? '__other__' : f.venue}
                onChange={(e) => {
                  if (e.target.value === '__other__') {
                    setOtherVenue(true)
                    set('venue', '')
                  } else {
                    setOtherVenue(false)
                    set('venue', e.target.value)
                  }
                }}
              >
                <option value="">No venue</option>
                {venues.map((v) => <option key={v.id} value={v.name}>{v.name}</option>)}
                <option value="__other__">Another venue…</option>
              </select>
              {(otherVenue || (f.venue !== '' && !venues.some((v) => v.name === f.venue))) && (
                <input className="input mt-2" placeholder="Venue name" value={f.venue} onChange={(e) => set('venue', e.target.value)} />
              )}
            </Field>
          )}
        </div>
        <Field label="Streaming link (optional)" hint="Where fans can watch this game online, such as a YouTube, Twitch or Facebook link. Fans see it on the game page.">
          <input className="input" type="url" inputMode="url" placeholder="https://youtube.com/live/..." value={f.stream_url} onChange={(e) => set('stream_url', e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea className="input min-h-[96px] py-2" value={f.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Status" hint={f.status === 'cancelled' ? 'This game has been cancelled.' : "Hidden games don't appear to fans. “On sale” shows the game and lets fans buy. To call a game off, use Cancel game below."}>
          <select className="input" value={f.status} disabled={f.status === 'cancelled'} onChange={(e) => set('status', e.target.value)}>
            {Object.entries(STATUS_LABEL)
              .filter(([v]) => v !== 'cancelled' || f.status === 'cancelled')
              .map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <ErrorNote error={error} />
        {saved && <p className="text-sm font-semibold text-green-700">{saved}</p>}
        <button className="btn-primary">{isNew ? 'Create game' : 'Save game'}</button>
      </form>

      {!isNew && id && <CancelGame gameId={id} cancelled={f.status === 'cancelled'} title={f.title || autoTitle} onCancelled={() => set('status', 'cancelled')} />}

      {!isNew && (
        <section className="space-y-3">
          <h2 className="h2">Tickets for this game</h2>
          <p className="text-sm text-slate-500">
            Ticket types and prices are set once in <Link to="/admin/settings?tab=tickets" className="font-semibold text-brand">Settings → Ticket types</Link>. Here you can
            set how many are available for this game and switch a type off. Leave capacity blank for unlimited.
          </p>
          {products.length === 0 && (
            <Empty title="No ticket types yet">
              Add your ticket types in <Link to="/admin/settings?tab=tickets" className="font-semibold text-brand">Settings</Link> and they will appear here.
            </Empty>
          )}
          {products.map((p, i) => (
            <div key={p.id ?? `new-${i}`} className="card space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold">{p.name}</p>
                  <p className="text-sm text-slate-500">{formatMoney(dollarsToCents(p.price))}{p.sold_count != null ? ` · ${p.sold_count} sold` : ''}</p>
                </div>
                <label className="flex shrink-0 items-center gap-2 text-sm">On sale <Toggle label={`${p.name} on sale for this game`} checked={p.active} onChange={(v) => patchProduct(i, { active: v })} /></label>
              </div>
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <Field label="Capacity for this game"><input className="input" inputMode="numeric" placeholder="Unlimited" value={p.quantity} onChange={(e) => patchProduct(i, { quantity: e.target.value.replace(/\D/g, '') })} /></Field>
                </div>
                <button type="button" className="btn-primary min-h-[44px]" onClick={() => saveProduct(i)}>Save</button>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

interface CancelPreview {
  already_cancelled: boolean
  orders_to_refund: number
  refund_cents: number
  box_office_orders: number
  season_and_member_orders: number
  tickets_to_void: number
}
interface CancelResult {
  ok: boolean
  refunded_orders: number
  refunded_cents: number
  tickets_voided: number
  emails_sent: number
  email_failures: number
  box_office_orders: number
  failed: { order_id: string; order_number: number | null; error: string }[]
}

/** Calls a game off: refunds single-game buyers, voids every ticket and emails fans. Can be rerun to retry failures. */
function CancelGame({ gameId, cancelled, title, onCancelled }: { gameId: string; cancelled: boolean; title: string; onCancelled: () => void }) {
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<CancelPreview | null>(null)
  const [message, setMessage] = useState('')
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<CancelResult | null>(null)

  async function start() {
    setOpen(true)
    setError(null)
    setResult(null)
    setSure(false)
    setPreview(null)
    try {
      setPreview(await callFn<CancelPreview>('cancel-game', { game_id: gameId, preview: true }))
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function run() {
    setBusy(true)
    setError(null)
    try {
      const r = await callFn<CancelResult>('cancel-game', { game_id: gameId, message })
      setResult(r)
      onCancelled()
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  return (
    <section className="card space-y-3 border-red-200">
      <h2 className="h2">{cancelled ? 'Game cancelled' : 'Cancel this game'}</h2>
      {cancelled ? (
        <p className="text-sm text-slate-600">
          Ticket buyers have been refunded and emailed, and every ticket for this game has been cancelled. If any refunds or emails failed, you can retry them.
        </p>
      ) : (
        <p className="text-sm text-slate-600">
          Refunds everyone who bought single-game tickets (including any booking fee), cancels every ticket for this game, including season, membership
          and complimentary tickets, and emails the fans. This can't be undone.
        </p>
      )}
      <button className={cancelled ? 'btn-outline' : 'min-h-[44px] rounded-xl bg-red-600 px-4 font-bold text-white'} onClick={start}>
        {cancelled ? 'Retry refunds and emails' : 'Cancel game…'}
      </button>

      <Modal open={open} onClose={() => !busy && setOpen(false)} title={result ? 'Done' : cancelled ? 'Retry refunds and emails' : `Cancel ${title || 'this game'}?`}>
        {result ? (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1">
              <li>{result.refunded_orders} order{result.refunded_orders === 1 ? '' : 's'} refunded ({formatMoney(result.refunded_cents)})</li>
              <li>{result.tickets_voided} ticket{result.tickets_voided === 1 ? '' : 's'} cancelled</li>
              <li>{result.emails_sent} email{result.emails_sent === 1 ? '' : 's'} sent</li>
            </ul>
            {result.box_office_orders > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-amber-900">
                {result.box_office_orders} box office order{result.box_office_orders === 1 ? ' was' : 's were'} paid in person. Those fans were told you'll contact them, so
                please return their money and record it with Refund on the Orders page.
              </p>
            )}
            {result.failed.length > 0 && (
              <div className="rounded-xl bg-red-50 p-3 text-red-800">
                <p className="font-semibold">{result.failed.length} refund{result.failed.length === 1 ? '' : 's'} didn't go through:</p>
                <ul className="mt-1 list-disc pl-5">
                  {result.failed.slice(0, 10).map((f) => <li key={f.order_id}>Order #{f.order_number ?? '?'}: {f.error}</li>)}
                </ul>
                <p className="mt-1">Those fans haven't been emailed yet. Use Retry to try again.</p>
              </div>
            )}
            {result.email_failures > 0 && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{result.email_failures} email{result.email_failures === 1 ? '' : 's'} couldn't be sent. Retry later to send them.</p>}
            <button className="btn-primary w-full" onClick={() => setOpen(false)}>Close</button>
          </div>
        ) : !preview ? (
          error ? <ErrorNote error={error} /> : <Spinner label="Checking orders…" />
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1">
              <li><strong>{preview.orders_to_refund}</strong> online order{preview.orders_to_refund === 1 ? '' : 's'} refunded in full: <strong>{formatMoney(preview.refund_cents)}</strong> from your Stripe balance</li>
              <li><strong>{preview.tickets_to_void}</strong> ticket{preview.tickets_to_void === 1 ? '' : 's'} cancelled</li>
              {preview.season_and_member_orders > 0 && <li>{preview.season_and_member_orders} season ticket, membership or complimentary holder{preview.season_and_member_orders === 1 ? '' : 's'} told this game is off (no refund)</li>}
              {preview.box_office_orders > 0 && <li>{preview.box_office_orders} box office order{preview.box_office_orders === 1 ? '' : 's'} to repay yourself</li>}
            </ul>
            {!cancelled && (
              <>
                <Field label="Message to fans (optional)" hint="Included in the email, for example the reason or a new date.">
                  <textarea className="input min-h-[80px] py-2" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
                </Field>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 accent-brand" checked={sure} onChange={(e) => setSure(e.target.checked)} />
                  <span>I understand this refunds these fans and cancels every ticket for this game, and can't be undone.</span>
                </label>
              </>
            )}
            <ErrorNote error={error} />
            <div className="flex gap-2">
              <button className="btn-outline flex-1" disabled={busy} onClick={() => setOpen(false)}>{cancelled ? 'Close' : 'Keep game'}</button>
              <button
                className="min-h-[44px] flex-1 rounded-xl bg-red-600 px-4 font-bold text-white disabled:opacity-50"
                disabled={busy || (!cancelled && !sure)}
                onClick={run}
              >
                {busy ? 'Working… keep this open' : cancelled ? 'Retry' : 'Cancel game and refund'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  )
}
