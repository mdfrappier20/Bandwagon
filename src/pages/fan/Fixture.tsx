import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, publicImage } from '../../lib/supabase'
import { brandVars } from '../../lib/brand'
import { clubTz, writeBasket } from '../../lib/club'
import { bookingFeeCents, fmtDate, fmtTime, formatMoney } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { dollars, track, useClubAnalytics } from '../../lib/analytics'
import { AD_COLS, hasAds } from '../../lib/ads'
import { useSeo } from '../../lib/seo'
import { gameMeta } from '../../lib/seoPages'
import VenueDetails from '../../components/VenueDetails'
import { Crest, Empty, ErrorNote, Matchup, Spinner, useAsync } from '../../components/ui'

const safeStream = (u: string) => (/^https:\/\/[^\s]+$/i.test(u) ? u : null)
function streamLabel(u: string) {
  try {
    const h = new URL(u).hostname.replace(/^www\./, '')
    if (/youtube\.com|youtu\.be/.test(h)) return 'Watch on YouTube'
    if (/twitch\.tv/.test(h)) return 'Watch on Twitch'
    if (/facebook\.com|fb\.watch/.test(h)) return 'Watch on Facebook'
    if (/vimeo\.com/.test(h)) return 'Watch on Vimeo'
  } catch {
    /* fall through */
  }
  return 'Watch the stream'
}

