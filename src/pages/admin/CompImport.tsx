import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn } from '../../lib/supabase'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/format'
import { downloadCsv, parseCsv } from '../../lib/csv'
import { ErrorNote, Field, useAsync } from '../../components/ui'
import { COMP_REASONS } from './Orders'

const TEMPLATE = 'Name,Email,Quantity\nJane Smith,jane@example.com,2\nAlex Jones,alex@example.com,1\n'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MAX_ROWS = 200

type Parsed = { n: number; name: string; email: string; qty: number; problem: string | null }

export default function CompImport() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [kind, setKind] = useState<'game' | 'season'>('game')
  const [gameId, setGameId] = useState('')
  const [productId, setProductId] = useState('')
  const [passId, setPassId] = useState('')
  const [reason, setReason] = useState('')
  const [rows, setRows] = useState<string[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<{ ok: number; tickets: number; failed: { row: Parsed; why: string }[] } | null>(null)

  const games = useAsync(async () => {
    const { data } = await supabase.from('games').select('id, title, starts_at').eq('club_id', clubId).neq('status', 'cancelled').gte('starts_at', new Date(Date.now() - 24 * 3600e3).toISOString()).order('starts_at')
    return data ?? []
  }, [clubId])
  const passes = useAsync(async () => {
    const { data } = await supabase.from('season_passes').select('id, name').eq('club_id', clubId).eq('active', true).order('name')
    return data ?? []
  }, [clubId])
  const products = useAsync(async () => {
    if (!gameId) return []
    const { data } = await supabase.from('ticket_products').select('id, name, quantity, sold_count').eq('game_id', gameId).eq('active', true).order('sort_order')
    return data ?? []
  }, [gameId])

  const product = (products.data ?? []).find((p: any) => p.id === productId)
  const left: number | null = product && product.quantity != null ? Math.max(product.quantity - product.sold_count, 0) : null

  async function onFile(f: File | null) {
    setError(null)
    setResult(null)
    if (!f) return
    if (f.size > 1_000_000) return setError('That file is too large. Keep it under 1 MB.')
    const parsed = parseCsv(await f.text())
    if (parsed.length < 2) return setError('We could not find any rows. Use the template, with a header row followed by one person per row.')
    if (parsed.length > MAX_ROWS + 1) return setError(`Please import ${MAX_ROWS} people or fewer at a time.`)
    setRows(parsed)
    setFileName(f.name)
  }

  const people: Parsed[] = useMemo(() => {
    if (!rows) return []
    const head = rows[0].map((h) => h.toLowerCase())
    const find = (re: RegExp) => head.findIndex((h) => re.test(h))
    const iName = find(/name/)
    const iEmail = find(/e-?mail/)
    const iQty = find(/qty|quantity|tickets|number|count/)
    const seen = new Map<string, number>()
    return rows.slice(1).map((r, idx) => {
      const name = iName >= 0 ? (r[iName] ?? '').trim() : ''
      const email = iEmail >= 0 ? (r[iEmail] ?? '').trim().toLowerCase() : ''
      const rawQty = iQty >= 0 ? (r[iQty] ?? '').trim() : ''
      const qty = kind === 'season' ? 1 : rawQty === '' ? 1 : Math.floor(Number(rawQty))
      let problem: string | null = null
      if (iEmail < 0 && iName < 0) problem = 'no Name or Email column found'
      else if (!name && !email) problem = 'no name or email'
      else if (email && !EMAIL.test(email)) problem = 'email looks wrong'
      else if (kind === 'season' && !email) problem = 'season tickets need an email'
      else if (!(qty >= 1 && qty <= 20)) problem = 'quantity must be 1 to 20'
      else if (email && seen.has(email)) problem = `same email as row ${seen.get(email)}`
      if (email && !seen.has(email)) seen.set(email, idx + 2)
      return { n: idx + 2, name, email, qty, problem }
    })
  }, [rows, kind])

  const good = people.filter((p) => !p.problem)
  const bad = people.filter((p) => p.problem)
  const totalTickets = good.reduce((s, p) => s + p.qty, 0)

  async function run() {
    setError(null)
    if (kind === 'game') {
      if (!gameId || !productId) return setError('Choose a game and a ticket type.')
      if (left !== null && totalTickets > left) return setError(`Only ${left} of this ticket type are left, but the file asks for ${totalTickets}.`)
    } else if (!passId) return setError('Choose a season ticket.')
    if (!reason) return setError('Choose a reason.')
    if (good.length === 0) return setError('There are no valid rows to import.')
    setBusy(true)
    setProgress(0)
    const failed: { row: Parsed; why: string }[] = []
    let ok = 0
    let tickets = 0
    for (const p of good) {
      try {
        await callFn('create-manual-order', {
          club_id: clubId,
          order_type: 'comp',
          comp_reason: reason,
          game_id: kind === 'game' ? gameId : undefined,
          season_pass_id: kind === 'season' ? passId : undefined,
          holder_name: p.name || undefined,
          holder_email: p.email || undefined,
          lines: kind === 'game' ? [{ product_id: productId, qty: p.qty }] : undefined,
        })
        ok++
        tickets += p.qty
      } catch (e: any) {
        failed.push({ row: p, why: e.message ?? 'Failed' })
      }
      setProgress((v) => v + 1)
    }
    setBusy(false)
    setResult({ ok, tickets, failed })
  }

  function downloadFailed() {
    downloadCsv('comp-import-needs-attention.csv', [
      ['Name', 'Email', 'Quantity', 'Problem'],
      ...bad.map((p) => [p.name, p.email, p.qty, p.problem ?? '']),
      ...(result?.failed ?? []).map((f) => [f.row.name, f.row.email, f.row.qty, f.why]),
    ])
  }

  if (result)
    return (
      <div className="page max-w-xl space-y-4">
        <h1 className="h1">Comp tickets sent</h1>
        <div className="card space-y-2">
          <p className="text-lg font-extrabold">{result.tickets} {result.tickets === 1 ? 'ticket' : 'tickets'} issued to {result.ok} {result.ok === 1 ? 'person' : 'people'}</p>
          <p className="text-sm text-slate-600">Anyone with an email gets their tickets by email, and they appear in their Bandwagon wallet.</p>
          {(result.failed.length > 0 || bad.length > 0) && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-semibold">{result.failed.length + bad.length} {result.failed.length + bad.length === 1 ? 'row was' : 'rows were'} not issued</p>
              <ul className="mt-1 list-disc pl-5">
                {bad.slice(0, 8).map((p) => <li key={p.n}>Row {p.n}: {p.problem}</li>)}
                {result.failed.slice(0, 8).map((f) => <li key={f.row.n}>Row {f.row.n}: {f.why}</li>)}
              </ul>
              <button className="mt-2 font-semibold underline" onClick={downloadFailed}>Download these rows</button>
            </div>
          )}
        </div>
        <Link to="/admin/orders" className="btn-primary w-full">Done</Link>
      </div>
    )

  return (
    <div className="page max-w-xl space-y-4">
      <Link to="/admin/orders/new?type=comp" className="text-sm font-semibold text-brand">← Comp tickets</Link>
      <h1 className="h1">Import comp tickets</h1>
      <p className="text-sm text-slate-600">Upload a CSV with one person per row, and each person is issued the ticket you choose below.</p>

      <div className="flex gap-2">
        <button type="button" className={kind === 'game' ? 'btn-primary' : 'btn-outline'} onClick={() => setKind('game')}>Single game</button>
        <button type="button" className={kind === 'season' ? 'btn-primary' : 'btn-outline'} onClick={() => setKind('season')}>Season ticket</button>
      </div>

      <div className="card space-y-4">
        {kind === 'game' ? (
          <>
            <Field label="Game">
              <select className="input" value={gameId} onChange={(e) => { setGameId(e.target.value); setProductId('') }}>
                <option value="">Choose a game…</option>
                {(games.data ?? []).map((g: any) => <option key={g.id} value={g.id}>{g.title} · {fmtDate(g.starts_at, 'America/Chicago')}</option>)}
              </select>
            </Field>
            {gameId && (
              <Field label="Ticket type" hint={left !== null ? `${left} left for this type.` : undefined}>
                <select className="input" value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">Choose a ticket type…</option>
                  {(products.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
          </>
        ) : (
          <Field label="Season ticket" hint="Everyone in the file gets one. An email is required for each person.">
            <select className="input" value={passId} onChange={(e) => setPassId(e.target.value)}>
              <option value="">Choose a season ticket…</option>
              {(passes.data ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Reason (required)" hint="Complimentary tickets are $0 and carry no Bandwagon fee.">
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason…</option>
            {COMP_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
      </div>

      <div className="card space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold">CSV file</span>
          <a className="text-sm font-semibold text-brand underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="comp-tickets-template.csv">Download template</a>
        </div>
        <p className="text-sm text-slate-500">Columns: <strong>Name</strong>, <strong>Email</strong> and <strong>Quantity</strong> (optional, defaults to 1). Up to {MAX_ROWS} people at a time.</p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
        {fileName && <p className="text-sm text-slate-500">{fileName}</p>}
      </div>

      {rows && (
        <div className="card space-y-3">
          <p className="font-bold">
            {good.length} ready{kind === 'game' ? ` · ${totalTickets} ${totalTickets === 1 ? 'ticket' : 'tickets'}` : ''}
            {bad.length > 0 && <span className="text-amber-700"> · {bad.length} to fix</span>}
          </p>
          <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Qty</th></tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.n} className={p.problem ? 'bg-amber-50' : ''}>
                    <td className="px-3 py-1.5 text-slate-500">{p.n}</td>
                    <td className="px-3 py-1.5">{p.name || '—'}</td>
                    <td className="px-3 py-1.5">{p.problem ? <span className="font-semibold text-amber-800">{p.problem}</span> : p.email || '—'}</td>
                    <td className="px-3 py-1.5">{p.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {bad.length > 0 && <p className="text-xs text-slate-500">Rows with a problem are skipped. You can fix them in your file and import them again.</p>}
        </div>
      )}

      <ErrorNote error={error} />
      <button className="btn-primary w-full" onClick={run} disabled={busy || !rows || good.length === 0}>
        {busy ? `Sending… ${progress} of ${good.length}` : `Issue ${kind === 'game' ? totalTickets : good.length} ${((kind === 'game' ? totalTickets : good.length) === 1) ? 'ticket' : 'tickets'}`}
      </button>
      {busy && <p className="text-center text-sm text-slate-500">Keep this page open until it finishes.</p>}
    </div>
  )
}
