import { FormEvent, useState } from 'react'
import { callFn, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, DEFAULT_TZ } from '../../lib/format'
import { ErrorNote, Field, Spinner, useAsync } from '../../components/ui'

const CATEGORIES = [
  { id: 'technical', label: 'Technical issue', hint: 'Something is broken or not working as expected.' },
  { id: 'billing', label: 'Billing or payments', hint: 'Fees, payouts, refunds, Stripe or a charge you don’t recognize.' },
  { id: 'other', label: 'Other platform issue', hint: 'Account access, a question, or anything else.' },
]
const STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'In progress', cls: 'bg-blue-100 text-blue-800' },
  resolved: { label: 'Resolved', cls: 'bg-green-100 text-green-800' },
}

export default function Support() {
  const { activeClub, user } = useAuth()
  const clubId = activeClub!.club_id
  const [category, setCategory] = useState('technical')
  const [subject, setSubject] = useState('')
  const [order, setOrder] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<{ ref: string; emailed: boolean } | null>(null)

  const history = useAsync(async () => {
    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, ticket_number, category, subject, status, created_at')
      .eq('club_id', clubId)
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) throw error
    return data ?? []
  }, [clubId, sent?.ref])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (subject.trim().length < 3) return setError('Add a short subject.')
    if (message.trim().length < 10) return setError('Tell us a little more about the issue.')
    setBusy(true)
    try {
      const r = await callFn('submit-support-ticket', {
        club_id: clubId,
        category,
        subject: subject.trim(),
        message: message.trim(),
        related_order: order.trim() || undefined,
        page_url: document.referrer && document.referrer.startsWith(window.location.origin) ? document.referrer : undefined,
      })
      setSent({ ref: r.ref, emailed: !!r.emailed })
      setSubject('')
      setOrder('')
      setMessage('')
    } catch (err: any) {
      setError(err.message)
    }
    setBusy(false)
  }

  const cat = CATEGORIES.find((c) => c.id === category)!

  return (
    <div className="page max-w-2xl space-y-6">
      <div>
        <h1 className="h1">Support</h1>
        <p className="mt-1 text-sm text-slate-600">Tell us what's going on and we'll get back to you by email, usually within one business day.</p>
      </div>

      {sent && (
        <div className="card space-y-2 border-green-200 bg-green-50" role="status">
          <p className="text-sm font-semibold text-green-800">Request sent</p>
          <p className="text-3xl font-extrabold tracking-wide text-ink">{sent.ref}</p>
          <p className="text-sm text-slate-700">
            {sent.emailed
              ? <>We've emailed a confirmation to <strong>{user?.email}</strong>. Keep the ticket number handy, and quote it if you reply.</>
              : <>We saved your request, but the confirmation email didn't go out. Please note this ticket number, and email <a className="font-semibold underline" href="mailto:support@bandwagontickets.com">support@bandwagontickets.com</a> if you don't hear from us.</>}
          </p>
          <button className="text-sm font-semibold text-brand" onClick={() => setSent(null)}>Send another request</button>
        </div>
      )}

      {!sent && (
        <form onSubmit={submit} className="card space-y-4">
          <Field label="What is this about?" hint={cat.hint}>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Subject">
            <input className="input" value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="A short summary" required />
          </Field>
          {category === 'billing' && (
            <Field label="Order number (optional)" hint="Found on the Orders page, like #7.">
              <input className="input" value={order} maxLength={40} onChange={(e) => setOrder(e.target.value)} />
            </Field>
          )}
          <Field label="Details" hint="What happened, what you expected, and the steps to reproduce it if you can. Please don't include passwords or card numbers.">
            <textarea className="input min-h-[160px] py-2" value={message} maxLength={5000} onChange={(e) => setMessage(e.target.value)} required />
          </Field>
          <p className="text-xs text-slate-500">Sending as <strong>{user?.email}</strong> for <strong>{activeClub!.club.name}</strong>. Our replies go to that address.</p>
          <ErrorNote error={error} />
          <button className="btn-primary w-full sm:w-auto" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
        </form>
      )}

      <section className="space-y-2">
        <h2 className="h2">Your requests</h2>
        {history.loading ? (
          <Spinner />
        ) : (history.data ?? []).length === 0 ? (
          <p className="text-sm text-slate-500">Nothing yet. Requests you send appear here.</p>
        ) : (
          <ul className="space-y-2">
            {(history.data ?? []).map((t: any) => (
              <li key={t.id} className="card flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-wide text-slate-500">BW-{t.ticket_number} · {CATEGORIES.find((c) => c.id === t.category)?.label}</p>
                  <p className="truncate font-semibold">{t.subject}</p>
                  <p className="text-xs text-slate-500">{fmtDate(t.created_at, DEFAULT_TZ)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${STATUS[t.status]?.cls ?? ''}`}>{STATUS[t.status]?.label ?? t.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
