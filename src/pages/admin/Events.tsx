import { useEffect, useState } from 'react'
import { supabase, publicImage, uploadClubImage } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { DEFAULT_TZ, fmtDate, fmtTime, localInputToUtc, utcToLocalInput } from '../../lib/format'
import { httpsUrl } from '../../lib/events'
import { Empty, ErrorNote, Field, Spinner, Toggle } from '../../components/ui'

type Ev = {
  id?: string; key: string; title: string; description: string; online: boolean; starts: string; ends: string
  address: string; onlineUrl: string; signupUrl: string; images: string[]; newFiles: File[]; published: boolean
}
const blank = (): Ev => ({ key: `new-${Date.now()}`, title: '', description: '', online: false, starts: '', ends: '', address: '', onlineUrl: '', signupUrl: '', images: [], newFiles: [], published: true })

export default function Events() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const [rows, setRows] = useState<Ev[] | null>(null)
  const [tz, setTz] = useState(DEFAULT_TZ)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    ;(async () => {
      const [e, s] = await Promise.all([
        supabase.from('club_events').select('*').eq('club_id', clubId).order('starts_at', { ascending: false }),
        supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
      ])
      if (e.error) return setError(e.error.message)
      const zone = (s.data as any)?.timezone || DEFAULT_TZ
      setTz(zone)
      setRows((e.data ?? []).map((r: any) => ({
        id: r.id, key: r.id, title: r.title, description: r.description ?? '', online: r.is_online,
        starts: utcToLocalInput(r.starts_at, zone), ends: r.ends_at ? utcToLocalInput(r.ends_at, zone) : '',
        address: r.address ?? '', onlineUrl: r.online_url ?? '', signupUrl: r.signup_url ?? '', images: r.image_paths ?? [], newFiles: [], published: r.published,
      })))
    })()
  }, [clubId])

  const patch = (i: number, p: Partial<Ev>) => setRows((l) => (l ? l.map((x, j) => (j === i ? { ...x, ...p } : x)) : l))
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 3500) }

  function addFiles(i: number, list: FileList | null) {
    if (!list) return
    const r = rows![i]
    const files = [...list]
    for (const f of files) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) return setError('Images must be PNG, JPG or WebP.')
      if (f.size > 2 * 1024 * 1024) return setError('Each image must be under 2 MB.')
    }
    if (r.images.length + r.newFiles.length + files.length > 6) return setError('You can add up to 6 images.')
    setError(null)
    patch(i, { newFiles: [...r.newFiles, ...files] })
  }

  async function save(i: number) {
    const r = rows![i]
    setError(null)
    if (!r.title.trim()) return setError('Give the event a title.')
    if (!r.starts) return setError('Choose when the event starts.')
    if (r.ends && r.ends < r.starts) return setError('The event cannot end before it starts.')
    if (!r.online && !r.address.trim()) return setError('Add the address of the event, or switch it to an online event.')
    let onlineUrl = '', signupUrl = ''
    try {
      onlineUrl = r.online ? httpsUrl(r.onlineUrl) : ''
      if (r.online && !onlineUrl) return setError('Add the link people use to join online.')
    } catch {
      return setError("The online link doesn't look right. Paste the full web address.")
    }
    try {
      signupUrl = httpsUrl(r.signupUrl)
    } catch {
      return setError("The signup link doesn't look right. Paste the full web address.")
    }
    setBusy(true)
    try {
      const uploaded: string[] = []
      for (const f of r.newFiles) uploaded.push(await uploadClubImage(clubId, f, 'event'))
      const row = {
        club_id: clubId, title: r.title.trim(), description: r.description.trim() || null, is_online: r.online,
        starts_at: localInputToUtc(r.starts, tz), ends_at: r.ends ? localInputToUtc(r.ends, tz) : null,
        address: r.online ? null : r.address.trim(), online_url: onlineUrl || null, signup_url: signupUrl || null,
        image_paths: [...r.images, ...uploaded], published: r.published,
      }
      const q = r.id ? supabase.from('club_events').update(row).eq('id', r.id).select('id').single() : supabase.from('club_events').insert(row).select('id').single()
      const { data, error } = await q
      if (error) throw error
      patch(i, { id: data.id, key: data.id, images: row.image_paths, newFiles: [], onlineUrl, signupUrl })
      setOpen(null)
      flash(r.published ? 'Event saved. Fans can see it on your club page.' : 'Event saved as hidden.')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(i: number) {
    const r = rows![i]
    if (r.id) {
      if (!window.confirm(`Delete "${r.title}"?`)) return
      const { error } = await supabase.from('club_events').delete().eq('id', r.id)
      if (error) return setError(error.message)
    }
    setRows((l) => l!.filter((_, j) => j !== i))
    setOpen(null)
  }

  if (!rows) return error ? <div className="page"><ErrorNote error={error} /></div> : <Spinner />
  const sorted = rows.map((r, i) => ({ r, i })).sort((a, b) => (a.r.starts < b.r.starts ? 1 : -1))

  return (
    <div className="page max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="h1">Events</h1>
          <p className="text-sm text-slate-500">Fundraisers, socials, camps and other non-game events. They show on an Events tab on your club page.</p>
        </div>
        <button className="btn-primary shrink-0" onClick={() => { const b = blank(); setRows((l) => [b, ...(l ?? [])]); setOpen(b.key) }}>+ New event</button>
      </div>
      <ErrorNote error={error} />
      {msg && <p className="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-700">{msg}</p>}
      {rows.length === 0 && <Empty title="No events yet">Add a fundraiser or community event and fans will see it on your club page.</Empty>}
      {sorted.map(({ r, i }) => {
        const past = r.starts && new Date(localInputToUtc(r.ends || r.starts, tz)).getTime() < Date.now()
        const iso = r.starts ? localInputToUtc(r.starts, tz) : ''
        return (
          <div key={r.key} className="card space-y-3">
            <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => { setError(null); setOpen(open === r.key ? null : r.key) }}>
              <span className="min-w-0">
                <span className="block truncate font-extrabold">{r.title || 'New event'}</span>
                <span className="block text-sm text-slate-500">
                  {iso ? `${fmtDate(iso, tz)} · ${fmtTime(iso, tz)}` : 'No date yet'} · {r.online ? 'Online' : 'In person'}
                  {past && ' · Past'}
                  {!r.published && ' · Hidden'}
                </span>
              </span>
              <span className="text-slate-400">{open === r.key ? '▲' : '▼'}</span>
            </button>
            {open === r.key && (
              <div className="space-y-3">
                <Field label="Event name"><input className="input" value={r.title} maxLength={150} onChange={(e) => patch(i, { title: e.target.value })} placeholder="Spring fundraiser dinner" /></Field>
                <Field label="Type">
                  <div className="grid grid-cols-2 gap-2">
                    {[false, true].map((v) => (
                      <button key={String(v)} type="button" onClick={() => patch(i, { online: v })} className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${r.online === v ? 'border-brand bg-brand/5 text-brand' : 'border-slate-200 text-slate-600'}`}>
                        {v ? 'Online event' : 'In person'}
                      </button>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Starts" hint={`Time zone: ${tz}`}><input className="input" type="datetime-local" value={r.starts} onChange={(e) => patch(i, { starts: e.target.value })} /></Field>
                  <Field label="Ends (optional)"><input className="input" type="datetime-local" value={r.ends} onChange={(e) => patch(i, { ends: e.target.value })} /></Field>
                </div>
                {r.online ? (
                  <Field label="Link to join online" hint="The video call, livestream or event page."><input className="input" type="url" inputMode="url" value={r.onlineUrl} onChange={(e) => patch(i, { onlineUrl: e.target.value })} placeholder="https://zoom.us/j/..." /></Field>
                ) : (
                  <Field label="Address"><input className="input" value={r.address} maxLength={300} onChange={(e) => patch(i, { address: e.target.value })} placeholder="123 Main St, Columbia, MO" /></Field>
                )}
                <Field label="Signup link (optional)" hint="Where people register or buy tickets, if you use another site."><input className="input" type="url" inputMode="url" value={r.signupUrl} onChange={(e) => patch(i, { signupUrl: e.target.value })} placeholder="https://..." /></Field>
                <Field label="Details"><textarea className="input min-h-[120px] py-2" maxLength={5000} value={r.description} onChange={(e) => patch(i, { description: e.target.value })} placeholder="What it is, who it's for, what to bring, where the money goes…" /></Field>
                <div>
                  <span className="label">Images (up to 6)</span>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {r.images.map((p) => (
                      <div key={p} className="relative">
                        <img src={publicImage(p) ?? ''} alt="" className="h-20 w-20 rounded-lg object-cover" />
                        <button type="button" aria-label="Remove image" className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-ink text-xs text-white" onClick={() => patch(i, { images: r.images.filter((x) => x !== p) })}>✕</button>
                      </div>
                    ))}
                    {r.newFiles.map((f, k) => (
                      <div key={k} className="relative">
                        <img src={URL.createObjectURL(f)} alt="" className="h-20 w-20 rounded-lg object-cover" />
                        <button type="button" aria-label="Remove image" className="absolute -right-1 -top-1 h-6 w-6 rounded-full bg-ink text-xs text-white" onClick={() => patch(i, { newFiles: r.newFiles.filter((_, j) => j !== k) })}>✕</button>
                      </div>
                    ))}
                    {r.images.length + r.newFiles.length < 6 && (
                      <label className="flex h-20 w-20 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-2xl text-slate-400">
                        +
                        <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" onChange={(e) => { addFiles(i, e.target.files); e.target.value = '' }} />
                      </label>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">PNG, JPG or WebP, under 2 MB each. The first image is the main one.</p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Show on my club page</span>
                  <Toggle checked={r.published} onChange={(v) => patch(i, { published: v })} label="Show on my club page" />
                </div>
                <div className="flex gap-2">
                  <button className="btn-primary flex-1" onClick={() => save(i)} disabled={busy}>{busy ? 'Saving…' : 'Save event'}</button>
                  <button className="btn-secondary" onClick={() => remove(i)} disabled={busy}>{r.id ? 'Delete' : 'Cancel'}</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
