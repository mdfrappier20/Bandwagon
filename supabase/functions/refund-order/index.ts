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

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please sign in again.')
  return data.user
}

// Full or partial refund. Payments are direct charges on the club's own Stripe account, so the refund is paid from
// the club's Stripe balance, never from Bandwagon's. (There is no transfer to reverse: reverse_transfer only applies to
// destination charges.) Bandwagon keeps its platform fee on refunds, as the Terms make clubs responsible for the cost
// of refunds they issue. Set the REFUND_PLATFORM_FEE secret to "true" to hand the fee back in proportion instead.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const { order_id, amount_cents, reason, void_ticket_ids, void_all, cancel_membership } = await req.json()
    const amount = Math.floor(Number(amount_cents))
    if (!order_id || !(amount > 0)) throw new HttpError(400, 'Enter a refund amount.')

    const { data: order } = await admin.from('orders').select('*').eq('id', order_id).maybeSingle()
    if (!order) throw new HttpError(404, 'Order not found.')

    const { data: member } = await admin.from('club_members').select('role').eq('club_id', order.club_id).eq('user_id', user.id).maybeSingle()
    if (!member || !['owner', 'admin'].includes(member.role)) throw new HttpError(403, 'Only club admins can refund orders.')
    if (amount > order.total_cents - order.refunded_cents) throw new HttpError(400, 'That is more than is left to refund.')

    const { data: items } = await admin.from('order_items').select('item_type').eq('order_id', order_id)
    const isMembership = !!items?.some((i: any) => i.item_type === 'membership')

    const returnFee = Deno.env.get('REFUND_PLATFORM_FEE') === 'true'
    let providerRefundId: string | null = null
    let subscriptionId: string | null = null
    if (order.order_type === 'online' && order.provider === 'stripe') {
      const key = Deno.env.get('STRIPE_SECRET_KEY')
      if (!key) throw new HttpError(503, 'Payments are not switched on.')
      const { data: billing } = await admin.from('club_billing').select('stripe_account_id').eq('club_id', order.club_id).single()
      const headers = { Authorization: `Bearer ${key}`, 'Stripe-Account': billing!.stripe_account_id }
      const body = new URLSearchParams({ amount: String(amount) })
      body.set('metadata[source]', 'bandwagon') // lets the webhook skip refunds that the app records itself
      if (isMembership) {
        // Membership orders store the Stripe invoice id; find the payment behind it.
        const ir = await fetch(`https://api.stripe.com/v1/invoices/${order.provider_payment_id}?expand[]=payments`, { headers })
        const inv = await ir.json()
        if (!ir.ok) throw new HttpError(502, inv?.error?.message ?? 'Could not find this membership payment in Stripe.')
        subscriptionId = inv.subscription ?? inv.parent?.subscription_details?.subscription ?? null
        const paid = inv.payments?.data?.find((x: any) => x.status === 'paid')?.payment
        const pi = inv.payment_intent ?? paid?.payment_intent
        const ch = inv.charge ?? paid?.charge
        if (pi) body.set('payment_intent', pi)
        else if (ch) body.set('charge', ch)
        else throw new HttpError(502, 'Could not find the card payment for this membership.')
      } else {
        body.set('payment_intent', order.provider_payment_id)
      }
      body.set('refund_application_fee', returnFee && order.platform_fee_cents > 0 ? 'true' : 'false')
      // Same order, same amount already refunded so far, same request: Stripe returns the first refund instead of
      // paying out twice (double-clicks, two admins at once, network retries).
      const idemKey = `bw-refund-${order.id}-${order.refunded_cents}-${amount}`
      const res = await fetch('https://api.stripe.com/v1/refunds', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': idemKey },
        body,
      })
      const out = await res.json()
      if (!res.ok) throw new HttpError(502, out?.error?.message ?? 'Stripe could not process the refund.')
      providerRefundId = out.id

      // Optionally end the membership straight away so it doesn't renew or keep its discount.
      if (isMembership && cancel_membership && subscriptionId) {
        const cr = await fetch(`https://api.stripe.com/v1/subscriptions/${subscriptionId}`, { method: 'DELETE', headers })
        if (!cr.ok && cr.status !== 404) console.error('Could not cancel subscription', subscriptionId, await cr.text())
        const { data: ended } = await admin.from('memberships').update({ status: 'cancelled', ends_at: new Date().toISOString(), cancel_at_period_end: false }).eq('provider_subscription_id', subscriptionId).select('id')
        // Included season tickets for upcoming games stop working too.
        for (const m of ended ?? []) {
          const { data: upcoming } = await admin.from('games').select('id').eq('club_id', order.club_id).gt('starts_at', new Date().toISOString())
          if (upcoming?.length) await admin.from('tickets').update({ status: 'void' }).eq('membership_id', m.id).eq('status', 'valid').in('game_id', upcoming.map((g: any) => g.id))
        }
      }
    }

    const { error } = await admin.rpc('record_refund', {
      p: {
        order_id,
        amount_cents: amount,
        reason: reason || null,
        provider_refund_id: providerRefundId,
        created_by: user.id,
        skip_fee: !returnFee, // keep the ledger in step with what Stripe actually did with the fee
        void_all: !!void_all,
        void_ticket_ids: Array.isArray(void_ticket_ids) ? void_ticket_ids : [],
      },
    })
    if (error) throw new HttpError(500, `The refund went through at the payment provider but could not be recorded: ${error.message}`)
    // Tell the buyer. Never blocks or fails the refund itself.
    try {
      await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-refund-email`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id,
          amount_cents: amount,
          refund_key: providerRefundId ?? `${order_id}-${order.refunded_cents}-${amount}`,
          membership_ended: !!(isMembership && cancel_membership && subscriptionId),
          tickets_cancelled: !!void_all || (Array.isArray(void_ticket_ids) && void_ticket_ids.length > 0),
        }),
      })
    } catch (e) {
      console.error('refund email request failed', e)
    }
    return json({ ok: true, provider_refund_id: providerRefundId })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
