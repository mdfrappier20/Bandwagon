import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { localInputToUtc } from '../lib/format'
import { parseCsv, parseDateOnly, parseTimeOnly } from '../lib/csv'
import { ErrorNote, Field, Modal } from './ui'

type FieldKey = 'opponent' | 'date' | 'time' | 'home_away' | 'venue' | 'competition' | 'title'
const FIELDS: { key: FieldKey; label: string; required?: boolean; guess: RegExp }[] = [
  { key: 'opponent', label: 'Opposing team', required: true, guess: /opponent|opposing|vs|versus|against|visitor|away team/i },
  { key: 'date', label: 'Date', required: true, guess: /^date|game date|match date|day/i },
  { key: 'time', label: 'Kick-off time', guess: /time|kick|start/i },
  { key: 'home_away', label: 'Home or away', guess: /home|away|h\/a|location type/i },
  { key: 'venue', label: 'Venue', guess: /venue|stadium|field|ground|location|site/i },
  { key: 'competition', label: 'Competition', guess: /competition|league|comp|division|type/i },
  { key: 'title', label: 'Game title (optional)', guess: /title|name|match$/i },
]

const TEMPLATE = 'Opponent,Date,Time,Home/Away,Venue,Competition\nSpringfield FC,2027-03-14,7:00 PM,Home,Main Stadium,League\nRiverside United,2027-03-21,2:30 PM,Away,Riverside Park,League\n'

function homeOrAway(v: string): boolean | null {
  const t = v.trim().toLowerCase()
  if (!t) return null
  if (/^(h|home|vs\.?|yes|true|1)$/.test(t)) return true
  if (/^(a|away|@|at|no|false|0)$/.test(t)) return false
  return null
}

