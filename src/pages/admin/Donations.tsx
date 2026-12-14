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
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [stats, setStats] = useState<{ count: number; total: number } | null>(null)

  useEffect(() => {
    ;(async () => {
      const [s, o] = await Promise.all([
        supabase.from('club_settings').select('donations_on, donation_heading, donation_message, donation_note, donation_presets, donation_min_cents').eq('club_id', clubId).maybeSingle(),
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
      const rows: any[] = o.data ?? []
      setStats({ count: rows.length, total: rows.reduce((t, r) => t + r.unit_price_cents - (r.orders?.refunded_cents ?? 0), 0) })
      setLoaded(true)
    })()
  }, [clubId])

  async function save(next?: boolean) {
    setError(null)
    const minC = dollarsToCents(min)
    if (!(minC >= 50 && minC <= 1_000_000)) return setError('The smallest donation must be between $0.50 and $10,000.')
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
        <ErrorNote error={error} />
        {msg && <p className="text-sm font-semibold text-emerald-700">{msg}</p>}
        <button className="btn-primary" onClick={() => save()}>Save donation settings</button>
      </div>
      <p className="text-xs text-slate-500">Bandwagon's 2% fee comes out of each donation, so donors pay exactly the amount they choose. Donations need a signed-in account and use your connected Stripe account.</p>
    </div>
  )
}
