import { useAuth } from '../../lib/auth'
import { useEffect, useState } from 'react'
import { PromoBox, type PromoResult } from '../../components/PromoBox'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { callFn, supabase } from '../../lib/supabase'
import { brandVars } from '../../lib/brand'
import { clubTz, readBasket, writeBasket } from '../../lib/club'
import { bookingFeeCents, fmtDate, fmtTime, formatMoney } from '../../lib/format'
import { Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'
import { dollars, track, trackPurchaseOnce, useClubAnalytics } from '../../lib/analytics'
import { AD_COLS } from '../../lib/ads'
import { useEmbeddedCheckout } from '../../lib/embeddedCheckout'

export function Checkout() {
  const nav = useNavigate()
  const basket = readBasket()
  const [busy, setBusy] = useState(false)
  const embedded = useEmbeddedCheckout()
  const [error, setError] = useState<string | null>(null)
  const [promo, setPromo] = useState<PromoResult | null>(null)

  const data = useAsync(async () => {
    if (!basket) return null
    const { data: game } = await supabase
      .from('games')
      .select(`id, title, starts_at, venue, club_id, clubs(name, slug, primary_color, secondary_color, booking_fee_bps, club_settings(timezone, ga4_measurement_id, ${AD_COLS}))`)
      .eq('id', basket.gameId)
      .maybeSingle()
    const { data: products } = await supabase
      .from('ticket_products')
      .select('id, name, price_cents')
      .in('id', basket.lines.map((l) => l.productId))
    let pct = 0
    if (game) {
      const { data: d } = await supabase.rpc('my_member_discount', { p_club: game.club_id })
      pct = Math.min(100, Math.max(0, Number(d) || 0))
    }
    return game ? { game, products: products ?? [], pct } : null
  }, [])

  const gaSettings = (data.data?.game?.clubs as any)?.club_settings
  const settingsRow = Array.isArray(gaSettings) ? gaSettings[0] : gaSettings
  useClubAnalytics(settingsRow?.ga4_measurement_id, settingsRow)

  if (!basket) return <div className="page"><Empty title="Your basket is empty"><Link className="font-semibold text-brand" to="/">Find a game</Link></Empty></div>
  if (data.loading) return <Spinner />
  if (!data.data) return <div className="page"><Empty title="That game is no longer available" /></div>

  const { game, products, pct } = data.data
  const unitOf = (cents: number) => Math.round((cents * (100 - pct)) / 100)
  const club: any = game.clubs
  const tz = clubTz(club)
  const lines = basket.lines.map((l) => ({ ...l, product: products.find((p: any) => p.id === l.productId) })).filter((l) => l.product)
  const subtotal = lines.reduce((s, l) => s + l.qty * unitOf(l.product!.price_cents), 0)
  const disc = promo?.discount ?? 0
  const fee = bookingFeeCents(subtotal - disc, club.booking_fee_bps ?? 0)

  async function pay() {
    setBusy(true)
    setError(null)
    track('begin_checkout', {
      currency: 'USD',
      value: dollars(subtotal - disc + fee),
      items: lines.map((l) => ({ item_id: l.productId, item_name: l.product!.name, item_category: 'Ticket', item_brand: club.name, item_variant: game.title, price: dollars(unitOf(l.product!.price_cents)), quantity: l.qty })),
    })
    try {
      await embedded.start(
        {
          game_id: basket!.gameId,
          lines: basket!.lines.map((l) => ({ product_id: l.productId, qty: l.qty })),
          return_url: window.location.origin,
          promo_code: promo?.code,
        },
        (sid) => `/checkout/success?session_id=${sid}`,
      )
      setBusy(false)
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div style={brandVars(club.primary_color, club.secondary_color)} className="page max-w-lg space-y-4">
      {embedded.screen}
      <h1 className="h1">Order summary</h1>
      <div className="card">
        <p className="font-bold">{game.title}</p>
        <p className="text-sm text-slate-500">
          {club.name} · {fmtDate(game.starts_at, tz)} · {fmtTime(game.starts_at, tz)}
        </p>
        <ul className="mt-3 divide-y divide-slate-100">
          {lines.map((l) => (
            <li key={l.productId} className="flex justify-between py-2 text-sm">
              <span>{l.qty} × {l.product!.name}</span>
              <span className="font-semibold">{formatMoney(l.qty * unitOf(l.product!.price_cents))}</span>
            </li>
          ))}
          {pct > 0 && (
            <li className="py-2 text-sm font-semibold text-green-700">Member discount applied: {pct}% off</li>
          )}
          <li className="py-3"><PromoBox clubId={club.id} kind="tickets" target={basket.gameId} subtotal={subtotal} applied={promo} onApplied={setPromo} /></li>
          {disc > 0 && (
            <li className="flex justify-between py-2 text-sm font-semibold text-green-700">
              <span>Promo {promo!.code}</span>
              <span>−{formatMoney(disc)}</span>
            </li>
          )}
          {fee > 0 && (
            <li className="flex justify-between py-2 text-sm text-slate-600">
              <span>Booking fee ({(club.booking_fee_bps / 100).toFixed(0)}%)</span>
              <span>{formatMoney(fee)}</span>
            </li>
          )}
          <li className="flex justify-between pt-3 text-lg font-extrabold">
            <span>Total</span>
            <span>{formatMoney(subtotal - disc + fee)}</span>
          </li>
        </ul>
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full py-3 text-base" onClick={pay} disabled={busy || subtotal <= 0}>
        {busy ? 'Loading payment…' : 'Pay securely'}
      </button>
      <p className="text-center text-xs text-slate-500">Payment is handled by Stripe. Your card details never touch Bandwagon.</p>
      <button className="block w-full text-center text-sm font-semibold text-brand" onClick={() => nav(`/fixture/${basket.clubSlug}/${basket.gameId}`)}>
        ← Change tickets
      </button>
    </div>
  )
}

export function CheckoutSuccess() {
  const [params] = useSearchParams()
  const sessionId = params.get('session_id')
  const planId = params.get('kind') === 'membership' ? params.get('plan') : null
  const isDonation = params.get('kind') === 'donation'
  const { user } = useAuth()
  const [order, setOrder] = useState<any>(null)
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    writeBasket(null)
    if (!sessionId) return
    let tries = 0
    let stop = false
    const poll = async () => {
      // The order is created by the payment webhook, which can take a few seconds.
      const { data } = planId
        ? await supabase.from('memberships').select('id, order_id').eq('plan_id', planId).eq('user_id', user?.id ?? '').in('status', ['active', 'past_due']).limit(1).maybeSingle()
        : await supabase.from('orders').select('id, order_number, total_cents').eq('provider_session_id', sessionId).maybeSingle()
      if (stop) return
      if (data) {
        reportPurchase(planId ? (data as any).order_id : (data as any).id)
        return setOrder(data)
      }
      if (++tries > 20) return setWaited(true)
      setTimeout(poll, 1500)
    }
    poll()
    return () => {
      stop = true
    }
  }, [sessionId, planId, user?.id])

  if (planId) {
    return (
      <div className="page max-w-lg space-y-4 text-center">
        {order ? (
          <>
            <img src="/logo-mark.png" alt="" className="mx-auto h-16 w-16" />
            <h1 className="h1">Welcome aboard!</h1>
            <p className="text-slate-600">Your membership is active. It renews once a year, and you can manage it from the club page.</p>
            <Link to="/following" className="btn-primary w-full py-3">Back to my clubs</Link>
          </>
        ) : waited ? (
          <>
            <h1 className="h1">Payment received</h1>
            <p className="text-slate-600">Your membership is still being set up. Check the club page in a minute.</p>
            <Link to="/following" className="btn-primary w-full">Back to my clubs</Link>
          </>
        ) : (
          <>
            <h1 className="h1">Finishing up…</h1>
            <p className="text-slate-600">Confirming your membership.</p>
          </>
        )}
      </div>
    )
  }

  if (isDonation) {
    return (
      <div className="page max-w-lg space-y-4 text-center">
        {order ? (
          <>
            <img src="/logo-mark.png" alt="" className="mx-auto h-16 w-16" />
            <h1 className="h1">Thank you!</h1>
            <p className="text-slate-600">Your donation is confirmed. Reference #{order.order_number}.</p>
            <Link to="/" className="btn-primary w-full py-3">Back to Bandwagon</Link>
          </>
        ) : waited ? (
          <>
            <h1 className="h1">Payment received</h1>
            <p className="text-slate-600">Thank you. Your donation is still being recorded, which can take a minute.</p>
          </>
        ) : (
          <Spinner label="Confirming your donation…" />
        )}
      </div>
    )
  }

  return (
    <div className="page max-w-lg space-y-4 text-center">
      {order ? (
        <>
          <img src="/logo-mark.png" alt="" className="mx-auto h-16 w-16" />
          <h1 className="h1">You're in!</h1>
          <p className="text-slate-600">Order #{order.order_number} is confirmed. Your tickets are in your wallet.</p>
          <Link to="/wallet" className="btn-primary w-full py-3">View my tickets</Link>
        </>
      ) : waited ? (
        <>
          <h1 className="h1">Payment received</h1>
          <p className="text-slate-600">Your tickets are still being created. Check My tickets in a minute; they'll appear there.</p>
          <Link to="/wallet" className="btn-primary w-full">Go to my tickets</Link>
        </>
      ) : (
        <Spinner label="Confirming your payment…" />
      )}
    </div>
  )
}

