import { getConsent, onConsentChange } from './consent'
import { gtag, initGoogleConsent, loadGtagScript } from './googleTag'

// Per-club advertising pixels: Google Ads, Meta, TikTok, Snapchat and OpenAI (ChatGPT) Ads.
// Only the club whose page is open is measured. Nothing from any ad network loads, and nothing is sent,
// unless the visitor has opted in to advertising (see consent.ts). IDs are checked against strict formats
// before they are used, so only a plain ID ever reaches a script address or call.

export interface AdPixels {
  google_ads_id?: string | null
  google_ads_label?: string | null
  meta_pixel_id?: string | null
  tiktok_pixel_id?: string | null
  snap_pixel_id?: string | null
  openai_pixel_id?: string | null
}

/** Columns to add to a club_settings select. */
export const AD_COLS = 'google_ads_id, google_ads_label, meta_pixel_id, tiktok_pixel_id, snap_pixel_id, openai_pixel_id'

export const AD_RE = {
  google: /^AW-[0-9]{6,15}$/,
  googleLabel: /^[A-Za-z0-9_-]{6,40}$/,
  meta: /^[0-9]{8,20}$/,
  tiktok: /^[A-Z0-9]{10,30}$/,
  snap: /^[0-9a-fA-F-]{36}$/,
  openai: /^[A-Za-z0-9_-]{6,64}$/,
}

interface Clean {
  google?: string
  googleLabel?: string
  meta?: string
  tiktok?: string
  snap?: string
  openai?: string
}

const pick = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : undefined)

export function cleanAds(a: AdPixels | null | undefined): Clean {
  if (!a) return {}
  return {
    google: pick(a.google_ads_id, AD_RE.google),
    googleLabel: pick(a.google_ads_label, AD_RE.googleLabel),
    meta: pick(a.meta_pixel_id, AD_RE.meta),
    tiktok: pick(a.tiktok_pixel_id, AD_RE.tiktok),
    snap: pick(a.snap_pixel_id, AD_RE.snap),
    openai: pick(a.openai_pixel_id, AD_RE.openai),
  }
}

export const hasAds = (a: AdPixels | null | undefined) => Object.values(cleanAds(a)).some(Boolean)
/** A stable string for effect dependencies. */
export const adsKey = (a: AdPixels | null | undefined) => JSON.stringify(cleanAds(a))

const w = window as any
let wanted: Clean = {}
let live = false // the visitor has opted in and a club with pixels is open
const inited = { google: new Set<string>(), meta: new Set<string>(), tiktok: new Set<string>(), openai: new Set<string>() }
let snapId: string | null = null // Snapchat sends every event to every pixel, so only one is ever started per visit

function script(src: string) {
  const s = document.createElement('script')
  s.async = true
  s.src = src
  const first = document.getElementsByTagName('script')[0]
  if (first?.parentNode) first.parentNode.insertBefore(s, first)
  else document.head.appendChild(s)
}

function loadMeta() {
  if (w.fbq) return
  const n: any = (w.fbq = function () {
    n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
  })
  if (!w._fbq) w._fbq = n
  n.push = n
  n.loaded = true
  n.version = '2.0'
  n.queue = []
  script('https://connect.facebook.net/en_US/fbevents.js')
}

function loadTikTok() {
  if (w.ttq) return
  const t = 'ttq'
  w.TiktokAnalyticsObject = t
  const q: any = (w[t] = w[t] || [])
  q.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent']
  q.setAndDefer = (o: any, e: string) => {
    o[e] = function () {
      o.push([e].concat(Array.prototype.slice.call(arguments, 0)))
    }
  }
  for (const m of q.methods) q.setAndDefer(q, m)
  q.instance = (id: string) => {
    const inst = q._i[id] || []
    for (const m of q.methods) q.setAndDefer(inst, m)
    return inst
  }
  q.load = (id: string, opts?: any) => {
    const src = 'https://analytics.tiktok.com/i18n/pixel/events.js'
    q._i = q._i || {}
    q._i[id] = []
    q._i[id]._u = src
    q._t = q._t || {}
    q._t[id] = +new Date()
    q._o = q._o || {}
    q._o[id] = opts || {}
    script(`${src}?sdkid=${encodeURIComponent(id)}&lib=${t}`)
  }
}

function loadSnap() {
  if (w.snaptr) return
  const a: any = (w.snaptr = function () {
    a.handleRequest ? a.handleRequest.apply(a, arguments) : a.queue.push(arguments)
  })
  a.queue = []
  script('https://sc-static.net/scevent.min.js')
}

function loadOpenAI() {
  if (w.oaiq) return
  const q: any = function () {
    q.q.push(arguments)
  }
  q.q = []
  w.oaiq = q
  script('https://bzrcdn.openai.com/sdk/oaiq.min.js')
}

const AD_COOKIES = ['_fbp', '_fbc', '_ttp', '_tt_enable_cookie', 'ttclid', '_scid', '_scid_r', 'sc_at', '_sctr', '__oppref', '__obref', '_gcl_au', '_gcl_aw', '_gcl_dc']

