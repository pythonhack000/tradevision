# Does the signal check tell the truth?

Run with `npm run backtest:channels` (needs network: it downloads public Binance 15-minute candles).

300 made-up channels of each kind, 40 calls each within 60 days, on real BTC, ETH and SOL candles from
2024-01-01 to 2026-10-01. The side of a "random" call is a coin toss, so a channel made of them has no skill by construction.
A channel is called "better than luck" when the same trades opened at ordinary moments of the four weeks before would win
as often less than 5% of the time. Records under 20 finished calls are not judged. Ranges are 95% Wilson intervals.

| Channel | Win rate | Same trades at random moments | Called better than luck | Called better only if deleted posts are ignored |
|---|---:|---:|---:|---:|
| Random calls, target and stop 1% to 4% | 50.4% | 49.7% | 5.0% (3.1% to 8.1%) | 0.0% (0.0% to 1.3%) |
| Random calls, near target (1%) and far stop (8%) | 86.2% | 86.3% | 2.0% (0.9% to 4.3%) | 0.0% (0.0% to 1.3%) |
| Random calls, half of the losing posts deleted | 66.9% | 50.5% | 4.7% (2.8% to 7.7%) | 51.3% (45.7% to 56.9%) |
| Skill: the right side known for 1 call in 4 | 59.8% | 49.6% | 33.7% (28.6% to 39.2%) | 0.0% (0.0% to 1.3%) |
| Skill: the right side known for 1 call in 2 | 68.5% | 49.3% | 78.7% (73.7% to 82.9%) | 0.0% (0.0% to 1.3%) |