export default function Fixture() {
  const { clubSlug, id } = useParams()
  const { user, memberships: staff, isPlatformAdmin } = useAuth()
  const nav = useNavigate()
  const [qty, setQty] = useState<Record<string, number>>({})

  // The address holds a readable name (afc-columbia-vs-union-kc-dec-16-2026). Older links with the long id still work.
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id ?? '')
  const data = useAsync(async () => {
    const { data: game, error } = await supabase
      .from('games')
      .select(`*, club_teams(logo_path), clubs!inner(id, slug, name, logo_path, is_public, primary_color, secondary_color, booking_fee_bps, club_settings(timezone, refund_policy, ga4_measurement_id, ${AD_COLS}))`)
      .eq(isId ? 'id' : 'slug', id)
      .eq('clubs.slug', clubSlug)
      .maybeSingle()
    if (error) throw error
    if (!game || game.clubs?.slug !== clubSlug) return null
    const { data: products } = await supabase
      .from('ticket_products')
      .select('id, name, description, price_cents, quantity, sold_count, max_per_order, sale_starts_at, sale_ends_at, kind')
      .eq('game_id', game.id)
      .eq('active', true)
      .order('sort_order')
      .order('price_cents', { ascending: false })
    // The venue chosen for this game, with everything the club has set up for it.
    // Matched by name, ignoring case, apostrophes and punctuation, so small differences in how it was typed don't hide the details.
    const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    let venue: any = null
    if (game.venue) {
      const { data: all } = await supabase.from('club_venues').select('id, name, address, facilities, rules_html').eq('club_id', game.clubs.id)
      const want = norm(game.venue)
      venue = (all ?? []).find((v: any) => norm(v.name) === want) ?? null
    }
    return { game, products: products ?? [], venue }
  }, [id, clubSlug])

  const gaSettings = data.data?.game?.clubs?.club_settings
  const settingsRow = Array.isArray(gaSettings) ? gaSettings[0] : gaSettings
  const gaId = settingsRow?.ga4_measurement_id
  const adsOn = hasAds(settingsRow)
  useClubAnalytics(gaId, settingsRow)
  const seoGame = data.data?.game
  useSeo(
    seoGame
      ? gameMeta({
          id: seoGame.id,
          slug: seoGame.slug,
          title: seoGame.title,
          opponent: seoGame.opponent,
          venue: seoGame.venue,
          startsAt: seoGame.starts_at,
          status: seoGame.status,
          clubName: seoGame.clubs?.name,
          clubSlug: seoGame.clubs?.slug,
          logoUrl: publicImage(seoGame.clubs?.logo_path),
          timezone: (Array.isArray(gaSettings) ? gaSettings[0] : gaSettings)?.timezone,
          isPublic: seoGame.clubs?.is_public,
        })
      : null,
  )
  // An old link with the long id moves to the readable address.
  const gameSlug = data.data?.game?.slug
  useEffect(() => {
    if (isId && gameSlug) nav(`/fixture/${clubSlug}/${gameSlug}${window.location.search}`, { replace: true })
  }, [isId, gameSlug, clubSlug])
  const viewedGame = data.data?.game?.id
  useEffect(() => {
    if (!data.data || (!gaId && !adsOn)) return
    const { game: g, products: ps } = data.data
    track('view_item', {
      currency: 'USD',
      value: ps.length ? dollars(Math.min(...ps.map((x: any) => x.price_cents))) : 0,
      items: ps.map((x: any) => ({ item_id: x.id, item_name: x.name, item_category: 'Ticket', item_brand: g.clubs?.name, item_variant: g.title, price: dollars(x.price_cents), quantity: 1 })),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewedGame, gaId, adsOn])

  if (data.loading) return <Spinner />
  if (data.error) return <div className="page"><ErrorNote error={data.error} /></div>
  if (!data.data) return <div className="page"><Empty title="Game not found" /></div>

  const { game, products, venue } = data.data
  const club = game.clubs
  if (club?.is_public === false && !isPlatformAdmin && !staff.some((m) => m.club_id === club.id)) return <div className="page"><Empty title="This club isn't public right now">Check back soon.</Empty></div>
  const tz = clubTz(club)
  const now = Date.now()
  const onSale = game.status === 'on_sale'

  const remaining = (p: any) => (p.quantity == null ? Infinity : Math.max(p.quantity - p.sold_count, 0))
  const available = (p: any) =>
    onSale &&
    remaining(p) > 0 &&
    (!p.sale_starts_at || new Date(p.sale_starts_at).getTime() <= now) &&
    (!p.sale_ends_at || new Date(p.sale_ends_at).getTime() >= now)

  const picked = products.filter((p: any) => (qty[p.id] ?? 0) > 0)
  const count = picked.reduce((n: number, p: any) => n + qty[p.id], 0)
  const subtotal = picked.reduce((s: number, p: any) => s + qty[p.id] * p.price_cents, 0)
  const fee = bookingFeeCents(subtotal, club.booking_fee_bps ?? 0)

  function step(p: any, delta: number) {
    const max = Math.min(p.max_per_order ?? 10, remaining(p))
    setQty((q) => ({ ...q, [p.id]: Math.max(0, Math.min(max, (q[p.id] ?? 0) + delta)) }))
  }

  function next() {
    writeBasket({ gameId: game.id, clubSlug: club.slug, lines: picked.map((p: any) => ({ productId: p.id, qty: qty[p.id] })) })
    nav(user ? '/checkout' : '/login?next=/checkout') // guests can browse and build a basket; sign-in happens at checkout
  }

  const hero = publicImage(game.image_path)

  return (
    <div style={brandVars(club.primary_color, club.secondary_color)}>
      <section className="bg-brand text-onbrand" style={hero ? { backgroundImage: `linear-gradient(rgb(0 0 0 / .4), rgb(0 0 0 / .6)), url(${hero})`, backgroundSize: 'cover' } : undefined}>
        <div className="mx-auto max-w-5xl px-4 py-7">
          {game.opponent ? (
            <div className="flex items-center gap-3">
              <Matchup teamPath={game.club_teams?.logo_path ?? club.logo_path} teamName={club.name} oppPath={game.opponent_logo_path} oppName={game.opponent} isHome={game.is_home} size={52} />
              <p className="font-semibold opacity-90">{club.name}</p>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Crest path={club.logo_path} name={club.name} size={52} />
              <p className="font-semibold opacity-90">{club.name}</p>
            </div>
          )}
          <h1 className="mt-3 text-2xl font-extrabold sm:text-3xl">{game.title}</h1>
          <p className="mt-1 text-sm opacity-95">
            {fmtDate(game.starts_at, tz, { weekday: 'long', year: 'numeric' })} · {fmtTime(game.starts_at, tz)}
            {game.venue ? ` · ${game.venue}` : ''}
          </p>
        </div>
      </section>

      <div className="page space-y-4 pb-28">
        {game.description && (
          <details className="card">
            <summary className="cursor-pointer font-semibold">Match info</summary>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{game.description}</p>
          </details>
        )}

        <h2 className="text-lg font-extrabold">Ticket Options</h2>

        {!onSale && <Empty title={game.status === 'cancelled' ? 'This game was cancelled' : 'Ticket sales are closed'} />}

        {onSale && products.length === 0 && <Empty title="Tickets aren't on sale yet" />}

        {products.map((p: any) => (
          <div key={p.id} className="card flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-bold">{p.name}</p>
              {p.description && <p className="text-sm text-slate-500">{p.description}</p>}
              <p className="mt-0.5 font-semibold text-brand">{p.price_cents === 0 ? 'Free' : formatMoney(p.price_cents)}</p>
              {!available(p) && <span className="badge mt-1">{remaining(p) === 0 ? 'Sold out' : 'Not on sale'}</span>}
            </div>
            {available(p) && (
              <div className="flex items-center gap-1" role="group" aria-label={`${p.name} quantity`}>
                <button className="btn-outline h-11 w-11 px-0 text-xl" aria-label={`Remove one ${p.name}`} onClick={() => step(p, -1)}>−</button>
                <span className="w-8 text-center text-lg font-bold" aria-live="polite">{qty[p.id] ?? 0}</span>
                <button className="btn-outline h-11 w-11 px-0 text-xl" aria-label={`Add one ${p.name}`} onClick={() => step(p, 1)}>+</button>
              </div>
            )}
          </div>
        ))}

        {game.stream_url && safeStream(game.stream_url) && (
          <section className="space-y-2 pt-2">
            <h2 className="text-lg font-extrabold">Watch the Game Live</h2>
            <a className="btn-primary w-full" href={safeStream(game.stream_url)!} target="_blank" rel="noopener noreferrer">
              {streamLabel(game.stream_url)} ↗
            </a>
          </section>
        )}

        {venue && <VenueDetails venue={venue} />}

        <Link to={`/club/${club.slug}`} className="btn-outline w-full">
          ← Back to {club.name}
        </Link>
      </div>

      {count > 0 && (
        <div className="safe-bottom sticky bottom-14 z-20 border-t border-slate-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,.08)] sm:bottom-0">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
            <div className="flex-1">
              <p className="text-sm font-semibold">{count} ticket{count > 1 ? 's' : ''} selected</p>
              {fee > 0 && <p className="text-xs text-slate-500">Includes {formatMoney(fee)} booking fee ({(club.booking_fee_bps / 100).toFixed(0)}%)</p>}
              <p className="text-lg font-extrabold">{formatMoney(subtotal + fee)}</p>
            </div>
            <button className="btn-primary" onClick={next}>Continue</button>
          </div>
        </div>
      )}
    </div>
  )
}
