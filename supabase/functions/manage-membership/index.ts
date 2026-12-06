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

// Lets a member (or their club's admins) stop or resume the yearly renewal of a membership. They keep it until the paid year ends.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
    if (!stripeKey) throw new HttpError(503, 'Payments are not switched on yet.')
    const { membership_id, action } = await req.json()
    if (!membership_id || !['cancel', 'resume'].includes(action)) throw new HttpError(400, 'Invalid request.')

    const { data: m } = await admin.from('memberships').select('id, club_id, user_id, status, provider_subscription_id').eq('id', membership_id).maybeSingle()
    if (!m || !m.provider_subscription_id) throw new HttpError(404, 'Membership not found.')
    if (m.user_id !== user.id) {
      // Club owners and admins can also stop or resume renewal for their members.
      const { data: role } = await admin.from('club_members').select('role').eq('club_id', m.club_id).eq('user_id', user.id).maybeSingle()
      if (!role || !['owner', 'admin'].includes(role.role)) throw new HttpError(404, 'Membership not found.')
    }
    if (m.status !== 'active' && m.status !== 'past_due') throw new HttpError(400, 'This membership is no longer active.')
    const { data: billing } = await admin.from('club_billing').select('stripe_account_id').eq('club_id', m.club_id).single()
    if (!billing?.stripe_account_id) throw new HttpError(400, 'This club has no payment account.')

    const res = await fetch(`https://api.stripe.com/v1/subscriptions/${m.provider_subscription_id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${stripeKey}`, 'Stripe-Account': billing.stripe_account_id, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ cancel_at_period_end: action === 'cancel' ? 'true' : 'false' }),
    })
    const sub = await res.json()
    if (!res.ok) throw new HttpError(502, sub?.error?.message ?? 'Stripe could not update the membership.')
    await admin.from('memberships').update({ cancel_at_period_end: !!sub.cancel_at_period_end }).eq('id', m.id)
    return json({ ok: true, cancel_at_period_end: !!sub.cancel_at_period_end })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
