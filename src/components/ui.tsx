import { useEffect, useState, type ReactNode } from 'react'
import { publicImage } from '../lib/supabase'

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-slate-500" role="status">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand" />
      {label && <span className="text-sm">{label}</span>}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <img src="/logo-mark.png" alt="" className="h-12 w-12 opacity-30" />
      <p className="font-semibold text-slate-700">{title}</p>
      {children && <div className="text-sm text-slate-500">{children}</div>}
    </div>
  )
}

export function ErrorNote({ error }: { error?: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function Crest({ path, name, size = 40 }: { path?: string | null; name: string; size?: number }) {
  const url = publicImage(path)
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  return url ? (
    <img src={url} alt={`${name} crest`} style={{ width: size, height: size }} className="shrink-0 rounded-full bg-white object-contain" />
  ) : (
    <div
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-onbrand"
      aria-hidden
    >
      {initials}
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-brand' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${checked ? 'left-5' : 'left-0.5'}`} />
    </button>
  )
}

export function Modal({ open, onClose, children, title, wide }: { open: boolean; onClose: () => void; children: ReactNode; title?: string; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`safe-bottom max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {title && <h2 className="h2 mb-3">{title}</h2>}
        {children}
      </div>
    </div>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="card min-w-0">
      <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">{label}</p>
      <p className="mt-1 truncate text-xl font-extrabold sm:text-2xl">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>
  )
}

/** Tiny hook for loading data once and exposing a reload function. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    setLoading(true)
    fn()
      .then((d) => live && (setData(d), setError(null)))
      .catch((e) => live && setError(e?.message ?? String(e)))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return { data, error, loading, reload: () => setTick((t) => t + 1) }
}

/** Home side on the left, away on the right. A missing opposing-team logo shows the Bandwagon logo. */
export function Matchup({ teamPath, teamName, oppPath, oppName, isHome, size = 36, stack = false }: { teamPath?: string | null; teamName: string; oppPath?: string | null; oppName?: string | null; isHome: boolean; size?: number; /** Stack the two crests vertically on phones. */ stack?: boolean }) {
  const team = <Crest path={teamPath} name={teamName} size={size} />
  const url = publicImage(oppPath)
  const opp = (
    <img src={url ?? '/logo-mark.png'} alt={oppName ?? 'Opponent'} width={size} height={size} style={{ width: size, height: size }} className={`shrink-0 rounded-full object-contain ${url ? '' : 'bg-slate-100 p-1'}`} />
  )
  return (
    <div className={`flex shrink-0 items-center gap-1.5 ${stack ? 'flex-col sm:flex-row' : ''}`}>
      {isHome ? team : opp}
      <span className="text-xs font-bold uppercase opacity-60">vs</span>
      {isHome ? opp : team}
    </div>
  )
}

/** Compact action row shown just above a table while rows are selected. */
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 rounded-xl border border-brand bg-white px-2.5 py-1.5">
      <p className="mr-auto whitespace-nowrap text-xs font-bold sm:text-sm">{count} selected</p>
      <div className="flex items-center gap-1.5 [&>button]:!min-h-0 [&>button]:whitespace-nowrap [&>button]:!px-2.5 [&>button]:!py-1.5 [&>button]:text-xs sm:[&>button]:text-sm">{children}</div>
      <button className="px-1.5 text-sm font-semibold text-slate-500" onClick={onClear} aria-label="Clear selection">✕</button>
    </div>
  )
}
