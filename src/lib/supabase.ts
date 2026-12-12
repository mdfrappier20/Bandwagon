import { createClient } from '@supabase/supabase-js'

// Both values are public by design (safe in the browser), so they double as defaults.
const url = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://clloiwyeuziqpeqoiqtj.supabase.co'
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) || 'sb_publishable_yNmna2C_Wchp5UKcdVgZsg_L2SNF_Y5'

if (!url || !key) {
  // Fail loudly in development instead of showing a blank screen.
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.local.')
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Public URL for a file in the club-logos bucket (crests, headers). */
export function publicImage(path?: string | null): string | null {
  if (!path) return null
  return supabase.storage.from('club-logos').getPublicUrl(path).data.publicUrl
}

/** Call an Edge Function and surface its error message. */
export async function callFn<T = any>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = error.message
    try {
      const j = await (error as any).context?.json?.()
      if (j?.error) message = j.error
    } catch {
      /* keep the generic message */
    }
    throw new Error(message)
  }
  if (data && (data as any).error) throw new Error((data as any).error)
  return data as T
}

export async function uploadClubImage(clubId: string, file: File, kind: 'crest' | 'header' | 'team' | 'sponsor' | 'event'): Promise<string> {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase()
  const path = `${clubId}/${kind}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('club-logos').upload(path, file, { upsert: false, contentType: file.type })
  if (error) throw error
  return path
}
