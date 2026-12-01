import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '../../lib/supabase'
import { brandVars } from '../../lib/brand'
import { clubTz } from '../../lib/club'
import { fmtDate, fmtTime } from '../../lib/format'
import { useAuth } from '../../lib/auth'
import { Crest, Empty, ErrorNote, Spinner, useAsync } from '../../components/ui'

export function QR({ value, size = 280 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    // High contrast, generous quiet zone: readable in bright sun and by older scanners.
    QRCode.toDataURL(value, { width: size * 2, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } }).then(setSrc)
  }, [value, size])
  return src ? <img src={src} alt="Ticket QR code" width={size} height={size} /> : <div style={{ width: size, height: size }} />
}

function TicketScreen({ t, onClose }: { t: any; onClose: () => void }) {
  const tz = clubTz(t.clubs)
  return (
    <div style={brandVars(t.clubs.primary_color, t.clubs.secondary_color)} className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-white">
      <div className="safe-top flex items-center justify-between bg-brand px-4 py-3 text-onbrand">
        <div className="flex min-w-0 items-center gap-2">
          <Crest path={t.clubs.logo_path} name={t.clubs.name} size={36} />
          <span className="truncate font-bold">{t.clubs.name}</span>
        </div>
        <button className="btn-outline min-h-[40px] px-3 text-ink" onClick={onClose}>Close</button>
      </div>
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center gap-4 px-4 py-6 text-center">
        <h2 className="text-xl font-extrabold">{t.games.title}</h2>
        <p className="text-sm text-slate-600">
          {fmtDate(t.games.starts_at, tz, { weekday: 'long' })} · {fmtTime(t.games.starts_at, tz)}
          {t.games.venue ? <><br />{t.games.venue}</> : null}
        </p>
        <div className="rounded-2xl border-4 border-brand bg-white p-3">
          <QR value={t.qr_token} />
        </div>
        {t.status === 'used' && <span className="badge bg-amber-100 text-amber-800">Already scanned</span>}
        {t.status === 'void' && <span className="badge bg-red-100 text-red-700">Cancelled</span>}
        <div className="w-full rounded-xl bg-slate-50 p-3 text-left text-sm">
          <p><span className="text-slate-500">Ticket</span> <strong>{t.ticket_products?.name ?? t.season_passes?.name ?? (t.membership_id ? `${t.membership_plans?.name ?? 'Membership'} (member ticket)` : 'Ticket')}</strong></p>
          {t.holder_name && <p><span className="text-slate-500">Holder</span> <strong>{t.holder_name}</strong></p>}
        </div>
        <p className="text-xs text-slate-500">Turn your screen brightness up and show this code at the gate.</p>
      </div>
    </div>
  )
}

export default function Wallet() {
  const { user } = useAuth()
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
  const [open, setOpen] = useState<any>(null)

  const tickets = useAsync(async () => {
    const { data, error } = await supabase
      .from('tickets')
      .select(
        'id, qr_token, status, holder_name, game_id, membership_id, games(id, title, starts_at, venue), ticket_products(name), season_passes(name), membership_plans(name), clubs(name, logo_path, primary_color, secondary_color, club_settings(timezone))',
      )
      .eq('holder_id', user!.id)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  }, [user?.id])

  if (tickets.loading) return <Spinner />
  if (tickets.error) return <div className="page"><ErrorNote error={tickets.error} /></div>

  const cutoff = Date.now() - 6 * 3600 * 1000
  const all = (tickets.data ?? []).filter((t: any) => t.games)
  const list = all.filter((t: any) => (new Date(t.games.starts_at).getTime() >= cutoff) === (tab === 'upcoming'))
  list.sort((a: any, b: any) => (new Date(a.games.starts_at).getTime() - new Date(b.games.starts_at).getTime()) * (tab === 'upcoming' ? 1 : -1))

  // Group by game so one match with several tickets reads as one block.
  const groups = new Map<string, any[]>()
  for (const t of list) groups.set(t.game_id, [...(groups.get(t.game_id) ?? []), t])

  return (
    <div className="page max-w-xl space-y-4">
      <h1 className="h1">My tickets</h1>
      <div className="flex gap-2" role="tablist">
        {(['upcoming', 'past'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`${tab === k ? 'btn-primary' : 'btn-outline'} capitalize`}>
            {k}
          </button>
        ))}
      </div>
      {groups.size === 0 ? (
        <Empty title={tab === 'upcoming' ? 'No upcoming tickets' : 'No past tickets'} />
      ) : (
        [...groups.values()].map((ts) => {
          const g = ts[0].games
          const tz = clubTz(ts[0].clubs)
          return (
            <section key={ts[0].game_id} style={brandVars(ts[0].clubs.primary_color, ts[0].clubs.secondary_color)} className="card space-y-3">
              <div className="flex items-center gap-3">
                <Crest path={ts[0].clubs.logo_path} name={ts[0].clubs.name} size={44} />
                <div className="min-w-0">
                  <p className="truncate font-bold">{g.title}</p>
                  <p className="text-sm text-slate-500">{fmtDate(g.starts_at, tz)} · {fmtTime(g.starts_at, tz)}</p>
                </div>
              </div>
              {ts.map((t: any) => (
                <button key={t.id} onClick={() => setOpen(t)} className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-slate-200 px-3 text-left hover:border-brand">
                  <span>
                    <span className="block font-semibold">{t.ticket_products?.name ?? t.season_passes?.name ?? (t.membership_id ? `${t.membership_plans?.name ?? 'Membership'} (member ticket)` : 'Ticket')}</span>
                    {t.holder_name && <span className="block text-xs text-slate-500">{t.holder_name}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    {t.status !== 'valid' && <span className="badge">{t.status === 'used' ? 'Scanned' : 'Cancelled'}</span>}
                    <span className="font-bold text-brand">Show QR</span>
                  </span>
                </button>
              ))}
            </section>
          )
        })
      )}
      {open && <TicketScreen t={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
