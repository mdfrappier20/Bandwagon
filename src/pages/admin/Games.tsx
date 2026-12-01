import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, uploadClubImage } from '../../lib/supabase'
import { ImagePicker } from '../../components/Branding'
import { useAuth } from '../../lib/auth'
import { centsToDollars, dollarsToCents, fmtDate, fmtTime, formatMoney, localInputToUtc, utcToLocalInput, DEFAULT_TZ } from '../../lib/format'
import { Empty, ErrorNote, Field, Spinner, Toggle, useAsync } from '../../components/ui'

const STATUS_LABEL: Record<string, string> = { draft: 'Hidden', on_sale: 'On sale', closed: 'Sales closed', cancelled: 'Cancelled' }

export function GamesList() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [filter, setFilter] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  const [q, setQ] = useState('')

  const d = useAsync(async () => {
    const [games, products, orders, settings] = await Promise.all([
      supabase.from('games').select('id, title, opponent, competition, is_home, venue, starts_at, status').eq('club_id', clubId).order('starts_at'),
      supabase.from('ticket_products').select('game_id, sold_count').eq('club_id', clubId),
      supabase.from('orders').select('game_id, total_cents, refunded_cents').eq('club_id', clubId).in('status', ['paid', 'partially_refunded']),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
    ])
    if (games.error) throw games.error
    return { games: games.data ?? [], products: products.data ?? [], orders: orders.data ?? [], tz: settings.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  async function toggle(g: any) {
    await supabase.from('games').update({ status: g.status === 'draft' ? 'on_sale' : 'draft' }).eq('id', g.id)
    d.reload()
  }

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { games, products, orders, tz } = d.data!
  const now = Date.now()
  const rows = games
    .filter((g: any) => (filter === 'all' ? true : filter === 'upcoming' ? new Date(g.starts_at).getTime() >= now - 6 * 3600e3 : new Date(g.starts_at).getTime() < now - 6 * 3600e3))
    .filter((g: any) => !q || `${g.title} ${g.opponent ?? ''}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">Games</h1>
        <Link to="/admin/games/new" className="btn-primary">New game</Link>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-xs" placeholder="Search games" aria-label="Search games" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex gap-2">
          {(['upcoming', 'past', 'all'] as const).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={`${filter === k ? 'btn-primary' : 'btn-outline'} capitalize`}>{k}</button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty title="No games here"><Link to="/admin/games/new" className="font-semibold text-brand">Create your first game</Link></Empty>
      ) : (
        <div className="space-y-2">
          {rows.map((g: any) => {
            const sold = products.filter((p: any) => p.game_id === g.id).reduce((s: number, p: any) => s + p.sold_count, 0)
            const rev = orders.filter((o: any) => o.game_id === g.id).reduce((s: number, o: any) => s + o.total_cents - o.refunded_cents, 0)
            return (
              <div key={g.id} className="card flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-56">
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
                  <label className="flex items-center gap-2 text-sm">
                    Display <Toggle label={`Display ${g.title}`} checked={g.status !== 'draft'} onChange={() => toggle(g)} />
                  </label>
                  <Link to={`/admin/games/${g.id}`} className="btn-outline min-h-[40px]">Edit</Link>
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

const blankProduct = (): ProductRow => ({ name: '', description: '', price: '0.00', quantity: '', max_per_order: '10', kind: 'general', active: true })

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

  const [tz, setTz] = useState(DEFAULT_TZ)
  const [f, setF] = useState({ team_id: '', title: '', opponent: '', competition: '', is_home: true, venue: '', starts: '', description: '', status: 'draft' })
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
    const row = {
      club_id: clubId,
      team_id: f.team_id || null,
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
    if (!p.name.trim()) return setError('Ticket types need a name.')
    const row = {
      club_id: clubId,
      game_id: id,
      name: p.name.trim(),
      description: p.description || null,
      price_cents: dollarsToCents(p.price),
      quantity: p.quantity === '' ? null : parseInt(p.quantity, 10),
      max_per_order: Math.max(1, parseInt(p.max_per_order, 10) || 10),
      kind: p.kind,
      active: p.active,
    }
    const res = p.id
      ? await supabase.from('ticket_products').update(row).eq('id', p.id).select().single()
      : await supabase.from('ticket_products').insert(row).select().single()
    if (res.error) return setError(res.error.message)
    setProducts((list) => list.map((x, j) => (j === i ? { ...x, id: res.data.id, sold_count: res.data.sold_count } : x)))
    setSaved(`${row.name} saved`)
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
        <Field label="Title" hint="Leave blank to use “Your team vs Opposing team” (flipped for away games).">
          <input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date and kick-off" hint={`Time zone: ${tz}`}>
            <input className="input" type="datetime-local" required value={f.starts} onChange={(e) => set('starts', e.target.value)} />
          </Field>
          <Field label="Competition"><input className="input" value={f.competition} onChange={(e) => set('competition', e.target.value)} /></Field>
          <Field label="Venue"><input className="input" value={f.venue} onChange={(e) => set('venue', e.target.value)} /></Field>
        </div>
        <Field label="Description">
          <textarea className="input min-h-[96px] py-2" value={f.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Status" hint="Hidden games don't appear to fans. “On sale” shows the game and lets fans buy.">
          <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
            {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <ErrorNote error={error} />
        {saved && <p className="text-sm font-semibold text-green-700">{saved}</p>}
        <button className="btn-primary">{isNew ? 'Create game' : 'Save game'}</button>
      </form>

      {!isNew && (
        <section className="space-y-3">
          <h2 className="h2">Ticket types</h2>
          <p className="text-sm text-slate-500">Each ticket sold gets its own unique QR code for this game. Leave capacity blank for unlimited.</p>
          {products.map((p, i) => (
            <div key={p.id ?? `new-${i}`} className="card space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Name"><input className="input" value={p.name} onChange={(e) => patchProduct(i, { name: e.target.value })} /></Field>
                <Field label="Price ($)"><input className="input" inputMode="decimal" value={p.price} onChange={(e) => patchProduct(i, { price: e.target.value })} /></Field>
                <Field label="Capacity"><input className="input" inputMode="numeric" value={p.quantity} onChange={(e) => patchProduct(i, { quantity: e.target.value.replace(/\D/g, '') })} /></Field>
                <Field label="Max per order"><input className="input" inputMode="numeric" value={p.max_per_order} onChange={(e) => patchProduct(i, { max_per_order: e.target.value.replace(/\D/g, '') })} /></Field>
                <Field label="Type">
                  <select className="input" value={p.kind} onChange={(e) => patchProduct(i, { kind: e.target.value })}>
                    {['general', 'family', 'vip', 'hospitality', 'accessible'].map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </Field>
                <Field label="Description"><input className="input" value={p.description} onChange={(e) => patchProduct(i, { description: e.target.value })} /></Field>
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm">On sale <Toggle label={`${p.name || 'Ticket type'} on sale`} checked={p.active} onChange={(v) => patchProduct(i, { active: v })} /></label>
                <div className="flex items-center gap-3">
                  {p.sold_count != null && <span className="text-sm text-slate-500">{p.sold_count} sold</span>}
                  <button type="button" className="btn-primary min-h-[40px]" onClick={() => saveProduct(i)}>Save</button>
                </div>
              </div>
            </div>
          ))}
          <button className="btn-outline w-full" onClick={() => setProducts((l) => [...l, blankProduct()])}>+ Add ticket type</button>
        </section>
      )}
    </div>
  )
}
