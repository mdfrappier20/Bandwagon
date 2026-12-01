import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { callFn, supabase, publicImage } from '../../lib/supabase'
import { SOCIALS, parseXTimeline, safeWebsite } from '../../lib/social'
import { brandVars } from '../../lib/brand'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtMonth, fmtTime, formatMoney } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { SocialIcon } from '../../components/SocialIcon'
import { RichView, isBlankRich } from '../../components/RichText'
import { FACILITIES, FacilityIcon } from '../../lib/venue'
import { Crest, Empty, ErrorNote, Matchup, Modal, Spinner, useAsync } from '../../components/ui'

export default function ClubPage() {
  const { slug } = useParams()
  const { user } = useAuth()
  const nav = useNavigate()
  const [following, setFollowing] = useState<boolean | null>(null)
  const [params, setParams] = useSearchParams()

  const club = useAsync(async () => {
    const { data: c, error } = await supabase
      .from('clubs')
      .select('*, club_settings(timezone, description, contact_email, website_url, address, refund_policy, social_links, youtube_channel_id, x_timeline_url, season_tickets_on_sale)')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle()
    if (error) throw error
    if (!c) return null
    const [{ data: games }, f, passes, venues, sponsors] = await Promise.all([
      supabase
        .from('games')
        .select('id, title, opponent, opponent_logo_path, venue, starts_at, status, competition, is_home, club_teams(logo_path)')
        .eq('club_id', c.id)
        .neq('status', 'draft')
        .gte('starts_at', new Date(Date.now() - 6 * 3600 * 1000).toISOString())
        .order('starts_at'),
      user ? supabase.from('club_follows').select('club_id').eq('club_id', c.id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('season_passes').select('id, name, price_cents, benefits_html').eq('club_id', c.id).eq('active', true).order('sort_order').order('created_at'),
      supabase.from('club_venues').select('id, name, address, facilities, rules_html').eq('club_id', c.id).order('sort_order').order('created_at'),
      supabase.from('club_sponsors').select('id, name, logo_path, website_url').eq('club_id', c.id).order('sort_order').order('created_at'),
    ])
    setFollowing(!!f.data)
    return { club: c, games: games ?? [], passes: passes.data ?? [], venues: venues.data ?? [], sponsors: sponsors.data ?? [] }
  }, [slug, user?.id])

  if (club.loading) return <Spinner />
  if (club.error) return <div className="page"><ErrorNote error={club.error} /></div>
  if (!club.data) return <div className="page"><Empty title="Club not found" /></div>

  const { club: c, games, passes, venues, sponsors } = club.data
  const tz = clubTz(c)
  const settings = Array.isArray(c.club_settings) ? c.club_settings[0] : c.club_settings
  const header = publicImage(c.header_image_path)
  const links: Record<string, string> = (settings?.social_links as Record<string, string>) ?? {}
  const socials = SOCIALS.filter((x) => /^https:\/\//.test(links[x.key] ?? '')).map((x) => ({ ...x, url: links[x.key] }))
  const xFeed = parseXTimeline(settings?.x_timeline_url ?? '')
  const website = safeWebsite(settings?.website_url)
  const tabs: [string, string][] = [['tickets', 'Games']]
  if (passes.length > 0) tabs.push(['season', 'Season Tickets'])
  if (venues.length > 0) tabs.push(['venue', 'Venue'])
  if (settings?.youtube_channel_id) tabs.push(['watch', 'Watch'])
  if (xFeed) tabs.push(['updates', 'Updates'])
  const wanted = params.get('tab') ?? 'tickets'
  const tab = tabs.some(([k]) => k === wanted) ? wanted : 'tickets'

  async function toggleFollow() {
    if (!user) return nav(`/login?next=/club/${slug}`)
    if (following) {
      await supabase.from('club_follows').delete().eq('club_id', c.id).eq('user_id', user.id)
      setFollowing(false)
    } else {
      await supabase.from('club_follows').insert({ club_id: c.id })
      setFollowing(true)
    }
  }

  const byMonth = new Map<string, any[]>()
  for (const g of games) {
    const k = fmtMonth(g.starts_at, tz)
    byMonth.set(k, [...(byMonth.get(k) ?? []), g])
  }

  return (
    // Every club page is branded with that club's own colours.
    <div style={brandVars(c.primary_color, c.secondary_color)}>
      <section className="w-full min-w-0 overflow-x-clip bg-brand text-onbrand">
        {header && (
          // Banners are designed at 1200 × 675 (16:9) and shown whole, never cropped.
          <div className="mx-auto max-w-5xl sm:px-4 sm:pt-4">
            <img src={header} alt="" className="aspect-video w-full object-cover sm:rounded-2xl" />
          </div>
        )}
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-3 px-4 py-5">
          <div className="flex min-w-0 flex-1 basis-0 items-center gap-3 sm:gap-4">
            <Crest path={c.logo_path} name={c.name} size={64} />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-extrabold sm:text-2xl">{c.name}</h1>
              {c.sport && <p className="text-sm opacity-90">{c.sport}</p>}
            </div>
          </div>
          {/* Phone: Follow sits beside the name and the links get their own row. Larger screens: links then Follow on one line. */}
          <button className="btn-accent order-2 shrink-0 sm:order-3" onClick={toggleFollow}>{following ? 'Following' : 'Follow'}</button>
          {(website || socials.length > 0) && (
            <div className="order-3 flex w-full flex-wrap items-center gap-1.5 sm:order-2 sm:w-auto sm:gap-2">
              {website && (
                <a
                  href={website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/40 px-4 text-sm font-semibold hover:bg-white/10 sm:w-auto"
                >
                  Website
                </a>
              )}
              {socials.length > 0 && (
                <div className="flex w-full flex-wrap items-center justify-center gap-1.5 pt-2.5 sm:w-auto sm:justify-start sm:gap-2 sm:pt-0">
                {socials.map((x) => (
                  <a
                    key={x.key}
                    href={x.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${c.name} on ${x.label}`}
                    title={x.label}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/40 hover:bg-white/10 sm:h-11 sm:w-11"
                  >
                    <SocialIcon name={x.key} />
                  </a>
                ))}
                </div>
              )}
            </div>
          )}
        </div>
        {tabs.length > 1 && (
          <nav className="mx-auto flex w-full max-w-5xl gap-1 overflow-x-auto px-2 sm:px-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Club page sections" role="tablist">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setParams(k === 'tickets' ? {} : { tab: k }, { replace: true })}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-t-xl px-3 text-sm font-bold sm:px-4 ${tab === k ? 'bg-slate-50 text-ink' : 'hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
      </section>

      {tab === 'venue' && <VenueTab venues={venues} />}
      {tab === 'season' && <SeasonTab clubName={c.name} onSale={!!settings?.season_tickets_on_sale} passes={passes} contactEmail={settings?.contact_email} website={website} />}
      {tab === 'watch' && <WatchTab clubId={c.id} channelId={settings?.youtube_channel_id} youtubeUrl={links.youtube} />}
      {tab === 'updates' && xFeed && <UpdatesTab clubId={c.id} feed={xFeed} />}
      {tab === 'tickets' && (
      <div className="page space-y-6">
        {settings?.description && <p className="text-slate-700">{settings.description}</p>}
        <h2 className="h2">Schedule</h2>
        {games.length === 0 ? (
          <Empty title="No upcoming games">Follow {c.name} to hear when tickets go on sale.</Empty>
        ) : (
          [...byMonth.entries()].map(([month, list]) => (
            <section key={month}>
              <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">{month}</h3>
              <div className="space-y-2">
                {list.map((g: any) => (
                  <div key={g.id} className="card flex items-center gap-3">
                    <div className="hidden w-14 shrink-0 rounded-xl bg-brand py-2 text-center text-onbrand sm:block">
                      <p className="text-xs font-semibold uppercase">{fmtDate(g.starts_at, tz, { weekday: undefined, day: undefined, month: 'short' })}</p>
                      <p className="text-xl font-extrabold leading-none">{fmtDate(g.starts_at, tz, { weekday: undefined, month: undefined })}</p>
                    </div>
                    {g.opponent && <Matchup stack teamPath={g.club_teams?.logo_path ?? c.logo_path} teamName={c.name} oppPath={g.opponent_logo_path} oppName={g.opponent} isHome={g.is_home} size={44} />}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-bold sm:truncate">{g.title}</p>
                      <p className="text-sm font-semibold text-brand sm:hidden">{fmtDate(g.starts_at, tz)} · {fmtTime(g.starts_at, tz)}</p>
                      <p className="truncate text-sm text-slate-500">
                        <span className="hidden sm:inline">{fmtTime(g.starts_at, tz)}{g.venue || g.competition ? ' · ' : ''}</span>{g.venue ?? ''}{g.competition ? `${g.venue ? ' · ' : ''}${g.competition}` : ''}
                      </p>
                    </div>
                    {g.status === 'on_sale' ? (
                      <Link to={`/fixture/${c.slug}/${g.id}`} className="btn-primary min-h-[40px] px-3">Buy tickets</Link>
                    ) : (
                      <span className="badge">{g.status === 'cancelled' ? 'Cancelled' : 'Sales closed'}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      )}
      <SponsorGrid sponsors={sponsors} />
    </div>
  )
}

function SponsorGrid({ sponsors }: { sponsors: any[] }) {
  if (sponsors.length === 0) return null
  return (
    <section className="page mt-10 border-t border-slate-200 pt-5" aria-label="Sponsors">
      <h2 className="mb-3 text-center text-sm font-bold uppercase tracking-wide text-slate-500">Our sponsors</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
        {sponsors.map((s) => {
          const logo = publicImage(s.logo_path)
          const inner = (
            <>
              <div className="flex h-20 w-full items-center justify-center">
                {logo ? <img src={logo} alt={s.name} className="max-h-20 max-w-full object-contain" loading="lazy" /> : <span className="text-center text-lg font-extrabold">{s.name}</span>}
              </div>
              {logo && <span className="mt-2 block w-full truncate text-center text-sm font-semibold text-slate-600">{s.name}</span>}
            </>
          )
          return (
            <li key={s.id} className="min-w-0">
              {s.website_url ? (
                <a href={s.website_url} target="_blank" rel="noopener noreferrer sponsored" className="card block h-full p-3 hover:shadow-md">{inner}</a>
              ) : (
                <div className="card h-full p-3">{inner}</div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}


function WatchTab({ clubId, channelId, youtubeUrl }: { clubId: string; channelId?: string | null; youtubeUrl?: string }) {
  const [playing, setPlaying] = useState<{ id: string; title: string } | null>(null)
  const feed = useAsync(async () => {
    const r = await callFn<{ videos: { id: string; title: string; published: string | null }[] }>('club-feed', { action: 'youtube', club_id: clubId })
    return r.videos ?? []
  }, [clubId, channelId])
  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="h2">Latest videos</h2>
        {youtubeUrl && <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand">Open on YouTube</a>}
      </div>
      {feed.loading ? <Spinner /> : feed.error ? <ErrorNote error="We couldn't load the videos right now. Please try again soon." /> : (feed.data ?? []).length === 0 ? (
        <Empty title="No videos yet" />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
          {feed.data!.map((v) => (
            <button key={v.id} onClick={() => setPlaying(v)} className="card min-w-0 overflow-hidden p-0 text-left hover:border-brand">
              <img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" className="aspect-video w-full object-cover" />
              <p className="line-clamp-2 p-3 text-sm font-bold">{v.title}</p>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!playing} onClose={() => setPlaying(null)} title={playing?.title}>
        {playing && (
          <iframe
            className="aspect-video w-full rounded-xl"
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.id)}?autoplay=1&rel=0`}
            title={playing.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        )}
      </Modal>
    </div>
  )
}

declare global {
  interface Window {
    twttr?: { widgets?: { createTimeline: (src: object, el: HTMLElement, opts?: object) => Promise<HTMLElement | undefined> } }
  }
}

let xScript: Promise<void> | null = null
function loadXWidgets() {
  if (window.twttr?.widgets) return Promise.resolve()
  xScript ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = 'https://platform.twitter.com/widgets.js'
    el.async = true
    el.onload = () => resolve()
    el.onerror = () => {
      xScript = null
      reject(new Error('X could not be loaded'))
    }
    document.head.appendChild(el)
  })
  return xScript
}

/** The club's X feed, shown with X's own embedded timeline (the same one publish.x.com generates). */
function UpdatesTab({ clubId, feed }: { clubId: string; feed: { url: string; label: string } }) {
  const { adminClubs } = useAuth()
  const isAdmin = adminClubs.some((m) => m.club_id === clubId)
  const box = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    let done = false
    setFailed(false)
    setReady(false)
    const el = box.current
    if (!el) return
    el.innerHTML = ''
    loadXWidgets()
      .then(() => window.twttr!.widgets!.createTimeline({ sourceType: 'url', url: feed.url }, el, { height: 720, dnt: true, chrome: 'noscrollbar' }))
      .then((node) => {
        done = true
        if (cancelled) return
        if (node) setReady(true)
        else setFailed(true)
      })
      .catch(() => !cancelled && setFailed(true))
    const t = setTimeout(() => {
      if (!cancelled && !done) setFailed(true)
    }, 12000)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [feed.url])
  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="h2">Latest updates</h2>
        <a href={feed.url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand">Open on X</a>
      </div>
      <div ref={box} className="mx-auto max-w-xl" />
      {!ready && !failed && <Spinner label="Loading posts…" />}
      {failed && (
        <div className="card mx-auto flex max-w-xl flex-col items-center gap-3 py-8 text-center">
          <SocialIcon name="x" size={28} />
          <p className="font-bold">Follow {feed.label} on X</p>
          <p className="text-sm text-slate-500">X is not showing the latest posts here right now, but you can read them on X.</p>
          <a href={feed.url} target="_blank" rel="noopener noreferrer" className="btn-primary">View posts on X</a>
          {isAdmin && (
            <div className="mt-2 w-full rounded-xl bg-slate-50 p-3 text-left text-sm text-slate-600">
              <p className="font-semibold text-ink">For club admins</p>
              <p className="mt-1">
                X controls whether embedded feeds load. To refresh your feed, go to publish.x.com on a computer, paste your profile link, choose
                Embedded Timeline, copy the code, and paste it under Settings → Social &amp; feeds → X feed.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}


function SeasonTab({ clubName, onSale, passes, contactEmail, website }: { clubName: string; onSale: boolean; passes: any[]; contactEmail?: string | null; website: string | null }) {
  if (!onSale) {
    return (
      <div className="page">
        <Empty title="Season tickets are not on sale yet">Follow {clubName} to hear when they go on sale.</Empty>
      </div>
    )
  }
  return (
    <div className="page space-y-4">
      <h2 className="h2">Season tickets</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {passes.map((p) => (
          <div key={p.id} className="card flex min-w-0 flex-col gap-3">
            <div>
              <h3 className="text-lg font-extrabold">{p.name}</h3>
              <p className="text-2xl font-extrabold text-brand">{formatMoney(p.price_cents)}</p>
            </div>
            {!isBlankRich(p.benefits_html) && (
              <details className="group border-t border-slate-200 pt-3">
                <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between text-sm font-semibold text-brand [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">View benefits</span>
                  <span className="hidden group-open:inline">Hide benefits</span>
                  <span aria-hidden className="text-lg leading-none transition-transform group-open:rotate-180">⌄</span>
                </summary>
                <RichView html={p.benefits_html} className="mt-2 text-[15px] text-slate-700" />
              </details>
            )}
          </div>
        ))}
      </div>
      {(contactEmail || website) && (
        <p className="text-sm text-slate-600">
          Season tickets are sold directly by {clubName}.{' '}
          {contactEmail ? (
            <>To get yours, email <a className="font-semibold text-brand underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>.</>
          ) : (
            <>Visit <a className="font-semibold text-brand underline" href={website!} target="_blank" rel="noopener noreferrer">their website</a> to get yours.</>
          )}
        </p>
      )}
    </div>
  )
}


function VenueTab({ venues }: { venues: any[] }) {
  return (
    <div className="page space-y-6">
      {venues.map((v) => {
        const offered = FACILITIES.filter((f) => (v.facilities ?? []).includes(f.key))
        return (
          <section key={v.id} className="card min-w-0 space-y-4">
            <div>
              <h2 className="text-xl font-extrabold">{v.name}</h2>
              {v.address && <p className="text-slate-600">{v.address}</p>}
            </div>
            {v.address && (
              <div className="space-y-2">
                <iframe
                  title={`Map of ${v.name}`}
                  className="h-64 w-full rounded-xl border-0 sm:h-80"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://www.google.com/maps?q=${encodeURIComponent(`${v.name} ${v.address}`)}&output=embed`}
                />
                <a className="inline-block text-sm font-semibold text-brand underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${v.name} ${v.address}`)}`}>
                  Get directions
                </a>
              </div>
            )}
            {offered.length > 0 && (
              <div>
                <h3 className="mb-2 font-bold">Services offered</h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {offered.map((f) => (
                    <li key={f.key} className="flex min-w-0 items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-medium">
                      <FacilityIcon icon={f.icon} className="h-6 w-6 shrink-0 text-brand" />
                      <span className="min-w-0">{f.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!isBlankRich(v.rules_html) && (
              <div>
                <h3 className="mb-1 font-bold">Venue rules</h3>
                <RichView html={v.rules_html} className="text-[15px] text-slate-700" />
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
