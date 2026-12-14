import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const enc = new TextEncoder()

// Emails the tickets for an order. Never blocks or fails the order itself.
async function sendMembershipEmail(orderId: string) {
  try {
    await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-membership-email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId }),
    })
  } catch (e) {
    console.error('membership email request failed', e)
  }
}

// Receipt to the donor and a heads-up to the club. Never blocks or fails the donation itself.
async function sendDonationEmail(orderId: string) {
  try {
    await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-donation-email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId }),
    })
  } catch (e) {
    console.error('donation email request failed', e)
  }
}

async function sendTicketEmail(orderId: string) {
  try {
    await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-ticket-email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId }),
    })
  } catch (e) {
    console.error('ticket email request failed', e)
  }
}


// A refund made directly in the Stripe dashboard: record it so the order shows as refunded. Refunds made from the app are tagged and skipped.
async function recordStripeRefund(r: any) {
  if (!r?.id || r.metadata?.source === 'bandwagon') return
  if (r.status === 'failed' || r.status === 'canceled') return
  const pi = typeof r.payment_intent === 'string' ? r.payment_intent : r.payment_intent?.id
  if (!pi) return // membership invoice refunds are not synced yet
  const { data: dup } = await admin.from('refunds').select('id').eq('provider_refund_id', r.id).maybeSingle()
  if (dup) return
  const { data: order } = await admin.from('orders').select('id, total_cents, refunded_cents').eq('provider', 'stripe').eq('provider_payment_id', pi).maybeSingle()
  if (!order) return
  const amount = Number(r.amount)
  if (!(amount > 0) || order.refunded_cents + amount > order.total_cents) return
  const { error } = await admin.rpc('record_refund', {
    p: {
      order_id: order.id,
      amount_cents: amount,
      reason: 'Refunded in Stripe',
      provider_refund_id: r.id,
      created_by: null,
      skip_fee: true, // refunds made in the Stripe dashboard do not return the platform fee
      void_all: order.refunded_cents + amount >= order.total_cents,
    },
  })
  if (error) throw new Error(`record_refund failed: ${error.message}`)
  try {
    await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-refund-email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: order.id, amount_cents: amount, refund_key: r.id, membership_ended: false, tickets_cancelled: order.refunded_cents + amount >= order.total_cents }),
    })
  } catch (e) {
    console.error('refund email request failed', e)
  }
}

const statusOf = (st: string): string | null =>
  st === 'active' || st === 'trialing' ? 'active' : st === 'past_due' || st === 'unpaid' ? 'past_due' : st === 'canceled' ? 'cancelled' : st === 'incomplete_expired' ? 'expired' : null

// Reads the subscription from Stripe (the source of truth), then updates our membership row and, for a paid invoice, records it once.
async function syncMembership(account: string | undefined, subId: string, invoiceId?: string | null, buyerEmail?: string | null, discountCents = 0) {
  const key = Deno.env.get('STRIPE_SECRET_KEY')
  if (!key || !subId) return
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` }
  if (account) headers['Stripe-Account'] = account
  const res = await fetch(`https://api.stripe.com/v1/subscriptions/${subId}`, { headers })
  const sub = await res.json()
  if (!res.ok) throw new Error(`Stripe subscription lookup failed: ${sub?.error?.message ?? res.status}`)
  const m = sub.metadata ?? {}
  if (m.kind !== 'membership' || !m.club_id || !m.membership_plan_id || !m.buyer_id) return
  const status = statusOf(sub.status)
  if (!status) return
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end
  const { data: profile } = await admin.from('profiles').select('full_name, email').eq('id', m.buyer_id).maybeSingle()
  const { error } = await admin.rpc('apply_membership_event', {
    p: {
      club_id: m.club_id,
      plan_id: m.membership_plan_id,
      user_id: m.buyer_id,
      subscription_id: sub.id,
      status,
      period_end: end ? new Date(end * 1000).toISOString() : null,
      cancel_at_period_end: !!sub.cancel_at_period_end,
      invoice_id: invoiceId ?? null,
      name: m.plan_name ?? 'Membership',
      currency: sub.currency,
      subtotal_cents: Number(m.subtotal),
      discount_cents: discountCents,
      promo_code_id: m.promo_code_id || null,
      booking_fee_cents: Number(m.booking_fee),
      platform_fee_cents: Number(m.platform_fee),
      fee_mode: m.fee_mode,
      fee_waived: m.fee_waived === 'true',
      fee_bps: Number(m.fee_bps),
      buyer_email: buyerEmail ?? profile?.email ?? null,
      buyer_name: profile?.full_name ?? null,
    },
  })
  if (error) throw new Error(`apply_membership_event failed: ${error.message}`)
  if (invoiceId) {
    const { data: o } = await admin.from('orders').select('id').eq('provider', 'stripe').eq('provider_payment_id', invoiceId).maybeSingle()
    if (o?.id) await sendMembershipEmail(o.id)
  }
}

