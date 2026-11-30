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

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please sign in again.')
  return data.user
}

// Box-office sales and complimentary tickets, issued by club admins. No Bandwagon fee applies to either.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const { club_id, game_id, order_type, comp_reason, payment_note, holder_name, holder_email, lines } = await req.json()
    if (!['box_office', 'comp'].includes(order_type)) throw new HttpError(400, 'Choose box office or complimentary.')
    if (order_type === 'comp' && !comp_reason) throw new HttpError(400, 'Complimentary tickets need a reason.')
    if (!Array.isArray(lines) || lines.length === 0) throw new HttpError(400, 'Choose at least one ticket.')

    const { data: member } = await admin.from('club_members').select('role').eq('club_id', club_id).eq('user_id', user.id).maybeSingle()
    if (!member || !['owner', 'admin'].includes(member.role)) throw new HttpError(403, 'Only club admins can create orders.')

    const { data: game } = await admin.from('games').select('id, club_id, status').eq('id', game_id).maybeSingle()
    if (!game || game.club_id !== club_id || game.status === 'cancelled') throw new HttpError(400, 'That game is not available.')

    const wanted = new Map<string, number>()
    for (const l of lines) {
      const qty = Math.floor(Number(l.qty))
      if (!l.product_id || !(qty >= 1 && qty <= 200)) throw new HttpError(400, 'Invalid ticket quantity.')
      wanted.set(l.product_id, (wanted.get(l.product_id) ?? 0) + qty)
    }
    const { data: products } = await admin.from('ticket_products').select('id, name, price_cents').eq('game_id', game_id).in('id', [...wanted.keys()])
    if (!products || products.length !== wanted.size) throw new HttpError(400, 'Some ticket types are not available for this game.')

    const comp = order_type === 'comp'
    const items = products.map((p) => ({ product_id: p.id, name: p.name, qty: wanted.get(p.id)!, unit_price_cents: comp ? 0 : p.price_cents }))
    const subtotal = items.reduce((s, i) => s + i.qty * i.unit_price_cents, 0)

    let holderId: string | null = null
    const email = holder_email ? String(holder_email).trim().toLowerCase() : null
    if (email) {
      const { data: p } = await admin.from('profiles').select('id').eq('email', email).maybeSingle()
      holderId = p?.id ?? null // if they sign up later with this email, the tickets are claimed automatically
    }

    const { data: orderId, error } = await admin.rpc('fulfill_order', {
      p: {
        club_id,
        game_id,
        buyer_id: user.id,
        buyer_email: email,
        holder_id: holderId,
        holder_name: holder_name || null,
        holder_email: email,
        order_type,
        comp_reason: comp ? comp_reason : null,
        payment_note: comp ? null : payment_note || null,
        subtotal_cents: subtotal,
        booking_fee_cents: 0,
        platform_fee_cents: 0,
        enforce_capacity: true,
        lines: items,
      },
    })
    if (error) throw new HttpError(error.message.includes('sold_out') ? 409 : 500, error.message.includes('sold_out') ? `Not enough tickets left (${error.message.split(': ')[1] ?? 'sold out'}).` : error.message)
    if (orderId && email) await sendTicketEmail(orderId)
    return json({ order_id: orderId })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
