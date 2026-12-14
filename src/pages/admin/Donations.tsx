import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { centsToDollars, dollarsToCents, formatMoney } from '../../lib/format'
import { ErrorNote, Field, Spinner, Toggle } from '../../components/ui'

export default function Donations() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [loaded, setLoaded] = useState(false)
  const [on, setOn] = useState(false)
  const [heading, setHeading] = useState('')
  const [message, setMessage] = useState('')
  const [note, setNote] = useState('')
  const [presets, setPresets] = useState(['25', '50', '100'])
  const [min, setMin] = useState('5')
  const [checkOn, setCheckOn] = useState(false)
  const [payee, setPayee] = useState('')
  const [checkAddress, setCheckAddress] = useState('')
  const [checkNote, setCheckNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [stats, setStats] = useState<{ count: number; total: number } | null>(null)

  useEffect(() => {
    ;(async () => {
      const [s, o] = await Promise.all([
        supabase.from('club_settings').select('donations_on, donation_heading, donation_message, donation_note, donation_presets, donation_min_cents, donation_check_on, donation_check_payee, donation_check_address, donation_check_note').eq('club_id', clubId).maybeSingle(),
        supabase.from('order_items').select('unit_price_cents, orders!inner(status, refunded_cents)').eq('club_id', clubId).eq('item_type', 'donation').eq('orders.status', 'paid'),
      ])
      if (s.error) return setError(s.error.message)
      const d: any = s.data
      setOn(!!d?.donations_on)
      setHeading(d?.donation_heading ?? '')
      setMessage(d?.donation_message ?? '')
      setNote(d?.donation_note ?? '')
      if (d?.donation_presets?.length) setPresets(d.donation_presets.map((c: number) => centsToDollars(c)))
      setMin(centsToDollars(d?.donation_min_cents ?? 500))
      setCheckOn(!!d?.donation_check_on)
      setPayee(d?.donation_check_payee ?? '')
      setCheckAddress(d?.donation_check_address ?? '')
      setCheckNote(d?.donation_check_note ?? '')
      const rows: any[] = o.data ?? []
      setStats({ count: rows.length, total: rows.reduce((t, r) => t + r.unit_price_cents - (r.orders?.refunded_cents ?? 0), 0) })
      setLoaded(true)
    })()
  }, [clubId])

  async function save(next?: boolean) {
    setError(null)
    const minC = dollarsToCents(min)
    if (!(minC >= 50 && minC <= 1_000_000)) return setError('The smallest donation must be between $0.50 and $10,000.')
    if (checkOn && (!payee.trim() || !checkAddress.trim())) return setError('To offer pay by check, enter who the check is made out to and the mailing address.')
    const pre = presets.map((p) => dollarsToCents(p)).filter((c) => c >= minC && c <= 1_000_000)
    if (pre.length === 0) return setError('Add at least one suggested amount that is at least the smallest donation.')
    const { error } = await supabase
      .from('club_settings')
      .update({
        donations_on: next ?? on,
        donation_heading: heading.trim() || null,
        donation_message: message.trim() || null,
        donation_note: note.trim() || null,
        donation_presets: [...new Set(pre)].sort((a, b) => a - b).slice(0, 4),
        donation_min_cents: minC,
        donation_check_on: checkOn,
        donation_check_payee: payee.trim() || null,
        donation_check_address: checkAddress.trim() || null,
        donation_check_note: checkNote.trim() || null,
      })
      .eq('club_id', clubId)
    if (error) return setError(error.message)
    if (next !== undefined) setOn(next)
    setMsg(next === true ? 'Donations are on. Fans will see a Donate tab.' : next === false ? 'Donations are off. Your settings are saved.' : 'Saved.')
    setTimeout(() => setMsg(null), 4000)
  }

  if (!loaded) return error ? <ErrorNote error={error} /> : <Spinner />
  return (
    <div className="space-y-4">
      <div className="card flex items-center justify-between gap-4">
        <div>
          <p className="font-bold">Accept donations</p>
          <p className="text-sm text-slate-500">Adds a Donate tab to your club page. Fans choose a suggested amount or enter their own.</p>
        </div>
        <Toggle checked={on} onChange={(v) => save(v)} label="Accept donations" />
      </div>
      {stats && stats.count > 0 && (
        <p className="text-sm text-slate-600">{stats.count} {stats.count === 1 ? 'donation' : 'donations'} received, {formatMoney(stats.total)} in total. Each one is also listed in Orders.</p>
      )}
      <div className="card space-y-4">
        <Field label="Heading" hint="Shown at the top of the Donate tab. Defaults to “Support the club”.">
          <input className="input" maxLength={80} value={heading} onChange={(e) => setHeading(e.target.value)} placeholder="Support the club" />
        </Field>
        <Field label="Message" hint="Tell fans what donations go toward.">
          <textarea className="input min-h-[110px]" maxLength={1500} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {presets.map((p, i) => (
            <Field key={i} label={`Suggested ${i + 1} ($)`}>
              <input className="input" inputMode="decimal" value={p} onChange={(e) => setPresets((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
            </Field>
          ))}
        </div>
        <div className="flex gap-2">
          {presets.length < 4 && <button type="button" className="btn-outline" onClick={() => setPresets((l) => [...l, ''])}>Add amount</button>}
          {presets.length > 1 && <button type="button" className="btn-outline" onClick={() => setPresets((l) => l.slice(0, -1))}>Remove last</button>}
        </div>
        <Field label="Smallest donation ($)" hint="Card fees make very small gifts costly. The minimum is $0.50.">
          <input className="input max-w-[160px]" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
        </Field>
        <Field label="Tax note (optional)" hint="For example, your nonprofit status and EIN. Only claim tax-deductible status if it applies to your club; Bandwagon doesn't issue tax receipts.">
          <textarea className="input min-h-[80px]" maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-bold">Also offer pay by check</p>
              <p className="text-sm text-slate-500">Fans see the address to mail a check to. The club receives the full amount, with no Bandwagon or card fees.</p>
            </div>
            <Toggle checked={checkOn} onChange={setCheckOn} label="Offer pay by check" />
          </div>
          {checkOn && (
            <>
              <Field label="Make checks payable to" hint="The name of your organization exactly as your bank knows it.">
                <input className="input" maxLength={120} value={payee} onChange={(e) => setPayee(e.target.value)} placeholder="Your organization name" />
              </Field>
              <Field label="Mailing address" hint="Where fans should send the check.">
                <textarea className="input min-h-[90px]" maxLength={400} value={checkAddress} onChange={(e) => setCheckAddress(e.target.value)} placeholder={'Attn: Donations\n123 Main St\nSpringfield, MO 65801'} />
              </Field>
              <Field label="Extra instructions (optional)" hint="For example, “Write Donation in the memo line.”">
                <textarea className="input min-h-[70px]" maxLength={400} value={checkNote} onChange={(e) => setCheckNote(e.target.value)} />
              </Field>
              <p className="text-xs text-slate-500">Checks are handled by your club directly. They don't appear in Orders.</p>
            </>
          )}
        </div>
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
        <button className="btn-primary" onClick={() => save()}>Save donation settings</button>
      </div>
      <p className="text-xs text-slate-500">Bandwagon's 3% fee comes out of each donation, so donors pay exactly the amount they choose. Donations need a signed-in account and use your connected Stripe account.</p>
    </div>
  )
}
