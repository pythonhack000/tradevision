import { parseCommands, stripCommands } from './commands'
import { firstPrice } from './localAgent'
import { fixThousands } from './priceScale'

/** "Falls to 73 800" while the price is 48 500 is a mistake; closer than this it may be rounding. */
const TOLERANCE = 0.01
/** A path smaller than this has no real direction. */
const PATH_FLAT = 0.005

const NUMBER = String.raw`[^\d.\n]{0,40}?\$?(\d[\d\s.,]*\d\s*(?:k|к|тыс)?)`
const DOWN = new RegExp(String.raw`(?:dump|dive|slide|fall|drop|sink|crash|plunge|decline|паде|пада|упад|вниз|слив|сполз|обвал|рухн|рухае|провал)[^.\n]{0,40}?(?:to|toward|towards|into|к|до)\s` + NUMBER, 'giu')
const UP = new RegExp(String.raw`(?:rise|rally|climb|pump|jump|bounce|swing up|pop|soar|рост|раст|выраст|вверх|отскок|отскоч|взлет|подн)[^.\n]{0,40}?(?:to|toward|towards|into|к|до)\s` + NUMBER, 'giu')

function targets(text: string, pattern: RegExp, market: number): number[] {
  // "Bounces down to" belongs to the other direction.
  const opposite = pattern === UP ? /вниз|down|пада|упад/i : /вверх|\bup\b|раст|выраст/i
  return [...text.matchAll(pattern)].flatMap((m) => {
    // Several verbs before one price: no telling which of them it belongs to.
    if (/(?:,| и| and| but| но| then| потом)\s/i.test(m[0])) return []
    if (opposite.test(m[0].slice(0, -m[1].length).replace(/^(?:вниз|вверх)/i, ''))) return []
    const price = firstPrice(m[1])
    if (price === null) return []
    const fixed = fixThousands(price, market)
    // A number far from the market is a date, a percentage or an indicator, not a target.
    return fixed > market / 3 && fixed < market * 3 ? [fixed] : []
  })
}

/**
 * Finds a reply that contradicts itself: it says the price falls to a level above the market (or
 * rises to one below), or every target in the words goes one way and the drawn path the other.
 */
export function directionProblem(reply: string, market: number): string | null {
  if (!(market > 0)) return null
  const words = stripCommands(reply)
  const down = targets(words, DOWN, market)
  const up = targets(words, UP, market)
  const wrongDown = down.find((p) => p > market * (1 + TOLERANCE))
  if (wrongDown !== undefined) return `it says the price falls to ${wrongDown}, but the price is ${market}, so that is a rise`
  const wrongUp = up.find((p) => p < market * (1 - TOLERANCE))
  if (wrongUp !== undefined) return `it says the price rises to ${wrongUp}, but the price is ${market}, so that is a fall`

  const path = parseCommands(reply).map((c) => c.command).find((c) => c.type === 'PATH')
  if (path?.type !== 'PATH') return null
  const stops = path.prices.map((p) => fixThousands(p, market))
  // Naming a stop the path really makes is not a contradiction, whichever way the path ends.
  if ([...down, ...up].some((p) => stops.slice(1).some((s) => Math.abs(s - p) <= market * TOLERANCE))) return null
  const end = stops[stops.length - 1]
  if (end > market * (1 + PATH_FLAT) && down.length > 0 && up.length === 0) return `the words say the price falls, but the path ends at ${end}, above the price ${market}`
  if (end < market * (1 - PATH_FLAT) && up.length > 0 && down.length === 0) return `the words say the price rises, but the path ends at ${end}, below the price ${market}`
  return null
}

/** What to tell the model so it fixes its own reply. */
export function correctionRequest(problem: string): string {
  return `Your previous reply contradicts itself: ${problem}. Write the whole reply again, with its tags, so that the words and the [DRAW:PATH] agree. Do not mention the correction.`
}
