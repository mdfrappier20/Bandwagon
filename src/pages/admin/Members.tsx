import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, DEFAULT_TZ } from '../../lib/format'
import { csvStamp, downloadCsv } from '../../lib/csv'
import { Empty, ErrorNote, Spinner, Stat, useAsync } from '../../components/ui'

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-green-100 text-green-800' },
  past_due: { label: 'Payment due', cls: 'bg-amber-100 text-amber-800' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-600' },
  expired: { label: 'Expired', cls: 'bg-slate-100 text-slate-600' },
}

export default function Members() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [q, setQ] = useState('')

  const d = useAsync(async () => {
    const [m, s] = await Promise.all([
      supabase.rpc('list_club_memberships', { p_club: clubId }),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
    ])
    if (m.error) throw m.error
    return { members: (m.data ?? []) as any[], tz: s.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { members, tz } = d.data!
  const active = members.filter((m) => m.status === 'active').length
  const stopping = members.filter((m) => m.status === 'active' && m.cancel_at_period_end).length
  const needle = q.trim().toLowerCase()
  const rows = members.filter((m) => !needle || (m.full_name ?? '').toLowerCase().includes(needle) || (m.email ?? '').toLowerCase().includes(needle))

  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Members</h1>
        {members.length > 0 && (
          <button
            className="btn-outline"
            onClick={() =>
              downloadCsv(`members-${new Date().toISOString().slice(0, 10)}.csv`, [
                ['Name', 'Email', 'Plan', 'Status', 'Joined', 'Renews or ends', 'Set to stop renewing'],
                ...members.map((m) => [m.full_name, m.email, m.plan_name, m.status, csvStamp(m.started_at, tz), csvStamp(m.ends_at, tz), m.cancel_at_period_end ? 'Yes' : 'No']),
              ])
            }
          >
            Export CSV
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Active" value={String(active)} />
        <Stat label="Not renewing" value={String(stopping)} />
        <Stat label="All time" value={String(members.length)} />
      </div>
      {members.length === 0 ? (
        <Empty title="No members yet">When fans join a membership, they appear here.</Empty>
      ) : (
        <>
          <input className="input" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="space-y-2">
            {rows.map((m) => {
              const st = STATUS[m.status] ?? { label: m.status, cls: 'bg-slate-100 text-slate-600' }
              return (
                <div key={m.id} className="card flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{m.full_name || m.email}</p>
                    {m.full_name && <p className="truncate text-sm text-slate-500">{m.email}</p>}
                    <p className="mt-1 text-sm text-slate-600">
                      {m.plan_name} · Joined {fmtDate(m.started_at, tz)}
                    </p>
                    {m.ends_at && (
                      <p className="text-sm text-slate-500">
                        {m.status === 'active' ? (m.cancel_at_period_end ? 'Ends' : 'Renews') : 'Ended'} {fmtDate(m.ends_at, tz)}
                      </p>
                    )}
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>{st.label}</span>
                </div>
              )
            })}
            {rows.length === 0 && <p className="text-sm text-slate-500">No members match that search.</p>}
          </div>
        </>
      )}
    </div>
  )
}
