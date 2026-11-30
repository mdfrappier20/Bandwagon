import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, publicImage } from '../../lib/supabase'
import { brandVars } from '../../lib/brand'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtMonth, fmtTime } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { Crest, Empty, ErrorNote, Matchup, Spinner, useAsync } from '../../components/ui'

export default function ClubPage() {
  const { slug } = useParams()
  const { user } = useAuth()
  const nav = useNavigate()
  const [following, setFollowing] = useState<boolean | null>(null)

  const club = useAsync(async () => {
    const { data: c, error } = await supabase
      .from('clubs')
      .select('*, club_settings(timezone, description, contact_email, website_url, address, refund_policy)')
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
      user ? supabase.from('club_follows').select('club_id').eq('club_id', c.id).maybeSingle() : Promise.resolve({ data: null }),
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

  async function toggleFollow() {
    if (!user) return nav(`/login?next=/club/${slug}`)
    if (following) {
      await supabase.from('club_follows').delete().eq('club_id', c.id)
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
      <section className="bg-brand text-onbrand" style={header ? { backgroundImage: `linear-gradient(rgb(0 0 0 / .35), rgb(0 0 0 / .55)), url(${header})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-8">
          <Crest path={c.logo_path} name={c.name} size={72} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-extrabold">{c.name}</h1>
            {c.sport && <p className="text-sm opacity-90">{c.sport}</p>}
          </div>
          <button className="btn-accent" onClick={toggleFollow}>{following ? 'Following' : 'Follow'}</button>
        </div>
      </section>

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
                    <div className="w-14 shrink-0 rounded-xl bg-brand py-2 text-center text-onbrand">
                      <p className="text-xs font-semibold uppercase">{fmtDate(g.starts_at, tz, { weekday: undefined, month: 'short' })}</p>
                      <p className="text-xl font-extrabold leading-none">{fmtDate(g.starts_at, tz, { weekday: undefined, month: undefined })}</p>
                    </div>
                    <div className="min-w-0 flex-1">
                      {g.opponent && <div className="mb-1"><Matchup teamPath={g.club_teams?.logo_path ?? c.logo_path} teamName={c.name} oppPath={g.opponent_logo_path} oppName={g.opponent} isHome={g.is_home} size={28} /></div>}
                      <p className="truncate font-bold">{g.title}</p>
                      <p className="truncate text-sm text-slate-500">
                        {fmtTime(g.starts_at, tz)}{g.venue ? ` · ${g.venue}` : ''}{g.competition ? ` · ${g.competition}` : ''}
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
    </div>
  )
}
