import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtTime } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { Crest, Empty, ErrorNote, Matchup, Spinner, useAsync } from '../../components/ui'

export default function Home() {
  const { user } = useAuth()
  const [q, setQ] = useState('')

  const clubs = useAsync(async () => {
    const { data, error } = await supabase
      .from('clubs')
      .select('id, slug, name, logo_path, primary_color, sport')
      .eq('status', 'active')
      .eq('is_public', true)
      .order('name')
    if (error) throw error
    return data ?? []
  }, [])

  const games = useAsync(async () => {
    const { data, error } = await supabase
      .from('games')
      .select('id, title, opponent, opponent_logo_path, is_home, venue, starts_at, club_teams(logo_path), clubs!inner(slug, name, logo_path, is_public, club_settings(timezone))')
      .eq('clubs.is_public', true)
      .eq('status', 'on_sale')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at')
      .limit(20)
    if (error) throw error
    return data ?? []
  }, [])

  // Support links like /explore#clubs once the lists have loaded.
  const { hash } = useLocation()
  useEffect(() => {
    if (!hash || clubs.loading) return
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, clubs.loading])

  const needle = q.trim().toLowerCase()
  const visibleClubs = (clubs.data ?? []).filter((c: any) => !needle || c.name.toLowerCase().includes(needle))
  const visibleGames = (games.data ?? []).filter(
    (g: any) => !needle || `${g.title} ${g.opponent ?? ''} ${g.clubs?.name ?? ''}`.toLowerCase().includes(needle),
  )

  return (
    <div>
      <section className="bg-[#0C336A] px-4 pb-8 pt-4 text-white">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Find your club.<br />Get your tickets.</h1>
          <input
            className="input mt-4 max-w-md text-ink"
            placeholder="Search clubs and games"
            aria-label="Search clubs and games"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </section>

      <div className="page space-y-8">
        <section>
          <h2 className="h2 mb-3">Upcoming games</h2>
          {games.loading ? <Spinner /> : games.error ? <ErrorNote error={games.error} /> : visibleGames.length === 0 ? (
            <Empty title="No games on sale yet">Check back soon, or follow a club to hear first.</Empty>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visibleGames.map((g: any) => {
                const tz = clubTz(g.clubs)
                return (
                  <Link key={g.id} to={`/fixture/${g.clubs.slug}/${g.id}`} className="card flex min-w-0 items-center gap-3 hover:border-brand">
                    {g.opponent ? (
                      <Matchup stack teamPath={g.club_teams?.logo_path ?? g.clubs.logo_path} teamName={g.clubs.name} oppPath={g.opponent_logo_path} oppName={g.opponent} isHome={g.is_home} size={44} />
                    ) : (
                      <Crest path={g.clubs.logo_path} name={g.clubs.name} size={44} />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 font-bold sm:truncate">{g.title}</p>
                      <p className="truncate text-sm text-slate-500">{g.clubs.name}{g.venue ? ` · ${g.venue}` : ''}</p>
                      <p className="text-sm font-semibold text-brand">{fmtDate(g.starts_at, tz)} · {fmtTime(g.starts_at, tz)}</p>
                    </div>
                    <span className="btn-primary min-h-[40px] shrink-0 px-3">Tickets</span>
                  </Link>
                )
              })}
            </div>
          )}
        </section>

        <section id="clubs" className="scroll-mt-4">
          <h2 className="h2 mb-3">Clubs</h2>
          {clubs.loading ? <Spinner /> : clubs.error ? <ErrorNote error={clubs.error} /> : visibleClubs.length === 0 ? (
            <Empty title="No clubs found" />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {visibleClubs.map((c: any) => (
                <Link key={c.id} to={`/club/${c.slug}`} className="card flex flex-col items-center gap-2 py-5 text-center hover:border-brand">
                  <Crest path={c.logo_path} name={c.name} size={56} />
                  <span className="font-bold leading-tight">{c.name}</span>
                  {c.sport && <span className="badge">{c.sport}</span>}
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <p className="font-bold">Run a club?</p>
            <p className="text-sm text-slate-500">Sell tickets, scan at the gate and keep your fans in one place.</p>
          </div>
          <Link to={user ? '/create-club' : '/signup?next=/create-club'} className="btn-primary">Create your club</Link>
        </section>
      </div>
    </div>
  )
}
