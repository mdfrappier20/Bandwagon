import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtTime } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { knownSport, SPORTS } from '../../lib/sports'
import { Crest, Empty, ErrorNote, Matchup, Spinner, useAsync } from '../../components/ui'

export default function Home() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [params, setParams] = useSearchParams()
  const sport = params.get('sport') ?? ''
  const setSport = (v: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (v) n.set('sport', v)
      else n.delete('sport')
      return n
    }, { replace: true })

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
      .select('id, slug, title, opponent, opponent_logo_path, is_home, venue, starts_at, club_teams(logo_path), clubs!inner(slug, name, logo_path, sport, is_public, club_settings(timezone))')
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

  // A club's sport, tidied so "soccer" and "Soccer" are one choice.
  const sportOf = (v: string | null | undefined) => (v ?? '').trim() && (knownSport(v) ?? (v ?? '').trim())
  // Only sports that have a club are offered, listed sports first.
  const sportChoices = Array.from(new Set((clubs.data ?? []).map((c: any) => sportOf(c.sport)).filter(Boolean) as string[])).sort((a, b) => {
    const ia = SPORTS.findIndex((s) => s === a)
    const ib = SPORTS.findIndex((s) => s === b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  const sportMatches = (v: string | null | undefined) => !sport || sportOf(v) === sport

  const needle = q.trim().toLowerCase()
  const visibleClubs = (clubs.data ?? []).filter((c: any) => sportMatches(c.sport) && (!needle || c.name.toLowerCase().includes(needle)))
  const visibleGames = (games.data ?? []).filter(
    (g: any) => sportMatches(g.clubs?.sport) && (!needle || `${g.title} ${g.opponent ?? ''} ${g.clubs?.name ?? ''}`.toLowerCase().includes(needle)),
  )

  return (
    <div>
      <section className="bg-[#0C336A] px-4 pb-8 pt-4 text-white">
        <div className="mx-auto max-w-5xl">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Find your club.<br />Get your tickets.</h1>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              className="input text-ink sm:max-w-md sm:flex-1"
              placeholder="Search clubs and games"
              aria-label="Search clubs and games"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {sportChoices.length > 0 && (
              <select
                aria-label="Filter by sport"
                value={sportChoices.includes(sport) ? sport : ''}
                onChange={(e) => setSport(e.target.value)}
                className="min-h-[44px] w-full cursor-pointer appearance-none rounded-xl border border-white bg-transparent bg-[length:18px] bg-[right_0.75rem_center] bg-no-repeat py-0 pl-4 pr-10 text-base font-semibold text-white focus:outline-none focus:ring-2 focus:ring-white/50 sm:w-52"
                style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 8l5 5 5-5'/%3E%3C/svg%3E\")" }}
              >
                <option value="" className="text-ink">All sports</option>
                {sportChoices.map((s) => <option key={s} value={s} className="text-ink">{s}</option>)}
              </select>
            )}
          </div>
        </div>
      </section>

      <div className="page space-y-8">
        <section>
          <h2 className="h2 mb-3">Upcoming games</h2>
          {games.loading ? <Spinner /> : games.error ? <ErrorNote error={games.error} /> : visibleGames.length === 0 ? (
            <Empty title={sport || needle ? 'No games match' : 'No games on sale yet'}>{sport ? `No ${sport} games are on sale right now. Try another sport, or follow a club to hear first.` : 'Check back soon, or follow a club to hear first.'}</Empty>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visibleGames.map((g: any) => {
                const tz = clubTz(g.clubs)
                return (
                  <Link key={g.id} to={`/fixture/${g.clubs.slug}/${g.slug ?? g.id}`} className="card flex min-w-0 items-center gap-3 hover:border-brand">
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
