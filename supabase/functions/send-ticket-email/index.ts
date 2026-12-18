import { createClient } from 'npm:@supabase/supabase-js@2'
import QRCode from 'npm:qrcode@1.5.4'

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const safeName = (s: string) => s.replace(/[<>"\r\n]/g, '').trim() || 'Bandwagon'
const hex = (c?: string) => (/^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c! : '#0C336A')
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`

// Sends the ticket email (with one QR code per ticket) for a paid order. Called only by other server functions.
Deno.serve(async (req) => {
  // Only server code holding the service key may call this.
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) return new Response('Forbidden', { status: 403 })
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return new Response('Email is not configured', { status: 503 })

  let claimed = false
  let orderId = ''
  try {
    orderId = (await req.json()).order_id
    const { data: order } = await admin
      .from('orders')
      .select('id, order_number, buyer_email, total_cents, booking_fee_cents, confirmation_email_sent_at, games!orders_game_id_fkey(title, starts_at, venue), clubs(name, slug, primary_color, club_settings(timezone, contact_email)), order_items(item_type, description), tickets(id, qr_token, holder_name, status, ticket_products(name))')
      .eq('id', orderId)
      .maybeSingle()
    if (!order?.buyer_email) return new Response('No email address on this order', { status: 200 })

    // Claim the send so a retried webhook never emails twice.
    const { data: claim } = await admin.from('orders').update({ confirmation_email_sent_at: new Date().toISOString() }).eq('id', orderId).is('confirmation_email_sent_at', null).select('id')
    if (!claim?.length) return new Response('Already sent', { status: 200 })
    claimed = true

    const club: any = order.clubs
    const game: any = order.games
    const settings: any = Array.isArray(club?.club_settings) ? club.club_settings[0] : club?.club_settings
    const tz = settings?.timezone ?? 'America/New_York'
    if (!game) {
      // Season ticket: one QR per game lives in the fan's wallet, so the email links there instead of attaching every code.
      const passName = (order as any).order_items?.find((i: any) => i.item_type === 'season_pass')?.description ?? 'Season ticket'
      const siteUrl = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')
      const brandColor = hex(club?.primary_color)
      const seasonHtml = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
        <div style="max-width:560px;margin:0 auto;padding:16px">
          <div style="background:${brandColor};color:#fff;border-radius:16px 16px 0 0;padding:20px">
            <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
            <h1 style="margin:4px 0 0;font-size:22px">You're in! ${esc(passName)}</h1>
          </div>
          <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
            <p style="margin:0 0 12px">Your season ticket is ready. Each game has its own QR code in your account, and new games are added automatically as they go on sale.</p>
            ${siteUrl ? `<p style="text-align:center;margin:18px 0"><a href="${esc(siteUrl)}/wallet" style="background:${brandColor};color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:700;display:inline-block">Open my tickets</a></p>` : ''}
            <p style="margin:0;color:#64748b;font-size:13px">Order #${esc(order.order_number)} · Total ${money(order.total_cents)}${order.booking_fee_cents ? ` (includes ${money(order.booking_fee_cents)} booking fee)` : ''}</p>
          </div>
          <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Tickets by Bandwagon</p>
        </div></body></html>`
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `ticket-order-${orderId}` },
        body: JSON.stringify({
          from: `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`,
          to: [order.buyer_email],
          ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
          subject: `Your season ticket: ${passName}`,
          html: seasonHtml,
        }),
      })
      if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`)
      return new Response('sent', { status: 200 })
    }
    const when = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(game.starts_at))
    const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/$/, '')
    const brand = hex(club?.primary_color)
    const tickets = (order.tickets ?? []).filter((t: any) => t.status !== 'void')

    const attachments: any[] = []
    const blocks: string[] = []
    for (const [i, t] of tickets.entries()) {
      let img = ''
      try {
        const buf: Uint8Array = await QRCode.toBuffer(t.qr_token, { width: 420, margin: 2, errorCorrectionLevel: 'M' })
        const b64 = btoa(String.fromCharCode(...buf))
        attachments.push({ filename: `ticket-${i + 1}.png`, content: b64, content_id: `ticket-${i + 1}`, content_type: 'image/png' })
        img = `<img src="cid:ticket-${i + 1}" width="210" height="210" alt="Ticket QR code" style="display:block;margin:12px auto;border:1px solid #e2e8f0;border-radius:12px">`
      } catch (e) {
        console.error('QR render failed', e)
      }
      blocks.push(`<div style="border:1px solid #e2e8f0;border-radius:16px;padding:16px;margin:0 0 14px;text-align:center">
        <p style="margin:0;font-weight:700">${esc(t.ticket_products?.name ?? 'Ticket')} · Ticket ${i + 1} of ${tickets.length}</p>
        ${t.holder_name ? `<p style="margin:2px 0 0;color:#64748b;font-size:14px">${esc(t.holder_name)}</p>` : ''}
        ${img}
        <p style="margin:0;color:#64748b;font-size:12px">Show this QR code at the gate. Each code works once.</p>
      </div>`)
    }

    const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:16px">
        <div style="background:${brand};color:#fff;border-radius:16px 16px 0 0;padding:20px">
          <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
          <h1 style="margin:4px 0 0;font-size:22px">You're in! ${esc(game.title)}</h1>
        </div>
        <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
          <p style="margin:0 0 4px"><strong>${esc(when)}</strong></p>
          ${game.venue ? `<p style="margin:0 0 16px;color:#64748b">${esc(game.venue)}</p>` : '<div style="height:16px"></div>'}
          ${blocks.join('')}
          ${site ? `<p style="text-align:center;margin:18px 0"><a href="${esc(site)}/wallet" style="background:${brand};color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:700;display:inline-block">Open my tickets</a></p>` : ''}
          <p style="margin:0;color:#64748b;font-size:13px">Order #${esc(order.order_number)} · Total ${money(order.total_cents)}${order.booking_fee_cents ? ` (includes ${money(order.booking_fee_cents)} booking fee)` : ''}</p>
        </div>
        <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Tickets by Bandwagon</p>
      </div></body></html>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `ticket-order-${orderId}` },
      body: JSON.stringify({
        from: `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`,
        to: [order.buyer_email],
        ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
        subject: `Your tickets: ${game.title}`,
        html,
        attachments,
      }),
    })
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
    return new Response('sent', { status: 200 })
  } catch (e) {
    console.error('send-ticket-email failed', e)
    if (claimed && orderId) await admin.from('orders').update({ confirmation_email_sent_at: null }).eq('id', orderId) // allow a retry
    return new Response('Failed', { status: 500 })
  }
})
