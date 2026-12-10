# TradeBoard: an AI trading teacher that tests itself

Devpost draft for "AI in Finance: Investing & Financial Decisions".

## Tagline

A charting app with an AI teacher that draws on the chart, and a public backtest that shows exactly how much
its forecasts are worth: as much as a coin flip, and the app now tells its users so.

## Inspiration

Beginner traders learn from screenshots full of confident arrows. Nobody shows how often those arrows are
right. TradeBoard started as a chart app with an AI teacher that draws levels and scenario paths on the chart.
Before calling that "AI for investing decisions", we wanted to know whether the paths predict anything.

## What it does

- **Live charts** for crypto, stocks, indices, metals and forex, with drawing tools and bar replay.
- **Lilith, the AI teacher**: one chat that explains a chart, gives step-by-step lessons, runs an entry checklist
  ("should I enter?") and reviews the student's past trades. She draws levels, circles and a scenario path
  with a target on the chart.
- **Bar replay with scoring**: cut the chart at a past candle, let the AI and the student each call a target
  using only the past, play the future forward, and grade both.
- **New for this event: an honest backtest** (`npm run backtest`) of the built-in chart analyzer that produces
  the scenario paths, and **an honesty note on the chart**: when a target is closer than one ATR, the app
  writes under it that the target sits inside one candle's noise and that such calls hit 49% in the backtest.

## How we built it

- React 19 + TypeScript + Vite, lightweight-charts, Zustand; Supabase Edge Functions (Deno) and Postgres.
- **AI methods**
  - A deterministic chart analyzer (EMA trend, swing levels with touch counts, ATR, pivots) that writes the
    breakdown and the scenario path. This is what the backtest measures.
  - An LLM teacher behind a Supabase Edge Function that races several free-tier providers (Gemini Flash-Lite,
    Cerebras and others) and takes the first answer; she receives the real price levels and a
    ready forecast computed by the app, and answers with tagged drawing commands. The app snaps every drawing to a real level
    and drops invented ones; if her words contradict the arrow, she is asked again once.
  - Long-term memory with pgvector (384-dim gte-small embeddings) and a curated knowledge base of 55 lesson
    cards.
- **Evaluation** (in `backtest/`, about 400 lines with 13 tests):
  - Binance spot candles for BTC, ETH and SOL, 1h and 4h, 2022-01-01 to 2026-12-01, committed with SHA-256
    hashes so every number is reproducible offline.
  - Walk-forward: each call is made from the 500 candles up to that bar only. A test replaces every later
    candle and checks the call does not change.
  - Graded by the app's own replay judge (target reached before an equal move the other way, within 48 bars),
    one call every 48 bars so no two calls share a candle, against a 50% coin-flip baseline with Wilson
    intervals and an exact binomial test.
  - A trading test on the same calls with next-bar entry, 0.10% fee and 0.05% slippage per side, against
    buy-and-hold.

## Results

| | Settled calls | Hit rate | 95% CI | p vs 50% |
|---|---:|---:|---|---:|
| All series | 2,675 | 48.8% | 46.9% to 50.7% | 0.23 |
| Targets at least 1 ATR away | 956 | 51.4% | 48.2% to 54.5% | 0.42 |

- **The analyzer has no measurable edge.** No series and no trend regime differs significantly from a coin
  flip.
- 69% of the targets are closer than one ATR: inside the range of a single ordinary candle.
- Trading every call loses the whole account on all six series once costs are paid: the average trade is
  -0.35% against 0.30% round-trip costs.
- The 1 ATR threshold was fixed before the run and not tuned on this data.

We then tried six simple direction rules (`npm run backtest:rules`), picking the best on 2022-2024 and checking it once on
2025-2026. It fell from 57.5% to 47.6%. The forecast the teacher draws today scored 52.0% on the unseen years (p = 0.16), and
the chart writes that number under every one of its arrows.

Full tables: `backtest/results/report.md` and `backtest/results/rules.md`.

## What we changed because of it

The chart now marks any scenario target closer than one ATR with "inside one candle's noise, backtest: 49%, a coin flip", and the written breakdown says the same.
The drawings stay, because they teach how to read a chart, but they no longer look like signals.

## Honest limits

- **We did not backtest the LLM on history.** The model was trained on data that includes these years, so any
  historical test of it would be contaminated by memory. Instead, its news-based BTC calls are now recorded
  live every 6 hours and graded 24 hours later by the server (`tv.news_calls`, hourly job since 2026-12-09).
  That record is too young to judge; we report it as a running count, not a result.
- Bar data cannot tell which came first when one candle touches both target and stop. Those calls (552) are
  reported apart instead of being counted as hits or misses.
- Shorts in the trading test assume a perpetual future with funding ignored; one-bar data gaps are reported.
- Three liquid crypto pairs and two timeframes only. A different market could behave differently.

## Not financial advice

TradeBoard is educational software. Nothing in it is a recommendation to buy or sell. The backtest shows its
forecasts should not be traded.

## Prior work and AI assistance

The app and the teacher speak English and Russian. Lilith swears by default; the first screen warns about it and offers a
mode without profanity.

- TradeBoard existed before this event: charts, the AI teacher, replay and alerts were built in November 2026.
- Built for this event (from 2026-12-09): the backtest, its tests and report, the English results page, the honesty note on the chart and
  in the breakdown, and the hourly forward record of the LLM's calls.
- Code was written with help from Claude (Anthropic) as a coding assistant. Every number in this write-up comes
  from `npm run backtest` on the committed data.
- Third-party data: Binance public market data (candles), Yahoo Finance chart API, ForexFactory calendar,
  alternative.me Fear & Greed, public crypto news RSS feeds.

## Try it

- Results page (English): https://pythonhack000.github.io/tradevision/backtest.html
- Live app: https://pythonhack000.github.io/tradevision/?lang=en
- Code: https://github.com/pythonhack000/tradevision
- Reproduce the numbers: `npm install && npm run backtest` (no keys, no network needed).
