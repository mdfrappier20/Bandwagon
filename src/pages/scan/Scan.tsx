import { useCallback, useEffect, useRef, useState } from 'react'
import QrScanner from 'qr-scanner'
import { callFn, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { DEFAULT_TZ, fmtDate, fmtTime } from '../../lib/format'
import { ErrorNote, Spinner, useAsync } from '../../components/ui'

interface ScanOutcome {
  result: 'valid' | 'already_used' | 'void' | 'wrong_game' | 'not_found'
  ticket_type?: string
  holder_name?: string
  scanned_at?: string
  game_title?: string
}

const SKIN: Record<ScanOutcome['result'], { bg: string; title: string }> = {
  valid: { bg: 'bg-green-600', title: 'ADMIT' },
  already_used: { bg: 'bg-red-600', title: 'ALREADY SCANNED' },
  void: { bg: 'bg-red-600', title: 'TICKET CANCELLED' },
  wrong_game: { bg: 'bg-amber-500', title: 'WRONG GAME' },
  not_found: { bg: 'bg-red-600', title: 'INVALID TICKET' },
}

export default function Scan() {
  const { activeClub } = useAuth()
  const clubId = activeClub!.club_id
  const videoRef = useRef<HTMLVideoElement>(null)
  const scannerRef = useRef<QrScanner | null>(null)
  const gameRef = useRef('')
  const busyRef = useRef(false)
  const lastRef = useRef({ token: '', at: 0 })

  const [gameId, setGameId] = useState('')
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null)
  const [counts, setCounts] = useState({ sold: 0, scanned: 0 })
  const [camError, setCamError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [camOn, setCamOn] = useState(false)

  // If camera access was already granted, start right away. Otherwise wait for a tap,
  // because phones only show the permission prompt for a deliberate button press.
  useEffect(() => {
    let cancelled = false
    ;(navigator as any).permissions?.query({ name: 'camera' as PermissionName })
      .then((p: PermissionStatus) => { if (!cancelled && p.state === 'granted') setCamOn(true) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const games = useAsync(async () => {
    const from = new Date(Date.now() - 24 * 3600e3).toISOString()
    const [g, s] = await Promise.all([
      supabase.from('games').select('id, title, starts_at').eq('club_id', clubId).neq('status', 'draft').neq('status', 'cancelled').gte('starts_at', from).order('starts_at').limit(30),
      supabase.from('club_settings').select('timezone').eq('club_id', clubId).maybeSingle(),
    ])
    return { games: g.data ?? [], tz: s.data?.timezone ?? DEFAULT_TZ }
  }, [clubId])

  // Default to today's game: the one closest to now.
  useEffect(() => {
    const list = games.data?.games
    if (!list?.length || gameId) return
    const now = Date.now()
    const best = [...list].sort((a: any, b: any) => Math.abs(new Date(a.starts_at).getTime() - now) - Math.abs(new Date(b.starts_at).getTime() - now))[0]
    setGameId(best.id)
  }, [games.data, gameId])

  useEffect(() => {
    gameRef.current = gameId
  }, [gameId])

  const refreshCounts = useCallback(async () => {
    if (!gameRef.current) return
    const base = () => supabase.from('tickets').select('id', { count: 'exact', head: true }).eq('game_id', gameRef.current)
    const [sold, scanned] = await Promise.all([base().in('status', ['valid', 'used']), base().eq('status', 'used')])
    setCounts({ sold: sold.count ?? 0, scanned: scanned.count ?? 0 })
  }, [])

  useEffect(() => {
    refreshCounts()
  }, [gameId, refreshCounts])

  const submit = useCallback(
    async (token: string) => {
      if (busyRef.current || !gameRef.current) return
      const now = Date.now()
      if (token === lastRef.current.token && now - lastRef.current.at < 3000) return // same code still in view
      lastRef.current = { token, at: now }
      busyRef.current = true
      setError(null)
      try {
        const r = await callFn<ScanOutcome>('scan-ticket', { token, game_id: gameRef.current })
        setOutcome(r)
        navigator.vibrate?.(r.result === 'valid' ? 60 : [120, 60, 120])
        refreshCounts()
      } catch (e: any) {
        setError(e.message)
        busyRef.current = false
      }
    },
    [refreshCounts],
  )

  function dismiss() {
    setOutcome(null)
    busyRef.current = false
  }

  // Valid scans dismiss themselves quickly so the queue keeps moving; rejections wait for a tap.
  useEffect(() => {
    if (outcome?.result !== 'valid') return
    const t = setTimeout(dismiss, 1600)
    return () => clearTimeout(t)
  }, [outcome])

  useEffect(() => {
    if (!videoRef.current || manual || !camOn) return
    const scanner = new QrScanner(videoRef.current, (r) => submit(r.data), {
      preferredCamera: 'environment',
      highlightScanRegion: true,
      highlightCodeOutline: true,
      maxScansPerSecond: 5,
      returnDetailedScanResult: true,
    })
    scannerRef.current = scanner
    scanner.start().then(() => setCamError(null)).catch((e) => {
      const msg = String(e?.name ?? e)
      setCamOn(false)
      setCamError(
        /NotAllowed|Permission/i.test(msg)
          ? 'Camera access is blocked. Tap the lock or "aA" icon in your browser address bar, set Camera to Allow, then tap Turn on camera again.'
          : /NotFound|Camera not found/i.test(msg)
            ? 'No camera was found on this device. Use manual search instead.'
            : 'The camera could not start. Check that no other app is using it, then try again, or use manual search.',
      )
    })
    return () => {
      scanner.stop()
      scanner.destroy()
      scannerRef.current = null
    }
  }, [submit, manual, camOn])

  if (games.loading) return <Spinner label="Loading games…" />
  const tz = games.data?.tz ?? DEFAULT_TZ

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 p-3">
      <select
        className="input text-ink"
        aria-label="Game to scan for"
        value={gameId}
        onChange={(e) => setGameId(e.target.value)}
      >
        {(games.data?.games ?? []).length === 0 && <option value="">No games to scan for</option>}
        {(games.data?.games ?? []).map((g: any) => (
          <option key={g.id} value={g.id}>{g.title} · {fmtDate(g.starts_at, tz)} {fmtTime(g.starts_at, tz)}</option>
        ))}
      </select>

      <div className="flex items-center justify-between rounded-xl bg-white/10 px-4 py-3">
        <span className="text-sm text-white/70">Scanned / sold</span>
        <span className="text-2xl font-extrabold" aria-live="polite">{counts.scanned} / {counts.sold}</span>
      </div>

      {!manual ? (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} className="aspect-square w-full object-cover" muted playsInline />
          {!camOn && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-6 text-center">
              {camError && <p className="text-sm">{camError}</p>}
              <p className="text-sm text-white/70">Bandwagon needs your camera to scan tickets.</p>
              <button className="btn-primary" onClick={() => { setCamError(null); setCamOn(true) }}>Turn on camera</button>
            </div>
          )}
        </div>
      ) : (
        <ManualSearch gameId={gameId} onAdmit={submit} />
      )}

      <ErrorNote error={error} />
      <button className="btn-outline text-ink" onClick={() => { setManual((m) => !m); setCamError(null) }}>
        {manual ? 'Back to camera' : 'Search by name or order number'}
      </button>

      {outcome && (
        <button onClick={dismiss} className={`${SKIN[outcome.result].bg} fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6 text-center text-white`} aria-live="assertive">
          <span className="text-5xl font-black tracking-tight sm:text-6xl">{SKIN[outcome.result].title}</span>
          {outcome.ticket_type && <span className="text-2xl font-bold">{outcome.ticket_type}</span>}
          {outcome.holder_name && <span className="text-lg">{outcome.holder_name}</span>}
          {outcome.result === 'already_used' && outcome.scanned_at && <span className="text-xl">at {fmtTime(outcome.scanned_at, tz)}</span>}
          {outcome.result === 'wrong_game' && outcome.game_title && <span className="text-lg">This ticket is for {outcome.game_title}</span>}
          <span className="mt-6 text-sm opacity-80">Tap to continue</span>
        </button>
      )}
    </div>
  )
}

function ManualSearch({ gameId, onAdmit }: { gameId: string; onAdmit: (token: string) => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [busy, setBusy] = useState(false)

  async function search() {
    if (!q.trim() || !gameId) return
    setBusy(true)
    const term = q.trim().replace('#', '')
    const sel = 'id, qr_token, status, holder_name, holder_email, ticket_products(name), orders(order_number)'
    let list: any[] = []
    if (/^\d+$/.test(term)) {
      const { data: o } = await supabase.from('orders').select('id').eq('order_number', parseInt(term, 10))
      if (o?.length) {
        const { data } = await supabase.from('tickets').select(sel).eq('game_id', gameId).in('order_id', o.map((x: any) => x.id))
        list = data ?? []
      }
    }
    if (!list.length) {
      const safe = term.replace(/[%,()]/g, '')
      const { data } = await supabase.from('tickets').select(sel).eq('game_id', gameId).or(`holder_name.ilike.%${safe}%,holder_email.ilike.%${safe}%`).limit(25)
      list = data ?? []
    }
    setRows(list)
    setBusy(false)
  }

  return (
    <div className="space-y-2 text-ink">
      <div className="flex gap-2">
        <input className="input" placeholder="Name, email or order #" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        <button className="btn-accent" onClick={search} disabled={busy}>Search</button>
      </div>
      {rows.map((t) => (
        <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{t.holder_name || t.holder_email || 'Ticket'}</p>
            <p className="text-xs text-slate-500">{t.ticket_products?.name} · order #{t.orders?.order_number} · {t.status}</p>
          </div>
          {t.status === 'valid' && <button className="btn-primary min-h-[40px] px-3" onClick={() => onAdmit(t.qr_token)}>Admit</button>}
        </div>
      ))}
    </div>
  )
}
