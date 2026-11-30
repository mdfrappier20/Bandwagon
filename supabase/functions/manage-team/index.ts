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

// Lists a club's team with names/emails, and lets the owner add admins or gate staff by email.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const { club_id, action, email, role } = await req.json()
    const { data: me } = await admin.from('club_members').select('role').eq('club_id', club_id).eq('user_id', user.id).maybeSingle()
    if (!me || !['owner', 'admin'].includes(me.role)) throw new HttpError(403, 'Only club admins can manage the team.')

    if (action === 'list') {
      const { data: members } = await admin.from('club_members').select('user_id').eq('club_id', club_id)
      const ids = (members ?? []).map((m) => m.user_id)
      const { data: profiles } = ids.length ? await admin.from('profiles').select('id, email, full_name').in('id', ids) : { data: [] }
      return json({ members: (profiles ?? []).map((p) => ({ user_id: p.id, email: p.email, full_name: p.full_name })) })
    }

    if (action === 'add') {
      if (me.role !== 'owner') throw new HttpError(403, 'Only the club owner can add people.')
      if (!['admin', 'scanner'].includes(role)) throw new HttpError(400, 'Choose admin or scanner.')
      const clean = String(email ?? '').trim().toLowerCase()
      const { data: profile } = await admin.from('profiles').select('id').eq('email', clean).maybeSingle()
      if (!profile) throw new HttpError(404, 'No Bandwagon account uses that email yet. Ask them to sign up first.')
      const { error } = await admin.from('club_members').upsert({ club_id, user_id: profile.id, role }, { onConflict: 'club_id,user_id', ignoreDuplicates: true })
      if (error) throw new HttpError(500, error.message)
      return json({ ok: true })
    }
    throw new HttpError(400, 'Unknown action.')
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
