import 'server-only'

import { createHmac, randomBytes } from 'crypto'

// Minimal X/Twitter v2 posting client. Uses OAuth 1.0a user-context signing —
// the four TWITTER_* env vars come from a Twitter Developer app with
// "Read and write" permissions. No SDK needed for a single endpoint.

const TWEETS_URL = 'https://api.twitter.com/2/tweets'

export function isTwitterConfigured(): boolean {
  return Boolean(
    process.env.TWITTER_API_KEY &&
      process.env.TWITTER_API_SECRET &&
      process.env.TWITTER_ACCESS_TOKEN &&
      process.env.TWITTER_ACCESS_SECRET,
  )
}

// RFC 3986 percent-encoding — stricter than encodeURIComponent for OAuth.
function enc(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

function oauthHeader(url: string, method: string): string {
  const params: Record<string, string> = {
    oauth_consumer_key: process.env.TWITTER_API_KEY!,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: process.env.TWITTER_ACCESS_TOKEN!,
    oauth_version: '1.0',
  }
  // JSON bodies are NOT part of the signature base — only oauth_* params are.
  const paramString = Object.keys(params)
    .sort()
    .map((k) => `${enc(k)}=${enc(params[k])}`)
    .join('&')
  const signatureBase = `${method}&${enc(url)}&${enc(paramString)}`
  const signingKey = `${enc(process.env.TWITTER_API_SECRET!)}&${enc(process.env.TWITTER_ACCESS_SECRET!)}`
  const signature = createHmac('sha1', signingKey).update(signatureBase).digest('base64')
  params.oauth_signature = signature
  return (
    'OAuth ' +
    Object.keys(params)
      .sort()
      .map((k) => `${enc(k)}="${enc(params[k])}"`)
      .join(', ')
  )
}

export type TweetResult = { ok: true; id: string } | { ok: false; status: number; error: string }

export async function postTweet(text: string): Promise<TweetResult> {
  try {
    const res = await fetch(TWEETS_URL, {
      method: 'POST',
      headers: { Authorization: oauthHeader(TWEETS_URL, 'POST'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(15_000),
    })
    const body = (await res.json().catch(() => null)) as { data?: { id?: string }; detail?: string; title?: string } | null
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.detail ?? body?.title ?? `HTTP ${res.status}` }
    }
    return { ok: true, id: body?.data?.id ?? '' }
  } catch {
    return { ok: false, status: 0, error: 'network error' }
  }
}
