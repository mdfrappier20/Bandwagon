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

export interface XTimeline {
  kind: 'profile' | 'list'
  url: string
  label: string
}

/**
 * Accepts whatever a club pastes from publish.x.com: the embed code, a publish.x.com link, a profile or list link, or a @handle.
 * Returns the clean x.com address of the profile or list, or null.
 */
export function parseXTimeline(input: string): XTimeline | null {
  let raw = input.trim()
  if (!raw) return null
  const fromCode = raw.match(/href\s*=\s*["'](https?:\/\/[^"']+)["']/i)
  if (fromCode) raw = fromCode[1]
  if (/^@?\w{1,15}$/.test(raw)) raw = `https://x.com/${raw.replace(/^@/, '')}`
  let u: URL
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www|mobile)\./i, '').toLowerCase()
  if (host === 'publish.x.com' || host === 'publish.twitter.com') {
    const inner = u.searchParams.get('url')
    return inner ? parseXTimeline(inner) : null
  }
  if (host !== 'x.com' && host !== 'twitter.com') return null
  const list = u.pathname.match(/^\/(\w{1,15})\/lists\/([\w-]+)\/?$/)
  if (list) return { kind: 'list', url: `https://x.com/${list[1]}/lists/${list[2]}`, label: `${list[1]}'s list` }
  const profile = u.pathname.match(/^\/@?(\w{1,15})\/?$/)
  if (profile && !['home', 'i', 'explore', 'search', 'settings', 'intent', 'share'].includes(profile[1].toLowerCase())) {
    return { kind: 'profile', url: `https://x.com/${profile[1]}`, label: `@${profile[1]}` }
  }
  return null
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

