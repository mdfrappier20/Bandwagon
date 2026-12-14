export type SocialKey = 'facebook' | 'instagram' | 'x' | 'tiktok' | 'youtube'

export const SOCIALS: { key: SocialKey; label: string; hosts: string[]; build: (h: string) => string; placeholder: string }[] = [
  { key: 'instagram', label: 'Instagram', hosts: ['instagram.com'], build: (h) => `https://www.instagram.com/${h}`, placeholder: '@yourclub' },
  { key: 'facebook', label: 'Facebook', hosts: ['facebook.com', 'fb.com'], build: (h) => `https://www.facebook.com/${h}`, placeholder: 'yourclub' },
  { key: 'x', label: 'X', hosts: ['x.com', 'twitter.com'], build: (h) => `https://x.com/${h}`, placeholder: '@yourclub' },
  { key: 'tiktok', label: 'TikTok', hosts: ['tiktok.com'], build: (h) => `https://www.tiktok.com/@${h}`, placeholder: '@yourclub' },
  { key: 'youtube', label: 'YouTube', hosts: ['youtube.com', 'youtu.be'], build: (h) => `https://www.youtube.com/@${h}`, placeholder: '@yourclub or channel link' },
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


type SocialSet = Record<string, string> | null | undefined
const hasAny = (o: SocialSet) => !!o && Object.values(o).some((v) => typeof v === 'string' && v.trim() !== '')

/**
 * Which social links a fan sees. A team's own links win when it has any. If only one set exists in total
 * (the club's or a single team's), everyone sees it. Otherwise the club's links are the default.
 */
export function effectiveSocials(club: SocialSet, teams: { id: string; social_links: SocialSet }[], teamId: string | null): Record<string, string> {
  const sets = [club, ...teams.map((t) => t.social_links)].filter(hasAny) as Record<string, string>[]
  if (sets.length === 1) return sets[0]
  const team = teams.find((t) => t.id === teamId)
  if (team && hasAny(team.social_links)) return team.social_links as Record<string, string>
  return hasAny(club) ? (club as Record<string, string>) : {}
}

/** Same rule as effectiveSocials, for the Website button. */
export function effectiveWebsite(club: string | null | undefined, teams: { id: string; website_url?: string | null }[], teamId: string | null): string | null {
  const has = (v?: string | null) => !!v && v.trim() !== ''
  const all = [club, ...teams.map((t) => t.website_url)].filter(has) as string[]
  if (all.length === 1) return all[0]
  const team = teams.find((t) => t.id === teamId)
  if (team && has(team.website_url)) return team.website_url as string
  return has(club) ? (club as string) : null
}
