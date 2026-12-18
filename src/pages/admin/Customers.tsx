import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, formatMoney, DEFAULT_TZ } from '../../lib/format'
import { csvMoney, csvStamp, downloadCsv } from '../../lib/csv'
import { tagCounts } from '../../lib/customerTags'
import { TagChips, TagModal } from '../../components/CustomerTags'
import { Empty, ErrorNote, Modal, SelectionBar, Spinner, Stat, useAsync } from '../../components/ui'
import { TYPE_LABEL } from './Orders'

type Customer = {
  email: string
  full_name: string | null
  phone: string | null
  source: string | null
  tags: string[]
  orders_count: number
  net_spend_cents: number
  first_seen_at: string | null
  last_order_at: string | null
  is_member: boolean
}

export default function Customers() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [q, setQ] = useState('')
  const [tagFilter, setTagFilter] = useState('all')
  const [who, setWho] = useState('all')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [tagEmails, setTagEmails] = useState<string[] | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [detail, setDetail] = useState<Customer | null>(null)

  const d = useAsync(async () => {
    const all: Customer[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.rpc('club_customers', { p_club: clubId }).range(from, from + 999)
      if (error) throw error
      all.push(...((data ?? []) as Customer[]))
      if ((data ?? []).length < 1000) break
    }
    const s = await supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle()
    return { customers: all, tz: s.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  if (d.loading && !d.data) return <Spinner />
  if (d.error && !d.data) return <div className="page"><ErrorNote error={d.error} /></div>
  const { customers, tz } = d.data!
  const tagMap = Object.fromEntries(customers.filter((c) => c.tags.length).map((c) => [c.email.toLowerCase(), c.tags]))
  const tags = tagCounts(tagMap)
  const needle = q.trim().toLowerCase()
  const rows = customers
    .filter((c) => !needle || c.email.toLowerCase().includes(needle) || (c.full_name ?? '').toLowerCase().includes(needle) || c.tags.some((t) => t.toLowerCase().includes(needle)))
    .filter((c) => tagFilter === 'all' || c.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase()))
    .filter((c) => who === 'all' || (who === 'members' ? c.is_member : who === 'buyers' ? c.orders_count > 0 : c.tags.length === 0))

  const key = (c: Customer) => c.email.toLowerCase()
  const rowKeys = rows.map(key)
  const allOn = rowKeys.length > 0 && rowKeys.every((k) => sel.has(k))
  const picked = customers.filter((c) => sel.has(key(c)))
  const toggle = (k: string) => setSel((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n })
  const toggleAll = () => setSel((p) => { const n = new Set(p); rowKeys.forEach((k) => (allOn ? n.delete(k) : n.add(k))); return n })

  function exportCsv(list: Customer[]) {
    downloadCsv(`customers-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Name', 'Email', 'Phone', 'Tags', 'Orders', 'Net spend', 'Member', 'First seen', 'Last order', 'Source'],
      ...list.map((c) => [
        c.full_name ?? '', c.email, c.phone ?? '', c.tags.join('; '), c.orders_count, csvMoney(c.net_spend_cents),
        c.is_member ? 'Yes' : 'No', csvStamp(c.first_seen_at, tz), csvStamp(c.last_order_at, tz), c.source ?? '',
      ]),
    ])
  }

  const buyers = customers.filter((c) => c.orders_count > 0).length
  const spend = customers.reduce((n, c) => n + c.net_spend_cents, 0)

  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="h1">Customers</h1>
        {customers.length > 0 && (
          <button className="btn-outline" onClick={() => exportCsv(rows.length === customers.length ? customers : rows)}>
            {rows.length === customers.length ? 'Export CSV' : `Export ${rows.length}`}
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="People" value={String(customers.length)} />
        <Stat label="Buyers" value={String(buyers)} />
        <Stat label="Spent" value={formatMoney(spend)} sub="after refunds" />
      </div>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm" role="status">{msg}</p>}
      <TagModal open={tagEmails !== null} onClose={() => setTagEmails(null)} clubId={clubId} emails={tagEmails ?? []} map={tagMap} onDone={(m) => { setMsg(m); d.reload() }} />
      {detail && (
        <CustomerDetail
          clubId={clubId}
          tz={tz}
          c={customers.find((x) => key(x) === key(detail)) ?? detail}
          onClose={() => setDetail(null)}
          onTags={() => { const e = detail.email; setDetail(null); setMsg(null); setTagEmails([e]) }}
        />
      )}
      {customers.length === 0 ? (
        <Empty title="No customers yet">People who buy tickets, join a membership or donate appear here.</Empty>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className="input sm:max-w-xs" placeholder="Search name, email or tag" aria-label="Search customers" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input sm:max-w-[12rem]" aria-label="Customer group" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">Everyone</option>
              <option value="buyers">Have bought</option>
              <option value="members">Current members</option>
              <option value="untagged">No tags yet</option>
            </select>
            {tags.length > 0 && (
              <select className="input sm:max-w-[12rem]" aria-label="Customer tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="all">All tags</option>
                {tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} ({t.count})</option>)}
              </select>
            )}
          </div>
          {sel.size > 0 && (
            <SelectionBar count={sel.size} onClear={() => setSel(new Set())}>
              <button className="btn-outline" onClick={() => exportCsv(picked)}>Export</button>
              <button className="btn-outline" onClick={() => { setMsg(null); setTagEmails(picked.map((c) => c.email)) }}>Tags</button>
            </SelectionBar>
          )}
          <div className="card p-0 sm:hidden">
            <label className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <input type="checkbox" aria-label="Select all customers" checked={allOn} onChange={toggleAll} /> Select all
            </label>
            <ul className="divide-y divide-slate-100">
              {rows.slice(0, 500).map((c) => (
                <li key={key(c)} className="flex items-start gap-3 px-3 py-3" onClick={() => { setMsg(null); setDetail(c) }}>
                  <input type="checkbox" className="mt-1" aria-label={`Select ${c.full_name || c.email}`} checked={sel.has(key(c))} onClick={(e) => e.stopPropagation()} onChange={() => toggle(key(c))} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2"><span className="truncate font-semibold">{c.full_name || c.email}</span>{c.is_member && <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">Member</span>}</p>
                    {c.full_name && <p className="truncate text-xs text-slate-500">{c.email}</p>}
                    <p className="mt-0.5 text-xs text-slate-600">{c.orders_count} order{c.orders_count === 1 ? '' : 's'} · {formatMoney(c.net_spend_cents)}{c.last_order_at ? ` · last ${fmtDate(c.last_order_at, tz)}` : ''}</p>
                    <TagChips tags={c.tags} className="mt-1" />
                  </div>
                </li>
              ))}
              {rows.length === 0 && <li className="px-3 py-4 text-sm text-slate-500">No customers match that.</li>}
            </ul>
          </div>
          <div className="card hidden overflow-x-auto p-0 sm:block">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Select all customers" checked={allOn} onChange={toggleAll} /></th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Tags</th>
                  <th className="px-3 py-2 text-right">Orders</th>
                  <th className="px-3 py-2 text-right">Spent</th>
                  <th className="px-3 py-2">Last order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.slice(0, 500).map((c) => (
                  <tr key={key(c)} className="cursor-pointer hover:bg-slate-50" onClick={() => { setMsg(null); setDetail(c) }}>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${c.full_name || c.email}`} checked={sel.has(key(c))} onChange={() => toggle(key(c))} /></td>
                    <td className="max-w-[16rem] px-3 py-2">
                      <span className="block truncate font-medium">{c.full_name || c.email}{c.is_member && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800">Member</span>}</span>
                      {c.full_name && <span className="block truncate text-xs text-slate-500">{c.email}</span>}
                    </td>
                    <td className="px-3 py-2">{c.tags.length ? <TagChips tags={c.tags} /> : <span className="text-xs text-slate-400">Add tags</span>}</td>
                    <td className="px-3 py-2 text-right">{c.orders_count}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold">{formatMoney(c.net_spend_cents)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{c.last_order_at ? fmtDate(c.last_order_at, tz) : '—'}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-slate-500">No customers match that.</td></tr>}
              </tbody>
            </table>
          </div>
          {rows.length > 500 && <p className="text-xs text-slate-500">Showing the first 500 of {rows.length}. Use search or filters to narrow it, or export the full list.</p>}
        </>
      )}
    </div>
  )
}

