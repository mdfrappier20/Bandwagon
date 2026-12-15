import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'

// Cookie and tracking consent.
//  - Strictly necessary storage (sign-in session, basket, view preference, this consent record) needs no consent.
//  - Analytics (a club's own Google Analytics, and Bandwagon's own Google Analytics and Firebase) is off until the visitor opts in, and nothing from Google loads before then.
//  - Advertising (a club's own Google Ads, Meta, TikTok, Snapchat and OpenAI pixels) is a separate choice, also off until the visitor opts in.
//  - The choice is remembered for a year on this browser, and for signed-in people on every device.
//  - A browser's Global Privacy Control signal is treated as "no analytics" unless the visitor explicitly opts in.

export const CONSENT_VERSION = '2026-12c' // bump when the categories or purposes change to ask everyone again
const KEY = 'bw_consent'
const CID = 'bw_cid'
const MAX_AGE_MS = 365 * 24 * 3600 * 1000

export type ConsentSource = 'banner' | 'settings' | 'gpc'
interface Stored {
  v: string
  analytics: boolean
  marketing: boolean
  ts: number
  src: ConsentSource
}
export interface ConsentState {
  /** The visitor has made a choice we can rely on (so no banner). */
  decided: boolean
  analytics: boolean
  marketing: boolean
  /** The browser is sending Global Privacy Control. */
  gpc: boolean
}

const gpc = (): boolean => (navigator as any).globalPrivacyControl === true

let memory: Stored | null = null // used only if the browser blocks storage

function read(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY)
    const s = (raw ? JSON.parse(raw) : memory) as Stored | null
    if (!s) return null
    if (s.v !== CONSENT_VERSION || typeof s.analytics !== 'boolean' || typeof s.marketing !== 'boolean' || Date.now() - s.ts > MAX_AGE_MS) return null
    return s
  } catch {
    return null
  }
}

function anonId(): string {
  try {
    let id = localStorage.getItem(CID)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(CID, id)
    }
    return id
  } catch {
    return crypto.randomUUID()
  }
}

let state: ConsentState = compute()
const listeners = new Set<() => void>()

function compute(): ConsentState {
  const s = read()
  const g = gpc()
  if (s) return { decided: true, analytics: s.analytics, marketing: s.marketing, gpc: g }
  // No explicit choice yet: GPC means "no", and there is nothing to ask. Everyone else gets the banner.
  return { decided: g, analytics: false, marketing: false, gpc: g }
}

function emit() {
  state = compute()
  listeners.forEach((l) => l())
}

export function getConsent(): ConsentState {
  return state
}

export function useConsent(): ConsentState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
    () => state,
  )
}

export function onConsentChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Saves the visitor's choice here and keeps a record of it on the server. */
export function setConsent(analytics: boolean, marketing: boolean, source: ConsentSource = 'banner') {
  const rec: Stored = { v: CONSENT_VERSION, analytics, marketing, ts: Date.now(), src: source }
  memory = rec
  try {
    localStorage.setItem(KEY, JSON.stringify(rec))
  } catch {
    /* storage blocked: the choice lasts until the page is closed */
  }
  emit()
  void supabase
    .rpc('record_cookie_consent', { p_anon_id: anonId(), p_analytics: analytics, p_marketing: marketing, p_source: source, p_version: CONSENT_VERSION, p_gpc: gpc() })
    .then(() => undefined, () => undefined)
}

/** For signed-in visitors: pick up the choice made on another device, or attach this device's choice to the account. */
export async function syncConsentWithAccount() {
  try {
    const { data } = await supabase.rpc('my_cookie_consent')
    const row = Array.isArray(data) ? data[0] : data
    const local = read()
    const serverTs = row ? new Date(row.created_at).getTime() : 0
    const serverOk = row && row.policy_version === CONSENT_VERSION && Date.now() - serverTs <= MAX_AGE_MS
    if (serverOk && (!local || serverTs > local.ts)) {
      const rec: Stored = { v: CONSENT_VERSION, analytics: !!row.analytics, marketing: !!row.marketing, ts: serverTs, src: row.source }
      memory = rec
      localStorage.setItem(KEY, JSON.stringify(rec))
      emit()
    } else if (local && (!row || local.ts > serverTs)) {
      await supabase.rpc('record_cookie_consent', { p_anon_id: anonId(), p_analytics: local.analytics, p_marketing: local.marketing, p_source: local.src, p_version: CONSENT_VERSION, p_gpc: gpc() })
    }
  } catch {
    /* offline or not signed in: the local choice stands */
  }
}

/** Lets any link or button open the preferences panel. */
export function openCookieSettings() {
  window.dispatchEvent(new Event('bw:cookie-settings'))
}

if (typeof window !== 'undefined') {
  // Another tab changed the choice.
  window.addEventListener('storage', (e) => e.key === KEY && emit())
}
