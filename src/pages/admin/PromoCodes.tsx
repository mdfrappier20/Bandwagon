import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { DEFAULT_TZ, centsToDollars, dollarsToCents, fmtDate, formatMoney, localInputToUtc, utcToLocalInput } from '../../lib/format'
import { ErrorNote, Field, Spinner, Toggle } from '../../components/ui'

type Mode = 'all' | 'selected' | 'none'
type Row = {
  id?: string; key: string; code: string; description: string; type: 'percent' | 'fixed'; amount: string
  ends: string; max: string; perUser: string; active: boolean; used: number
  games: Mode; gameIds: string[]; passes: Mode; passIds: string[]; plans: Mode; planIds: string[]
}
const blank = (): Row => ({ key: crypto.randomUUID(), code: '', description: '', type: 'percent', amount: '10', ends: '', max: '', perUser: '1', active: true, used: 0, games: 'all', gameIds: [], passes: 'all', passIds: [], plans: 'all', planIds: [] })

function Scope({ label, mode, ids, options, onMode, onIds }: { label: string; mode: Mode; ids: string[]; options: { id: string; name: string }[]; onMode: (m: Mode) => void; onIds: (i: string[]) => void }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <select className="input w-auto py-1 text-sm" value={mode} onChange={(e) => onMode(e.target.value as Mode)} aria-label={label}>
          <option value="all">All</option>
          <option value="selected">Only selected</option>
          <option value="none">None</option>
        </select>
      </div>
      {mode === 'selected' && (
        <div className="mt-2 max-h-40 space-y-1 overflow-y-auto">
          {options.length === 0 && <p className="text-sm text-slate-500">Nothing to choose from yet.</p>}
          {options.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={ids.includes(o.id)} onChange={(e) => onIds(e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id))} />
              <span>{o.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

export default function PromoCodes() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<Row[] | null>(null)
  const [games, setGames] = useState<{ id: string; name: string }[]>([])
  const [passes, setPasses] = useState<{ id: string; name: string }[]>([])
  const [plans, setPlans] = useState<{ id: string; name: string }[]>([])
  const [tz, setTz] = useState(DEFAULT_TZ)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    ;(async () => {
      const [c, g, p, m, s] = await Promise.all([
        supabase.from('promo_codes').select('*').eq('club_id', clubId).order('created_at', { ascending: false }),
        supabase.from('games').select('id, title, starts_at').eq('club_id', clubId).order('starts_at', { ascending: false }).limit(60),
        supabase.from('season_passes').select('id, name').eq('club_id', clubId).order('sort_order'),
        supabase.from('membership_plans').select('id, name').eq('club_id', clubId).order('sort_order'),
        supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
      ])
      if (c.error) return setError(c.error.message)
      const zone = (s.data as any)?.timezone || DEFAULT_TZ
      setTz(zone)
      setGames((g.data ?? []).map((x: any) => ({ id: x.id, name: `${x.title} · ${fmtDate(x.starts_at, zone)}` })))
      setPasses((p.data ?? []).map((x: any) => ({ id: x.id, name: x.name })))
      setPlans((m.data ?? []).map((x: any) => ({ id: x.id, name: x.name })))
      setRows((c.data ?? []).map((r: any) => ({
        id: r.id, key: r.id, code: r.code, description: r.description ?? '', type: r.discount_type,
        amount: r.discount_type === 'fixed' ? centsToDollars(r.amount) : String(r.amount),
        ends: r.ends_at ? utcToLocalInput(r.ends_at, zone) : '', max: r.max_redemptions ? String(r.max_redemptions) : '', perUser: String(r.per_user_limit),
        active: r.active, used: r.redeemed_count, games: r.applies_games, gameIds: r.game_ids ?? [], passes: r.applies_passes, passIds: r.season_pass_ids ?? [], plans: r.applies_plans, planIds: r.membership_plan_ids ?? [],
      })))
    })()
  }, [clubId])

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 4000) }
  const patch = (i: number, p: Partial<Row>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    const code = r.code.trim().toUpperCase()
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return setError('Codes are 3 to 32 letters, numbers, dashes or underscores.')
    const amt = r.type === 'percent' ? Math.round(Number(r.amount)) : dollarsToCents(r.amount)
    if (!(amt > 0)) return setError('Enter a discount amount.')
    if (r.type === 'percent' && amt > 100) return setError('A percentage discount can be at most 100.')
    const per = Math.round(Number(r.perUser || 1))
    if (!(per >= 1)) return setError('Uses per person must be at least 1.')
    const max = r.max.trim() ? Math.round(Number(r.max)) : null
    if (max !== null && !(max >= 1)) return setError('Total uses must be at least 1, or left blank for unlimited.')
    const scopes: [string, Mode, string[]][] = [['games', r.games, r.gameIds], ['season tickets', r.passes, r.passIds], ['memberships', r.plans, r.planIds]]
    for (const [n, m, ids] of scopes) if (m === 'selected' && ids.length === 0) return setError(`Pick at least one of the ${n}, or set it to All or None.`)
    if (r.games === 'none' && r.passes === 'none' && r.plans === 'none') return setError('This code applies to nothing. Allow at least one kind of purchase.')
    const row = {
      club_id: clubId, code, description: r.description.trim() || null, discount_type: r.type, amount: amt,
      ends_at: r.ends ? localInputToUtc(r.ends, tz) : null, max_redemptions: max, per_user_limit: per, active: r.active,
      applies_games: r.games, game_ids: r.games === 'selected' ? r.gameIds : [],
      applies_passes: r.passes, season_pass_ids: r.passes === 'selected' ? r.passIds : [],
      applies_plans: r.plans, membership_plan_ids: r.plans === 'selected' ? r.planIds : [],
    }
    const q = r.id ? supabase.from('promo_codes').update(row).eq('id', r.id).select('id').single() : supabase.from('promo_codes').insert(row).select('id').single()
    const { data, error } = await q
    if (error) return setError(error.code === '23505' ? 'You already have a code with that name.' : error.message)
    patch(i, { id: data.id, code })
    flash('Promo code saved.')
    setOpen(null)
  }

  async function remove(i: number) {
    const r = rows![i]
    if (r.id) {
      if (!window.confirm(`Delete ${r.code}? Past orders keep their discount.`)) return
      const { error } = await supabase.from('promo_codes').delete().eq('id', r.id)
      if (error) return setError(error.message)
    }
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows) return error ? <ErrorNote error={error} /> : <Spinner />
  const expired = (r: Row) => r.ends && new Date(localInputToUtc(r.ends, tz)).getTime() < Date.now()

  return (
    <div className="space-y-4">
      <div>
        <h2 className="h2">Promo codes</h2>
        <p className="text-sm text-slate-500">Fans enter a code at checkout. Choose what it applies to and when it expires. For memberships the discount applies to the first year only.</p>
      </div>
      <ErrorNote error={error} />
      {msg && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-700">{msg}</p>}
      {rows.length === 0 && <p className="card text-sm text-slate-500">No promo codes yet.</p>}
      {rows.map((r, i) => (
        <div key={r.key} className="card space-y-3">
          <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(open === r.key ? null : r.key)}>
            <span>
              <span className="font-extrabold">{r.code || 'New code'}</span>
              <span className="ml-2 text-sm text-slate-500">
                {r.type === 'percent' ? `${r.amount}% off` : `${formatMoney(dollarsToCents(r.amount))} off`}
                {r.id && ` · ${r.used} used`}
                {expired(r) && ' · expired'}
                {!r.active && ' · off'}
              </span>
            </span>
            <span className="text-slate-400">{open === r.key ? '▲' : '▼'}</span>
          </button>
          {(open === r.key || !r.id) && (
            <div className="space-y-3">
              <Field label="Code" hint="Fans type this at checkout. Not case sensitive.">
                <input className="input uppercase" value={r.code} onChange={(e) => patch(i, { code: e.target.value.toUpperCase() })} maxLength={32} placeholder="OPENINGDAY" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Discount type">
                  <select className="input" value={r.type} onChange={(e) => patch(i, { type: e.target.value as 'percent' | 'fixed' })}>
                    <option value="percent">Percent off</option>
                    <option value="fixed">Dollars off</option>
                  </select>
                </Field>
                <Field label={r.type === 'percent' ? 'Percent' : 'Amount ($)'}>
                  <input className="input" inputMode="decimal" value={r.amount} onChange={(e) => patch(i, { amount: e.target.value })} />
                </Field>
              </div>
              <Field label="Expires" hint={`Leave blank for no expiry. Times are in ${tz.replace('_', ' ')}.`}>
                <input className="input" type="datetime-local" value={r.ends} onChange={(e) => patch(i, { ends: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Total uses" hint="Blank is unlimited.">
                  <input className="input" inputMode="numeric" value={r.max} onChange={(e) => patch(i, { max: e.target.value })} />
                </Field>
                <Field label="Uses per person">
                  <input className="input" inputMode="numeric" value={r.perUser} onChange={(e) => patch(i, { perUser: e.target.value })} />
                </Field>
              </div>
              <p className="label">Applies to</p>
              <Scope label="Single-game tickets" mode={r.games} ids={r.gameIds} options={games} onMode={(m) => patch(i, { games: m })} onIds={(x) => patch(i, { gameIds: x })} />
              <Scope label="Season tickets" mode={r.passes} ids={r.passIds} options={passes} onMode={(m) => patch(i, { passes: m })} onIds={(x) => patch(i, { passIds: x })} />
              <Scope label="Memberships" mode={r.plans} ids={r.planIds} options={plans} onMode={(m) => patch(i, { plans: m })} onIds={(x) => patch(i, { planIds: x })} />
              <Field label="Note for your team (optional)">
                <input className="input" value={r.description} onChange={(e) => patch(i, { description: e.target.value })} />
              </Field>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Active</span>
                <Toggle checked={r.active} onChange={(v) => patch(i, { active: v })} label="Active" />
              </div>
              <div className="flex gap-2">
                <button className="btn-primary flex-1" onClick={() => save(i)}>Save</button>
                <button className="btn-secondary" onClick={() => remove(i)}>{r.id ? 'Delete' : 'Cancel'}</button>
              </div>
            </div>
          )}
        </div>
      ))}
      <button className="btn-secondary w-full" onClick={() => { const b = blank(); setRows((l) => [b, ...(l ?? [])]); setOpen(b.key) }}>+ New promo code</button>
    </div>
  )
}
