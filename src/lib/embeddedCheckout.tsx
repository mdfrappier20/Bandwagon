import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { callFn } from './supabase'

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

/** Returns a payment screen to render, and start() to open it. Every sale goes through the same flow. */
export function useEmbeddedCheckout(): { screen: ReactNode; start: (body: Record<string, unknown>, success: (sessionId: string) => string) => Promise<void> } {
  const [started, setStarted] = useState<Started | null>(null)

  async function start(body: Record<string, unknown>, success: (sessionId: string) => string) {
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

  return { screen: started ? <PayScreen started={started} onClose={() => setStarted(null)} /> : null, start }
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
