import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Per-club Google Analytics 4. Only the club whose page is open is measured, and events are sent to that
// club's property alone. Events go through gtag, so they also appear in window.dataLayer for Tag Manager.

const ID_RE = /^G-[A-Z0-9]{4,20}$/
const w = window as any
const loaded = new Set<string>()
let current: string | null = null

function gtag(..._args: unknown[]) {
  w.dataLayer = w.dataLayer || []
  // gtag.js expects the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  w.dataLayer.push(arguments)
}

export function setClubAnalytics(id: string | null | undefined) {
  if (!id || !ID_RE.test(id)) {
    current = null
    return
  }
  if (!loaded.has(id)) {
    loaded.add(id)
    w.dataLayer = w.dataLayer || []
    const s = document.createElement('script')
    s.async = true
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
    document.head.appendChild(s)
    gtag('js', new Date())
    gtag('config', id, { send_page_view: false })
  }
  current = id
}

export function track(name: string, params: Record<string, unknown> = {}) {
  if (!current) return
  gtag('event', name, { ...params, send_to: current })
}

export const dollars = (cents: number) => Math.round(cents) / 100

export interface GaItem {
  item_id: string
  item_name: string
  item_category?: string
  item_brand?: string
  item_variant?: string
  price: number
  quantity: number
}

/** Turns analytics on for the club page being shown and records a page view for each address and tab. */
export function useClubAnalytics(id: string | null | undefined) {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    setClubAnalytics(id)
    return () => setClubAnalytics(null)
  }, [id])
  useEffect(() => {
    if (!id) return
    setClubAnalytics(id)
    track('page_view', { page_title: document.title, page_location: window.location.href, page_path: pathname + hash })
  }, [id, pathname, hash])
}

/** Sends the GA4 purchase event once per order, even if the page is reloaded. */
export function trackPurchaseOnce(id: string | null | undefined, txn: string, params: Record<string, unknown>) {
  if (!id || !ID_RE.test(id)) return
  const key = `bw_ga_purchase_${txn}`
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    /* storage can be blocked; sending twice is better than never */
  }
  setClubAnalytics(id)
  track('purchase', { transaction_id: txn, ...params })
}
