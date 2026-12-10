import { LOCALE } from '../utils/i18n'
/** Price for chat and receipts: thin digits for big numbers, more decimals for cheap coins. */
export function formatPrice(value: number): string {
  const digits = value >= 1000 ? 0 : value >= 1 ? 2 : 6
  return value.toLocaleString(LOCALE, { maximumFractionDigits: digits })
}
