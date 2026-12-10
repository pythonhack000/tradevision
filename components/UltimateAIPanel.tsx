/**
 * UltimateAIPanel - the TRADEBOARD AI chat
 *
 * Chat-first interface that analyzes the chart and draws directly on it
 * (trendlines, levels, zones) with an animated chalk effect. Also has a
 * knowledge-base-backed Settings view for provider config and reference material.
 */

import { asksForAlert, boardContext, settleAlerts, tidyBoard } from '../agent/board';
import { boardReply } from '../agent/boardReply';
import { dropSwitches, mendTags, needsFollowUp, obey, onlySwitch } from '../agent/obey';
import { correctionRequest, directionProblem } from '../agent/direction';
import { tr } from '../utils/i18n';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { sfx } from '../portfolio/sound/sfx';
import { useAIStore, AVAILABLE_MODELS, type AIChatMessage, type KnowledgeLibrary, type KnowledgeEntry, type AIProviderSetup } from '../store/aiStore';
import { aiService, type AIProvider, type AIMessage, type AIContext } from '../services/aiProviders';
import { analyzeChart, type ChartAnalysisResult } from '../services/chartAnalysis';
import type { CandleData } from '../types';
import { parseCommands, stripCommands, type ParsedCommand } from '../agent/commands';
import { runCommand, undoReceipt, type AgentHost, type Receipt } from '../agent/executor';
import { isDrawCommand } from '../agent/drawings';
import { updateMessage } from '../agent/messages';
import { parseLesson, useLesson } from '../agent/lesson';
import { clearBoardForLesson } from '../agent/components/LessonOverlay';
import { buildAgentPrompt, buildPersonalContext } from '../agent/prompt';
import { MemoryPanel } from './ai/MemoryPanel';
import { ReceiptList } from '../agent/components/ReceiptList';
import { JournalView } from '../agent/components/JournalView';
import { AlertsView } from '../agent/components/AlertsView';
import { RichText } from '../agent/components/RichText';
import { MarketStrip } from '../agent/components/MarketStrip';
import { followUps } from '../agent/followUps';
import { stripEmoji } from '../agent/cleanText';
import { useAlerts } from '../agent/alerts';

// ============================================================================
// PROPS & TYPES
// ============================================================================

interface UltimateAIPanelProps {
  isVisible: boolean;
  currentSymbol: string;
  currentTimeframe: string;
  currentPrice: number;
  chartData: CandleData[];
  /** Live handle on the page; read at call time so commands always see the current chart. */
  hostRef: React.RefObject<AgentHost>;
  /** A prompt another part of the page wants sent, e.g. "discuss the briefing". */
  queuedPrompt?: string | null;
  onPromptTaken?: () => void;
  /** A tab Lilith was told to open; `n` makes every request a new one. */
  wantedView?: { view: 'chat' | 'journal' | 'alerts'; n: number } | null;
  onClose?: () => void;
}

type PanelView = 'chat' | 'journal' | 'alerts' | 'settings';
const TABS: { id: Exclude<PanelView, 'settings'>; label: string }[] = [
  { id: 'chat', label: tr('Чат') },
  { id: 'journal', label: tr('Журнал') },
  { id: 'alerts', label: tr('Алерты') },
];

