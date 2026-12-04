import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const SUPPORT = 'support@bandwagontickets.com'
const CATEGORIES: Record<string, string> = { technical: 'Technical issue', billing: 'Billing or payments', other: 'Other platform issue' }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const oneLine = (s: unknown, max: number) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max)

async function send(payload: Record<string, unknown>, idem: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json', 'Idempotency-Key': idem },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`)
}

// A signed-in club admin sends a support request. It is saved, emailed to the support inbox, and confirmed to the sender
// with a ticket number they can quote in any reply.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: auth, error: authErr } = await admin.auth.getUser(token)
    if (authErr || !auth.user) throw new HttpError(401, 'Please sign in again.')
    const user = auth.user

    const body = await req.json()
    const category = String(body.category ?? '')
    const subject = oneLine(body.subject, 120)
    const message = String(body.message ?? '').replace(/\r\n/g, '\n').trim().slice(0, 5000)
    const related = oneLine(body.related_order, 40) || null
    const pageUrl = oneLine(body.page_url, 500) || null
    if (!CATEGORIES[category]) throw new HttpError(400, 'Choose what your request is about.')
    if (subject.length < 3) throw new HttpError(400, 'Add a short subject.')
    if (message.length < 10) throw new HttpError(400, 'Tell us a little more about the issue.')

    // Club admins only (platform staff can also write in).
    const { data: member } = await admin.from('club_members').select('role').eq('club_id', body.club_id).eq('user_id', user.id).maybeSingle()
    const { data: prof } = await admin.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle()
    const { data: staff } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle()
    if (!(member && ['owner', 'admin'].includes(member.role)) && !staff) throw new HttpError(403, 'Only club admins can contact support from here.')
    const { data: club } = await admin.from('clubs').select('name, slug').eq('id', body.club_id).maybeSingle()
    if (!club) throw new HttpError(400, 'We could not find that club.')

    // No more than 5 requests an hour per person.
    const since = new Date(Date.now() - 3600 * 1000).toISOString()
    const { count } = await admin.from('support_tickets').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since)
    if ((count ?? 0) >= 5) throw new HttpError(429, 'You have sent a few requests in the last hour. Please wait a bit, or reply to a confirmation email you already received.')

    const email = (user.email ?? prof?.email ?? '').toLowerCase()
    const name = prof?.full_name ?? null
    const { data: ticket, error } = await admin
      .from('support_tickets')
      .insert({ club_id: body.club_id, user_id: user.id, name, email, category, subject, message, related_order: related, page_url: pageUrl, user_agent: oneLine(req.headers.get('user-agent'), 400) || null })
      .select('id, ticket_number')
      .single()
    if (error) throw new HttpError(500, error.message)
    const ref = `BW-${ticket.ticket_number}`

    let emailed = true
    if (Deno.env.get('RESEND_API_KEY')) {
      const row = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b;vertical-align:top">${k}</td><td style="padding:4px 0">${v}</td></tr>`
      const msgHtml = esc(message).replace(/\n/g, '<br>')
      try {
        // To the support inbox: replying goes straight to the club admin.
        await send({
          from: 'Bandwagon Support Form <tickets@bandwagontickets.com>',
          to: [SUPPORT],
          reply_to: email,
          subject: `[${ref}] ${CATEGORIES[category]}: ${subject}`,
          html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a;max-width:600px">
            <h2 style="margin:0 0 12px">${esc(ref)} · ${esc(CATEGORIES[category])}</h2>
            <table style="font-size:14px;border-collapse:collapse">
              ${row('From', `${esc(name ?? '')} &lt;${esc(email)}&gt;`)}
              ${row('Club', `${esc(club.name)} (${esc(club.slug)})`)}
              ${related ? row('Order', esc(related)) : ''}
              ${pageUrl ? row('Page', esc(pageUrl)) : ''}
              ${row('IDs', `user ${esc(user.id)} · club ${esc(body.club_id)}`)}
            </table>
            <h3 style="margin:16px 0 6px">${esc(subject)}</h3>
            <p style="margin:0;line-height:1.5">${msgHtml}</p>
          </div>`,
        }, `support-${ticket.id}`)
      } catch (e) {
        console.error('support inbox email failed', e)
        emailed = false
      }
      try {
        // Confirmation to the sender.
        await send({
          from: 'Bandwagon Support <support@bandwagontickets.com>',
          to: [email],
          reply_to: SUPPORT,
          subject: `We got your request [${ref}]`,
          html: `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0f172a">
            <div style="max-width:560px;margin:0 auto;padding:16px">
              <div style="background:#0C336A;color:#fff;border-radius:16px 16px 0 0;padding:20px">
                <p style="margin:0;font-size:13px;opacity:.9">Bandwagon Support</p>
                <h1 style="margin:4px 0 0;font-size:22px">We got your request</h1>
              </div>
              <div style="background:#fff;border-radius:0 0 16px 16px;padding:20px">
                <p style="margin:0 0 4px;color:#64748b;font-size:13px">Your ticket number</p>
                <p style="margin:0 0 16px;font-size:26px;font-weight:800;letter-spacing:.5px">${esc(ref)}</p>
                <p style="margin:0 0 12px">Hi${name ? ` ${esc(name.split(' ')[0])}` : ''}, thanks for reaching out. A member of the team will reply to this email address, usually within one business day.</p>
                <table style="font-size:14px;border-collapse:collapse;margin:0 0 12px">
                  ${row('Topic', esc(CATEGORIES[category]))}
                  ${row('Subject', esc(subject))}
                  ${related ? row('Order', esc(related)) : ''}
                </table>
                <p style="margin:0 0 12px;color:#475569;font-size:14px">To add more detail, just reply to this email and keep <strong>${esc(ref)}</strong> in the subject so we can match it up.</p>
              </div>
              <p style="text-align:center;color:#94a3b8;font-size:12px;margin:14px 0 0">Bandwagon Tickets</p>
            </div></body></html>`,
        }, `support-confirm-${ticket.id}`)
      } catch (e) {
        console.error('support confirmation email failed', e)
        emailed = false
      }
    } else {
      emailed = false
    }
    return json({ ticket_number: ticket.ticket_number, ref, emailed })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    if (!(e instanceof HttpError)) console.error('submit-support-ticket failed', e)
    return json({ error: e instanceof HttpError ? e.message : 'Something went wrong. Please try again.' }, status)
  }
})
