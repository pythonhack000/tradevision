/**
 * UltimateAIPanel - Full-access AI trading command center
 * 
 * Chat-first interface with access to: chart analysis, backtesting, alerts,
 * portfolio risk (Black Swan), knowledge base with bulk import, strategy builder
 * Aesthetic glass morphism design with refined typography
 */

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useAIStore, AVAILABLE_MODELS, type AIChatMessage, type KnowledgeLibrary, type KnowledgeEntry, type AIProviderSetup } from '../store/aiStore';
import { aiService, type AIProvider, type AIMessage, type AIContext, getTradingSystemPrompt } from '../services/aiProviders';
import { analyzeChart, analysisToContext, type ChartAnalysisResult } from '../services/chartAnalysis';
import { marketIntelligence } from '../services/marketIntelligence';
import { BacktestEngine, createStrategy, getAvailableStrategies, type BacktestResult } from '../services/backtesting';
import type { CandleData, AIDrawCommand, PriceAlert } from '../types';

// ============================================================================
// PROPS & TYPES
// ============================================================================

interface UltimateAIPanelProps {
  isVisible: boolean;
  currentSymbol: string;
  currentTimeframe: string;
  currentPrice: number;
  chartData: CandleData[];
  onDrawCommand: (command: AIDrawCommand) => void;
  onClose?: () => void;
  // Alerts integration
  alerts?: PriceAlert[];
  onCreateAlert?: (price: number, condition: 'above' | 'below') => void;
  onDeleteAlert?: (id: string) => void;
  // Portfolio / Black Swan integration
  portfolio?: { symbol: string; amount: number; avgPrice: number; entryTime?: number }[];
  onSymbolSelect?: (symbol: string) => void;
  // Portfolio management via AI
  onAddPortfolioAsset?: (symbol: string, amount: number, avgPrice: number) => void;
  onRemovePortfolioAsset?: (symbol: string) => void;
}

type PanelView = 'chat' | 'settings' | 'portfolio' | 'alerts';

// ============================================================================
// COMMAND PARSERS
// ============================================================================

function parseDrawCommands(text: string): AIDrawCommand[] {
  const commands: AIDrawCommand[] = [];
  const horizontalRegex = /\[DRAW:HORIZONTAL:([\d.]+)\]/g;
  const zoneRegex = /\[DRAW:ZONE:([\d.]+):([\d.]+):(SUPPLY|DEMAND)\]/g;
  const trendlineRegex = /\[DRAW:TRENDLINE:([\d.]+):([\d.]+)\]/g;
  const signalRegex = /\[SIGNAL:(LONG|SHORT):([\d.]+):([\d.]+):([\d.]+)\]/g;
  let match;
  while ((match = horizontalRegex.exec(text)) !== null) commands.push({ type: 'HORIZONTAL', value: parseFloat(match[1]) });
  while ((match = zoneRegex.exec(text)) !== null) commands.push({ type: 'ZONE', priceTop: parseFloat(match[1]), priceBottom: parseFloat(match[2]), zoneType: match[3] as 'SUPPLY' | 'DEMAND' });
  while ((match = trendlineRegex.exec(text)) !== null) commands.push({ type: 'TRENDLINE', startPrice: parseFloat(match[1]), endPrice: parseFloat(match[2]) });
  while ((match = signalRegex.exec(text)) !== null) commands.push({ type: 'SIGNAL', direction: match[1] as 'LONG' | 'SHORT', entry: parseFloat(match[2]), stopLoss: parseFloat(match[3]), takeProfit: parseFloat(match[4]) });
  return commands;
}

function parseAlertCommands(text: string): { price: number; condition: 'above' | 'below' }[] {
  const alerts: { price: number; condition: 'above' | 'below' }[] = [];
  const regex = /\[ALERT:(ABOVE|BELOW):([\d.]+)\]/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    alerts.push({ condition: match[1].toLowerCase() as 'above' | 'below', price: parseFloat(match[2]) });
  }
  return alerts;
}

function parseAlertRemoveCommands(text: string): number[] {
  const prices: number[] = [];
  const regex = /\[ALERT:REMOVE:([\d.]+)\]/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    prices.push(parseFloat(match[1]));
  }
  // Also match [ALERT:REMOVE:ALL]
  if (/\[ALERT:REMOVE:ALL\]/i.test(text)) prices.push(-1); // -1 signals remove all
  return prices;
}

function parseBacktestCommands(text: string): string[] {
  const commands: string[] = [];
  const regex = /\[BACKTEST:([\w_]+)\]/g;
  let match;
  while ((match = regex.exec(text)) !== null) commands.push(match[1]);
  return commands;
}

function parsePortfolioCommands(text: string): { action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }[] {
  const commands: { action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }[] = [];
  const addRegex = /\[PORTFOLIO:ADD:([A-Z]+):([\d.]+):([\d.]+)\]/g;
  const removeRegex = /\[PORTFOLIO:REMOVE:([A-Z]+)\]/g;
  let match;
  while ((match = addRegex.exec(text)) !== null) {
    commands.push({ action: 'add', symbol: match[1], amount: parseFloat(match[2]), price: parseFloat(match[3]) });
  }
  while ((match = removeRegex.exec(text)) !== null) {
    commands.push({ action: 'remove', symbol: match[1] });
  }
  return commands;
}

function cleanAllCommands(text: string): string {
  return text
    .replace(/\[DRAW:HORIZONTAL:[\d.]+\]/g, '')
    .replace(/\[DRAW:ZONE:[\d.]+:[\d.]+:(SUPPLY|DEMAND)\]/g, '')
    .replace(/\[DRAW:TRENDLINE:[\d.]+:[\d.]+\]/g, '')
    .replace(/\[SIGNAL:(LONG|SHORT):[\d.]+:[\d.]+:[\d.]+\]/g, '')
    .replace(/\[BACKTEST:[\w_]+\]/g, '')
    .replace(/\[ALERT:(ABOVE|BELOW):[\d.]+\]/g, '')
    .replace(/\[ALERT:REMOVE:[\d.]+\]/g, '')
    .replace(/\[ALERT:REMOVE:ALL\]/g, '')
    .replace(/\[SCAN:RISK\]/g, '')
    .replace(/\[PORTFOLIO:ADD:[A-Z]+:[\d.]+:[\d.]+\]/g, '')
    .replace(/\[PORTFOLIO:REMOVE:[A-Z]+\]/g, '')
    .trim();
}

function formatBacktestResult(result: BacktestResult): string {
  const m = result.metrics;
  return `Strategy: ${result.strategyName}\nTotal Trades: ${m.totalTrades}\nWin Rate: ${m.winRate.toFixed(1)}%\nNet P&L: ${m.netProfit >= 0 ? '+' : ''}$${m.netProfit.toFixed(2)} (${m.netProfitPercent >= 0 ? '+' : ''}${m.netProfitPercent.toFixed(1)}%)\nProfit Factor: ${m.profitFactor === Infinity ? 'N/A' : m.profitFactor.toFixed(2)}\nMax Drawdown: ${m.maxDrawdownPercent.toFixed(1)}%\nSharpe Ratio: ${m.sharpeRatio.toFixed(2)}`;
}

// ============================================================================
// SVG ICONS — Refined minimal icons
// ============================================================================

const IconSend = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19V5m0 0l-7 7m7-7l7 7" /></svg>
);
const IconSettings = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
);
const IconClose = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
);
const IconBack = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
);
const IconChart = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M3 4v16" /></svg>
);
const IconTarget = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth={1.5} /><circle cx="12" cy="12" r="6" strokeWidth={1.5} /><circle cx="12" cy="12" r="2" strokeWidth={1.5} /></svg>
);
const IconLayers = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" /></svg>
);
const IconTrendUp = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>
);
const IconFlask = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v6l-4 8h14l-4-8V3M9 3h6" /></svg>
);
const IconTrash = () => (
  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
);
const IconBell = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
);
const IconShield = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" /></svg>
);
const IconBook = () => (
  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" /></svg>
);
const IconPlus = () => (
  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
);

// New AI Trader icon — neural network / brain motif
const AITraderIcon: React.FC<{ size?: number; className?: string }> = ({ size = 20, className = '' }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor">
    <circle cx="12" cy="4" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.8} />
    <circle cx="6" cy="9" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.6} />
    <circle cx="18" cy="9" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.6} />
    <circle cx="4" cy="15" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.4} />
    <circle cx="12" cy="14" r="2" strokeWidth={1.5} fill="currentColor" opacity={1} />
    <circle cx="20" cy="15" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.4} />
    <circle cx="8" cy="20" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.5} />
    <circle cx="16" cy="20" r="1.5" strokeWidth={1.5} fill="currentColor" opacity={0.5} />
    <line x1="12" y1="5.5" x2="6" y2="7.5" strokeWidth={1} opacity={0.3} />
    <line x1="12" y1="5.5" x2="18" y2="7.5" strokeWidth={1} opacity={0.3} />
    <line x1="6" y1="10.5" x2="12" y2="12" strokeWidth={1} opacity={0.3} />
    <line x1="18" y1="10.5" x2="12" y2="12" strokeWidth={1} opacity={0.3} />
    <line x1="4" y1="16.5" x2="8" y2="18.5" strokeWidth={1} opacity={0.3} />
    <line x1="12" y1="16" x2="8" y2="18.5" strokeWidth={1} opacity={0.3} />
    <line x1="12" y1="16" x2="16" y2="18.5" strokeWidth={1} opacity={0.3} />
    <line x1="20" y1="16.5" x2="16" y2="18.5" strokeWidth={1} opacity={0.3} />
    <line x1="6" y1="10.5" x2="4" y2="13.5" strokeWidth={1} opacity={0.3} />
    <line x1="18" y1="10.5" x2="20" y2="13.5" strokeWidth={1} opacity={0.3} />
  </svg>
);