/** Removes advertising cookies from this site (host and parent domain). */
function clearAdCookies() {
  const host = location.hostname
  const parts = host.split('.')
  const domains = ['', host, ...(parts.length > 2 ? ['.' + parts.slice(-2).join('.')] : ['.' + host])]
  for (const name of document.cookie.split(';').map((c) => c.split('=')[0].trim())) {
    if (!AD_COOKIES.includes(name) && !name.startsWith('_gcl_')) continue
    for (const d of domains) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d ? `; domain=${d}` : ''}`
  }
}

/** Starts or stops every pixel to match the current consent and the club page that is open. */
function apply() {
  const allowed = getConsent().marketing
  const any = Object.values(wanted).some(Boolean)
  if (!allowed || !any) {
    if (live || inited.google.size || inited.meta.size || inited.tiktok.size || inited.openai.size || snapId) {
      if (!allowed) {
        if (inited.google.size) gtag('consent', 'update', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
        if (inited.meta.size && w.fbq) w.fbq('consent', 'revoke')
        if (inited.tiktok.size && w.ttq?.revokeConsent) w.ttq.revokeConsent()
        if (inited.openai.size && w.oaiq) w.oaiq('consent', false)
        clearAdCookies()
      }
    }
    live = false
    return
  }
  live = true
  if (wanted.google && !inited.google.has(wanted.google)) {
    initGoogleConsent()
    gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' })
    loadGtagScript(wanted.google)
    gtag('config', wanted.google, { send_page_view: false })
    inited.google.add(wanted.google)
  } else if (wanted.google) {
    gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' })
  }
  if (wanted.meta) {
    loadMeta()
    if (!inited.meta.has(wanted.meta)) {
      w.fbq('init', wanted.meta)
      inited.meta.add(wanted.meta)
    }
    w.fbq('consent', 'grant')
  }
  if (wanted.tiktok) {
    loadTikTok()
    if (!inited.tiktok.has(wanted.tiktok)) {
      w.ttq.load(wanted.tiktok)
      inited.tiktok.add(wanted.tiktok)
    }
    w.ttq.grantConsent?.()
  }
  if (wanted.snap && (snapId === null || snapId === wanted.snap)) {
    loadSnap()
    if (snapId === null) {
      w.snaptr('init', wanted.snap)
      snapId = wanted.snap
    }
  }
  if (wanted.openai) {
    loadOpenAI()
    if (!inited.openai.has(wanted.openai)) {
      w.oaiq('consent', false)
      w.oaiq('init', { pixelId: wanted.openai })
      inited.openai.add(wanted.openai)
    }
    w.oaiq('consent', true)
  }
}

onConsentChange(apply)

export function setClubAds(a: AdPixels | null | undefined) {
  wanted = cleanAds(a)
  apply()
}

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0)

/** Sends a GA4-style event (page_view, view_item, begin_checkout, purchase) to every pixel the club has set up. */
export function fireAds(name: string, p: Record<string, any> = {}) {
  if (!live) return
  const value = num(p.value)
  const currency = String(p.currency ?? 'USD').toUpperCase()
  const items: any[] = Array.isArray(p.items) ? p.items : []
  const ids = items.map((i) => String(i.item_id))
  const cents = Math.round(value * 100)
  const txn = p.transaction_id ? String(p.transaction_id) : undefined
  try {
    if (wanted.google) {
      if (name === 'purchase') {
        if (wanted.googleLabel) gtag('event', 'conversion', { send_to: `${wanted.google}/${wanted.googleLabel}`, value, currency, transaction_id: txn })
      } else {
        gtag('event', name, { send_to: wanted.google, value, currency, items })
      }
    }
    if (wanted.meta && w.fbq) {
      const id = wanted.meta
      if (name === 'page_view') w.fbq('trackSingle', id, 'PageView')
      else if (name === 'view_item') w.fbq('trackSingle', id, 'ViewContent', { value, currency, content_ids: ids, content_type: 'product' })
      else if (name === 'begin_checkout') w.fbq('trackSingle', id, 'InitiateCheckout', { value, currency, content_ids: ids, content_type: 'product', num_items: items.reduce((n, i) => n + num(i.quantity), 0) })
      else if (name === 'purchase') w.fbq('trackSingle', id, 'Purchase', { value, currency, content_ids: ids, content_type: 'product' }, { eventID: txn })
    }
    if (wanted.tiktok && w.ttq) {
      const t = w.ttq.instance(wanted.tiktok)
      const contents = items.map((i) => ({ content_id: String(i.item_id), content_name: i.item_name, price: num(i.price), quantity: num(i.quantity) || 1 }))
      if (name === 'page_view') t.page()
      else if (name === 'view_item') t.track('ViewContent', { value, currency, content_type: 'product', contents })
      else if (name === 'begin_checkout') t.track('InitiateCheckout', { value, currency, content_type: 'product', contents })
      else if (name === 'purchase') t.track('CompletePayment', { value, currency, content_type: 'product', contents }, { event_id: txn })
    }
    if (wanted.snap && snapId === wanted.snap && w.snaptr) {
      if (name === 'page_view') w.snaptr('track', 'PAGE_VIEW')
      else if (name === 'view_item') w.snaptr('track', 'VIEW_CONTENT', { price: value, currency, item_ids: ids })
      else if (name === 'begin_checkout') w.snaptr('track', 'START_CHECKOUT', { price: value, currency, item_ids: ids })
      else if (name === 'purchase') w.snaptr('track', 'PURCHASE', { price: value, currency, transaction_id: txn, item_ids: ids, number_items: items.reduce((n, i) => n + num(i.quantity), 0) })
    }
    if (wanted.openai && w.oaiq) {
      const id = wanted.openai
      const opts = txn ? { event_id: txn } : {}
      if (name === 'page_view') w.oaiq('measureSingle', id, 'page_viewed', { type: 'contents' }, opts)
      else if (name === 'view_item') w.oaiq('measureSingle', id, 'contents_viewed', { type: 'contents', amount: cents, currency }, opts)
      else if (name === 'begin_checkout') w.oaiq('measureSingle', id, 'checkout_started', { type: 'contents', amount: cents, currency }, opts)
      else if (name === 'purchase') w.oaiq('measureSingle', id, 'order_created', { type: 'contents', amount: cents, currency }, opts)
    }
  } catch {
    /* advertising must never get in the way of buying a ticket */
  }
}
