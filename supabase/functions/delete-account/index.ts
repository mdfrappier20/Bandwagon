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

// Deletes the signed-in person's own account. Nobody can delete anyone else's.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: auth, error: authErr } = await admin.auth.getUser(token)
    if (authErr || !auth.user) throw new HttpError(401, 'Please sign in to continue.')
    const user = auth.user
    const { confirm, erase_data } = await req.json()
    if (confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.')

    const { data: hq } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle()
    if (hq) throw new HttpError(400, 'Bandwagon HQ accounts have to be removed by another HQ admin first.')

    // A club must never be left without an owner.
    const { data: owned } = await admin.from('club_members').select('club_id, clubs(name)').eq('user_id', user.id).eq('role', 'owner')
    for (const o of owned ?? []) {
      const { count } = await admin.from('club_members').select('user_id', { count: 'exact', head: true }).eq('club_id', o.club_id).eq('role', 'owner').neq('user_id', user.id)
      if (!count) throw new HttpError(400, `You are the only owner of ${(o as any).clubs?.name ?? 'a club'}. Make someone else an owner (Settings → Users) before deleting your account.`)
    }

    // Stop memberships from renewing. If Stripe can't be reached the account stays, so nobody keeps being charged.
    const stripeKey = Deno.env.get('STRIPE_SECRET_KEY')
    const { data: subs } = await admin.from('memberships').select('provider_subscription_id, club_id').eq('user_id', user.id).not('provider_subscription_id', 'is', null).in('status', ['active', 'past_due'])
    for (const s of subs ?? []) {
      if (!stripeKey) throw new HttpError(503, 'Payments are unavailable right now. Please try again shortly.')
      const { data: b } = await admin.from('club_billing').select('stripe_account_id').eq('club_id', s.club_id).maybeSingle()
      const res = await fetch(`https://api.stripe.com/v1/subscriptions/${s.provider_subscription_id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${stripeKey}`, ...(b?.stripe_account_id ? { 'Stripe-Account': b.stripe_account_id } : {}) },
      })
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        if (e?.error?.code !== 'resource_missing') throw new HttpError(502, 'We could not cancel your membership renewal. Please try again, or contact support.')
      }
    }

    const { error: eraseErr } = await admin.rpc('erase_user', { p_user: user.id, p_erase: !!erase_data })
    if (eraseErr) throw new Error(eraseErr.message)
    const { error: delErr } = await admin.auth.admin.deleteUser(user.id)
    if (delErr) throw new Error(delErr.message)
    return json({ ok: true })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
