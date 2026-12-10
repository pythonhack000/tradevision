/**
 * AI Store - Manages AI provider configuration, knowledge libraries, and chat state
 * Zustand store with localStorage persistence
 */

import { tr } from '../utils/i18n';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Receipt } from '../agent/executor';
import type { AIProvider } from '../services/aiProviders';

// ============================================================================
// TYPES
// ============================================================================

export interface AIModelOption {
  id: string;
  name: string;
  provider: AIProvider;
  model: string;
  description: string;
  maxTokens: number;
  costPer1kTokens?: number;
  capabilities: ('chat' | 'analysis' | 'vision' | 'code' | 'streaming')[];
}

export interface KnowledgeLibrary {
  id: string;
  name: string;
  description: string;
  icon: string;
  enabled: boolean;
  entries: KnowledgeEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface KnowledgeEntry {
  id: string;
  title: string;
  content: string;
  tags: string[];
  category: 'strategy' | 'indicator' | 'pattern' | 'risk' | 'general' | 'textbook' | 'transcript' | 'custom-strategy';
  sourceType?: 'manual' | 'textbook' | 'transcript' | 'youtube' | 'strategy-builder' | 'imported';
  wordCount?: number;
  createdAt: number;
}

export interface AIProviderSetup {
  provider: AIProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
  enabled: boolean;
  isConnected: boolean;
  lastChecked?: number;
}

export interface ChatHistoryItem {
  id: string;
  title: string;
  messages: AIChatMessage[];
  symbol: string;
  createdAt: number;
  updatedAt: number;
}

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  provider?: AIProvider;
  model?: string;
  latency?: number;
  chartActions?: ChartAction[];
  analysisData?: AnalysisData | null;
  isStreaming?: boolean;
  /** What the agent did on the page for this reply. Present on every agent-era reply, even when empty. */
  receipts?: Receipt[];
}

export interface ChartAction {
  type: 'highlight_zone' | 'draw_line' | 'draw_zone' | 'draw_position' | 'add_marker' | 'zoom_to' | 'add_indicator' | 'annotate';
  params: Record<string, any>;
  label: string;
  animated: boolean;
}

export interface AnalysisData {
  type: 'market_structure' | 'signal' | 'pattern' | 'levels' | 'sentiment' | 'full';
  confidence: number;
  summary: string;
  details: Record<string, any>;
}

// ============================================================================
// PRESET MODELS
// ============================================================================

