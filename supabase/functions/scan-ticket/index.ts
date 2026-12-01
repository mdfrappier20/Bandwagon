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

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function caller(req: Request) {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'Please sign in again.')
  return data.user
}

// Validates a ticket QR token and admits it exactly once. Staff of the ticket's club only.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const { token, game_id } = await req.json()
    if (!token || !game_id) throw new HttpError(400, 'Missing ticket or game.')

    const { data: t } = await admin
      .from('tickets')
      .select('id, club_id, game_id, status, holder_name, last_scanned_at, ticket_products(name), season_passes(name), membership_plans(name), games(title)')
      .eq('qr_token', String(token).trim())
      .maybeSingle()
    if (!t) return json({ result: 'not_found' })

    // Staff can only scan their own club's tickets. Anyone else just sees "invalid", revealing nothing.
    const { data: member } = await admin.from('club_members').select('role').eq('club_id', t.club_id).eq('user_id', user.id).maybeSingle()
    if (!member) return json({ result: 'not_found' })

    const base = { ticket_type: (t as any).ticket_products?.name ?? (t as any).season_passes?.name ?? ((t as any).membership_plans?.name ? `${(t as any).membership_plans.name} (member)` : undefined), holder_name: t.holder_name }
    const log = (result: string) => admin.from('ticket_scans').insert({ ticket_id: t.id, club_id: t.club_id, scanned_by: user.id, result })

    if (t.game_id !== game_id) {
      await log('wrong_game')
      return json({ result: 'wrong_game', ...base, game_title: (t as any).games?.title })
    }
    if (t.status === 'used') {
      await log('already_used')
      return json({ result: 'already_used', ...base, scanned_at: t.last_scanned_at })
    }
    if (t.status !== 'valid') {
      await log('void')
      return json({ result: 'void', ...base })
    }

    // Atomic: only one request can flip valid -> used, even if two phones scan at the same moment.
    const { data: updated } = await admin
      .from('tickets')
      .update({ status: 'used', last_scanned_at: new Date().toISOString() })
      .eq('id', t.id)
      .eq('status', 'valid')
      .select('last_scanned_at')
    if (!updated?.length) {
      const { data: again } = await admin.from('tickets').select('last_scanned_at').eq('id', t.id).single()
      await log('already_used')
      return json({ result: 'already_used', ...base, scanned_at: again?.last_scanned_at })
    }
    await log('valid')
    return json({ result: 'valid', ...base, scanned_at: updated[0].last_scanned_at })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
