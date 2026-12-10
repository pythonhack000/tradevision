import { tr } from '../../utils/i18n'
// The visitor's own station tracks: picked from their computer and kept only in this browser
// (IndexedDB). Nothing is uploaded, so anyone can play their own music on the live site.

const DB_NAME = 'tb-radio'
const STORE = 'tracks'
/** Big enough for a long mp3, small enough not to fill the browser's quota by accident. */
export const MAX_TRACK_BYTES = 40 * 1024 * 1024

export type OwnTrack = { name: string; blob: Blob }
export type RadioSource = 'own' | 'file' | 'synth'

/** Own track beats the deployed file, which beats the built-in loop. */
export function pickSource(hasOwn: boolean, hasFile: boolean): RadioSource {
  if (hasOwn) return 'own'
  return hasFile ? 'file' : 'synth'
}

/** Why a picked file cannot be a station, or null when it can. */
export function trackProblem(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith('audio/')) return tr('Это не аудиофайл')
  if (file.size > MAX_TRACK_BYTES) return tr('Файл больше 40 МБ')
  return null
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = action(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

export async function loadOwnTracks(): Promise<Record<string, OwnTrack>> {
  const db = await open()
  try {
    return await new Promise((resolve, reject) => {
      const out: Record<string, OwnTrack> = {}
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) return resolve(out)
        const value = cursor.value as OwnTrack
        if (value?.blob instanceof Blob && typeof value.name === 'string') out[String(cursor.key)] = value
        cursor.continue()
      }
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

export async function saveOwnTrack(stationId: string, track: OwnTrack): Promise<void> {
  await run('readwrite', (store) => store.put(track, stationId))
}

export async function removeOwnTrack(stationId: string): Promise<void> {
  await run('readwrite', (store) => store.delete(stationId))
}
