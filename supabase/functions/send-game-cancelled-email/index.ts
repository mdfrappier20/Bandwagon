import { createClient } from 'npm:@supabase/supabase-js@2'

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY)

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const safeName = (s: string) => s.replace(/[<>"\r\n]/g, '').trim() || 'Bandwagon'
const hex = (c?: string) => (/^#[0-9a-fA-F]{6}$/.test(c ?? '') ? c! : '#0C336A')
const money = (cents: number, cur = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format(cents / 100)
const when = (iso: string, tz: string) => {
  try {
    return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz }).format(new Date(iso))
  } catch {
    return new Date(iso).toDateString()
  }
}

// Tells everyone on one order that a game was cancelled: the buyer (with their refund, if any) and any other
// ticket holders on the order. Called only by cancel-game. Each address is emailed once per game and order.
Deno.serve(async (req) => {
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) return new Response('Forbidden', { status: 403 })
  const resendKey = Deno.env.get('RESEND_API_KEY')
  if (!resendKey) return new Response(JSON.stringify({ error: 'Email is not configured' }), { status: 503 })
  try {
    const { game_id, order_id } = await req.json()
    const { data: game } = await admin.from('games').select('id, title, starts_at, venue, cancel_message, club_id').eq('id', game_id).maybeSingle()
    const { data: order } = await admin
      .from('orders')
      .select('id, order_number, game_id, order_type, buyer_email, currency, total_cents, refunded_cents, order_items(item_type)')
      .eq('id', order_id)
      .maybeSingle()
    if (!game || !order) return new Response(JSON.stringify({ sent: 0 }), { status: 200 })
    const { data: club } = await admin.from('clubs').select('name, primary_color, club_settings(contact_email, timezone)').eq('id', game.club_id).maybeSingle()
    const settings: any = Array.isArray((club as any)?.club_settings) ? (club as any).club_settings[0] : (club as any)?.club_settings
    const tz = settings?.timezone ?? 'America/Chicago'
    const brand = hex(club?.primary_color)
    const cur = order.currency ?? 'usd'

    // What this game's cancellation means for this order.
    const single = order.game_id === game.id
    const { data: refunds } = await admin.from('refunds').select('amount_cents').eq('order_id', order.id).eq('reason', 'Game cancelled')
    const refunded = (refunds ?? []).reduce((s: number, r: any) => s + r.amount_cents, 0)
    const items: string[] = ((order as any).order_items ?? []).map((i: any) => i.item_type)
    let money_line = ''
    if (single && order.order_type === 'online') {
      money_line = refunded > 0
        ? `We've refunded ${money(refunded, cur)} for order #${order.order_number}, including any booking fee. It's on its way back to your original payment method; banks usually take 5 to 10 business days to show it.`
        : order.refunded_cents >= order.total_cents ? `Order #${order.order_number} had already been refunded in full.` : ''
    } else if (single && order.order_type === 'box_office') {
      money_line = `You paid for order #${order.order_number} in person, so ${club?.name ?? 'the club'} will contact you about returning your payment.`
    } else if (!single && (items.includes('season_pass') || items.includes('membership'))) {
      money_line = `This game was included in your ${items.includes('membership') ? 'membership' : 'season ticket'}. Your ticket for this game has been cancelled; the rest of your ${items.includes('membership') ? 'membership' : 'season'} is not affected.`
    }

    // Who to tell: the buyer, plus anyone else holding a ticket for this game on this order.
    const { data: tickets } = await admin.from('tickets').select('holder_id, holder_email').eq('order_id', order.id).eq('game_id', game.id)
    const holderIds = [...new Set((tickets ?? []).map((t: any) => t.holder_id).filter(Boolean))]
    const { data: holders } = holderIds.length ? await admin.from('profiles').select('email').in('id', holderIds) : { data: [] as any[] }
    const buyer = (order.buyer_email ?? '').trim().toLowerCase()
    const others = [...new Set([...(tickets ?? []).map((t: any) => t.holder_email), ...(holders ?? []).map((p: any) => p.email)].filter(Boolean).map((e: string) => e.trim().toLowerCase()))].filter((e) => e !== buyer)
    const recipients = [...(buyer ? [{ email: buyer, isBuyer: true }] : []), ...others.map((email) => ({ email, isBuyer: false }))]

    const page = (isBuyer: boolean) => {
      const notes = [
        `Your ticket${(tickets?.length ?? 0) === 1 ? '' : 's'} for this game ${(tickets?.length ?? 0) === 1 ? 'has' : 'have'} been cancelled and will no longer scan.`,
        isBuyer ? money_line : 'If you have questions about a refund, please contact the person who bought the tickets or the club.',
      ].filter(Boolean)
      return `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
      <div style="max-width:560px;margin:0 auto;padding:16px">
        <div style="background:${brand};color:#fff;border-radius:16px 16px 0 0;padding:20px">
          <p style="margin:0;font-size:13px;opacity:.9">${esc(club?.name)}</p>
          <h1 style="margin:4px 0 0;font-size:22px">This game has been cancelled</h1>
        </div>
        <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
          <p style="margin:0 0 12px"><strong>${esc(game.title)}</strong><br>${esc(when(game.starts_at, tz))}${game.venue ? ` · ${esc(game.venue)}` : ''}</p>
          ${game.cancel_message ? `<p style="margin:0 0 12px;padding:12px;border-left:3px solid ${brand};background:#f1f5f9;white-space:pre-line">${esc(game.cancel_message)}</p>` : ''}
          ${notes.map((n) => `<p style="margin:0 0 12px;color:#475569">${esc(n)}</p>`).join('')}
          <p style="margin:0;color:#64748b;font-size:13px">Questions? ${settings?.contact_email ? `Reply to this email or write to ${esc(settings.contact_email)}.` : 'Reply to this email.'}</p>
        </div>
        <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Sent by Bandwagon on behalf of ${esc(club?.name)}</p>
      </div></body></html>`
    }

    let sent = 0
    for (const r of recipients) {
      // Claim the address first, so a rerun never emails it twice. Released again if sending fails.
      const { data: claimed } = await admin
        .from('game_cancellation_notices')
        .upsert({ game_id: game.id, order_id: order.id, email: r.email }, { onConflict: 'game_id,order_id,email', ignoreDuplicates: true })
        .select('email')
      if (!claimed?.length) continue
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `cancel-${game.id}-${order.id}-${r.email}` },
        body: JSON.stringify({
          from: `${safeName(club?.name ?? 'Bandwagon')} <tickets@bandwagontickets.com>`,
          to: [r.email],
          ...(settings?.contact_email ? { reply_to: settings.contact_email } : {}),
          subject: `Cancelled: ${game.title}`,
          html: page(r.isBuyer),
        }),
      })
      if (!res.ok) {
        await admin.from('game_cancellation_notices').delete().eq('game_id', game.id).eq('order_id', order.id).eq('email', r.email)
        throw new Error(`Resend ${res.status}: ${await res.text()}`)
      }
      sent++
    }
    return new Response(JSON.stringify({ sent }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error('send-game-cancelled-email failed', e)
    return new Response(JSON.stringify({ error: 'Failed' }), { status: 500 })
  }
})
