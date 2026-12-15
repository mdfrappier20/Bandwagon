import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from './supabase'
import { getConsent, onConsentChange, useConsent } from './consent'
import { gtag, initGoogleConsent, loadGtagScript } from './googleTag'
import { clearGaCookies } from './analytics'

// Bandwagon's own Google Analytics 4 and Firebase Analytics, set by platform admins in HQ. Every page is measured.
// Built so it costs PageSpeed nothing:
//  - nothing is fetched or loaded until the visitor has opted in to analytics (consent.ts), so first loads and bots never pay for it;
//  - after opt-in it waits for the page's load event and an idle moment, and Google's scripts are loaded async;
//  - the Firebase code is fetched on demand and is never part of Bandwagon's own JavaScript bundle.

export const GA_RE = /^G-[A-Z0-9]{4,20}$/
export const FB_RE = {
  apiKey: /^AIza[0-9A-Za-z_-]{35}$/,
  projectId: /^[a-z0-9][a-z0-9-]{3,29}$/,
  appId: /^1:\d{6,20}:web:[a-f0-9]{8,40}$/,
  measurementId: GA_RE,
  authDomain: /^[a-z0-9.-]{4,100}$/i,
}
const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.14.1'

interface FirebaseCfg { apiKey: string; projectId: string; appId: string; measurementId: string; authDomain?: string }
interface Cfg { ga4: string | null; firebase: FirebaseCfg | null }

const w = window as any
let starting: Promise<void> | null = null
let gaId: string | null = null
let fb: { logEvent: (...a: any[]) => void; setEnabled: (on: boolean) => void } | null = null

function whenIdle(fn: () => void) {
  const run = () => (typeof w.requestIdleCallback === 'function' ? w.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 2000))
  if (document.readyState === 'complete') run()
  else window.addEventListener('load', run, { once: true })
}

function validFirebase(c: any): FirebaseCfg | null {
  if (!c || typeof c !== 'object') return null
  for (const k of ['apiKey', 'projectId', 'appId', 'measurementId'] as const) if (typeof c[k] !== 'string' || !FB_RE[k].test(c[k])) return null
  if (c.authDomain && !FB_RE.authDomain.test(c.authDomain)) delete c.authDomain
  return c as FirebaseCfg
}

async function boot() {
  const { data } = await supabase.rpc('platform_analytics')
  const cfg = (data ?? {}) as Cfg
  const ga = cfg.ga4 && GA_RE.test(cfg.ga4) ? cfg.ga4 : null
  const firebase = validFirebase(cfg.firebase)
  if (ga) {
    gaId = ga
    w[`ga-disable-${ga}`] = false
    initGoogleConsent()
    gtag('consent', 'update', { analytics_storage: 'granted' })
    loadGtagScript(ga)
    gtag('config', ga, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
  }
  // The same measurement ID in both places would count every visit twice, so GA4 alone handles it.
  if (firebase && firebase.measurementId !== ga) {
    try {
      const [app, analytics] = await Promise.all([import(/* @vite-ignore */ `${FIREBASE_SDK}/firebase-app.js`), import(/* @vite-ignore */ `${FIREBASE_SDK}/firebase-analytics.js`)])
      const a = app.initializeApp(firebase, 'bandwagon-platform')
      const inst = analytics.initializeAnalytics(a, { config: { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false } })
      fb = { logEvent: (...args: any[]) => analytics.logEvent(inst, ...args), setEnabled: (on) => analytics.setAnalyticsCollectionEnabled(inst, on) }
    } catch (e) {
      console.warn('Firebase Analytics did not load', e)
    }
  }
}

function ensureStarted(): Promise<void> {
  if (!starting) starting = new Promise<void>((res) => whenIdle(() => boot().catch((e) => console.warn('Analytics did not start', e)).finally(res)))
  return starting
}

function send(path: string) {
  if (!getConsent().analytics) return
  const p = { page_title: document.title, page_location: window.location.href, page_path: path }
  if (gaId) gtag('event', 'page_view', { ...p, send_to: gaId })
  fb?.logEvent('page_view', p)
}

/** Follows the visitor's choice after the first load: stop measuring and clear cookies on opt-out, resume on opt-in. */
function applyConsent() {
  const on = getConsent().analytics
  if (gaId) w[`ga-disable-${gaId}`] = !on
  fb?.setEnabled(on)
  if (!on && (gaId || fb)) clearGaCookies()
}
onConsentChange(applyConsent)

/** Records a page view for every address and club tab. Mounted once, at the top of the app. */
export function usePlatformAnalytics() {
  const { pathname, search, hash } = useLocation()
  const { analytics } = useConsent()
  useEffect(() => {
    if (!analytics) return
    const path = pathname + search + hash
    void ensureStarted().then(() => {
      applyConsent()
      send(path)
    })
  }, [analytics, pathname, search, hash])
}
