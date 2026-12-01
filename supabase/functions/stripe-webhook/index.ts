import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const enc = new TextEncoder()

// Emails the tickets for an order. Never blocks or fails the order itself.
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
      if (s.payment_status === 'paid' && m.kind === 'season_pass' && m.club_id && m.season_pass_id && m.buyer_id) {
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
            booking_fee_cents: Number(m.booking_fee),
            platform_fee_cents: Number(m.platform_fee),
            fee_mode: m.fee_mode,
            fee_waived: m.fee_waived === 'true',
            fee_bps: Number(m.fee_bps),
          },
        })
        if (error) throw new Error(`fulfill_season_pass failed: ${error.message}`)
        if (orderId) await sendTicketEmail(orderId)
        if (s.amount_total !== Number(m.subtotal) + Number(m.booking_fee)) console.error('Amount mismatch on session', s.id)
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
        if (s.amount_total !== Number(m.subtotal) + Number(m.booking_fee)) console.error('Amount mismatch on session', s.id)
      }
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
