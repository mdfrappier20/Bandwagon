import type { CSSProperties } from 'react'

function hexToRgb(hex?: string | null): [number, number, number] | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}

// Choose white or near-black text so labels stay readable on any club colour.
function readableOn([r, g, b]: [number, number, number]): string {
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '17 24 39' : '255 255 255'
}

/** CSS variables that brand every button, header and highlight inside a wrapper element. */
export function brandVars(primary?: string | null, secondary?: string | null): CSSProperties {
  const p = hexToRgb(primary)
  const s = hexToRgb(secondary)
  const vars: Record<string, string> = {}
  if (p) {
    vars['--brand'] = p.join(' ')
    vars['--on-brand'] = readableOn(p)
  }
  if (s) {
    vars['--accent'] = s.join(' ')
    vars['--on-accent'] = readableOn(s)
  }
  return vars as CSSProperties
}
