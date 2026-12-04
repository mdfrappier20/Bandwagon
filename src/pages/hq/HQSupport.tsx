import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { downloadCsv } from '../../lib/format'
import { Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'

const CAT: Record<string, string> = { technical: 'Technical', billing: 'Billing', other: 'Other' }
const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'In progress', cls: 'bg-blue-100 text-blue-800' },
  resolved: { label: 'Resolved', cls: 'bg-green-100 text-green-800' },
}
const FILTERS = [
  { id: 'active', label: 'Needs attention' },
  { id: 'all', label: 'All' },
  { id: 'resolved', label: 'Resolved' },
]

export default function HQSupport() {
  const [filter, setFilter] = useState('active')
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const d = useAsync(async () => {
    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, ticket_number, club_id, name, email, category, subject, message, related_order, page_url, status, created_at, resolved_at, clubs(name)')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) throw error
    return data ?? []
  }, [tick])

  async function setStatus(id: string, status: string) {
    setBusy(id)
    setErr(null)
    const { error } = await supabase.rpc('set_support_ticket_status', { p_ticket: id, p_status: status })
    setBusy(null)
    if (error) return setErr(error.message)
    setTick((t) => t + 1)
  }

  if (d.loading && !d.data) return <Spinner />
  if (d.error) return <div className="p-4"><ErrorNote error={d.error} /></div>
  const all: any[] = d.data ?? []
  const count = (s: string) => all.filter((t) => t.status === s).length
  const rows = all.filter((t) => (filter === 'all' ? true : filter === 'resolved' ? t.status === 'resolved' : t.status !== 'resolved'))

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="h1">Support tickets</h1>
          <p className="text-sm text-slate-500">{count('open')} open · {count('in_progress')} in progress · {count('resolved')} resolved</p>
        </div>
        <button className="btn-outline" onClick={() => downloadCsv('bandwagon-support-tickets.csv', [['Ticket', 'Status', 'Category', 'Club', 'Name', 'Email', 'Subject', 'Message', 'Order', 'Created', 'Resolved'], ...all.map((t) => [`BW-${t.ticket_number}`, t.status, t.category, t.clubs?.name, t.name, t.email, t.subject, t.message, t.related_order, t.created_at, t.resolved_at])])}>Export CSV</button>
      </div>

      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${filter === f.id ? 'bg-brand text-white' : 'bg-slate-100 text-slate-700'}`}>{f.label}</button>
        ))}
      </div>
      <ErrorNote error={err} />

      {rows.length === 0 ? <Empty title={filter === 'resolved' ? 'No resolved tickets yet' : 'No tickets need attention'} /> : (
        <ul className="space-y-2">
          {rows.map((t) => {
            const open = openId === t.id
            return (
              <li key={t.id} className="card space-y-2">
                <button className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpenId(open ? null : t.id)}>
                  <div className="min-w-0">
                    <p className="text-xs font-bold tracking-wide text-slate-500">BW-{t.ticket_number} · {CAT[t.category]} · {t.clubs?.name}</p>
                    <p className="truncate font-semibold">{t.subject}</p>
                    <p className="text-xs text-slate-500">{t.name || t.email} · {new Date(t.created_at).toLocaleString()}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${STATUS[t.status]?.cls}`}>{STATUS[t.status]?.label}</span>
                </button>
                {open && (
                  <div className="space-y-3 border-t border-slate-100 pt-3 text-sm">
                    <p className="whitespace-pre-wrap">{t.message}</p>
                    <p className="text-slate-500">
                      <a className="font-semibold text-brand" href={`mailto:${t.email}?subject=${encodeURIComponent(`Re: [BW-${t.ticket_number}] ${t.subject}`)}`}>{t.email}</a>
                      {t.related_order && <> · Order {t.related_order}</>}
                      {' · '}<Link className="font-semibold text-brand" to={`/hq/clubs/${t.club_id}`}>View club</Link>
                    </p>
                    {t.resolved_at && <p className="text-xs text-slate-500">Resolved {new Date(t.resolved_at).toLocaleString()}</p>}
                    <div className="flex flex-wrap gap-2">
                      {t.status !== 'resolved' && <button className="btn-primary" disabled={busy === t.id} onClick={() => setStatus(t.id, 'resolved')}>Mark resolved</button>}
                      {t.status === 'open' && <button className="btn-outline" disabled={busy === t.id} onClick={() => setStatus(t.id, 'in_progress')}>Mark in progress</button>}
                      {t.status !== 'open' && <button className="btn-outline" disabled={busy === t.id} onClick={() => setStatus(t.id, 'open')}>Reopen</button>}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
