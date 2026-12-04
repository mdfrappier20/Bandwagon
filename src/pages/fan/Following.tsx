import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtTime } from '../../lib/format'
import { Crest, Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'

/** Every club the signed-in person follows, with its next game on sale. */
export default function Following() {
  const { user } = useAuth()
  const [busyId, setBusyId] = useState<string | null>(null)

  const list = useAsync(async () => {
    const { data: follows, error } = await supabase
      .from('club_follows')
      .select('club_id, clubs(id, slug, name, logo_path, sport, status, is_public)')
      .eq('user_id', user!.id)
    if (error) throw error
    const clubs = (follows ?? []).map((f: any) => f.clubs).filter((c: any) => c && c.status === 'active' && c.is_public !== false)
    clubs.sort((a: any, b: any) => a.name.localeCompare(b.name))
    if (clubs.length === 0) return { clubs: [], next: {} as Record<string, any> }
    const { data: games, error: gErr } = await supabase
      .from('games')
      .select('id, slug, club_id, title, starts_at, clubs(slug, club_settings(timezone))')
      .in('club_id', clubs.map((c: any) => c.id))
      .eq('status', 'on_sale')
      .gte('starts_at', new Date().toISOString())
      .order('starts_at')
    if (gErr) throw gErr
    const next: Record<string, any> = {}
    for (const g of games ?? []) if (!next[g.club_id]) next[g.club_id] = g
    return { clubs, next }
  }, [user?.id])

  async function unfollow(clubId: string) {
    setBusyId(clubId)
    await supabase.from('club_follows').delete().eq('club_id', clubId).eq('user_id', user!.id)
    setBusyId(null)
    list.reload()
  }

  return (
    <div className="page space-y-4">
      <h1 className="h1">Following</h1>
      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorNote error="We couldn't load your clubs. Please try again." />
      ) : list.data!.clubs.length === 0 ? (
        <Empty title="You're not following any clubs yet">
          <Link to="/explore#clubs" className="font-semibold text-brand">Find a club to follow</Link>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {list.data!.clubs.map((c: any) => {
            const g = list.data!.next[c.id]
            const tz = g ? clubTz(g.clubs) : undefined
            return (
              <div key={c.id} className="card flex min-w-0 flex-col gap-3">
                <Link to={`/club/${c.slug}`} className="flex min-w-0 items-center gap-3">
                  <Crest path={c.logo_path} name={c.name} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{c.name}</p>
                    {c.sport && <p className="text-sm text-slate-500">{c.sport}</p>}
                  </div>
                </Link>
                {g ? (
                  <Link to={`/fixture/${c.slug}/${g.slug ?? g.id}`} className="rounded-xl bg-slate-50 p-3 text-sm hover:bg-slate-100">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Next game</span>
                    <span className="block truncate font-bold">{g.title}</span>
                    <span className="font-semibold text-brand">{fmtDate(g.starts_at, tz)} · {fmtTime(g.starts_at, tz)}</span>
                  </Link>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">No games on sale right now.</p>
                )}
                <div className="flex items-center justify-between gap-3">
                  <Link to={`/club/${c.slug}`} className="btn-primary min-h-[40px] px-3">View club</Link>
                  <button className="min-h-[40px] text-sm font-semibold text-slate-500 hover:text-red-600" disabled={busyId === c.id} onClick={() => unfollow(c.id)}>
                    {busyId === c.id ? 'Removing…' : 'Unfollow'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
