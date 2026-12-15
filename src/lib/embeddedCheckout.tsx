import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { callFn } from './supabase'
import { CHECKOUT_POLICY_VERSION, checkoutTermsText, type CheckoutKind } from '../../supabase/functions/_shared/checkoutTerms'

// Stripe's embedded checkout: the payment form appears inside Bandwagon, so the visitor never leaves the site
// and analytics and ad pixels stay loaded through the whole purchase. The key below is a publishable key, which is
// public by design. If Stripe's script can't load, we fall back to Stripe's own payment page.
const PUBLISHABLE_KEY = (import.meta as any).env?.VITE_STRIPE_PUBLISHABLE_KEY || 'pk_live_51UhZY49mjwtp4s3Oaw3vj1nV3gIzd17Kk8GTOhXsxQKCB0sSYKiCNB0sY4Q3K3ZLbzhMVmOYyqdRZBFyx9OwloNE00RERJpvHS'

let stripeJs: Promise<void> | null = null
function loadStripeJs(): Promise<void> {
  if ((window as any).Stripe) return Promise.resolve()
  if (!stripeJs) {
    stripeJs = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://js.stripe.com/v3/'
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => {
        stripeJs = null
        reject(new Error('Stripe could not be loaded'))
      }
      document.head.appendChild(s)
    })
  }
  return stripeJs
}

interface Started {
  client_secret: string
  session_id: string
  account: string
  ui_mode?: string
  success: (sessionId: string) => string
}

interface Pending {
  body: Record<string, unknown>
  success: (sessionId: string) => string
  kind: CheckoutKind
  resolve: () => void
  reject: (e: unknown) => void
}

const kindOf = (body: Record<string, unknown>): CheckoutKind =>
  body.donation_club_id ? 'donation' : body.membership_plan_id ? 'membership' : body.season_pass_id ? 'season_pass' : 'tickets'

/**
 * Returns a payment screen to render, and start() to open it. Every sale goes through the same flow: first the
 * buyer must tick the checkout agreement, then the server records it and opens Stripe. start() settles when the
 * buyer cancels (resolves), the payment form opens (resolves) or something fails (rejects).
 */
export function useEmbeddedCheckout(): { screen: ReactNode; start: (body: Record<string, unknown>, success: (sessionId: string) => string) => Promise<void> } {
  const [started, setStarted] = useState<Started | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)

  function start(body: Record<string, unknown>, success: (sessionId: string) => string): Promise<void> {
    return new Promise<void>((resolve, reject) => setPending({ body, success, kind: kindOf(body), resolve, reject }))
  }

  async function agreed(p: Pending) {
    try {
      await open({ ...p.body, consent: { agreed: true, policy_version: CHECKOUT_POLICY_VERSION } }, p.success)
      setPending(null)
      p.resolve()
    } catch (e) {
      setPending(null)
      p.reject(e)
    }
  }

  function cancel() {
    pending?.resolve()
    setPending(null)
  }

  async function open(body: Record<string, unknown>, success: (sessionId: string) => string) {
    try {
      await loadStripeJs()
    } catch {
      const { url } = await callFn<{ url: string }>('create-checkout', body)
      window.location.href = url
      return
    }
    const r = await callFn<{ client_secret?: string; session_id?: string; account?: string; ui_mode?: string; url?: string }>('create-checkout', { ...body, embedded: true })
    if (r.url || !r.client_secret || !r.session_id || !r.account) {
      if (r.url) window.location.href = r.url
      return
    }
    setStarted({ client_secret: r.client_secret, session_id: r.session_id, account: r.account, ui_mode: r.ui_mode, success })
  }

  const screen = started ? (
    <PayScreen started={started} onClose={() => setStarted(null)} />
  ) : pending ? (
    <AgreeScreen kind={pending.kind} onAgree={() => agreed(pending)} onCancel={cancel} />
  ) : null
  return { screen, start }
}

/** The checkout agreement. The box starts unticked and payment can't start until it is ticked. */
function AgreeScreen({ kind, onAgree, onCancel }: { kind: CheckoutKind; onAgree: () => Promise<void>; onCancel: () => void }) {
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  async function go() {
    if (!checked || busy) return
    setBusy(true)
    await onAgree()
  }
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-labelledby="agree-title">
      <div className="mx-auto max-w-lg space-y-4 px-4 pb-10 pt-4">
        <div className="flex items-center justify-between">
          <h2 id="agree-title" className="h2">Before you pay</h2>
          <button className="text-sm font-semibold text-slate-500" onClick={onCancel} disabled={busy}>✕ Close</button>
        </div>
        <p className="text-sm text-slate-600">
          Please read the{' '}
          <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-brand underline">Terms of Service</a> and the{' '}
          <a href="/refunds" target="_blank" rel="noopener" className="font-semibold text-brand underline">Refunds and cancellations</a> policy
          (they open in a new tab, so your basket stays here).
        </p>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            disabled={busy}
            required
            aria-required="true"
          />
          <span className="text-sm text-slate-800">{checkoutTermsText(kind)}</span>
        </label>
        <button className="btn-primary w-full py-3" disabled={!checked || busy} onClick={go}>
          {busy ? 'Opening secure payment…' : 'Agree and continue to payment'}
        </button>
      </div>
    </div>
  )
}

function PayScreen({ started, onClose }: { started: Started; onClose: () => void }) {
  const nav = useNavigate()
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let checkout: any
    let gone = false
    const stripe = (window as any).Stripe(PUBLISHABLE_KEY, { stripeAccount: started.account })
    const opts = {
      clientSecret: started.client_secret,
      onComplete: () => {
        onClose()
        nav(started.success(started.session_id))
      },
    }
    const make = started.ui_mode === 'embedded_page' && stripe.createEmbeddedCheckoutPage ? stripe.createEmbeddedCheckoutPage(opts) : stripe.initEmbeddedCheckout(opts)
    Promise.resolve(make)
      .then((c: any) => {
        if (gone) return c.destroy?.()
        checkout = c
        c.mount(box.current)
      })
      .catch((e: any) => setError(e?.message ?? 'The payment form could not be loaded.'))
    return () => {
      gone = true
      checkout?.destroy?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started.client_secret])

  // Lock the page behind the payment screen.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-white" role="dialog" aria-modal="true" aria-label="Payment">
      <div className="mx-auto max-w-lg px-4 pb-10 pt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="h2">Secure payment</h2>
          <button className="text-sm font-semibold text-slate-500" onClick={onClose}>✕ Close</button>
        </div>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
        <div ref={box} />
      </div>
    </div>
  )
}
