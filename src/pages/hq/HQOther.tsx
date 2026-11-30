import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { downloadCsv, formatMoney } from '../../lib/format'
import { Empty, ErrorNote, Spinner, Stat, useAsync } from '../../components/ui'

export function HQAdmins() {
  const d = useAsync(async () => {
    const { data: members, error } = await supabase
      .from('club_members')
      .select('user_id, role, created_at, clubs(id, name)')
      .in('role', ['owner', 'admin'])
      .order('created_at', { ascending: false })
    if (error) throw error
    const ids = [...new Set((members ?? []).map((m: any) => m.user_id))]
    const profiles = ids.length ? (await supabase.from('profiles').select('id, full_name, email').in('id', ids)).data ?? [] : []
    return (members ?? []).map((m: any) => ({ ...m, profile: profiles.find((p: any) => p.id === m.user_id) }))
  }, [])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="p-4"><ErrorNote error={d.error} /></div>
  const rows = d.data!
  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Club admins</h1>
        <button className="btn-outline" onClick={() => downloadCsv('bandwagon-admins.csv', [['Name', 'Email', 'Club', 'Role', 'Joined'], ...rows.map((r: any) => [r.profile?.full_name, r.profile?.email, r.clubs?.name, r.role, r.created_at])])}>Export CSV</button>
      </div>
      {rows.length === 0 ? <Empty title="No club admins yet" /> : (
        <div className="space-y-2">
          {rows.map((r: any) => (
            <div key={`${r.clubs?.id}-${r.user_id}`} className="card flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-bold">{r.profile?.full_name || r.profile?.email}</p>
                <p className="truncate text-sm text-slate-500">{r.profile?.email}</p>
              </div>
              <div className="text-right text-sm">
                {r.clubs && <Link className="font-semibold text-brand" to={`/hq/clubs/${r.clubs.id}`}>{r.clubs.name}</Link>}
                <p className="text-slate-500">{r.role} · joined {new Date(r.created_at).toLocaleDateString()}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function HQRevenue() {
  const d = useAsync(async () => {
    const [ledger, orders, summary] = await Promise.all([
      supabase.from('fee_ledger').select('club_id, amount_cents, entry_type, created_at').limit(20000),
      supabase.from('orders').select('total_cents, refunded_cents, created_at, status, order_type').eq('order_type', 'online').in('status', ['paid', 'partially_refunded', 'refunded']).limit(20000),
      supabase.from('club_revenue_summary').select('club_id, name, gross_cents, net_platform_fee_cents, fee_waived').order('net_platform_fee_cents', { ascending: false }),
    ])
    if (ledger.error) throw ledger.error
    return { ledger: ledger.data ?? [], orders: orders.data ?? [], summary: summary.data ?? [] }
  }, [])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="p-4"><ErrorNote error={d.error} /></div>
  const { ledger, orders, summary } = d.data!

  const month = (iso: string) => iso.slice(0, 7)
  const months = new Map<string, { gmv: number; fees: number; refunds: number; orders: number }>()
  const slot = (k: string) => months.get(k) ?? { gmv: 0, fees: 0, refunds: 0, orders: 0 }
  for (const o of orders as any[]) {
    const m = slot(month(o.created_at))
    m.gmv += o.total_cents - o.refunded_cents
    m.refunds += o.refunded_cents
    m.orders += 1
    months.set(month(o.created_at), m)
  }
  for (const l of ledger as any[]) {
    const m = slot(month(l.created_at))
    m.fees += l.amount_cents
    months.set(month(l.created_at), m)
  }
  const rows = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  const gmv = rows.reduce((s, [, m]) => s + m.gmv, 0)
  const fees = rows.reduce((s, [, m]) => s + m.fees, 0)
  const refunds = rows.reduce((s, [, m]) => s + m.refunds, 0)

  return (
    <div className="space-y-4 p-4">
      <h1 className="h1">Revenue</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Gross sales (GMV)" value={formatMoney(gmv)} sub="online, after refunds" />
        <Stat label="Fee revenue" value={formatMoney(fees)} sub="net of refunded fees" />
        <Stat label="Effective take rate" value={gmv > 0 ? `${((fees / gmv) * 100).toFixed(2)}%` : '—'} sub="lower when fees are waived" />
        <Stat label="Refunded" value={formatMoney(refunds)} />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h2 mb-2">By month</h2>
        {rows.length === 0 ? <p className="text-sm text-slate-500">No sales yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="text-slate-500"><th className="py-1">Month</th><th>Orders</th><th>GMV</th><th>Fees</th><th>Refunds</th></tr></thead>
            <tbody>
              {rows.map(([k, m]) => (
                <tr key={k} className="border-t border-slate-100"><td className="py-2 font-semibold">{k}</td><td>{m.orders}</td><td>{formatMoney(m.gmv)}</td><td>{formatMoney(m.fees)}</td><td>{formatMoney(m.refunds)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card overflow-x-auto">
        <h2 className="h2 mb-2">By club</h2>
        {summary.length === 0 ? <p className="text-sm text-slate-500">No clubs yet.</p> : (
          <table className="w-full text-left text-sm">
            <thead><tr className="text-slate-500"><th className="py-1">Club</th><th>Gross</th><th>Your fees</th></tr></thead>
            <tbody>
              {summary.map((c: any) => (
                <tr key={c.club_id} className="border-t border-slate-100">
                  <td className="py-2"><Link className="font-semibold text-brand" to={`/hq/clubs/${c.club_id}`}>{c.name}</Link>{c.fee_waived && <span className="badge ml-2">waived</span>}</td>
                  <td>{formatMoney(Number(c.gross_cents))}</td><td>{formatMoney(Number(c.net_platform_fee_cents))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
