/** Parses CSV text (quotes, commas and line breaks inside quotes, BOM, CRLF) into rows of strings. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  // Spreadsheets in some regions export with semicolons or tabs.
  const first = src.split(/\r?\n/, 1)[0] ?? ''
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delim) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== '')).map((r) => r.map((c) => c.trim()))
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number) => String(n).padStart(2, '0')

/** Returns YYYY-MM-DD, or null. Understands 2027-03-14, 3/14/2027, 3/14/27, 3-14-2027, "Mar 14, 2027", "14 March 2027". */
export function parseDateOnly(s: string): string | null {
  const t = s.trim()
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return ok(+m[1], +m[2], +m[3])
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) return ok(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2])
  m = t.match(/(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/)
  if (m) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase())
    return mo >= 0 ? ok(+m[3], mo + 1, +m[2]) : null
  }
  m = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/)
  if (m) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase())
    return mo >= 0 ? ok(+m[3], mo + 1, +m[1]) : null
  }
  return null
}
function ok(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCMonth() === mo - 1 ? `${y}-${pad(mo)}-${pad(d)}` : null
}

/** Returns HH:MM (24 hour), or null. Understands 19:00, 7:30 PM, 7pm, 7:30p. */
export function parseTimeOnly(s: string): string | null {
  const m = s.trim().match(/(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?/i)
  if (!m) return null
  let h = +m[1]
  const mi = m[2] ? +m[2] : 0
  const ap = m[3]?.toLowerCase()
  if (mi > 59 || h > 23) return null
  if (ap && h > 12) return null
  if (ap === 'p' && h < 12) h += 12
  if (ap === 'a' && h === 12) h = 0
  if (!ap && !m[2]) return null // a bare number is not a time
  return `${pad(h)}:${pad(mi)}`
}

type Cell = string | number | boolean | null | undefined

/** Builds CSV text. Cells that a spreadsheet could read as a formula get a leading apostrophe. */
export function toCsv(rows: Cell[][]): string {
  const cell = (v: Cell) => {
    let s = v == null ? '' : String(v)
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

/** Downloads rows as a CSV file. The byte order mark makes Excel read accents correctly. */
export function downloadCsv(filename: string, rows: Cell[][]) {
  const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 2026-12-02 11:50 in the given time zone, which spreadsheets sort and filter correctly. */
export function csvStamp(iso: string | null | undefined, tz: string): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('sv-SE', { timeZone: tz, hour12: false }).slice(0, 16)
}

export const csvMoney = (cents: number | null | undefined) => ((cents ?? 0) / 100).toFixed(2)
