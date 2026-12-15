import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtTime, formatMoney } from '../../lib/format'
import { Empty, ErrorNote, Spinner, Stat, useAsync } from '../../components/ui'

export default function Dashboard() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id

  const d = useAsync(async () => {
    const [orders, games, products, billing, settings] = await Promise.all([
      supabase.from('orders').select('game_id, total_cents, refunded_cents, status').eq('club_id', clubId).in('status', ['paid', 'partially_refunded', 'refunded']),
      supabase.from('games').select('id, title, starts_at, status').eq('club_id', clubId).order('starts_at'),
      supabase.from('ticket_products').select('game_id, sold_count').eq('club_id', clubId),
      supabase.from('club_billing').select('stripe_charges_enabled, stripe_payouts_enabled, fee_mode, fee_waived, platform_fee_bps').eq('club_id', clubId).maybeSingle(),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
    ])
    const err = orders.error || games.error || products.error
    if (err) throw err
    return { orders: orders.data ?? [], games: games.data ?? [], products: products.data ?? [], billing: billing.data, tz: settings.data?.timezone }
  }, [clubId])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { orders, games, products, billing, tz } = d.data!

  const net = (o: any) => o.total_cents - o.refunded_cents
  const revenue = orders.reduce((s: number, o: any) => s + net(o), 0)
  const sold = products.reduce((s: number, p: any) => s + p.sold_count, 0)
  const next = games.find((g: any) => new Date(g.starts_at).getTime() > Date.now() && g.status !== 'draft')

  const perGame = games
    .map((g: any) => ({ g, rev: orders.filter((o: any) => o.game_id === g.id).reduce((s: number, o: any) => s + net(o), 0) }))
    .filter((x: any) => x.rev > 0)
    .slice(-8)
  const max = Math.max(1, ...perGame.map((x: any) => x.rev))

  return (
    <div className="page space-y-5">
      {/* Large shortcut to the scanner on phones */}
      <Link to="/scan" className="btn-accent w-full py-4 text-lg sm:hidden">Scan tickets</Link>

      {billing && !(billing.stripe_charges_enabled && billing.stripe_payouts_enabled) && (
        <div className="card flex flex-col gap-2 border-amber-300 bg-amber-50 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold">Connect Stripe to start selling</p>
            <p className="text-sm text-slate-600">Fans can't pay until your Stripe account is connected.</p>
          </div>
          <Link to="/admin/settings?tab=payments" className="btn-primary">Connect Stripe</Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Revenue" value={formatMoney(revenue)} sub="after refunds" />
        <Stat label="Tickets sold" value={sold} />
        <Stat label="Orders" value={orders.filter((o: any) => o.status !== 'refunded').length} />
        <Stat
          label="Next game"
          value={next ? fmtDate(next.starts_at, tz, { weekday: undefined }) : '—'}
          sub={next ? `${next.title} · ${fmtTime(next.starts_at, tz)}` : 'None scheduled'}
        />
      </div>

      <section className="card">
        <h2 className="h2 mb-3">Revenue per game</h2>
        {perGame.length === 0 ? (
          <Empty title="No sales yet">
            <Link className="font-semibold text-brand" to="/admin/games/new">Create a game</Link> and put tickets on sale.
          </Empty>
        ) : (
          <div className="space-y-2">
            {perGame.map(({ g, rev }: any) => (
              <div key={g.id} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 truncate sm:w-44">{g.title}</span>
                <div className="h-6 flex-1 rounded bg-slate-100">
                  <div className="h-6 rounded bg-brand" style={{ width: `${(rev / max) * 100}%` }} />
                </div>
                <span className="w-20 shrink-0 text-right font-semibold">{formatMoney(rev)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
