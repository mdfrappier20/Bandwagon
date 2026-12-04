export const SPORTS = ['Soccer', 'Basketball', 'Baseball', 'Hockey', 'Football', 'Rugby', 'Volleyball', 'Lacrosse'] as const

/** Matches a typed value to a listed sport regardless of case, so "soccer" becomes "Soccer". */
export function knownSport(v: string | null | undefined): string | undefined {
  const t = (v ?? '').trim().toLowerCase()
  return SPORTS.find((s) => s.toLowerCase() === t)
}
