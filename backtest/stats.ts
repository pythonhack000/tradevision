// Small, dependency-free statistics for the report: proportions with intervals and an exact binomial test.

/** Wilson score interval for a proportion, 95% by default. */
export function wilson(hits: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 }
  const p = hits / n
  const denom = 1 + (z * z) / n
  const centre = (p + (z * z) / (2 * n)) / denom
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) }
}

function logFactorial(n: number): number {
  let s = 0
  for (let i = 2; i <= n; i += 1) s += Math.log(i)
  return s
}

const logChoose = (n: number, k: number) => logFactorial(n) - logFactorial(k) - logFactorial(n - k)

/** Exact two-sided binomial test p-value for `k` successes in `n` trials at success rate `p`. */
export function binomialTwoSided(k: number, n: number, p = 0.5): number {
  if (n === 0) return 1
  const pmf = (i: number) => Math.exp(logChoose(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p))
  const observed = pmf(k)
  let total = 0
  for (let i = 0; i <= n; i += 1) {
    const q = pmf(i)
    if (q <= observed * (1 + 1e-9)) total += q
  }
  return Math.min(1, total)
}

/** Largest peak-to-trough fall of an equity curve, as a fraction (0.25 = -25%). */
export function maxDrawdown(equity: readonly number[]): number {
  let peak = -Infinity
  let worst = 0
  for (const v of equity) {
    peak = Math.max(peak, v)
    worst = Math.max(worst, (peak - v) / peak)
  }
  return worst
}

export const pct = (x: number, digits = 1): string => `${(x * 100).toFixed(digits)}%`
