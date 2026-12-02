import { useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { clubTz } from '../../lib/club'
import { fmtDate } from '../../lib/format'
import { Crest, Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'

/** Every membership the signed-in person has, with the controls to stop or resume renewing. */
export default function MyMemberships() {
  const { user } = useAuth()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const list = useAsync(async () => {
    const { data, error } = await supabase
      .from('memberships')
      .select('id, status, ends_at, cancel_at_period_end, created_at, membership_plans(name, ticket_discount_percent, included_season_tickets), clubs(slug, name, logo_path, club_settings(timezone))')
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  }, [user?.id])

  async function manage(id: string, action: 'cancel' | 'resume') {
    if (action === 'cancel' && !window.confirm('Stop renewing this membership? You keep it until the end of the year you have paid for.')) return
    setBusy(id)
    setError(null)
    try {
      await callFn('manage-membership', { membership_id: id, action })
      list.reload()
    } catch (e: any) {
      setError(e.message)
    }
    setBusy(null)
  }

  if (list.loading) return <Spinner />
  if (list.error) return <div className="page"><ErrorNote error={list.error} /></div>
  const rows = (list.data ?? []) as any[]
  const live = (m: any) => m.status === 'active' || m.status === 'past_due'

  return (
    <div className="page max-w-2xl space-y-4">
      <h1 className="h1">Memberships</h1>
      {rows.length === 0 ? (
        <Empty title="You don't have any memberships yet">
          <Link to="/following" className="font-semibold text-brand">Find a club to join</Link>
        </Empty>
      ) : (
        <div className="space-y-3">
          {rows.map((m) => {
            const club = m.clubs
            const plan = m.membership_plans
            const tz = club ? clubTz(club) : 'America/Chicago'
            return (
              <div key={m.id} className="card space-y-3">
                <Link to={`/club/${club?.slug}#memberships`} className="flex min-w-0 items-center gap-3">
                  <Crest path={club?.logo_path} name={club?.name ?? ''} size={48} />
                  <div className="min-w-0">
                    <p className="truncate font-bold">{plan?.name ?? 'Membership'}</p>
                    <p className="truncate text-sm text-slate-500">{club?.name}</p>
                  </div>
                </Link>
                <div className="space-y-1 text-sm">
                  <p className={`font-semibold ${live(m) ? 'text-green-700' : 'text-slate-500'}`}>
                    {m.status === 'active' ? (m.cancel_at_period_end ? 'Active, not renewing' : 'Active') : m.status === 'past_due' ? 'Payment overdue' : 'Ended'}
                  </p>
                  {m.ends_at && (
                    <p className="text-slate-600">
                      {live(m) ? (m.cancel_at_period_end ? 'Ends ' : 'Renews ') : 'Ended '}
                      {fmtDate(m.ends_at, tz)}
                    </p>
                  )}
                  {live(m) && plan?.ticket_discount_percent > 0 && <p className="text-slate-600">{plan.ticket_discount_percent}% off single-game tickets</p>}
                  {live(m) && plan?.included_season_tickets > 0 && <p className="text-slate-600">{plan.included_season_tickets} season ticket{plan.included_season_tickets > 1 ? 's' : ''} in My tickets</p>}
                </div>
                {live(m) && (
                  <button className="btn-outline min-h-[44px] w-full" disabled={busy !== null} onClick={() => manage(m.id, m.cancel_at_period_end ? 'resume' : 'cancel')}>
                    {busy === m.id ? 'Working…' : m.cancel_at_period_end ? 'Keep my membership' : 'Stop renewing'}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      <ErrorNote error={error} />
    </div>
  )
}