export function GamesImport({
  open,
  onClose,
  clubId,
  clubName,
  teams,
  tz,
  onDone,
}: {
  open: boolean
  onClose: () => void
  clubId: string
  clubName: string
  teams: { id: string; name: string }[]
  tz: string
  onDone: (count: number) => void
}) {
  const [rows, setRows] = useState<string[][] | null>(null)
  const [fileName, setFileName] = useState('')
  const [map, setMap] = useState<Record<FieldKey, number>>({} as Record<FieldKey, number>)
  const [teamId, setTeamId] = useState('')
  const [defHome, setDefHome] = useState<'home' | 'away'>('home')
  const [defTime, setDefTime] = useState('19:00')
  const [status, setStatus] = useState<'draft' | 'on_sale'>('draft')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [firstRowIsHeader, setFirstRowIsHeader] = useState(true)

  function reset() {
    setRows(null)
    setFileName('')
    setError(null)
    setBusy(false)
  }
  function close() {
    reset()
    onClose()
  }

  async function onFile(f: File | null) {
    setError(null)
    if (!f) return
    if (f.size > 2_000_000) return setError('That file is too large. Keep it under 2 MB.')
    const parsed = parseCsv(await f.text())
    if (parsed.length < 2) return setError('We could not find any rows in that file. Is it a CSV with a header row?')
    if (parsed.length > 501) return setError('Please import 500 games or fewer at a time.')
    setRows(parsed)
    setFileName(f.name)
    const head = parsed[0]
    const m = {} as Record<FieldKey, number>
    const used = new Set<number>()
    for (const fl of FIELDS) {
      const i = head.findIndex((h, idx) => !used.has(idx) && fl.guess.test(h))
      m[fl.key] = i
      if (i >= 0) used.add(i)
    }
    setMap(m)
    setFirstRowIsHeader(true)
  }

  const header = rows?.[0] ?? []
  const body = useMemo(() => (rows ? (firstRowIsHeader ? rows.slice(1) : rows) : []), [rows, firstRowIsHeader])

  const parsed = useMemo(() => {
    const cell = (r: string[], k: FieldKey) => (map[k] >= 0 && map[k] != null ? (r[map[k]] ?? '').trim() : '')
    return body.map((r, idx) => {
      const opponent = cell(r, 'opponent')
      const rawDate = cell(r, 'date')
      const date = parseDateOnly(rawDate)
      const t1 = cell(r, 'time')
      // A time can also be written in the date cell, for example "3/14/2027 7:00 PM".
      const time = (t1 && parseTimeOnly(t1)) || parseTimeOnly(rawDate.replace(/^.*?\d{4}\D*/, '').trim() || '') || defTime
      const ha = homeOrAway(cell(r, 'home_away'))
      const problems: string[] = []
      if (!opponent) problems.push('no opponent')
      if (!date) problems.push('date not understood')
      const isHome = ha ?? defHome === 'home'
      const teamName = teams.find((t) => t.id === teamId)?.name ?? clubName
      const title = cell(r, 'title') || (opponent ? (isHome ? `${teamName} vs ${opponent}` : `${opponent} vs ${teamName}`) : '')
      return {
        n: idx + (firstRowIsHeader ? 2 : 1),
        problems,
        opponent,
        title,
        isHome,
        venue: cell(r, 'venue'),
        competition: cell(r, 'competition'),
        local: date ? `${date}T${time}` : '',
        date,
        time,
      }
    })
  }, [body, map, defHome, defTime, teamId, teams, clubName, firstRowIsHeader])

  const good = parsed.filter((p) => p.problems.length === 0)
  const bad = parsed.filter((p) => p.problems.length > 0)

  async function run() {
    setError(null)
    if (teams.length > 0 && !teamId) return setError('Choose which team these games are for.')
    if (good.length === 0) return setError('There are no valid rows to import.')
    setBusy(true)
    const insert = good.map((g) => ({
      club_id: clubId,
      team_id: teamId || null,
      title: g.title,
      opponent: g.opponent,
      competition: g.competition || null,
      is_home: g.isHome,
      venue: g.venue || null,
      starts_at: localInputToUtc(g.local, tz),
      status,
    }))
    const { error } = await supabase.from('games').insert(insert)
    setBusy(false)
    if (error) return setError(error.message)
    onDone(insert.length)
    reset()
  }

  return (
    <Modal open={open} onClose={close} title="Import games from CSV" wide>
      {!rows ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Upload a CSV file with one game per row. Next you choose which column is which and which of your teams the games are for.
          </p>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="input py-2" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
          <a
            className="inline-block text-sm font-semibold text-brand underline"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}
            download="games-template.csv"
          >
            Download an example CSV
          </a>
          <ErrorNote error={error} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{fileName} · {body.length} rows</span>
            <button className="shrink-0 font-semibold text-brand" onClick={reset}>Choose another file</button>
          </div>

          <Field label="Team (applies to all games)">
            {teams.length > 0 ? (
              <select className="input" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">Choose a team…</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            ) : (
              <p className="text-sm text-slate-500">No teams yet. <Link to="/admin/settings?tab=teams" className="font-semibold text-brand">Add teams in Settings</Link>, or import without one.</p>
            )}
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-brand" checked={firstRowIsHeader} onChange={(e) => setFirstRowIsHeader(e.target.checked)} />
            First row is a header
          </label>

          <div>
            <p className="label">Match your columns</p>
            <div className="space-y-2">
              {FIELDS.map((fl) => (
                <div key={fl.key} className="grid grid-cols-2 items-center gap-3">
                  <span className="text-sm font-semibold">{fl.label}{fl.required && <span className="text-red-600"> *</span>}</span>
                  <select
                    className="input"
                    aria-label={fl.label}
                    value={map[fl.key] ?? -1}
                    onChange={(e) => setMap((m) => ({ ...m, [fl.key]: Number(e.target.value) }))}
                  >
                    <option value={-1}>Don't import</option>
                    {header.map((h, i) => <option key={i} value={i}>{firstRowIsHeader ? h || `Column ${i + 1}` : `Column ${i + 1} (${(rows[0][i] ?? '').slice(0, 18)})`}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Home or away" hint="Used when a row has no value.">
              <select className="input" value={defHome} onChange={(e) => setDefHome(e.target.value as any)}>
                <option value="home">Home</option>
                <option value="away">Away</option>
              </select>
            </Field>
            <Field label="Default kick-off" hint="Used when a row has no time.">
              <input type="time" className="input" value={defTime} onChange={(e) => setDefTime(e.target.value || '19:00')} />
            </Field>
            <Field label="Tickets" hint="You can change this per game later.">
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value as any)}>
                <option value="draft">Hidden for now</option>
                <option value="on_sale">On sale</option>
              </select>
            </Field>
          </div>

          <div>
            <p className="label">Preview ({good.length} ready{bad.length ? `, ${bad.length} will be skipped` : ''})</p>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 text-sm">
              {parsed.slice(0, 50).map((p) => (
                <div key={p.n} className={`rounded-lg px-2 py-1.5 ${p.problems.length ? 'bg-red-50 text-red-700' : 'bg-slate-50'}`}>
                  <p className="truncate font-semibold">{p.title || `Row ${p.n}`}</p>
                  <p className="truncate text-xs">
                    {p.problems.length ? `Row ${p.n}: ${p.problems.join(', ')}` : `${p.date} · ${p.time} · ${p.isHome ? 'Home' : 'Away'}${p.venue ? ` · ${p.venue}` : ''}`}
                  </p>
                </div>
              ))}
              {parsed.length > 50 && <p className="px-2 text-xs text-slate-500">…and {parsed.length - 50} more rows.</p>}
            </div>
          </div>

          <ErrorNote error={error} />
          <div className="flex justify-end gap-2">
            <button className="btn-outline" onClick={close}>Cancel</button>
            <button className="btn-primary" onClick={run} disabled={busy || good.length === 0}>
              {busy ? 'Importing…' : `Import ${good.length} game${good.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
