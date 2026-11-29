// Public news for the site: this week's economic calendar and the crypto news feed with Lilith's
// read of it. Everything is served from tv.news_cache, so visitors never hit the sources directly.
import { json } from '../_shared/db.ts'
import { cors } from '../_shared/http.ts'
import { getCalendar, getCryptoNews } from '../_shared/news/sources.ts'

Deno.serve(async (req) => {
  const headers = cors(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, headers)
  try {
    const [calendar, crypto] = await Promise.all([getCalendar(), getCryptoNews()])
    return json({ calendar, crypto }, 200, headers)
  } catch (error) {
    console.error('tv-news failed', error)
    return json({ error: 'server_error' }, 500, headers)
  }
})
