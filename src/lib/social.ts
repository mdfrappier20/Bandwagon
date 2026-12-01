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

/** Pulls the post code out of an Instagram post, reel or tv link. */
export function instagramPostCode(input: string): { kind: 'p' | 'reel' | 'tv'; code: string } | null {
  const m = input.trim().match(/instagram\.com\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]{5,})/i)
  if (!m) return null
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : (m[1].toLowerCase() as 'p' | 'reel' | 'tv')
  return { kind, code: m[2] }
}
export const instagramPermalink = (p: { kind: string; code: string }) => `https://www.instagram.com/${p.kind}/${p.code}/`
