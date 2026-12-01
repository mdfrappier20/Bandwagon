export type SocialKey = 'facebook' | 'instagram' | 'snapchat' | 'x' | 'tiktok' | 'youtube'

export const SOCIALS: { key: SocialKey; label: string; hosts: string[]; build: (h: string) => string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], build: (h) => `https://www.instagram.com/${h}`, placeholder: '@yourclub' },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com'], build: (h) => `https://www.facebook.com/${h}`, placeholder: 'yourclub' },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], build: (h) => `https://x.com/${h}`, placeholder: '@yourclub' },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], build: (h) => `https://www.tiktok.com/@${h}`, placeholder: '@yourclub' },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'], build: (h) => `https://www.youtube.com/@${h}`, placeholder: '@yourclub or channel link' },
  { key: 'snapchat', label: 'Snapchat', hosts: ['snapchat.com'], build: (h) => `https://www.snapchat.com/add/${h}`, placeholder: 'yourclub' },
]

/** Accepts a handle or a full link and returns a safe https link, or '' if blank. Throws if it is not that network. */
export function normalizeSocial(key: SocialKey, input: string): string {
  const raw = input.trim()
  if (!raw) return ''
  const def = SOCIALS.find((s) => s.key === key)!
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.includes('.') || raw.includes('/')) {
    let u: URL
    try {
      u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    } catch {
      throw new Error(`That ${def.label} link doesn't look right.`)
    }
    const host = u.hostname.replace(/^(www|m)\./i, '').toLowerCase()
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`That ${def.label} link doesn't look right.`)
    if (!def.hosts.some((h) => host === h || host.endsWith(`.${h}`))) throw new Error(`That doesn't look like a ${def.label} link.`)
    u.protocol = 'https:'
    return u.toString()
  }
  const handle = raw.replace(/^@/, '')
  if (!/^[\w.-]{1,60}$/.test(handle)) throw new Error(`That ${def.label} name has characters we can't use.`)
  return def.build(handle)
}

/** The account name from a saved X link, or null. */
export function xScreenName(url?: string | null): string | null {
  const m = (url ?? '').match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/@?(\w{1,15})(?:[/?#]|$)/i)
  return m ? m[1] : null
}

/** A website address that is safe to link to (http or https only), or null. */
export function safeWebsite(input?: string | null): string | null {
  const raw = (input ?? '').trim()
  if (!raw) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

/** Reads a link to a single X post, e.g. https://x.com/yourclub/status/1234567890. */
export function parseXPost(input: string): { handle: string; id: string; url: string } | null {
  const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d{5,25})(?:[/?#].*)?$/i)
  return m ? { handle: m[1], id: m[2], url: `https://x.com/${m[1]}/status/${m[2]}` } : null
}
