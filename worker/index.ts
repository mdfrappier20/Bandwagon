// Runs in front of the website on Cloudflare. It does four jobs, and falls back to the plain site if anything fails:
//  1. serves /robots.txt and a live /sitemap.xml (public clubs and games on sale);
//  2. fills in the title, description, link-preview and structured-data tags for crawlers that don't run JavaScript;
//  3. sends "noindex" for account, staff and checkout pages;
//  4. sends www.bandwagontickets.com to bandwagontickets.com.
import { canonicalUrl, clubMeta, DEFAULT_IMAGE, gameMeta, isPrivatePath, PAGES, pageMeta, SITE_URL, type Meta } from '../src/lib/seoPages'

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> }
  SUPABASE_URL: string
  SUPABASE_KEY: string
}

const APEX = new URL(SITE_URL).hostname

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return await handle(req, env)
    } catch (e) {
      console.error('worker error', e)
      return env.ASSETS.fetch(req)
    }
  },
}

async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  if (url.hostname === 'www.' + APEX) return Response.redirect(SITE_URL + url.pathname + url.search, 301)

  if (url.pathname === '/robots.txt') return text(robots(), 'text/plain; charset=utf-8')
  if (url.pathname === '/sitemap.xml') return text(await sitemap(env), 'application/xml; charset=utf-8')

  const res = await env.ASSETS.fetch(req)
  if (req.method !== 'GET' || !(res.headers.get('content-type') ?? '').includes('text/html')) return res

  let meta: Meta | null = null
  let status = res.status
  let ld: unknown = null
  const path = url.pathname.replace(/\/+$/, '') || '/'

  const club = path.match(/^\/club\/([^/]+)$/)
  const game = path.match(/^\/fixture\/([^/]+)\/([^/]+)$/)
  if (club) {
    const c = await getClub(env, decodeURIComponent(club[1]))
    if (c) {
      meta = clubMeta(c.seo)
      ld = c.ld
    } else {
      meta = { ...pageMeta(path), title: 'Club not found | Bandwagon Tickets', noindex: true }
      status = 404
    }
  } else if (game) {
    const g = await getGame(env, decodeURIComponent(game[1]), decodeURIComponent(game[2]))
    // An old link with the long id moves to the readable address.
    if (g && g.seo.slug && game[2] !== g.seo.slug) return Response.redirect(SITE_URL + `/fixture/${g.seo.clubSlug}/${g.seo.slug}` + url.search, 301)
    if (g) {
      meta = gameMeta(g.seo)
      ld = g.ld
    } else {
      meta = { ...pageMeta(path), title: 'Game not found | Bandwagon Tickets', noindex: true }
      status = 404
    }
  } else if (PAGES[path] || isPrivatePath(path)) {
    meta = pageMeta(path)
  }

  const priv = isPrivatePath(path) || !!meta?.noindex || url.hostname !== APEX // preview hosts are never indexed
  const headers = new Headers(res.headers)
  if (meta) {
    headers.delete('content-length') // the rewritten page is a different length
    headers.delete('etag')
  }
  const out = new Response(meta ? rewrite(res, meta, ld) : res.body, { status, headers })
  if (priv) out.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return out
}

function text(body: string, type: string): Response {
  return new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' } })
}

