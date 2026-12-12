import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { httpsUrl } from '../../lib/events'
import { Empty, ErrorNote, Field, Spinner } from '../../components/ui'

type Row = { id?: string; key: string; title: string; url: string; description: string }

export default function ClubLinks() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('club_links').select('*').eq('club_id', clubId).order('sort_order').order('created_at').then(({ data, error }) => {
      if (error) return setError(error.message)
      setRows((data ?? []).map((r: any) => ({ id: r.id, key: r.id, title: r.title, url: r.url, description: r.description ?? '' })))
    })
  }, [clubId])

  const patch = (i: number, p: Partial<Row>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.title.trim()) return setError('Give the link a title.')
    let url = ''
    try {
      url = httpsUrl(r.url)
    } catch {
      return setError("That web address doesn't look right.")
    }
    if (!url) return setError('Add the web address for this link.')
    const row = { club_id: clubId, title: r.title.trim(), url, description: r.description.trim() || null, sort_order: i }
    const res = r.id ? await supabase.from('club_links').update(row).eq('id', r.id).select('id').single() : await supabase.from('club_links').insert(row).select('id').single()
    if (res.error) return setError(res.error.message)
    patch(i, { id: res.data.id, key: res.data.id, url })
    setMsg(`${row.title} saved.`)
    setTimeout(() => setMsg(null), 3500)
  }

  async function remove(i: number) {
    const r = rows![i]
    if (!r.id) return setRows((l) => l!.filter((_, j) => j !== i))
    if (!window.confirm(`Remove "${r.title}"?`)) return
    const { error } = await supabase.from('club_links').delete().eq('id', r.id)
    if (error) return setError(error.message)
    setRows((l) => l!.filter((_, j) => j !== i))
  }

  if (!rows) return error ? <ErrorNote error={error} /> : <Spinner />
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Links to your merch store, partner teams or anything else fans might want. They show on a Links tab on your club page.</p>
      {rows.length === 0 && <Empty title="No links yet">Add a link to your merch shop or another team.</Empty>}
      {rows.map((r, i) => (
        <div key={r.key} className="card space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Title"><input className="input" maxLength={100} value={r.title} onChange={(e) => patch(i, { title: e.target.value })} placeholder="Club merch store" /></Field>
            <Field label="Web address"><input className="input" type="url" inputMode="url" value={r.url} onChange={(e) => patch(i, { url: e.target.value })} placeholder="https://..." /></Field>
          </div>
          <Field label="Short description (optional)"><input className="input" maxLength={300} value={r.description} onChange={(e) => patch(i, { description: e.target.value })} placeholder="Jerseys, scarves and more" /></Field>
          <div className="flex items-center justify-end gap-2">
            <button className="min-h-[40px] px-2 text-sm font-semibold text-red-600" onClick={() => remove(i)}>Delete</button>
            <button className="btn-primary min-h-[40px]" onClick={() => save(i)}>Save</button>
          </div>
        </div>
      ))}
      <ErrorNote error={error} />
      {msg && <p className="text-sm font-semibold text-green-700">{msg}</p>}
      <button className="btn-outline w-full" onClick={() => setRows((l) => [...(l ?? []), { key: `new-${Date.now()}`, title: '', url: '', description: '' }])}>+ Add link</button>
    </div>
  )
}
