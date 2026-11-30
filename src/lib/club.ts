import { DEFAULT_TZ } from './format'

/** Time zone from a club row that embeds club_settings (object or one-element array). */
export function clubTz(club: any): string {
  const s = club?.club_settings
  return (Array.isArray(s) ? s[0] : s)?.timezone || DEFAULT_TZ
}

export const BASKET_KEY = 'bw_basket'

export interface Basket {
  gameId: string
  clubSlug: string
  lines: { productId: string; qty: number }[]
}

export function readBasket(): Basket | null {
  try {
    const raw = sessionStorage.getItem(BASKET_KEY)
    return raw ? (JSON.parse(raw) as Basket) : null
  } catch {
    return null
  }
}

export function writeBasket(b: Basket | null) {
  try {
    if (b) sessionStorage.setItem(BASKET_KEY, JSON.stringify(b))
    else sessionStorage.removeItem(BASKET_KEY)
  } catch {
    /* ignore */
  }
}