export const AVAILABLE_MODELS: AIModelOption[] = [
  // OpenAI
  { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai', model: 'gpt-4o', description: 'Most capable OpenAI model - best for complex analysis', maxTokens: 4096, costPer1kTokens: 0.01, capabilities: ['chat', 'analysis', 'vision', 'code', 'streaming'] },
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini', provider: 'openai', model: 'gpt-4o-mini', description: 'Fast & affordable - great for quick queries', maxTokens: 4096, costPer1kTokens: 0.0003, capabilities: ['chat', 'analysis', 'code', 'streaming'] },
  { id: 'gpt-4-turbo', name: 'GPT-4 Turbo', provider: 'openai', model: 'gpt-4-turbo-preview', description: 'High performance with vision capabilities', maxTokens: 4096, costPer1kTokens: 0.01, capabilities: ['chat', 'analysis', 'vision', 'code', 'streaming'] },
  // Anthropic
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', provider: 'anthropic', model: 'claude-opus-5-5', description: tr('Самый умный: глубокий разбор и аккуратные команды'), maxTokens: 16000, costPer1kTokens: 0.004, capabilities: ['chat', 'analysis', 'vision', 'code'] },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', provider: 'anthropic', model: 'claude-sonnet-5-5', description: tr('Быстрее и дешевле, для частых вопросов'), maxTokens: 16000, costPer1kTokens: 0.002, capabilities: ['chat', 'analysis', 'vision', 'code'] },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', provider: 'anthropic', model: 'claude-haiku-5-5', description: tr('Самый быстрый и копеечный'), maxTokens: 16000, costPer1kTokens: 0.0001, capabilities: ['chat', 'analysis', 'code'] },
  // Google
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', provider: 'gemini', model: 'gemini-2.5-flash', description: 'Latest & smartest — hybrid reasoning, free tier', maxTokens: 65536, costPer1kTokens: 0.0, capabilities: ['chat', 'analysis', 'vision', 'code', 'streaming'] },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini', model: 'gemini-2.5-pro', description: 'Most capable Gemini — deep analysis', maxTokens: 65536, costPer1kTokens: 0.00125, capabilities: ['chat', 'analysis', 'vision', 'code', 'streaming'] },
  { id: 'gemini-2-flash', name: 'Gemini 2.0 Flash', provider: 'gemini', model: 'gemini-2.0-flash', description: 'Fast & lightweight', maxTokens: 8192, costPer1kTokens: 0.0, capabilities: ['chat', 'analysis', 'vision', 'code', 'streaming'] },
  // Ollama (local)
  { id: 'llama3', name: 'Llama 3', provider: 'ollama', model: 'llama3', description: 'Meta\'s open model - runs locally', maxTokens: 4096, capabilities: ['chat', 'analysis', 'code'] },
  { id: 'mistral', name: 'Mistral 7B', provider: 'ollama', model: 'mistral', description: 'Fast local model - good for analysis', maxTokens: 4096, capabilities: ['chat', 'analysis', 'code'] },
  { id: 'codellama', name: 'Code Llama', provider: 'ollama', model: 'codellama', description: 'Specialized for technical patterns', maxTokens: 4096, capabilities: ['chat', 'code'] },
  // Cerebras
  { id: 'cerebras-llama-3.3-70b', name: 'Llama 3.3 70B', provider: 'cerebras', model: 'llama-3.3-70b', description: 'Fast inference via Cerebras - 70B parameters', maxTokens: 8192, capabilities: ['chat', 'analysis', 'code', 'streaming'] },
  { id: 'cerebras-llama-3.1-8b', name: 'Llama 3.1 8B', provider: 'cerebras', model: 'llama3.1-8b', description: 'Ultra-fast lightweight model on Cerebras', maxTokens: 8192, capabilities: ['chat', 'analysis', 'code', 'streaming'] },
  // Local
  { id: 'local-analyzer', name: tr('Встроенный анализатор'), provider: 'local', model: 'local-analyzer', description: tr('Без ключа, считает теханализ локально'), maxTokens: 1024, capabilities: ['chat', 'analysis'] },
];

// ============================================================================
// DEFAULT KNOWLEDGE LIBRARIES
// ============================================================================

