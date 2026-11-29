// Shared by the browser-facing functions: CORS, device key format and hashing.

export const ALLOWED_ORIGINS = ['https://pythonhack000.github.io', 'http://localhost:3000', 'http://127.0.0.1:3000']
export const DEVICE_KEY = /^[A-Za-z0-9_-]{32,128}$/

export function cors(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    Vary: 'Origin',
  }
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

