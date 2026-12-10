import type { AgentCommand } from './commands'

const THOUSAND = 1000
/** A price this many times below the market is taken for a thousands separator slip. */
const SLIP_RATIO = 100

/**
 * Models sometimes write 62 262 as "62.262", which parses as sixty-two dollars and drags the whole
 * chart scale down. When the value only makes sense a thousand times larger, read it that way.
 */
export function fixThousands(value: number, market: number): number {
  return market >= THOUSAND && value < market / SLIP_RATIO && value * THOUSAND > market / SLIP_RATIO ? value * THOUSAND : value
}

/** The same command with every chart price read at the market's scale. */
export function atMarketScale(command: AgentCommand, market: number): AgentCommand {
  const fix = (value: number) => fixThousands(value, market)
  switch (command.type) {
    case 'HORIZONTAL': return { ...command, value: fix(command.value) }
    case 'ZONE': return { ...command, priceTop: fix(command.priceTop), priceBottom: fix(command.priceBottom) }
    case 'TRENDLINE': return { ...command, startPrice: fix(command.startPrice), endPrice: fix(command.endPrice) }
    case 'PATH': return { ...command, prices: command.prices.map(fix) }
    case 'CIRCLE': return { ...command, price: fix(command.price) }
    case 'SIGNAL': return { ...command, entry: fix(command.entry), stopLoss: fix(command.stopLoss), takeProfit: fix(command.takeProfit) }
    case 'LINE': return { ...command, points: command.points.map((p) => ({ ...p, price: fix(p.price) })) }
    case 'TEXT': return { ...command, at: { ...command.at, price: fix(command.at.price) } }
    case 'MOVE': return { ...command, from: fix(command.from), to: fix(command.to) }
    case 'ALERT': return { ...command, price: fix(command.price) }
    default: return command
  }
}
