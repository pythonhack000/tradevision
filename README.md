
<div align="center">
   <img src="public/icons/icon.svg" width="72" alt="TradeBoard logo">
   <h1>TradeBoard</h1>
   <p>A minimal, black-and-white chart where an AI assistant answers by drawing directly on it — trendlines, levels, zones — animated like chalk, synced to a streamed explanation. Educational tool, not a signal service.</p>
   <a href="https://pythonhack000.github.io/tradevision/" target="_blank"><b>🌐 Live Demo</b></a>
</div>

---

## 🚀 Features

- 📈 **Live candlestick chart** with manual drawing tools (trendline, horizontal, rectangle, fibonacci, text)
- 🧠 **AI chat that draws on the chart** — ask about levels, zones, or structure and watch it draw as it explains
- 🤖 **AI that operates the site** — sets price alerts, keeps a trade journal, switches symbol and timeframe, toggles indicators and updates your capital; every action shows a receipt with Undo
- 🔔 **Price alerts** — fire with sound, a toast and a system notification; alerts on other symbols are checked in the background
- 📓 **Trade journal** — notes stamped with symbol and price, written by you or the AI, with an AI review of your mistakes
- ✏️ **Chalk-style animated reveal** for AI-drawn shapes, distinct from instant manual drawings
- 🧩 **Multi-provider AI**: OpenAI, Anthropic, Gemini, Cerebras, Ollama, or a built-in local analyzer
- ☁️ **PWA**: install as an app on desktop/mobile
- ⚡ **Fast**: built with Vite + React + TypeScript

---

## 🛠️ Getting Started

### 1. Clone the repo
```bash
git clone https://github.com/pythonhack000/tradevision.git
cd tradevision
```

### 2. Install dependencies
```bash
npm install
```

### 3. AI (server)
The built-in AI runs on the `tv-ai` Supabase Edge Function: a chain of free official LLM tiers
(Groq → Cerebras → Gemini → Kilo Gateway → OVHcloud → OpenRouter → NVIDIA NIM → Mistral → Pollinations; Kilo, OVHcloud and
Pollinations need no key). Providers race: the next one starts two seconds after the previous or as soon as it fails, and the
first answer wins. When none can answer, the built-in local analyzer does. It remembers each visitor
(journal, facts, conclusions, trading style) and draws on a shared trading knowledge base (`knowledge/*.md`).

Set any of these in Supabase → Edge Functions → Secrets (a missing key just skips that provider):
`GROQ_API_KEY`, `CEREBRAS_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`,
`OPENROUTER_API_KEY`, `MISTRAL_API_KEY`. Override a model with `<PROVIDER>_MODEL`, e.g. `GROQ_MODEL`.
Personal memory goes to every provider by default; set `AI_PERSONAL_SHARING=trusted_only` to keep it from
providers whose free tier may train on prompts. Pollinations never receives it (its feed can be public).

Knowledge base: edit `knowledge/*.md`, run `npm run knowledge`, then POST
`supabase/functions/_shared/ai/knowledge.json` to `tv-seed` with the `x-admin-secret` header
(value in `tv.config`), repeating while the response has `pending > 0`.

### 4. (Optional) Your own AI provider key
Create `.env.local` and add one or more:
```
VITE_OPENAI_API_KEY=your_key_here
VITE_ANTHROPIC_API_KEY=your_key_here
VITE_GEMINI_API_KEY=your_key_here
VITE_CEREBRAS_API_KEY=your_key_here
```
Or skip this and configure keys later from the Settings panel in the app.

### 5. Run locally
```bash
npm run dev
```
Visit [http://localhost:3000](http://localhost:3000)

---

## Signal check

Someone in a Telegram chat sells "94% accurate" trading signals. Before paying, paste the messages or open the channel's
Telegram Desktop export (`result.json`) at [?view=signals](https://pythonhack000.github.io/tradevision/?view=signals).
The file is read in the browser and never uploaded.

- Every call is graded on real Binance candles: 15-minute ones, and minute by minute when a candle holds both the target and the stop.
- Next to the channel's win rate stands a control group: the same coin, side and distances, opened every two hours of the four weeks
  before the post. A target 1% away with a stop 8% away wins about 86% of the time with no skill at all.
- Numbers missing from the channel's post numbering are deleted posts. They are counted, and so are posts edited after the trade closed.
- If the leverage liquidates the position before the channel's own stop, the trade is closed there.

Does the check tell the truth? `npm run backtest:channels` feeds it 1,500 made-up channels whose skill is known. Channels of pure coin
tosses were called "better than luck" 5.0% of the time, which is the 5% the test allows. A channel that really knows the right side for half of
its calls was recognised 78.7% of the time, for a quarter of its calls 33.7%. So with 40 calls a small edge is often missed.
Tables: [`backtest/results/channels.md`](backtest/results/channels.md).

Limits: crypto pairs listed on Binance spot only, the first target counts as a win, a trade lives up to a week, and the parser reads the common
English and Russian layouts. `public/sample-channel.json` is made up (`npm run sample:channel`).

## Does the analyzer actually work? (backtest)

TradeBoard draws a scenario path on the chart: the trend, the nearest levels and a target. `npm run backtest`
checks those calls honestly on public data, and every number in the report comes from that one command.

- **Data:** Binance spot candles for BTC, ETH and SOL, 1h and 4h, 2022-01-01 to 2026-12-01, saved in
  `backtest/data` with SHA-256 hashes in the report (`npm run backtest -- --refresh` downloads them again).
- **No look-ahead:** each call is made from the 500 candles up to that bar only; a test replaces every later
  candle and checks the call does not change.
- **Grading:** the app's own replay judge. A hit is the target before an equal move the other way, within 48
  bars. Calls are taken every 48 bars, so no two share a candle. A bar that touched both levels is counted apart
  as ambiguous, because bar data cannot say which came first.
- **Trading test:** next-bar entry, 0.10% fee and 0.05% slippage per side, one position at a time.

**Result: the analyzer has no edge.** On 2,675 settled calls it is right 48.8% of the time (95% CI 46.9% to
50.7%, p = 0.23 against a coin flip). Most targets sit closer than one ATR, inside a single bar's noise, and
trading the calls loses everything to costs on every series. Full tables: [`backtest/results/report.md`](backtest/results/report.md). Results page: https://pythonhack000.github.io/tradevision/backtest.html

What this means for users: TradeBoard's drawings are a way to learn to read a chart, not signals to trade.
This is educational software, not financial advice.

## 🚢 Deploy

This project auto-deploys to GitHub Pages on every push to `main`:
- **Live:** https://pythonhack000.github.io/tradevision/

To build manually:
```bash
npm run build
```
Output in `/dist`.

---

## 🤝 Contributing
Pull requests welcome! For major changes, open an issue first.

---

## Credits

- The leather wallet on the capital screen is adapted from [Wallet by ncdai](https://21st.dev/@ncdai/components/chanhdai-wallet) (MIT).

## 📄 License
MIT

---

<div align="center">
   <sub>Made with ❤️ by Bekha</sub>
</div>
