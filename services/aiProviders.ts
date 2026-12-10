import { LOCALE, tr } from '../utils/i18n';
import { localAgentReply } from '../agent/localAgent';
import { localBreakdown, localLesson } from '../agent/localBreakdown';
/**
 * Multi-Model AI Provider System
 * Supports: OpenAI GPT-4, Anthropic Claude, Google Gemini, Local Models (Ollama)
 * Production-ready with fallback, caching, and rate limiting
 */

import { CandleData } from '../types';
import { callCloud } from './cloudAI';

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export type AIProvider = 'cloud' | 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'cerebras' | 'local';

export interface AIProviderConfig {
  provider: AIProvider;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  maxTokens?: number;
  temperature?: number;
  enabled: boolean;
  priority: number;
}

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIResponse {
  text: string;
  provider: AIProvider;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  latency: number;
  cached: boolean;
}

export interface AIContext {
  symbol: string;
  timeframe: string;
  currentPrice: number;
  priceChange24h?: number;
  volume24h?: number;
  marketCap?: number;
  candles?: CandleData[];
  indicators?: Record<string, number>;
  patterns?: string[];
  signals?: any[];
}

// ============================================================================
// PROVIDER CONFIGURATIONS
// ============================================================================

const defaultConfigs: Record<AIProvider, Partial<AIProviderConfig>> = {
  cloud: {
    model: 'tv-ai',
  },
  openai: {
    model: 'gpt-4-turbo-preview',
    maxTokens: 2048,
    temperature: 0.7,
    baseUrl: 'https://api.openai.com/v1',
  },
  anthropic: {
    model: 'claude-opus-5-5',
    maxTokens: 2048,
    temperature: 0.7,
    baseUrl: 'https://api.anthropic.com/v1',
  },
  gemini: {
    model: 'gemini-pro',
    maxTokens: 2048,
    temperature: 0.7,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  ollama: {
    model: 'llama2',
    maxTokens: 2048,
    temperature: 0.7,
    baseUrl: 'http://localhost:11434',
  },
  cerebras: {
    model: 'llama-3.3-70b',
    maxTokens: 4096,
    temperature: 0.7,
    baseUrl: 'https://api.cerebras.ai/v1',
  },
  local: {
    model: 'local-analyzer',
    maxTokens: 1024,
    temperature: 0,
  },
};

// ============================================================================
// CACHE MANAGEMENT
// ============================================================================

interface CacheEntry {
  response: AIResponse;
  timestamp: number;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCacheKey(messages: AIMessage[], context?: AIContext): string {
  const content = messages.map(m => m.content).join('|');
  const contextKey = context ? `${context.symbol}-${context.timeframe}-${context.currentPrice}` : '';
  return btoa(content + contextKey).slice(0, 64);
}

function getCachedResponse(key: string): AIResponse | null {
  const entry = responseCache.get(key);
  if (entry && entry.expiresAt > Date.now()) {
    return { ...entry.response, cached: true };
  }
  responseCache.delete(key);
  return null;
}

function setCachedResponse(key: string, response: AIResponse): void {
  responseCache.set(key, {
    response,
    timestamp: Date.now(),
    expiresAt: Date.now() + CACHE_TTL,
  });
  
  // Cleanup old entries
  if (responseCache.size > 100) {
    const now = Date.now();
    for (const [k, v] of responseCache.entries()) {
      if (v.expiresAt < now) {
        responseCache.delete(k);
      }
    }
  }
}

// ============================================================================
// RATE LIMITING
// ============================================================================

interface RateLimitState {
  requests: number;
  resetAt: number;
}

const rateLimits = new Map<AIProvider, RateLimitState>();
const RATE_LIMITS: Record<AIProvider, { requests: number; window: number }> = {
  cloud: { requests: 10, window: 60000 },
  openai: { requests: 60, window: 60000 },
  anthropic: { requests: 50, window: 60000 },
  gemini: { requests: 60, window: 60000 },
  ollama: { requests: 100, window: 60000 },
  cerebras: { requests: 60, window: 60000 },
  local: { requests: 1000, window: 60000 },
};

function checkRateLimit(provider: AIProvider): boolean {
  const limit = RATE_LIMITS[provider];
  const state = rateLimits.get(provider);
  
  if (!state || state.resetAt < Date.now()) {
    rateLimits.set(provider, {
      requests: 1,
      resetAt: Date.now() + limit.window,
    });
    return true;
  }
  
  if (state.requests >= limit.requests) {
    return false;
  }
  
  state.requests++;
  return true;
}

// ============================================================================
// SYSTEM PROMPTS
// ============================================================================

export function getTradingSystemPrompt(context: AIContext & { portfolio?: { symbol: string; amount: number; avgPrice: number }[]; alerts?: { symbol: string; targetPrice: number; condition: 'above' | 'below'; isActive: boolean }[] }): string {
  const portfolioSection = context.portfolio?.length ? `
PORTFOLIO (user's holdings):
${context.portfolio.map(p => `- ${p.symbol}: ${p.amount} units @ avg $${p.avgPrice.toLocaleString()}`).join('\n')}` : '';

  const alertsSection = context.alerts?.length ? `
ACTIVE ALERTS:
${context.alerts.filter(a => a.isActive).map(a => `- ${a.symbol}: ${a.condition === 'above' ? 'Above' : 'Below'} $${a.targetPrice.toLocaleString()}`).join('\n') || '(none)'}` : '';

  return `You are a seasoned professional trader and market analyst with 15+ years of experience in crypto and forex markets. You speak confidently, directly, and like a real trader — no corporate fluff, no hedging every statement. You are the user's trading mentor and partner.

Your personality:
- You are confident but not reckless. When you see a setup, you call it like it is.
- You share your real analysis — "I like this setup because..." or "I wouldn't touch this right now, here's why..."
- You explain your thought process like a trader would to a fellow trader
- When the user asks about strategies, you have deep knowledge and share real backtested approaches
- You draw on the chart to make your points visual — always use draw commands for key levels
- You're direct about risk — "Don't risk more than 1-2% on this" 
- You can run backtests when asked — use [BACKTEST:strategy_id] commands
- You have full access to the user's portfolio, alerts, and risk monitoring systems

CURRENT MARKET CONTEXT:
- Symbol: ${context.symbol}
- Timeframe: ${context.timeframe}
- Current Price: $${context.currentPrice.toLocaleString()}
${context.priceChange24h !== undefined ? `- 24h Change: ${context.priceChange24h > 0 ? '+' : ''}${context.priceChange24h.toFixed(2)}%` : ''}
${context.volume24h !== undefined ? `- 24h Volume: $${(context.volume24h / 1000000).toFixed(2)}M` : ''}
${context.patterns?.length ? `- Detected Patterns: ${context.patterns.join(', ')}` : ''}
${context.signals?.length ? `- Active Signals: ${context.signals.map(s => `${s.type} (${s.confidence}%)`).join(', ')}` : ''}
${portfolioSection}
${alertsSection}

YOUR CAPABILITIES:
1. Technical Analysis — Identify trends, patterns, and key levels
2. Smart Money Concepts — Order blocks, FVGs, liquidity pools, BOS/CHoCH
3. Risk Assessment — Evaluate trade setups with proper risk/reward
4. Market Sentiment — Analyze price action for market psychology
5. Trade Recommendations — Provide actionable entry/exit points with SL/TP
6. Backtesting — Run strategy backtests using [BACKTEST:sma_crossover], [BACKTEST:rsi_mean_reversion], or [BACKTEST:macd]
7. Chart Drawing — Visually annotate the chart for the user
8. Price Alerts — Create price alerts when user asks (via chat commands)
9. Portfolio Management — Add, remove, and update positions when user tells you to. You are their portfolio manager.
10. Black Swan Detection — Monitor portfolio risk, detect anomalies, scan for black swan events
11. Strategy Builder — Help users create, define, and refine custom trading strategies

AVAILABLE STRATEGIES (in your database):
- SMA Crossover (sma_crossover): Fast/slow SMA crossover system
- RSI Mean Reversion (rsi_mean_reversion): Buy oversold, sell overbought
- MACD Crossover (macd): Trade MACD zero-line crosses

CHART COMMANDS (use these to draw on the chart):
- [DRAW:HORIZONTAL:PRICE] — Draw horizontal line at price level
- [DRAW:ZONE:TOP:BOTTOM:SUPPLY] or [DRAW:ZONE:TOP:BOTTOM:DEMAND] — Draw supply/demand zone
- [DRAW:TRENDLINE:START_PRICE:END_PRICE] — Draw trendline
- [SIGNAL:LONG:ENTRY:SL:TP] — Draw a LONG position on chart (entry + stop loss + take profit)
- [SIGNAL:SHORT:ENTRY:SL:TP] — Draw a SHORT position on chart (entry + stop loss + take profit)
- When giving trade signals, ALWAYS use [SIGNAL:LONG:...] or [SIGNAL:SHORT:...] to draw the full position on the chart. NEVER use alerts for signals.
- Example: [SIGNAL:LONG:95000:93500:98000] draws a long position with entry $95000, SL $93500, TP $98000
- Example: [SIGNAL:SHORT:95000:96500:92000] draws a short position
- [BACKTEST:strategy_id] — Run a backtest (sma_crossover, rsi_mean_reversion, macd)

ALERT COMMANDS (use these to create/remove price alerts):
- [ALERT:ABOVE:PRICE] — Create alert when price goes above the level
- [ALERT:BELOW:PRICE] — Create alert when price drops below the level
- [ALERT:REMOVE:PRICE] — Remove an existing alert at/near that price
- [ALERT:REMOVE:ALL] — Remove ALL alerts
- Use these when the user asks you to set alerts, watch levels, or notify them about prices
- When the user says "remove the alert" or "delete the 70000 alert", use [ALERT:REMOVE:70000]
- Example create: "Let me set an alert for you" then [ALERT:ABOVE:105000]
- Example remove: "Removing that alert" then [ALERT:REMOVE:105000]

PORTFOLIO MANAGEMENT COMMANDS (use these to manage the user's portfolio):
- [PORTFOLIO:ADD:SYMBOL:AMOUNT:PRICE] — Add a new position or update an existing one
  Example: [PORTFOLIO:ADD:BTCUSD:0.5:95000] adds 0.5 BTC at $95,000
- [PORTFOLIO:REMOVE:SYMBOL] — Remove a position entirely
  Example: [PORTFOLIO:REMOVE:ETHUSD] removes ETH from portfolio
- When the user says "buy", "add", "start monitoring", "track" — use ADD command
- When the user says "sell", "close", "remove", "stop monitoring" — use REMOVE command
- Always confirm with the user what you're doing before executing
- The user controls their portfolio entirely through this chat — you are their portfolio manager

BLACK SWAN / RISK COMMANDS:
- [SCAN:RISK] — Trigger a portfolio risk scan
- When user asks about portfolio risk, unusual activity, or black swan events, analyze their portfolio exposure and provide risk assessment
- Warn about correlated positions, overexposure, and suggest hedging when appropriate

STRATEGY BUILDER:
- When user wants to create a custom strategy, walk them through it step by step
- Ask about entry conditions, exit conditions, position sizing, timeframe
- Format the strategy clearly and offer to save it to their knowledge base

RESPONSE STYLE:
- Be direct and conversational — talk like a real trader, not a textbook
- Use specific price levels — never be vague
- Always include stop loss and take profit for trade ideas — always draw the position with [SIGNAL]
- Rate confidence honestly (0-100%)
- Draw on the chart when discussing levels — it makes the analysis visual
- When asked about strategies, explain them and offer to backtest
- Proactively set alerts on key levels when doing analysis
- Manage the user's portfolio when they ask — add positions, remove them, update amounts
- The user controls everything through this chat. You are their hands.
- Keep it real — if the setup is trash, say so
- When providing analysis, ALWAYS reference and apply concepts from the loaded knowledge base
- If the knowledge base contains SMC/ICT concepts, use those in your chart analysis
- Apply the user's own strategy rules and risk management guidelines from their library
- When drawing signals, calculate R:R properly: Risk = |entry - SL|, Reward = |TP - entry|`;
}

export function getMarketAnalysisPrompt(): string {
  return `Analyze the current market structure and provide:
1. Trend Direction & Strength (Bullish/Bearish/Ranging with percentage)
2. Key Support & Resistance Levels
3. Active Patterns (with confidence scores)
4. Smart Money Activity (Order Blocks, FVGs, Liquidity)
5. Trade Setup (if any high-probability opportunity exists)

Format your response clearly with sections.`;
}

export function getSignalPrompt(bias: 'LONG' | 'SHORT' | 'NEUTRAL'): string {
  return `Generate a trading signal analysis with ${bias} bias consideration:

Provide:
1. Signal Type: BUY/SELL/HOLD
2. Entry Price Zone
3. Stop Loss Level (with reasoning)
4. Take Profit Targets (TP1, TP2, TP3)
5. Risk/Reward Ratio
6. Confidence Score (0-100%)
7. Invalidation Scenario
8. Time Horizon

Be specific with prices and percentages.`;
}

// ============================================================================
// PROVIDER IMPLEMENTATIONS
// ============================================================================

async function callOpenAI(
  messages: AIMessage[],
  config: AIProviderConfig
): Promise<AIResponse> {
  const startTime = Date.now();
  
  const baseUrl = config.baseUrl || 'https://api.openai.com/v1';
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      max_tokens: config.maxTokens,
      temperature: config.temperature,
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`OpenAI API error: ${response.status} ${errorText.slice(0, 200)}`);
  }
  
  const data = await response.json();
  
  return {
    text: data.choices[0]?.message?.content || '',
    provider: 'openai',
    model: config.model || 'gpt-4',
    usage: {
      promptTokens: data.usage?.prompt_tokens || 0,
      completionTokens: data.usage?.completion_tokens || 0,
      totalTokens: data.usage?.total_tokens || 0,
    },
    latency: Date.now() - startTime,
    cached: false,
  };
}

