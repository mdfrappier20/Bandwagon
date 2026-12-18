import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { callFn, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { centsToDollars, dollarsToCents, fmtDate, fmtTime, formatMoney, DEFAULT_TZ } from '../../lib/format'
import { Empty, ErrorNote, Field, Modal, SelectionBar, Spinner, Stat, useAsync } from '../../components/ui'
import { QR } from '../fan/Wallet'
import { csvMoney, csvStamp, downloadCsv } from '../../lib/csv'
import { useTagMap, tagCounts } from '../../lib/customerTags'
import { TagChips, TagModal } from '../../components/CustomerTags'

export const TYPE_LABEL: Record<string, string> = { online: 'Online', box_office: 'Box office', comp: 'Complimentary' }
export const COMP_REASONS = ['Away', 'Competition', 'Director', 'League', 'Media', 'Player', 'Scout', 'Sponsor', 'Staff', 'Other']

export function OrdersList() {
  const { activeClub } = useAuth()
  const nav = useNavigate()
  const clubId = activeClub!.club_id
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [confirmRefund, setConfirmRefund] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const [refundMsg, setRefundMsg] = useState<string | null>(null)
  const [refundReason, setRefundReason] = useState('')
  const [tagFilter, setTagFilter] = useState('all')
  const [tagOpen, setTagOpen] = useState(false)
  const { map: tagMap, reload: reloadTags } = useTagMap(clubId)

  const d = useAsync(async () => {
    const [orders, settings, names] = await Promise.all([
      supabase
        .from('orders')
        .select('id, order_number, buyer_email, created_at, status, order_type, total_cents, refunded_cents, games!orders_game_id_fkey(title), order_items(description, quantity)')
        .eq('club_id', clubId)
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
      supabase.rpc('order_buyer_names', { p_club: clubId }),
    ])
    if (orders.error) throw orders.error
    const nameOf: Record<string, string> = {}
    for (const r of (names.data ?? []) as any[]) if (r.buyer_name) nameOf[r.order_id] = r.buyer_name
    return { orders: (orders.data ?? []).map((o: any) => ({ ...o, buyer_name: nameOf[o.id] ?? null })), tz: settings.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { orders, tz } = d.data!
  const live = orders.filter((o: any) => o.status !== 'cancelled')
  const revenue = live.reduce((s: number, o: any) => s + o.total_cents - o.refunded_cents, 0)
  const rows = orders
    .filter((o: any) => type === 'all' || o.order_type === type)
    .filter((o: any) => tagFilter === 'all' || (tagMap[String(o.buyer_email ?? '').toLowerCase()] ?? []).some((t) => t.toLowerCase() === tagFilter.toLowerCase()))
    .filter((o: any) => !q || String(o.order_number) === q.replace('#', '') || (o.buyer_email ?? '').toLowerCase().includes(q.toLowerCase()) || (o.buyer_name ?? '').toLowerCase().includes(q.toLowerCase()) || (tagMap[String(o.buyer_email ?? '').toLowerCase()] ?? []).some((t) => t.toLowerCase().includes(q.toLowerCase())))

  async function exportCsv(ids?: string[]) {
    setExporting(true)
    setExportError(null)
    try {
      // Every order, not just the 500 shown on this page.
      const all: any[] = []
      for (let from = 0; ; from += 1000) {
        let query = supabase
          .from('orders')
          .select('order_number, created_at, status, order_type, buyer_email, currency, subtotal_cents, booking_fee_cents, platform_fee_cents, total_cents, refunded_cents, comp_reason, payment_note, games!orders_game_id_fkey(title), order_items(item_type, description, quantity, unit_price_cents)')
          .eq('club_id', clubId)
        if (ids) query = query.in('id', ids)
        const { data, error } = await query.order('created_at', { ascending: false }).range(from, from + 999)
        if (error) throw error
        all.push(...(data ?? []))
        if ((data ?? []).length < 1000) break
      }
      const nm: Record<string, string> = {}
      for (const o of orders as any[]) if (o.buyer_name) nm[o.order_number] = o.buyer_name
      const header = ['Order number', 'Date', 'Type', 'Status', 'Name', 'Email', 'Game', 'Items', 'Currency', 'Subtotal', 'Booking fee', 'Platform fee', 'Total', 'Refunded', 'Comp reason', 'Note', 'Tags']
      const rows = all.map((o) => [
        o.order_number,
        csvStamp(o.created_at, tz),
        TYPE_LABEL[o.order_type] ?? o.order_type,
        o.status.replace('_', ' '),
        nm[o.order_number] ?? '',
        o.buyer_email,
        o.games?.title ?? '',
        (o.order_items ?? []).map((i: any) => `${i.quantity} x ${i.description ?? i.item_type}`).join('; '),
        String(o.currency ?? '').toUpperCase(),
        csvMoney(o.subtotal_cents),
        csvMoney(o.booking_fee_cents),
        csvMoney(o.platform_fee_cents),
        csvMoney(o.total_cents),
        csvMoney(o.refunded_cents),
        o.comp_reason,
        o.payment_note,
        (tagMap[String(o.buyer_email ?? '').toLowerCase()] ?? []).join('; '),
      ])
      downloadCsv(`orders-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows])
    } catch (e: any) {
      setExportError(e.message ?? 'Could not export orders.')
    }
    setExporting(false)
  }

  const rowIds = rows.map((o: any) => o.id as string)
  const allOn = rowIds.length > 0 && rowIds.every((id: string) => sel.has(id))
  const picked = orders.filter((o: any) => sel.has(o.id))
  const refundable = picked.filter((o: any) => o.status !== 'cancelled' && o.status !== 'refunded' && o.total_cents - o.refunded_cents > 0)
  const refundTotal = refundable.reduce((n: number, o: any) => n + o.total_cents - o.refunded_cents, 0)
  const pickedEmails = [...new Set(picked.map((o: any) => String(o.buyer_email ?? '').toLowerCase()).filter(Boolean))] as string[]
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAll = () => setSel((p) => { const n = new Set(p); rowIds.forEach((id: string) => (allOn ? n.delete(id) : n.add(id))); return n })

  async function refundSelected() {
    setRefunding(true)
    let ok = 0
    const failed: string[] = []
    for (const o of refundable) {
      try {
        await callFn('refund-order', { order_id: o.id, amount_cents: o.total_cents - o.refunded_cents, reason: refundReason || 'Bulk refund', void_all: true })
        ok++
      } catch (e: any) {
        failed.push(`#${o.order_number}: ${e.message ?? 'failed'}`)
      }
    }
    setRefunding(false)
    setConfirmRefund(false)
    setRefundReason('')
    setSel(new Set())
    setRefundMsg(`Refunded ${ok} order${ok === 1 ? '' : 's'}.${failed.length ? ` Could not refund: ${failed.join('; ')}` : ''}`)
    d.reload()
  }

  return (
    <div className="page space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="h1">Orders</h1>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center [&>*]:justify-center [&>*]:whitespace-nowrap [&>*]:text-center">
          <button className="btn-outline" onClick={() => exportCsv()} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</button>
          <Link to="/admin/orders/new?type=comp" className="btn-outline">Comp tickets</Link>
          <Link to="/admin/orders/comp-import" className="btn-outline">Import comps</Link>
          <Link to="/admin/orders/new" className="btn-primary">New order</Link>
        </div>
      </div>
      <ErrorNote error={exportError} />
      <TagModal open={tagOpen} onClose={() => setTagOpen(false)} clubId={clubId} emails={pickedEmails} map={tagMap} onDone={(m) => { setRefundMsg(m); reloadTags() }} />
      {refundMsg && <p className="rounded-lg bg-slate-100 p-3 text-sm" role="status">{refundMsg}</p>}
      <Modal open={confirmRefund} onClose={() => !refunding && setConfirmRefund(false)} title="Refund selected orders?">
        <p className="text-sm">This refunds the remaining balance on <b>{refundable.length}</b> order{refundable.length === 1 ? '' : 's'} ({formatMoney(refundTotal)} in total), cancels their tickets, and emails each buyer. Card payments go back through Stripe and Bandwagon's fee is returned. This can't be undone.</p>
        {picked.length > refundable.length && <p className="mt-2 text-sm text-slate-500">{picked.length - refundable.length} selected order{picked.length - refundable.length === 1 ? ' is' : 's are'} already refunded or cancelled and will be skipped.</p>}
        <Field label="Reason (optional)"><input className="input" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} placeholder="e.g. Game postponed" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-outline" onClick={() => setConfirmRefund(false)} disabled={refunding}>Cancel</button>
          <button className="btn-primary" onClick={refundSelected} disabled={refunding}>{refunding ? 'Refunding…' : `Refund ${formatMoney(refundTotal)}`}</button>
        </div>
      </Modal>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Revenue" value={formatMoney(revenue)} sub="after refunds" />
        <Stat label="Orders" value={live.length} />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input sm:max-w-xs" placeholder="Search name, email, tag or order number" aria-label="Search orders" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input sm:max-w-[12rem]" aria-label="Order type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All types</option>
          {Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {tagCounts(tagMap).length > 0 && (
          <select className="input sm:max-w-[12rem]" aria-label="Customer tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
            <option value="all">All tags</option>
            {tagCounts(tagMap).map((t) => <option key={t.tag} value={t.tag}>{t.tag}</option>)}
          </select>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty title="No orders yet" />
      ) : (
        <>
          {sel.size > 0 && (
            <SelectionBar count={sel.size} onClear={() => setSel(new Set())}>
              <button className="btn-outline" onClick={() => exportCsv([...sel])} disabled={exporting}>Export</button>
              <button className="btn-outline" onClick={() => { setRefundMsg(null); setTagOpen(true) }} disabled={pickedEmails.length === 0}>Tags</button>
              <button className="btn-outline text-red-700" onClick={() => { setRefundMsg(null); setConfirmRefund(true) }} disabled={refundable.length === 0}>Refund</button>
            </SelectionBar>
          )}
          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[58rem] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Select all orders" checked={allOn} onChange={toggleAll} /></th>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Purchaser</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Game</th>
                  <th className="px-3 py-2">Items</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((o: any) => (
                  <tr key={o.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/admin/orders/${o.id}`)}>
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select order ${o.order_number}`} checked={sel.has(o.id)} onChange={() => toggle(o.id)} /></td>
                    <td className="whitespace-nowrap px-3 py-2 font-bold"><Link to={`/admin/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">#{o.order_number}</Link></td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">{fmtDate(o.created_at, tz)}<span className="block text-xs text-slate-400">{fmtTime(o.created_at, tz)}</span></td>
                    <td className="max-w-[14rem] px-3 py-2"><span className="block truncate font-medium">{o.buyer_name ?? '—'}</span><span className="block truncate text-xs text-slate-500">{o.buyer_email ?? ''}</span><TagChips tags={tagMap[String(o.buyer_email ?? '').toLowerCase()]} className="mt-1" /></td>
                    <td className="whitespace-nowrap px-3 py-2">{TYPE_LABEL[o.order_type] ?? o.order_type}</td>
                    <td className="max-w-[12rem] truncate px-3 py-2">{o.games?.title ?? '—'}</td>
                    <td className="max-w-[16rem] truncate px-3 py-2 text-slate-600">{itemsText(o)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-bold">{formatMoney(o.total_cents)}{o.refunded_cents > 0 && <span className="block text-xs font-semibold text-red-600">−{formatMoney(o.refunded_cents)}</span>}</td>
                    <td className="whitespace-nowrap px-3 py-2"><StatusBadge status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

function itemsText(o: any) {
  return (o.order_items ?? []).map((i: any) => `${i.quantity}× ${i.description}`).join(', ')
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    paid: ['Paid', 'bg-green-100 text-green-800'],
    refunded: ['Refunded', 'bg-red-100 text-red-700'],
    partially_refunded: ['Part refunded', 'bg-amber-100 text-amber-800'],
    cancelled: ['Cancelled', 'bg-slate-200 text-slate-700'],
    pending: ['Pending', 'bg-slate-100 text-slate-600'],
  }
  const [label, cls] = map[status] ?? [status.replace('_', ' '), 'bg-slate-100 text-slate-600']
  return <span className={`badge ${cls}`}>{label}</span>
}

export function OrderDetail() {
  const { id } = useParams()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [voidIds, setVoidIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qrTicket, setQrTicket] = useState<any>(null)
  const [cancelMember, setCancelMember] = useState(true)
  const { activeClub: detailClub } = useAuth()
  const { map: detailTags, reload: reloadDetailTags } = useTagMap(detailClub!.club_id)
  const [tagOpen, setTagOpen] = useState(false)

  const d = useAsync(async () => {
    const [o, t, r] = await Promise.all([
      supabase.from('orders').select('*, games!orders_game_id_fkey(title, starts_at), order_items(*)').eq('id', id).maybeSingle(),
      supabase.from('tickets').select('id, qr_token, status, holder_name, holder_email, ticket_products(name), games(title)').eq('order_id', id).order('created_at'),
      supabase.from('refunds').select('*').eq('order_id', id).order('created_at'),
    ])
    if (o.error) throw o.error
    return { order: o.data, tickets: t.data ?? [], refunds: r.data ?? [] }
  }, [id])

  useEffect(() => {
    if (d.data?.order) setAmount(centsToDollars(d.data.order.total_cents - d.data.order.refunded_cents))
  }, [d.data?.order?.id, d.data?.order?.refunded_cents])

  if (d.loading) return <Spinner />
  if (d.error || !d.data?.order) return <div className="page"><ErrorNote error={d.error ?? 'Order not found'} /></div>
  const { order, tickets, refunds } = d.data
  const remaining = order.total_cents - order.refunded_cents
  const isMembership = order.order_items.some((i: any) => i.item_type === 'membership')
  const isSeason = order.order_items.some((i: any) => i.item_type === 'season_pass')

  async function cancelComp() {
    const what = isSeason ? 'This cancels every ticket on this complimentary season ticket, including games added later.' : 'This cancels every ticket on this complimentary order.'
    if (!confirm(`${what} It can't be undone. Continue?`)) return
    setBusy(true)
    setError(null)
    try {
      await callFn('create-manual-order', { club_id: order.club_id, cancel_order_id: order.id })
      d.reload?.()
    } catch (err: any) {
      setError(err.message)
    }
    setBusy(false)
  }

  async function refund(e: FormEvent) {
    e.preventDefault()
    const cents = dollarsToCents(amount)
    if (cents <= 0 || cents > remaining) return setError(`Enter an amount up to ${formatMoney(remaining)}.`)
    if (!confirm(`Refund ${formatMoney(cents)}${voidIds.length ? ` and cancel ${voidIds.length} ticket(s)` : ''}? This can't be undone.`)) return
    setBusy(true)
    setError(null)
    try {
      await callFn('refund-order', { order_id: order.id, amount_cents: cents, reason, void_ticket_ids: voidIds, void_all: cents === remaining, cancel_membership: isMembership && cancelMember })
      setVoidIds([])
      d.reload()
    } catch (err: any) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <div className="page max-w-2xl space-y-4">
      <Link to="/admin/orders" className="text-sm font-semibold text-brand">← Orders</Link>
      <h1 className="h1">Order #{order.order_number}</h1>

      <div className="card space-y-1 text-sm">
        <p><span className="text-slate-500">Type</span> <strong>{TYPE_LABEL[order.order_type]}</strong> · <span className="badge">{order.status.replace('_', ' ')}</span></p>
        {order.games?.title ? (
          <p><span className="text-slate-500">Game</span> <strong>{order.games.title}</strong></p>
        ) : (
          <p><span className="text-slate-500">Item</span> <strong>{isMembership ? 'Membership' : isSeason ? 'Season ticket' : 'Order'}</strong></p>
        )}
        <p><span className="text-slate-500">Customer</span> <strong>{order.buyer_email ?? '—'}</strong></p>
        {order.buyer_email && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500">Tags</span>
            <TagChips tags={detailTags[order.buyer_email.toLowerCase()]} />
            <button className="text-sm font-semibold text-brand underline" onClick={() => setTagOpen(true)}>{(detailTags[order.buyer_email.toLowerCase()] ?? []).length ? 'Edit' : 'Add tags'}</button>
            <TagModal open={tagOpen} onClose={() => setTagOpen(false)} clubId={detailClub!.club_id} emails={[order.buyer_email]} map={detailTags} onDone={() => reloadDetailTags()} />
          </div>
        )}
        {order.comp_reason && <p><span className="text-slate-500">Comp reason</span> <strong>{order.comp_reason}</strong></p>}
        {order.payment_note && <p><span className="text-slate-500">Payment note</span> <strong>{order.payment_note}</strong></p>}
        <ul className="divide-y divide-slate-100 pt-2">
          {order.order_items.map((i: any) => (
            <li key={i.id} className="flex justify-between py-1.5"><span>{i.quantity} × {i.description}</span><span>{formatMoney(i.quantity * i.unit_price_cents)}</span></li>
          ))}
          {order.booking_fee_cents > 0 && <li className="flex justify-between py-1.5"><span>Booking fee</span><span>{formatMoney(order.booking_fee_cents)}</span></li>}
          <li className="flex justify-between pt-2 font-extrabold"><span>Total</span><span>{formatMoney(order.total_cents)}</span></li>
          {order.refunded_cents > 0 && <li className="flex justify-between pt-1 text-red-700"><span>Refunded</span><span>−{formatMoney(order.refunded_cents)}</span></li>}
        </ul>
        {order.order_type === 'online' && (
          <p className="pt-2 text-xs text-slate-500">
            Bandwagon fee on this order: {order.fee_waived_applied ? 'waived' : formatMoney(order.platform_fee_cents)} ({order.fee_mode_applied === 'pass_on' ? 'paid by the fan' : 'absorbed by the club'})
          </p>
        )}
      </div>

      {order.order_type === 'comp' && order.status === 'paid' && (
        <section className="card space-y-2">
          <h2 className="h2">Cancel complimentary tickets</h2>
          <p className="text-sm text-slate-500">Issued by mistake? This voids every ticket on this order{isSeason ? ' and stops new games being added to it' : ''}.</p>
          <ErrorNote error={error} />
          <button className="btn-outline" onClick={cancelComp} disabled={busy}>{busy ? 'Cancelling…' : 'Cancel these tickets'}</button>
        </section>
      )}

      {tickets.length > 0 && <section className="card space-y-2">
        <h2 className="h2">Tickets</h2>
        {tickets.map((t: any) => (
          <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2">
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              {remaining > 0 && t.status !== 'void' && (
                <input type="checkbox" className="h-5 w-5" checked={voidIds.includes(t.id)} onChange={(e) => setVoidIds((l) => (e.target.checked ? [...l, t.id] : l.filter((x) => x !== t.id)))} aria-label={`Cancel ${t.ticket_products?.name ?? t.games?.title ?? ''} ticket`} />
              )}
              <span>
                <strong>{t.ticket_products?.name ?? t.games?.title ?? 'Ticket'}</strong>
                {t.holder_name && <span className="text-slate-500"> · {t.holder_name}</span>}
                <span className="badge ml-2">{t.status}</span>
              </span>
            </label>
            {t.status === 'valid' && <button className="btn-outline min-h-[40px] px-3" onClick={() => setQrTicket(t)}>QR</button>}
          </div>
        ))}
      </section>}

      {remaining > 0 && (
        <form onSubmit={refund} className="card space-y-3">
          <h2 className="h2">Refund</h2>
          <p className="text-sm text-slate-500">
            {order.order_type === 'online' ? "Refunds go back to the fan's card. Bandwagon's fee is refunded in proportion." : 'This records the refund and cancels tickets; return any cash or card payment yourself.'} Tick tickets above to cancel them.
          </p>
          {isMembership && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={cancelMember} onChange={(e) => setCancelMember(e.target.checked)} />
              Also end this membership now (no more renewals, no member discount)
            </label>
          )}
          {isSeason && <p className="text-sm text-slate-500">A full refund cancels every ticket on this season ticket, including games added later. For a partial refund, tick the tickets to cancel.</p>}
          <Field label="Amount ($)"><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <ErrorNote error={error} />
          <button className="btn-danger" disabled={busy}>{busy ? 'Refunding…' : 'Issue refund'}</button>
        </form>
      )}

      {refunds.length > 0 && (
        <section className="card text-sm">
          <h2 className="h2 mb-2">Refund history</h2>
          {refunds.map((r: any) => (
            <p key={r.id}>{new Date(r.created_at).toLocaleString()} · {formatMoney(r.amount_cents)}{r.platform_fee_refunded_cents > 0 ? ` (fee returned ${formatMoney(r.platform_fee_refunded_cents)})` : ''}{r.reason ? ` · ${r.reason}` : ''}</p>
          ))}
        </section>
      )}

      <Modal open={!!qrTicket} onClose={() => setQrTicket(null)} title={qrTicket?.ticket_products?.name}>
        {qrTicket && (
          <div className="flex flex-col items-center gap-3">
            <QR value={qrTicket.qr_token} size={260} />
            <p className="text-sm text-slate-500">{qrTicket.holder_name ?? 'Ticket'}</p>
            <button className="btn-outline" onClick={() => setQrTicket(null)}>Close</button>
          </div>
        )}
      </Modal>
    </div>
  )
}

export function NewOrder() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [gameId, setGameId] = useState('')
  const [qty, setQty] = useState<Record<string, number>>({})
  const [type, setType] = useState<'box_office' | 'comp'>(params.get('type') === 'comp' ? 'comp' : 'box_office')
  const [kind, setKind] = useState<'game' | 'season'>('game')
  const [passId, setPassId] = useState('')
  const [reason, setReason] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('Cash')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const games = useAsync(async () => {
    const { data } = await supabase
      .from('games')
      .select('id, title, starts_at')
      .eq('club_id', clubId)
      .neq('status', 'cancelled')
      .gte('starts_at', new Date(Date.now() - 24 * 3600e3).toISOString())
      .order('starts_at')
    return data ?? []
  }, [clubId])

  const passes = useAsync(async () => {
    const { data } = await supabase.from('season_passes').select('id, name').eq('club_id', clubId).eq('active', true).order('name')
    return data ?? []
  }, [clubId])

  const products = useAsync(async () => {
    if (!gameId) return []
    const { data } = await supabase.from('ticket_products').select('id, name, price_cents, quantity, sold_count').eq('game_id', gameId).eq('active', true).order('sort_order')
    return data ?? []
  }, [gameId])

  const lines = (products.data ?? []).filter((p: any) => (qty[p.id] ?? 0) > 0)
  const total = type === 'comp' ? 0 : lines.reduce((s: number, p: any) => s + qty[p.id] * p.price_cents, 0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const season = type === 'comp' && kind === 'season'
    if (season) {
      if (!passId) return setError('Choose a season ticket.')
    } else if (!gameId || lines.length === 0) return setError('Choose a game and at least one ticket.')
    if (type === 'comp' && !reason) return setError('Complimentary tickets need a reason.')
    if (season && !email) return setError('Add the ticket holder’s email so the season ticket reaches them.')
    setBusy(true)
    try {
      const { order_id } = await callFn<{ order_id: string }>('create-manual-order', {
        club_id: clubId,
        game_id: season ? undefined : gameId,
        season_pass_id: season ? passId : undefined,
        order_type: type,
        comp_reason: type === 'comp' ? reason : undefined,
        payment_note: type === 'box_office' ? note : undefined,
        holder_name: name || undefined,
        holder_email: email || undefined,
        lines: season ? undefined : lines.map((p: any) => ({ product_id: p.id, qty: qty[p.id] })),
      })
      nav(`/admin/orders/${order_id}`, { replace: true })
    } catch (err: any) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="page max-w-xl space-y-4">
      <Link to="/admin/orders" className="text-sm font-semibold text-brand">← Orders</Link>
      <h1 className="h1">{type === 'comp' ? 'Comp tickets' : 'New order'}</h1>
      {type === 'comp' && <Link to="/admin/orders/comp-import" className="inline-block text-sm font-semibold text-brand underline">Comping lots of people? Import a CSV</Link>}
      {type === 'comp' && (
        <div className="flex gap-2">
          <button type="button" className={kind === 'game' ? 'btn-primary' : 'btn-outline'} onClick={() => setKind('game')}>Single game</button>
          <button type="button" className={kind === 'season' ? 'btn-primary' : 'btn-outline'} onClick={() => setKind('season')}>Season ticket</button>
        </div>
      )}
      {type === 'comp' && kind === 'season' ? (
        <div className="card space-y-4">
          <Field label="Season ticket" hint="Includes every game currently on sale, and new games are added automatically as they go on sale.">
            <select className="input" value={passId} onChange={(e) => setPassId(e.target.value)}>
              <option value="">Choose a season ticket…</option>
              {(passes.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          {passes.data && passes.data.length === 0 && <p className="text-sm text-slate-500">You don't have any season tickets set up yet. Add one in Settings → Season tickets.</p>}
        </div>
      ) : (
      <div className="card space-y-4">
        <Field label="Game">
          <select className="input" value={gameId} onChange={(e) => { setGameId(e.target.value); setQty({}) }}>
            <option value="">Choose a game…</option>
            {(games.data ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.title} · {new Date(g.starts_at).toLocaleDateString()}</option>)}
          </select>
        </Field>
        {(products.data ?? []).map((p: any) => (
          <div key={p.id} className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{p.name}</p>
              <p className="text-sm text-slate-500">{formatMoney(p.price_cents)}{p.quantity != null ? ` · ${Math.max(p.quantity - p.sold_count, 0)} left` : ''}</p>
            </div>
            <input className="input w-20 text-center" type="number" min={0} aria-label={`${p.name} quantity`} value={qty[p.id] ?? 0} onChange={(e) => setQty((q) => ({ ...q, [p.id]: Math.max(0, parseInt(e.target.value || '0', 10)) }))} />
          </div>
        ))}
      </div>
      )}

      <div className="card space-y-4">
        <div className="flex gap-2">
          <button type="button" className={type === 'box_office' ? 'btn-primary' : 'btn-outline'} onClick={() => { setType('box_office'); setKind('game') }}>Box office sale</button>
          <button type="button" className={type === 'comp' ? 'btn-primary' : 'btn-outline'} onClick={() => setType('comp')}>Complimentary</button>
        </div>
        {type === 'comp' ? (
          <Field label="Reason (required)" hint="Complimentary tickets are $0 and carry no Bandwagon fee.">
            <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Choose a reason…</option>
              {COMP_REASONS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
        ) : (
          <Field label="Payment taken" hint="For your records. Card payments at the gate aren't processed by Bandwagon yet.">
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        <Field label="Ticket holder name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={type === 'comp' && kind === 'season' ? 'Ticket holder email (required)' : 'Ticket holder email (optional)'} hint="If they have a Bandwagon account, the tickets appear in their wallet.">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <p className="text-lg font-extrabold">Total {formatMoney(total)}</p>
        <ErrorNote error={error} />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating…' : 'Create order'}</button>
      </div>
    </form>
  )
}
