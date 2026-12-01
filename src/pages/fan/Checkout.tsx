import { useAuth } from '../../lib/auth'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { callFn, supabase } from '../../lib/supabase'
import { brandVars } from '../../lib/brand'
import { clubTz, readBasket, writeBasket } from '../../lib/club'
import { bookingFeeCents, fmtDate, fmtTime, formatMoney } from '../../lib/format'
import { Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'

export function Checkout() {
  const nav = useNavigate()
  const basket = readBasket()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const data = useAsync(async () => {
    if (!basket) return null
    const { data: game } = await supabase
      .from('games')
      .select('id, title, starts_at, venue, club_id, clubs(name, slug, primary_color, secondary_color, booking_fee_bps, club_settings(timezone))')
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

  if (!basket) return <div className="page"><Empty title="Your basket is empty"><Link className="font-semibold text-brand" to="/">Find a game</Link></Empty></div>
  if (data.loading) return <Spinner />
  if (!data.data) return <div className="page"><Empty title="That game is no longer available" /></div>

  const { game, products, pct } = data.data
  const unitOf = (cents: number) => Math.round((cents * (100 - pct)) / 100)
  const club: any = game.clubs
  const tz = clubTz(club)
  const lines = basket.lines.map((l) => ({ ...l, product: products.find((p: any) => p.id === l.productId) })).filter((l) => l.product)
  const subtotal = lines.reduce((s, l) => s + l.qty * unitOf(l.product!.price_cents), 0)
  const fee = bookingFeeCents(subtotal, club.booking_fee_bps ?? 0)

  async function pay() {
    setBusy(true)
    setError(null)
    try {
      const { url } = await callFn<{ url: string }>('create-checkout', {
        game_id: basket!.gameId,
        lines: basket!.lines.map((l) => ({ product_id: l.productId, qty: l.qty })),
        return_url: window.location.origin,
      })
      window.location.href = url
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div style={brandVars(club.primary_color, club.secondary_color)} className="page max-w-lg space-y-4">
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
          {fee > 0 && (
            <li className="flex justify-between py-2 text-sm text-slate-600">
              <span>Booking fee ({(club.booking_fee_bps / 100).toFixed(0)}%)</span>
              <span>{formatMoney(fee)}</span>
            </li>
          )}
          <li className="flex justify-between pt-3 text-lg font-extrabold">
            <span>Total</span>
            <span>{formatMoney(subtotal + fee)}</span>
          </li>
        </ul>
      </div>
      <ErrorNote error={error} />
      <button className="btn-primary w-full py-3 text-base" onClick={pay} disabled={busy || subtotal <= 0}>
        {busy ? 'Taking you to payment…' : 'Pay securely'}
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
        ? await supabase.from('memberships').select('id').eq('plan_id', planId).eq('user_id', user?.id ?? '').in('status', ['active', 'past_due']).limit(1).maybeSingle()
        : await supabase.from('orders').select('id, order_number, total_cents').eq('provider_session_id', sessionId).maybeSingle()
      if (stop) return
      if (data) return setOrder(data)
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
