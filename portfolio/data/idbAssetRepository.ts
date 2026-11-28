import { openDB, type IDBPDatabase } from 'idb'
import type { AssetRepository } from './assetRepository'
import type { Asset } from './types'

const STORE = 'assets'
const DB_VERSION = 1

export function createIdbAssetRepository(dbName = 'vault'): AssetRepository {
  let dbPromise: Promise<IDBPDatabase> | null = null
  const db = () => {
    dbPromise ??= openDB(dbName, DB_VERSION, {
      upgrade(database) {
        database.createObjectStore(STORE, { keyPath: 'id' })
      },
    })
    return dbPromise
  }

  return {
    async list() {
      const all = (await (await db()).getAll(STORE)) as Asset[]
      return all.sort((a, b) => b.updatedAt - a.updatedAt)
    },
    async upsert(asset) {
      const saved: Asset = { ...asset, id: asset.id || crypto.randomUUID(), updatedAt: Date.now() }
      await (await db()).put(STORE, saved)
      return saved
    },
    async remove(id) {
      await (await db()).delete(STORE, id)
    },
  }
}
