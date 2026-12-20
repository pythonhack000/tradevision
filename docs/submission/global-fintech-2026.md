# TradeBoard Signal Check: grade a trading channel before you pay it

Devpost draft for the Global FinTech Innovation Challenge 2026.

## Tagline

Paste a Telegram signal channel. See its real win rate next to the same trades opened at random.

## Inspiration

Telegram is full of offers like "VIP signals, 94% accuracy, $49 a month". They are hard to argue with, because a screenshot of a winning
trade can be perfectly real. What nobody shows is how easy that number is to make: put the target 1% away and the
stop 8% away, pick long or short with a coin, and about 86% of the trades win. Then one loss takes back the profit of eight wins.

## What it does

Paste messages from a channel, or open the export that Telegram Desktop makes. The file is read in the browser and never uploaded. Then:

- Every call is graded on real Binance candles: did price reach the entry, then the first target or the stop?
- Four numbers stand next to each other: what the channel claims, what happened, what **the same trades at random moments** did, and the win
  rate the trades need to break even.
- Every trade is drawn as a stroke, up for money made and down for money lost. Small wins and deep losses are visible at a glance.
- Deleted posts show up as gaps. Telegram channels number their posts in a row, so a missing number is a deleted post. Posts edited after the
  trade ended are counted too.
- If the advertised leverage would liquidate the position before the channel's own stop, the trade is closed there.
- Any trade can be replayed on the chart, candle by candle, from the minute it was posted.
- A single call with no date gets the same test before it plays out: how often this exact trade worked over the last weeks, and how often it has to.

## How to try it in one minute

Open https://pythonhack000.github.io/tradevision/?lang=en&view=signals , choose a voice, press "Check a made-up one". That channel is invented
and says so: the prices are real, and a coin toss picked long or short. It claims 94%, shows 86%, and random entries get 85%.

## Does the check itself tell the truth?

We tested it on 1,500 made-up channels whose skill we know, on real BTC, ETH and SOL candles from 2024 to 2026 (`npm run backtest:channels`).

| Channel (40 calls each) | Win rate | Same trades at random | Called better than luck |
|---|---:|---:|---:|
| Coin toss, target and stop 1% to 4% | 50.4% | 49.7% | 5.0% |
| Coin toss, target 1%, stop 8% | 86.2% | 86.3% | 2.0% |
| Coin toss, half of the losing posts deleted | 66.9% | 50.5% | 4.7% |
| Knows the right side for 1 call in 4 | 59.8% | 49.6% | 33.7% |
| Knows the right side for 1 call in 2 | 68.5% | 49.3% | 78.7% |

The test allows 5% false praise, and that is what coin-toss channels got. Deleting half of the losses lifts a channel from 50% to 67%. If the check
ignored the missing posts, 56% of those channels would pass as skilled. It counts them, so 4.7% do.

It also misses things. With 40 calls, a channel with a small real edge is recognised one time in three. "No better than random" means we found
no skill in this record. It does not prove there is none.

## How we built it

React 19, TypeScript and Vite; the check is about 500 lines with its own tests.

- A parser for English and Russian call layouts, for Telegram's `result.json`, and for messages copied out of Telegram.
- Grading on 15-minute candles. When one candle touches both the target and the stop, we load its minutes to see which came first.
- The control group: the same side and distances, opened every two hours over the four weeks before the week of the post. It never sees a candle from
  after the post; a test checks that.
- The chance of the record by luck is an exact Poisson-binomial sum, because every trade has its own odds.
- Deleted posts are then added as losses, and the verdict has to survive that too.

## Challenges

The first idea was to compare a channel with 50%. That is wrong: a fair comparison for a near target and a far stop is 86%, so each trade needed its own
control group. The second surprise came from our own site. It read prices from api.binance.com, which is closed to visitors in the US, so they would
have seen demo candles. The whole app now uses Binance's public market-data host.

## Limits

- Crypto pairs listed on Binance spot. Gold and forex channels are not graded: our source for gold is futures, and its price differs from broker quotes.
- The first target counts as a win, which is the kindest reading for the channel. Costs are 0.1% each way; funding is ignored.
- The parser reads the common layouts. It skips messages it cannot read.
- A deleted post could have been an advert. We show the count and the worst case, and leave the conclusion to the reader.
- Calls of one channel overlap in time, so they are not fully independent.

## What existed before and what is new

TradeBoard existed before this event: the charts, the AI teacher Lilith, bar replay, news, the capital screen and the backtest of our own forecasts were built in
November and December 2026 and the app was entered in "AI in Finance" on Devpost.

Built for this event, from December 20, 2026: the whole Signal Check (parser, grading, control group, deleted-post detection, the screen, replay from a
graded call), its test on 1,500 made-up channels, the sample channel, and the move to a price source that works in the US.

## AI help and third-party data

The code was written with Claude (Anthropic) as a coding assistant. The numbers above come from `npm run backtest:channels`. The check uses no AI model: it is
arithmetic on candles. An optional button asks Lilith, the app's AI teacher, to explain the report; that sends the totals and not the messages.
Market data: Binance public API. Libraries: React, lightweight-charts, Zustand, Motion, Lucide.

## Not financial advice

This is an educational tool. It grades the past, and a good past record promises nothing.

## Links

- Video (1:32): https://youtu.be/Xn9HYii3yNo
- App: https://pythonhack000.github.io/tradevision/?lang=en&view=signals
- Code: https://github.com/pythonhack000/tradevision
- Test of the check: https://github.com/pythonhack000/tradevision/blob/main/backtest/results/channels.md

Built with: React, TypeScript, Vite, lightweight-charts, Binance API, Vitest, Supabase
