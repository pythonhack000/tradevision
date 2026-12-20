// Does the signal check itself tell the truth? Made-up channels post made-up calls on real candles, so we
// know which of them have skill. Writes backtest/results/channels.md.
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Call } from '../signals/channel'
import { MIN_CALLS, RARE, checkChannel, type Report } from '../signals/check'
import { load, makeCall, seeded, type Kind } from './fakeChannel'
import { pct, wilson } from './stats'

const DAY_S = 86_400
const FROM = Date.UTC(2024, 0, 1) / 1000
const TO = Date.UTC(2026, 9, 1) / 1000
const CHANNELS = 300
const CALLS = 40
/** Calls of one channel are spread over this many days. */
const SPAN_DAYS = 60

const KINDS: readonly Kind[] = [
  { name: 'Random calls, target and stop 1% to 4%', target: [0.01, 0.04], stop: [0.01, 0.04], foresight: 0, deletes: 0 },
  { name: 'Random calls, near target (1%) and far stop (8%)', target: [0.01, 0.01], stop: [0.08, 0.08], foresight: 0, deletes: 0 },
  { name: 'Random calls, half of the losing posts deleted', target: [0.01, 0.04], stop: [0.01, 0.04], foresight: 0, deletes: 0.5 },
  { name: 'Skill: the right side known for 1 call in 4', target: [0.01, 0.04], stop: [0.01, 0.04], foresight: 0.25, deletes: 0 },
  { name: 'Skill: the right side known for 1 call in 2', target: [0.01, 0.04], stop: [0.01, 0.04], foresight: 0.5, deletes: 0 },
]

async function makeChannel(kind: Kind, seed: number): Promise<{ calls: Call[]; missing: number }> {
  const random = seeded(seed)
  const start = FROM + random() * (TO - FROM - SPAN_DAYS * DAY_S)
  const times = Array.from({ length: CALLS }, () => Math.floor(start + random() * SPAN_DAYS * DAY_S)).sort((a, b) => a - b)
  const calls: Call[] = []
  for (const [i, at] of times.entries()) calls.push(await makeCall(i + 1, at, kind, random))
  if (!kind.deletes) return { calls, missing: 0 }
  const report = await checkChannel({ name: null, posts: CALLS, calls, claimed: null, missing: 0, ids: new Set() }, load)
  const lost = new Set(report.graded.filter((g) => g.outcome.status !== 'win' && random() < kind.deletes).map((g) => g.id))
  return { calls: calls.filter((c) => !lost.has(c.id)), missing: lost.size }
}

const share = (n: number) => {
  const { low, high } = wilson(n, CHANNELS)
  return `${pct(n / CHANNELS)} (${pct(low)} to ${pct(high)})`
}

async function row(kind: Kind, index: number): Promise<string> {
  const reports: Report[] = []
  for (let i = 0; i < CHANNELS; i += 1) {
    const { calls, missing } = await makeChannel(kind, index * 10_000 + i)
    reports.push(await checkChannel({ name: null, posts: calls.length, calls, claimed: null, missing, ids: new Set() }, load))
  }
  const average = (pick: (r: Report) => number | null) => reports.reduce((sum, r) => sum + (pick(r) ?? 0), 0) / reports.length
  const count = (verdict: Report['verdict']) => reports.filter((r) => r.verdict === verdict).length
  const line = [kind.name, pct(average((r) => r.rate)), pct(average((r) => r.controlRate)), share(count('better')), share(count('hidden'))]
  console.log(line.join(' | '))
  return `| ${line.join(' | ')} |`
}

const rows: string[] = []
for (const [i, kind] of KINDS.entries()) rows.push(await row(kind, i + 1))
mkdirSync('backtest/results', { recursive: true })
writeFileSync('backtest/results/channels.md', `# Does the signal check tell the truth?

Run with \`npm run backtest:channels\` (needs network: it downloads public Binance 15-minute candles).

${CHANNELS} made-up channels of each kind, ${CALLS} calls each within ${SPAN_DAYS} days, on real BTC, ETH and SOL candles from
2024-01-01 to 2026-10-01. The side of a "random" call is a coin toss, so a channel made of them has no skill by construction.
A channel is called "better than luck" when the same trades opened at ordinary moments of the four weeks before would win
as often less than ${pct(RARE, 0)} of the time. Records under ${MIN_CALLS} finished calls are not judged. Ranges are 95% Wilson intervals.

| Channel | Win rate | Same trades at random moments | Called better than luck | Called better only if deleted posts are ignored |
|---|---:|---:|---:|---:|
${rows.join('\n')}
`)
