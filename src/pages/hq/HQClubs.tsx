import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { downloadCsv, formatMoney } from '../../lib/format'
import { Empty, ErrorNote, Spinner, Stat, useAsync } from '../../components/ui'

export const STAGES = ['Signed up', 'Payments connected', 'First game', 'First sale'] as const

export function stageOf(c: any, hasGame: boolean, charges: boolean): (typeof STAGES)[number] {
  if (c.paid_orders > 0) return 'First sale'
  if (hasGame) return 'First game'
  if (charges) return 'Payments connected'
  return 'Signed up'
}

export default function HQClubs() {
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('all')

  const d = useAsync(async () => {
    const [summary, billing, games] = await Promise.all([
      supabase.from('club_revenue_summary').select('*').order('signed_up_at', { ascending: false }),
      supabase.from('club_billing').select('club_id, stripe_charges_enabled'),
      supabase.from('games').select('club_id').limit(5000),
    ])
    if (summary.error) throw summary.error
    const charges = new Set((billing.data ?? []).filter((b: any) => b.stripe_charges_enabled).map((b: any) => b.club_id))
    const withGame = new Set((games.data ?? []).map((g: any) => g.club_id))
    return (summary.data ?? []).map((c: any) => ({ ...c, stage: stageOf(c, withGame.has(c.club_id), charges.has(c.club_id)) }))
  }, [])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="p-4"><ErrorNote error={d.error} /></div>
  const all = d.data!
  const rows = all
    .filter((c: any) => stage === 'all' || c.stage === stage)
    .filter((c: any) => !q || `${c.name} ${c.slug}`.toLowerCase().includes(q.toLowerCase()))

  const gmv = all.reduce((s: number, c: any) => s + Number(c.gross_cents), 0)
  const fees = all.reduce((s: number, c: any) => s + Number(c.net_platform_fee_cents), 0)

  return (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Clubs" value={all.length} />
        <Stat label="Gross sales" value={formatMoney(gmv)} />
        <Stat label="Your fee revenue" value={formatMoney(fees)} sub="net of refunds" />
        <Stat label="Fee waived" value={all.filter((c: any) => c.fee_waived).length} sub="clubs" />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-xs" placeholder="Search clubs" aria-label="Search clubs" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input sm:max-w-[14rem]" aria-label="Onboarding stage" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="all">All stages</option>
          {STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button
          className="btn-outline sm:ml-auto"
          onClick={() =>
            downloadCsv('bandwagon-clubs.csv', [
              ['Club', 'Slug', 'Signed up', 'Stage', 'Fee mode', 'Fee %', 'Fee waived', 'Paid orders', 'Gross $', 'Net fee $', 'Last order'],
              ...rows.map((c: any) => [c.name, c.slug, c.signed_up_at, c.stage, c.fee_mode, (c.platform_fee_bps ?? 0) / 100, c.fee_waived ? 'yes' : 'no', c.paid_orders, (c.gross_cents / 100).toFixed(2), (c.net_platform_fee_cents / 100).toFixed(2), c.last_order_at ?? '']),
            ])
          }
        >
          Export CSV
        </button>
      </div>

      {rows.length === 0 ? (
        <Empty title="No clubs yet">Clubs appear here as soon as someone creates one.</Empty>
      ) : (
        <div className="space-y-2">
          {rows.map((c: any) => (
            <Link key={c.club_id} to={`/hq/clubs/${c.club_id}`} className="card flex flex-wrap items-center gap-3 hover:border-brand">
              <div className="min-w-0 flex-1 basis-52">
                <p className="font-bold">
                  {c.name} {c.status === 'suspended' && <span className="badge bg-red-100 text-red-700">suspended</span>}
                </p>
                <p className="text-sm text-slate-500">Signed up {new Date(c.signed_up_at).toLocaleDateString()} · {c.stage}</p>
              </div>
              <div className="text-sm text-slate-600">
                {c.fee_waived ? <span className="badge bg-green-100 text-green-800">Fee waived</span> : <span className="badge">{(c.platform_fee_bps / 100).toFixed(c.platform_fee_bps % 100 ? 1 : 0)}% · {c.fee_mode === 'pass_on' ? 'fan pays' : 'club absorbs'}</span>}
              </div>
              <div className="text-right">
                <p className="font-extrabold">{formatMoney(Number(c.net_platform_fee_cents))}</p>
                <p className="text-xs text-slate-500">of {formatMoney(Number(c.gross_cents))} sales</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
