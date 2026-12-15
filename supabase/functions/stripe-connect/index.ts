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

async function stripe(path: string, key: string, method = 'GET', body?: URLSearchParams) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body,
  })
  const out = await res.json()
  if (!res.ok) throw new HttpError(502, out?.error?.message ?? 'Stripe returned an error.')
  return out
}

const V2_VERSION = '2026-11-18.endive'
async function stripeV2(path: string, key: string, method = 'GET', body?: unknown) {
  const res = await fetch(`https://api.stripe.com/v2${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': V2_VERSION,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const out = await res.json()
  if (!res.ok) throw new HttpError(502, out?.error?.message ?? 'Stripe returned an error.')
  return out
}

// Connects a club's own Stripe account (Accounts v2, Stripe-managed risk) so ticket money goes straight to the club.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const user = await caller(req)
    const key = Deno.env.get('STRIPE_SECRET_KEY')
    if (!key) throw new HttpError(503, 'Payments are not switched on yet. Bandwagon HQ needs to add the Stripe key.')
    const { club_id, action, return_url } = await req.json()

    const { data: member } = await admin.from('club_members').select('role').eq('club_id', club_id).eq('user_id', user.id).maybeSingle()
    if (!member || !['owner', 'admin'].includes(member.role)) throw new HttpError(403, 'Only club admins can manage payments.')

    const { data: billing } = await admin.from('club_billing').select('stripe_account_id').eq('club_id', club_id).single()
    let account = billing?.stripe_account_id as string | null

    if (action === 'refresh') {
      if (!account) throw new HttpError(400, 'Stripe is not connected yet.')
      let a = await stripeV2(`/core/accounts/${account}?include=configuration.merchant`, key)
      if (!a?.configuration?.merchant) a = await stripeV2(`/core/accounts/${account}?include[]=configuration.merchant`, key)
      // A club can sell only when Stripe has switched on both card payments and payouts.
      const cap = a?.configuration?.merchant?.capabilities?.card_payments
      const pay = a?.configuration?.merchant?.capabilities?.stripe_balance?.payouts
      const enabled = cap?.status === 'active'
      const payouts = pay?.status === 'active'
      await admin.from('club_billing').update({ stripe_charges_enabled: enabled, stripe_payouts_enabled: payouts }).eq('club_id', club_id)
      const why = (c: any) => (c?.status_details ?? []).map((d: any) => d.code ?? d.resolution ?? '').filter(Boolean)
      return json({
        charges_enabled: enabled,
        payouts_enabled: payouts,
        status: cap?.status ?? 'unknown',
        payouts_status: pay?.status ?? 'unknown',
        details: [...why(cap), ...why(pay)],
      })
    }

    if (!account) {
      const { data: club } = await admin.from('clubs').select('name').eq('id', club_id).single()
      const created = await stripeV2('/core/accounts', key, 'POST', {
        display_name: club?.name ?? 'Club',
        contact_email: user.email ?? undefined,
        dashboard: 'full',
        identity: { country: 'us' },
        defaults: { responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } },
        configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
        metadata: { club_id },
      })
      account = created.id
      await admin.from('club_billing').update({ stripe_account_id: account }).eq('club_id', club_id)
    }

    const back = new URL(return_url).toString()
    const link = await stripeV2('/core/account_links', key, 'POST', {
      account,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: { refresh_url: back, return_url: back },
      },
    })
    return json({ url: link.url })
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof Error ? e.message : 'Something went wrong.' }, status)
  }
})
