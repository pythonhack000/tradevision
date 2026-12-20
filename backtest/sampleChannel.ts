// Writes public/sample-channel.json: a made-up channel in Telegram's export format. Every side is a coin toss
// on real candles, the target is near, the stop is far, and some of the losing posts are gone.
import { writeFileSync } from 'node:fs'
import { checkChannel } from '../signals/check'
import { load, makeCall, seeded, type Kind } from './fakeChannel'

/** Picked because its result is typical for this kind of channel, not lucky or unlucky. */
const SEED = 8
const CALLS = 60
const FROM = Date.UTC(2026, 9, 5) / 1000
const TO = Date.UTC(2026, 11, 10) / 1000
const KIND: Kind = { name: 'sample', target: [0.009, 0.013], stop: [0.06, 0.08], foresight: 0, deletes: 0.4 }
const LEVERAGE = 10
const FIRST_ID = 412
const CHATTER = [
  'VIP members are up again this week. Our accuracy is 94% win rate, check the pinned post.',
  'Only 5 VIP places left. $49 a month, message the admin.',
  'Another target hit. Who followed this one?',
]
/** One chatter post after this many calls. */
const CHATTER_EVERY = 9
const HOUR_S = 3600

const random = seeded(SEED)
const times = Array.from({ length: CALLS }, () => Math.floor(FROM + random() * (TO - FROM))).sort((a, b) => a - b)
const calls = []
for (const [i, at] of times.entries()) calls.push({ ...await makeCall(i, at, KIND, random), leverage: LEVERAGE })
const report = await checkChannel({ name: null, posts: CALLS, calls, claimed: null, missing: 0, ids: new Set() }, load)

const post = (at: number, text: string, editedAt: number | null = null) => ({
  type: 'message', date: new Date(at * 1000).toISOString().slice(0, 19), date_unixtime: String(at),
  ...(editedAt ? { edited_unixtime: String(editedAt) } : {}), from: 'Golden Whale Signals (made up)', text,
})
const messages = report.graded.flatMap((g, i) => {
  const isLost = g.outcome.status !== 'win'
  const body = `#${g.coin}USDT ${g.side.toUpperCase()}\nLeverage: ${LEVERAGE}x\nEntry: market\nTP1: ${g.targets[0]}\nStop loss: ${g.stop}`
  const isDeleted = isLost && random() < KIND.deletes
  const isEdited = isLost && !isDeleted && random() < 0.3
  const call = isDeleted ? null : post(g.at ?? 0, body, isEdited && g.outcome.exitAt ? g.outcome.exitAt + HOUR_S : null)
  const chatter = i % CHATTER_EVERY === CHATTER_EVERY - 1 ? [post((g.at ?? 0) + HOUR_S, CHATTER[Math.floor(i / CHATTER_EVERY) % CHATTER.length])] : []
  return [call, ...chatter]
}).map((m, i) => m && { id: FIRST_ID + i, ...m }).filter((m) => m !== null)

writeFileSync('public/sample-channel.json', `${JSON.stringify({ name: 'Golden Whale Signals (made up)', type: 'public_channel', id: 1, messages }, null, 1)}\n`)
console.log(`${messages.length} posts, ${CALLS} calls made, ${report.wins} won before the deletions`)
