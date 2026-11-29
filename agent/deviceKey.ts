// One random key per browser, shared by every server feature (alerts, AI). The server only stores its hash.
const KEY_STORAGE = 'tb.cloud.deviceKey'

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch (error) {
    console.warn('Cloud setting not saved', key, error)
  }
}

/** Random per-browser key; the server only ever stores its hash. */
export function deviceKey(): string {
  const saved = read(KEY_STORAGE)
  if (saved) return saved
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  write(KEY_STORAGE, key)
  return key
}