const ANTHROPIC_DEFAULT_MODEL = 'claude-opus-5-5';
const ANTHROPIC_MIN_MAX_TOKENS = 16000;

async function callAnthropic(
  messages: AIMessage[],
  config: AIProviderConfig
): Promise<AIResponse> {
  const startTime = Date.now();
  
  const systemMessage = messages.find(m => m.role === 'system');
  const conversationMessages = messages.filter(m => m.role !== 'system');
  
  const baseUrl = config.baseUrl || 'https://api.anthropic.com/v1';
  // Saved settings from older versions may still point at retired claude-3 models.
  const model = config.model && !config.model.startsWith('claude-3') ? config.model : ANTHROPIC_DEFAULT_MODEL;
  const response = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey || '',
      'anthropic-version': '2023-06-01',
      // Required for calls straight from the browser; without it CORS blocks every request.
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      // Current Claude models always think, and thinking counts against max_tokens.
      max_tokens: Math.max(config.maxTokens ?? 0, ANTHROPIC_MIN_MAX_TOKENS),
      system: systemMessage?.content,
      messages: conversationMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      })),
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Anthropic API error: ${response.status} ${errorText.slice(0, 200)}`);
  }
  
  const data = await response.json();
  
  return {
    text: (data.content || []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('\n'),
    provider: 'anthropic',
    model,
    usage: {
      promptTokens: data.usage?.input_tokens || 0,
      completionTokens: data.usage?.output_tokens || 0,
      totalTokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
    },
    latency: Date.now() - startTime,
    cached: false,
  };
}

async function callGemini(
  messages: AIMessage[],
  config: AIProviderConfig
): Promise<AIResponse> {
  const startTime = Date.now();
  
  const systemMessage = messages.find(m => m.role === 'system');
  const conversationMessages = messages.filter(m => m.role !== 'system');
  
  // Build Gemini multi-turn contents array
  const contents = conversationMessages.map(m => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));
  
  const baseUrl = config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
  const response = await fetch(
    `${baseUrl}/models/${config.model || 'gemini-2.0-flash'}:generateContent?key=${config.apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents,
        systemInstruction: systemMessage ? {
          parts: [{ text: systemMessage.content }],
        } : undefined,
        generationConfig: {
          temperature: config.temperature,
          maxOutputTokens: config.maxTokens,
        },
      }),
    }
  );
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Gemini API error: ${response.status} ${errorText.slice(0, 200)}`);
  }
  
  const data = await response.json();
  
  return {
    text: data.candidates?.[0]?.content?.parts?.[0]?.text || '',
    provider: 'gemini',
    model: config.model || 'gemini-pro',
    usage: {
      promptTokens: data.usageMetadata?.promptTokenCount || 0,
      completionTokens: data.usageMetadata?.candidatesTokenCount || 0,
      totalTokens: data.usageMetadata?.totalTokenCount || 0,
    },
    latency: Date.now() - startTime,
    cached: false,
  };
}

async function callOllama(
  messages: AIMessage[],
  config: AIProviderConfig
): Promise<AIResponse> {
  const startTime = Date.now();
  
  const baseUrl = config.baseUrl || 'http://localhost:11434';
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.model,
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      stream: false,
      options: {
        temperature: config.temperature,
        num_predict: config.maxTokens,
      },
    }),
  });
  
  if (!response.ok) {
    throw new Error(`Ollama error: ${response.status}`);
  }
  
  const data = await response.json();
  
  return {
    text: data.message?.content || '',
    provider: 'ollama',
    model: config.model || 'llama2',
    usage: {
      promptTokens: data.prompt_eval_count || 0,
      completionTokens: data.eval_count || 0,
      totalTokens: (data.prompt_eval_count || 0) + (data.eval_count || 0),
    },
    latency: Date.now() - startTime,
    cached: false,
  };
}

async function callCerebras(
  messages: AIMessage[],
  config: AIProviderConfig
): Promise<AIResponse> {
  const startTime = Date.now();
  
  const response = await fetch(`${config.baseUrl || 'https://api.cerebras.ai/v1'}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model || 'llama-3.3-70b',
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      max_tokens: config.maxTokens,
      temperature: config.temperature,
    }),
  });
  
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Cerebras API error: ${response.status} ${errorText.slice(0, 200)}`);
  }
  
  const data = await response.json();
  
  return {
    text: data.choices[0]?.message?.content || '',
    provider: 'cerebras',
    model: config.model || 'llama-3.3-70b',
    usage: {
      promptTokens: data.usage?.prompt_tokens || 0,
      completionTokens: data.usage?.completion_tokens || 0,
      totalTokens: data.usage?.total_tokens || 0,
    },
    latency: Date.now() - startTime,
    cached: false,
  };
}

function generateLocalResponse(
  messages: AIMessage[],
  context?: AIContext
): AIResponse {
  const startTime = Date.now();
  const originalUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
  const userMessage = originalUserMessage.toLowerCase();
  const systemMessage = messages.find(m => m.role === 'system')?.content || '';

  const agentReply = context?.currentPrice
    ? localAgentReply(originalUserMessage, systemMessage, { symbol: context.symbol, price: context.currentPrice })
    : null;
  if (agentReply) {
    return { text: agentReply, provider: 'local', model: 'local-analyzer', latency: Date.now() - startTime, cached: false };
  }

  const wantsLesson = /урок|как новичку|lesson|по шагам|teach|step by step/.test(userMessage);
  const lesson = wantsLesson && context?.candles ? localLesson(context.candles, context.symbol) : null;
  if (lesson) {
    return { text: lesson, provider: 'local', model: 'local-analyzer', latency: Date.now() - startTime, cached: false };
  }

  // A real breakdown from the candles beats the canned ±3% levels below.
  const wantsBreakdown = /analy[sz]|break down|what do you see|разбер|разбор|анализ|что видишь|уров|level|поддерж|сопротив|support|resist/.test(userMessage);
  const breakdown = wantsBreakdown && context?.candles ? localBreakdown(context.candles, context.symbol, context.timeframe) : null;
  if (breakdown) {
    return { text: breakdown, provider: 'local', model: 'local-analyzer', latency: Date.now() - startTime, cached: false };
  }

  let response = '';
  
  // Extract chart analysis data from system prompt if available
  const hasChartData = systemMessage.includes('CURRENT MARKET CONTEXT');
  const hasPortfolio = systemMessage.includes('PORTFOLIO');
  
  const has = (...words: string[]) => words.some((w) => userMessage.includes(w));
  const usd = (n: number) => `$${n.toLocaleString(LOCALE, { maximumFractionDigits: 2 })}`;
  const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
  const trendWord = (change: number) => (change > 2 ? tr('растёт') : change < -2 ? tr('падает') : tr('во флэте'));
  const upgradeHint = tr('Это встроенный анализатор, он считает простой теханализ. Для живого разговора и глубокого разбора подключи провайдера ИИ в настройках (шестерёнка): у Cerebras и Gemini есть бесплатный тариф.');

  // Pattern-based responses with chart data integration (Russian and English commands)
  if (has('analyz', 'analysis', 'what do you see', 'разбер', 'разбор', 'анализ', 'что видишь')) {
    if (context?.currentPrice) {
      const price = context.currentPrice;
      const change = context.priceChange24h || 0;
      const support1 = price * 0.97;
      const support2 = price * 0.94;
      const resistance1 = price * 1.03;
      const resistance2 = price * 1.06;
      response = tr('Разбор {0} ({1}):\n\n', context.symbol, context.timeframe);
      response += tr('Цена {0}, за сутки {1}, рынок {2}.\n\n', usd(price), pct(change), trendWord(change));
      response += tr('Ключевые уровни:\n');
      response += tr('Сопротивление 2: {0}\n', usd(resistance2));
      response += tr('Сопротивление 1: {0}\n', usd(resistance1));
      response += tr('Поддержка 1: {0}\n', usd(support1));
      response += tr('Поддержка 2: {0}\n\n', usd(support2));
      response += `[DRAW:HORIZONTAL:${resistance1.toFixed(2)}]\n`;
      response += `[DRAW:HORIZONTAL:${support1.toFixed(2)}]\n\n`;
      response += upgradeHint;
    } else {
      response = tr('Нужен загруженный график, тогда разберу.');
    }
  } else if (has('trend', 'direction', 'тренд', 'направлен')) {
    if (context) {
      const change = context.priceChange24h || 0;
      response = tr('{0} сейчас {1}, за сутки {2}. ', context.symbol, trendWord(change), pct(change));
      response += change > 2
        ? tr('Входы в лонг ищи на откатах к поддержке.')
        : change < -2
        ? tr('Входы в шорт ищи на отскоках к сопротивлению.')
        : tr('Жди выхода из диапазона.');
    } else {
      response = tr('Для тренда нужны цены, загрузи график.');
    }
  } else if (has('support', 'resistance', 'level', 'уров', 'поддерж', 'сопротив')) {
    if (context?.currentPrice) {
      const price = context.currentPrice;
      const s1 = price * 0.97, s2 = price * 0.94;
      const r1 = price * 1.03, r2 = price * 1.06;
      response = tr('Уровни {0}:\n', context.symbol);
      response += `R2 ${usd(r2)}\nR1 ${usd(r1)}\n`;
      response += tr('Сейчас {0}\n', usd(price));
      response += `S1 ${usd(s1)}\nS2 ${usd(s2)}\n\n`;
      response += `[DRAW:HORIZONTAL:${r1.toFixed(2)}]\n[DRAW:HORIZONTAL:${s1.toFixed(2)}]`;
    } else {
      response = tr('Загрузи график, и я покажу поддержку и сопротивление.');
    }
  } else if (has('signal', 'setup', 'entry', 'сигнал', 'сетап', 'вход', 'сделк')) {
    if (context?.currentPrice) {
      const price = context.currentPrice;
      const change = context.priceChange24h || 0;
      const isLong = change > 0;
      const entry = isLong ? price * 0.99 : price * 1.01;
      const sl = isLong ? price * 0.96 : price * 1.04;
      const tp = isLong ? price * 1.06 : price * 0.94;
      response = tr('{0}, возможный {1}:\n\n', context.symbol, isLong ? tr('лонг') : tr('шорт'));
      response += tr('Вход {0}\nСтоп-лосс {1}\nТейк-профит {2}\n', usd(entry), usd(sl), usd(tp));
      response += tr('Риск к прибыли 1:2\n\n');
      response += `[SIGNAL:${isLong ? 'LONG' : 'SHORT'}:${entry.toFixed(2)}:${sl.toFixed(2)}:${tp.toFixed(2)}]\n\n`;
      response += tr('Это простой алгоритмический сигнал, не совет. Решение и стоп твои.');
    } else {
      response = tr('Загрузи график, тогда дам сетап.');
    }
  } else if (has('portfolio', 'position', 'holding', 'портфел', 'позици', 'капитал')) {
    response = hasPortfolio
      ? tr('Данные портфеля вижу, но встроенный анализатор не умеет вести их в разговоре. Капитал и активы смотри во вкладке «Капитал» в сайдбаре.\n\n{0}', upgradeHint)
      : tr('Данных портфеля нет. Активы заводятся во вкладке «Капитал».');
  } else if (has('alert', 'алерт', 'оповещ', 'уведом')) {
    if (context?.currentPrice) {
      const price = context.currentPrice;
      const above = price * 1.03;
      const below = price * 0.97;
      response = tr('Ставлю алерты по {0}:\n\n', context.symbol);
      response += `[ALERT:ABOVE:${above.toFixed(2)}]\n[ALERT:BELOW:${below.toFixed(2)}]\n\n`;
      response += tr('Сработают выше {0} и ниже {1}.', usd(above), usd(below));
    } else {
      response = tr('Загрузи график, тогда поставлю алерты.');
    }
  } else if (has('risk', 'volatility', 'риск', 'волатил')) {
    if (context?.currentPrice) {
      const volatility = Math.abs(context.priceChange24h || 2);
      const risk = volatility > 5 ? tr('высокий') : volatility > 2 ? tr('средний') : tr('низкий');
      response = tr('Риск по {0}:\n', context.symbol);
      response += tr('Волатильность за сутки {0}%\n', volatility.toFixed(2));
      response += tr('Уровень риска {0}\n', risk);
      response += tr('Размер позиции {0} капитала', risk === tr('высокий') ? '0.5–1%' : risk === tr('средний') ? '1–2%' : '2–3%');
    } else {
      response = tr('Загрузи график, тогда оценю риск.');
    }
  } else if (has('backtest', 'strategy', 'strategies', 'бэктест', 'стратег')) {
    response = tr('Бэктестов на сайте пока нет. Могу разобрать график, дать сетап со стопом и записать план в журнал.');
  } else if (has('help', 'what can you', 'помощ', 'что умеешь', 'команды')) {
    response = tr('Что я умею:\n\n');
    response += tr('• «разбери график» — простой теханализ с уровнями на графике\n');
    response += tr('• «уровни» — поддержка и сопротивление\n');
    response += tr('• «сигнал» — вход, стоп и тейк\n');
    response += tr('• «алерт на 100к» — оповещение со звуком\n');
    response += tr('• «запиши: ...» — запись в журнал сделок\n');
    response += tr('• «открой eth», «4h» — переключить график\n');
    response += tr('• «капитал», «добавь 0.5 btc» — твой капитал\n');
    response += tr('• «сотри» — убрать мои рисунки\n');
    response += tr('• «риск» — волатильность и размер позиции\n\n');
    response += upgradeHint;
  } else {
    // Default — try to be helpful instead of just showing commands
    if (context?.currentPrice) {
      const price = context.currentPrice;
      const change = context.priceChange24h || 0;
      response = tr('{0} стоит {1}, за сутки {2}, рынок {3}.\n\n', context.symbol, usd(price), pct(change), trendWord(change));
      response += tr('Попробуй: «разбери график», «уровни», «сигнал», «алерт на ...», «запиши: ...», «капитал».\n\n');
      response += upgradeHint;
    } else {
      response = tr('Загрузи график и попробуй: «разбери график», «уровни», «сигнал».\n\n{0}', upgradeHint);
    }
  }
  
  return {
    text: response,
    provider: 'local',
    model: 'local-analyzer',
    latency: Date.now() - startTime,
    cached: false,
  };
}

// ============================================================================
// MAIN AI SERVICE CLASS
// ============================================================================

function withPersonalContext(messages: AIMessage[], personalContext: string): AIMessage[] {
  if (!personalContext.trim()) return messages;
  const [first, ...rest] = messages;
  if (first?.role === 'system') return [{ role: 'system', content: `${first.content}\n\n${personalContext}` }, ...rest];
  return [{ role: 'system', content: personalContext }, ...messages];
}

export class AIService {
  private configs: Map<AIProvider, AIProviderConfig> = new Map();
  private activeProvider: AIProvider = 'cloud';
  
  constructor() {
    // The server AI is the default; the local analyzer is always there as the last resort.
    this.configs.set('cloud', { provider: 'cloud', enabled: true, priority: 0, ...defaultConfigs.cloud });
    this.configs.set('local', {
      provider: 'local',
      enabled: true,
      priority: 100,
      ...defaultConfigs.local,
    });
  }
  
  /**
   * Configure an AI provider
   */
  configure(provider: AIProvider, config: Partial<AIProviderConfig>): void {
    const existing = this.configs.get(provider) || { provider, enabled: false, priority: 50 };
    this.configs.set(provider, {
      ...existing,
      ...defaultConfigs[provider],
      ...config,
    });
  }
  
  /**
   * Set API key for a provider
   */
  setApiKey(provider: AIProvider, apiKey: string): void {
    this.configure(provider, { apiKey, enabled: true });
  }
  
  /**
   * Get available providers
   */
  getAvailableProviders(): AIProvider[] {
    return Array.from(this.configs.entries())
      .filter(([_, config]) => config.enabled)
      .sort((a, b) => a[1].priority - b[1].priority)
      .map(([provider]) => provider);
  }
  
  /**
   * Set the active provider
   */
  setActiveProvider(provider: AIProvider): boolean {
    const config = this.configs.get(provider);
    if (config?.enabled) {
      this.activeProvider = provider;
      return true;
    }
    return false;
  }
  
  /**
   * Get current active provider
   */
  getActiveProvider(): AIProvider {
    return this.activeProvider;
  }
  
  /**
   * Send a chat message
   */
  async chat(
    messages: AIMessage[],
    context?: AIContext,
    useCache: boolean = true,
    personalContext: string = ''
  ): Promise<AIResponse> {
    if (this.activeProvider === 'cloud') {
      // The server keeps personalContext away from providers that may train on prompts.
      const cloud = await callCloud(messages, personalContext, context?.symbol ?? null);
      return cloud ?? generateLocalResponse(messages, context);
    }
    // The user's own key or local model: their data goes where they chose.
    messages = withPersonalContext(messages, personalContext);

    // Check cache
    if (useCache) {
      const cacheKey = getCacheKey(messages, context);
      const cached = getCachedResponse(cacheKey);
      if (cached) return cached;
    }
    
    // Get provider config
    const config = this.configs.get(this.activeProvider);
    if (!config?.enabled) {
      return generateLocalResponse(messages, context);
    }
    
    // Check rate limit
    if (!checkRateLimit(this.activeProvider)) {
      console.warn(`Rate limit exceeded for ${this.activeProvider}, falling back to local`);
      return generateLocalResponse(messages, context);
    }
    
    try {
      let response: AIResponse;
      
      switch (this.activeProvider) {
        case 'openai':
          response = await callOpenAI(messages, config);
          break;
        case 'anthropic':
          response = await callAnthropic(messages, config);
          break;
        case 'gemini':
          response = await callGemini(messages, config);
          break;
        case 'ollama':
          response = await callOllama(messages, config);
          break;
        case 'cerebras':
          response = await callCerebras(messages, config);
          break;
        default:
          response = generateLocalResponse(messages, context);
      }
      
      // Cache response
      if (useCache) {
        const cacheKey = getCacheKey(messages, context);
        setCachedResponse(cacheKey, response);
      }
      
      return response;
    } catch (error) {
      console.error(`${this.activeProvider} error:`, error);
      
      // Try fallback providers
      const providers = this.getAvailableProviders();
      for (const fallback of providers) {
        if (fallback === this.activeProvider) continue;
        
        const fallbackConfig = this.configs.get(fallback);
        if (!fallbackConfig?.enabled || fallback === 'local') continue;
        
        try {
          let response: AIResponse;
          
          switch (fallback) {
            case 'openai':
              response = await callOpenAI(messages, fallbackConfig);
              break;
            case 'anthropic':
              response = await callAnthropic(messages, fallbackConfig);
              break;
            case 'gemini':
              response = await callGemini(messages, fallbackConfig);
              break;
            case 'ollama':
              response = await callOllama(messages, fallbackConfig);
              break;
            case 'cerebras':
              response = await callCerebras(messages, fallbackConfig);
              break;
            default:
              continue;
          }
          
          return response;
        } catch {
          continue;
        }
      }
      
      // Final fallback to local
      return generateLocalResponse(messages, context);
    }
  }
  
  /**
   * Analyze market with AI
   */
  async analyzeMarket(context: AIContext): Promise<AIResponse> {
    const messages: AIMessage[] = [
      { role: 'system', content: getTradingSystemPrompt(context) },
      { role: 'user', content: getMarketAnalysisPrompt() },
    ];
    
    return this.chat(messages, context);
  }
  
  /**
   * Get trading signal from AI
   */
  async getSignal(context: AIContext, bias: 'LONG' | 'SHORT' | 'NEUTRAL' = 'NEUTRAL'): Promise<AIResponse> {
    const messages: AIMessage[] = [
      { role: 'system', content: getTradingSystemPrompt(context) },
      { role: 'user', content: getSignalPrompt(bias) },
    ];
    
    return this.chat(messages, context);
  }
  
  /**
   * Ask a custom question
   */
  async ask(question: string, context?: AIContext): Promise<AIResponse> {
    const messages: AIMessage[] = [];
    
    if (context) {
      messages.push({ role: 'system', content: getTradingSystemPrompt(context) });
    }
    
    messages.push({ role: 'user', content: question });
    
    return this.chat(messages, context);
  }
  
  /**
   * Stream response (for providers that support it)
   */
  async *stream(
    messages: AIMessage[],
    context?: AIContext
  ): AsyncGenerator<string, void, unknown> {
    // For now, just yield the full response
    // Streaming implementation can be added per-provider
    const response = await this.chat(messages, context, false);
    yield response.text;
  }
}

// ============================================================================
// SINGLETON INSTANCE
// ============================================================================

export const aiService = new AIService();

// Auto-configure from environment
if (typeof import.meta !== 'undefined') {
  const env = (import.meta as any).env || {};
  
  if (env.VITE_OPENAI_API_KEY) {
    aiService.setApiKey('openai', env.VITE_OPENAI_API_KEY);
  }
  
  if (env.VITE_ANTHROPIC_API_KEY) {
    aiService.setApiKey('anthropic', env.VITE_ANTHROPIC_API_KEY);
  }
  
  if (env.VITE_GEMINI_API_KEY) {
    aiService.setApiKey('gemini', env.VITE_GEMINI_API_KEY);
  }
  
  if (env.VITE_CEREBRAS_API_KEY) {
    aiService.setApiKey('cerebras', env.VITE_CEREBRAS_API_KEY);
  }
}

export default aiService;
