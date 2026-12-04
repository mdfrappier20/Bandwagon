// Page metadata shared by the browser (src/lib/seo.ts) and the Cloudflare Worker (worker/index.ts),
// so people, search engines and link previews all see the same titles and descriptions.
// Keep this file free of React and browser-only code.

export const SITE_URL = 'https://bandwagontickets.com'
export const SITE_NAME = 'Bandwagon Tickets'
export const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`

export interface Meta {
  title: string
  description: string
  path: string
  image?: string
  /** 'website' for most pages, 'article' for documents. */
  type?: string
  noindex?: boolean
  /** Use the small "summary" card (for square logos) instead of the large image card. */
  smallCard?: boolean
}

export const PAGES: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Bandwagon Tickets: Low-Cost Ticketing for Semi-Pro Clubs',
    description: 'Sell tickets, season passes and memberships for your semi-pro soccer, basketball, baseball or hockey club. Flat 2% per ticket, no setup or monthly fees.',
  },
  '/explore': {
    title: 'Find Clubs and Upcoming Games | Bandwagon Tickets',
    description: 'Browse semi-pro clubs and upcoming games in soccer, basketball, baseball, hockey and more, and get your tickets in a few taps.',
  },
  '/terms': {
    title: 'Terms of Service | Bandwagon Tickets',
    description: 'The terms for buying tickets and running a club on Bandwagon Tickets, including fees, payouts and acceptable use.',
  },
  '/privacy': {
    title: 'Privacy Policy | Bandwagon Tickets',
    description: 'How Bandwagon Tickets collects, uses and protects your information, including cookies, analytics and your privacy choices.',
  },
  '/refunds': {
    title: 'Refund Policy | Bandwagon Tickets',
    description: 'How refunds work for tickets, season tickets and memberships bought through Bandwagon Tickets.',
  },
}

/** Pages that must never appear in search results: account, staff and checkout areas. */
export const PRIVATE_PREFIXES = [
  '/admin', '/hq', '/scan', '/checkout', '/wallet', '/account', '/following', '/memberships',
  '/create-club', '/login', '/signup', '/forgot-password', '/reset-password', '/auth', '/choose',
]

export function isPrivatePath(path: string): boolean {
  return PRIVATE_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))
}

export function canonicalUrl(path: string): string {
  const clean = path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/'
  return SITE_URL + clean
}

/** Plain, trimmed text for descriptions: no tags, collapsed spaces, cut at a word near the limit. */
export function clip(text: string | null | undefined, max = 155): string {
  const t = (text ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max - 1)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).replace(/[\s,.;:-]+$/, '') + '…'
}

export function pageMeta(path: string): Meta {
  const p = PAGES[path]
  const priv = isPrivatePath(path)
  if (p) return { ...p, path, type: path === '/' || path === '/explore' ? 'website' : 'article' }
  return { title: SITE_NAME, description: PAGES['/'].description, path, noindex: priv }
}

export interface ClubSeo {
  name: string
  slug: string
  sport?: string | null
  logoUrl?: string | null
  description?: string | null
  isPublic?: boolean
}

export function clubMeta(c: ClubSeo): Meta {
  const sport = (c.sport ?? '').trim()
  const fallback = `Buy tickets for ${c.name}${sport ? ` ${sport.toLowerCase()}` : ''} games, see the schedule and venues, and get season tickets or a membership.`
  return {
    title: `${c.name} Tickets and Schedule | Bandwagon`,
    description: clip(c.description) || fallback,
    path: `/club/${c.slug}`,
    image: c.logoUrl || DEFAULT_IMAGE,
    smallCard: !!c.logoUrl,
    noindex: c.isPublic === false,
  }
}

export interface GameSeo {
  id: string
  slug?: string | null
  title: string
  opponent?: string | null
  venue?: string | null
  startsAt: string
  status: string
  clubName: string
  clubSlug: string
  sport?: string | null
  logoUrl?: string | null
  timezone?: string | null
  isPublic?: boolean
}

export function gameDate(iso: string, tz?: string | null): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz || 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

export function gameMeta(g: GameSeo): Meta {
  const when = gameDate(g.startsAt, g.timezone)
  const old = Date.now() - new Date(g.startsAt).getTime() > 24 * 3600 * 1000
  return {
    title: `${g.title} Tickets, ${when} | ${g.clubName}`,
    description: clip(`Get tickets for ${g.title} on ${when}${g.venue ? ` at ${g.venue}` : ''}. Secure checkout, tickets by email and QR entry.`),
    path: `/fixture/${g.clubSlug}/${g.slug || g.id}`,
    image: g.logoUrl || DEFAULT_IMAGE,
    smallCard: !!g.logoUrl,
    // Past, cancelled and draft games are not worth indexing.
    noindex: g.isPublic === false || old || ['draft', 'cancelled'].includes(g.status),
  }
}
