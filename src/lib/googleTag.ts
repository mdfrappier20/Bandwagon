// Shared Google tag (gtag.js) plumbing, used by both Analytics (analytics.ts) and Google Ads (ads.ts).
const w = window as any
const scripts = new Set<string>()

export function gtag(..._args: unknown[]) {
  w.dataLayer = w.dataLayer || []
  // gtag.js expects the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  w.dataLayer.push(arguments)
}

/** Everything starts denied. Must run before any 'config' or consent update. */
export function initGoogleConsent() {
  if (w.__bwGtagInit) return
  w.__bwGtagInit = true
  w.dataLayer = w.dataLayer || []
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' })
  gtag('js', new Date())
}

export function loadGtagScript(id: string) {
  if (scripts.has(id)) return
  scripts.add(id)
  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
  document.head.appendChild(s)
}
