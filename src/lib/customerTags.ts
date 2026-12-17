import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** email (lower case) -> tags, for every customer of the club that has at least one tag. */
export type TagMap = Record<string, string[]>

export function useTagMap(clubId: string) {
  const [map, setMap] = useState<TagMap>({})
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    ;(async () => {
      const out: TagMap = {}
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from('fan_profiles')
          .select('email, tags')
          .eq('club_id', clubId)
          .neq('tags', '{}')
          .order('email')
          .range(from, from + 999)
        if (error || !data) break
        for (const r of data as any[]) out[String(r.email).toLowerCase()] = r.tags ?? []
        if (data.length < 1000) break
      }
      if (live) setMap(out)
    })()
    return () => { live = false }
  }, [clubId, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { map, reload }
}

/** Every tag in use, most used first. */
export function tagCounts(map: TagMap): { tag: string; count: number }[] {
  const seen = new Map<string, { tag: string; count: number }>()
  for (const tags of Object.values(map)) {
    for (const t of tags) {
      const k = t.toLowerCase()
      const e = seen.get(k)
      if (e) e.count++
      else seen.set(k, { tag: t, count: 1 })
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export async function tagCustomers(clubId: string, emails: string[], add: string[], remove: string[]) {
  const { error } = await supabase.rpc('tag_customers', { p_club: clubId, p_emails: emails, p_add: add, p_remove: remove })
  if (error) throw error
}
