import type { Ccy, Rates } from '../data/types'

export function convert(amount: number, from: Ccy, to: Ccy, rates: Rates): number {
  if (from === to) return amount
  const usd = amount / rates[from]
  return usd * rates[to]
}

const FORMATTERS = new Map<string, Intl.NumberFormat>()

export function formatMoney(amount: number, ccy: Ccy, maximumFractionDigits = 0): string {
  const key = `${ccy}:${maximumFractionDigits}`
  let fmt = FORMATTERS.get(key)
  if (!fmt) {
    fmt = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: ccy,
      currencyDisplay: 'narrowSymbol',
      maximumFractionDigits,
      minimumFractionDigits: 0,
    })
    FORMATTERS.set(key, fmt)
  }
  return fmt.format(amount)
}
