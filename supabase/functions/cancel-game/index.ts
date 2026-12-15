import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please sign in again.')
  return data.user
}

// Runs fn over items, a few at a time, so a big game doesn't hit Stripe all at once or take too long.
async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

const LIVE = ['paid', 'partially_refunded']

/**
 * Cancels a game for a club admin:
 *  1. marks the game cancelled (it can't go back on sale),
 *  2. refunds every online single-game order in full, booking fee included, through the club's Stripe account,
 *  3. voids every ticket for the game, including season, membership and complimentary tickets,
 *  4. emails each order's buyer (and any other ticket holders) once.
 * Safe to run again: it picks up where it left off and retries any refunds that failed.
 * Send { preview: true } to see what would happen without changing anything.
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const { game_id, message, preview } = await req.json()
    if (!game_id) throw new HttpError(400, 'Choose a game.')

    const { data: game } = await admin.from('games').select('id, club_id, title, status, cancelled_at').eq('id', game_id).maybeSingle()
    if (!game) throw new HttpError(404, 'Game not found.')
    const { data: member } = await admin.from('club_members').select('role').eq('club_id', game.club_id).eq('user_id', user.id).maybeSingle()
    if (!member || !['owner', 'admin'].includes(member.role)) throw new HttpError(403, 'Only club admins can cancel games.')

    const { data: orders, error: oe } = await admin
      .from('orders')
      .select('id, order_number, order_type, provider, provider_payment_id, total_cents, refunded_cents, platform_fee_cents, status')
      .eq('game_id', game.id)
      .in('status', LIVE)
    if (oe) throw new HttpError(500, oe.message)
    const toRefund = (orders ?? []).filter((o: any) => o.order_type === 'online' && o.provider === 'stripe' && o.provider_payment_id && o.total_cents > o.refunded_cents)
    const boxOffice = (orders ?? []).filter((o: any) => o.order_type === 'box_office')
    const { count: liveTickets } = await admin.from('tickets').select('id', { count: 'exact', head: true }).eq('game_id', game.id).in('status', ['valid', 'transferred'])
    // Orders that still hold a working ticket for this game (single-game, season, membership, complimentary).
    const { data: liveRows } = await admin.from('tickets').select('order_id').eq('game_id', game.id).in('status', ['valid', 'transferred']).not('order_id', 'is', null)
    const liveTicketOrders = [...new Set((liveRows ?? []).map((t: any) => t.order_id as string))]
    const singleIds = new Set((orders ?? []).map((o: any) => o.id))
    const otherOrders = liveTicketOrders.filter((id) => !singleIds.has(id)).length

    if (preview) {
      return json({
        already_cancelled: game.status === 'cancelled',
        orders_to_refund: toRefund.length,
        refund_cents: toRefund.reduce((s: number, o: any) => s + o.total_cents - o.refunded_cents, 0),
        box_office_orders: boxOffice.length,
        season_and_member_orders: otherOrders,
        tickets_to_void: liveTickets ?? 0,
      })
    }

    // 1. Cancel the game first, so nothing more can be sold while refunds run.
    if (game.status !== 'cancelled') {
      const { error } = await admin
        .from('games')
        .update({ status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by: user.id, cancel_message: String(message ?? '').trim().slice(0, 1000) || null })
        .eq('id', game.id)
      if (error) throw new HttpError(500, error.message)
    }

    // 2. Refunds. The money comes from the club's Stripe balance (direct charges). Bandwagon's fee follows the same
    // policy as other refunds: kept unless the REFUND_PLATFORM_FEE secret is "true".
    const key = Deno.env.get('STRIPE_SECRET_KEY')
    const returnFee = Deno.env.get('REFUND_PLATFORM_FEE') === 'true'
    const { data: billing } = await admin.from('club_billing').select('stripe_account_id').eq('club_id', game.club_id).single()
    const failed: { order_id: string; order_number: number | null; error: string }[] = []
    let refundedOrders = 0
    let refundedCents = 0
    if (toRefund.length && (!key || !billing?.stripe_account_id)) {
      for (const o of toRefund) failed.push({ order_id: o.id, order_number: o.order_number, error: 'Stripe is not connected.' })
    } else {
      await pool(toRefund, 4, async (o: any) => {
        const amount = o.total_cents - o.refunded_cents
        try {
          const body = new URLSearchParams({ payment_intent: o.provider_payment_id, amount: String(amount) })
          body.set('metadata[source]', 'bandwagon')
          body.set('metadata[reason]', 'game_cancelled')
          body.set('refund_application_fee', returnFee && o.platform_fee_cents > 0 ? 'true' : 'false')
          const res = await fetch('https://api.stripe.com/v1/refunds', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${key}`,
              'Stripe-Account': billing!.stripe_account_id,
              'Content-Type': 'application/x-www-form-urlencoded',
              // A rerun after a timeout gets the same refund back instead of paying out twice.
              'Idempotency-Key': `bw-cancel-${o.id}-${o.refunded_cents}`,
            },
            body,
          })
          const out = await res.json()
          if (!res.ok) throw new Error(out?.error?.message ?? 'Stripe could not process the refund.')
          const { error } = await admin.rpc('record_refund', {
            p: { order_id: o.id, amount_cents: amount, reason: 'Game cancelled', provider_refund_id: out.id, created_by: user.id, skip_fee: !returnFee, void_all: true },
          })
          if (error) throw new Error(`Refunded in Stripe but not recorded: ${error.message}`)
          refundedOrders++
          refundedCents += amount
        } catch (e) {
          failed.push({ order_id: o.id, order_number: o.order_number, error: e instanceof Error ? e.message : String(e) })
        }
      })
    }

    // 3. Every remaining ticket for this game stops scanning: season, membership, complimentary and box office too.
    const { data: voided } = await admin.from('tickets').update({ status: 'void' }).eq('game_id', game.id).in('status', ['valid', 'transferred']).select('id')

    // 4. Emails, once per order. Orders whose refund failed are told only once the refund has gone through.
    // Who to tell: orders that were live when this run started, plus any order refunded by an earlier run of this
    // cancellation (so a rerun catches emails that failed). Already-sent emails are skipped by the email function.
    const { data: gameOrders } = await admin.from('orders').select('id').eq('game_id', game.id)
    const { data: earlier } = gameOrders?.length
      ? await admin.from('refunds').select('order_id').eq('reason', 'Game cancelled').in('order_id', gameOrders.map((o: any) => o.id))
      : { data: [] as any[] }
    const skip = new Set(failed.map((f) => f.order_id))
    const notify = [...new Set([...singleIds, ...liveTicketOrders, ...(earlier ?? []).map((r: any) => r.order_id)])].filter((id) => !skip.has(id))
    let emailed = 0
    let emailFailures = 0
    await pool(notify, 5, async (orderId: string) => {
      try {
        const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-game-cancelled-email`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ game_id: game.id, order_id: orderId }),
        })
        const out = await r.json().catch(() => ({}))
        if (!r.ok) emailFailures++
        else emailed += Number(out.sent ?? 0)
      } catch {
        emailFailures++
      }
    })

    return json({
      ok: failed.length === 0 && emailFailures === 0,
      refunded_orders: refundedOrders,
      refunded_cents: refundedCents,
      tickets_voided: voided?.length ?? 0,
      emails_sent: emailed,
      email_failures: emailFailures,
      box_office_orders: boxOffice.length,
      failed,
    })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