async function verifySignature(payload: string, header: string, secret: string): Promise<boolean> {
  const t = header.split(',').find((p) => p.startsWith('t='))?.slice(2)
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))
  if (!t || sigs.length === 0) return false
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false // reject replays older than 5 minutes
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)))
  const expected = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('')
  return sigs.some((s) => {
    if (s.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < s.length; i++) diff |= s.charCodeAt(i) ^ expected.charCodeAt(i) // constant-time compare
    return diff === 0
  })
}

// Creates orders and tickets only after Stripe confirms payment. Tickets are never created from the browser.
Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  if (!secret) return new Response('Webhook secret not configured', { status: 503 })
  const payload = await req.text()
  if (!(await verifySignature(payload, req.headers.get('stripe-signature') ?? '', secret))) {
    return new Response('Invalid signature', { status: 400 })
  }

  const event = JSON.parse(payload)
  try {
    const { data: seen } = await admin.from('webhook_events').select('id, processed_at').eq('provider', 'stripe').eq('event_id', event.id).maybeSingle()
    if (seen?.processed_at) return new Response('Already processed', { status: 200 })
    if (!seen) await admin.from('webhook_events').insert({ provider: 'stripe', event_id: event.id, event_type: event.type, payload: event })

    if (event.type === 'checkout.session.completed') {
      const s = event.data.object
      const m = s.metadata ?? {}
      if (s.mode === 'subscription' && m.kind === 'membership') {
        if (s.payment_status === 'paid' && s.subscription) await syncMembership(event.account, s.subscription, s.invoice, s.customer_details?.email ?? s.customer_email, Number(s.total_details?.amount_discount ?? 0))
      } else if (s.payment_status === 'paid' && m.kind === 'donation' && m.club_id && m.buyer_id) {
        const { data: profile } = await admin.from('profiles').select('full_name, email').eq('id', m.buyer_id).maybeSingle()
        const { data: donationId, error } = await admin.rpc('fulfill_donation', {
          p: {
            club_id: m.club_id,
            buyer_id: m.buyer_id,
            buyer_email: s.customer_details?.email ?? s.customer_email ?? profile?.email ?? null,
            buyer_name: profile?.full_name ?? null,
            provider: 'stripe',
            provider_payment_id: s.payment_intent,
            provider_session_id: s.id,
            currency: s.currency,
            subtotal_cents: Number(m.subtotal),
            platform_fee_cents: Number(m.platform_fee),
            fee_mode: m.fee_mode,
            fee_waived: m.fee_waived === 'true',
            fee_bps: Number(m.fee_bps),
          },
        })
        if (error) throw new Error(`fulfill_donation failed: ${error.message}`)
        if (donationId) await sendDonationEmail(donationId)
      } else if (s.payment_status === 'paid' && m.kind === 'season_pass' && m.club_id && m.season_pass_id && m.buyer_id) {
        const { data: profile } = await admin.from('profiles').select('full_name, email').eq('id', m.buyer_id).maybeSingle()
        const { data: orderId, error } = await admin.rpc('fulfill_season_pass', {
          p: {
            club_id: m.club_id,
            season_pass_id: m.season_pass_id,
            name: m.pass_name ?? 'Season ticket',
            buyer_id: m.buyer_id,
            buyer_email: s.customer_details?.email ?? s.customer_email ?? profile?.email ?? null,
            buyer_name: profile?.full_name ?? null,
            holder_name: profile?.full_name ?? null,
            provider: 'stripe',
            provider_payment_id: s.payment_intent,
            provider_session_id: s.id,
            currency: s.currency,
            subtotal_cents: Number(m.subtotal),
            discount_cents: Number(m.discount ?? 0),
            promo_code_id: m.promo_code_id || null,
            booking_fee_cents: Number(m.booking_fee),
            platform_fee_cents: Number(m.platform_fee),
            fee_mode: m.fee_mode,
            fee_waived: m.fee_waived === 'true',
            fee_bps: Number(m.fee_bps),
          },
        })
        if (error) throw new Error(`fulfill_season_pass failed: ${error.message}`)
        if (orderId) await sendTicketEmail(orderId)
        if (s.amount_total !== Number(m.subtotal) - Number(m.discount ?? 0) + Number(m.booking_fee)) console.error('Amount mismatch on session', s.id)
      } else if (s.payment_status === 'paid' && m.club_id && m.game_id && m.buyer_id) {
        const parsed = String(m.lines)
          .split('|')
          .map((x: string) => x.split(':'))
          .map(([id, qty, price]) => ({ product_id: id, qty: Number(qty), unit_price_cents: Number(price) }))
        const { data: products } = await admin.from('ticket_products').select('id, name').in('id', parsed.map((p) => p.product_id))
        const { data: profile } = await admin.from('profiles').select('full_name, email').eq('id', m.buyer_id).maybeSingle()
        const { data: orderId, error } = await admin.rpc('fulfill_order', {
          p: {
            club_id: m.club_id,
            game_id: m.game_id,
            buyer_id: m.buyer_id,
            buyer_email: s.customer_details?.email ?? s.customer_email ?? profile?.email ?? null,
            buyer_name: profile?.full_name ?? null,
            holder_name: profile?.full_name ?? null,
            provider: 'stripe',
            provider_payment_id: s.payment_intent,
            provider_session_id: s.id,
            currency: s.currency,
            subtotal_cents: Number(m.subtotal),
            discount_cents: Number(m.discount ?? 0),
            promo_code_id: m.promo_code_id || null,
            booking_fee_cents: Number(m.booking_fee),
            platform_fee_cents: Number(m.platform_fee),
            fee_mode: m.fee_mode,
            fee_waived: m.fee_waived === 'true',
            fee_bps: Number(m.fee_bps),
            order_type: 'online',
            lines: parsed.map((p) => ({ ...p, name: products?.find((x) => x.id === p.product_id)?.name ?? 'Ticket' })),
          },
        })
        if (error) throw new Error(`fulfill_order failed: ${error.message}`)
        if (orderId) await sendTicketEmail(orderId)
        if (s.amount_total !== Number(m.subtotal) - Number(m.discount ?? 0) + Number(m.booking_fee)) console.error('Amount mismatch on session', s.id)
      }
    } else if (event.type === 'invoice.paid') {
      const inv = event.data.object
      const subId = inv.subscription ?? inv.parent?.subscription_details?.subscription
      if (subId && inv.amount_paid > 0) await syncMembership(event.account, subId, inv.id, inv.customer_email, (inv.total_discount_amounts ?? []).reduce((a: number, d: any) => a + (d.amount ?? 0), 0))
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      await syncMembership(event.account, event.data.object.id)
    } else if (event.type === 'refund.created' || event.type === 'refund.updated') {
      await recordStripeRefund(event.data.object)
    } else if (event.type === 'account.updated') {
      const a = event.data.object
      await admin.from('club_billing').update({ stripe_charges_enabled: !!a.charges_enabled }).eq('stripe_account_id', a.id)
    }

    await admin.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('provider', 'stripe').eq('event_id', event.id)
    return new Response('ok', { status: 200 })
  } catch (e) {
    console.error(e)
    return new Response('Processing failed', { status: 500 }) // Stripe retries automatically
  }
})
