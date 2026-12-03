import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getConsent, onConsentChange, useConsent } from './consent'

// Per-club Google Analytics 4. Only the club whose page is open is measured, and events are sent to that
// club's property alone. Events go through gtag, so they also appear in window.dataLayer for Tag Manager.
// Nothing from Google loads, and nothing is sent, unless the visitor has opted in to analytics (see consent.ts).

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

let wanted: string | null = null // the club whose page is open

/** Removes Google's analytics cookies from this site (host and parent domain). */
function clearGaCookies() {
  const host = location.hostname
  const parts = host.split('.')
  const domains = ['', host, ...(parts.length > 2 ? ['.' + parts.slice(-2).join('.')] : ['.' + host])]
  for (const name of document.cookie.split(';').map((c) => c.split('=')[0].trim())) {
    if (name !== '_ga' && !name.startsWith('_ga_') && name !== '_gid' && !name.startsWith('_gat')) continue
    for (const d of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d ? `; domain=${d}` : ''}`
  }
}

/** Starts or stops measurement to match the current consent and the club page that is open. */
function apply() {
  const allowed = getConsent().analytics
  for (const id of loaded) w[`ga-disable-${id}`] = !(allowed && id === wanted)
  if (!allowed || !wanted) {
    current = null
    if (!allowed && loaded.size) clearGaCookies()
    return
  }
  if (!loaded.has(wanted)) {
    loaded.add(wanted)
    w[`ga-disable-${wanted}`] = false
    w.dataLayer = w.dataLayer || []
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' })
    gtag('consent', 'update', { analytics_storage: 'granted' })
    const s = document.createElement('script')
    s.async = true
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(wanted)}`
    document.head.appendChild(s)
    gtag('js', new Date())
    gtag('config', wanted, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  }
  current = wanted
}

onConsentChange(apply)

export function setClubAnalytics(id: string | null | undefined) {
  wanted = id && ID_RE.test(id) ? id : null
  apply()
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
  const { analytics } = useConsent()
  useEffect(() => {
    setClubAnalytics(id)
    return () => setClubAnalytics(null)
  }, [id])
  useEffect(() => {
    if (!id || !analytics) return
    setClubAnalytics(id)
    track('page_view', { page_title: document.title, page_location: window.location.href, page_path: pathname + hash })
  }, [id, pathname, hash, analytics])
}

/** Sends the GA4 purchase event once per order, even if the page is reloaded. */
export function trackPurchaseOnce(id: string | null | undefined, txn: string, params: Record<string, unknown>) {
  if (!id || !ID_RE.test(id) || !getConsent().analytics) return // no consent: nothing is sent, and the order is not marked as reported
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
