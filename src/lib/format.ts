// Money is always integer cents. Dates are stored in UTC and shown in the club's time zone.

export function formatMoney(cents: number | null | undefined, currency = 'usd'): string {
  const v = (cents ?? 0) / 100
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(v)
}

export function dollarsToCents(input: string | number): number {
  const n = typeof input === 'number' ? input : parseFloat(String(input).replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export function centsToDollars(cents: number | null | undefined): string {
  return ((cents ?? 0) / 100).toFixed(2)
}

/** Display-only estimate. The server recalculates every fee. */
export function bookingFeeCents(subtotalCents: number, bps: number): number {
  return bps > 0 ? Math.round((subtotalCents * bps) / 10000) : 0
}

export const DEFAULT_TZ = 'America/New_York'

export const TIME_ZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'Pacific/Honolulu',
  'America/Toronto',
  'America/Vancouver',
  'Europe/London',
  'Europe/Dublin',
  'Australia/Sydney',
]

export function fmtDate(iso: string, tz = DEFAULT_TZ, opts?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', ...opts }).format(new Date(iso))
}

export function fmtTime(iso: string, tz = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

export function fmtMonth(iso: string, tz = DEFAULT_TZ): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'long', year: 'numeric' }).format(new Date(iso))
}

function zonedParts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const o: Record<string, number> = {}
  for (const p of f.formatToParts(date)) if (p.type !== 'literal') o[p.type] = parseInt(p.value, 10)
  return o
}

/** UTC instant -> value for <input type="datetime-local"> in the club's time zone. */
export function utcToLocalInput(iso: string, tz = DEFAULT_TZ): string {
  const p = zonedParts(new Date(iso), tz)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** <input type="datetime-local"> value in the club's time zone -> UTC ISO string. */
export function localInputToUtc(local: string, tz = DEFAULT_TZ): string {
  const [d, t] = local.split('T')
  const [y, m, da] = d.split('-').map(Number)
  const [h, mi] = t.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, da, h, mi)
  const offsetAt = (ms: number) => {
    const p = zonedParts(new Date(ms), tz)
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms
  }
  let ms = wall - offsetAt(wall)
  const second = offsetAt(ms)
  if (wall - second !== ms) ms = wall - second
  return new Date(ms).toISOString()
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: any) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}
