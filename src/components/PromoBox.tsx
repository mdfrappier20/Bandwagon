import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../lib/format'
import { Modal } from './ui'

export type PromoResult = { code: string; discount: number; label: string }

// Checks a code with the server. Returns the discount, or an error message to show.
export async function checkPromo(clubId: string, code: string, kind: 'tickets' | 'season' | 'membership', target: string, subtotal: number): Promise<PromoResult | string> {
  const { data, error } = await supabase.rpc('check_promo', { p_club: clubId, p_code: code.trim(), p_kind: kind, p_target: target, p_subtotal: subtotal })
  if (error) return error.message
  const r: any = Array.isArray(data) ? data[0] : data
  if (!r?.ok) return r?.message ?? "That promo code isn't valid."
  return { code: code.trim().toUpperCase(), discount: r.discount_cents, label: r.label }
}

// Promo code field used inside the ticket order summary.
export function PromoBox({ clubId, kind, target, subtotal, applied, onApplied }: { clubId: string; kind: 'tickets' | 'season' | 'membership'; target: string; subtotal: number; applied: PromoResult | null; onApplied: (r: PromoResult | null) => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function apply() {
    if (!code.trim()) return
    setBusy(true)
    setErr(null)
    const r = await checkPromo(clubId, code, kind, target, subtotal)
    setBusy(false)
    if (typeof r === 'string') return setErr(r)
    onApplied(r)
    setCode('')
  }
  if (applied)
    return (
      <div className="flex items-center justify-between rounded-xl bg-green-50 px-3 py-2 text-sm text-green-800">
        <span><strong>{applied.code}</strong> · {applied.label}</span>
        <button className="font-semibold underline" onClick={() => onApplied(null)}>Remove</button>
      </div>
    )
  return (
    <div>
      <div className="flex gap-2">
        <input className="input flex-1 uppercase" placeholder="Promo code" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} autoCapitalize="characters" />
        <button className="btn-secondary" onClick={apply} disabled={busy || !code.trim()}>{busy ? '…' : 'Apply'}</button>
      </div>
      {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
    </div>
  )
}

// Shown before paying for a season ticket or membership.
export function PromoPrompt({ open, onClose, clubId, kind, target, name, price, yearlyNote, onContinue }: { open: boolean; onClose: () => void; clubId: string; kind: 'season' | 'membership'; target: string; name: string; price: number; yearlyNote?: boolean; onContinue: (code?: string) => void }) {
  const [applied, setApplied] = useState<PromoResult | null>(null)
  const due = price - (applied?.discount ?? 0)
  return (
    <Modal open={open} onClose={onClose} title="Checkout">
      <h3 className="text-lg font-extrabold">{name}</h3>
      <div className="mt-3 space-y-3">
        <PromoBox clubId={clubId} kind={kind} target={target} subtotal={price} applied={applied} onApplied={setApplied} />
        <div className="flex justify-between text-lg font-extrabold">
          <span>{applied ? 'Total before fees' : 'Price'}</span>
          <span>{formatMoney(due)}</span>
        </div>
        {applied && yearlyNote && <p className="text-xs text-slate-500">The discount applies to your first year. Renewals are at the regular price.</p>}
        <button className="btn-primary w-full" onClick={() => onContinue(applied?.code)}>Continue to payment</button>
        <button className="block w-full text-center text-sm font-semibold text-slate-500" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
