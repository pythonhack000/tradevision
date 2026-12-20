
import { LOCALE, tr } from './utils/i18n';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { FirstVisit } from './components/FirstVisit';
import Sidebar from './components/Sidebar';
import SettingsPanel from './components/SettingsPanel';
import TopBar from './components/TopBar';
import DrawingToolbar from './components/DrawingToolbar';
import Chart from './components/Chart';
import UltimateAIPanel from './components/UltimateAIPanel';
import Toast from './components/Toast';
import SymbolSearch from './components/SymbolSearch';
import ConnectionStatusIndicator from './components/ConnectionStatus';
import { MobileDrawingToolbar } from './components/MobileChartControls';
import { ChartSkeleton } from './components/LoadingSkeleton';
import { ChartMode, Timeframe, DrawingTool, CandleData, DrawingObject, ChartType, Indicator, ChartIndicatorSettings } from './types';
import { fetchHistoricalData, fetchOlderHistory, subscribeToLiveTicker, getSecondsInTimeframe, DataSource } from './services/dataService';
import { mergeOlder } from './services/history';
import { cutCandles, snapToCandle, useReplay } from './agent/replay';
import { useAIStore } from './store/aiStore';
import { isAiDrawing } from './agent/drawings';
import { STUDENT_HORIZON_BARS } from './agent/scoreboard';
import { ReplayBar } from './agent/components/ReplayBar';
import { clearIndicatorCaches } from './utils/indicators';
import { exportChartWithMetadata } from './utils/chartExport';
import FloatingDrawingToolbar, { DEFAULT_FAVORITES, FavoriteDrawingTool } from './components/FloatingDrawingToolbar';
import { useHaptics } from './hooks/useHaptics';
import { loadNews } from './services/news';
import { CapitalView } from './portfolio/components/CapitalView';
import { GraduationCap, Wallet, Newspaper, Radar } from './components/Icons';
import { NewsView } from './components/news/NewsView';
import { SignalsView } from './signals/components/SignalsView';
import { SIGNAL_DRAWING_PREFIX, signalDrawing, signalTimeframe } from './signals/onChart';
import type { GradedCall } from './signals/check';
import { sfx, type SfxEvent } from './portfolio/sound/sfx';
import type { AgentHost } from './agent/executor';
import type { AgentIndicator, SitePlace } from './agent/commands';
import { useAlerts, type AgentAlert } from './agent/alerts';
import { useAlertWatcher } from './agent/useAlertWatcher';
import { usePositionWatcher } from './portfolio/trading/usePositionWatcher';
import { startCloudSync } from './agent/cloudAlerts';
import { startPositionSync } from './portfolio/trading/positionSync';
import { startJournalSync } from './agent/memorySync';
import { formatPrice } from './agent/format';
import { useBriefing } from './agent/useBriefing';
import { briefingText } from './agent/briefing';
import { BriefingCard } from './agent/components/BriefingCard';
import { LessonOverlay } from './agent/components/LessonOverlay';
import { useLesson } from './agent/lesson';
import { usePortfolio } from './portfolio/store';
import { AnimatePresence } from 'motion/react';

/** Matches Tailwind's `sm` breakpoint: below it the AI panel is full screen. */
const MOBILE_MAX_PX = 640;
const NEWS_PRELOAD_MS = 2500;
/** How far back a replay begins. */
const REPLAY_START_BARS = 60;
const WALLET_REFRESH_MS = 2 * 60 * 1000;
/** The student's replay target line; removed when the replay ends. */
const STUDENT_DRAWING_PREFIX = 'student_';
/** Drawings hit localStorage this long after the last change, not on every drag frame. */
const DRAWINGS_SAVE_DELAY_MS = 300;
const LINE_INDICATORS: readonly AgentIndicator[] = ['SMA', 'EMA', 'RSI'];
const LINE_DEFAULTS: Record<'SMA' | 'EMA' | 'RSI', { period: number; color: string }> = {
    SMA: { period: 20, color: '#E5E5E5' }, EMA: { period: 50, color: '#8A8A8A' }, RSI: { period: 14, color: '#B5B5B5' },
};
const OVERLAY_KEY = { VWAP: 'vwap', BOLLINGER: 'bollinger', VOLUMEPROFILE: 'volumeProfile' } as const;

function notifyInBackground(title: string, body: string) {
    try {
        if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(title, { body });
    } catch (error) {
        console.warn('System notification failed', error);
    }
}