const DEFAULT_LIBRARIES: KnowledgeLibrary[] = [
  {
    id: 'smc',
    name: 'Smart Money Concepts',
    description: 'Order blocks, FVGs, liquidity sweeps, BOS/CHoCH',
    icon: 'SMC',
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    entries: [
      { id: 'smc-1', title: 'Order Blocks', content: 'An order block is the last opposite candle before a strong move. Bullish OB: last bearish candle before a strong bullish move. Bearish OB: last bullish candle before a strong bearish move. Price often revisits these zones before continuing.', tags: ['smc', 'order-block'], category: 'pattern', createdAt: Date.now() },
      { id: 'smc-2', title: 'Fair Value Gaps (FVG)', content: 'A fair value gap is a 3-candle pattern where the wicks of candle 1 and candle 3 do not overlap, creating an imbalance. Price tends to fill these gaps. Bullish FVG: gap above; Bearish FVG: gap below.', tags: ['smc', 'fvg'], category: 'pattern', createdAt: Date.now() },
      { id: 'smc-3', title: 'Break of Structure (BOS)', content: 'BOS occurs when price breaks a significant swing high or low. In an uptrend, a BOS is the break of a swing high. In a downtrend, a BOS is the break of a swing low. Confirms trend continuation.', tags: ['smc', 'bos'], category: 'pattern', createdAt: Date.now() },
      { id: 'smc-4', title: 'Change of Character (CHoCH)', content: 'CHoCH signals a potential trend reversal. In an uptrend, CHoCH is the first break of a swing low. In a downtrend, CHoCH is the first break of a swing high. More significant than BOS for reversals.', tags: ['smc', 'choch'], category: 'pattern', createdAt: Date.now() },
      { id: 'smc-5', title: 'Liquidity Pools', content: 'Liquidity rests above swing highs (buy-side) and below swing lows (sell-side). Smart money hunts liquidity by pushing price to these levels to fill large orders. Equal highs/lows are strong liquidity zones.', tags: ['smc', 'liquidity'], category: 'strategy', createdAt: Date.now() },
    ],
  },
  {
    id: 'ict',
    name: 'ICT Concepts',
    description: 'Inner Circle Trader methodology & time-based analysis',
    icon: 'ICT',
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    entries: [
      { id: 'ict-1', title: 'Kill Zones', content: 'London Kill Zone: 2:00-5:00 AM EST. New York Kill Zone: 7:00-10:00 AM EST. Asian Kill Zone: 8:00-10:00 PM EST. These are high-probability windows for trade entries.', tags: ['ict', 'killzone', 'time'], category: 'strategy', createdAt: Date.now() },
      { id: 'ict-2', title: 'Optimal Trade Entry (OTE)', content: 'The OTE zone is the 62%-79% Fibonacci retracement of a significant swing. Look for OTE entries after a displacement move, ideally coinciding with an order block or FVG.', tags: ['ict', 'ote', 'fibonacci'], category: 'strategy', createdAt: Date.now() },
      { id: 'ict-3', title: 'Market Structure Shift', content: 'MSS is the first sign of a potential reversal. Look for a market structure shift on lower timeframes after liquidity has been swept on higher timeframes.', tags: ['ict', 'mss'], category: 'pattern', createdAt: Date.now() },
    ],
  },
  {
    id: 'risk',
    name: 'Risk Management',
    description: 'Position sizing, drawdown limits, portfolio allocation',
    icon: 'RM',
    enabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    entries: [
      { id: 'risk-1', title: '1% Rule', content: 'Never risk more than 1-2% of total capital on a single trade. Position size = (Account Risk / Stop Loss Distance). This ensures survival through inevitable losing streaks.', tags: ['risk', 'position-sizing'], category: 'risk', createdAt: Date.now() },
      { id: 'risk-2', title: 'Risk/Reward Ratio', content: 'Minimum acceptable R:R is 1:2. Ideal setups have 1:3 or better. Calculate R:R before entering: R:R = (Take Profit - Entry) / (Entry - Stop Loss).', tags: ['risk', 'rr-ratio'], category: 'risk', createdAt: Date.now() },
      { id: 'risk-3', title: 'Maximum Drawdown', content: 'Set a maximum daily drawdown of 3-5% and weekly drawdown of 10%. Stop trading when limit is hit. This prevents emotional decision-making during losing streaks.', tags: ['risk', 'drawdown'], category: 'risk', createdAt: Date.now() },
    ],
  },
  {
    id: 'indicators',
    name: 'Technical Indicators',
    description: 'RSI, MACD, Bollinger Bands, Volume analysis',
    icon: 'TA',
    enabled: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    entries: [
      { id: 'ind-1', title: 'RSI Divergence', content: 'Bullish divergence: price makes lower lows but RSI makes higher lows. Bearish divergence: price makes higher highs but RSI makes lower highs. Strong reversal signal when combined with key levels.', tags: ['indicator', 'rsi', 'divergence'], category: 'indicator', createdAt: Date.now() },
      { id: 'ind-2', title: 'MACD Signal', content: 'MACD line crossover above signal line = bullish. Below = bearish. Histogram increasing = momentum building. Zero line cross is significant. Best used with price action confirmation.', tags: ['indicator', 'macd'], category: 'indicator', createdAt: Date.now() },
      { id: 'ind-3', title: 'Bollinger Band Squeeze', content: 'When bands contract, volatility is low and a breakout is imminent. The direction of the breakout determines the trade. Tight squeeze with volume increase = strong signal.', tags: ['indicator', 'bollinger'], category: 'indicator', createdAt: Date.now() },
    ],
  },
];

// ============================================================================
// STORE
// ============================================================================

interface AIStoreState {
  // Provider Setup
  providers: AIProviderSetup[];
  activeProviderId: AIProvider;
  activeModelId: string;
  
  // Knowledge Libraries
  libraries: KnowledgeLibrary[];
  useLibraryContext: boolean;
  
  // Chat
  chatHistory: ChatHistoryItem[];
  activeChatId: string | null;
  isProcessing: boolean;
  streamingText: string;
  
  // Settings
  temperature: number;
  maxTokens: number;
  useChartContext: boolean;
  autoDrawOnChart: boolean;
  animateDrawings: boolean;
  showConfidence: boolean;
  
