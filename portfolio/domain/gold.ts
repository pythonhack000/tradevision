import { tr } from '../../utils/i18n'
import type { Metal, Purity } from '../data/types'

export const TROY_OUNCE_GRAMS = 31.1034768
const FULL_KARAT = 24
const FULL_FINENESS = 1000

export function purityRatio(purity: Purity): number {
  return 'karat' in purity ? purity.karat / FULL_KARAT : purity.fineness / FULL_FINENESS
}

export function fineGrams(grams: number, purity: Purity): number {
  return grams * purityRatio(purity)
}

export type PurityOption = { label: string; purity: Purity }

const fine = (n: number): PurityOption => ({ label: String(n), purity: { fineness: n } })
const karat = (n: number): PurityOption => ({ label: `${n}K`, purity: { karat: n } })

/** Common hallmarks per metal, most typical first. */
export const PURITY_OPTIONS: Record<Metal, readonly PurityOption[]> = {
  XAU: [fine(999), karat(24), karat(22), karat(21), karat(18), karat(14), fine(958), fine(750), fine(585), fine(375)],
  XAG: [fine(999), fine(960), fine(925), fine(875), fine(830), fine(800)],
  XPT: [fine(999), fine(950), fine(900), fine(850)],
  XPD: [fine(999), fine(950), fine(850), fine(500)],
}

export const METAL_LABEL: Record<Metal, string> = {
  XAU: tr('Золото'),
  XAG: tr('Серебро'),
  XPT: tr('Платина'),
  XPD: tr('Палладий'),
}

export function purityLabel(purity: Purity): string {
  return 'karat' in purity ? `${purity.karat}K` : String(purity.fineness)
}
