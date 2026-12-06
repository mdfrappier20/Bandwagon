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
        <Stat label="Active members" value={String(active)} />
        <Stat label="Not renewing" value={String(stopping)} />
        <Stat label="All time members" value={String(members.length)} />
      </div>
      {members.length === 0 ? (
        <Empty title="No members yet">When fans join a membership, they appear here.</Empty>
      ) : (
        <>
          <input className="input" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Member</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Joined</th>
                  <th className="px-3 py-2">Renews / ends</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((m) => {
                  const st = STATUS[m.status] ?? { label: m.status, cls: 'bg-slate-100 text-slate-600' }
                  return (
                    <tr key={m.id}>
                      <td className="max-w-[16rem] px-3 py-2"><span className="block truncate font-medium">{m.full_name || m.email}</span>{m.full_name && <span className="block truncate text-xs text-slate-500">{m.email}</span>}</td>
                      <td className="whitespace-nowrap px-3 py-2">{m.plan_name}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600">{fmtDate(m.started_at, tz)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600">{m.ends_at ? `${m.status === 'active' ? (m.cancel_at_period_end ? 'Ends' : 'Renews') : 'Ended'} ${fmtDate(m.ends_at, tz)}` : '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>{st.label}</span></td>
                    </tr>
                  )
                })}
                {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-slate-500">No members match that search.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