/** Sends the GA4 purchase event for a finished order to the club's own analytics property, once per order. */
async function reportPurchase(orderId: string | null | undefined) {
  if (!orderId) return
  try {
    const { data: o } = await supabase
      .from('orders')
      .select(`id, order_number, currency, booking_fee_cents, total_cents, order_items(id, item_type, description, quantity, unit_price_cents, ticket_product_id, season_pass_id, membership_plan_id), clubs(name, club_settings(ga4_measurement_id, ${AD_COLS}))`)
      .eq('id', orderId)
      .maybeSingle()
    if (!o) return
    const club: any = (o as any).clubs
    const cs = Array.isArray(club?.club_settings) ? club.club_settings[0] : club?.club_settings
    const gaId = cs?.ga4_measurement_id
    const category: Record<string, string> = { ticket: 'Ticket', season_pass: 'Season ticket', membership: 'Membership', donation: 'Donation' }
    trackPurchaseOnce(gaId, String(o.order_number ?? o.id), {
      currency: String(o.currency ?? 'usd').toUpperCase(),
      value: dollars(o.total_cents),
      shipping: dollars(o.booking_fee_cents ?? 0), // the booking fee, so value = items + shipping
      items: ((o as any).order_items ?? []).map((i: any) => ({
        item_id: i.ticket_product_id ?? i.season_pass_id ?? i.membership_plan_id ?? i.id,
        item_name: i.description ?? 'Ticket',
        item_category: category[i.item_type] ?? 'Ticket',
        item_brand: club?.name,
        price: dollars(i.unit_price_cents),
        quantity: i.quantity,
      })),
    }, cs)
  } catch {
    /* analytics must never get in the way of the confirmation page */
  }
}
