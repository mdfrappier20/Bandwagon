import { createClient } from 'npm:@supabase/supabase-js@2'
import { CHECKOUT_POLICY_VERSION, checkoutTermsText, type CheckoutKind } from '../_shared/checkoutTerms.ts'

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
  if (error || !data.user) throw new HttpError(401, 'Please sign in to continue.')
  return data.user
}

function siteOrigin(returnUrl: string): string {
  const site = Deno.env.get('SITE_URL')
  const asked = new URL(returnUrl).origin
  if (!site) return asked
  const allowed = new URL(site).origin
  return asked === allowed || asked.startsWith('http://localhost') ? asked : allowed
}

// Apple Pay and Google Pay need the site registered on each club's Stripe account. Best effort, once per club per run.
const registered = new Set<string>()
function registerWalletDomain(key: string, account: string, origin: string) {
  const host = new URL(origin).hostname
  if (host === 'localhost' || registered.has(`${account}:${host}`)) return
  registered.add(`${account}:${host}`)
  fetch('https://api.stripe.com/v1/payment_method_domains', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Stripe-Account': account, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ domain_name: host }),
  }).catch(() => undefined)
}

function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for')
  return (fwd ? fwd.split(',')[0] : req.headers.get('cf-connecting-ip') ?? req.headers.get('x-real-ip') ?? '').trim().slice(0, 64)
}

const V2_VERSION = '2026-11-18.endive'
// Asks Stripe directly whether the club can take card payments AND receive payouts, and keeps our copy in step.
// If Stripe can't be reached, falls back to the last status we stored.
async function sellingStatus(key: string, clubId: string, billing: any): Promise<{ charges: boolean; payouts: boolean }> {
  try {
    const get = async (q: string) => {
      const res = await fetch(`https://api.stripe.com/v2/core/accounts/${billing.stripe_account_id}?${q}`, {
        headers: { Authorization: `Bearer ${key}`, 'Stripe-Version': V2_VERSION },
      })
      return res.ok ? await res.json() : null
    }
    let a = await get('include=configuration.merchant')
    if (!a?.configuration?.merchant) a = await get('include[]=configuration.merchant')
    const caps = a?.configuration?.merchant?.capabilities
    if (!caps) throw new Error('no capabilities')
    const charges = caps.card_payments?.status === 'active'
    const payouts = caps.stripe_balance?.payouts?.status === 'active'
    if (charges !== !!billing.stripe_charges_enabled || payouts !== !!billing.stripe_payouts_enabled) {
      await admin.from('club_billing').update({ stripe_charges_enabled: charges, stripe_payouts_enabled: payouts }).eq('club_id', clubId)
    }
    return { charges, payouts }
  } catch {
    return { charges: !!billing.stripe_charges_enabled, payouts: !!billing.stripe_payouts_enabled }
  }
}

