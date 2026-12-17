import { useState } from 'react'
import { callFn, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, formatMoney, DEFAULT_TZ } from '../../lib/format'
import { csvStamp, downloadCsv } from '../../lib/csv'
import { useTagMap, tagCounts } from '../../lib/customerTags'
import { TagChips, TagModal } from '../../components/CustomerTags'
import { Empty, ErrorNote, Field, Modal, SelectionBar, Spinner, Stat, useAsync } from '../../components/ui'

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
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState<any>(null)
  const [detailBusy, setDetailBusy] = useState(false)
  const [detailErr, setDetailErr] = useState<string | null>(null)
  const [tagEmails, setTagEmails] = useState<string[] | null>(null)
  const [tagFilter, setTagFilter] = useState('all')
  const { map: tagMap, reload: reloadTags } = useTagMap(clubId)
  const tagsOf = (m: any) => tagMap[String(m.email ?? '').toLowerCase()] ?? []

  const d = useAsync(async () => {
    const [m, s, lo] = await Promise.all([
      supabase.rpc('list_club_memberships', { p_club: clubId }),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
      supabase.rpc('membership_latest_orders', { p_club: clubId }),
    ])
    if (m.error) throw m.error
    const latest: Record<string, { order_id: string; remaining_cents: number }> = {}
    for (const r of (lo.data ?? []) as any[]) latest[r.membership_id] = r
    return { members: ((m.data ?? []) as any[]).map((x) => ({ ...x, latest: latest[x.id] ?? null })), tz: s.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  if (d.loading) return <Spinner />
  if (d.error) return <div className="page"><ErrorNote error={d.error} /></div>
  const { members, tz } = d.data!
  const active = members.filter((m) => m.status === 'active').length
  const stopping = members.filter((m) => m.status === 'active' && m.cancel_at_period_end).length
  const needle = q.trim().toLowerCase()
  const rows = members
    .filter((m) => !needle || (m.full_name ?? '').toLowerCase().includes(needle) || (m.email ?? '').toLowerCase().includes(needle) || tagsOf(m).some((t) => t.toLowerCase().includes(needle)))
    .filter((m) => tagFilter === 'all' || tagsOf(m).some((t) => t.toLowerCase() === tagFilter.toLowerCase()))

  const rowIds = rows.map((m) => m.id as string)
  const allOn = rowIds.length > 0 && rowIds.every((id) => sel.has(id))
  const picked = members.filter((m) => sel.has(m.id))
  const refundable = picked.filter((m) => m.latest)
  const refundTotal = refundable.reduce((n, m) => n + m.latest.remaining_cents, 0)
  const toggle = (id: string) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAll = () => setSel((p) => { const n = new Set(p); rowIds.forEach((id) => (allOn ? n.delete(id) : n.add(id))); return n })

  function exportCsv(list: any[]) {
    downloadCsv(`members-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Name', 'Email', 'Plan', 'Status', 'Joined', 'Renews or ends', 'Set to stop renewing', 'Tags'],
      ...list.map((m) => [m.full_name, m.email, m.plan_name, m.status, csvStamp(m.started_at, tz), csvStamp(m.ends_at, tz), m.cancel_at_period_end ? 'Yes' : 'No', tagsOf(m).join('; ')]),
    ])
  }

  async function changeRenewal(m: any, action: 'cancel' | 'resume') {
    setDetailBusy(true)
    setDetailErr(null)
    try {
      await callFn('manage-membership', { membership_id: m.id, action })
      setDetail(null)
      setMsg(action === 'cancel' ? `${m.full_name || m.email} will not renew. They keep their membership until it ends.` : `${m.full_name || m.email} will renew again.`)
      d.reload()
    } catch (e: any) {
      setDetailErr(e.message ?? 'Could not update this membership.')
    }
    setDetailBusy(false)
  }

  async function run(kind: 'refund') {
    setBusy(true)
    let ok = 0
    const failed: string[] = []
    for (const m of refundable) {
      try {
        await callFn('refund-order', { order_id: m.latest.order_id, amount_cents: m.latest.remaining_cents, reason: reason || 'Membership refund', void_all: true, cancel_membership: true })
        ok++
      } catch (e: any) {
        failed.push(`${m.full_name || m.email}: ${e.message ?? 'failed'}`)
      }
    }
    setBusy(false)
    setConfirm(false)
    setReason('')
    setSel(new Set())
    setMsg(`Refunded: ${ok} member${ok === 1 ? '' : 's'}.${failed.length ? ` Could not update: ${failed.join('; ')}` : ''}`)
    d.reload()
  }

  return (
    <div className="page space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Members</h1>
        {members.length > 0 && (
          <button className="btn-outline" onClick={() => exportCsv(members)}>
            Export CSV
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Active members" value={String(active)} />
        <Stat label="Not renewing" value={String(stopping)} />
        <Stat label="All time members" value={String(members.length)} />
      </div>
      {msg && <p className="rounded-lg bg-slate-100 p-3 text-sm" role="status">{msg}</p>}
      <Modal open={confirm} onClose={() => !busy && setConfirm(false)} title="Refund selected members?">
        <p className="text-sm">This refunds the latest membership payment for <b>{refundable.length}</b> member{refundable.length === 1 ? '' : 's'} ({formatMoney(refundTotal)} in total), ends their membership now, cancels their included tickets, and emails each member. Bandwagon's fee is returned on card payments. This can't be undone.</p>
        {picked.length > refundable.length && <p className="mt-2 text-sm text-slate-500">{picked.length - refundable.length} selected member{picked.length - refundable.length === 1 ? ' has' : 's have'} no payment left to refund and will be skipped.</p>}
        <Field label="Reason (optional)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Requested by member" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-outline" onClick={() => setConfirm(false)} disabled={busy}>Cancel</button>
          <button className="btn-primary" onClick={() => run('refund')} disabled={busy}>{busy ? 'Refunding…' : `Refund ${formatMoney(refundTotal)}`}</button>
        </div>
      </Modal>
      <TagModal open={tagEmails !== null} onClose={() => setTagEmails(null)} clubId={clubId} emails={tagEmails ?? []} map={tagMap} onDone={(t) => { setMsg(t); reloadTags() }} />
      <Modal open={!!detail} onClose={() => !detailBusy && setDetail(null)} title={detail?.full_name || detail?.email}>
        {detail && (() => {
          const st = STATUS[detail.status] ?? { label: detail.status, cls: 'bg-slate-100 text-slate-600' }
          const live = detail.status === 'active' || detail.status === 'past_due'
          return (
            <div className="space-y-3 text-sm">
              {detail.full_name && <p className="text-slate-500">{detail.email}</p>}
              <p><span className="font-semibold">{detail.plan_name}</span> <span className={`ml-1 rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>{st.label}</span></p>
              <div className="flex flex-wrap items-center gap-2">
                <TagChips tags={tagsOf(detail)} />
                <button className="text-sm font-semibold text-brand underline" onClick={() => { const e = detail.email; setDetail(null); setTagEmails([e]) }}>{tagsOf(detail).length ? 'Edit tags' : 'Add tags'}</button>
              </div>
              <p className="text-slate-600">Joined {fmtDate(detail.started_at, tz)}{detail.ends_at ? ` · ${detail.status === 'active' ? (detail.cancel_at_period_end ? 'Ends' : 'Renews') : 'Ended'} ${fmtDate(detail.ends_at, tz)}` : ''}</p>
              <ErrorNote error={detailErr} />
              {live && (
                detail.cancel_at_period_end ? (
                  <button className="btn-outline w-full" onClick={() => changeRenewal(detail, 'resume')} disabled={detailBusy}>{detailBusy ? 'Saving…' : 'Resume renewal'}</button>
                ) : (
                  <button className="btn-outline w-full" onClick={() => changeRenewal(detail, 'cancel')} disabled={detailBusy}>{detailBusy ? 'Saving…' : 'Stop renewing'}</button>
                )
              )}
              {live && !detail.cancel_at_period_end && <p className="text-xs text-slate-500">They keep their membership until the year they paid for ends, then it won't renew.</p>}
              <button className="btn-outline w-full" onClick={() => setDetail(null)} disabled={detailBusy}>Close</button>
            </div>
          )
        })()}
      </Modal>
      {members.length === 0 ? (
        <Empty title="No members yet">When fans join a membership, they appear here.</Empty>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className="input sm:max-w-xs" placeholder="Search name, email or tag" value={q} onChange={(e) => setQ(e.target.value)} />
            {tagCounts(tagMap).length > 0 && (
              <select className="input sm:max-w-[12rem]" aria-label="Customer tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="all">All tags</option>
                {tagCounts(tagMap).map((t) => <option key={t.tag} value={t.tag}>{t.tag}</option>)}
              </select>
            )}
          </div>
          {sel.size > 0 && (
            <SelectionBar count={sel.size} onClear={() => setSel(new Set())}>
              <button className="btn-outline" onClick={() => exportCsv(picked)}>Export</button>
              <button className="btn-outline" onClick={() => { setMsg(null); setTagEmails(picked.map((m) => m.email).filter(Boolean)) }} disabled={picked.every((m) => !m.email)}>Tags</button>
                  <button className="btn-outline text-red-700" onClick={() => { setMsg(null); setConfirm(true) }} disabled={busy || refundable.length === 0}>Refund</button>
            </SelectionBar>
          )}
          <div className="card overflow-x-auto p-0">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Select all members" checked={allOn} onChange={toggleAll} /></th>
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
                    <tr key={m.id} className="cursor-pointer hover:bg-slate-50" onClick={() => { setDetailErr(null); setDetail(m) }}>
                      <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${m.full_name || m.email}`} checked={sel.has(m.id)} onChange={() => toggle(m.id)} /></td>
                      <td className="max-w-[16rem] px-3 py-2"><span className="block truncate font-medium">{m.full_name || m.email}</span>{m.full_name && <span className="block truncate text-xs text-slate-500">{m.email}</span>}<TagChips tags={tagsOf(m)} className="mt-1" /></td>
                      <td className="whitespace-nowrap px-3 py-2">{m.plan_name}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600">{fmtDate(m.started_at, tz)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600">{m.ends_at ? `${m.status === 'active' ? (m.cancel_at_period_end ? 'Ends' : 'Renews') : 'Ended'} ${fmtDate(m.ends_at, tz)}` : '—'}</td>
                      <td className="whitespace-nowrap px-3 py-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${st.cls}`}>{st.label}</span></td>
                    </tr>
                  )
                })}
                {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-slate-500">No members match that search.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