const ORDER_STATUS: Record<string, [string, string]> = {
  paid: ['Paid', 'bg-green-100 text-green-800'],
  refunded: ['Refunded', 'bg-red-100 text-red-700'],
  partially_refunded: ['Part refunded', 'bg-amber-100 text-amber-800'],
  cancelled: ['Cancelled', 'bg-slate-200 text-slate-700'],
  pending: ['Pending', 'bg-slate-100 text-slate-600'],
}
const MEMBER_STATUS: Record<string, [string, string]> = {
  active: ['Active', 'bg-green-100 text-green-800'],
  past_due: ['Payment due', 'bg-amber-100 text-amber-800'],
  cancelled: ['Cancelled', 'bg-slate-100 text-slate-600'],
  expired: ['Expired', 'bg-slate-100 text-slate-600'],
}

function CustomerDetail({ clubId, tz, c, onClose, onTags }: { clubId: string; tz: string; c: Customer; onClose: () => void; onTags: () => void }) {
  const email = c.email.toLowerCase()
  const d = useAsync(async () => {
    // _ and % are wildcards in ilike, so escape them and then keep only exact matches.
    const pattern = email.replace(/[\\%_]/g, (m) => `\\${m}`)
    const [o, m] = await Promise.all([
      supabase
        .from('orders')
        .select('id, order_number, buyer_email, created_at, status, order_type, total_cents, refunded_cents, games!orders_game_id_fkey(title), order_items(description, quantity)')
        .eq('club_id', clubId)
        .ilike('buyer_email', pattern)
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.rpc('list_club_memberships', { p_club: clubId }),
    ])
    if (o.error) throw o.error
    if (m.error) throw m.error
    return {
      orders: ((o.data ?? []) as any[]).filter((x) => String(x.buyer_email ?? '').toLowerCase() === email),
      members: ((m.data ?? []) as any[]).filter((x) => String(x.email ?? '').toLowerCase() === email),
    }
  }, [clubId, email])

  return (
    <Modal open onClose={onClose} title={c.full_name || c.email}>
      <div className="space-y-4 text-sm">
        <div className="space-y-1">
          {c.full_name && <p className="text-slate-500">{c.email}</p>}
          {c.phone && <p className="text-slate-500">{c.phone}</p>}
          <p className="text-slate-600">
            {c.orders_count} order{c.orders_count === 1 ? '' : 's'} · {formatMoney(c.net_spend_cents)} spent
            {c.first_seen_at ? ` · customer since ${fmtDate(c.first_seen_at, tz)}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <TagChips tags={c.tags} />
            <button className="font-semibold text-brand underline" onClick={onTags}>{c.tags.length ? 'Edit tags' : 'Add tags'}</button>
          </div>
        </div>
        {d.loading && <Spinner />}
        <ErrorNote error={d.error} />
        {d.data && (
          <>
            <div>
              <h3 className="mb-1 font-bold">Memberships</h3>
              {d.data.members.length === 0 ? (
                <p className="text-slate-500">No memberships.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {d.data.members.map((m: any) => {
                    const [label, cls] = MEMBER_STATUS[m.status] ?? [m.status, 'bg-slate-100 text-slate-600']
                    return (
                      <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{m.plan_name}</span>
                          <span className="block text-xs text-slate-500">Joined {fmtDate(m.started_at, tz)}{m.ends_at ? ` · ${m.status === 'active' ? (m.cancel_at_period_end ? 'Ends' : 'Renews') : 'Ended'} ${fmtDate(m.ends_at, tz)}` : ''}</span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{label}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
            <div>
              <h3 className="mb-1 font-bold">Purchases</h3>
              {d.data.orders.length === 0 ? (
                <p className="text-slate-500">No orders.</p>
              ) : (
                <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {d.data.orders.map((o: any) => {
                    const [label, cls] = ORDER_STATUS[o.status] ?? [String(o.status).replace('_', ' '), 'bg-slate-100 text-slate-600']
                    const items = (o.order_items ?? []).map((i: any) => `${i.quantity}× ${i.description}`).join(', ')
                    return (
                      <li key={o.id}>
                        <Link to={`/admin/orders/${o.id}`} className="flex items-start justify-between gap-3 px-3 py-2 hover:bg-slate-50">
                          <span className="min-w-0">
                            <span className="block font-semibold">#{o.order_number} <span className="font-normal text-slate-500">· {fmtDate(o.created_at, tz)} · {TYPE_LABEL[o.order_type] ?? o.order_type}</span></span>
                            <span className="block truncate text-xs text-slate-600">{[o.games?.title, items].filter(Boolean).join(' — ')}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-bold">{formatMoney(o.total_cents)}</span>
                            {o.refunded_cents > 0 && <span className="block text-xs font-semibold text-red-600">−{formatMoney(o.refunded_cents)}</span>}
                            <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}>{label}</span>
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </>
        )}
        <button className="btn-outline w-full" onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}
