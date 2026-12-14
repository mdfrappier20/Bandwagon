import { createClient } from 'npm:@supabase/supabase-js@2'

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const safeName = (s: string) => s.replace(/[<>"\r\n]/g, '').trim() || 'Bandwagon'
const hex = (c?: string) => (/^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c! : '#0C336A')
const money = (cents: number, cur = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format(cents / 100)

async function send(resendKey: string, key: string, payload: Record<string, unknown>) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
}

// Sends the donor a receipt and tells the club a donation arrived. Called only by the payment webhook.
Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) return new Response('Forbidden', { status: 403 })
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return new Response('Email is not configured', { status: 503 })
  try {
    const { order_id } = await req.json()
    const { data: order } = await admin
      .from('orders')
      .select('id, order_number, buyer_id, buyer_email, currency, total_cents, created_at, clubs(name, primary_color, club_settings(contact_email, donation_note, timezone))')
      .eq('id', order_id)
      .maybeSingle()
    if (!order) return new Response('No such order', { status: 200 })
    const club: any = order.clubs
    const settings: any = Array.isArray(club?.club_settings) ? club.club_settings[0] : club?.club_settings
    const brand = hex(club?.primary_color)
    const amount = money(order.total_cents, order.currency ?? 'usd')
    const when = new Date(order.created_at).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: settings?.timezone || 'America/Chicago' })
    const from = `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`
    const { data: profile } = order.buyer_id ? await admin.from('profiles').select('full_name').eq('id', order.buyer_id).maybeSingle() : { data: null }

    const shell = (title: string, inner: string) => `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:16px">
        <div style="background:${brand};color:#fff;border-radius:16px 16px 0 0;padding:20px">
          <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
          <h1 style="margin:4px 0 0;font-size:22px">${title}</h1>
        </div>
        <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">${inner}</div>
        <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Sent by Bandwagon on behalf of ${esc(club?.name)}</p>
      </div></body></html>`

    let sent = 0
    if (order.buyer_email) {
      const html = shell('Thank you for your donation', `
        <p style="margin:0 0 12px">Thank you for supporting <strong>${esc(club?.name)}</strong>. Your gift of <strong>${esc(amount)}</strong> was received on ${esc(when)}.</p>
        <table style="width:100%;border-collapse:collapse;margin:0 0 12px;font-size:14px">
          <tr><td style="padding:6px 0;color:#64748b">Amount</td><td style="padding:6px 0;text-align:right"><strong>${esc(amount)}</strong></td></tr>
          <tr><td style="padding:6px 0;color:#64748b">Date</td><td style="padding:6px 0;text-align:right">${esc(when)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b">Reference</td><td style="padding:6px 0;text-align:right">#${esc(order.order_number)}</td></tr>
        </table>
        ${settings?.donation_note ? `<p style="margin:0 0 12px;color:#475569;white-space:pre-line">${esc(settings.donation_note)}</p>` : ''}
        <p style="margin:0;color:#64748b;font-size:13px">Please keep this email as your record. ${settings?.contact_email ? `Questions? Reply to this email or write to ${esc(settings.contact_email)}.` : 'Questions? Reply to this email.'}</p>`)
      await send(resendKey, `donation-receipt-${order.id}`, {
        from,
        to: [order.buyer_email],
        ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
        subject: `Thank you for your donation to ${safeName(club?.name ?? 'the club')}`,
        html,
      })
      sent++
    }
    if (settings?.contact_email) {
      const html = shell('You received a donation', `
        <p style="margin:0 0 12px"><strong>${esc(amount)}</strong> was donated to ${esc(club?.name)}.</p>
        <table style="width:100%;border-collapse:collapse;margin:0 0 12px;font-size:14px">
          <tr><td style="padding:6px 0;color:#64748b">Donor</td><td style="padding:6px 0;text-align:right">${esc(profile?.full_name || 'Not given')}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b">Email</td><td style="padding:6px 0;text-align:right">${esc(order.buyer_email || 'Not given')}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b">Date</td><td style="padding:6px 0;text-align:right">${esc(when)}</td></tr>
          <tr><td style="padding:6px 0;color:#64748b">Reference</td><td style="padding:6px 0;text-align:right">#${esc(order.order_number)}</td></tr>
        </table>
        <p style="margin:0;color:#64748b;font-size:13px">You can see every donation in Orders in your club admin.</p>`)
      await send(resendKey, `donation-club-${order.id}`, {
        from,
        to: [settings.contact_email],
        ...(order.buyer_email ? { reply_to: order.buyer_email } : {}),
        subject: `New donation: ${amount}`,
        html,
      })
      sent++
    }
    return new Response(`sent ${sent}`, { status: 200 })
  } catch (e) {
    console.error('send-donation-email failed', e)
    return new Response('Failed', { status: 500 })
  }
})