/** Delay between a tag appearing in the typed text and its action, so the eye follows the words. */
const COMMAND_DELAY_MS = 300;
const HISTORY_MESSAGES = 8;
/** Receipt key of the automatic board wipe before a reply's first drawing. */
const AUTO_CLEAR_KEY = 'auto-clear';
/** The whole reply types out in about this long, however long it is. */
const TYPING_TOTAL_MS = 1800;
const TYPING_TICK_MS = 16;
const COMPOSER_MAX_PX = 120;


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
const IconTrash = () => (
  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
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

/** Trend and volatility in one line; the levels come from the board. */
function marketRead(a: ChartAnalysisResult): string {
  return `РЫНОК: тренд ${a.trend.direction}, сила ${a.trend.strength}%, волатильность ${a.volatility.regime}, ATR ${a.volatility.atrPercent.toFixed(2)}%`;
}

const AnimatedTyping: React.FC<{ text: string; onComplete?: () => void; onCommand?: (cmd: ParsedCommand) => void }> = ({ text, onComplete, onCommand }) => {
  const [displayed, setDisplayed] = useState('');
  const indexRef = useRef(0);
  const seen = useRef(new Set<string>());

  useEffect(() => { setDisplayed(''); indexRef.current = 0; seen.current = new Set(); }, [text]);
  useEffect(() => {
    if (indexRef.current >= text.length) { onComplete?.(); return; }
    const charsPerTick = Math.max(1, Math.ceil(text.length / (TYPING_TOTAL_MS / TYPING_TICK_MS)));
    const timer = setInterval(() => {
      indexRef.current = Math.min(text.length, indexRef.current + charsPerTick);
      const current = text.slice(0, indexRef.current);
      // Whole words only: each one rises into place, so half a word must never be shown.
      const isWhole = indexRef.current >= text.length;
      setDisplayed(isWhole ? current : current.slice(0, current.lastIndexOf(' ') + 1));
      if (onCommand) {
        for (const parsed of parseCommands(current)) {
          if (seen.current.has(parsed.key)) continue;
          seen.current.add(parsed.key);
          setTimeout(() => onCommand(parsed), COMMAND_DELAY_MS);
        }
      }
      if (indexRef.current >= text.length) { clearInterval(timer); onComplete?.(); }
    }, TYPING_TICK_MS);
    return () => clearInterval(timer);
  }, [text, onComplete, onCommand]);

  return (
    <div>
      <RichText text={stripCommands(displayed)} isRevealing />
      {indexRef.current < text.length && <span className="tb-caret" aria-hidden="true" />}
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
  const [activeSection, setActiveSection] = useState<'providers' | 'memory' | 'library' | 'preferences'>('providers');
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
    { id: 'memory' as const, label: tr('Память') },
    { id: 'library' as const, label: 'Knowledge' },
    { id: 'preferences' as const, label: 'Settings' },
  ];

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-shrink-0 px-3 py-2 border-b border-white/[0.06] flex items-center gap-2 bg-white/[0.02]">
        <button onClick={onBack} className="w-7 h-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/80 transition-colors"><IconBack /></button>
        <span className="text-xs font-semibold text-white/80">{tr('Настройки')}</span>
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
                          onChange={(e) => store.setProvider(pid, { baseUrl: e.target.value, enabled: true })} placeholder={tr('Ссылка')}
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
        {activeSection === 'memory' && <MemoryPanel />}

        {activeSection === 'library' && (
          <>
            {/* Hidden file input */}
            <input ref={fileInputRef} type="file" accept=".json,.csv,.txt,.md" className="hidden" onChange={(e) => handleFileUpload(e, expandedLib || undefined)} />

            {/* Stats + Actions Bar */}
            <div className="flex items-center justify-between">
              <div className="text-[9px] text-white/25">{store.libraries.length} libraries · {totalEntries} entries · {totalWords.toLocaleString()} words</div>
              <div className="flex items-center gap-1">
                <button onClick={() => setImportJsonMode(true)} className="px-1.5 py-0.5 rounded text-[8px] text-white/25 hover:text-white/60 hover:bg-white/5 transition-colors" title={tr('Импорт библиотеки из JSON')}>
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                </button>
                <button onClick={() => setIsAddingLib(true)} className="px-2 py-1 rounded-md bg-white/10 text-white/60 text-[9px] font-medium hover:bg-white/15 transition-colors">+ New</button>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <svg className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
              <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder={tr('Поиск по записям')}
                className="w-full bg-black/20 border border-white/[0.06] rounded-lg pl-7 pr-3 py-1.5 text-[10px] text-white/70 placeholder:text-white/15 focus:outline-none focus:border-white/15" />
              {searchQuery && <button onClick={() => setSearchQuery('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50 text-[10px]">×</button>}
            </div>

            {/* Import JSON Modal */}
            {importJsonMode && (
              <div className="rounded-xl border border-white/15 bg-white/[0.03] backdrop-blur-sm p-3 space-y-2">
                <div className="text-[10px] font-medium text-white/60">{tr('Импорт библиотеки из JSON')}</div>
                <textarea value={importJsonText} onChange={e => setImportJsonText(e.target.value)} placeholder='{"name": "My Library", "entries": [{"title": "...", "content": "..."}]}' rows={6}
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[9px] text-white/70 placeholder:text-white/15 focus:outline-none focus:border-white/20 resize-none font-mono" />
                <div className="flex gap-1.5">
                  <button onClick={handleImportJson} disabled={!importJsonText.trim()} className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[9px] font-medium disabled:opacity-30">{tr('Импорт')}</button>
                  <button onClick={() => fileInputRef.current?.click()} className="flex-1 py-1.5 rounded-lg bg-white/[0.08] text-white/50 text-[9px] flex items-center justify-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                    Upload File
                  </button>
                  <button onClick={() => { setImportJsonMode(false); setImportJsonText(''); }} className="px-3 py-1.5 rounded-lg bg-white/[0.06] text-white/40 text-[9px]">{tr('Отмена')}</button>
                </div>
                <div className="text-[8px] text-white/15">{tr('Форматы: JSON, CSV (title,content), TXT, Markdown')}</div>
              </div>
            )}

            {/* New Library Form */}
            {isAddingLib && (
              <div className="rounded-xl border border-white/15 bg-white/[0.03] backdrop-blur-sm p-3 space-y-2">
                <input value={newLibName} onChange={e => setNewLibName(e.target.value)} placeholder={tr('Название библиотеки')} autoFocus
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 placeholder:text-white/20 focus:outline-none focus:border-white/20" />
                <input value={newLibDesc} onChange={e => setNewLibDesc(e.target.value)} placeholder={tr('Описание')}
                  className="w-full bg-black/30 border border-white/[0.08] rounded-lg px-3 py-1.5 text-[10px] text-white/80 placeholder:text-white/20 focus:outline-none focus:border-white/20" />
                <div className="flex gap-2">
                  <button onClick={handleAddLibrary} className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[10px] font-medium">{tr('Создать')}</button>
                  <button onClick={() => setIsAddingLib(false)} className="flex-1 py-1.5 rounded-lg bg-white/[0.06] text-white/50 text-[10px]">{tr('Отмена')}</button>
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
                  <div className="w-7 h-7 rounded-lg bg-white/[0.06] flex items-center justify-center text-[9px] font-semibold text-white/40 flex-shrink-0">{lib.icon}</div>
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
                      <button onClick={() => setImportMode(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">{tr('Вставить')}</button>
                      <button onClick={() => fileInputRef.current?.click()} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">{tr('Загрузить')}</button>
                      <button onClick={() => handleExportLibrary(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/30 hover:text-white/70 hover:bg-white/5 transition-colors">{tr('Экспорт')}</button>
                      <div className="flex-1" />
                      {!['smc', 'ict', 'risk', 'indicators'].includes(lib.id) && (
                        <button onClick={() => store.deleteLibrary(lib.id)} className="px-2 py-1 rounded text-[8px] text-white/15 hover:text-red-400/70 hover:bg-red-500/5 transition-colors">{tr('Удалить')}</button>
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
                            <option value="strategy">{tr('Стратегия')}</option><option value="indicator">{tr('Индикатор')}</option>
                            <option value="pattern">{tr('Паттерн')}</option><option value="risk">{tr('Риск')}</option>
                            <option value="general">{tr('Общее')}</option><option value="textbook">{tr('Учебник')}</option>
                            <option value="transcript">{tr('Транскрипт')}</option><option value="custom-strategy">{tr('Своя стратегия')}</option>
                          </select>
                          <div className="flex gap-1">
                            <button onClick={handleSaveEdit} className="flex-1 py-1 rounded bg-white text-[#0a0a0c] text-[9px] font-medium">{tr('Сохранить')}</button>
                            <button onClick={() => setEditingEntry(null)} className="flex-1 py-1 rounded bg-white/[0.06] text-white/40 text-[9px]">{tr('Отмена')}</button>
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
                      <div className="text-center py-4 text-[9px] text-white/15">{tr('Записей пока нет, добавь текст выше')}</div>
                    )}
                    {entries.length === 0 && searchQuery && (
                      <div className="text-center py-2 text-[9px] text-white/15">{tr('В библиотеке ничего не нашлось')}</div>
                    )}

                    {/* Bulk import mode */}
                    {importMode === lib.id && (
                      <div className="bg-black/20 rounded-lg p-2 space-y-1.5 border border-white/10">
                        <div className="text-[9px] font-medium text-white/50">{tr('Вставь учебник, транскрипт или любой текст')}</div>
                        <textarea value={bulkText} onChange={e => setBulkText(e.target.value)} placeholder={tr('Вставь текст. Пустая строка между абзацами делит его на записи')} rows={8}
                          className="w-full bg-black/40 border border-white/[0.08] rounded-lg px-2 py-1.5 text-[9px] text-white/70 focus:outline-none focus:border-white/20 resize-y font-mono" />
                        <div className="text-[8px] text-white/20">{bulkText.trim() ? `${bulkText.trim().split(/\s+/).length} words · ~${bulkText.split(/\n{2,}/).filter(s => s.trim().length > 20).length || 1} entries` : 'Textbooks, YouTube transcripts, notes, strategies'}</div>
                        <div className="flex gap-1">
                          <button onClick={() => handleBulkImport(lib.id)} disabled={!bulkText.trim()}
                            className="flex-1 py-1.5 rounded-lg bg-white text-[#0a0a0c] text-[9px] font-medium disabled:opacity-30">{tr('Импорт')}</button>
                          <button onClick={() => { setImportMode(null); setBulkText(''); }} className="flex-1 py-1.5 rounded-lg bg-white/[0.06] text-white/40 text-[9px]">{tr('Отмена')}</button>
                        </div>
                      </div>
                    )}

                    {/* Add entry form */}
                    {isAddingEntry === lib.id && (
                      <div className="bg-black/20 rounded-lg p-2 space-y-1.5 border border-white/10">
                        <input value={newEntryTitle} onChange={e => setNewEntryTitle(e.target.value)} placeholder={tr('Название')} autoFocus
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/80 focus:outline-none focus:border-white/20" />
                        <textarea value={newEntryContent} onChange={e => setNewEntryContent(e.target.value)} placeholder={tr('Текст записи')} rows={4}
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70 focus:outline-none focus:border-white/20 resize-y" />
                        <select value={newEntryCategory} onChange={e => setNewEntryCategory(e.target.value as any)}
                          className="w-full bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[9px] text-white/70">
                          <option value="strategy">{tr('Стратегия')}</option><option value="indicator">{tr('Индикатор')}</option>
                          <option value="pattern">{tr('Паттерн')}</option><option value="risk">{tr('Риск')}</option>
                          <option value="general">{tr('Общее')}</option><option value="textbook">{tr('Учебник')}</option>
                          <option value="transcript">{tr('Транскрипт')}</option><option value="custom-strategy">{tr('Своя стратегия')}</option>
                        </select>
                        <div className="flex gap-1">
                          <button onClick={() => handleAddEntry(lib.id)} className="flex-1 py-1 rounded bg-white text-[#0a0a0c] text-[9px] font-medium">{tr('Добавить')}</button>
                          <button onClick={() => setIsAddingEntry(null)} className="flex-1 py-1 rounded bg-white/[0.06] text-white/40 text-[9px]">{tr('Отмена')}</button>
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
              <div className="text-[10px] font-semibold text-white/70 mb-1">{tr('Поведение ИИ')}</div>
              <SettingToggle label="Include chart data in prompts" value={store.useChartContext} onChange={store.setUseChartContext} />
              <SettingToggle label="Use knowledge libraries" value={store.useLibraryContext} onChange={store.setUseLibraryContext} />
              <SettingToggle label="Auto-draw on chart" value={store.autoDrawOnChart} onChange={store.setAutoDrawOnChart} />
              <SettingToggle label="Animate chart drawings" value={store.animateDrawings} onChange={store.setAnimateDrawings} />
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] text-white/40">{tr('Температура')}</span>
                <span className="text-[10px] font-mono text-white/25">{store.temperature.toFixed(1)}</span>
              </div>
              <input type="range" min="0" max="1" step="0.1" value={store.temperature}
                onChange={e => store.setTemperature(parseFloat(e.target.value))}
                className="w-full h-1 rounded-full appearance-none bg-white/[0.06] accent-white" />
              <div className="flex justify-between mt-1"><span className="text-[8px] text-white/15">{tr('Точнее')}</span><span className="text-[8px] text-white/15">{tr('Свободнее')}</span></div>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-sm p-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10px] text-white/40">{tr('Длина ответа')}</span>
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
// MAIN COMPONENT
// ============================================================================

const UltimateAIPanel: React.FC<UltimateAIPanelProps> = ({
  isVisible, currentSymbol, currentTimeframe, currentPrice, chartData, hostRef, queuedPrompt, onPromptTaken, wantedView, onClose,
}) => {
  const [view, setView] = useState<PanelView>('chat');
  useEffect(() => { if (wantedView) setView(wantedView.view); }, [wantedView]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  /** Reply still being typed out; its commands are firing as the text appears. */
  const [typingId, setTypingId] = useState<string | null>(null);
  /** "messageId|tag" pairs already started, so a remount never runs a command twice. */
  const startedCommands = useRef(new Set<string>());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Track which messages have completed animation — never re-animate them
  const animatedMessageIds = useRef(new Set<string>());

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
  const messages = (activeChat?.messages || []) as AIChatMessage[];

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

  // The updater always gets the messages as they are in the store right now. Using the render-time
  // list here made the AI reply overwrite the user's own message that was added a moment before.
  const setMessages = useCallback((updater: AIChatMessage[] | ((prev: AIChatMessage[]) => AIChatMessage[])) => {
    if (!activeChatId) return;
    useAIStore.setState(s => ({
      chatHistory: s.chatHistory.map(c => {
        if (c.id !== activeChatId) return c;
        const next = typeof updater === 'function' ? updater(c.messages as AIChatMessage[]) : updater;
        return { ...c, messages: next, updatedAt: Date.now() };
      }),
    }));
  }, [activeChatId]);

  const activeModel = getActiveModel();
  const usesOwnKey = activeProviderId !== 'local' && Boolean(useAIStore.getState().providers.find(p => p.provider === activeProviderId)?.apiKey);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);


  const runAgentCommand = useCallback(async (messageId: string, parsed: ParsedCommand) => {
    const startedKey = `${messageId}|${parsed.key}`;
    if (startedCommands.current.has(startedKey)) return;
    startedCommands.current.add(startedKey);
    // A fresh breakdown starts on a clean board: wipe the previous reply's drawings once, undoable.
    const clearKey = `${messageId}|${AUTO_CLEAR_KEY}`;
    if (isDrawCommand(parsed.command) && !startedCommands.current.has(clearKey)) {
      startedCommands.current.add(clearKey);
      const cleared = await runCommand(AUTO_CLEAR_KEY, { type: 'CLEAR_AI', isKeepingMine: true }, hostRef.current);
      if (cleared.ok) updateMessage(messageId, (m) => ({ ...m, receipts: [...(m.receipts ?? []), cleared] }));
    }
    const receipt = await runCommand(parsed.key, parsed.command, hostRef.current);
    updateMessage(messageId, (m) => ({ ...m, receipts: [...(m.receipts ?? []).filter((r) => r.key !== receipt.key), receipt] }));
  }, [hostRef]);

  const undoAgentReceipt = useCallback(async (messageId: string, receipt: Receipt) => {
    if (!receipt.undo) return;
    const isUndone = await undoReceipt(receipt.undo, hostRef.current);
    if (!isUndone) return;
    updateMessage(messageId, (m) => ({
      ...m, receipts: (m.receipts ?? []).map((r) => (r.key === receipt.key ? { ...r, undone: true } : r)),
    }));
  }, [hostRef]);

  /** A question waiting for another chart to load: "switch to gold and break it down". */
  const followUp = useRef<{ question: string; from: string; hasLeft: boolean } | null>(null);

  const handleSend = useCallback(async (text?: string, isFollowUp = false) => {
    const messageText = text || input.trim();
    if (!messageText || isProcessing) return;
    sfx.play('send');
    setInput('');
    setIsProcessing(true);

    const userMsg: AIChatMessage = { id: crypto.randomUUID(), role: 'user', content: messageText, timestamp: Date.now() };
    if (!isFollowUp) setMessages(prev => [...prev, userMsg]);

    try {
      let analysis: ChartAnalysisResult | null = null;
      if (useChartContext && chartData?.length > 10) analysis = analyzeChart(chartData);

      const host = hostRef.current;
      const systemPrompt = buildAgentPrompt({
        symbol: currentSymbol,
        timeframe: currentTimeframe,
        price: currentPrice,
        drawings: host.drawingsOf(currentSymbol),
        indicatorsOn: host.indicatorsOn(),
        chartAnalysis: analysis ? [marketRead(analysis), boardContext(chartData, analysis.trend.direction)].filter(Boolean).join('\n\n') : undefined,
        library: useLibraryContext ? getEnabledLibraryContext() : undefined,
      });

      const aiContext: AIContext = {
        symbol: currentSymbol, timeframe: currentTimeframe, currentPrice,
        candles: chartData?.slice(-100),
      };

      const aiMessages: AIMessage[] = [{ role: 'system', content: asksForAlert(messageText) ? `${systemPrompt}\n\nЧЕЛОВЕК ПРОСИТ АЛЕРТ: поставь его тегом [ALERT:...], не отказывай.` : systemPrompt }];
      for (const msg of messages.slice(-HISTORY_MESSAGES)) aiMessages.push({ role: msg.role as 'user' | 'assistant', content: msg.content });
      aiMessages.push({ role: 'user', content: isFollowUp ? `${messageText}\n(Нужный график уже открыт. Не переключай его, сделай остальное.)` : messageText });

      const providerSetup = useAIStore.getState().providers.find(p => p.provider === activeProviderId);
      if (activeProviderId !== 'local' && providerSetup?.apiKey) {
        aiService.configure(activeProviderId, {
          apiKey: providerSetup.apiKey,
          model: activeModel?.model || providerSetup.model,
          enabled: true,
          temperature,
          maxTokens,
          ...(providerSetup.baseUrl ? { baseUrl: providerSetup.baseUrl } : {}),
        });
        aiService.setActiveProvider(activeProviderId);
      } else {
        aiService.setActiveProvider('cloud');
      }

      let response = await aiService.chat(aiMessages, aiContext, false, buildPersonalContext());
      const problem = response.provider === 'local' ? null : directionProblem(response.text, currentPrice);
      if (problem) {
        // Free models sometimes write "falls" over an arrow that goes up. One more try, then the site's own words.
        const retry: AIMessage[] = [...aiMessages, { role: 'assistant', content: response.text }, { role: 'user', content: correctionRequest(problem) }];
        const second = await aiService.chat(retry, aiContext, false, buildPersonalContext());
        const isFixed = second.provider !== 'local' && !directionProblem(second.text, currentPrice);
        response = isFixed ? second : { ...response, text: boardReply(chartData, analysis?.trend.direction ?? 'ranging') ?? response.text };
      }

      // The built-in analyzer draws exactly what the backtest measured; only the model's hand is corrected.
      const drawn = response.provider === 'local' || !chartData?.length ? mendTags(response.text) : tidyBoard(mendTags(response.text), chartData, analysis?.trend.direction, messageText);
      const settled = settleAlerts(isFollowUp ? dropSwitches(drawn) : drawn, messageText, currentPrice);
      const isSwitching = !isFollowUp && needsFollowUp(settled, messageText);
      const obeyed = obey(settled, messageText, { candles: chartData ?? [], trend: analysis?.trend.direction ?? 'ranging', price: currentPrice });
      response = { ...response, text: isSwitching ? onlySwitch(obeyed, tr('Открываю, сейчас разберу.')) : obeyed };
      followUp.current = isSwitching ? { question: messageText, from: `${currentSymbol}|${currentTimeframe}`, hasLeft: false } : null;

      const lessonSteps = parseLesson(stripEmoji(response.text));
      const assistantMsg: AIChatMessage = {
        id: crypto.randomUUID(), role: 'assistant', content: stripEmoji(response.text), timestamp: Date.now(),
        provider: response.provider, model: response.model, latency: response.latency,
        receipts: [],
        analysisData: analysis ? { type: 'full', confidence: analysis.confidence, summary: analysis.summary, details: { trend: analysis.trend, signals: analysis.signals } } : null,
      };
      if (lessonSteps) {
        // A lesson plays on the chart step by step; the chat shows its text at once.
        animatedMessageIds.current.add(assistantMsg.id);
        setMessages(prev => [...prev, assistantMsg]);
        await clearBoardForLesson(assistantMsg.id, hostRef.current);
        useLesson.getState().start(assistantMsg.id, lessonSteps);
      } else {
        setTypingId(assistantMsg.id);
        setMessages(prev => [...prev, assistantMsg]);
      }
    } catch (error) {
      console.error('AI request failed', error);
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: tr('Ошибка: {0}. Проверь ключ в настройках или переключись на встроенный анализатор.', error instanceof Error ? error.message : tr('ответ не пришёл')),
        timestamp: Date.now(),
      }]);
    } finally { setIsProcessing(false); sfx.play('aiDone'); }
  }, [input, isProcessing, messages, activeProviderId, activeModelId, currentSymbol, currentTimeframe, currentPrice, chartData, useChartContext, useLibraryContext, temperature, maxTokens, hostRef, getEnabledLibraryContext, activeModel]);

  // The chart she switched to has loaded: do the rest of what was asked, on it.
  useEffect(() => {
    const waiting = followUp.current;
    if (!waiting || `${currentSymbol}|${currentTimeframe}` === waiting.from) return;
    if (!chartData.length) { waiting.hasLeft = true; return; }
    if (!waiting.hasLeft || isProcessing || typingId) return;
    followUp.current = null;
    void handleSend(waiting.question, true);
  }, [chartData, currentSymbol, currentTimeframe, isProcessing, typingId, handleSend]);

  useEffect(() => {
    if (!queuedPrompt || isProcessing || !activeChatId) return;
    onPromptTaken?.();
    setView('chat');
    void handleSend(queuedPrompt);
  }, [queuedPrompt, isProcessing, activeChatId, handleSend, onPromptTaken]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }, [handleSend]);

  const activeAlertCount = useAlerts((st) => st.alerts.filter((a) => a.isActive).length);
  const lessonMessageId = useLesson((st) => st.messageId);
  // Recomputed per new candle, not per tick: the strip should not flicker with every trade.
  const lastCandleTime = chartData[chartData.length - 1]?.time;
  const marketAnalysis = useMemo(
    () => (chartData.length > 10 ? analyzeChart(chartData) : null),
    [chartData.length, lastCandleTime], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  // Grow the composer with its text. A hidden panel measures 0, so wait until it is on screen.
  useEffect(() => {
    const el = inputRef.current;
    if (view !== 'chat' || !isVisible || !el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_PX)}px`;
  }, [input, view, isVisible]);

  const clearChat = () => {
    setMessages([]);
    setTypingId(null);
    animatedMessageIds.current = new Set();
    if (activeChatId) aiStore.clearChat(activeChatId);
  };

  return (
    <div inert={!isVisible} className={`tb-teacher ${isVisible ? 'is-open' : ''} absolute inset-y-0 left-0 z-50 flex w-full flex-col overflow-hidden bg-[var(--bg-primary)] sm:w-[400px]`}
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      <header className="flex-shrink-0 flex items-center justify-between gap-3 px-4 pt-3">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-white">{tr('Лилит')}</div>
          <button type="button" onClick={() => setView('settings')} className="block max-w-full truncate text-[12px] text-white/40 hover:text-white/75">
            {usesOwnKey ? activeModel?.name : tr('учит, проверяет входы, разбирает сделки')}
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setView(view === 'settings' ? 'chat' : 'settings')} aria-label={tr('Настройки ИИ')}
            className={`w-8 h-8 rounded-lg flex items-center justify-center ${view === 'settings' ? 'bg-white/10 text-white' : 'text-white/40 hover:bg-white/[0.06] hover:text-white'}`}>
            <IconSettings />
          </button>
          {onClose && (
            <button type="button" onClick={onClose} aria-label={tr('Закрыть панель')} className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:bg-white/[0.06] hover:text-white"><IconClose /></button>
          )}
        </div>
      </header>

      <nav role="tablist" aria-label={tr('Разделы ИИ')} className="flex-shrink-0 flex gap-5 px-4 mt-2 border-b border-white/[0.06]">
        {TABS.map((tab) => {
          const isActive = view === tab.id;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={isActive} onClick={() => setView(tab.id)}
              className={`relative py-2.5 text-[13px] ${isActive ? 'text-white' : 'text-white/45 hover:text-white/80'}`}>
              {tab.label}
              {tab.id === 'alerts' && activeAlertCount > 0 && <span className="ml-1 text-[11px] text-white/35 tabular-nums">{activeAlertCount}</span>}
              {isActive && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-[var(--tb-accent)]" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>

      {view === 'settings' && <SettingsPanel onBack={() => setView('chat')} />}
      {view === 'journal' && (
        <JournalView symbol={currentSymbol} timeframe={currentTimeframe} price={currentPrice}
          onAsk={(prompt) => { setView('chat'); void handleSend(prompt); }} />
      )}
      {view === 'alerts' && <AlertsView symbol={currentSymbol} price={currentPrice} />}

      {view === 'chat' && (
        <>
          <MarketStrip symbol={currentSymbol} timeframe={currentTimeframe} price={currentPrice} analysis={marketAnalysis} />

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 scrollbar-thin" aria-live="polite">
            {messages.length === 0 && (
              <div className="pt-2">
                <p className="font-['Caveat'] text-[26px] leading-[1.2] text-[var(--chalk)]">
                  {tr('Пиши как есть. «Научи», «устрой экзамен», «хочу войти в лонг», «разбери мою сделку».')}
                </p>
                <p className="mt-4 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {tr('Сама пойму и сама нарисую на графике. Любое моё действие можно отменить.')}
                </p>
              </div>
            )}

            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.08] px-3.5 py-2 text-[13px] leading-relaxed text-white/90 whitespace-pre-wrap">{msg.content}</div>
                  </div>
                );
              }
              const isTyping = msg.id === typingId;
              const receipts = msg.receipts ?? [];
              const pending = isTyping || !msg.receipts || msg.id === lessonMessageId ? [] : parseCommands(msg.content).filter(
                (p) => !receipts.some((r) => r.key === p.key) && !startedCommands.current.has(`${msg.id}|${p.key}`),
              );
              return (
                <article key={msg.id} className="text-[13px] leading-relaxed text-white/80">
                  {/* Only the reply being typed right now runs its commands: replaying an old one on reload wiped the board. */}
                  {!isTyping || animatedMessageIds.current.has(msg.id) ? (
                    <RichText text={stripEmoji(stripCommands(msg.content))} />
                  ) : (
                    <AnimatedTyping text={stripEmoji(msg.content)}
                      onCommand={autoDrawOnChart && msg.receipts ? (parsed) => void runAgentCommand(msg.id, parsed) : undefined}
                      onComplete={() => { animatedMessageIds.current.add(msg.id); setTypingId((id) => (id === msg.id ? null : id)); }} />
                  )}
                  {msg.provider === 'cloud' && msg.model && !isTyping && (
                    <p className="mt-1.5 text-[9px] text-white/30" title={tr('Модель, которая ответила')}>{tr('Лилит · ')}{msg.model}</p>
                  )}
                  {msg.receipts && (
                    <ReceiptList receipts={receipts} pending={pending}
                      onUndo={(r) => void undoAgentReceipt(msg.id, r)}
                      onRun={(p) => void runAgentCommand(msg.id, p)} />
                  )}
                  {msg.id === lastAssistantId && !isTyping && !isProcessing && msg.receipts && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {followUps(receipts, currentTimeframe).map((q) => (
                        <button key={q} type="button" data-sfx="none" onClick={() => handleSend(q)}
                          className="rounded-full border border-white/[0.1] px-3 py-1 text-[12px] text-white/60 hover:border-white/30 hover:text-white">
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}

            {isProcessing && (
              <div aria-label={tr('ИИ думает')} className="py-1"><span className="tb-thinking" aria-hidden="true" /></div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form className="flex-shrink-0 border-t border-white/[0.06] px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]"
            onSubmit={(e) => { e.preventDefault(); void handleSend(); }}>
            <div className="flex items-end gap-2 rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 focus-within:border-white/25">
              <textarea ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} rows={1}
                aria-label={tr('Сообщение ИИ')} placeholder={tr('Спроси про {0} или скажи, что сделать', currentSymbol)}
                className="flex-1 resize-none bg-transparent py-1 text-[13px] leading-relaxed text-white/90 placeholder:text-white/30 focus:outline-none" />
              <button type="submit" data-sfx="none" disabled={!input.trim() || isProcessing} aria-label={tr('Отправить')}
                className="mb-0.5 h-8 w-8 flex-shrink-0 rounded-lg bg-white text-black flex items-center justify-center disabled:opacity-20">
                <IconSend />
              </button>
            </div>
            <div className="mt-2 flex items-center justify-end px-1 text-[12px] text-white/35">
              {messages.length > 0 && <button type="button" onClick={clearChat} className="hover:text-white/80">{tr('Новый разговор')}</button>}
            </div>
          </form>
        </>
      )}

      <style>{`
        /* She slides over the chart, so the candles never move; a chalk stroke runs down her edge. */
        .tb-teacher { transform: translateX(-100%); visibility: hidden; transition: transform 220ms cubic-bezier(0.4, 0, 1, 1), visibility 0s 220ms; }
        .tb-teacher.is-open { transform: none; visibility: visible; box-shadow: 24px 0 64px rgba(0, 0, 0, 0.6); transition: transform 440ms var(--tb-ease); }
        .tb-teacher::after { content: ''; position: absolute; top: 0; bottom: 0; right: 0; width: 1px; background: var(--chalk); opacity: 0.22; transform: scaleY(0); transform-origin: top; pointer-events: none; }
        .tb-teacher.is-open::after { transform: none; transition: transform 700ms var(--tb-ease) 160ms; }
        .tb-teacher.is-open > * { animation: tb-teacher-in 380ms var(--tb-ease) both; animation-delay: calc(120ms + var(--i, 0) * 55ms); }
        .tb-teacher > :nth-child(2) { --i: 1; } .tb-teacher > :nth-child(3) { --i: 2; } .tb-teacher > :nth-child(4) { --i: 3; } .tb-teacher > :nth-child(5) { --i: 4; }
        @keyframes tb-teacher-in { from { opacity: 0; transform: translateX(-20px); } }
        .tb-word { display: inline-block; animation: tb-word 320ms var(--tb-ease) both; }
        @keyframes tb-word { from { opacity: 0; transform: translateY(7px); } }
        .tb-caret { display: inline-block; width: 6px; height: 14px; margin-left: 2px; vertical-align: -2px; border-radius: 1px; background: var(--tb-accent); animation: tb-caret 1s steps(2) infinite; }
        @keyframes tb-caret { 50% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .tb-caret, .tb-word, .tb-teacher.is-open > * { animation: none; } .tb-teacher, .tb-teacher.is-open, .tb-teacher.is-open::after { transition: none; } }
        .scrollbar-thin::-webkit-scrollbar { width: 3px; }
        .scrollbar-thin::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 4px; }
      `}</style>
    </div>
  );
};

export default UltimateAIPanel;
