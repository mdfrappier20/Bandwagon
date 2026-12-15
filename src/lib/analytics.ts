import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getConsent, onConsentChange, useConsent } from './consent'
import { gtag, initGoogleConsent, loadGtagScript } from './googleTag'
import { adsKey, fireAds, hasAds, setClubAds, type AdPixels } from './ads'

// Per-club Google Analytics 4. Only the club whose page is open is measured, and events are sent to that
// club's property alone. Events go through gtag, so they also appear in window.dataLayer for Tag Manager.
// Nothing from Google loads, and nothing is sent, unless the visitor has opted in to analytics (see consent.ts).

const ID_RE = /^G-[A-Z0-9]{4,20}$/
const w = window as any
const loaded = new Set<string>()
let current: string | null = null

let wanted: string | null = null // the club whose page is open

/** Removes Google's analytics cookies from this site (host and parent domain). */
export function clearGaCookies() {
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
    initGoogleConsent()
    gtag('consent', 'update', { analytics_storage: 'granted' })
    loadGtagScript(wanted)
    gtag('config', wanted, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  }
  current = wanted
}

onConsentChange(apply)

export function setClubAnalytics(id: string | null | undefined) {
  wanted = id && ID_RE.test(id) ? id : null
  apply()
}

function gaTrack(name: string, params: Record<string, unknown> = {}) {
  if (!current) return
  gtag('event', name, { ...params, send_to: current })
}

/** Sends an event to the club's Google Analytics and to its advertising pixels (each only if the visitor allowed it). */
export function track(name: string, params: Record<string, unknown> = {}) {
  gaTrack(name, params)
  fireAds(name, params)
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

/** Turns analytics and advertising pixels on for the club page being shown and records a page view for each address and tab. */
export function useClubAnalytics(id: string | null | undefined, ads?: AdPixels | null) {
  const { pathname, hash } = useLocation()
  const { analytics, marketing } = useConsent()
  const key = adsKey(ads)
  useEffect(() => {
    setClubAnalytics(id)
    setClubAds(ads)
    return () => {
      setClubAnalytics(null)
      setClubAds(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, key])
  useEffect(() => {
    if (!id || !analytics) return
    setClubAnalytics(id)
    gaTrack('page_view', { page_title: document.title, page_location: window.location.href, page_path: pathname + hash })
  }, [id, pathname, hash, analytics])
  useEffect(() => {
    if (!hasAds(ads) || !marketing) return
    setClubAds(ads)
    fireAds('page_view', { page_title: document.title, page_location: window.location.href, page_path: pathname + hash })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, pathname, hash, marketing])
}

/** Sends the purchase event once per order to GA4 and the advertising pixels, even if the page is reloaded. */
export function trackPurchaseOnce(id: string | null | undefined, txn: string, params: Record<string, unknown>, ads?: AdPixels | null) {
  const once = (key: string) => {
    try {
      if (localStorage.getItem(key)) return false
      localStorage.setItem(key, '1')
    } catch {
      /* storage can be blocked; sending twice is better than never */
    }
    return true
  }
  // No consent: nothing is sent, and the order is not marked as reported.
  if (id && ID_RE.test(id) && getConsent().analytics && once(`bw_ga_purchase_${txn}`)) {
    setClubAnalytics(id)
    gaTrack('purchase', { transaction_id: txn, ...params })
  }
  if (hasAds(ads) && getConsent().marketing && once(`bw_ads_purchase_${txn}`)) {
    setClubAds(ads)
    fireAds('purchase', { transaction_id: txn, ...params })
  }
}
