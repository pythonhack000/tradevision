import type { Purity } from '../data/types'

export const TROY_OUNCE_GRAMS = 31.1034768
const FULL_KARAT = 24
const FULL_FINENESS = 1000

export function purityRatio(purity: Purity): number {
  return 'karat' in purity ? purity.karat / FULL_KARAT : purity.fineness / FULL_FINENESS
}

export function fineGrams(grams: number, purity: Purity): number {
  return grams * purityRatio(purity)
}
