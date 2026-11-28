import type { Asset } from './types'

export interface AssetRepository {
  list(): Promise<Asset[]>
  upsert(asset: Asset): Promise<Asset>
  remove(id: string): Promise<void>
}