// ============================================================================
// TYPING ANIMATION
// ============================================================================

const AnimatedTyping: React.FC<{ text: string; speed?: number; onComplete?: () => void; onDrawCommand?: (cmd: AIDrawCommand) => void }> = ({ text, speed = 10, onComplete, onDrawCommand }) => {
  const [displayed, setDisplayed] = useState('');
  const indexRef = useRef(0);
  const drawCommandsExecuted = useRef(new Set<string>());

  useEffect(() => { setDisplayed(''); indexRef.current = 0; drawCommandsExecuted.current = new Set(); }, [text]);
  useEffect(() => {
    if (indexRef.current >= text.length) { onComplete?.(); return; }
    const timer = setInterval(() => {
      indexRef.current++;
      const current = text.slice(0, indexRef.current);
      setDisplayed(current);
      if (onDrawCommand) {
        const commands = parseDrawCommands(current);
        for (const cmd of commands) {
          const key = JSON.stringify(cmd);
          if (!drawCommandsExecuted.current.has(key)) { drawCommandsExecuted.current.add(key); setTimeout(() => onDrawCommand(cmd), 300); }
        }
      }
      if (indexRef.current >= text.length) { clearInterval(timer); onComplete?.(); }
    }, speed);
    return () => clearInterval(timer);
  }, [text, speed, onComplete, onDrawCommand]);

  return (
    <div className="whitespace-pre-wrap">
      {cleanAllCommands(displayed)}
      {indexRef.current < text.length && <span className="inline-block w-1.5 h-4 bg-white/50 animate-pulse ml-0.5 rounded-sm" />}
    </div>
  );
};

// ============================================================================
// BACKTEST RESULT CARD (Glass style)
// ============================================================================