  // Actions - Providers
  setProvider: (provider: AIProvider, setup: Partial<AIProviderSetup>) => void;
  setActiveProvider: (provider: AIProvider) => void;
  setActiveModel: (modelId: string) => void;
  testConnection: (provider: AIProvider) => Promise<boolean>;
  
  // Actions - Libraries
  addLibrary: (library: Omit<KnowledgeLibrary, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateLibrary: (id: string, updates: Partial<KnowledgeLibrary>) => void;
  deleteLibrary: (id: string) => void;
  toggleLibrary: (id: string) => void;
  addKnowledgeEntry: (libraryId: string, entry: Omit<KnowledgeEntry, 'id' | 'createdAt'>) => void;
  updateKnowledgeEntry: (libraryId: string, entryId: string, updates: Partial<KnowledgeEntry>) => void;
  deleteKnowledgeEntry: (libraryId: string, entryId: string) => void;
  exportLibrary: (libraryId: string) => string;
  importLibrary: (jsonString: string) => boolean;
  
  // Actions - Chat
  createChat: (symbol: string) => string;
  deleteChat: (chatId: string) => void;
  setActiveChat: (chatId: string | null) => void;
  addMessage: (chatId: string, message: Omit<AIChatMessage, 'id' | 'timestamp'>) => void;
  updateMessage: (chatId: string, messageId: string, updates: Partial<AIChatMessage>) => void;
  setProcessing: (isProcessing: boolean) => void;
  setStreamingText: (text: string) => void;
  clearChat: (chatId: string) => void;
  
  // Actions - Settings
  setTemperature: (temp: number) => void;
  setMaxTokens: (tokens: number) => void;
  setUseChartContext: (use: boolean) => void;
  setAutoDrawOnChart: (auto: boolean) => void;
  setAnimateDrawings: (animate: boolean) => void;
  setUseLibraryContext: (use: boolean) => void;
  
  // Computed
  getEnabledLibraryContext: () => string;
  getActiveModel: () => AIModelOption | undefined;
}

export const useAIStore = create<AIStoreState>()(
  persist(
    (set, get) => ({
      // Initial State
      providers: [
        { provider: 'openai', apiKey: '', model: 'gpt-4o', enabled: false, isConnected: false },
        { provider: 'anthropic', apiKey: '', model: 'claude-opus-5-5', enabled: false, isConnected: false },
        { provider: 'gemini', apiKey: '', model: 'gemini-2.5-flash', enabled: false, isConnected: false },
        { provider: 'cerebras', apiKey: '', model: 'llama-3.3-70b', baseUrl: 'https://api.cerebras.ai/v1', enabled: false, isConnected: false },
        { provider: 'ollama', apiKey: '', model: 'llama3', baseUrl: 'http://localhost:11434', enabled: false, isConnected: false },
        { provider: 'local', apiKey: '', model: 'local-analyzer', enabled: true, isConnected: true },
      ],
      activeProviderId: 'local',
      activeModelId: 'local-analyzer',
      
      libraries: DEFAULT_LIBRARIES,
      useLibraryContext: true,
      
      chatHistory: [],
      activeChatId: null,
      isProcessing: false,
      streamingText: '',
      
      temperature: 0.7,
      maxTokens: 2048,
      useChartContext: true,
      autoDrawOnChart: true,
      animateDrawings: true,
      showConfidence: true,
      
      // Provider Actions
      setProvider: (provider, setup) => {
        set((s) => ({
          providers: s.providers.map((p) =>
            p.provider === provider ? { ...p, ...setup } : p
          ),
        }));
      },
      
      setActiveProvider: (provider) => {
        set({ activeProviderId: provider });
      },
      
      setActiveModel: (modelId) => {
        const model = AVAILABLE_MODELS.find((m) => m.id === modelId);
        if (model) {
          set({ activeModelId: modelId, activeProviderId: model.provider });
        }
      },
      
      testConnection: async (provider) => {
        const setup = get().providers.find((p) => p.provider === provider);
        if (!setup) return false;
        
        try {
          if (provider === 'local') {
            set((s) => ({
              providers: s.providers.map((p) =>
                p.provider === provider ? { ...p, isConnected: true, lastChecked: Date.now() } : p
              ),
            }));
            return true;
          }
          
          if (provider === 'ollama') {
            const res = await fetch(`${setup.baseUrl || 'http://localhost:11434'}/api/tags`, { signal: AbortSignal.timeout(5000) });
            const ok = res.ok;
            set((s) => ({
              providers: s.providers.map((p) =>
                p.provider === provider ? { ...p, isConnected: ok, lastChecked: Date.now() } : p
              ),
            }));
            return ok;
          }
          
          // For cloud providers, just validate the API key format
          const hasKey = !!(setup.apiKey && setup.apiKey.length > 10);
          set((s) => ({
            providers: s.providers.map((p) =>
              p.provider === provider ? { ...p, isConnected: hasKey, enabled: hasKey, lastChecked: Date.now() } : p
            ),
          }));
          return hasKey;
        } catch {
          set((s) => ({
            providers: s.providers.map((p) =>
              p.provider === provider ? { ...p, isConnected: false, lastChecked: Date.now() } : p
            ),
          }));
          return false;
        }
      },
      
      // Library Actions
      addLibrary: (library) => {
        const newLib: KnowledgeLibrary = {
          ...library,
          id: crypto.randomUUID(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        set((s) => ({ libraries: [...s.libraries, newLib] }));
      },
      
      updateLibrary: (id, updates) => {
        set((s) => ({
          libraries: s.libraries.map((l) =>
            l.id === id ? { ...l, ...updates, updatedAt: Date.now() } : l
          ),
        }));
      },
      
      deleteLibrary: (id) => {
        set((s) => ({ libraries: s.libraries.filter((l) => l.id !== id) }));
      },
      
      toggleLibrary: (id) => {
        set((s) => ({
          libraries: s.libraries.map((l) =>
            l.id === id ? { ...l, enabled: !l.enabled, updatedAt: Date.now() } : l
          ),
        }));
      },
      
      addKnowledgeEntry: (libraryId, entry) => {
        const newEntry: KnowledgeEntry = {
          ...entry,
          id: crypto.randomUUID(),
          createdAt: Date.now(),
        };
        set((s) => ({
          libraries: s.libraries.map((l) =>
            l.id === libraryId
              ? { ...l, entries: [...l.entries, newEntry], updatedAt: Date.now() }
              : l
          ),
        }));
      },
      
      updateKnowledgeEntry: (libraryId, entryId, updates) => {
        set((s) => ({
          libraries: s.libraries.map((l) =>
            l.id === libraryId
              ? { ...l, entries: l.entries.map((e) => e.id === entryId ? { ...e, ...updates } : e), updatedAt: Date.now() }
              : l
          ),
        }));
      },
      
      deleteKnowledgeEntry: (libraryId, entryId) => {
        set((s) => ({
          libraries: s.libraries.map((l) =>
            l.id === libraryId
              ? { ...l, entries: l.entries.filter((e) => e.id !== entryId), updatedAt: Date.now() }
              : l
          ),
        }));
      },
      
      exportLibrary: (libraryId) => {
        const lib = get().libraries.find((l) => l.id === libraryId);
        if (!lib) return '';
        return JSON.stringify({ name: lib.name, description: lib.description, icon: lib.icon, entries: lib.entries }, null, 2);
      },
      
      importLibrary: (jsonString) => {
        try {
          const data = JSON.parse(jsonString);
          if (!data.name || !Array.isArray(data.entries)) return false;
          const entries: KnowledgeEntry[] = data.entries.map((e: any) => ({
            id: crypto.randomUUID(),
            title: e.title || 'Untitled',
            content: e.content || '',
            tags: e.tags || [],
            category: e.category || 'general',
            sourceType: 'imported' as const,
            wordCount: (e.content || '').split(/\s+/).length,
            createdAt: Date.now(),
          }));
          const newLib: KnowledgeLibrary = {
            id: crypto.randomUUID(),
            name: data.name,
            description: data.description || '',
            icon: data.icon || data.name.slice(0, 2).toUpperCase(),
            enabled: true,
            entries,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          set((s) => ({ libraries: [...s.libraries, newLib] }));
          return true;
        } catch {
          return false;
        }
      },
      
      // Chat Actions
      createChat: (symbol) => {
        const id = crypto.randomUUID();
        const chat: ChatHistoryItem = {
          id,
          title: `${symbol} Analysis`,
          messages: [],
          symbol,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        set((s) => ({
          chatHistory: [chat, ...s.chatHistory].slice(0, 50), // Keep last 50 chats
          activeChatId: id,
        }));
        return id;
      },
      
      deleteChat: (chatId) => {
        set((s) => ({
          chatHistory: s.chatHistory.filter((c) => c.id !== chatId),
          activeChatId: s.activeChatId === chatId ? null : s.activeChatId,
        }));
      },
      
      setActiveChat: (chatId) => set({ activeChatId: chatId }),
      
      addMessage: (chatId, message) => {
        const msg: AIChatMessage = {
          ...message,
          id: crypto.randomUUID(),
          timestamp: Date.now(),
        };
        set((s) => ({
          chatHistory: s.chatHistory.map((c) =>
            c.id === chatId
              ? { ...c, messages: [...c.messages, msg], updatedAt: Date.now() }
              : c
          ),
        }));
      },
      
      updateMessage: (chatId, messageId, updates) => {
        set((s) => ({
          chatHistory: s.chatHistory.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId ? { ...m, ...updates } : m
                  ),
                  updatedAt: Date.now(),
                }
              : c
          ),
        }));
      },
      
      setProcessing: (isProcessing) => set({ isProcessing }),
      setStreamingText: (text) => set({ streamingText: text }),
      
      clearChat: (chatId) => {
        set((s) => ({
          chatHistory: s.chatHistory.map((c) =>
            c.id === chatId ? { ...c, messages: [], updatedAt: Date.now() } : c
          ),
        }));
      },
      
      // Settings Actions
      setTemperature: (temperature) => set({ temperature }),
      setMaxTokens: (maxTokens) => set({ maxTokens }),
      setUseChartContext: (useChartContext) => set({ useChartContext }),
      setAutoDrawOnChart: (autoDrawOnChart) => set({ autoDrawOnChart }),
      setAnimateDrawings: (animateDrawings) => set({ animateDrawings }),
      setUseLibraryContext: (useLibraryContext) => set({ useLibraryContext }),
      
      // Computed
      getEnabledLibraryContext: () => {
        const { libraries } = get();
        const enabled = libraries.filter((l) => l.enabled && l.entries.length > 0);
        if (enabled.length === 0) return '';
        
        const totalEntries = enabled.reduce((s, l) => s + l.entries.length, 0);
        let context = `\n\nKNOWLEDGE BASE (${totalEntries} entries from ${enabled.length} libraries — use this as your trading knowledge foundation):\n`;
        
        // Group entries by category for better AI understanding
        const byCategory: Record<string, { lib: string; title: string; content: string }[]> = {};
        for (const lib of enabled) {
          for (const entry of lib.entries) {
            const cat = entry.category || 'general';
            if (!byCategory[cat]) byCategory[cat] = [];
            byCategory[cat].push({ lib: lib.name, title: entry.title, content: entry.content });
          }
        }
        
        for (const [category, entries] of Object.entries(byCategory)) {
          context += `\n[${category.toUpperCase()}]\n`;
          for (const entry of entries) {
            // Truncate very long entries to avoid token waste
            const content = entry.content.length > 800 ? entry.content.slice(0, 800) + '...' : entry.content;
            context += `• ${entry.title}: ${content}\n`;
          }
        }
        
        context += '\nIMPORTANT: Reference this knowledge base when analyzing charts, providing signals, or explaining concepts. Prioritize strategies and patterns from the user\'s library.\n';
        return context;
      },
      
      getActiveModel: () => {
        const { activeModelId } = get();
        return AVAILABLE_MODELS.find((m) => m.id === activeModelId);
      },
    }),
    {
      name: 'tradevision-ai-store',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        providers: state.providers.map((p) => ({ ...p, isConnected: false })),
        activeProviderId: state.activeProviderId,
        activeModelId: state.activeModelId,
        libraries: state.libraries,
        useLibraryContext: state.useLibraryContext,
        chatHistory: state.chatHistory.slice(0, 20),
        temperature: state.temperature,
        maxTokens: state.maxTokens,
        useChartContext: state.useChartContext,
        autoDrawOnChart: state.autoDrawOnChart,
        animateDrawings: state.animateDrawings,
        showConfidence: state.showConfidence,
      }),
    }
  )
);
