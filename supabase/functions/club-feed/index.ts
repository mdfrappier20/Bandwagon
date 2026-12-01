import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } })
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const CHANNEL_ID = /^UC[\w-]{22}$/
const UA = 'Mozilla/5.0 (compatible; BandwagonTickets/1.0; +https://bandwagontickets.com)'

const cache = new Map<string, { at: number; videos: unknown[] }>()
const TTL = 15 * 60 * 1000

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")

async function loadVideos(channelId: string) {
  const hit = cache.get(channelId)
  if (hit && Date.now() - hit.at < TTL) return hit.videos
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new HttpError(502, 'YouTube did not return this channel\'s videos. Check the channel link in Settings.')
  const xml = await res.text()
  const videos = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 12).map((m) => {
    const e = m[1]
    const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]
    const title = e.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1] ?? null
    return id ? { id, title: decode(title), published } : null
  }).filter(Boolean) as { id: string; title: string; published: string | null }[]
  cache.set(channelId, { at: Date.now(), videos })
  return videos
}

/** Turns a pasted channel link or @handle into a channel id (UC...). */
async function resolveChannel(input: string) {
  const raw = input.trim()
  if (CHANNEL_ID.test(raw)) return raw
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : raw.startsWith('@') ? `https://www.youtube.com/${raw}` : `https://${raw}`)
  } catch {
    throw new HttpError(400, 'Paste your YouTube channel link, for example https://www.youtube.com/@yourclub')
  }
  if (!/(^|\.)youtube\.com$/i.test(url.hostname)) throw new HttpError(400, 'That does not look like a YouTube link.')
  const direct = url.pathname.match(/^\/channel\/(UC[\w-]{22})/)?.[1]
  if (direct) return direct
  const res = await fetch(`https://www.youtube.com${url.pathname}`, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
    redirect: 'follow',
  })
  const html = await res.text()
  const id =
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] ??
    html.match(/"externalId":"(UC[\w-]{22})"/)?.[1] ??
    html.match(/"channelId":"(UC[\w-]{22})"/)?.[1]
  if (!id) {
    throw new HttpError(
      422,
      'We could not find that channel automatically. Open your channel in YouTube on a computer, copy the link that looks like youtube.com/channel/UC..., and paste that instead.',
    )
  }
  return id
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json()

    // Public: a club page asks for its YouTube videos.
    if (body.action === 'youtube') {
      const { data } = await admin.from('club_settings').select('youtube_channel_id, clubs!inner(status)').eq('club_id', body.club_id).maybeSingle()
      const id = data?.youtube_channel_id
      if (!id || (data as any).clubs?.status !== 'active') return json({ videos: [] })
      return json({ channel_id: id, videos: await loadVideos(id) }, 200, { 'Cache-Control': 'public, max-age=300' })
    }

    // Club admins connect or disconnect a channel.
    if (body.action === 'connect' || body.action === 'disconnect') {
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data: u, error } = await admin.auth.getUser(token)
      if (error || !u.user) throw new HttpError(401, 'Please sign in again.')
      const { data: me } = await admin.from('club_members').select('role').eq('club_id', body.club_id).eq('user_id', u.user.id).maybeSingle()
      if (!me || !['owner', 'admin'].includes(me.role)) throw new HttpError(403, 'Only club admins can change this.')
      if (body.action === 'disconnect') {
        await admin.from('club_settings').update({ youtube_channel_id: null }).eq('club_id', body.club_id)
        return json({ ok: true })
      }
      const channelId = await resolveChannel(String(body.input ?? ''))
      const videos = await loadVideos(channelId) // proves the channel really has a public feed
      await admin.from('club_settings').update({ youtube_channel_id: channelId }).eq('club_id', body.club_id)
      return json({ ok: true, channel_id: channelId, count: videos.length })
    }

    throw new HttpError(400, 'Unknown action.')
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e instanceof HttpError ? e.message : 'Something went wrong. Please try again.' }, status)
  }
})
