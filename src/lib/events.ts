/** Turns what someone typed into a safe https link, or '' if blank. Throws if it is not a web address. */
export function httpsUrl(input: string): string {
  const raw = input.trim()
  if (!raw) return ''
  const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('not a web address')
  u.protocol = 'https:'
  return u.toString()
}