// All amounts and fees are calculated here, never in the browser.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
    if (!stripeKey) throw new HttpError(503, 'Payments are not switched on yet.')

    const { game_id, lines, return_url, season_pass_id, membership_plan_id, embedded, promo_code, donation_club_id, donation_cents, consent } = await req.json()
    const isDonation = !!donation_club_id
    const isSeason = !!season_pass_id
    const isMember = !!membership_plan_id
    const kind: CheckoutKind = isDonation ? 'donation' : isMember ? 'membership' : isSeason ? 'season_pass' : 'tickets'

    // No payment without the checkout agreement ticked, on the current version of the wording.
    if (consent?.agreed !== true) throw new HttpError(400, 'Please tick the box to agree to the Terms and refund policy before paying.')
    if (consent?.policy_version !== CHECKOUT_POLICY_VERSION) throw new HttpError(409, 'Our terms have been updated. Please reload the page and try again.')
    let eventName = ''
    let eventDate = ''
    let clubId: string
    let label: string
    let subtotal = 0
    const items: { id: string; name: string; qty: number; price: number }[] = []
    let currency = 'usd'

    if (isDonation) {
      const { data: club } = await admin.from('clubs').select('id, name, status').eq('id', donation_club_id).maybeSingle()
      if (!club || club.status !== 'active') throw new HttpError(400, "This club isn't available.")
      const { data: cs } = await admin.from('club_settings').select('donations_on, donation_min_cents').eq('club_id', club.id).maybeSingle()
      if (!cs?.donations_on) throw new HttpError(400, "This club isn't accepting donations right now.")
      const amt = Math.round(Number(donation_cents))
      if (!Number.isFinite(amt) || amt < (cs.donation_min_cents ?? 500)) throw new HttpError(400, `The smallest donation is $${((cs.donation_min_cents ?? 500) / 100).toFixed(2)}.`)
      if (amt > 1_000_000) throw new HttpError(400, 'For gifts over $10,000, please contact the club directly.')
      clubId = club.id
      label = club.name
      eventName = `Donation to ${club.name}`
      subtotal = amt
      items.push({ id: club.id, name: 'Donation', qty: 1, price: amt })
    } else if (isMember) {
      const { data: plan } = await admin
        .from('membership_plans')
        .select('id, club_id, name, price_cents, active, clubs(name, status)')
        .eq('id', membership_plan_id)
        .maybeSingle()
      if (!plan || !plan.active || (plan as any).clubs?.status !== 'active') throw new HttpError(400, "This membership isn't available.")
      const { data: cs } = await admin.from('club_settings').select('memberships_on_sale').eq('club_id', plan.club_id).maybeSingle()
      if (!cs?.memberships_on_sale) throw new HttpError(400, "Memberships aren't on sale yet.")
      const { data: have } = await admin.from('memberships').select('id').eq('plan_id', plan.id).eq('user_id', user.id).in('status', ['active', 'past_due']).limit(1)
      if (have?.length) throw new HttpError(400, "You're already a member. You can manage it from the club page.")
      clubId = plan.club_id
      label = (plan as any).clubs?.name ?? 'Membership'
      eventName = `${plan.name} membership`
      subtotal = plan.price_cents
      items.push({ id: plan.id, name: plan.name, qty: 1, price: plan.price_cents })
    } else if (isSeason) {
      const { data: pass } = await admin
        .from('season_passes')
        .select('id, club_id, name, price_cents, active, sale_starts_at, sale_ends_at, clubs(name, status)')
        .eq('id', season_pass_id)
        .maybeSingle()
      if (!pass || !pass.active || (pass as any).clubs?.status !== 'active') throw new HttpError(400, "This season ticket isn't available.")
      const { data: cs } = await admin.from('club_settings').select('season_tickets_on_sale').eq('club_id', pass.club_id).maybeSingle()
      if (!cs?.season_tickets_on_sale) throw new HttpError(400, "Season tickets aren't on sale yet.")
      const nowMs = Date.now()
      if ((pass.sale_starts_at && new Date(pass.sale_starts_at).getTime() > nowMs) || (pass.sale_ends_at && new Date(pass.sale_ends_at).getTime() < nowMs))
        throw new HttpError(400, "This season ticket isn't on sale right now.")
      clubId = pass.club_id
      label = (pass as any).clubs?.name ?? 'Season ticket'
      eventName = `${pass.name} season ticket`
      subtotal = pass.price_cents
      items.push({ id: pass.id, name: pass.name, qty: 1, price: pass.price_cents })
    } else {
    if (!game_id || !Array.isArray(lines) || lines.length === 0) throw new HttpError(400, 'Your basket is empty.')
    const wanted = new Map<string, number>()
    for (const l of lines) {
      const qty = Math.floor(Number(l.qty))
      if (!l.product_id || !(qty >= 1 && qty <= 50)) throw new HttpError(400, 'Invalid ticket quantity.')
      wanted.set(l.product_id, (wanted.get(l.product_id) ?? 0) + qty)
    }

    const { data: game } = await admin.from('games').select('id, title, status, club_id, starts_at, clubs(name, status)').eq('id', game_id).maybeSingle()
    if (!game || game.status !== 'on_sale' || (game as any).clubs?.status !== 'active') throw new HttpError(400, "Tickets for this game aren't on sale.")
    clubId = game.club_id
    label = game.title
    eventName = game.title
    eventDate = game.starts_at ?? ''

    const { data: products } = await admin
      .from('ticket_products')
      .select('id, name, price_cents, quantity, sold_count, max_per_order, active, sale_starts_at, sale_ends_at')
      .eq('game_id', game_id)
      .in('id', [...wanted.keys()])
    if (!products || products.length !== wanted.size) throw new HttpError(400, 'Some tickets are no longer available.')

    // Members get their plan's ticket discount on single-game tickets.
    const { data: mem } = await admin
      .from('memberships')
      .select('membership_plans(ticket_discount_percent)')
      .eq('club_id', game.club_id)
      .eq('user_id', user.id)
      .eq('status', 'active')
      .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    const pct = Math.min(100, Math.max(0, ...(mem ?? []).map((r: any) => (Array.isArray(r.membership_plans) ? r.membership_plans[0] : r.membership_plans)?.ticket_discount_percent ?? 0)))

    const now = Date.now()
    for (const p of products) {
      const qty = wanted.get(p.id)!
      if (!p.active || (p.sale_starts_at && new Date(p.sale_starts_at).getTime() > now) || (p.sale_ends_at && new Date(p.sale_ends_at).getTime() < now))
        throw new HttpError(400, `${p.name} isn't on sale right now.`)
      if (qty > p.max_per_order) throw new HttpError(400, `You can buy up to ${p.max_per_order} ${p.name} tickets per order.`)
      if (p.quantity != null && p.sold_count + qty > p.quantity) throw new HttpError(400, `Only ${Math.max(p.quantity - p.sold_count, 0)} ${p.name} tickets left.`)
      const unit = Math.round((p.price_cents * (100 - pct)) / 100)
      subtotal += qty * unit
      items.push({ id: p.id, name: p.name, qty, price: unit })
    }
    }
    // Hidden clubs only take online sales from their own team (so they can test).
    const { data: vis } = await admin.from('clubs').select('is_public').eq('id', clubId).single()
    if (vis && vis.is_public === false) {
      const { data: team } = await admin.from('club_members').select('role').eq('club_id', clubId).eq('user_id', user.id).maybeSingle()
      if (!team) throw new HttpError(400, "This club isn't taking online sales right now.")
    }
    if (subtotal <= 0) throw new HttpError(400, 'Nothing to pay for this order.')

    const { data: billing } = await admin.from('club_billing').select('*').eq('club_id', clubId).single()
    if (!billing?.stripe_account_id) throw new HttpError(400, "This club hasn't finished setting up payments yet.")
    // Clubs sell only when Stripe has switched on both card payments and payouts for their account.
    const ready = await sellingStatus(stripeKey, clubId, billing)
    if (!ready.charges || !ready.payouts) throw new HttpError(400, "This club hasn't finished setting up payments yet.")
    const { data: settings } = await admin.from('club_settings').select('currency').eq('club_id', clubId).maybeSingle()
    currency = settings?.currency ?? 'usd'

    // Promo code: checked and priced in the database, never trusted from the browser.
    let discount = 0
    let promoId = ''
    if (!isDonation && promo_code && String(promo_code).trim()) {
      const kind = isMember ? 'membership' : isSeason ? 'season' : 'tickets'
      const target = isMember || isSeason ? items[0].id : game_id
      const { data: q, error: qe } = await admin.rpc('promo_quote', { p_club: clubId, p_code: String(promo_code), p_user: user.id, p_kind: kind, p_target: target, p_subtotal: subtotal })
      const r = Array.isArray(q) ? q[0] : q
      if (qe || !r?.ok) throw new HttpError(400, r?.message ?? "That promo code isn't valid.")
      discount = r.discount_cents
      promoId = r.promo_id
    }

    // Platform fee: 3% by default, zero when HQ has waived it for this club. It is taken on what the buyer actually pays for the items.
    const waived = billing.fee_waived
    const platformFee = waived ? 0 : Math.round(((isMember ? subtotal : subtotal - discount) * billing.platform_fee_bps) / 10000)
    const bookingFee = billing.fee_mode === 'pass_on' && !waived && !isDonation ? platformFee : 0
    const total = subtotal - (isMember ? 0 : discount) + bookingFee
    if (total < 50) throw new HttpError(400, 'The minimum online payment is $0.50.')

    // Record the buyer's agreement before Stripe is involved. The row is linked to the order when payment completes.
    const ip = clientIp(req)
    const { data: consentRow, error: consentErr } = await admin
      .from('checkout_consents')
      .insert({
        user_id: user.id,
        buyer_email: user.email ?? null,
        club_id: clubId,
        kind,
        target_id: isDonation ? clubId : isMember || isSeason ? items[0].id : game_id,
        policy_version: CHECKOUT_POLICY_VERSION,
        terms_text: checkoutTermsText(kind),
        ip_address: ip || null,
        user_agent: (req.headers.get('user-agent') ?? '').slice(0, 500) || null,
      })
      .select('id')
      .single()
    if (consentErr || !consentRow) throw new HttpError(500, 'Could not record your agreement. Please try again.')

    const origin = siteOrigin(return_url ?? '')
    const body = new URLSearchParams()
    body.set('mode', isMember ? 'subscription' : 'payment')
    // Cards (which include Apple Pay and Google Pay) and Link only. Buy-now-pay-later methods like Klarna cost clubs much more per sale.
    body.set('payment_method_types[0]', 'card')
    body.set('payment_method_types[1]', 'link')
    // 3D Secure whenever the card's bank or Stripe's Radar asks for it. A successfully authenticated payment moves
    // fraud chargeback liability to the card's bank.
    body.set('payment_method_options[card][request_three_d_secure]', 'automatic')
    if (embedded) {
      // The payment form is shown inside Bandwagon's own page; the page moves on by itself when payment completes.
      body.set('ui_mode', 'embedded')
      body.set('redirect_on_completion', 'never')
    } else {
      body.set('success_url', isMember ? `${origin}/checkout/success?kind=membership&plan=${items[0].id}&session_id={CHECKOUT_SESSION_ID}` : `${origin}/checkout/success${isDonation ? '?kind=donation&' : '?'}session_id={CHECKOUT_SESSION_ID}`)
      body.set('cancel_url', isSeason || isMember || isDonation ? `${origin}/` : `${origin}/checkout`)
    }
    if (user.email) body.set('customer_email', user.email)
    body.set('client_reference_id', user.id)
    items.forEach((it, i) => {
      body.set(`line_items[${i}][quantity]`, String(it.qty))
      body.set(`line_items[${i}][price_data][currency]`, currency)
      body.set(`line_items[${i}][price_data][unit_amount]`, String(it.price))
      body.set(`line_items[${i}][price_data][product_data][name]`, `${it.name} · ${label}`)
      if (isMember) body.set(`line_items[${i}][price_data][recurring][interval]`, 'year')
    })
    if (bookingFee > 0) {
      const i = items.length
      body.set(`line_items[${i}][quantity]`, '1')
      body.set(`line_items[${i}][price_data][currency]`, currency)
      body.set(`line_items[${i}][price_data][unit_amount]`, String(bookingFee))
      body.set(`line_items[${i}][price_data][product_data][name]`, 'Booking fee')
      if (isMember) body.set(`line_items[${i}][price_data][recurring][interval]`, 'year')
    }
    if (discount > 0) {
      // One-time coupon on the club's own Stripe account. For memberships it covers the first year only.
      const cb = new URLSearchParams({ amount_off: String(discount), currency, duration: 'once', name: `Promo ${String(promo_code).trim().toUpperCase()}`.slice(0, 40), max_redemptions: '1' })
      const cr = await fetch('https://api.stripe.com/v1/coupons', {
        method: 'POST',
        headers: { Authorization: `Bearer ${stripeKey}`, 'Stripe-Account': billing.stripe_account_id, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: cb,
      })
      const coupon = await cr.json()
      if (!cr.ok) throw new HttpError(502, coupon?.error?.message ?? 'Could not apply the promo code.')
      body.set('discounts[0][coupon]', coupon.id)
    }
    if (isMember) {
      // Subscriptions take the platform fee as a percentage of every yearly invoice.
      if (platformFee > 0) body.set('subscription_data[application_fee_percent]', String(Math.round((platformFee / total) * 10000) / 100))
    } else if (platformFee > 0) body.set('payment_intent_data[application_fee_amount]', String(platformFee))
    // Card statements read "<CLUB>* BANDWAGON" for one-off purchases. Stripe shortens the club's own prefix to fit 22 characters.
    if (!isMember) body.set('payment_intent_data[statement_descriptor_suffix]', 'BANDWAGON')
    // A plain description on the payment helps the club win "not recognized" disputes.
    if (!isMember) body.set('payment_intent_data[description]', `${eventName || label}${eventDate ? ` · ${eventDate.slice(0, 10)}` : ''}`.slice(0, 1000))
    const meta: Record<string, string> = {
      club_id: clubId,
      kind: isDonation ? 'donation' : isMember ? 'membership' : isSeason ? 'season_pass' : 'tickets',
      ...(isDonation ? {} : isMember ? { membership_plan_id: items[0].id, plan_name: items[0].name.slice(0, 200) } : isSeason ? { season_pass_id: items[0].id, pass_name: items[0].name.slice(0, 200) } : { game_id, lines: items.map((it) => `${it.id}:${it.qty}:${it.price}`).join('|') }),
      buyer_id: user.id,
      subtotal: String(subtotal),
      discount: String(discount),
      promo_code_id: promoId,
      booking_fee: String(bookingFee),
      platform_fee: String(platformFee),
      fee_mode: billing.fee_mode,
      fee_waived: String(waived),
      fee_bps: String(billing.platform_fee_bps),
      // For Radar and for dispute evidence. Ticket ids and the order number are added once the order exists.
      buyer_email: (user.email ?? '').slice(0, 500),
      buyer_ip: ip,
      event_id: isDonation ? clubId : isMember || isSeason ? items[0].id : game_id,
      event_name: eventName.slice(0, 500),
      event_date: eventDate,
      consent_id: consentRow.id,
      policy_version: CHECKOUT_POLICY_VERSION,
    }
    for (const [k, v] of Object.entries(meta)) {
      body.set(`metadata[${k}]`, v)
      body.set(isMember ? `subscription_data[metadata][${k}]` : `payment_intent_data[metadata][${k}]`, v)
    }

    const send = () => fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Stripe-Account': billing.stripe_account_id,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    })
    // Stripe reports one outdated setting at a time, so adjust and retry a few times. A sale is never blocked over cosmetic settings.
    let uiMode = 'embedded'
    let res = await send()
    let session = await res.json()
    for (let attempt = 0; attempt < 4 && !res.ok; attempt++) {
      const msg = String(session?.error?.message ?? '')
      if (msg.includes('request_three_d_secure')) {
        // Never block a sale over this: 'automatic' is also Stripe's default behaviour.
        body.delete('payment_method_options[card][request_three_d_secure]')
      } else if (msg.includes('statement_descriptor')) {
        body.delete('payment_intent_data[statement_descriptor_suffix]')
      } else if (msg.includes('allowed_payment_method_types')) {
        // Newer Stripe API versions renamed the card-and-Link-only setting.
        body.delete('payment_method_types[0]')
        body.delete('payment_method_types[1]')
        body.set('allowed_payment_method_types[0]', 'card')
        body.set('allowed_payment_method_types[1]', 'link')
      } else if (embedded && msg.includes('ui_mode') && uiMode === 'embedded') {
        // Newer Stripe API versions call the embedded page something else.
        uiMode = 'embedded_page'
        body.set('ui_mode', uiMode)
      } else break
      res = await send()
      session = await res.json()
    }
    if (!res.ok) throw new HttpError(502, session?.error?.message ?? 'Stripe could not start the payment.')
    await admin.from('checkout_consents').update({ checkout_session_id: session.id }).eq('id', consentRow.id)
    if (embedded) {
      registerWalletDomain(stripeKey, billing.stripe_account_id, origin)
      return json({ client_secret: session.client_secret, session_id: session.id, account: billing.stripe_account_id, ui_mode: uiMode })
    }
    return json({ url: session.url })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
