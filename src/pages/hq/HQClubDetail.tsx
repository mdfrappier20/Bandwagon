import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatMoney } from '../../lib/format'
import { Crest, ErrorNote, Field, Spinner, Stat, Toggle, useAsync } from '../../components/ui'

export default function HQClubDetail() {
  const { id } = useParams()
  const [pct, setPct] = useState('2')
  const [waived, setWaived] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const d = useAsync(async () => {
    const [club, billing, summary, members, notes, orders] = await Promise.all([
      supabase.from('clubs').select('*').eq('id', id).maybeSingle(),
      supabase.from('club_billing').select('*').eq('club_id', id).maybeSingle(),
      supabase.from('club_revenue_summary').select('*').eq('club_id', id).maybeSingle(),
      supabase.from('club_members').select('user_id, role, created_at').eq('club_id', id),
      supabase.from('hq_club_notes').select('*').eq('club_id', id).order('created_at', { ascending: false }),
      supabase.from('orders').select('id, order_number, buyer_email, total_cents, platform_fee_cents, status, order_type, created_at').eq('club_id', id).order('created_at', { ascending: false }).limit(10),
    ])
    if (club.error) throw club.error
    const ids = (members.data ?? []).map((m: any) => m.user_id)
    const profiles = ids.length ? (await supabase.from('profiles').select('id, full_name, email').in('id', ids)).data ?? [] : []
    return { club: club.data, billing: billing.data, summary: summary.data, members: members.data ?? [], profiles, notes: notes.data ?? [], orders: orders.data ?? [] }
  }, [id])

  useEffect(() => {
    if (d.data?.billing) {
      setPct(String(d.data.billing.platform_fee_bps / 100))
      setWaived(d.data.billing.fee_waived)
      setReason(d.data.billing.fee_waived_reason ?? '')
    }
  }, [d.data?.billing])

  if (d.loading) return <Spinner />
  if (d.error || !d.data?.club) return <div className="p-4"><ErrorNote error={d.error ?? 'Club not found'} /></div>
  const { club, billing, summary, members, profiles, notes, orders } = d.data

  async function saveFees() {
    setError(null)
    setMsg(null)
    const bps = Math.round(parseFloat(pct) * 100)
    if (!Number.isFinite(bps) || bps < 0 || bps > 10000) return setError('Enter a percentage between 0 and 100.')
    if (waived && !reason.trim()) return setError('Add a reason for waiving the fee, so there is a record.')
    const { error } = await supabase
      .from('club_billing')
      .update({ platform_fee_bps: bps, fee_waived: waived, fee_waived_reason: waived ? reason.trim() : null })
      .eq('club_id', id)
    if (error) return setError(error.message)
    setMsg('Saved. New orders use these settings.')
    d.reload()
  }

  async function setStatus(status: 'active' | 'suspended') {
    if (status === 'suspended' && !confirm('Suspend this club? Its page and games will disappear for fans.')) return
    const { error } = await supabase.from('clubs').update({ status }).eq('id', id)
    if (error) return setError(error.message)
    d.reload()
  }

  async function addNote() {
    if (!note.trim()) return
    const { error } = await supabase.from('hq_club_notes').insert({ club_id: id, note: note.trim() })
    if (error) return setError(error.message)
    setNote('')
    d.reload()
  }

  return (
    <div className="space-y-4 p-4">
      <Link to="/hq" className="text-sm font-semibold text-brand">← Clubs</Link>
      <div className="flex items-center gap-3">
        <Crest path={club.logo_path} name={club.name} size={56} />
        <div>
          <h1 className="h1">{club.name}</h1>
          <p className="text-sm text-slate-500">/{club.slug} · signed up {new Date(club.created_at).toLocaleDateString()}</p>
        </div>
        <button className="btn-outline ml-auto" onClick={() => setStatus(club.status === 'active' ? 'suspended' : 'active')}>
          {club.status === 'active' ? 'Suspend' : 'Reactivate'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Gross sales" value={formatMoney(Number(summary?.gross_cents ?? 0))} />
        <Stat label="Your fee revenue" value={formatMoney(Number(summary?.net_platform_fee_cents ?? 0))} />
        <Stat label="Paid orders" value={Number(summary?.paid_orders ?? 0)} />
        <Stat label="Payments" value={billing?.stripe_charges_enabled ? 'Connected' : 'Not connected'} />
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Bandwagon fee for this club</h2>
        <p className="text-sm text-slate-500">The club chose to {billing?.fee_mode === 'pass_on' ? 'pass the fee on to fans' : 'absorb the fee'}. Only you can change the rate or waive it.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Field label="Fee rate (%)" hint="Standard rate is 3%. Applies to tickets, season tickets, memberships and donations placed after you save.">
              <input className="input" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} disabled={waived} />
            </Field>
            <div className="mt-2 flex flex-wrap gap-2">
              {['3', '2.5', '2', '1'].map((v) => (
                <button key={v} type="button" disabled={waived} className={`btn-outline min-h-[36px] px-3 text-sm ${pct === v ? 'border-brand text-brand' : ''}`} onClick={() => setPct(v)}>
                  {v}%{v === '3' ? ' (standard)' : ''}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">Waive the fee</span>
            <div className="flex min-h-[44px] items-center gap-3"><Toggle label="Waive fee" checked={waived} onChange={setWaived} /><span className="text-sm">{waived ? 'No fee on this club' : 'Fee applies'}</span></div>
          </div>
        </div>
        {waived && <Field label="Reason (recorded)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Founding partner, first season free" /></Field>}
        {billing?.fee_waived_at && <p className="text-xs text-slate-500">Last waived {new Date(billing.fee_waived_at).toLocaleString()}</p>}
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
        <button className="btn-primary" onClick={saveFees}>Save fee settings</button>
      </section>

      <section className="card">
        <h2 className="h2 mb-2">Club admins</h2>
        {members.map((m: any) => {
          const p = profiles.find((x: any) => x.id === m.user_id)
          return (
            <div key={m.user_id} className="flex justify-between border-b border-slate-100 py-2 text-sm last:border-0">
              <span>{p?.full_name || p?.email || m.user_id.slice(0, 8)} <span className="text-slate-500">{p?.email}</span></span>
              <span className="badge">{m.role}</span>
            </div>
          )
        })}
      </section>

      <section className="card">
        <h2 className="h2 mb-2">Recent orders</h2>
        {orders.length === 0 ? <p className="text-sm text-slate-500">No orders yet.</p> : orders.map((o: any) => (
          <div key={o.id} className="flex justify-between border-b border-slate-100 py-2 text-sm last:border-0">
            <span>#{o.order_number} · {o.buyer_email ?? o.order_type} · {new Date(o.created_at).toLocaleDateString()}</span>
            <span className="font-semibold">{formatMoney(o.total_cents)} <span className="text-slate-500">(fee {formatMoney(o.platform_fee_cents)})</span></span>
          </div>
        ))}
      </section>

      <section className="card space-y-2">
        <h2 className="h2">Notes</h2>
        <div className="flex gap-2">
          <input className="input" placeholder="Add a note about this club" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-primary" onClick={addNote}>Add</button>
        </div>
        {notes.map((n: any) => (
          <p key={n.id} className="border-t border-slate-100 pt-2 text-sm">{n.note} <span className="text-xs text-slate-400">{new Date(n.created_at).toLocaleDateString()}</span></p>
        ))}
      </section>
    </div>
  )
}