const BacktestCard: React.FC<{ result: BacktestResult }> = ({ result }) => {
  const m = result.metrics;
  const isProfit = m.netProfit >= 0;
  return (
    <div className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm overflow-hidden">
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <IconFlask />
          <span className="text-[11px] font-semibold text-white/90">{result.strategyName}</span>
        </div>
        <span className={`text-[11px] font-bold ${isProfit ? 'text-white/90' : 'text-white/40'}`}>{isProfit ? '+' : ''}{m.netProfitPercent.toFixed(1)}%</span>
      </div>
      <div className="grid grid-cols-3 gap-px bg-white/[0.04]">
        {[
          { label: 'Trades', value: m.totalTrades },
          { label: 'Win Rate', value: `${m.winRate.toFixed(0)}%` },
          { label: 'PF', value: m.profitFactor === Infinity ? '--' : m.profitFactor.toFixed(2) },
          { label: 'Avg Win', value: `$${m.avgWin.toFixed(0)}` },
          { label: 'Avg Loss', value: `$${m.avgLoss.toFixed(0)}` },
          { label: 'Max DD', value: `${m.maxDrawdownPercent.toFixed(1)}%` },
        ].map((item, i) => (
          <div key={i} className="bg-[#0d0d0f] px-2 py-1.5 text-center">
            <div className="text-[8px] text-white/30 uppercase tracking-wider">{item.label}</div>
            <div className="text-[10px] font-mono font-medium text-white/80">{item.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// ALERT CARD (inline in chat or panel)
// ============================================================================

const AlertCard: React.FC<{ price: number; condition: 'above' | 'below'; symbol: string; onDelete?: () => void }> = ({ price, condition, symbol, onDelete }) => (
  <div className="mt-1.5 flex items-center gap-2 px-3 py-2 rounded-lg border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm">
    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${condition === 'above' ? 'bg-white/10' : 'bg-white/5'}`}>
      <IconBell />
    </div>
    <div className="flex-1 min-w-0">
      <div className="text-[10px] text-white/60">Alert set for {symbol}</div>
      <div className="text-[11px] font-mono font-semibold text-white/90">
        {condition === 'above' ? 'Above' : 'Below'} ${price.toLocaleString(undefined, { minimumFractionDigits: 2 })}
      </div>
    </div>
    {onDelete && (
      <button onClick={onDelete} className="text-white/20 hover:text-white/60 transition-colors p-1"><IconTrash /></button>
    )}
  </div>
);

// ============================================================================
// PORTFOLIO ACTION CARD (inline in chat when AI manages portfolio)
// ============================================================================

const PortfolioActionCard: React.FC<{ action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }> = ({ action, symbol, amount, price }) => (
  <div className="mt-1.5 flex items-center gap-2 px-3 py-2 rounded-lg border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm">
    <div className={`w-6 h-6 rounded-full flex items-center justify-center ${action === 'add' ? 'bg-white/10' : 'bg-white/5'}`}>
      {action === 'add' ? <IconPlus /> : <IconTrash />}
    </div>
    <div className="flex-1 min-w-0">
      <div className="text-[10px] text-white/60">{action === 'add' ? 'Position added' : 'Position removed'}</div>
      <div className="text-[11px] font-mono font-semibold text-white/90">
        {symbol}{action === 'add' && amount ? ` — ${amount} @ $${price?.toLocaleString()}` : ''}
      </div>
    </div>
  </div>
);

// ============================================================================
// PORTFOLIO RISK CARD
// ============================================================================

const PortfolioCard: React.FC<{ portfolio: { symbol: string; amount: number; avgPrice: number }[]; currentPrice: number; currentSymbol: string }> = ({ portfolio, currentPrice, currentSymbol }) => {
  const totalValue = portfolio.reduce((sum, p) => {
    const price = p.symbol === currentSymbol ? currentPrice : p.avgPrice * 1.02; // approximate
    return sum + p.amount * price;
  }, 0);
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm overflow-hidden">
      <div className="px-3 py-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
        <IconShield />
        <span className="text-[11px] font-semibold text-white/90">Portfolio Overview</span>
        <span className="ml-auto text-[10px] font-mono text-white/50">${totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
      </div>
      <div className="divide-y divide-white/[0.04]">
        {portfolio.map(p => (
          <div key={p.symbol} className="px-3 py-2 flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold text-white/80">{p.symbol}</div>
              <div className="text-[9px] text-white/40">{p.amount} units</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-mono text-white/60">${p.avgPrice.toLocaleString()}</div>
              <div className="text-[9px] text-white/30">avg entry</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// PROVIDER BADGE
// ============================================================================

const ProviderBadge: React.FC<{ provider: AIProvider }> = ({ provider }) => {
  const colors: Record<string, string> = { openai: 'text-white/60', anthropic: 'text-white/60', gemini: 'text-white/60', ollama: 'text-white/60', cerebras: 'text-white/60', local: 'text-white/40' };
  const names: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini', ollama: 'Ollama', cerebras: 'Cerebras', local: 'Local' };
  return <span className={`text-[9px] font-medium ${colors[provider] || 'text-white/40'}`}>{names[provider] || provider}</span>;
};

// ============================================================================
// SETTINGS PANEL — with enhanced knowledge base
// ============================================================================

const SettingsPanel: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const store = useAIStore();
  const [activeSection, setActiveSection] = useState<'providers' | 'library' | 'preferences'>('providers');
  const [testing, setTesting] = useState<AIProvider | null>(null);
  const [showKey, setShowKey] = useState<AIProvider | null>(null);
  const [expandedLib, setExpandedLib] = useState<string | null>(null);
  const [isAddingLib, setIsAddingLib] = useState(false);
  const [newLibName, setNewLibName] = useState('');
  const [newLibDesc, setNewLibDesc] = useState('');
  const [isAddingEntry, setIsAddingEntry] = useState<string | null>(null);
  const [newEntryTitle, setNewEntryTitle] = useState('');
  const [newEntryContent, setNewEntryContent] = useState('');
  const [newEntryCategory, setNewEntryCategory] = useState<KnowledgeEntry['category']>('general');
  const [importMode, setImportMode] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [editingEntry, setEditingEntry] = useState<{ libId: string; entryId: string; title: string; content: string; category: KnowledgeEntry['category'] } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [importJsonMode, setImportJsonMode] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const providerInfo: Record<string, { name: string; desc: string; color: string; needsKey: boolean; needsUrl: boolean }> = {
    openai: { name: 'OpenAI', desc: 'GPT-4o, GPT-4 Turbo', color: 'white', needsKey: true, needsUrl: false },
    anthropic: { name: 'Anthropic', desc: 'Claude 3.5 Sonnet, Opus', color: 'white', needsKey: true, needsUrl: false },
    gemini: { name: 'Google AI', desc: 'Gemini 2.5 Flash/Pro, 2.0 Flash', color: 'white', needsKey: true, needsUrl: false },
    cerebras: { name: 'Cerebras', desc: 'Llama 3.3 70B — ultra-fast', color: 'white', needsKey: true, needsUrl: false },
    ollama: { name: 'Ollama', desc: 'Local models — Llama 3, Mistral', color: 'white', needsKey: false, needsUrl: true },
    local: { name: 'Built-in', desc: 'No API needed — basic analysis', color: 'white', needsKey: false, needsUrl: false },
  };

  const handleTest = async (provider: AIProvider) => { setTesting(provider); await store.testConnection(provider); setTesting(null); };
  const handleSetKey = (provider: AIProvider, key: string) => {
    const hasKey = key.length > 5;
    store.setProvider(provider, { apiKey: key, enabled: hasKey, isConnected: hasKey });
    if (hasKey) {
      aiService.setApiKey(provider, key);
      // Auto-activate when user enters a valid key
      store.setActiveProvider(provider);
      const models = AVAILABLE_MODELS.filter(m => m.provider === provider);
      if (models.length > 0 && store.activeProviderId !== provider) {
        store.setActiveModel(models[0].id);
      }
    }
  };
  const handleAddLibrary = () => {
    if (!newLibName.trim()) return;
    store.addLibrary({ name: newLibName, description: newLibDesc, icon: newLibName.slice(0, 2).toUpperCase(), enabled: true, entries: [] });
    setNewLibName(''); setNewLibDesc(''); setIsAddingLib(false);
  };
  const handleAddEntry = (libId: string) => {
    if (!newEntryTitle.trim() || !newEntryContent.trim()) return;
    const wordCount = newEntryContent.trim().split(/\s+/).length;
    store.addKnowledgeEntry(libId, { title: newEntryTitle, content: newEntryContent, tags: [newEntryCategory], category: newEntryCategory, sourceType: 'manual', wordCount });
    setNewEntryTitle(''); setNewEntryContent(''); setIsAddingEntry(null);
  };
  const handleBulkImport = (libId: string) => {
    if (!bulkText.trim()) return;
    // Split by double newlines or section headers
    const sections = bulkText.split(/\n{2,}/).filter(s => s.trim().length > 20);
    if (sections.length === 0) {
      // Import as single entry
      const wordCount = bulkText.trim().split(/\s+/).length;
      store.addKnowledgeEntry(libId, { title: `Imported content (${wordCount} words)`, content: bulkText.trim(), tags: ['imported'], category: 'general', sourceType: 'imported', wordCount });
    } else {
      sections.forEach((section, i) => {
        const firstLine = section.split('\n')[0].trim().slice(0, 60);
        const wordCount = section.trim().split(/\s+/).length;
        store.addKnowledgeEntry(libId, { title: firstLine || `Section ${i + 1}`, content: section.trim(), tags: ['imported'], category: 'general', sourceType: 'imported', wordCount });
      });
    }
    setBulkText(''); setImportMode(null);
  };
  const handleSaveEdit = () => {
    if (!editingEntry) return;
    const wordCount = editingEntry.content.trim().split(/\s+/).length;
    store.updateKnowledgeEntry(editingEntry.libId, editingEntry.entryId, {
      title: editingEntry.title, content: editingEntry.content, category: editingEntry.category, wordCount, tags: [editingEntry.category]
    });
    setEditingEntry(null);
  };
  const handleExportLibrary = (libId: string) => {
    const json = store.exportLibrary(libId);
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const lib = store.libraries.find(l => l.id === libId);
    a.href = url; a.download = `${lib?.name?.replace(/\s+/g, '_') || 'library'}.json`; a.click();
    URL.revokeObjectURL(url);
  };
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, libId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      if (!text) return;
      if (file.name.endsWith('.json')) {
        // Try to import as full library JSON
        try {
          const data = JSON.parse(text);
          if (data.name && Array.isArray(data.entries)) {
            store.importLibrary(text);
          } else if (Array.isArray(data)) {
            // Array of entries
            data.forEach((item: any) => {
              if (libId && item.content) {
                store.addKnowledgeEntry(libId, { title: item.title || 'Imported', content: item.content, tags: item.tags || ['imported'], category: item.category || 'general', sourceType: 'imported', wordCount: (item.content || '').split(/\s+/).length });
              }
            });
          }
        } catch { /* invalid json — treat as text */ }
      } else if (file.name.endsWith('.csv')) {
        // CSV: each row is title,content
        const rows = text.split('\n').filter(r => r.trim());
        rows.forEach((row, i) => {
          if (i === 0 && row.toLowerCase().includes('title')) return; // skip header
          const [title, ...rest] = row.split(',');
          const content = rest.join(',').replace(/^"|"$/g, '');
          if (libId && content.trim()) {
            store.addKnowledgeEntry(libId, { title: title?.trim() || `Row ${i}`, content: content.trim(), tags: ['imported'], category: 'general', sourceType: 'imported', wordCount: content.split(/\s+/).length });
          }
        });
      } else {
        // Plain text file — bulk import
        if (libId) {
          const sections = text.split(/\n{2,}/).filter(s => s.trim().length > 20);
          if (sections.length <= 1) {
            store.addKnowledgeEntry(libId, { title: file.name.replace(/\.\w+$/, ''), content: text.trim(), tags: ['imported'], category: 'general', sourceType: 'imported', wordCount: text.split(/\s+/).length });
          } else {
            sections.forEach((section, i) => {
              const firstLine = section.split('\n')[0].trim().slice(0, 60);
              store.addKnowledgeEntry(libId, { title: firstLine || `Section ${i + 1}`, content: section.trim(), tags: ['imported'], category: 'general', sourceType: 'imported', wordCount: section.split(/\s+/).length });
            });
          }
        } else {
          // No target library — import as new library from text
          store.addLibrary({ name: file.name.replace(/\.\w+$/, ''), description: `Imported from ${file.name}`, icon: 'IM', enabled: true, entries: [] });
        }
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // reset input
  };
  const handleImportJson = () => {
    if (!importJsonText.trim()) return;
    const ok = store.importLibrary(importJsonText);
    if (ok) { setImportJsonText(''); setImportJsonMode(false); }
  };
  const filteredEntries = (entries: KnowledgeEntry[]) => {
    if (!searchQuery.trim()) return entries;
    const q = searchQuery.toLowerCase();
    return entries.filter(e => e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q) || e.category.includes(q) || e.tags?.some(t => t.toLowerCase().includes(q)));
  };
  const totalEntries = store.libraries.reduce((sum, l) => sum + l.entries.length, 0);
  const totalWords = store.libraries.reduce((sum, l) => sum + l.entries.reduce((s, e) => s + (e.wordCount || e.content.split(/\s+/).length), 0), 0);

  const sections = [
    { id: 'providers' as const, label: 'Providers' },
    { id: 'library' as const, label: 'Knowledge' },
    { id: 'preferences' as const, label: 'Settings' },
  ];

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-shrink-0 px-3 py-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
        <button onClick={onBack} className="w-7 h-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"><IconBack /></button>
        <span className="text-xs font-semibold text-white/80">Settings</span>
      </div>

      <div className="flex-shrink-0 flex border-b border-white/[0.06]">
        {sections.map(s => (
          <button key={s.id} onClick={() => setActiveSection(s.id)}
            className={`flex-1 py-2 text-[10px] font-medium transition-all ${activeSection === s.id ? 'text-white/60 border-b border-white/40' : 'text-white/30 hover:text-white/50'}`}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin">
        {/* PROVIDERS */}
        {activeSection === 'providers' && (
          <>
            {(Object.keys(providerInfo) as AIProvider[]).map((pid) => {
              const info = providerInfo[pid];
              const setup = store.providers.find(p => p.provider === pid);
              const isActive = store.activeProviderId === pid;
              const models = AVAILABLE_MODELS.filter(m => m.provider === pid);
              return (
                <div key={pid} className={`rounded-xl border transition-all backdrop-blur-sm ${isActive ? 'border-white/15 bg-white/[0.05]' : 'border-white/[0.06] bg-white/[0.02]'}`}>
                  <div className="p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <div className="text-[11px] font-semibold text-white/90">{info.name}</div>
                        <div className="text-[9px] text-white/30">{info.desc}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {setup?.isConnected && <span className="w-2 h-2 bg-white rounded-full shadow-[0_0_6px_rgba(255,255,255,0.4)]" />}
                        {pid !== 'local' && (
                          <button onClick={() => handleTest(pid)} disabled={testing === pid}
                            className="px-2 py-0.5 rounded text-[9px] bg-white/[0.04] text-white/40 hover:text-white/70 disabled:opacity-50">{testing === pid ? '...' : 'Test'}</button>
                        )}
                      </div>
                    </div>
                    {info.needsKey && (
                      <div className="mb-2 relative">
                        <input type={showKey === pid ? 'text' : 'password'} value={setup?.apiKey || ''}
                          onChange={(e) => handleSetKey(pid, e.target.value)} placeholder={`${info.name} API key...`}
                          className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 placeholder:text-white/20 focus:outline-none focus:border-white/20 font-mono pr-8" />
                        <button onClick={() => setShowKey(showKey === pid ? null : pid)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50 text-[10px]">{showKey === pid ? 'hide' : 'show'}</button>
                      </div>
                    )}
                    {info.needsUrl && (
                      <div className="mb-2">
                        <input type="text" value={setup?.baseUrl || 'http://localhost:11434'}
                          onChange={(e) => store.setProvider(pid, { baseUrl: e.target.value, enabled: true })} placeholder="URL..."
                          className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 font-mono focus:outline-none focus:border-white/20" />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {models.map(model => (
                        <button key={model.id}
                          onClick={() => { store.setActiveModel(model.id); store.setActiveProvider(pid); aiService.configure(pid, { model: model.model, enabled: true }); aiService.setActiveProvider(pid); }}
                          className={`px-2 py-1 rounded-md text-[9px] font-medium transition-all ${store.activeModelId === model.id ? 'bg-white text-[#0a0a0c]' : 'bg-white/[0.04] text-white/40 hover:text-white/70 hover:bg-white/[0.08]'}`}
                          title={model.description}>{model.name}</button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}

        {/* KNOWLEDGE BASE — Enhanced with search, edit, import/export */}
        {activeSection === 'library' && (
          <>
            {/* Hidden file input */}
            <input ref={fileInputRef} type="file" accept=".json,.csv,.txt,.md" className="hidden" onChange={(e) => handleFileUpload(e, expandedLib || undefined)} />

            {/* Stats + Actions Bar */}
            <div className="flex items-center justify-between">
              <div className="text-[9px] text-white/25">{store.libraries.length} libraries · {totalEntries} entries · {totalWords.toLocaleString()} words</div>
              <div className="flex items-center gap-1">
                <button onClick={() => setImportJsonMode(true)} className="px-1.5 py-0.5 rounded text-[8px] text-white/25 hover:text-white/60 hover:bg-white/5 transition-colors" title="Import library from JSON">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                </button>
                <button onClick={() => setIsAddingLib(true)} className="px-2 py-1 rounded-md bg-white/10 text-white/60 text-[9px] font-medium hover:bg-white/15 transition-colors">+ New</button>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <svg className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search entries..."
                className="w-full bg-black/20 border border-white/[0.06] rounded-lg pl-7 pr-3 py-1.5 text-[10px] text-white/70 placeholder:text-white/15 focus:outline-none focus:border-white/15" />
              {searchQuery && <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50 text-[10px]">×</button>}
            </div>

            {/* Import JSON Modal */}
            {importJsonMode && (
              <div className="rounded-xl border border-white/15 bg-white/[0.03] backdrop-blur-sm p-3 space-y-2">
                <div className="text-[10px] font-medium text-white/60">Import Library from JSON</div>
                <textarea value={importJsonText} onChange={e => setImportJsonText(e.target.value)} placeholder='{"name": "My Library", "entries": [{"title": "...", "content": "..."}]}' rows={6}
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[9px] text-white/70 placeholder:text-white/15 focus:outline-none focus:border-white/20 resize-none font-mono" />
                <div className="flex gap-1.5">
                  <button onClick={handleImportJson} disabled={!importJsonText.trim()} className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[9px] font-medium disabled:opacity-30">Import</button>
                  <button onClick={() => fileInputRef.current?.click()} className="flex-1 py-1.5 rounded-lg bg-white/[0.08] text-white/50 text-[9px] flex items-center justify-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                    Upload File
                  </button>
                  <button onClick={() => { setImportJsonMode(false); setImportJsonText(''); }} className="px-3 py-1.5 rounded-lg bg-white/[0.06] text-white/40 text-[9px]">Cancel</button>
                </div>
                <div className="text-[8px] text-white/15">Supports: JSON, CSV (title,content), TXT, Markdown files</div>
              </div>
            )}

            {/* New Library Form */}
            {isAddingLib && (
              <div className="rounded-xl border border-white/15 bg-white/[0.03] backdrop-blur-sm p-3 space-y-2">
                <input value={newLibName} onChange={e => setNewLibName(e.target.value)} placeholder="Library name..." autoFocus
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 placeholder:text-white/20 focus:outline-none focus:border-white/20" />
                <input value={newLibDesc} onChange={e => setNewLibDesc(e.target.value)} placeholder="Description..."
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 placeholder:text-white/20 focus:outline-none focus:border-white/20" />
                <div className="flex gap-2">
                  <button onClick={handleAddLibrary} className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[10px] font-medium">Create</button>
                  <button onClick={() => setIsAddingLib(false)} className="flex-1 py-1.5 rounded-lg bg-white/[0.06] text-white/50 text-[10px]">Cancel</button>
                </div>
              </div>
            )}

            {/* Library List */}
            {store.libraries.map(lib => {
              const entries = filteredEntries(lib.entries);
              const isExpanded = expandedLib === lib.id;
              return (
              <div key={lib.id} className={`rounded-xl border transition-all backdrop-blur-sm ${lib.enabled ? 'border-white/[0.1] bg-white/[0.03]' : 'border-white/[0.06] bg-white/[0.02] opacity-60'}`}>
                <div className="p-2.5 flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-white/[0.06] flex items-center justify-center text-[9px] font-bold text-white/40 flex-shrink-0">{lib.icon}</div>
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setExpandedLib(isExpanded ? null : lib.id)}>
                    <div className="text-[10px] font-semibold text-white/80 truncate">{lib.name}</div>
                    <div className="text-[9px] text-white/25 truncate">{lib.entries.length} entries{lib.description ? ` · ${lib.description}` : ''}</div>
                  </div>
                  <button onClick={() => store.toggleLibrary(lib.id)}
                    className={`w-8 h-4 rounded-full transition-all relative flex-shrink-0 ${lib.enabled ? 'bg-white' : 'bg-white/[0.08]'}`}>
                    <span className={`absolute top-0.5 w-3 h-3 rounded-full shadow transition-all ${lib.enabled ? 'bg-[#0a0a0c] left-[17px]' : 'bg-white/30 left-[2px]'}`} />
                  </button>
                  <button onClick={() => setExpandedLib(isExpanded ? null : lib.id)}
                    className="text-white/20 hover:text-white/50 transition-colors">
                    <svg className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                  </button>
                </div>

                {isExpanded && (
                  <div className="px-2.5 pb-2.5 space-y-1.5">
                    {/* Library actions bar */}
                    <div className="flex items-center gap-1 pb-1 border-b border-white/[0.04]">
                      <button onClick={() => setIsAddingEntry(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">+ Entry</button>
                      <button onClick={() => setImportMode(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">Paste</button>
                      <button onClick={() => fileInputRef.current?.click()} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">Upload</button>
                      <button onClick={() => handleExportLibrary(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">Export</button>
                      <div className="flex-1" />
                      {!['smc', 'ict', 'risk', 'indicators'].includes(lib.id) && (
                        <button onClick={() => store.deleteLibrary(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/15 hover:text-red-400/70 hover:bg-red-500/5 transition-colors">Delete</button>
                      )}
                    </div>

                    {/* Entries */}
                    {searchQuery && <div className="text-[8px] text-white/20">{entries.length} of {lib.entries.length} entries match</div>}
                    
                    {entries.map(entry => (
                      editingEntry?.entryId === entry.id ? (
                        /* Edit Mode */
                        <div key={entry.id} className="bg-black/30 rounded-lg p-2 space-y-1.5 border border-white/15">
                          <input value={editingEntry.title} onChange={e => setEditingEntry({ ...editingEntry, title: e.target.value })} autoFocus
                            className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/80 focus:outline-none focus:border-white/20" />
                          <textarea value={editingEntry.content} onChange={e => setEditingEntry({ ...editingEntry, content: e.target.value })} rows={6}
                            className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70 focus:outline-none focus:border-white/20 resize-y font-mono" />
                          <select value={editingEntry.category} onChange={e => setEditingEntry({ ...editingEntry, category: e.target.value as any })}
                            className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70">
                            <option value="strategy">Strategy</option><option value="indicator">Indicator</option>
                            <option value="pattern">Pattern</option><option value="risk">Risk</option>
                            <option value="general">General</option><option value="textbook">Textbook</option>
                            <option value="transcript">Transcript</option><option value="custom-strategy">Custom Strategy</option>
                          </select>
                          <div className="flex gap-1">
                            <button onClick={handleSaveEdit} className="flex-1 py-1 rounded bg-white text-[#0a0a0c] text-[9px] font-medium">Save</button>
                            <button onClick={() => setEditingEntry(null)} className="flex-1 py-1 rounded bg-white/[0.06] text-white/40 text-[9px]">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        /* View Mode */
                        <div key={entry.id} className="bg-black/20 rounded-lg p-2 group cursor-pointer hover:bg-black/30 transition-colors"
                          onClick={() => setEditingEntry({ libId: lib.id, entryId: entry.id, title: entry.title, content: entry.content, category: entry.category })}>
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0 flex-1">
                              <div className="text-[9px] font-semibold text-white/70">{entry.title}</div>
                              <div className="text-[9px] text-white/25 mt-0.5 line-clamp-2">{entry.content}</div>
                            </div>
                            <button onClick={(e) => { e.stopPropagation(); store.deleteKnowledgeEntry(lib.id, entry.id); }}
                              className="text-white/20 hover:text-white/60 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 mt-0.5"><IconTrash /></button>
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-white/[0.06] text-white/25">{entry.category}</span>
                            {entry.sourceType && entry.sourceType !== 'manual' && (
                              <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-white/5 text-white/20">{entry.sourceType}</span>
                            )}
                            {entry.wordCount && entry.wordCount > 50 && (
                              <span className="text-[8px] text-white/15">{entry.wordCount.toLocaleString()} w</span>
                            )}
                            <span className="text-[8px] text-white/10 ml-auto">click to edit</span>
                          </div>
                        </div>
                      )
                    ))}

                    {entries.length === 0 && !searchQuery && (
                      <div className="text-center py-4 text-[9px] text-white/15">No entries yet. Add content above.</div>
                    )}
                    {entries.length === 0 && searchQuery && (
                      <div className="text-center py-2 text-[9px] text-white/15">No matches in this library.</div>
                    )}

                    {/* Bulk import mode */}
                    {importMode === lib.id && (
                      <div className="bg-black/20 rounded-lg p-2 space-y-1.5 border border-white/10">
                        <div className="text-[9px] font-medium text-white/50">Paste textbook, transcript, or any content</div>
                        <textarea value={bulkText} onChange={e => setBulkText(e.target.value)} placeholder="Paste your content here... Separate sections with blank lines for auto-splitting into entries." rows={8}
                          className="w-full bg-black/40 border border-white/[0.08] rounded-lg px-2 py-1.5 text-[9px] text-white/70 focus:outline-none focus:border-white/20 resize-y font-mono" />
                        <div className="text-[8px] text-white/20">{bulkText.trim() ? `${bulkText.trim().split(/\s+/).length} words · ~${bulkText.split(/\n{2,}/).filter(s => s.trim().length > 20).length || 1} entries` : 'Textbooks, YouTube transcripts, notes, strategies'}</div>
                        <div className="flex gap-1">
                          <button onClick={() => handleBulkImport(lib.id)} disabled={!bulkText.trim()}
                            className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[9px] font-medium disabled:opacity-30">Import</button>
                          <button onClick={() => { setImportMode(null); setBulkText(''); }} className="flex-1 py-1.5 rounded-lg bg-white/[0.06] text-white/40 text-[9px]">Cancel</button>
                        </div>
                      </div>
                    )}

                    {/* Add entry form */}
                    {isAddingEntry === lib.id && (
                      <div className="bg-black/20 rounded-lg p-2 space-y-1.5 border border-white/10">
                        <input value={newEntryTitle} onChange={e => setNewEntryTitle(e.target.value)} placeholder="Title..." autoFocus
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/80 focus:outline-none focus:border-white/20" />
                        <textarea value={newEntryContent} onChange={e => setNewEntryContent(e.target.value)} placeholder="Knowledge content..." rows={4}
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70 focus:outline-none focus:border-white/20 resize-y" />
                        <select value={newEntryCategory} onChange={e => setNewEntryCategory(e.target.value as any)}
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70">
                          <option value="strategy">Strategy</option><option value="indicator">Indicator</option>
                          <option value="pattern">Pattern</option><option value="risk">Risk</option>
                          <option value="general">General</option><option value="textbook">Textbook</option>
                          <option value="transcript">Transcript</option><option value="custom-strategy">Custom Strategy</option>
                        </select>
                        <div className="flex gap-1">
                          <button onClick={() => handleAddEntry(lib.id)} className="flex-1 py-1 rounded bg-white text-[#0a0a0c] text-[9px] font-medium">Add</button>
                          <button onClick={() => setIsAddingEntry(null)} className="flex-1 py-1 rounded bg-white/[0.06] text-white/40 text-[9px]">Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </>
        )}

        {/* PREFERENCES */}
        {activeSection === 'preferences' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm p-3 space-y-2.5">
              <div className="text-[10px] font-semibold text-white/70 mb-1">AI Behavior</div>
              <SettingToggle label="Include chart data in prompts" value={store.useChartContext} onChange={store.setUseChartContext} />
              <SettingToggle label="Use knowledge libraries" value={store.useLibraryContext} onChange={store.setUseLibraryContext} />
              <SettingToggle label="Auto-draw on chart" value={store.autoDrawOnChart} onChange={store.setAutoDrawOnChart} />
              <SettingToggle label="Animate chart drawings" value={store.animateDrawings} onChange={store.setAnimateDrawings} />
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] text-white/40">Temperature</span>
                <span className="text-[10px] font-mono text-white/25">{store.temperature.toFixed(1)}</span>
              </div>
              <input type="range" min="0" max="1" step="0.1" value={store.temperature}
                onChange={e => store.setTemperature(parseFloat(e.target.value))}
                className="w-full h-1 rounded-full appearance-none bg-white/[0.06] accent-white" />
              <div className="flex justify-between mt-1"><span className="text-[8px] text-white/15">Precise</span><span className="text-[8px] text-white/15">Creative</span></div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] text-white/40">Max Response Length</span>
                <span className="text-[10px] font-mono text-white/25">{store.maxTokens}</span>
              </div>
              <input type="range" min="512" max="8192" step="512" value={store.maxTokens}
                onChange={e => store.setMaxTokens(parseInt(e.target.value))}
                className="w-full h-1 rounded-full appearance-none bg-white/[0.06] accent-white" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const SettingToggle: React.FC<{ label: string; value: boolean; onChange: (v: boolean) => void }> = ({ label, value, onChange }) => (
  <label className="flex items-center justify-between cursor-pointer group">
    <span className="text-[10px] text-white/40 group-hover:text-white/60 transition-colors">{label}</span>
    <button onClick={() => onChange(!value)}
      className={`w-8 h-4 rounded-full transition-all relative ${value ? 'bg-white' : 'bg-white/[0.08]'}`}>
      <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-all ${value ? 'left-[17px]' : 'left-[2px]'}`} />
    </button>
  </label>
);

// ============================================================================
// ALERTS PANEL (inline in sidebar)
// ============================================================================

const AlertsView: React.FC<{
  alerts: PriceAlert[];
  currentSymbol: string;
  currentPrice: number;
  onCreateAlert?: (price: number, condition: 'above' | 'below') => void;
  onDeleteAlert?: (id: string) => void;
  onBack: () => void;
}> = ({ alerts, currentSymbol, currentPrice, onCreateAlert, onDeleteAlert, onBack }) => {
  const [priceInput, setPriceInput] = useState('');
  const [condition, setCondition] = useState<'above' | 'below'>('above');

  const handleCreate = () => {
    const price = parseFloat(priceInput);
    if (!isNaN(price) && price > 0 && onCreateAlert) {
      onCreateAlert(price, condition);
      setPriceInput('');
    }
  };

  const symbolAlerts = alerts.filter(a => a.symbol === currentSymbol);
  const otherAlerts = alerts.filter(a => a.symbol !== currentSymbol);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-shrink-0 px-3 py-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
        <button onClick={onBack} className="w-7 h-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"><IconBack /></button>
        <IconBell />
        <span className="text-xs font-semibold text-white/80">Price Alerts</span>
        <span className="ml-auto text-[9px] text-white/25">{alerts.filter(a => a.isActive).length} active</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2 scrollbar-thin">
        {symbolAlerts.length === 0 && otherAlerts.length === 0 && (
          <div className="text-center py-8">
            <div className="w-10 h-10 mx-auto rounded-full bg-white/[0.04] flex items-center justify-center mb-2"><IconBell /></div>
            <div className="text-[10px] text-white/25">No alerts set</div>
            <div className="text-[9px] text-white/15 mt-0.5">Ask AI to set alerts or create them below</div>
          </div>
        )}

        {symbolAlerts.length > 0 && (
          <>
            <div className="text-[9px] font-medium text-white/25 uppercase tracking-wider">{currentSymbol}</div>
            {symbolAlerts.map(alert => (
              <div key={alert.id} className={`flex items-center gap-2 px-3 py-2 rounded-xl border backdrop-blur-sm ${alert.isActive ? 'border-white/[0.08] bg-white/[0.03]' : 'border-white/[0.04] bg-white/[0.01] opacity-50'}`}>
                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${alert.condition === 'above' ? 'bg-white/10 text-white/70' : 'bg-white/5 text-white/40'}`}>
                  {alert.condition === 'above' ? '\u2191' : '\u2193'}
                </div>
                <div className="flex-1">
                  <div className="text-[10px] font-mono text-white/70">${alert.targetPrice.toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                  <div className="text-[8px] text-white/25">{alert.condition === 'above' ? 'Crossing up' : 'Crossing down'}</div>
                </div>
                {onDeleteAlert && (
                  <button onClick={() => onDeleteAlert(alert.id)} className="p-1 text-white/15 hover:text-white/60 transition-colors"><IconTrash /></button>
                )}
              </div>
            ))}
          </>
        )}

        {otherAlerts.length > 0 && (
          <>
            <div className="text-[9px] font-medium text-white/25 uppercase tracking-wider mt-2">Other symbols</div>
            {otherAlerts.map(alert => (
              <div key={alert.id} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.04] bg-white/[0.01]">
                <span className="text-[9px] font-bold text-white/40">{alert.symbol}</span>
                <span className="text-[9px] text-white/30">{alert.condition === 'above' ? '\u2191' : '\u2193'}</span>
                <span className="text-[9px] font-mono text-white/40">${alert.targetPrice.toLocaleString()}</span>
                <div className="flex-1" />
                {onDeleteAlert && (
                  <button onClick={() => onDeleteAlert(alert.id)} className="p-1 text-white/10 hover:text-white/60 transition-colors"><IconTrash /></button>
                )}
              </div>
            ))}
          </>
        )}
      </div>

      {/* Create alert */}
      <div className="flex-shrink-0 p-3 border-t border-white/[0.06] bg-white/[0.02]">
        <div className="text-[9px] text-white/25 mb-1.5">New alert for {currentSymbol}</div>
        <div className="flex gap-1.5 mb-2">
          <button onClick={() => setCondition('above')}
            className={`flex-1 py-1.5 rounded-lg text-[9px] font-medium transition-all ${condition === 'above' ? 'bg-white/10 text-white/80 border border-white/20' : 'bg-white/[0.04] text-white/30 border border-transparent'}`}>Above</button>
          <button onClick={() => setCondition('below')}
            className={`flex-1 py-1.5 rounded-lg text-[9px] font-medium transition-all ${condition === 'below' ? 'bg-white/10 text-white/80 border border-white/20' : 'bg-white/[0.04] text-white/30 border border-transparent'}`}>Below</button>
        </div>
        <div className="flex gap-1.5">
          <input type="number" step="0.01" value={priceInput} onChange={e => setPriceInput(e.target.value)}
            placeholder={`$${currentPrice.toLocaleString()}`} onKeyDown={e => e.key === 'Enter' && handleCreate()}
            className="flex-1 bg-black/30 border border-white/[0.08] rounded-lg px-3 py-2 text-[10px] text-white/80 font-mono placeholder:text-white/15 focus:outline-none focus:border-white/20" />
          <button onClick={handleCreate} disabled={!priceInput}
            className="px-4 py-2 rounded-lg bg-white text-[#0a0a0c] text-[10px] font-medium disabled:opacity-30 hover:bg-white/90 transition-colors">Set</button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// PORTFOLIO / BLACK SWAN VIEW
// ============================================================================

const PortfolioView: React.FC<{
  portfolio: { symbol: string; amount: number; avgPrice: number; entryTime?: number }[];
  currentSymbol: string;
  currentPrice: number;
  onSymbolSelect?: (symbol: string) => void;
  onBack: () => void;
}> = ({ portfolio, currentSymbol, currentPrice, onSymbolSelect, onBack }) => {
  const totalValue = portfolio.reduce((sum, p) => {
    const price = p.symbol === currentSymbol ? currentPrice : p.avgPrice * 1.02;
    return sum + p.amount * price;
  }, 0);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-shrink-0 px-3 py-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
        <button onClick={onBack} className="w-7 h-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"><IconBack /></button>
        <IconShield />
        <span className="text-xs font-semibold text-white/80">Portfolio & Risk</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin">
        {/* Total value card */}
        <div className="rounded-xl border border-white/[0.06] bg-gradient-to-br from-white/[0.04] to-transparent p-4 text-center">
          <div className="text-[10px] text-white/30 uppercase tracking-wider mb-1">Total Portfolio Value</div>
          <div className="text-xl font-bold text-white/90 font-mono">${totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
          <div className="text-[10px] text-white/20 mt-1">{portfolio.length} positions</div>
        </div>

        {/* Holdings */}
        <div className="text-[9px] font-medium text-white/25 uppercase tracking-wider">Active Holdings</div>
        {portfolio.map(asset => {
          const estimatePrice = asset.symbol === currentSymbol ? currentPrice : asset.avgPrice * 1.02;
          const pnl = ((estimatePrice - asset.avgPrice) / asset.avgPrice * 100);
          return (
            <div key={asset.symbol}
              onClick={() => onSymbolSelect?.(asset.symbol)}
              className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 cursor-pointer hover:border-white/15 hover:bg-white/[0.04] transition-all group">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[12px] font-bold text-white/80 group-hover:text-white transition-colors">{asset.symbol}</span>
                <span className={`text-[11px] font-mono font-medium ${pnl >= 0 ? 'text-white/90' : 'text-white/40'}`}>{pnl >= 0 ? '+' : ''}{pnl.toFixed(1)}%</span>
              </div>
              <div className="flex items-center justify-between text-[9px] text-white/30">
                <span>Size: <span className="text-white/50">{asset.amount}</span></span>
                <span>Entry: <span className="text-white/50 font-mono">${asset.avgPrice.toLocaleString()}</span></span>
              </div>
              <div className="flex items-center justify-between mt-1.5">
                <div className="text-[8px] text-white/15 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <span className="w-1.5 h-1.5 bg-white/60 rounded-full" /> Monitoring
                </div>
                <span className="text-[9px] font-mono text-white/25">${(asset.amount * estimatePrice).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
              </div>
            </div>
          );
        })}

        {/* Risk summary */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center">
              <svg className="w-3 h-3 text-white/60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
            </div>
            <span className="text-[10px] font-semibold text-white/60">Risk Monitor</span>
          </div>
          <div className="text-[9px] text-white/30 space-y-1">
            <div>Correlation risk: <span className="text-white/50">Medium</span> — crypto assets are correlated</div>
            <div>Concentration: <span className="text-white/50">{portfolio.length > 0 ? ((portfolio[0].amount * portfolio[0].avgPrice / totalValue) * 100).toFixed(0) : 0}%</span> in {portfolio[0]?.symbol || 'N/A'}</div>
            <div className="mt-1.5 text-[8px] text-white/20">Ask the AI for a detailed risk assessment</div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MAIN COMPONENT
// ============================================================================

const UltimateAIPanel: React.FC<UltimateAIPanelProps> = ({
  isVisible, currentSymbol, currentTimeframe, currentPrice, chartData, onDrawCommand, onClose,
  alerts = [], onCreateAlert, onDeleteAlert,
  portfolio = [], onSymbolSelect,
  onAddPortfolioAsset, onRemovePortfolioAsset,
}) => {
  const [view, setView] = useState<PanelView>('chat');
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const hasOpenedBefore = useRef(false);
  // Track which messages have completed animation — never re-animate them
  const animatedMessageIds = useRef(new Set<string>());

  // Track first open for animation
  useEffect(() => {
    if (isVisible) hasOpenedBefore.current = true;
  }, [isVisible]);

  const aiStore = useAIStore();
  const {
    activeProviderId, activeModelId, useChartContext, useLibraryContext, autoDrawOnChart, animateDrawings,
    getEnabledLibraryContext, getActiveModel, temperature, maxTokens,
    chatHistory, activeChatId,
  } = aiStore;

  // Ensure a chat session exists for the current symbol (persisted via Zustand)
  useEffect(() => {
    if (!activeChatId) {
      const existing = chatHistory.find(c => c.symbol === currentSymbol);
      if (existing) aiStore.setActiveChat(existing.id);
      else aiStore.createChat(currentSymbol);
    }
  }, [currentSymbol]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derive messages from the persisted chat
  const activeChat = chatHistory.find(c => c.id === activeChatId);
  const messages = (activeChat?.messages || []) as (AIChatMessage & { backtestResult?: BacktestResult; alertsCreated?: { price: number; condition: 'above' | 'below' }[]; portfolioActions?: { action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }[] })[];

  // Mark all existing messages as already-animated so they render instantly (not re-animated)
  // Must depend on activeChatId because messages are empty until chat is resolved
  const prevChatIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (activeChatId && activeChatId !== prevChatIdRef.current) {
      prevChatIdRef.current = activeChatId;
      // Mark ALL current messages as animated — they were already shown before
      const chat = chatHistory.find(c => c.id === activeChatId);
      if (chat) {
        for (const m of chat.messages) animatedMessageIds.current.add(m.id);
      }
    }
  }, [activeChatId, chatHistory]);

  const setMessages = useCallback((updater: (AIChatMessage & any)[] | ((prev: (AIChatMessage & any)[]) => (AIChatMessage & any)[])) => {
    if (!activeChatId) return;
    const newMsgs = typeof updater === 'function' ? updater(messages) : updater;
    useAIStore.setState(s => ({
      chatHistory: s.chatHistory.map(c => c.id === activeChatId ? { ...c, messages: newMsgs, updatedAt: Date.now() } : c)
    }));
  }, [activeChatId, messages]);

  const activeModel = getActiveModel();

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const runBacktest = useCallback((strategyId: string): BacktestResult | null => {
    try {
      const strategy = createStrategy(strategyId);
      const config = {
        symbol: currentSymbol, timeframe: currentTimeframe,
        startDate: new Date(chartData[0]?.time * 1000 || Date.now() - 86400000 * 30),
        endDate: new Date((chartData[chartData.length - 1]?.time || Date.now() / 1000) * 1000),
        initialCapital: 10000, positionSize: 10, slippage: 0.1, commission: 0.1,
      };
      const engine = new BacktestEngine(config, strategy);
      engine.setData(chartData);
      return engine.run();
    } catch { return null; }
  }, [chartData, currentSymbol, currentTimeframe]);

  const activeAlertCount = alerts.filter(a => a.isActive && a.symbol === currentSymbol).length;

  const starters = useMemo(() => [
    { icon: <IconChart />, label: 'Full analysis with levels', prompt: 'Give me your full analysis on this chart. What do you see? Draw the key levels and set alerts on the important ones.' },
    { icon: <IconTarget />, label: 'Find a trade setup', prompt: 'Is there a good trade setup here right now? Give me entry, SL, and TP with the reasoning. Draw everything on the chart.' },
    { icon: <IconLayers />, label: 'Smart Money breakdown', prompt: 'Break down the Smart Money structure — order blocks, FVGs, liquidity pools. Draw the key zones.' },
    { icon: <IconShield />, label: 'Portfolio & risk scan', prompt: 'Show my portfolio status and scan for risk. Analyze exposure, correlation, and any black swan concerns.' },
    { icon: <IconFlask />, label: 'Backtest all strategies', prompt: 'What strategies do you have? Run them all on this chart and show me which performs best.' },
    { icon: <IconTrendUp />, label: 'Manage my positions', prompt: 'What positions do I have open? Show me the P&L and suggest what to do next — should I add, reduce, or close anything?' },
  ], []);

  const handleSend = useCallback(async (text?: string) => {
    const messageText = text || input.trim();
    if (!messageText || isProcessing) return;
    setInput('');
    setIsProcessing(true);

    const userMsg: AIChatMessage = { id: crypto.randomUUID(), role: 'user', content: messageText, timestamp: Date.now() };
    setMessages(prev => [...prev, userMsg]);

    try {
      let systemContent = '';
      let analysis: ChartAnalysisResult | null = null;

      if (useChartContext && chartData?.length > 10) {
        analysis = analyzeChart(chartData);
        systemContent += analysisToContext(analysis);
      }
      if (useChartContext) {
        try { const marketCtx = await marketIntelligence.buildAIContext(currentSymbol, currentTimeframe, currentPrice, chartData); systemContent += marketCtx; } catch {}
      }
      if (useLibraryContext) systemContent += getEnabledLibraryContext();

      const aiContext: AIContext & { portfolio?: typeof portfolio; alerts?: typeof alerts } = {
        symbol: currentSymbol, timeframe: currentTimeframe, currentPrice,
        candles: chartData?.slice(-100),
        portfolio: portfolio.length > 0 ? portfolio : undefined,
        alerts: alerts.length > 0 ? alerts : undefined,
      };

      const aiMessages: AIMessage[] = [
        { role: 'system', content: getTradingSystemPrompt(aiContext) + systemContent + `\n\nWhen referencing price levels, use chart commands. For alerts use [ALERT:ABOVE:PRICE] or [ALERT:BELOW:PRICE] to create, [ALERT:REMOVE:PRICE] to remove a specific alert, or [ALERT:REMOVE:ALL] to clear all. For backtesting use [BACKTEST:strategy_id]. For portfolio management use [PORTFOLIO:ADD:SYMBOL:AMOUNT:PRICE] to add/update a position or [PORTFOLIO:REMOVE:SYMBOL] to remove one.` },
      ];
      for (const msg of messages.slice(-8)) aiMessages.push({ role: msg.role as 'user' | 'assistant', content: msg.content });
      aiMessages.push({ role: 'user', content: messageText });

      // Configure the AI service with the selected provider
      const providerSetup = useAIStore.getState().providers.find(p => p.provider === activeProviderId);
      console.log('[AI] Provider:', activeProviderId, 'Model:', activeModel?.model, 'HasKey:', !!providerSetup?.apiKey);
      if (activeProviderId !== 'local' && providerSetup?.apiKey) {
        aiService.configure(activeProviderId, {
          apiKey: providerSetup.apiKey,
          model: activeModel?.model || providerSetup.model,
          enabled: true,
          temperature,
          maxTokens,
          ...(providerSetup.baseUrl ? { baseUrl: providerSetup.baseUrl } : {}),
        } as any);
        aiService.setActiveProvider(activeProviderId);
        console.log('[AI] Configured', activeProviderId, '→ active:', aiService.getActiveProvider());
      } else if (activeProviderId === 'local') {
        aiService.setActiveProvider('local');
      } else {
        // Provider selected but no key — still try local
        console.warn('[AI] Provider', activeProviderId, 'has no API key, falling back to local');
        aiService.setActiveProvider('local');
      }

      const response = await aiService.chat(aiMessages, aiContext, false);

      // Parse all commands
      const drawCommands = parseDrawCommands(response.text);
      const alertCommands = parseAlertCommands(response.text);
      const alertRemoveCommands = parseAlertRemoveCommands(response.text);
      const backtestIds = parseBacktestCommands(response.text);
      const portfolioCommands = parsePortfolioCommands(response.text);

      // Execute alert commands
      if (alertCommands.length > 0 && onCreateAlert) {
        for (const ac of alertCommands) onCreateAlert(ac.price, ac.condition);
      }

      // Execute alert removal commands
      if (alertRemoveCommands.length > 0 && onDeleteAlert && alerts.length > 0) {
        for (const removePrice of alertRemoveCommands) {
          if (removePrice === -1) {
            // Remove all alerts
            for (const a of alerts) onDeleteAlert(a.id);
          } else {
            // Find alert closest to the specified price and remove it
            const target = alerts.find(a => Math.abs(a.targetPrice - removePrice) < removePrice * 0.001);
            if (target) onDeleteAlert(target.id);
          }
        }
      }

      // Execute portfolio commands
      if (portfolioCommands.length > 0) {
        for (const pc of portfolioCommands) {
          if (pc.action === 'add' && pc.amount && pc.price && onAddPortfolioAsset) {
            onAddPortfolioAsset(pc.symbol, pc.amount, pc.price);
          } else if (pc.action === 'remove' && onRemovePortfolioAsset) {
            onRemovePortfolioAsset(pc.symbol);
          }
        }
      }

      // Run backtests
      const backtestResults: BacktestResult[] = [];
      for (const id of backtestIds) { const result = runBacktest(id); if (result) backtestResults.push(result); }

      let finalText = response.text;
      if (backtestResults.length > 0) {
        finalText += '\n\n--- Backtest Results ---\n';
        for (const r of backtestResults) finalText += '\n' + formatBacktestResult(r) + '\n';
      }

      const assistantMsg: AIChatMessage & { backtestResult?: BacktestResult; alertsCreated?: { price: number; condition: 'above' | 'below' }[]; portfolioActions?: { action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }[] } = {
        id: crypto.randomUUID(), role: 'assistant', content: finalText, timestamp: Date.now(),
        provider: response.provider, model: response.model, latency: response.latency,
        backtestResult: backtestResults[0] || undefined,
        alertsCreated: alertCommands.length > 0 ? alertCommands : undefined,
        portfolioActions: portfolioCommands.length > 0 ? portfolioCommands : undefined,
        chartActions: drawCommands.length > 0 ? drawCommands.map(cmd => ({
          type: cmd.type === 'SIGNAL' ? 'draw_position' as const : cmd.type === 'HORIZONTAL' ? 'draw_line' as const : cmd.type === 'ZONE' ? 'draw_zone' as const : 'draw_line' as const,
          params: cmd, label: cmd.type === 'SIGNAL' ? `${(cmd as any).direction} Position` : `${cmd.type}`, animated: animateDrawings,
        })) : undefined,
        analysisData: analysis ? { type: 'full', confidence: analysis.confidence, summary: analysis.summary, details: { trend: analysis.trend, signals: analysis.signals } } : null,
      };
      setMessages(prev => [...prev, assistantMsg]);

      // Auto-draw
      if (autoDrawOnChart && drawCommands.length > 0) {
        let delay = 0;
        for (const cmd of drawCommands) {
          if (animateDrawings) { setTimeout(() => onDrawCommand(cmd), delay); delay += 400; } else { onDrawCommand(cmd); }
        }
      }
    } catch (error) {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: `Error: ${error instanceof Error ? error.message : 'Failed to get response'}. Check your provider settings or switch to Built-in.`,
        timestamp: Date.now(),
      }]);
    } finally { setIsProcessing(false); }
  }, [input, isProcessing, messages, activeProviderId, activeModelId, currentSymbol, currentTimeframe, currentPrice, chartData, useChartContext, useLibraryContext, autoDrawOnChart, animateDrawings, temperature, maxTokens, onDrawCommand, getEnabledLibraryContext, getActiveModel, runBacktest, alerts, portfolio, onCreateAlert, onDeleteAlert, onAddPortfolioAsset, onRemovePortfolioAsset]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }, [handleSend]);

  return (
    <div className={`w-[400px] h-full flex flex-col bg-[#0a0a0c] border-r border-white/[0.06] z-50 relative overflow-hidden ${!hasOpenedBefore.current && isVisible ? 'animate-slideRight' : ''} ${!isVisible ? 'hidden' : ''}`}
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      {/* Subtle gradient background accent */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-full h-32 bg-gradient-to-b from-white/[0.03] to-transparent" />
        <div className="absolute bottom-0 left-0 w-full h-24 bg-gradient-to-t from-white/[0.02] to-transparent" />
      </div>

      {/* Header — Glass style */}
      <div className="flex-shrink-0 px-3 py-2.5 border-b border-white/[0.06] flex items-center justify-between relative z-10 bg-white/[0.02] backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center relative border border-white/[0.08]">
            <AITraderIcon size={18} className="text-white/50" />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-white rounded-full border-2 border-[#0a0a0c] shadow-[0_0_6px_rgba(255,255,255,0.4)]" />
          </div>
          <div>
            <div className="text-[12px] font-bold text-white/90 tracking-tight">TradeVision AI</div>
            <div className="flex items-center gap-1.5">
              <ProviderBadge provider={activeProviderId} />
              {activeModel && <span className="text-[8px] text-white/20">{activeModel.name}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          {/* Quick nav buttons */}
          <button onClick={() => setView(view === 'alerts' ? 'chat' : 'alerts')} title="Alerts"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all relative ${view === 'alerts' ? 'bg-white/10 text-white/60' : 'hover:bg-white/[0.06] text-white/25 hover:text-white/60'}`}>
            <IconTarget />
            {alerts.filter(a => a.isActive && a.symbol === currentSymbol).length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-white rounded-full text-[7px] text-[#0a0a0c] font-bold flex items-center justify-center">
                {alerts.filter(a => a.isActive && a.symbol === currentSymbol).length}
              </span>
            )}
          </button>
          <button onClick={() => setView(view === 'portfolio' ? 'chat' : 'portfolio')} title="Portfolio"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${view === 'portfolio' ? 'bg-white/10 text-white/60' : 'hover:bg-white/[0.06] text-white/25 hover:text-white/60'}`}>
            <IconShield />
          </button>
          <button onClick={() => setView(view === 'settings' ? 'chat' : 'settings')} title="Settings"
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all ${view === 'settings' ? 'bg-white/10 text-white/60' : 'hover:bg-white/[0.06] text-white/25 hover:text-white/60'}`}>
            <IconSettings />
          </button>
          {onClose && (
            <button onClick={onClose} className="w-7 h-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/25 hover:text-white/60 transition-colors"><IconClose /></button>
          )}
        </div>
      </div>

      {/* Settings View */}
      {view === 'settings' && <SettingsPanel onBack={() => setView('chat')} />}

      {/* Portfolio View */}
      {view === 'portfolio' && (
        <PortfolioView portfolio={portfolio} currentSymbol={currentSymbol} currentPrice={currentPrice}
          onSymbolSelect={onSymbolSelect} onBack={() => setView('chat')} />
      )}

      {/* Alerts View */}
      {view === 'alerts' && (
        <AlertsView alerts={alerts} currentSymbol={currentSymbol} currentPrice={currentPrice}
          onCreateAlert={onCreateAlert} onDeleteAlert={onDeleteAlert} onBack={() => setView('chat')} />
      )}

      {/* Chat View */}
      {view === 'chat' && (
        <>
          <div className="flex-1 overflow-y-auto p-3 space-y-3 scrollbar-thin relative z-10">
            {/* Empty state */}
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center pt-4 pb-3">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center mb-3 border border-white/[0.06]">
                  <AITraderIcon size={28} className="text-white/60" />
                </div>
                <div className="text-[13px] font-bold text-white/90 mb-0.5 tracking-tight">Hey, what are we trading?</div>
                <div className="text-[10px] text-white/25 text-center max-w-[260px] mb-4 leading-relaxed">
                  Watching {currentSymbol} at ${currentPrice.toLocaleString()}. I can analyze charts, run backtests, manage alerts, scan portfolio risk — ask me anything.
                </div>
                <div className="w-full space-y-1.5">
                  {starters.map((s, i) => (
                    <button key={i} onClick={() => handleSend(s.prompt)}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/15 transition-all text-left group backdrop-blur-sm">
                      <span className="text-white/20 group-hover:text-white/60 transition-colors">{s.icon}</span>
                      <span className="text-[10px] text-white/40 group-hover:text-white/70 transition-colors">{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Messages */}
            {messages.map((msg) => (
              <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-slideUp`}>
                <div className="max-w-[90%]">
                  {msg.role === 'assistant' && (
                    <div className="flex items-center gap-1.5 mb-1">
                      <div className="w-4 h-4 rounded-md bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center border border-white/[0.06]">
                        <AITraderIcon size={10} className="text-white/50" />
                      </div>
                      {msg.provider && <ProviderBadge provider={msg.provider} />}
                      {msg.latency && <span className="text-[8px] text-white/15">{msg.latency}ms</span>}
                    </div>
                  )}
                  <div className={`rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-white/[0.1] text-white/90 rounded-tr-md'
                      : 'bg-white/[0.04] text-white/80 border border-white/[0.06] rounded-tl-md backdrop-blur-sm'
                  }`}>
                    {msg.role === 'assistant' ? (
                      animatedMessageIds.current.has(msg.id) ? (
                        <div className="whitespace-pre-wrap">{cleanAllCommands(msg.content)}</div>
                      ) : (
                        <AnimatedTyping text={msg.content} speed={8}
                          onDrawCommand={autoDrawOnChart ? onDrawCommand : undefined}
                          onComplete={() => { animatedMessageIds.current.add(msg.id); }} />
                      )
                    ) : (
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    )}
                  </div>

                  {/* Backtest card */}
                  {msg.role === 'assistant' && (msg as any).backtestResult && <BacktestCard result={(msg as any).backtestResult} />}

                  {/* Alert created cards */}
                  {msg.role === 'assistant' && (msg as any).alertsCreated?.map((ac: { price: number; condition: 'above' | 'below' }, i: number) => (
                    <AlertCard key={i} price={ac.price} condition={ac.condition} symbol={currentSymbol} />
                  ))}

                  {/* Portfolio action cards */}
                  {msg.role === 'assistant' && (msg as any).portfolioActions?.map((pa: { action: 'add' | 'remove'; symbol: string; amount?: number; price?: number }, i: number) => (
                    <PortfolioActionCard key={`pa-${i}`} action={pa.action} symbol={pa.symbol} amount={pa.amount} price={pa.price} />
                  ))}

                  {/* Draw action chips */}
                  {msg.chartActions && msg.chartActions.length > 0 && msg.role === 'assistant' && !autoDrawOnChart && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {msg.chartActions.map((action, i) => (
                        <button key={i} onClick={() => { const cmd = action.params as AIDrawCommand; if (cmd.type) onDrawCommand(cmd); }}
                          className="px-2 py-0.5 rounded-full text-[8px] bg-white/10 text-white/50 hover:bg-white/10 border border-white/[0.1] transition-colors">
                          Draw {action.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="text-[8px] text-white/10 mt-0.5 px-1">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {isProcessing && messages[messages.length - 1]?.role === 'user' && (
              <div className="flex justify-start animate-slideUp">
                <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] rounded-2xl rounded-tl-md px-4 py-3 backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 bg-white/50 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-white/50 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-white/50 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input area — Glass style */}
          <div className="flex-shrink-0 p-3 border-t border-white/[0.06] relative z-10 bg-white/[0.02] backdrop-blur-xl">
            <div className="flex items-end gap-2">
              <textarea ref={inputRef} value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyDown}
                placeholder={`Ask about ${currentSymbol}...`} rows={1}
                className="flex-1 bg-white/[0.04] border border-white/[0.08] rounded-xl px-3.5 py-2.5 text-[11px] text-white/80 placeholder:text-white/15 focus:outline-none focus:border-white/20 transition-all resize-none backdrop-blur-sm"
                style={{ maxHeight: '80px' }} />
              <button onClick={() => handleSend()} disabled={!input.trim() || isProcessing}
                className="w-9 h-9 rounded-xl bg-white text-[#0a0a0c] flex items-center justify-center hover:bg-white/90 transition-all disabled:opacity-20 flex-shrink-0 ">
                {isProcessing ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <IconSend />}
              </button>
            </div>
            <div className="flex items-center justify-between mt-1.5 px-0.5">
              <div className="flex items-center gap-2 text-white/15">
                <button onClick={() => { const strats = getAvailableStrategies(); handleSend(`Run all strategies: ${strats.map(s => s.name).join(', ')}. Show me the best one.`); }} disabled={isProcessing}
                  className="text-[8px] hover:text-white/60 transition-colors disabled:opacity-50">Backtest</button>
                <span className="text-white/[0.06]">|</span>
                <button onClick={() => handleSend('Quick analysis with key levels drawn and alerts set on important ones.')} disabled={isProcessing}
                  className="text-[8px] hover:text-white/60 transition-colors disabled:opacity-50">Analyze</button>
                <span className="text-white/[0.06]">|</span>
                <button onClick={() => handleSend('Give me a trade signal for ' + currentSymbol + '. Draw the full position with entry, stop loss and take profit on the chart.')} disabled={isProcessing}
                  className="text-[8px] hover:text-white/60 transition-colors disabled:opacity-50">Signal</button>
                <span className="text-white/[0.06]">|</span>
                <button onClick={() => handleSend('Scan my portfolio risk — any concerns?')} disabled={isProcessing}
                  className="text-[8px] hover:text-white/60 transition-colors disabled:opacity-50">Risk</button>
              </div>
              <button onClick={() => {
              setMessages([]);
              animatedMessageIds.current = new Set();
              if (activeChatId) aiStore.clearChat(activeChatId);
            }} className="text-[8px] text-white/15 hover:text-white/50 transition-colors">Clear</button>
            </div>
          </div>
        </>
      )}

      <style>{`
        @keyframes slideUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideRight { from { opacity: 0; transform: translateX(-20px); } to { opacity: 1; transform: translateX(0); } }
        .animate-slideUp { animation: slideUp 0.3s ease-out forwards; }
        .animate-slideRight { animation: slideRight 0.3s ease-out; }
        .scrollbar-thin::-webkit-scrollbar { width: 3px; }
        .scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
        .scrollbar-thin::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.06); border-radius: 4px; }
        .scrollbar-thin::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.12); }
      `}</style>
    </div>
  );
};

export default UltimateAIPanel;
