import { useState } from 'react'
import { Modal, ErrorNote } from './ui'
import { tagCounts, tagCustomers, type TagMap } from '../lib/customerTags'

export function TagChips({ tags, className = '' }: { tags?: string[]; className?: string }) {
  if (!tags || tags.length === 0) return null
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {tags.map((t) => (
        <span key={t} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t}</span>
      ))}
    </span>
  )
}

/** Add or remove tags for one or many customers (identified by email). */
export function TagModal({ open, onClose, clubId, emails, map, onDone }: {
  open: boolean
  onClose: () => void
  clubId: string
  emails: string[]
  map: TagMap
  onDone: (msg: string) => void
}) {
  const [text, setText] = useState('')
  const [add, setAdd] = useState<string[]>([])
  const [remove, setRemove] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const keys = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))]
  const here = tagCounts(Object.fromEntries(keys.filter((k) => map[k]).map((k) => [k, map[k]])))
  const all = tagCounts(map)
  const has = (list: string[], t: string) => list.some((x) => x.toLowerCase() === t.toLowerCase())

  function push(raw: string) {
    const parts = raw.split(',').map((s) => s.trim().replace(/\s+/g, ' ').slice(0, 30)).filter(Boolean)
    setAdd((p) => {
      const n = [...p]
      for (const t of parts) if (!has(n, t)) n.push(t)
      return n
    })
    setRemove((p) => p.filter((x) => !parts.some((t) => t.toLowerCase() === x.toLowerCase())))
    setText('')
  }
  const toggleRemove = (t: string) => setRemove((p) => (has(p, t) ? p.filter((x) => x.toLowerCase() !== t.toLowerCase()) : [...p, t]))

  function close() {
    if (busy) return
    setText(''); setAdd([]); setRemove([]); setErr(null)
    onClose()
  }

  async function save() {
    const pending = text.trim()
    const toAdd = pending ? [...add, ...pending.split(',').map((s) => s.trim()).filter(Boolean)] : add
    if (toAdd.length === 0 && remove.length === 0) return close()
    setBusy(true)
    setErr(null)
    try {
      await tagCustomers(clubId, keys, toAdd, remove)
      const n = keys.length
      onDone(`Updated tags for ${n} customer${n === 1 ? '' : 's'}.`)
      setText(''); setAdd([]); setRemove([])
      onClose()
    } catch (e: any) {
      setErr(e.message ?? 'Could not update tags.')
    }
    setBusy(false)
  }

  const suggestions = all.filter((s) => !has(add, s.tag)).slice(0, 12)
  return (
    <Modal open={open} onClose={close} title={keys.length === 1 ? 'Customer tags' : `Tags for ${keys.length} customers`}>
      <div className="space-y-4 text-sm">
        {keys.length === 1 && <p className="truncate text-slate-500">{keys[0]}</p>}
        <div>
          <label className="mb-1 block font-semibold" htmlFor="tag-input">Add tags</label>
          <div className="flex gap-2">
            <input
              id="tag-input"
              className="input"
              placeholder="e.g. VIP, Sponsor"
              value={text}
              maxLength={60}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); push(text) } }}
            />
            <button className="btn-outline" type="button" onClick={() => push(text)} disabled={!text.trim()}>Add</button>
          </div>
          {add.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {add.map((t) => (
                <button key={t} type="button" onClick={() => setAdd((p) => p.filter((x) => x !== t))} className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">+ {t} ✕</button>
              ))}
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">Used before:</span>
              {suggestions.map((s) => (
                <button key={s.tag} type="button" onClick={() => push(s.tag)} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">{s.tag}</button>
              ))}
            </div>
          )}
        </div>
        {here.length > 0 && (
          <div>
            <p className="mb-1 font-semibold">{keys.length === 1 ? 'Current tags' : 'Tags on these customers'} <span className="font-normal text-slate-500">· tap to remove</span></p>
            <div className="flex flex-wrap gap-1.5">
              {here.map((s) => {
                const off = has(remove, s.tag)
                return (
                  <button key={s.tag} type="button" onClick={() => toggleRemove(s.tag)} className={`rounded-full px-2.5 py-1 text-xs font-bold ${off ? 'bg-red-100 text-red-700 line-through' : 'bg-slate-100 text-slate-700'}`}>
                    {s.tag}{keys.length > 1 ? ` (${s.count})` : ''}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        <ErrorNote error={err} />
        <div className="flex justify-end gap-2">
          <button className="btn-outline" onClick={close} disabled={busy}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save tags'}</button>
        </div>
      </div>
    </Modal>
  )
}