// Crawling stays open for private pages on purpose: a page blocked in robots.txt can't be fetched, so the noindex
// on it would never be seen. Those pages carry noindex instead, and sit behind sign-in anyway.
function robots(): string {
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${SITE_URL}/sitemap.xml`, ''].join('\n')
}

async function rest(env: Env, query: string): Promise<any[]> {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: env.SUPABASE_KEY } })
  if (!r.ok) throw new Error(`supabase ${r.status}`)
  return (await r.json()) as any[]
}

const one = <T>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)
const logoUrl = (env: Env, p?: string | null) => (p ? `${env.SUPABASE_URL}/storage/v1/object/public/club-logos/${p}` : null)

async function getClub(env: Env, slug: string) {
  const rows = await rest(env, `clubs?select=name,slug,sport,logo_path,is_public,club_settings(description)&slug=eq.${encodeURIComponent(slug)}&status=eq.active&limit=1`)
  const c = rows[0]
  if (!c) return null
  const seo = { name: c.name, slug: c.slug, sport: c.sport, logoUrl: logoUrl(env, c.logo_path), description: one<any>(c.club_settings)?.description, isPublic: c.is_public }
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'SportsOrganization',
    name: c.name,
    url: canonicalUrl(`/club/${c.slug}`),
    ...(c.sport ? { sport: c.sport } : {}),
    ...(seo.logoUrl ? { logo: seo.logoUrl } : {}),
  }
  return { seo, ld }
}

async function getGame(env: Env, clubSlug: string, id: string) {
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  if (!isId && !/^[a-z0-9-]{1,100}$/.test(id)) return null
  const rows = await rest(
    env,
    `games?select=id,slug,title,opponent,venue,starts_at,status,is_home,clubs!inner(name,slug,sport,logo_path,is_public,club_settings(timezone))&${isId ? 'id' : 'slug'}=eq.${encodeURIComponent(id)}&clubs.slug=eq.${encodeURIComponent(clubSlug)}&limit=1`,
  )
  const g = rows[0]
  if (!g || g.clubs?.slug !== clubSlug) return null
  const cs = one<any>(g.clubs.club_settings)
  const seo = {
    id: g.id, slug: g.slug, title: g.title, opponent: g.opponent, venue: g.venue, startsAt: g.starts_at, status: g.status,
    clubName: g.clubs.name, clubSlug: g.clubs.slug, sport: g.clubs.sport, logoUrl: logoUrl(env, g.clubs.logo_path),
    timezone: cs?.timezone, isPublic: g.clubs.is_public,
  }
  let prices: number[] = []
  try {
    const products = await rest(env, `ticket_products?select=price_cents&game_id=eq.${g.id}&active=eq.true`)
    prices = products.map((p) => p.price_cents as number)
  } catch {
    /* the page still gets its tags, just without a price in the structured data */
  }
  const url = canonicalUrl(`/fixture/${g.clubs.slug}/${g.slug}`)
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: g.title,
    startDate: g.starts_at,
    url,
    eventStatus: g.status === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: g.venue || g.clubs.name, address: g.venue || g.clubs.name },
    organizer: { '@type': 'SportsOrganization', name: g.clubs.name, url: canonicalUrl(`/club/${g.clubs.slug}`) },
    ...(g.clubs.sport ? { sport: g.clubs.sport } : {}),
    ...(seo.logoUrl ? { image: [seo.logoUrl] } : {}),
    ...(prices.length
      ? { offers: { '@type': 'Offer', url, price: (Math.min(...prices) / 100).toFixed(2), priceCurrency: 'USD', availability: g.status === 'on_sale' ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut', } }
      : {}),
  }
  return { seo, ld }
}

async function sitemap(env: Env): Promise<string> {
  const urls: { loc: string; lastmod?: string }[] = [{ loc: SITE_URL + '/' }, ...['/explore', '/terms', '/privacy', '/refunds'].map((p) => ({ loc: SITE_URL + p }))]
  try {
    const clubs = await rest(env, 'clubs?select=slug&status=eq.active&is_public=eq.true&order=slug&limit=5000')
    for (const c of clubs) urls.push({ loc: canonicalUrl(`/club/${c.slug}`) })
    const games = await rest(
      env,
      `games?select=id,slug,starts_at,clubs!inner(slug)&status=eq.on_sale&starts_at=gte.${new Date().toISOString()}&clubs.is_public=eq.true&clubs.status=eq.active&order=starts_at&limit=5000`,
    )
    for (const g of games) urls.push({ loc: canonicalUrl(`/fixture/${g.clubs.slug}/${g.slug}`) })
  } catch (e) {
    console.error('sitemap data failed', e) // the fixed pages still go out
  }
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${esc(u.loc)}</loc></url>`)
    .join('\n')}\n</urlset>\n`
}

function rewrite(res: Response, m: Meta, ld: unknown): ReadableStream<Uint8Array> | null {
  const url = canonicalUrl(m.path)
  const image = m.image || DEFAULT_IMAGE
  const robots = m.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'
  const content = (selector: string, value: string) => ({
    selector,
    handler: { element: (el: any) => el.setAttribute('content', value) },
  })
  const set = [
    content('meta[name="description"]', m.description),
    content('meta[name="robots"]', robots),
    content('meta[property="og:type"]', m.type ?? 'website'),
    content('meta[property="og:title"]', m.title),
    content('meta[property="og:description"]', m.description),
    content('meta[property="og:url"]', url),
    content('meta[property="og:image"]', image),
    content('meta[name="twitter:card"]', m.smallCard ? 'summary' : 'summary_large_image'),
    content('meta[name="twitter:title"]', m.title),
    content('meta[name="twitter:description"]', m.description),
    content('meta[name="twitter:image"]', image),
  ]
  // @ts-ignore HTMLRewriter is provided by the Workers runtime
  let rw = new HTMLRewriter()
    .on('title', { element: (el: any) => el.setInnerContent(m.title) })
    .on('link[rel="canonical"]', { element: (el: any) => el.setAttribute('href', url) })
    // The homepage's organization data only belongs on the homepage.
    .on('script[data-seo-ld]', { element: (el: any) => { if (m.path !== '/') el.remove() } })
  for (const s of set) rw = rw.on(s.selector, s.handler)
  if (ld) {
    const json = JSON.stringify(ld).replace(/</g, '\\u003c')
    rw = rw.on('head', { element: (el: any) => el.append(`<script type="application/ld+json" data-seo-ld="${m.path}">${json}</script>`, { html: true }) })
  }
  return rw.transform(res).body
}
