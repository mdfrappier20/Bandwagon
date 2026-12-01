import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { callFn, supabase, publicImage } from '../../lib/supabase'
import { SOCIALS, parseXPost, safeWebsite, xScreenName } from '../../lib/social'
import { brandVars } from '../../lib/brand'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtMonth, fmtTime } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { SocialIcon } from '../../components/SocialIcon'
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
      .select('*, club_settings(timezone, description, contact_email, website_url, address, refund_policy, social_links, youtube_channel_id, x_posts)')
      .eq('slug', slug)
      .eq('status', 'active')
      .maybeSingle()
    if (error) throw error
    if (!c) return null
    const [{ data: games }, f] = await Promise.all([
      supabase
        .from('games')
        .select('id, title, opponent, opponent_logo_path, venue, starts_at, status, competition, is_home, club_teams(logo_path)')
        .eq('club_id', c.id)
        .neq('status', 'draft')
        .gte('starts_at', new Date(Date.now() - 6 * 3600 * 1000).toISOString())
        .order('starts_at'),
      user ? supabase.from('club_follows').select('club_id').eq('club_id', c.id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    ])
    setFollowing(!!f.data)
    return { club: c, games: games ?? [] }
  }, [slug, user?.id])

  if (club.loading) return <Spinner />
  if (club.error) return <div className="page"><ErrorNote error={club.error} /></div>
  if (!club.data) return <div className="page"><Empty title="Club not found" /></div>

  const { club: c, games } = club.data
  const tz = clubTz(c)
  const settings = Array.isArray(c.club_settings) ? c.club_settings[0] : c.club_settings
  const header = publicImage(c.header_image_path)
  const links: Record<string, string> = (settings?.social_links as Record<string, string>) ?? {}
  const socials = SOCIALS.filter((x) => /^https:\/\//.test(links[x.key] ?? '')).map((x) => ({ ...x, url: links[x.key] }))
  const xName = xScreenName(links.x)
  const xPosts = (Array.isArray(settings?.x_posts) ? settings.x_posts : []).map((u: string) => parseXPost(u)).filter(Boolean) as { handle: string; id: string; url: string }[]
  const website = safeWebsite(settings?.website_url)
  const tabs: [string, string][] = [['tickets', 'Tickets']]
  if (settings?.youtube_channel_id) tabs.push(['watch', 'Watch'])
  if (xPosts.length > 0) tabs.push(['updates', 'Updates'])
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
      <section className="bg-brand text-onbrand">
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
          <nav className="mx-auto flex max-w-5xl gap-1 px-4" aria-label="Club page sections" role="tablist">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setParams(k === 'tickets' ? {} : { tab: k }, { replace: true })}
                className={`min-h-[44px] rounded-t-xl px-4 text-sm font-bold ${tab === k ? 'bg-slate-50 text-ink' : 'hover:bg-white/10'}`}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
      </section>

      {tab === 'watch' && <WatchTab clubId={c.id} channelId={settings?.youtube_channel_id} youtubeUrl={links.youtube} />}
      {tab === 'updates' && xPosts.length > 0 && <UpdatesTab posts={xPosts} screenName={xName} />}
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
    </div>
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
    twttr?: { widgets?: { createTweet: (id: string, el: HTMLElement, opts?: object) => Promise<HTMLElement | undefined> } }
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

/** One embedded X post. If X can't show it (deleted, or blocked), a plain link takes its place. */
function XPost({ id, url }: { id: string; url: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading')
  useEffect(() => {
    let cancelled = false
    const el = box.current
    if (!el) return
    el.innerHTML = ''
    setState('loading')
    loadXWidgets()
      .then(() => window.twttr!.widgets!.createTweet(id, el, { dnt: true, conversation: 'none', align: 'center' }))
      .then((node) => !cancelled && setState(node ? 'ok' : 'failed'))
      .catch(() => !cancelled && setState('failed'))
    return () => {
      cancelled = true
    }
  }, [id])
  return (
    <div>
      <div ref={box} className="flex justify-center" />
      {state === 'loading' && <Spinner label="Loading post…" />}
      {state === 'failed' && (
        <div className="card text-center">
          <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand">View this post on X</a>
        </div>
      )}
    </div>
  )
}

/** The posts a club has chosen to feature, shown with X's own post embeds. */
function UpdatesTab({ posts, screenName }: { posts: { id: string; url: string }[]; screenName: string | null }) {
  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="h2">Latest updates</h2>
        {screenName && <a href={`https://x.com/${screenName}`} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand">Follow @{screenName} on X</a>}
      </div>
      <div className="mx-auto max-w-xl space-y-4">
        {posts.map((p) => <XPost key={p.id} id={p.id} url={p.url} />)}
      </div>
    </div>
  )
}