const App: React.FC = () => {
    const haptics = useHaptics();

    // App State
    const [mode, setModeState] = useState<ChartMode>(() => (new URLSearchParams(window.location.search).get('view') === 'signals' ? 'signals' : 'standard'));
    /** What lies under Lilith's panel: she can talk over the capital and the news too. */
    const [behind, setBehind] = useState<ChartMode>('standard');
    const section = mode === 'ai' ? behind : mode;
    const modeRef = useRef(mode);
    modeRef.current = mode;
    const setMode = useCallback((next: ChartMode | ((current: ChartMode) => ChartMode)) => {
        const current = modeRef.current;
        const target = typeof next === 'function' ? next(current) : next;
        if (target === 'ai' && current !== 'ai') setBehind(current);
        modeRef.current = target;
        setModeState(target);
    }, []);
    // "?s=ETHUSD" opens a symbol directly (the Telegram alert button links here).
    const [symbol, setSymbol] = useState(() => {
        const fromUrl = new URLSearchParams(window.location.search).get('s')?.toUpperCase() ?? '';
        return /^[A-Z0-9]{3,15}$/.test(fromUrl) ? fromUrl : 'BTCUSD';
    });
    const [timeframe, setTimeframe] = useState<Timeframe>('1D');
    const [chartType, setChartType] = useState<ChartType>('Candlestick');

    // Data State
    const [fullData, setFullData] = useState<CandleData[]>([]);
    const [liveData, setLiveData] = useState<CandleData[]>([]);
    /** Which symbol and timeframe `fullData` belongs to. */
    const [loadedKey, setLoadedKey] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [dataSource, setDataSource] = useState<DataSource | null>(null);

    // Persistence Refs
    const drawingsMap = useRef<Record<string, DrawingObject[]>>({});
    const chartContainerRef = useRef<HTMLDivElement>(null);

    // Tools State
    const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
    const [drawings, setDrawings] = useState<DrawingObject[]>([]);

    // Indicators State
    const [indicators, setIndicators] = useState<Indicator[]>([
        { id: '1', type: 'SMA', period: 20, color: '#E5E5E5', active: false },
        { id: '2', type: 'EMA', period: 50, color: '#8A8A8A', active: false },
        { id: '3', type: 'RSI', period: 14, color: '#B5B5B5', active: false },
    ]);

    // Chart Indicator Settings (Volume Profile, VWAP, etc.)
    const [chartIndicatorSettings, setChartIndicatorSettings] = useState<ChartIndicatorSettings>({
        volumeProfile: { enabled: false, rowCount: 24, valueAreaPercent: 70, pocColor: '#FFD700', valueAreaColor: '#3B82F6', volumeColor: '#6B7280' },
        vwap: { enabled: false, color: '#8B5CF6' },
        bollinger: { enabled: false, period: 20, stdDev: 2, color: '#10B981' },
        volume: { enabled: true, upColor: '#FFFFFF', downColor: '#FFFFFF' },
    });

    const [timeLeft, setTimeLeft] = useState<string>("00:00");
    const [toast, setToast] = useState<{ message: string; type: 'alert' | 'success' | 'info'; sound?: SfxEvent | null; title?: string } | null>(null);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);

    // Modal States
    const [isSymbolSearchOpen, setIsSymbolSearchOpen] = useState(false);

    // Floating Drawing Toolbar State
    const [isFloatingToolbarVisible, setIsFloatingToolbarVisible] = useState(false);
    const [favoriteDrawingTools, setFavoriteDrawingTools] = useState<FavoriteDrawingTool[]>(() => {
        const saved = localStorage.getItem('tv_favorite_drawing_tools');
        return saved ? JSON.parse(saved) : DEFAULT_FAVORITES;
    });

    // Load from LocalStorage
    useEffect(() => {
        const savedDrawings = localStorage.getItem('tv_drawings');
        if (savedDrawings) drawingsMap.current = JSON.parse(savedDrawings);

        const savedInd = localStorage.getItem('tv_indicators');
        if (savedInd) setIndicators(JSON.parse(savedInd));

        const savedChartIndicators = localStorage.getItem('tv_chart_indicators');
        if (savedChartIndicators) setChartIndicatorSettings(JSON.parse(savedChartIndicators));
    }, []);

    // Persisting means serialising every drawing on every symbol. Dragging fires that per mouse
    // move, which made the chart stutter, so writes wait for a short pause in the changes.
    const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const writeDrawings = () => {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = null;
        try {
            localStorage.setItem('tv_drawings', JSON.stringify(drawingsMap.current));
        } catch (error) {
            console.warn('Drawings not saved', error);
        }
    };
    const saveDrawingsToStorage = () => {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(writeDrawings, DRAWINGS_SAVE_DELAY_MS);
    };
    useEffect(() => {
        const flush = () => { if (saveTimer.current) writeDrawings(); };
        window.addEventListener('pagehide', flush);
        return () => { window.removeEventListener('pagehide', flush); flush(); };
    }, []);

    // Keyboard Shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Don't trigger shortcuts when typing in input fields
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

            const key = e.key.toLowerCase();

            // Search: / or Ctrl+K
            if (key === '/' || (e.ctrlKey && key === 'k')) {
                e.preventDefault();
                setIsSymbolSearchOpen(true);
                return;
            }

            // Save: Ctrl+S
            if (e.ctrlKey && key === 's') {
                e.preventDefault();
                handleSave();
                return;
            }

            // Escape: Close modals, deselect
            if (key === 'escape') {
                setIsSymbolSearchOpen(false);
                setActiveTool('cursor');
                return;
            }

            // Timeframe shortcuts: 1-6
            const timeframes: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D'];
            if (['1', '2', '3', '4', '5', '6'].includes(key)) {
                const idx = parseInt(key) - 1;
                if (timeframes[idx]) setTimeframe(timeframes[idx]);
                return;
            }

            // Drawing tool shortcuts
            const toolMap: Record<string, DrawingTool> = {
                'v': 'cursor',
                'c': 'crosshair',
                't': 'trendline',
                'h': 'horizontal',
                'r': 'rectangle',
                'f': 'fibonacci',
            };
            if (toolMap[key]) {
                setActiveTool(toolMap[key]);
                return;
            }

            // Panel shortcuts
            if (key === 'i') { setMode(prev => prev === 'ai' ? 'standard' : 'ai'); return; }
            if (key === 'b') { setMode('standard'); setActiveTool('brush'); return; }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Load Chart Data
    useEffect(() => {
        // Clear data and caches immediately when symbol changes to prevent flickering
        setFullData([]);
        setLiveData([]);
        setDrawings(drawingsMap.current[symbol] || []);
        clearIndicatorCaches(); // Clear memoization caches for new symbol

        let cleanupSubscription: (() => void) | undefined;
        let isCancelled = false; // Track if this effect was cancelled

        const loadData = async () => {
            setIsLoading(true);
            try {
                const result = await fetchHistoricalData(symbol, timeframe);

                // Only update if this effect is still active
                if (isCancelled) return;

                setFullData(result.data);
                setLoadedKey(`${symbol}|${timeframe}`);
                setLiveData(result.data);
                setDataSource(result.source);

                // Show toast if using mock data
                if (result.source === 'mock') {
                    setToast({
                        type: 'alert',
                        message: tr('Биржа не ответила, показываю демо-данные')
                    });
                }

                cleanupSubscription = subscribeToLiveTicker(symbol, timeframe, (updatedCandle) => {
                    // Extra safety check - ignore if symbol changed
                    if (isCancelled) return;

                    setLiveData(prevData => {
                        if (prevData.length === 0) return [updatedCandle];
                        const lastCandle = prevData[prevData.length - 1];
                        let newData;
                        if (updatedCandle.time === lastCandle.time) {
                            newData = [...prevData]; newData[newData.length - 1] = updatedCandle;
                        } else if (updatedCandle.time > lastCandle.time) {
                            newData = [...prevData, updatedCandle];
                        } else {
                            return prevData;
                        }
                        return newData;
                    });
                });
            } catch (err) {
                if (!isCancelled) {
                    console.error("Failed to load data", err);
                    setToast({ type: 'alert', message: 'Failed to load live data.' });
                }
            } finally {
                if (!isCancelled) {
                    setIsLoading(false);
                }
            }
        };
        loadData();

        return () => {
            isCancelled = true;
            if (cleanupSubscription) cleanupSubscription();
        };
    }, [symbol, timeframe]);

    // Timer Logic - format time properly based on timeframe
    useEffect(() => {
        const intervalId = setInterval(() => {
            const nowUnix = Math.floor(Date.now() / 1000);
            const intervalSeconds = getSecondsInTimeframe(timeframe);
            const remainder = nowUnix % intervalSeconds;
            const diff = intervalSeconds - remainder;

            if (diff >= 86400) {
                const days = Math.floor(diff / 86400);
                const hours = Math.floor((diff % 86400) / 3600);
                const minutes = Math.floor((diff % 3600) / 60);
                const seconds = diff % 60;
                setTimeLeft(`${days}d ${hours}h ${minutes}m ${seconds}s`);
            } else if (diff >= 3600) {
                const hours = Math.floor(diff / 3600);
                const minutes = Math.floor((diff % 3600) / 60);
                const seconds = diff % 60;
                setTimeLeft(`${hours}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`);
            } else {
                const minutes = Math.floor(diff / 60);
                const seconds = diff % 60;
                setTimeLeft(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`);
            }
        }, 1000);
        return () => clearInterval(intervalId);
    }, [timeframe]);

    // Bar replay shows the past only, up to the picked candle; the live feed keeps running underneath.
    const replay = useReplay();
    const isReplayActive = replay.mode === 'on' || replay.mode === 'aiming';
    const displayData = useMemo(
        () => (isReplayActive ? cutCandles(liveData, replay.cutTime) : liveData),
        [liveData, isReplayActive, replay.cutTime],
    );
    useEffect(() => useReplay.getState().stop(), [symbol, timeframe]);
    // Entering or leaving the past starts a fresh conversation: otherwise Lilith repeats prices from
    // the other side of the cut as if they were current.
    const isReplayOn = isReplayActive;
    const replayCut = useRef(isReplayOn);
    useEffect(() => {
        if (replayCut.current === isReplayOn) return;
        replayCut.current = isReplayOn;
        useAIStore.getState().createChat(symbol);
        if (!isReplayOn) {
            // Lilith's shapes from inside the replay belong to the past: clear them off the live chart.
            const since = useReplay.getState().startedAt;
            const current = drawingsMap.current[symbol] ?? [];
            const kept = current.filter((d) => !(isAiDrawing(d) && (d.createdAt ?? 0) >= since) && !d.id.startsWith(STUDENT_DRAWING_PREFIX));
            if (kept.length !== current.length) commitDrawingsRef.current(symbol, kept);
        }
    }, [isReplayOn, symbol]);

    // Scrolling to the left edge pages in older candles, like TradingView. One request at a time;
    // an empty page means the exchange has no older history for this symbol.
    const olderState = useRef({ key: '', isLoading: false, isExhausted: false });
    const loadOlder = useCallback(async () => {
        const key = `${symbol}|${timeframe}`;
        if (olderState.current.key !== key) olderState.current = { key, isLoading: false, isExhausted: false };
        const first = liveData[0];
        if (dataSource !== 'live' || !first || olderState.current.isLoading || olderState.current.isExhausted) return;
        olderState.current.isLoading = true;
        try {
            const older = await fetchOlderHistory(symbol, timeframe, first.time);
            if (olderState.current.key !== key) return;
            if (!older.length) { olderState.current.isExhausted = true; return; }
            setLiveData(prev => mergeOlder(older, prev));
        } catch (error) {
            console.warn('Older history not loaded', error);
        } finally {
            if (olderState.current.key === key) olderState.current.isLoading = false;
        }
    }, [symbol, timeframe, liveData, dataSource]);

    // Current price - derived from display data
    const currentPrice = displayData.length > 0 ? displayData[displayData.length - 1].close : 0;
    /** The real market price: alerts and the briefing must never react to replayed history. */
    const livePrice = liveData.length > 0 ? liveData[liveData.length - 1].close : 0;

    const aiContextData = useMemo(() => {
        // Pass more candles for better zone detection
        return displayData.slice(-150);
    }, [displayData]);

    const handleSave = () => {
        saveDrawingsToStorage();
        localStorage.setItem('tv_indicators', JSON.stringify(indicators));
        setToast({ type: 'success', message: 'Workspace Saved Successfully' });
        haptics.notification('success');
    };

    const handleScreenshot = useCallback(async () => {
        if (!chartContainerRef.current) {
            setToast({ type: 'alert', message: 'Chart not ready for screenshot' });
            haptics.notification('error');
            return;
        }

        try {
            await exportChartWithMetadata(chartContainerRef.current, symbol, timeframe);
            setToast({ type: 'success', message: 'Chart exported successfully!' });
            haptics.notification('success');
        } catch (error) {
            console.error('Screenshot failed:', error);
            setToast({ type: 'alert', message: 'Failed to export chart' });
            haptics.notification('error');
        }
    }, [symbol, timeframe, haptics]);

    // --- Drawing Handlers ---
    const handleAddDrawing = (d: DrawingObject) => {
        const newDrawings = [...(drawingsMap.current[symbol] ?? []), d];
        setDrawings(newDrawings);
        drawingsMap.current[symbol] = newDrawings;
        saveDrawingsToStorage();
    };

    const handleUpdateDrawing = (id: string, updates: Partial<DrawingObject>) => {
        // Built from the latest list, not this render's: a drag sends several moves per frame.
        const current = drawingsMap.current[symbol] ?? drawings;
        const newDrawings = current.map(d => d.id === id ? { ...d, ...updates } : d);
        drawingsMap.current[symbol] = newDrawings;
        setDrawings(newDrawings);
        saveDrawingsToStorage();
    };

    const handleDeleteDrawing = (id: string) => {
        const newDrawings = (drawingsMap.current[symbol] ?? []).filter(d => d.id !== id);
        setDrawings(newDrawings);
        drawingsMap.current[symbol] = newDrawings;
        saveDrawingsToStorage();
    };

    // --- AI agent wiring ---
    const alerts = useAlerts((st) => st.alerts);
    const addAlert = useAlerts((st) => st.add);
    const symbolAlerts = useMemo(() => alerts.filter((a) => a.symbol === symbol), [alerts, symbol]);

    // Loads capital too, so the agent can read it even when the Capital tab was never opened.
    const drawingsOf = useCallback((sym: string) => drawingsMap.current[sym] ?? [], []);
    const { briefing, dismiss: dismissBriefing, isReady: isBriefingReady } = useBriefing(symbol, livePrice, drawingsOf);
    useEffect(() => startCloudSync(), []);
    useEffect(() => startPositionSync(), []);
    useEffect(() => startJournalSync(), []);

    // Wallets are re-read every couple of minutes; money in or out shows up wherever you are on the site.
    useEffect(() => {
        const id = setInterval(() => {
            const { assets, refreshWallets } = usePortfolio.getState();
            if (assets.some((a) => a.kind === 'crypto' && a.address)) void refreshWallets();
        }, WALLET_REFRESH_MS);
        return () => clearInterval(id);
    }, []);
    const walletMoves = usePortfolio((st) => st.walletMoves);
    useEffect(() => {
        const move = walletMoves[0];
        if (!move) return;
        const isIn = move.delta > 0;
        const amount = `${isIn ? '+' : '−'}${Math.abs(move.delta).toLocaleString(LOCALE, { maximumFractionDigits: 6 })} ${move.symbol}`;
        const more = walletMoves.length > 1 ? tr(', и ещё {0}', walletMoves.length - 1) : '';
        setToast({ type: 'success', title: isIn ? tr('Пришли деньги') : tr('Ушли деньги'), sound: isIn ? 'income' : 'delete', message: `${move.name}: ${amount}${more}` });
    }, [walletMoves]);
    // On a phone the AI panel covers the chart; a lesson needs the board, so show it.
    const lessonMessageId = useLesson((st) => st.messageId);
    useEffect(() => {
        if (lessonMessageId && window.innerWidth < MOBILE_MAX_PX) setMode('standard');
    }, [lessonMessageId]);
    // Fetch the news ahead of time, once the chart has had its turn: the screen then opens full.
    useEffect(() => {
        const timer = setTimeout(() => { loadNews().catch((error: unknown) => console.warn('News not preloaded', error)); }, NEWS_PRELOAD_MS);
        return () => clearTimeout(timer);
    }, []);

    const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
    const discussBriefing = () => {
        if (!briefing) return;
        setQueuedPrompt(tr('Вот что изменилось, пока меня не было:\n{0}\n\nЧто из этого важно и что мне делать сегодня? Коротко.', briefingText(briefing)));
        setMode('ai');
        dismissBriefing();
    };

    const handleAlertsFired = useCallback((fired: AgentAlert[], price: number) => {
        const first = fired[0];
        const level = tr('{0} {1} {2}, сейчас {3}', first.symbol, first.condition === 'above' ? tr('выше') : tr('ниже'), formatPrice(first.targetPrice), formatPrice(price));
        const message = first.note ? `${level}. ${first.note}` : level;
        setToast({ type: 'alert', title: tr('Сработал алерт'), sound: 'alert', message: fired.length > 1 ? tr('{0} и ещё {1}', message, fired.length - 1) : message });
        haptics.notification('warning');
        notifyInBackground(tr('TRADEBOARD: сработал алерт'), message);
    }, [haptics]);
    useAlertWatcher(symbol, livePrice, handleAlertsFired, isBriefingReady);
    usePositionWatcher();

    const commitDrawings = (sym: string, next: DrawingObject[]) => {
        drawingsMap.current = { ...drawingsMap.current, [sym]: next };
        saveDrawingsToStorage();
        if (sym === symbolRef.current) setDrawings(next);
    };

    /** The student's call in a replay: a dashed line from the cut to their target, labelled. */
    const drawStudentTarget = (price: number) => {
        const from = displayData[displayData.length - 1];
        if (!from) return;
        const bar = getSecondsInTimeframe(timeframe);
        const drawing: DrawingObject = {
            id: `${STUDENT_DRAWING_PREFIX}${Date.now()}`, tool: 'trendline', label: tr('мой прогноз'),
            start: { time: from.time, price: from.close }, end: { time: from.time + STUDENT_HORIZON_BARS * bar, price },
            style: { lineColor: '#ffffff', lineWidth: 2, lineStyle: 1, fillColor: '#ffffff', fillOpacity: 0, fillEnabled: false, showLabel: true, fontSize: 12 },
        };
        const others = (drawingsMap.current[symbol] ?? []).filter((d) => !d.id.startsWith(STUDENT_DRAWING_PREFIX));
        commitDrawings(symbol, [...others, drawing]);
    };

    // Lilith's forecasts from the present would give the replayed future away.
    const shownDrawings = useMemo(
        () => (isReplayActive ? drawings.filter((d) => !isAiDrawing(d) || (d.createdAt ?? 0) >= replay.startedAt) : drawings),
        [drawings, isReplayActive, replay.startedAt],
    );

    /** Straight into the past, a screen back; the slider and the chart move it from there. */
    const startReplay = () => {
        const from = liveData[Math.max(0, liveData.length - 1 - REPLAY_START_BARS)];
        if (!from) return;
        setMode((m) => (m === 'ai' ? m : 'standard'));
        setBehind('standard');
        replay.pick(from.time);
    };

    const commitDrawingsRef = useRef(commitDrawings);
    commitDrawingsRef.current = commitDrawings;

    /** A graded call waiting for its candles: the chart then opens at the moment of the post, ready to play. */
    const [queuedSignal, setQueuedSignal] = useState<GradedCall | null>(null);
    const showSignal = (call: GradedCall) => {
        replay.stop();
        setMode('standard');
        setSymbol(`${call.coin}USD`);
        setTimeframe(signalTimeframe(call, Date.now() / 1000));
        setQueuedSignal(call);
    };
    useEffect(() => {
        if (!queuedSignal || loadedKey !== `${queuedSignal.coin}USD|${signalTimeframe(queuedSignal, Date.now() / 1000)}`) return;
        const at = queuedSignal.outcome.entryAt === null ? null : snapToCandle(fullData, queuedSignal.outcome.entryAt);
        if (at === null) return;
        setQueuedSignal(null);
        const others = (drawingsMap.current[symbol] ?? []).filter((d) => !d.id.startsWith(SIGNAL_DRAWING_PREFIX));
        const drawing = signalDrawing(queuedSignal, at);
        commitDrawingsRef.current(symbol, drawing ? [...others, drawing] : others);
        replay.pick(at);
    }, [queuedSignal, loadedKey, fullData, symbol]);

    const latest = useRef({ indicators, chartIndicatorSettings });
    latest.current = { indicators, chartIndicatorSettings };
    const symbolRef = useRef(symbol);
    symbolRef.current = symbol;

    const setAgentIndicator = (indicator: AgentIndicator, enabled: boolean): boolean => {
        if (LINE_INDICATORS.includes(indicator)) {
            const type = indicator as 'SMA' | 'EMA' | 'RSI';
            const current = latest.current.indicators;
            const existing = current.find((i) => i.type === type);
            const next = existing
                ? current.map((i) => (i.id === existing.id ? { ...i, active: enabled } : i))
                : [...current, { id: crypto.randomUUID(), type, ...LINE_DEFAULTS[type], active: enabled }];
            latest.current = { ...latest.current, indicators: next };
            setIndicators(next);
            localStorage.setItem('tv_indicators', JSON.stringify(next));
            return existing?.active ?? false;
        }
        const key = OVERLAY_KEY[indicator as keyof typeof OVERLAY_KEY];
        const settings = latest.current.chartIndicatorSettings;
        const previous = settings[key].enabled;
        const next = { ...settings, [key]: { ...settings[key], enabled } };
        latest.current = { ...latest.current, chartIndicatorSettings: next };
        setChartIndicatorSettings(next);
        localStorage.setItem('tv_chart_indicators', JSON.stringify(next));
        return previous;
    };

    const [wantedView, setWantedView] = useState<{ view: 'chat' | 'journal' | 'alerts'; n: number } | null>(null);
    const openPlace = (place: SitePlace) => {
        const panelView = place === 'JOURNAL' ? 'journal' : place === 'ALERTS' ? 'alerts' : place === 'CHAT' ? 'chat' : null;
        if (panelView) {
            setMode('ai');
            setWantedView({ view: panelView, n: Date.now() });
        } else if (place === 'SETTINGS') setIsSettingsOpen(true);
        else if (place === 'SEARCH') setIsSymbolSearchOpen(true);
        else if (place === 'REPLAY') startReplay();
        else {
            const target: ChartMode = place === 'CAPITAL' ? 'portfolio' : place === 'NEWS' ? 'news' : 'standard';
            // On a computer she stays and talks over it; on a phone her panel covers everything, so it steps aside.
            if (modeRef.current === 'ai' && window.innerWidth >= MOBILE_MAX_PX) setBehind(target);
            else setMode(target);
        }
    };
    const agentHostRef = useRef<AgentHost>(null!);
    agentHostRef.current = {
        symbol, timeframe, price: currentPrice, candles: displayData, isReplay: isReplayActive,
        drawingsOf: (sym) => drawingsMap.current[sym] ?? [],
        addDrawing: (sym, d) => {
            // Drawing on a chart nobody sees is pointless: bring it up.
            setBehind('standard');
            commitDrawings(sym, [...(drawingsMap.current[sym] ?? []), d]);
        },
        removeDrawings: (sym, ids) => commitDrawings(sym, (drawingsMap.current[sym] ?? []).filter((d) => !ids.includes(d.id))),
        restoreDrawings: (sym, ds) => {
            const kept = (drawingsMap.current[sym] ?? []).filter((d) => !ds.some((x) => x.id === d.id));
            commitDrawings(sym, [...kept, ...ds.map((d) => ({ ...d, animate: false }))]);
        },
        setSymbol: (next) => { setBehind('standard'); setSymbol(next); },
        setTimeframe: (next) => { setBehind('standard'); setTimeframe(next); },
        setIndicator: setAgentIndicator,
        indicatorsOn: () => [
            ...latest.current.indicators.filter((i) => i.active).map((i) => `${i.type}(${i.period})`),
            ...Object.entries(OVERLAY_KEY).filter(([, k]) => latest.current.chartIndicatorSettings[k].enabled).map(([name]) => name),
        ],
        site: {
            place: section === 'portfolio' ? 'CAPITAL' : section === 'news' ? 'NEWS' : 'CHART',
            go: openPlace,
            chartType: chartType === 'Candlestick' ? 'CANDLES' : chartType.toUpperCase(),
            setChartType: (value) => setChartType(value === 'LINE' ? 'Line' : value === 'AREA' ? 'Area' : 'Candlestick'),
            shot: handleScreenshot,
        },
    };

    return (
        <div className="h-[100dvh] w-screen flex flex-col bg-[var(--bg-primary)] text-[var(--text-secondary)] overflow-hidden font-inter">
            {toast && <Toast message={toast.message} type={toast.type} sound={toast.sound} title={toast.title} onClose={() => setToast(null)} />}
            <FirstVisit />
            <AnimatePresence>
                {briefing && replay.mode === 'off' && <BriefingCard key="briefing" briefing={briefing} onDiscuss={discussBriefing} onClose={dismissBriefing} />}
            </AnimatePresence>
            <ConnectionStatusIndicator position="bottom-left" showOnlyWhenOffline={true} />
            <TopBar
                symbol={symbol}
                timeframe={timeframe}
                onTimeframeChange={setTimeframe}
                chartType={chartType}
                onChartTypeChange={setChartType}
                onSave={handleSave}
                onScreenshot={handleScreenshot}
                onSymbolSearch={() => setIsSymbolSearchOpen(true)}
                isChartVisible={section === 'standard'}
                isReplay={replay.mode !== 'off'}
                onReplay={() => (replay.mode === 'off' ? startReplay() : replay.stop())}
            />
            <div className="flex flex-1 overflow-hidden relative min-h-0 sm:pb-0 pb-[calc(4rem+max(0.5rem,env(safe-area-inset-bottom)))]">
                {/* Sidebar - hidden on mobile */}
                <Sidebar
                    currentMode={mode}
                    onModeChange={setMode}
                    onSettingsClick={() => setIsSettingsOpen(true)}
                />
                {/* --tb-inset: how much of the chart the teacher covers, so what floats on it can step aside. */}
                <main className={`flex flex-1 overflow-hidden relative min-h-0 ${mode === 'ai' ? 'sm:[--tb-inset:350px]' : ''}`}>
                    <UltimateAIPanel isVisible={mode === 'ai'} currentSymbol={symbol} currentTimeframe={timeframe} currentPrice={currentPrice} chartData={aiContextData} hostRef={agentHostRef} queuedPrompt={queuedPrompt} onPromptTaken={() => setQueuedPrompt(null)} wantedView={wantedView} onClose={() => setMode(behind)} />
                    {/* Drawing toolbar - hidden on mobile */}
                    <DrawingToolbar
                        activeTool={activeTool}
                        onToolChange={setActiveTool}
                        isHidden={section !== 'standard'}
                        onClearDrawings={() => { setDrawings([]); drawingsMap.current[symbol] = []; saveDrawingsToStorage(); }}
                        onToggleFavorites={() => setIsFloatingToolbarVisible(!isFloatingToolbarVisible)}
                        isFavoritesVisible={isFloatingToolbarVisible}
                    />
                    {section === 'portfolio' && (
                        <div className={`absolute inset-0 z-[45] ${mode === 'ai' ? 'sm:left-[400px]' : ''}`}>
                            <CapitalView onAskLilith={(prompt) => { setMode('ai'); setQueuedPrompt(prompt); }} />
                        </div>
                    )}
                    {section === 'news' && (
                        <div className={`absolute inset-0 z-[45] ${mode === 'ai' ? 'sm:left-[400px]' : ''}`}>
                            <NewsView currentSymbol={symbol} onAskLilith={(prompt) => { setMode('ai'); setQueuedPrompt(prompt); }} />
                        </div>
                    )}
                    {/* Hidden, not unmounted: a finished report survives a look at the chart. */}
                    <div hidden={section !== 'signals'} className={`absolute inset-0 z-[45] ${mode === 'ai' ? 'sm:left-[400px]' : ''}`}>
                        <SignalsView onShowOnChart={showSignal} onAskLilith={(prompt) => { setMode('ai'); setQueuedPrompt(prompt); }} />
                    </div>
                    <div ref={chartContainerRef} className="flex-1 relative min-w-0 min-h-0 bg-[var(--bg-primary)]">
                         {/* Data Source Indicator */}
                         {dataSource === 'mock' && !isLoading && (
                            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 px-3 py-1.5 bg-[var(--bg-panel)] border border-[var(--border-color)] rounded-lg flex items-center gap-2">
                                <span className="w-1.5 h-1.5 bg-[var(--tb-accent)] rounded-full"></span>
                                <span className="text-[var(--text-secondary)] text-[11px]">{tr('Демо-данные: биржа не ответила')}</span>
                            </div>
                         )}
                         <LessonOverlay hostRef={agentHostRef} />
                         <ReplayBar candles={liveData} drawings={drawings} symbol={symbol} timeframe={timeframe} barSeconds={getSecondsInTimeframe(timeframe)}
                            onAskLilith={() => { setMode('ai'); setQueuedPrompt(tr('Разбери график и покажи, куда пойдёт цена.')); }} />
                         {isLoading && (
                            <div className="absolute inset-0 z-50 bg-[var(--bg-primary)]">
                                <ChartSkeleton />
                            </div>
                         )}
                        <Chart
                            data={displayData}
                            symbol={symbol}
                            activeTool={activeTool}
                            onAddDrawing={handleAddDrawing}
                            onUpdateDrawing={handleUpdateDrawing}
                            onNeedOlder={loadOlder}
                            onDeleteDrawing={handleDeleteDrawing}
                            onDrawingComplete={() => setActiveTool('cursor')}
                            drawings={shownDrawings}
                            alerts={symbolAlerts}
                            onCreateAlert={(price) => addAlert({ symbol, targetPrice: price, condition: price >= livePrice ? 'above' : 'below', source: 'user', basePrice: livePrice })}
                            isPickingTime={replay.mode === 'picking' || replay.mode === 'aiming'}
                            onPickTime={(time, price) => {
                                if (replay.mode === 'aiming') { replay.aim(price); drawStudentTarget(price); return; }
                                const at = snapToCandle(liveData, time);
                                if (at !== null) replay.pick(at);
                            }}
                            chartType={chartType}
                            timeLeft={timeLeft}
                            indicators={indicators}
                            chartIndicatorSettings={chartIndicatorSettings}
                            onToggleIndicator={(id) => {
                                const newIndicators = indicators.map(ind =>
                                    ind.id === id ? { ...ind, active: !ind.active } : ind
                                );
                                setIndicators(newIndicators);
                                localStorage.setItem('tv_indicators', JSON.stringify(newIndicators));
                            }}
                            onRemoveIndicator={(id) => {
                                const newIndicators = indicators.filter(ind => ind.id !== id);
                                setIndicators(newIndicators);
                                localStorage.setItem('tv_indicators', JSON.stringify(newIndicators));
                            }}
                            onChartIndicatorToggle={(key, enabled) => {
                                const newSettings = {
                                    ...chartIndicatorSettings,
                                    [key]: { ...chartIndicatorSettings[key], enabled }
                                };
                                setChartIndicatorSettings(newSettings);
                                localStorage.setItem('tv_chart_indicators', JSON.stringify(newSettings));
                            }}
                            onUpdateChartIndicatorSettings={(settings) => {
                                setChartIndicatorSettings(settings);
                                localStorage.setItem('tv_chart_indicators', JSON.stringify(settings));
                            }}
                            currentPrice={currentPrice}
                        />
                    </div>
                </main>
            </div>

            {/* Mobile Drawing Tools */}
            {activeTool !== 'cursor' && (
                <div className="sm:hidden fixed bottom-0 left-0 right-0 z-[60]">
                    <MobileDrawingToolbar
                        selectedTool={activeTool}
                        onSelectTool={(tool) => setActiveTool(tool as DrawingTool)}
                        onDone={() => setActiveTool('cursor')}
                        onClearAll={() => { setDrawings([]); drawingsMap.current[symbol] = []; saveDrawingsToStorage(); }}
                    />
                </div>
            )}

            {/* Mobile Bottom Navigation (hidden when drawing) */}
            <nav className={`sm:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--bg-secondary)]/95 backdrop-blur-md safe-area-bottom transition-transform duration-200 ${activeTool !== 'cursor' ? 'translate-y-full' : 'translate-y-0'}`}>
                <div className="flex items-center justify-around h-16">
                    <button
                        onClick={() => setMode('standard')}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            mode === 'standard' && activeTool === 'cursor'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                        </svg>
                        <span className="text-[11px] font-medium">{tr('График')}</span>
                    </button>
                    <button
                        onClick={() => {
                            setMode('standard');
                            setActiveTool(activeTool === 'cursor' ? 'trendline' : 'cursor');
                        }}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            activeTool !== 'cursor'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10" />
                        </svg>
                        <span className="text-[11px] font-medium">{tr('Рисовать')}</span>
                    </button>
                    <button
                        onClick={() => setMode(mode === 'ai' ? 'standard' : 'ai')}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            mode === 'ai'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <GraduationCap className="w-6 h-6" strokeWidth={1.5} />
                        <span className="text-[11px] font-medium">{tr('Лилит')}</span>
                    </button>
                    <button
                        onClick={() => {
                            setMode(mode === 'portfolio' ? 'standard' : 'portfolio');
                        }}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            mode === 'portfolio'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <Wallet className="w-6 h-6" />
                        <span className="text-[11px] font-medium">{tr('Капитал')}</span>
                    </button>
                    <button
                        onClick={() => setMode(mode === 'news' ? 'standard' : 'news')}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            mode === 'news'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <Newspaper className="w-6 h-6" />
                        <span className="text-[11px] font-medium">{tr('Новости')}</span>
                    </button>
                    <button
                        onClick={() => setMode(mode === 'signals' ? 'standard' : 'signals')}
                        className={`relative flex-1 h-full flex flex-col items-center justify-center gap-1 transition-colors touch-active ${
                            mode === 'signals'
                                ? 'text-white tb-bar-top'
                                : 'text-[var(--text-secondary)]'
                        }`}
                    >
                        <Radar className="w-6 h-6" strokeWidth={1.5} />
                        <span className="text-[11px] font-medium">{tr('Сигналы')}</span>
                    </button>
                </div>
            </nav>

            {/* Floating Drawing Toolbar - Desktop */}
            {mode === 'standard' && (
                <FloatingDrawingToolbar
                    isVisible={isFloatingToolbarVisible}
                    onClose={() => setIsFloatingToolbarVisible(false)}
                    activeTool={activeTool}
                    onToolChange={(tool) => {
                        setActiveTool(tool);
                        haptics.impact('light');
                    }}
                    favorites={favoriteDrawingTools}
                    onUpdateFavorites={(newFavorites) => {
                        setFavoriteDrawingTools(newFavorites);
                        localStorage.setItem('tv_favorite_drawing_tools', JSON.stringify(newFavorites));
                    }}
                />
            )}

            {/* Modals */}
            <SettingsPanel isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
            <SymbolSearch isOpen={isSymbolSearchOpen} onClose={() => setIsSymbolSearchOpen(false)} onSelect={setSymbol} currentSymbol={symbol} />
        </div>
    );
};

export default App;
