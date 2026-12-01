import { createClient } from 'npm:@supabase/supabase-js@2'

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const safeName = (s: string) => s.replace(/[<>"\r\n]/g, '').trim() || 'Bandwagon'
const hex = (c?: string) => (/^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c! : '#0C336A')
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`

// Emails a member when they join or when a yearly renewal is paid. Called only by other server functions.
Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) return new Response('Forbidden', { status: 403 })
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return new Response('Email is not configured', { status: 503 })

  let claimed = false
  let orderId = ''
  try {
    orderId = (await req.json()).order_id
    const { data: order } = await admin
      .from('orders')
      .select('id, order_number, buyer_id, buyer_email, total_cents, booking_fee_cents, clubs(name, slug, primary_color, club_settings(timezone, contact_email)), order_items(item_type, description, membership_plan_id)')
      .eq('id', orderId)
      .maybeSingle()
    if (!order?.buyer_email) return new Response('No email address on this order', { status: 200 })
    const item: any = (order as any).order_items?.find((i: any) => i.item_type === 'membership')
    if (!item) return new Response('Not a membership order', { status: 200 })

    const { data: claim } = await admin.from('orders').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', orderId).is('confirmation_email_sent_at', null).select('id')
    if (!claim?.length) return new Response('Already sent', { status: 200 })
    claimed = true

    const { data: m } = await admin.from('memberships').select('order_id, ends_at').eq('order_id', orderId).maybeSingle()
    const welcome = !!m // this order is the first one for that membership
    const { data: plan } = await admin.from('membership_plans').select('name, ticket_discount_percent, included_season_tickets').eq('id', item.membership_plan_id).maybeSingle()
    // For a renewal, the period end lives on the membership the plan belongs to.
    let ends = m?.ends_at as string | null | undefined
    if (!ends) {
      const { data: any1 } = await admin.from('memberships').select('ends_at').eq('plan_id', item.membership_plan_id).eq('user_id', (order as any).buyer_id).order('created_at', { ascending: false }).limit(1).maybeSingle()
      ends = any1?.ends_at
    }

    const club: any = order.clubs
    const settings: any = Array.isArray(club?.club_settings) ? club.club_settings[0] : club?.club_settings
    const tz = settings?.timezone ?? 'America/New_York'
    const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')
    const brand = hex(club?.primary_color)
    const renews = ends ? new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: tz }).format(new Date(ends)) : null
    const planName = plan?.name ?? item.description ?? 'Membership'
    const discount = plan?.ticket_discount_percent ?? 0
    const seats = plan?.included_season_tickets ?? 0
    const link = site && club?.slug ? `${site}/club/${club.slug}?tab=memberships` : ''

    const heading = welcome ? `Welcome to ${esc(club?.name)}!` : 'Your membership has renewed'
    const intro = welcome
      ? `You're now a member: <strong>${esc(planName)}</strong>.${discount > 0 ? ` You get ${discount}% off single-game tickets while your membership is active.` : ''}${seats > 0 ? ` Your ${seats} season ticket${seats > 1 ? 's are' : ' is'} already in your wallet, and new games are added automatically.` : ''}`
      : `Thank you for another year with ${esc(club?.name)}. Your <strong>${esc(planName)}</strong> membership has renewed.`
    const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:16px">
        <div style="background:${brand};color:#fff;border-radius:16px 16px 0 0;padding:20px">
          <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
          <h1 style="margin:4px 0 0;font-size:22px">${heading}</h1>
        </div>
        <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
          <p style="margin:0 0 12px">${intro}</p>
          ${renews ? `<p style="margin:0 0 12px;color:#475569">Your membership renews on <strong>${esc(renews)}</strong>. You can stop renewing at any time from the club page.</p>` : ''}
          ${link ? `<p style="text-align:center;margin:18px 0"><a href="${esc(link)}" style="background:${brand};color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:700;display:inline-block">Manage my membership</a></p>` : ''}
          <p style="margin:0;color:#64748b;font-size:13px">Order #${esc(order.order_number)} · Total ${money(order.total_cents)}${order.booking_fee_cents ? ` (includes ${money(order.booking_fee_cents)} booking fee)` : ''}</p>
        </div>
        <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Memberships by Bandwagon</p>
      </div></body></html>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `membership-order-${orderId}` },
      body: JSON.stringify({
        from: `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`,
        to: [order.buyer_email],
        ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
        subject: welcome ? `Welcome to ${club?.name}: ${planName}` : `Your ${planName} membership has renewed`,
        html,
      }),
    })
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
    return new Response('sent', { status: 200 })
  } catch (e) {
    console.error('send-membership-email failed', e)
    if (claimed && orderId) await admin.from('orders').update({ confirmation_email_sent_at: null }).eq('id', orderId)
    return new Response('Failed', { status: 500 })
  }
})
