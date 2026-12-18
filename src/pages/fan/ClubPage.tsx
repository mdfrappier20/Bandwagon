import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { callFn, supabase, publicImage } from '../../lib/supabase'
import { SOCIALS, effectiveSocials, effectiveWebsite, safeWebsite } from '../../lib/social'
import { brandVars } from '../../lib/brand'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtMonth, fmtTime, formatMoney } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { dollars, track, useClubAnalytics } from '../../lib/analytics'
import { AD_COLS } from '../../lib/ads'
import { PromoPrompt } from '../../components/PromoBox'
import { useEmbeddedCheckout } from '../../lib/embeddedCheckout'
import { useSeo } from '../../lib/seo'
import { clubMeta } from '../../lib/seoPages'
import { SocialIcon } from '../../components/SocialIcon'
import { RichView, isBlankRich } from '../../components/RichText'
import VenueDetails from '../../components/VenueDetails'
import { Crest, Empty, ErrorNote, Matchup, Modal, Spinner, useAsync } from '../../components/ui'

const TAB_ANCHORS: Record<string, string> = { tickets: 'games', season: 'season-tickets', memberships: 'memberships', venue: 'venue', events: 'events', links: 'links', donate: 'donate', watch: 'youtube' }

export default function ClubPage() {
  const { slug } = useParams()
  const { user, memberships: staff, isPlatformAdmin } = useAuth()
  const nav = useNavigate()
  const [following, setFollowing] = useState<boolean | null>(null)
  const [params] = useSearchParams()
  const { hash } = useLocation()
  // The chosen team is remembered for this browser tab, so it survives switching tabs and coming back from a game.
  const [teamId, setTeamIdState] = useState<string | null>(() => params.get('team') ?? sessionStorage.getItem(`team:${slug}`))
  const setTeamId = (id: string | null) => {
    setTeamIdState(id)
    try { id ? sessionStorage.setItem(`team:${slug}`, id) : sessionStorage.removeItem(`team:${slug}`) } catch { /* private mode */ }
  }

  const club = useAsync(async () => {
    const { data: c, error } = await supabase
      .from('clubs')
      .select(`*, club_settings(timezone, description, contact_email, website_url, address, refund_policy, social_links, youtube_channel_id, season_tickets_on_sale, memberships_on_sale, donations_on, donation_heading, donation_message, donation_note, donation_presets, donation_min_cents, donation_check_on, donation_check_payee, donation_check_address, donation_check_note, ga4_measurement_id, ${AD_COLS})`)
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle()
    if (error) throw error
    if (!c) return null
    const [{ data: games }, f, passes, venues, sponsors, plans, mine, evs, lks, tms] = await Promise.all([
      supabase
        .from('games')
        .select('id, slug, title, opponent, opponent_logo_path, venue, starts_at, status, competition, is_home, team_id, club_teams(logo_path)')
        .eq('club_id', c.id)
        .neq('status', 'draft')
        .gte('starts_at', new Date(Date.now() - 6 * 3600 * 1000).toISOString())
        .order('starts_at'),
      user ? supabase.from('club_follows').select('club_id').eq('club_id', c.id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
      supabase.from('season_passes').select('id, name, price_cents, benefits_html, valid_until, sale_starts_at').eq('club_id', c.id).eq('active', true).order('sort_order').order('created_at'),
      supabase.from('club_venues').select('id, name, address, facilities, rules_html').eq('club_id', c.id).order('sort_order').order('created_at'),
      supabase.from('club_sponsors').select('id, name, logo_path, website_url').eq('club_id', c.id).order('sort_order').order('created_at'),
      supabase.from('membership_plans').select('id, name, price_cents, benefits_html, ticket_discount_percent, included_season_tickets').eq('club_id', c.id).eq('active', true).order('sort_order').order('created_at'),
      user ? supabase.from('memberships').select('id, plan_id, status, ends_at, cancel_at_period_end').eq('club_id', c.id).eq('user_id', user.id).in('status', ['active', 'past_due']) : Promise.resolve({ data: [] as any[] }),
      supabase.from('club_events').select('*').eq('club_id', c.id).eq('published', true).order('starts_at'),
      supabase.from('club_links').select('id, title, url, description').eq('club_id', c.id).order('sort_order').order('created_at'),
      supabase.from('club_teams').select('id, name, logo_path, social_links, website_url').eq('club_id', c.id).eq('active', true).order('sort_order').order('name'),
    ])
    setFollowing(!!f.data)
    return { club: c, teams: tms.data ?? [], games: games ?? [], passes: passes.data ?? [], venues: venues.data ?? [], sponsors: sponsors.data ?? [], plans: plans.data ?? [], mine: mine.data ?? [], links: lks.data ?? [], events: (evs.data ?? []).filter((e: any) => new Date(e.ends_at ?? new Date(new Date(e.starts_at).getTime() + 3 * 3600 * 1000)).getTime() >= Date.now()) }
  }, [slug, user?.id])

  const gaSettings = club.data?.club?.club_settings
  const clubSettingsRow = Array.isArray(gaSettings) ? gaSettings[0] : gaSettings
  useClubAnalytics(clubSettingsRow?.ga4_measurement_id, clubSettingsRow)
  const seoClub = club.data?.club
  useSeo(
    seoClub
      ? clubMeta({
          name: seoClub.name,
          slug: seoClub.slug,
          sport: seoClub.sport,
          logoUrl: publicImage(seoClub.logo_path),
          description: (Array.isArray(gaSettings) ? gaSettings[0] : gaSettings)?.description,
          isPublic: seoClub.is_public,
        })
      : null,
  )

  if (club.loading) return <Spinner />
  if (club.error) return <div className="page"><ErrorNote error={club.error} /></div>
  if (!club.data) return <div className="page"><Empty title="Club not found" /></div>

  const { club: c, teams, games: allGames, passes, venues, sponsors, plans, mine, events, links: extraLinks } = club.data
  const isStaff = isPlatformAdmin || staff.some((m) => m.club_id === c.id)
  if (c.is_public === false && !isStaff) return <div className="page"><Empty title="This club isn't public right now">Check back soon.</Empty></div>
  const tz = clubTz(c)
  const settings = Array.isArray(c.club_settings) ? c.club_settings[0] : c.club_settings
  const header = publicImage(c.header_image_path)
  const links: Record<string, string> = (settings?.social_links as Record<string, string>) ?? {}
  const multiTeam = teams.length > 1
  const team = multiTeam ? teams.find((t: any) => t.id === teamId) ?? null : null
  const games = team ? allGames.filter((g: any) => g.team_id === team.id) : allGames
  const shownSocials = effectiveSocials(links, teams as any, team?.id ?? null)
  const socials = SOCIALS.filter((x) => /^https:\/\//.test(shownSocials[x.key] ?? '')).map((x) => ({ ...x, url: shownSocials[x.key] }))
  const website = safeWebsite(effectiveWebsite(settings?.website_url, teams as any, team?.id ?? null))
  // Season tickets and memberships are club-wide, so their "visit our website" fallback is the club-level site.
  const clubWebsite = safeWebsite(effectiveWebsite(settings?.website_url, teams as any, null))
  // A season ticket that has passed its valid-through date is no longer shown (the date is in club time).
  const today = new Date().toLocaleDateString('en-CA', { timeZone: tz })
  const livePasses = passes.filter((p: any) => !p.valid_until || p.valid_until >= today)
  const tabs: [string, string][] = [['tickets', 'Games']]
  if (livePasses.length > 0) tabs.push(['season', 'Season Tickets'])
  if (plans.length > 0) tabs.push(['memberships', 'Memberships'])
  if (events.length > 0) tabs.push(['events', 'Events'])
  if (venues.length > 0) tabs.push(['venue', 'Venue'])
  if (settings?.youtube_channel_id) tabs.push(['watch', 'YouTube'])
  if (extraLinks.length > 0) tabs.push(['links', 'Links'])
  if (settings?.donations_on) tabs.push(['donate', 'Donate'])
  // Each tab has its own link, e.g. /club/my-club#venue. The older ?tab= links still work.
  const fromHash = Object.keys(TAB_ANCHORS).find((k) => TAB_ANCHORS[k] === hash.replace(/^#/, '').toLowerCase())
  const wanted = fromHash ?? params.get('tab') ?? 'tickets'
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
      {c.is_public === false && (
        <p className="bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-900">This club is hidden from the public. Only your team can see this page.</p>
      )}
      <section className="w-full min-w-0 overflow-x-clip bg-brand text-onbrand">
        {header && (
          // Banners are designed at 1200 × 400 (3:1) and shown whole, never cropped.
          <div className="mx-auto max-w-5xl sm:px-4 sm:pt-4">
            <img src={header} alt="" className="aspect-[3/1] w-full object-cover sm:rounded-2xl" />
          </div>
        )}
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-3 px-4 py-5">
          <div className="flex min-w-0 grow-[1000] items-center gap-3 sm:flex-1 sm:grow sm:basis-0 sm:gap-4">
            <Crest path={team?.logo_path ?? c.logo_path} name={team?.name ?? c.name} size={64} />
            <div className="min-w-0 flex-1">
              {multiTeam ? (
                <TeamSwitcher clubName={c.name} teams={teams} current={team?.id ?? null} onPick={setTeamId} />
              ) : (
                <h1 className="break-words text-xl font-extrabold sm:truncate sm:text-2xl">{c.name}</h1>
              )}
              {c.sport && <p className="text-sm opacity-90">{c.sport}</p>}
            </div>
          </div>
          {/* Phone: Follow sits beside the name, or takes its own full-width line when the name is too long. The links get their own row. Larger screens: links then Follow on one line. */}
          <button className="btn-accent order-2 shrink-0 grow rounded-full sm:order-3 sm:grow-0 sm:rounded-xl" onClick={toggleFollow}>{following ? 'Following' : 'Follow'}</button>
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
                    aria-label={`${team?.name ?? c.name} on ${x.label}`}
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
              <Link
                key={k}
                role="tab"
                aria-selected={tab === k}
                replace
                to={{ hash: `#${TAB_ANCHORS[k]}` }}
                className={`flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-t-xl px-3 text-sm font-bold sm:px-4 ${tab === k ? 'bg-slate-50 text-ink' : 'hover:bg-white/10'}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
      </section>

      {tabs.length > 1 && <TabMenu tabs={tabs} tab={tab} clubName={c.name} />}
      {tab === 'memberships' && <MembershipsTab clubId={c.id} clubName={c.name} clubSlug={c.slug} tz={tz} onSale={!!settings?.memberships_on_sale} plans={plans} mine={mine} onChanged={club.reload} contactEmail={settings?.contact_email} website={clubWebsite} />}
      {tab === 'events' && <EventsTab events={events} tz={tz} />}
      {tab === 'links' && <LinksTab links={extraLinks} />}
      {tab === 'donate' && <DonateTab clubId={c.id} clubName={c.name} clubSlug={c.slug} settings={settings} />}
      {tab === 'venue' && <VenueTab venues={venues} />}
      {tab === 'season' && <SeasonTab clubId={c.id} clubName={c.name} clubSlug={c.slug} onSale={!!settings?.season_tickets_on_sale} passes={livePasses} tz={tz} contactEmail={settings?.contact_email} website={clubWebsite} />}
      {tab === 'watch' && <WatchTab clubId={c.id} channelId={settings?.youtube_channel_id} youtubeUrl={links.youtube} />}
      {tab === 'tickets' && (
      <div className="page space-y-6">
        {settings?.description && <p className="text-slate-700">{settings.description}</p>}
        <h2 className="h2">Schedule</h2>
        {games.length === 0 ? (
          <Empty title={team ? `No upcoming games for ${team.name}` : 'No upcoming games'}>{team ? 'Try another team from the menu at the top, or follow the club to hear about new games.' : `Follow ${c.name} to hear when tickets go on sale.`}</Empty>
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
                      <Link to={`/fixture/${c.slug}/${g.slug ?? g.id}`} className="btn-primary min-h-[40px] px-3">Buy tickets</Link>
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

// Phones: a heading with the current section on the left and a jump menu on the right, like Settings.
function TabMenu({ tabs, tab, clubName }: { tabs: [string, string][]; tab: string; clubName: string }) {
  const [open, setOpen] = useState(false)
  const current = tabs.find(([k]) => k === tab)?.[1] ?? tabs[0][1]
  return (
    <div className="page flex items-center justify-between gap-3 pb-0 sm:hidden">
      <div className="min-w-0">
        <p className="truncate text-2xl font-extrabold leading-tight text-ink">{current}</p>
        <p className="truncate text-sm font-semibold leading-snug text-slate-500">{clubName}</p>
      </div>
      <div className="relative mt-[3px] flex shrink-0">
        <button
          type="button"
          className="btn-outline min-h-[44px] min-w-[44px] px-3"
          aria-label="Jump to a section"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M8 6h13M8 12h13M8 18h13" />
            <circle cx="3.5" cy="6" r="1" fill="currentColor" />
            <circle cx="3.5" cy="12" r="1" fill="currentColor" />
            <circle cx="3.5" cy="18" r="1" fill="currentColor" />
          </svg>
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden="true" />
            <div className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg" role="menu" aria-label="Club page sections">
              {tabs.map(([k, label]) => (
                <Link
                  key={k}
                  role="menuitem"
                  replace
                  to={{ hash: `#${TAB_ANCHORS[k]}` }}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-[44px] items-center rounded-xl px-3 text-sm font-semibold ${tab === k ? 'bg-brand text-onbrand' : 'text-slate-700 hover:bg-slate-100'}`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** One line of text that is centered when it fits, and when it is too wide gently
 *  scrolls sideways (there and back, with a pause at each end) while on screen. */
function MarqueeText({ text, className = '' }: { text: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const b = box.current, i = inner.current
    if (!b || !i) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let anim: Animation | null = null
    let visible = false
    const stop = () => { anim?.cancel(); anim = null }
    const start = () => {
      stop()
      const dist = i.scrollWidth - b.clientWidth
      if (reduce || !visible || dist <= 2 || !i.animate) return
      const move = (dist / 30) * 1000 // about 30px per second
      const pause = 1200
      const total = move * 2 + pause * 2
      anim = i.animate(
        [
          { transform: 'translateX(0)', offset: 0 },
          { transform: 'translateX(0)', offset: pause / total },
          { transform: `translateX(${-dist}px)`, offset: (pause + move) / total },
          { transform: `translateX(${-dist}px)`, offset: (pause * 2 + move) / total },
          { transform: 'translateX(0)', offset: 1 },
        ],
        { duration: total, iterations: Infinity, easing: 'linear' },
      )
    }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start() }, { threshold: 0.6 })
    io.observe(b)
    const ro = new ResizeObserver(start)
    ro.observe(b)
    return () => { io.disconnect(); ro.disconnect(); stop() }
  }, [text])
  return (
    <span ref={box} className={`block w-full overflow-hidden whitespace-nowrap text-center ${className}`}>
      <span ref={inner} className="inline-block">{text}</span>
    </span>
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
              {logo && <MarqueeText text={s.name} className="mt-2 text-sm font-semibold text-slate-600" />}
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

// The club name with a caret: pick a team to filter the schedule and show that team's social links.
function TeamSwitcher({ clubName, teams, current, onPick }: { clubName: string; teams: { id: string; name: string }[]; current: string | null; onPick: (id: string | null) => void }) {
  const [open, setOpen] = useState(false)
  const label = teams.find((t) => t.id === current)?.name ?? clubName
  const item = (id: string | null, text: string) => (
    <button
      key={id ?? 'all'}
      type="button"
      role="menuitemradio"
      aria-checked={current === id}
      onClick={() => { onPick(id); setOpen(false) }}
      className={`flex min-h-[44px] w-full items-center justify-between gap-3 px-4 text-left text-sm font-semibold hover:bg-slate-100 ${current === id ? 'text-brand' : 'text-slate-800'}`}
    >
      <span className="truncate">{text}</span>
      {current === id && <span aria-hidden>✓</span>}
    </button>
  )
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Choose a team"
        onClick={() => setOpen((o) => !o)}
        className="flex max-w-full items-center gap-1.5 text-left"
      >
        <h1 className="break-words text-xl font-extrabold sm:truncate sm:text-2xl">{label}</h1>
        <svg aria-hidden viewBox="0 0 20 20" className={`h-5 w-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8l5 5 5-5" /></svg>
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute left-0 top-full z-50 mt-2 w-64 max-w-[80vw] overflow-hidden rounded-xl bg-white py-1 text-ink shadow-xl ring-1 ring-black/10">
            {item(null, `All teams (${clubName})`)}
            {teams.map((t) => item(t.id, t.name))}
          </div>
        </>
      )}
    </div>
  )
}

function DonateTab({ clubId, clubName, clubSlug, settings }: { clubId: string; clubName: string; clubSlug: string; settings: any }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const embedded = useEmbeddedCheckout()
  const presets: number[] = settings?.donation_presets?.length ? settings.donation_presets : [2500, 5000, 10000]
  const min: number = settings?.donation_min_cents ?? 500
  const [picked, setPicked] = useState<number | null>(presets[Math.min(1, presets.length - 1)] ?? null)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const checkOffered = !!settings?.donation_check_on && !!settings?.donation_check_payee && !!settings?.donation_check_address
  // When the club offers checks, that is shown first (the club keeps the full amount).
  const [how, setHow] = useState<'online' | 'check'>(checkOffered ? 'check' : 'online')
  useEffect(() => { setHow(checkOffered ? 'check' : 'online') }, [checkOffered])

  const customCents = custom.trim() === '' ? null : Math.round(parseFloat(custom.replace(/[^0-9.]/g, '')) * 100)
  const cents = customCents !== null ? customCents : picked

  async function give() {
    setError(null)
    if (!user) return nav(`/login?next=${encodeURIComponent(`/club/${clubSlug}#donate`)}`)
    if (!cents || !Number.isFinite(cents) || cents < min) return setError(`The smallest donation is ${formatMoney(min)}.`)
    if (cents > 1_000_000) return setError('For gifts over $10,000, please contact the club directly.')
    setBusy(true)
    try {
      track('begin_checkout', { currency: 'USD', value: dollars(cents), items: [{ item_id: clubId, item_name: 'Donation', item_category: 'Donation', item_brand: clubName, price: dollars(cents), quantity: 1 }] })
      await embedded.start({ donation_club_id: clubId, donation_cents: cents, return_url: window.location.origin }, (sid) => `/checkout/success?kind=donation&session_id=${sid}`)
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(false)
  }

  return (
    <div className="page max-w-xl space-y-4">
      {embedded.screen}
      <h2 className="h2">{settings?.donation_heading || 'Support the club'}</h2>
      {settings?.donation_message && <p className="whitespace-pre-line text-slate-700">{settings.donation_message}</p>}
      {checkOffered && (
        <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="How would you like to give?">
          <button type="button" role="tab" aria-selected={how === 'check'} className={how === 'check' ? 'btn-primary' : 'btn-outline'} onClick={() => setHow('check')}>Pay by check</button>
          <button type="button" role="tab" aria-selected={how === 'online'} className={how === 'online' ? 'btn-primary' : 'btn-outline'} onClick={() => setHow('online')}>Give online</button>
        </div>
      )}
      {how === 'check' && checkOffered ? (
        <div className="card space-y-3">
          <h3 className="font-bold">Send a check</h3>
          <p className="text-sm text-slate-600">Checks go straight to the club, so 100% of your gift is received.</p>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Make your check payable to</p>
            <p className="mt-0.5 font-bold">{settings.donation_check_payee}</p>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Mail it to</p>
            <p className="mt-0.5 whitespace-pre-line font-semibold">{settings.donation_check_address}</p>
          </div>
          {settings.donation_check_note && <p className="whitespace-pre-line text-sm text-slate-600">{settings.donation_check_note}</p>}
          <button
            type="button"
            className="btn-outline w-full"
            onClick={() => navigator.clipboard?.writeText(`${settings.donation_check_payee}\n${settings.donation_check_address}`).catch(() => undefined)}
          >
            Copy name and address
          </button>
        </div>
      ) : (
      <div className="card space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {presets.map((c) => (
            <button key={c} type="button" className={picked === c && custom.trim() === '' ? 'btn-primary' : 'btn-outline'} onClick={() => { setPicked(c); setCustom('') }}>
              {formatMoney(c)}
            </button>
          ))}
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Or enter your own amount</span>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-slate-500">$</span>
            <input className="input" inputMode="decimal" placeholder="Other amount" value={custom} onChange={(e) => setCustom(e.target.value)} />
          </div>
        </label>
        <ErrorNote error={error} />
        <button className="btn-primary w-full py-3 text-base" onClick={give} disabled={busy}>
          {busy ? 'Opening checkout…' : cents && cents >= min ? `Donate ${formatMoney(cents)}` : 'Donate'}
        </button>
        {!user && <p className="text-center text-xs text-slate-500">You'll be asked to sign in first.</p>}
        <p className="text-center text-xs text-slate-500">Payment is handled by Stripe. Your card details never touch Bandwagon.</p>
      </div>
      )}
      {settings?.donation_note && <p className="whitespace-pre-line text-xs text-slate-500">{settings.donation_note}</p>}
    </div>
  )
}

function SeasonTab({ clubId, clubName, clubSlug, onSale, passes, contactEmail, website, tz }: { clubId: string; clubName: string; clubSlug: string; onSale: boolean; passes: any[]; contactEmail?: string | null; website: string | null; tz: string }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const embedded = useEmbeddedCheckout()

  const [ask, setAsk] = useState<string | null>(null)
  function pick(id: string) {
    if (!user) return nav(`/login?next=${encodeURIComponent(`/club/${clubSlug}#season-tickets`)}`)
    setAsk(id)
  }
  async function buy(id: string, code?: string) {
    setAsk(null)
    const pass = passes.find((x) => x.id === id)
    if (pass) track('begin_checkout', { currency: 'USD', value: dollars(pass.price_cents), items: [{ item_id: pass.id, item_name: pass.name, item_category: 'Season ticket', item_brand: clubName, price: dollars(pass.price_cents), quantity: 1 }] })
    setBusy(id)
    setError(null)
    try {
      await embedded.start({ season_pass_id: id, promo_code: code, return_url: window.location.origin }, (sid) => `/checkout/success?session_id=${sid}`)
      setBusy(null)
    } catch (e: any) {
      setError(e.message)
      setBusy(null)
    }
  }

  if (!onSale) {
    return (
      <div className="page">
        <Empty title="Season tickets are not on sale yet">Follow {clubName} to hear when they go on sale.</Empty>
      </div>
    )
  }
  return (
    <div className="page space-y-4">
      {embedded.screen}
      {ask && passes.find((x) => x.id === ask) && <PromoPrompt key={ask} open onClose={() => setAsk(null)} clubId={clubId} kind="season" target={ask} name={passes.find((x) => x.id === ask)!.name} price={passes.find((x) => x.id === ask)!.price_cents} onContinue={(code) => buy(ask, code)} />}
      <h2 className="h2">Season tickets</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {passes.map((p) => (
          <div key={p.id} className="card flex min-w-0 flex-col gap-3">
            <div>
              <h3 className="text-lg font-extrabold">{p.name}</h3>
              <p className="text-2xl font-extrabold text-brand">{formatMoney(p.price_cents)}</p>
              {p.valid_until && <p className="mt-1 text-sm font-semibold text-slate-600">Valid through {new Date(`${p.valid_until}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</p>}
            </div>
            {p.sale_starts_at && new Date(p.sale_starts_at).getTime() > Date.now() ? (
              <button className="btn-outline w-full" disabled>
                On sale {fmtDate(p.sale_starts_at, tz)} at {fmtTime(p.sale_starts_at, tz)}
              </button>
            ) : (
              <button className="btn-primary w-full" onClick={() => pick(p.id)} disabled={busy !== null}>
                {busy === p.id ? 'Opening checkout…' : 'Buy season ticket'}
              </button>
            )}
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
      <ErrorNote error={error} />
      <p className="text-sm text-slate-600">
        You get a QR ticket for every game of the season, and new games are added to your account automatically.
        {contactEmail && <> Questions? Email <a className="font-semibold text-brand underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>.</>}
        {!contactEmail && website && <> Questions? Visit <a className="font-semibold text-brand underline" href={website} target="_blank" rel="noopener noreferrer">their website</a>.</>}
      </p>
    </div>
  )
}

function MembershipsTab({ clubId, clubName, clubSlug, tz, onSale, plans, mine, onChanged, contactEmail, website }: { clubId: string; clubName: string; clubSlug: string; tz: string; onSale: boolean; plans: any[]; mine: any[]; onChanged: () => void; contactEmail?: string | null; website: string | null }) {
  const { user } = useAuth()
  const nav = useNavigate()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const embedded = useEmbeddedCheckout()

  const [ask, setAsk] = useState<string | null>(null)
  function pick(id: string) {
    if (!user) return nav(`/login?next=${encodeURIComponent(`/club/${clubSlug}#memberships`)}`)
    setAsk(id)
  }
  async function join(id: string, code?: string) {
    setAsk(null)
    const plan = plans.find((x) => x.id === id)
    if (plan) track('begin_checkout', { currency: 'USD', value: dollars(plan.price_cents), items: [{ item_id: plan.id, item_name: plan.name, item_category: 'Membership', item_brand: clubName, price: dollars(plan.price_cents), quantity: 1 }] })
    setBusy(id)
    setError(null)
    try {
      await embedded.start({ membership_plan_id: id, promo_code: code, return_url: window.location.origin }, (sid) => `/checkout/success?kind=membership&plan=${id}&session_id=${sid}`)
      setBusy(null)
    } catch (e: any) {
      setError(e.message)
      setBusy(null)
    }
  }
  async function manage(membershipId: string, action: 'cancel' | 'resume') {
    if (action === 'cancel' && !window.confirm('Stop renewing this membership? You keep it until the end of the year you have paid for.')) return
    setBusy(membershipId)
    setError(null)
    try {
      await callFn('manage-membership', { membership_id: membershipId, action })
      onChanged()
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(null)
  }

  if (!onSale && mine.length === 0) {
    return (
      <div className="page">
        <Empty title="Memberships are not on sale yet">Follow {clubName} to hear when they open.</Empty>
      </div>
    )
  }
  return (
    <div className="page space-y-4">
      {embedded.screen}
      {ask && plans.find((x) => x.id === ask) && <PromoPrompt key={ask} open onClose={() => setAsk(null)} clubId={clubId} kind="membership" target={ask} name={plans.find((x) => x.id === ask)!.name} price={plans.find((x) => x.id === ask)!.price_cents} yearlyNote onContinue={(code) => join(ask, code)} />}
      <h2 className="h2">Memberships</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {plans.map((p) => {
          const own = mine.find((m) => m.plan_id === p.id)
          return (
            <div key={p.id} className="card flex min-w-0 flex-col gap-3">
              <div>
                <h3 className="text-lg font-extrabold">{p.name}</h3>
                <p className="text-2xl font-extrabold text-brand">
                  {formatMoney(p.price_cents)} <span className="text-base font-semibold text-slate-500">/ year</span>
                </p>
                {p.ticket_discount_percent > 0 && <p className="mt-1 text-sm font-semibold text-green-700">{p.ticket_discount_percent}% off single-game tickets</p>}
                {p.included_season_tickets > 0 && <p className="mt-1 text-sm font-semibold text-green-700">Includes {p.included_season_tickets} season ticket{p.included_season_tickets > 1 ? 's' : ''}</p>}
              </div>
              {own ? (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-bold text-green-700">You're a member{own.status === 'past_due' ? ' (payment overdue)' : ''}</p>
                  {own.ends_at && (
                    <p className="text-slate-600">
                      {own.cancel_at_period_end ? 'Ends' : 'Renews'} {new Date(own.ends_at).toLocaleDateString('en-US', { timeZone: tz, dateStyle: 'medium' })}
                    </p>
                  )}
                  <button className="min-h-[40px] font-semibold text-brand underline" disabled={busy !== null} onClick={() => manage(own.id, own.cancel_at_period_end ? 'resume' : 'cancel')}>
                    {own.cancel_at_period_end ? 'Keep my membership' : 'Stop renewing'}
                  </button>
                </div>
              ) : onSale ? (
                <button className="btn-primary w-full" onClick={() => pick(p.id)} disabled={busy !== null}>
                  {busy === p.id ? 'Opening checkout…' : 'Join'}
                </button>
              ) : (
                <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Memberships are not on sale yet.</p>
              )}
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
          )
        })}
      </div>
      <ErrorNote error={error} />
      <p className="text-sm text-slate-600">
        Memberships renew once a year until you stop them.
        {contactEmail && <> Questions? Email <a className="font-semibold text-brand underline" href={`mailto:${contactEmail}`}>{contactEmail}</a>.</>}
        {!contactEmail && website && <> Questions? Visit <a className="font-semibold text-brand underline" href={website} target="_blank" rel="noopener noreferrer">their website</a>.</>}
      </p>
    </div>
  )
}

function VenueTab({ venues }: { venues: any[] }) {
  return (
    <div className="page space-y-6">
      {venues.map((v) => (
        <VenueDetails key={v.id} venue={v} />
      ))}
    </div>
  )
}

function EventsTab({ events, tz }: { events: any[]; tz: string }) {
  return (
    <div className="page space-y-6">
      {events.map((e) => {
        const imgs = (e.image_paths ?? []).map((p: string) => publicImage(p)).filter(Boolean) as string[]
        const sameDay = e.ends_at && fmtDate(e.ends_at, tz) === fmtDate(e.starts_at, tz)
        const where = `${e.address ?? ''}`
        return (
          <section key={e.id} className="card min-w-0 space-y-3 overflow-hidden">
            <div>
              <span className="badge">{e.is_online ? 'Online event' : 'In person'}</span>
              <h2 className="mt-2 text-xl font-extrabold">{e.title}</h2>
              <p className="text-slate-600">
                {fmtDate(e.starts_at, tz, { weekday: 'long' })} · {fmtTime(e.starts_at, tz)}
                {e.ends_at && (sameDay ? ` – ${fmtTime(e.ends_at, tz)}` : ` – ${fmtDate(e.ends_at, tz, { weekday: 'long' })} ${fmtTime(e.ends_at, tz)}`)}
              </p>
              {!e.is_online && where && <p className="text-slate-600">{where}</p>}
            </div>
            {e.description && <p className="whitespace-pre-line text-[15px] text-slate-700">{e.description}</p>}
            {!e.is_online && where && (
              <a className="inline-block text-sm font-semibold text-brand underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(where)}`}>
                Get directions
              </a>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              {e.is_online && e.online_url && (
                <a className="btn-primary flex-1" href={e.online_url} target="_blank" rel="noopener noreferrer">Join online ↗</a>
              )}
              {e.signup_url && (
                <a className={`${e.is_online && e.online_url ? 'btn-outline' : 'btn-primary'} flex-1`} href={e.signup_url} target="_blank" rel="noopener noreferrer">Sign up ↗</a>
              )}
            </div>
            {imgs.length > 0 && <EventGallery images={imgs} title={e.title} />}
          </section>
        )
      })}
    </div>
  )
}

// One large image at a time, with arrows, swipe and thumbnails when there are several.
function EventGallery({ images, title }: { images: string[]; title: string }) {
  const [i, setI] = useState(0)
  const [x0, setX0] = useState<number | null>(null)
  const n = images.length
  const go = (d: number) => setI((v) => (v + d + n) % n)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200">
      <div
        className="relative flex w-full items-center justify-center bg-slate-100"
        onTouchStart={(e) => setX0(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (x0 !== null && n > 1) {
            const dx = e.changedTouches[0].clientX - x0
            if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
          }
          setX0(null)
        }}
      >
        <img src={images[i]} alt={i === 0 ? title : `${title}, photo ${i + 1}`} className="max-h-[28rem] w-full object-contain" />
        {n > 1 && (
          <>
            <button type="button" aria-label="Previous photo" onClick={() => go(-1)} className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-xl text-white">‹</button>
            <button type="button" aria-label="Next photo" onClick={() => go(1)} className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-xl text-white">›</button>
            <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{i + 1} / {n}</span>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="flex gap-1.5 overflow-x-auto bg-slate-50 px-3 py-2">
          {images.map((src, k) => (
            <button key={src} type="button" aria-label={`Show photo ${k + 1}`} onClick={() => setI(k)} className={`h-14 w-20 shrink-0 overflow-hidden rounded-md border-2 ${k === i ? 'border-brand' : 'border-transparent opacity-70'}`}>
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function LinksTab({ links }: { links: any[] }) {
  return (
    <div className="page space-y-3">
      {links.map((l) => {
        let host = ''
        try {
          host = new URL(l.url).hostname.replace(/^www\./, '')
        } catch {
          /* ignore */
        }
        return (
          <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer" className="card flex min-h-[64px] items-center gap-3 hover:border-brand">
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{l.title}</span>
              {l.description && <span className="block text-sm text-slate-600">{l.description}</span>}
              {host && <span className="block truncate text-xs text-slate-400">{host}</span>}
            </span>
            <span aria-hidden className="text-xl text-brand">↗</span>
          </a>
        )
      })}
    </div>
  )
}
