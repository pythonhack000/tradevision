
<div align="center">
   <h1>TRADEBOARD</h1>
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

### 3. (Optional) Set up an AI provider key
Create `.env.local` and add one or more:
```
VITE_OPENAI_API_KEY=your_key_here
VITE_ANTHROPIC_API_KEY=your_key_here
VITE_GEMINI_API_KEY=your_key_here
VITE_CEREBRAS_API_KEY=your_key_here
```
Or skip this and configure keys later from the Settings panel in the app.

### 4. Run locally
```bash
npm run dev
```
Visit [http://localhost:3000](http://localhost:3000)

---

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

## 📄 License
MIT

---

<div align="center">
   <sub>Made with ❤️ by Bekha</sub>
</div>
