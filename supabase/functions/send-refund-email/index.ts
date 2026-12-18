import { createClient } from 'npm:@supabase/supabase-js@2'

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const safeName = (s: string) => s.replace(/[<>"\r\n]/g, '').trim() || 'Bandwagon'
const hex = (c?: string) => (/^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c! : '#0C336A')
const money = (cents: number, cur = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format(cents / 100)

// Tells the buyer a refund was issued. Called only by refund-order; the reason is internal and is never included.
Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) return new Response('Forbidden', { status: 403 })
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return new Response('Email is not configured', { status: 503 })
  try {
    const { order_id, amount_cents, refund_key, membership_ended, tickets_cancelled } = await req.json()
    const { data: order } = await admin
      .from('orders')
      .select('order_number, buyer_email, currency, order_type, total_cents, refunded_cents, games!orders_game_id_fkey(title), order_items(description), clubs(name, primary_color, club_settings(contact_email))')
      .eq('id', order_id)
      .maybeSingle()
    if (!order?.buyer_email) return new Response('No email address on this order', { status: 200 })
    const club: any = order.clubs
    const settings: any = Array.isArray(club?.club_settings) ? club.club_settings[0] : club?.club_settings
    const brand = hex(club?.primary_color)
    const what = (order as any).games?.title ?? (order as any).order_items?.[0]?.description ?? 'your order'
    const online = order.order_type === 'online'
    const full = order.refunded_cents >= order.total_cents
    const amount = money(amount_cents, order.currency ?? 'usd')

    const notes = [
      online ? 'The money is on its way back to your original payment method. Banks usually take 5 to 10 business days to show it.' : 'The club will return your payment directly.',
      tickets_cancelled ? 'The tickets covered by this refund have been cancelled and will no longer scan.' : '',
      membership_ended ? 'Your membership has ended and will not renew.' : '',
    ].filter(Boolean)

    const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:16px">
        <div style="background:${brand};color:#fff;border-radius:16px 16px 0 0;padding:20px">
          <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
          <h1 style="margin:4px 0 0;font-size:22px">${full ? 'Your order has been refunded' : 'You have been partially refunded'}</h1>
        </div>
        <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
          <p style="margin:0 0 12px"><strong>${esc(amount)}</strong> has been refunded for order #${esc(order.order_number)} (${esc(what)}).</p>
          ${notes.map((n) => `<p style="margin:0 0 12px;color:#475569">${esc(n)}</p>`).join('')}
          <p style="margin:0;color:#64748b;font-size:13px">Questions? ${settings?.contact_email ? `Reply to this email or write to ${esc(settings.contact_email)}.` : 'Reply to this email.'}</p>
        </div>
        <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Sent by Bandwagon on behalf of ${esc(club?.name)}</p>
      </div></body></html>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `refund-${refund_key}` },
      body: JSON.stringify({
        from: `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`,
        to: [order.buyer_email],
        ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
        subject: `Refund issued: order #${order.order_number}`,
        html,
      }),
    })
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
    return new Response('sent', { status: 200 })
  } catch (e) {
    console.error('send-refund-email failed', e)
    return new Response('Failed', { status: 500 })
  }
})
