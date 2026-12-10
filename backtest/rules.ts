// Is there a direction rule better than a coin? Every rule below was written down before the run. The
// winner is picked on 2022-2024 only and then checked once on 2025-2026, which no choice has seen.
// usage: npm run backtest:rules
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import type { CandleData } from '../types'
import { boardScenario, type TrendDirection } from '../agent/board'
import { atr } from '../agent/noise'
import { analyzeChart } from '../services/chartAnalysis'
import { loadSeries } from './data'
import { binomialTwoSided, pct, wilson } from './stats'

const WINDOW = 300
const HORIZON = 48
const TARGET_ATR = 2
const SPLIT = Date.UTC(2025, 0, 1) / 1000
const FROM = new Date(Date.UTC(2022, 0, 1))
const TO = new Date(Date.UTC(2026, 11, 1))
const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']
const INTERVALS = ['1h', '4h']

type Guess = 1 | -1 | 0
type Rule = { name: string; guess: (known: readonly CandleData[]) => Guess }

const closes = (c: readonly CandleData[]) => c.map((x) => x.close)
const last = (c: readonly CandleData[]) => c[c.length - 1].close
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
const sign = (x: number): Guess => (x > 0 ? 1 : x < 0 ? -1 : 0)

function rsi(c: readonly CandleData[], n = 14): number {
  let up = 0
  let down = 0
  for (let i = c.length - n; i < c.length; i += 1) {
    const d = c[i].close - c[i - 1].close
    if (d > 0) up += d
    else down -= d
  }
  return down === 0 ? 100 : 100 - 100 / (1 + up / down)
}

const RULES: readonly Rule[] = [
  { name: 'Lilith now: trend plus nearest real level', guess: (c) => { const s = boardScenario(c, analyzeChart([...c]).trend.direction as TrendDirection); return s ? sign(s.path[s.path.length - 1] - s.path[0]) : 0 } },
  { name: 'Momentum, 30 bars', guess: (c) => sign(last(c) - c[c.length - 31].close) },
  { name: 'Long trend, 200-bar average', guess: (c) => sign(last(c) - mean(closes(c).slice(-200))) },
  { name: 'Breakout of 55 bars', guess: (c) => { const past = c.slice(-56, -1); return last(c) > Math.max(...past.map((x) => x.high)) ? 1 : last(c) < Math.min(...past.map((x) => x.low)) ? -1 : 0 } },
  { name: 'Reversal, RSI under 30 or over 70', guess: (c) => { const r = rsi(c); return r < 30 ? 1 : r > 70 ? -1 : 0 } },
  { name: 'Pullback in a trend, RSI under 40 above the average or the reverse', guess: (c) => { const r = rsi(c); const up = last(c) > mean(closes(c).slice(-200)); return up && r < 40 ? 1 : !up && r > 60 ? -1 : 0 } },
]

type Result = { rule: number; isTest: boolean; isHit: boolean }

/** Which side two ATRs away is reached first; null when neither is, or one bar touches both. */
function outcome(after: readonly CandleData[], start: number, distance: number): Guess {
  for (const c of after) {
    const isUp = c.high >= start + distance
    const isDown = c.low <= start - distance
    if (isUp && isDown) return 0
    if (isUp) return 1
    if (isDown) return -1
  }
  return 0
}

function run(candles: readonly CandleData[]): Result[] {
  const out: Result[] = []
  for (let i = WINDOW; i + HORIZON < candles.length; i += HORIZON) {
    const known = candles.slice(i - WINDOW + 1, i + 1)
    const truth = outcome(candles.slice(i + 1, i + 1 + HORIZON), last(known), atr(known) * TARGET_ATR)
    if (truth === 0) continue
    RULES.forEach((r, rule) => {
      const guess = r.guess(known)
      if (guess !== 0) out.push({ rule, isTest: candles[i].time >= SPLIT, isHit: guess === truth })
    })
  }
  return out
}

function score(rows: readonly Result[]) {
  const n = rows.length
  const hits = rows.filter((r) => r.isHit).length
  const ci = wilson(hits, n)
  return { n, rate: n ? hits / n : 0, text: n ? `${pct(hits / n)} (${pct(ci.low)} to ${pct(ci.high)})` : 'no calls', p: binomialTwoSided(hits, n) }
}

const dir = join(process.cwd(), 'backtest', 'data')
const all: Result[] = []
for (const symbol of SYMBOLS) for (const interval of INTERVALS) all.push(...run((await loadSeries(dir, symbol, interval, FROM, TO, false)).candles))

const table = RULES.map((r, rule) => {
  const rows = all.filter((x) => x.rule === rule)
  return { name: r.name, train: score(rows.filter((x) => !x.isTest)), test: score(rows.filter((x) => x.isTest)) }
})
const best = table.slice(1).reduce((a, b) => (b.train.rate > a.train.rate ? b : a))
const lines = [
  '# Can any simple rule beat a coin?',
  '',
  `Each call: which side ${TARGET_ATR} ATRs away does the price reach first, within ${HORIZON} bars. BTC, ETH, SOL on 1h and 4h.`,
  'The best rule is chosen on 2022-2024 and checked once on 2025-2026.',
  '',
  '| Rule | Calls 2022-24 | Hit rate 2022-24 | Calls 2025-26 | Hit rate 2025-26 | p vs 50% |',
  '|---|---:|---:|---:|---:|---:|',
  ...table.map((t) => `| ${t.name} | ${t.train.n} | ${t.train.text} | ${t.test.n} | ${t.test.text} | ${t.test.p.toFixed(3)} |`),
  '',
  `Chosen on 2022-2024: **${best.name}**. On the unseen years it scored **${best.test.text}**, p = ${best.test.p.toFixed(3)}.`,
]
writeFileSync(join(process.cwd(), 'backtest', 'results', 'rules.md'), `${lines.join('\n')}\n`)
process.stdout.write(`${lines.join('\n')}\n`)
