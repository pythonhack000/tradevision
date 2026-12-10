
import { LOCALE, tr } from '../utils/i18n';
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { 
    createChart, 
    IChartApi, 
    ISeriesApi, 
    CandlestickData, 
    ColorType, 
    CrosshairMode, 
    CandlestickSeries,
    AreaSeries,
    LineSeries,
    LineData,
    Time,
    HistogramSeries,
    Coordinate,
    type AutoscaleInfo
} from 'lightweight-charts';
import { CandleData, DrawingObject, DrawingTool, PurchaseInfo, ChartType, PriceAlert, Indicator, DrawingStyle, ChartIndicatorSettings, ChartPosition } from '../types';
import { calculateSMA, calculateEMA, calculateRSI } from '../utils/indicators';
import { isNearLine, isNearPoint, isInRect, snapToAngle } from '../utils/drawingUtils';
import DrawingSettingsPopup from './DrawingSettingsPopup';
import { accentHex, accentRgba } from '../portfolio/accent';
import { strokeFreehand } from '../utils/freehand';
import { indexAtTime, timeAtIndex } from '../utils/chartTime';
import { prependedCount } from '../services/history';
import { axisCountdown } from '../utils/countdown';
import { aiPriceRange, hasPoints, isAiDrawing } from '../agent/drawings';
import { COIN_NOTE, NOISE_NOTE } from '../agent/noise';
import { formatPrice } from '../agent/format';

/** Muted chalk for the noise note, so it reads as a caveat under the target, not a second target. */
/** Closest a handwritten label sits to the top or bottom of the plot. */
const LABEL_EDGE_PX = 20;
const CHALK_TEXT = '#eeede6';
const NOISE_NOTE_COLOR = 'rgba(238,237,230,0.6)';
import { drawChalkCircle, drawChalkPolyline, drawProjection, drawTag, labelAlpha, stackLabels, TAG_GAP, type Pt } from '../utils/aiShapes';

interface ChartProps {
  data: CandleData[];
  symbol: string;
  activeTool: DrawingTool;
  onAddDrawing: (drawing: DrawingObject) => void;
  onUpdateDrawing: (id: string, updates: Partial<DrawingObject>) => void;
  onDeleteDrawing: (id: string) => void;
  onDrawingComplete?: () => void;
  drawings: DrawingObject[];
  /** Called when the view nears the oldest loaded candle, to page in older history. */
  onNeedOlder?: () => void;
  /** Bar replay: the next click on the chart picks a candle (to start from) or a price (a target). */
  isPickingTime?: boolean;
  onPickTime?: (time: number, price: number) => void;
  purchaseMarkers?: PurchaseInfo[];
  chartType: ChartType;
  timeLeft: string; 
  alerts?: PriceAlert[];
  onCreateAlert?: (price: number) => void;
  indicators: Indicator[];
  entryMarker?: { symbol: string, price: number, time?: number } | null;
  chartIndicatorSettings?: ChartIndicatorSettings;
  onToggleIndicator?: (id: string) => void;
  onRemoveIndicator?: (id: string) => void;
  onChartIndicatorToggle?: (key: keyof ChartIndicatorSettings, enabled: boolean) => void;
  onUpdateChartIndicatorSettings?: (settings: ChartIndicatorSettings) => void;
  // Trading props
  onBuy?: () => void;
  onSell?: () => void;
  isPaperMode?: boolean;
  currentPrice?: number;
  // Positions to display on chart
  positions?: ChartPosition[];
  onClosePosition?: (id: string) => void;
  onAddStopLoss?: (id: string) => void;
  onAddTakeProfit?: (id: string) => void;
  onUpdatePosition?: (id: string, updates: Partial<ChartPosition>) => void;
}

/** Stable default: a fresh [] each render re-ran the positions effect, which set state, forever. */
const NO_POSITIONS: ChartPosition[] = [];
const CHART_TYPE_LABEL: Record<string, string> = { Candlestick: tr('Свечи'), Area: tr('Область'), Line: tr('Линия') };

const Chart: React.FC<ChartProps> = ({ 
  data, 
  symbol, 
  activeTool, 
  onAddDrawing, 
  onUpdateDrawing,
  onDeleteDrawing,
  onDrawingComplete,
  drawings, 
  onNeedOlder,
  isPickingTime,
  onPickTime,
  purchaseMarkers,
  chartType,
  timeLeft,
  alerts,
  onCreateAlert,
  indicators,
  entryMarker,
  chartIndicatorSettings,
  onToggleIndicator,
  onRemoveIndicator,
  onChartIndicatorToggle,
  onUpdateChartIndicatorSettings,
  onBuy,
  onSell,
  isPaperMode = true,
  currentPrice = 0,
  positions = NO_POSITIONS,
  onClosePosition,
  onAddStopLoss,
  onAddTakeProfit,
  onUpdatePosition,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick" | "Area" | "Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const indicatorSeriesRefs = useRef<ISeriesApi<"Line">[]>([]);
  const positionLinesRef = useRef<any[]>([]);
  
  // Position Y coordinates (calculated from chart)
  const [positionCoords, setPositionCoords] = useState<Map<string, { entryY: number, slY?: number, tpY?: number }>>(new Map());
  
  // Drag state for SL/TP
  const [draggingSlTp, setDraggingSlTp] = useState<{ posId: string; type: 'sl' | 'tp'; startY: number; startPrice?: number; isNew?: boolean } | null>(null);
  const draggingSlTpRef = useRef(draggingSlTp);
  const lastDragPriceRef = useRef<number | null>(null);
  
  // Keep ref in sync
  useEffect(() => {
      draggingSlTpRef.current = draggingSlTp;
  }, [draggingSlTp]);
  
  // Confirmation modal for SL/TP
  const [pendingSlTp, setPendingSlTp] = useState<{ posId: string; type: 'sl' | 'tp'; price: number; originalPrice?: number } | null>(null);
  const [dontShowConfirmation, setDontShowConfirmation] = useState(false); // Always show confirmation for now

  // Chart State
  const [ohlc, setOhlc] = useState<{o: string, h: string, l: string, c: string, change: number} | null>(null);
  
  // Crosshair position for labels
  const [crosshairPos, setCrosshairPos] = useState<{x: number, y: number, price: number, time: number} | null>(null);
  
  // Indicators panel state
  const [showIndicatorsModal, setShowIndicatorsModal] = useState(false);
  const [showActiveIndicatorsMenu, setShowActiveIndicatorsMenu] = useState(false);
  
  // Track symbol changes to reset chart view
  const prevSymbolRef = useRef<string>(symbol);
  
  // Interaction State
  const [isDrawing, setIsDrawing] = useState(false);
  const [dragState, setDragState] = useState<{
      id: string; 
      part: 'start' | 'end' | 'body' | 'tp' | 'sl' | 'entry' | 'point';
      /** For part 'point': which corner of an AI scenario path is being dragged. */
      pointIndex?: number;
      startMouse: { x: number, y: number };
      initialStart: { time: number, price: number };
      initialEnd: { time: number, price: number };
      initialEntry?: number;
      initialSL?: number;
      initialTP?: number;
      /** Freehand and AI paths: every point moves with the body. */
      initialPoints?: { time: number, price: number }[];
  } | null>(null);
  
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  // The shape being dragged out lives in a ref: the frame loop draws it, so moving the mouse
  // never re-renders this whole component.
  const tempDrawingRef = useRef<{ start: {x:number, y:number}, end: {x:number, y:number} } | null>(null);
  // Live freehand path while the brush tool is active (pixel space)
  // Kept in a ref: the frame loop draws it, so a stroke never re-renders the whole chart.
  const brushPathRef = useRef<{ x: number, y: number }[]>([]);

  // Load default drawing settings from localStorage
  const getDefaultDrawingStyle = useCallback((): DrawingStyle => {
    const saved = localStorage.getItem('tv_drawing_defaults');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* ignore */ }
    }
    return { lineColor: accentHex(), lineWidth: 2, lineStyle: 0, fillColor: accentHex(), fillOpacity: 0.2, fillEnabled: true, showLabel: false, fontSize: 12 };
  }, []);

  // Save drawing settings to localStorage
  const saveDrawingDefaults = useCallback((style: DrawingStyle) => {
    localStorage.setItem('tv_drawing_defaults', JSON.stringify(style));
  }, []);

  // Helper: Convert Pixel to Logic (allows drawing outside visible range)
  /**
   * Fractional bar index under a pixel. The library's coordinateToLogical rounds to whole bars,
   * so this reads the visible range directly; the inverse below uses the same mapping.
   */
  const pixelToIndex = (x: number) => {
      const ts = chartRef.current?.timeScale();
      const range = ts?.getVisibleLogicalRange();
      const width = ts?.width();
      if (!range || !width) return null;
      return range.from + (x / width) * (range.to - range.from);
  };

  const indexToPixel = (index: number) => {
      const ts = chartRef.current?.timeScale();
      const range = ts?.getVisibleLogicalRange();
      const width = ts?.width();
      if (!range || !width || range.to === range.from) return null;
      return ((index - range.from) / (range.to - range.from)) * width;
  };

  const onNeedOlderRef = useRef(onNeedOlder);
  onNeedOlderRef.current = onNeedOlder;
  const dataLengthRef = useRef(data.length);
  dataLengthRef.current = data.length;
  const symbolChangedAtRef = useRef(0);
  /** First candle time of the last data set, to keep the view still when older candles are prepended. */
  const firstTimeRef = useRef<number | undefined>(undefined);

  /** Latest drawings for callbacks the chart library keeps, like autoscale. */
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;

  /** Bar times, built once per data change: freehand strokes map hundreds of points every frame. */
  const barTimes = useMemo(() => data.map(c => c.time), [data]);

  /** Pixel -> time/price without snapping to bars; used for freehand strokes. */
  const toExactLogic = (x: number, y: number) => {
      if (!seriesRef.current || data.length === 0) return null;
      const index = pixelToIndex(x);
      const price = seriesRef.current.coordinateToPrice(y);
      if (index === null || price === null) return null;
      return { time: timeAtIndex(index, barTimes), price };
  };

  /** Inverse of toExactLogic. */
  const toExactPixel = (time: number, price: number) => {
      if (!seriesRef.current || data.length === 0) return null;
      const x = indexToPixel(indexAtTime(time, barTimes));
      const y = seriesRef.current.priceToCoordinate(price);
      return x !== null && y !== null ? { x, y } : null;
  };

  /** Gives pan and zoom back to the chart unless a drawing tool still owns the mouse. */
  const releaseChart = () => {
      if (activeTool === 'cursor') chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
  };

  const toLogic = (x: number, y: number) => {
      if (!chartRef.current || !seriesRef.current) return null;
      const time = chartRef.current.timeScale().coordinateToTime(x) as number;
      const price = seriesRef.current.coordinateToPrice(y);
      
      // Allow drawing even if time is outside data range
      // Estimate time based on visible range if coordinateToTime returns null
      if (time === null && data.length > 0) {
          const visibleRange = chartRef.current.timeScale().getVisibleLogicalRange();
          if (visibleRange) {
              const width = chartRef.current.timeScale().width();
              const timePerPixel = (visibleRange.to - visibleRange.from) / width;
              const estimatedLogicalIndex = visibleRange.from + x * timePerPixel;
              // Convert logical index to approximate timestamp
              const avgInterval = data.length > 1 ? (data[data.length - 1].time - data[0].time) / (data.length - 1) : 3600;
              const estimatedTime = data[0].time + estimatedLogicalIndex * avgInterval;
              return price !== null ? { time: Math.round(estimatedTime), price } : null;
          }
      }
      
      return (time !== null && price !== null) ? { time, price } : null;
  };

  // Helper: Convert Logic to Pixel (handles coordinates outside visible range)
  const toPixel = (time: number, price: number) => {
      if (!chartRef.current || !seriesRef.current) return null;
      let x = chartRef.current.timeScale().timeToCoordinate(time as Time);
      const y = seriesRef.current.priceToCoordinate(price);
      
      // If x is null (outside visible range), estimate position
      if (x === null && data.length > 0) {
          const visibleRange = chartRef.current.timeScale().getVisibleLogicalRange();
          if (visibleRange) {
              const width = chartRef.current.timeScale().width();
              const avgInterval = data.length > 1 ? (data[data.length - 1].time - data[0].time) / (data.length - 1) : 3600;
              const logicalIndex = (time - data[0].time) / avgInterval;
              const pixelPerLogical = width / (visibleRange.to - visibleRange.from);
              x = (logicalIndex - visibleRange.from) * pixelPerLogical as Coordinate;
          }
      }
      
      return (x !== null && y !== null) ? { x, y } : null;
  };

  // Helper: Hex to RGBA
  const hexToRgba = (hex: string, alpha: number) => {
      if (!hex) return `rgba(0,0,0,${alpha})`;
      // If legacy RGBA, return as is (or parse if needed, but assuming Hex mostly now)
      if (hex.startsWith('rgba')) return hex;
      
      let r = 0, g = 0, b = 0;
      if (hex.length === 4) {
          r = parseInt(hex[1] + hex[1], 16);
          g = parseInt(hex[2] + hex[2], 16);
          b = parseInt(hex[3] + hex[3], 16);
      } else if (hex.length === 7) {
          r = parseInt(hex.substring(1, 3), 16);
          g = parseInt(hex.substring(3, 5), 16);
          b = parseInt(hex.substring(5, 7), 16);
      }
      return `rgba(${r},${g},${b},${alpha})`;
  };

  // Chalk reveal animation for AI-drawn objects: how long each shape takes to
  // finish drawing, in ms. Manual drawings always render instantly (no entry here).
  const CHALK_DURATION: Partial<Record<DrawingTool, number>> = {
      trendline: 850,
      horizontal: 700,
      rectangle: 550,
      aiPath: 1400,
      aiCircle: 650,
  };
  /** Settings bar placement around a selected shape. */
  const POPUP_GAP_PX = 12;
  const POPUP_HEIGHT_PX = 44;
  /** Symbol, price, OHLC and indicator lines at the top of the chart. */
  const CHART_HEADER_PX = 150;
  /** Grid lines as faint chalk dust on the board. */
  const CHALK_DUST = 'rgba(238, 237, 230, 0.035)';
  /** A colour token from the page theme, for the canvas chart that cannot read CSS variables. */
  const boardColor = (token: string, fallback: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(token).trim() || fallback;
  /** Big prices read better without cents on the axis; small coins keep their decimals. */
  const formatAxisPrice = (p: number) =>
      p.toLocaleString(LOCALE, { maximumFractionDigits: Math.abs(p) >= 1000 ? 0 : Math.abs(p) >= 1 ? 2 : 6 });
  /** Size of the chalk ring the AI draws around a candle, px. */
  const AI_CIRCLE_RX = 16;
  const AI_CIRCLE_RY = 22;
  /** The countdown box sits this far below the live price line, clear of the price label, px. */
  const COUNTDOWN_OFFSET_PX = 10;
  const COUNTDOWN_HEIGHT_PX = 18;
  /** AI shapes count for autoscale only within this factor of the candle range. */
  const AI_RANGE_MAX_RATIO = 1.5;
  /** A projection younger than this was just drawn by the AI and should be scrolled into view. */
  const FRESH_PROJECTION_MS = 5000;
  /** Older history starts loading once the view is this close to the first loaded candle. */
  const OLDER_EDGE_BARS = 60;
  /** After a symbol change, older history waits this long so the opening view settles on the latest bars. */
  const SYMBOL_SETTLE_MS = 1500;
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

  // Hand-drawn "chalk" stroke: three jittered, increasingly-opaque passes
  // instead of one clean line — mirrors the doska aesthetic the AI is meant
  // to feel like it's drawing on, not just an eased line reveal.
  const chalkStroke = (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width: number) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      // Stable wobble per stroke: random jitter made the chalk shimmer on every frame of the reveal.
      for (let i = 0; i < 3; i++) {
          let seed = i * 31 + x1 * 0.37 + y1 * 0.11;
          const j = () => { seed += 7.13; const r = Math.sin(seed * 12.9898) * 43758.5453; return (r - Math.floor(r) - 0.5) * 1.4; };
          ctx.beginPath();
          ctx.moveTo(x1 + j(), y1 + j());
          ctx.lineTo(x2 + j(), y2 + j());
          ctx.strokeStyle = hexToRgba(color, Math.min(1, 0.22 + i * 0.26));
          ctx.lineWidth = Math.max(0.6, width - i * 0.5);
          ctx.stroke();
      }
      ctx.restore();
  };

  // --- Chart Initialization ---
  useEffect(() => {
    if (!chartContainerRef.current) return;
    const chart = createChart(chartContainerRef.current, {
      layout: { background: { type: ColorType.Solid, color: boardColor('--bg-primary', '#0a0a0a') }, textColor: boardColor('--text-secondary', '#7a7a7a'), attributionLogo: false, fontFamily: 'Inter, system-ui, sans-serif' },
      grid: { vertLines: { color: CHALK_DUST }, horzLines: { color: CHALK_DUST } },
      localization: { locale: LOCALE, priceFormatter: formatAxisPrice },
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      timeScale: { 
        borderColor: boardColor('--border-color', '#1e1e1e'), 
        timeVisible: true, 
        rightOffset: 20, 
        secondsVisible: false, 
        shiftVisibleRangeOnNewBar: true,
        allowShiftVisibleRangeOnWhitespaceReplacement: true,
        minBarSpacing: 0.5,
        fixLeftEdge: false,
        fixRightEdge: false,
      },
      rightPriceScale: { 
        borderColor: boardColor('--border-color', '#1e1e1e'),
        autoScale: true,
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      crosshair: { 
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(255, 255, 255, 0.4)',
          width: 1,
          style: 2,
          labelBackgroundColor: accentHex(),
        },
        horzLine: {
          color: 'rgba(255, 255, 255, 0.4)',
          width: 1,
          style: 2,
          labelBackgroundColor: accentHex(),
        },
      },
      handleScale: { 
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
        mouseWheel: true, 
        pinch: true,
      },
      handleScroll: { 
        mouseWheel: true, 
        pressedMouseMove: true, 
        horzTouchDrag: true, 
        vertTouchDrag: true,
      },
      kineticScroll: { touch: true, mouse: true },
    });
    chartRef.current = chart;

    // Subscribe to crosshair move for position labels
    chart.subscribeCrosshairMove((param) => {
      if (!param.point || param.point.x < 0 || param.point.y < 0) {
        setCrosshairPos(null);
        return;
      }
      const time = param.time as number;
      if (time && seriesRef.current) {
        const price = seriesRef.current.coordinateToPrice(param.point.y);
        if (price !== null) {
          setCrosshairPos({ x: param.point.x, y: param.point.y, price, time });
        }
      }
    });

    const resizeObserver = new ResizeObserver((entries) => {
        if (entries.length === 0 || !entries[0].contentRect) return;
        const { width, height } = entries[0].contentRect;
        if (chartRef.current) chartRef.current.resize(width, height);
        if (canvasRef.current) { const dpr = window.devicePixelRatio || 1; canvasRef.current.width = Math.round(width * dpr); canvasRef.current.height = Math.round(height * dpr); requestAnimationFrame(redrawCanvas); }
    });
    resizeObserver.observe(chartContainerRef.current);

    chart.timeScale().subscribeVisibleTimeRangeChange(() => requestAnimationFrame(redrawCanvas));

    return () => { resizeObserver.disconnect(); chart.remove(); };
  }, []);

  // --- Series & Data Logic ---
  useEffect(() => {
    if (!chartRef.current) return;
    
    try {
        if (seriesRef.current && chartRef.current) {
            try {
                chartRef.current.removeSeries(seriesRef.current);
            } catch (removeErr) {
                // Series might already be removed, ignore
            }
            seriesRef.current = null;
        }
    } catch (e) { /* Ignore removal errors */ }
    
    let newSeries: any;
    if (chartType === 'Area') newSeries = chartRef.current.addSeries(AreaSeries, { lineColor: accentHex(), topColor: accentRgba(0.3), bottomColor: accentRgba(0) });
    else if (chartType === 'Line') newSeries = chartRef.current.addSeries(LineSeries, { color: accentHex(), lineWidth: 2 });
    else newSeries = chartRef.current.addSeries(CandlestickSeries, { upColor: '#ffffff', downColor: '#666666', borderUpColor: '#ffffff', borderDownColor: '#666666', wickUpColor: '#ffffff', wickDownColor: '#666666' });
    
    seriesRef.current = newSeries;
    // Autoscale covers the AI's levels and targets too: a support under the candles or a projection
    // target above them used to fall off the screen.
    newSeries.applyOptions({
        autoscaleInfoProvider: (original: () => AutoscaleInfo | null) => {
            const base = original();
            const ai = aiPriceRange(drawingsRef.current);
            if (!base?.priceRange || !ai) return base;
            // Shapes far off the candles belong to another symbol or a mistake: never squash the chart for them.
            const { minValue, maxValue } = base.priceRange;
            if (ai.min < minValue / AI_RANGE_MAX_RATIO || ai.max > maxValue * AI_RANGE_MAX_RATIO) return base;
            return { ...base, priceRange: { minValue: Math.min(base.priceRange.minValue, ai.min), maxValue: Math.max(base.priceRange.maxValue, ai.max) } };
        },
    });
    
    chartRef.current.subscribeCrosshairMove((param) => {
        try {
            if (param.time && param.seriesData && param.seriesData.get(newSeries)) {
                const d = param.seriesData.get(newSeries) as any;
                if (!d) return;
                const open = d.open ?? d.value ?? 0; 
                const close = d.close ?? d.value ?? 0;
                const high = d.high ?? d.value ?? 0;
                const low = d.low ?? d.value ?? 0;
                const change = open !== 0 ? ((close - open) / open) * 100 : 0;
                setOhlc({ o: open.toFixed(2), h: high.toFixed(2), l: low.toFixed(2), c: close.toFixed(2), change });
            }
        } catch (e) { /* ignore crosshair errors */ }
    });

    if (data && data.length > 0) {
        try {
            const d = chartType === 'Candlestick' 
                ? data.filter(d => d.time != null && d.open != null).map(d => ({...d, time: d.time as Time})) 
                : data.filter(d => d.time != null && d.close != null).map(d => ({time: d.time as Time, value: d.close}));
            if (d.length > 0) newSeries.setData(d);
        } catch (e) { console.warn('Chart setData error:', e); }
    }
  }, [chartType]);

  useEffect(() => {
      if (seriesRef.current && data && data.length > 0) {
        try {
            const symbolChanged = prevSymbolRef.current !== symbol;
            
            const d = chartType === 'Candlestick' 
                ? data.filter(d => d.time != null && d.open != null).map(d => ({...d, time: d.time as Time})) 
                : data.filter(d => d.time != null && d.close != null).map(d => ({time: d.time as Time, value: d.close}));
            
            if (d.length > 0) {
                const added = symbolChanged ? 0 : prependedCount(firstTimeRef.current, data);
                const range = added ? chartRef.current?.timeScale().getVisibleLogicalRange() : null;
                seriesRef.current.setData(d);
                firstTimeRef.current = data[0]?.time;
                // Older candles went in front: shift the view by as many bars so nothing jumps.
                if (range && chartRef.current) chartRef.current.timeScale().setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
                
                // When symbol changes, reset view
                if (symbolChanged && chartRef.current) {
                    prevSymbolRef.current = symbol;
                    symbolChangedAtRef.current = Date.now();
                    // A new symbol lives in its own price range: drop any manual price zoom from the last one.
                    chartRef.current.priceScale('right').applyOptions({ autoScale: true });
                    
                    // Fit content after short delay to ensure data is rendered
                    setTimeout(() => {
                        if (chartRef.current) {
                            // Show the last 100 bars, counted on the data as it is now: an older page may
                            // already have landed in front during the delay.
                            const length = dataLengthRef.current;
                            const barsToShow = Math.min(100, length);
                            chartRef.current.timeScale().setVisibleLogicalRange({ from: length - barsToShow, to: length + 10 });
                        }
                    }, 100);
                }
            }
        } catch (e) { console.warn('Chart update error:', e); }
      }
  }, [data, chartType, symbol]);

  // Volume Series
  useEffect(() => {
      if (!chartRef.current) return;
      
      // Remove existing volume series
      if (volumeSeriesRef.current) {
          try {
              chartRef.current.removeSeries(volumeSeriesRef.current);
          } catch (e) { /* ignore */ }
          volumeSeriesRef.current = null;
      }
      
      // Add volume series if enabled
      if (chartIndicatorSettings?.volume?.enabled && data && data.length > 0) {
          const volumeSeries = chartRef.current.addSeries(HistogramSeries, {
              priceFormat: { type: 'volume' },
              priceScaleId: '',  // Empty string = overlay, no separate scale
              lastValueVisible: false,
              priceLineVisible: false,
              baseLineVisible: false,
          });
          
          // Set volume to bottom 20% of chart
          volumeSeries.priceScale().applyOptions({
              scaleMargins: { top: 0.86, bottom: 0 },
          });
          
          // Use real volume data if available, otherwise use price range as proxy
          const volumeData = data.map(candle => ({
              time: candle.time as Time,
              value: candle.volume || (candle.high - candle.low) * 1000000, // Use real volume or scale up price range
              // Quiet volume: it supports the candles, it must not compete with them.
              color: candle.close >= candle.open
                  ? chartIndicatorSettings.volume.upColor + '2e'
                  : chartIndicatorSettings.volume.downColor + '14'
          }));
          
          volumeSeries.setData(volumeData);
          volumeSeriesRef.current = volumeSeries;
      }
  }, [chartIndicatorSettings?.volume?.enabled, data]);

  useEffect(() => {
      if (!chartRef.current || !data || data.length === 0) return;
      indicatorSeriesRefs.current.forEach(s => chartRef.current!.removeSeries(s));
      indicatorSeriesRefs.current = [];
      
      // Standard indicators (SMA, EMA, RSI)
      indicators.forEach(ind => {
          if (!ind.active) return;
          const calc = ind.type === 'SMA' ? calculateSMA(data, ind.period) : ind.type === 'EMA' ? calculateEMA(data, ind.period) : calculateSMA(data, 14);
          if (calc.length > 0) {
              const s = chartRef.current!.addSeries(LineSeries, { color: ind.color, lineWidth: 1, crosshairMarkerVisible: false, lastValueVisible: false, priceLineVisible: false });
              s.setData(calc.map(d => ({ time: d.time as Time, value: d.value })));
              indicatorSeriesRefs.current.push(s);
          }
      });

      // VWAP
      if (chartIndicatorSettings?.vwap?.enabled) {
          // Calculate VWAP (using typical price * volume approximation)
          let cumulativeTPV = 0;
          let cumulativeVolume = 0;
          const vwapData: { time: Time; value: number }[] = [];
          
          data.forEach(candle => {
              const typicalPrice = (candle.high + candle.low + candle.close) / 3;
              const volume = candle.high - candle.low; // Use price range as volume proxy
              cumulativeTPV += typicalPrice * volume;
              cumulativeVolume += volume;
              const vwap = cumulativeVolume > 0 ? cumulativeTPV / cumulativeVolume : typicalPrice;
              vwapData.push({ time: candle.time as Time, value: vwap });
          });
          
          if (vwapData.length > 0) {
              const s = chartRef.current!.addSeries(LineSeries, { 
                  color: chartIndicatorSettings.vwap.color, 
                  lineWidth: 2, 
                  crosshairMarkerVisible: false, 
                  lastValueVisible: true, 
                  priceLineVisible: false 
              });
              s.setData(vwapData);
              indicatorSeriesRefs.current.push(s);
          }
      }

      // Bollinger Bands
      if (chartIndicatorSettings?.bollinger?.enabled) {
          const period = chartIndicatorSettings.bollinger.period;
          const stdDevMultiplier = chartIndicatorSettings.bollinger.stdDev;
          const color = chartIndicatorSettings.bollinger.color;
          
          const middleBand: { time: Time; value: number }[] = [];
          const upperBand: { time: Time; value: number }[] = [];
          const lowerBand: { time: Time; value: number }[] = [];
          
          for (let i = period - 1; i < data.length; i++) {
              const slice = data.slice(i - period + 1, i + 1);
              const closes = slice.map(d => d.close);
              const sma = closes.reduce((a, b) => a + b, 0) / period;
              const variance = closes.reduce((sum, val) => sum + Math.pow(val - sma, 2), 0) / period;
              const stdDev = Math.sqrt(variance);
              
              middleBand.push({ time: data[i].time as Time, value: sma });
              upperBand.push({ time: data[i].time as Time, value: sma + stdDev * stdDevMultiplier });
              lowerBand.push({ time: data[i].time as Time, value: sma - stdDev * stdDevMultiplier });
          }
          
          // Middle band (SMA)
          if (middleBand.length > 0) {
              const sMid = chartRef.current!.addSeries(LineSeries, { 
                  color: color, 
                  lineWidth: 1, 
                  crosshairMarkerVisible: false, 
                  lastValueVisible: false, 
                  priceLineVisible: false 
              });
              sMid.setData(middleBand);
              indicatorSeriesRefs.current.push(sMid);
          }
          
          // Upper band
          if (upperBand.length > 0) {
              const sUp = chartRef.current!.addSeries(LineSeries, { 
                  color: color, 
                  lineWidth: 1, 
                  lineStyle: 2, // dotted
                  crosshairMarkerVisible: false, 
                  lastValueVisible: false, 
                  priceLineVisible: false 
              });
              sUp.setData(upperBand);
              indicatorSeriesRefs.current.push(sUp);
          }
          
          // Lower band
          if (lowerBand.length > 0) {
              const sLow = chartRef.current!.addSeries(LineSeries, { 
                  color: color, 
                  lineWidth: 1, 
                  lineStyle: 2, // dotted
                  crosshairMarkerVisible: false, 
                  lastValueVisible: false, 
                  priceLineVisible: false 
              });
              sLow.setData(lowerBand);
              indicatorSeriesRefs.current.push(sLow);
          }
      }
  }, [indicators, data, chartIndicatorSettings]);

  // Position lines (Entry, SL, TP)
  useEffect(() => {
      if (!seriesRef.current || !positions) return;
      
      // Remove old position lines
      positionLinesRef.current.forEach(line => {
          try { 
              seriesRef.current?.removePriceLine(line); 
          } catch(e) {
              // Line might already be removed
          }
      });
      positionLinesRef.current = [];
      
      // Create new lines for each position
      positions.forEach(pos => {
          // Entry line
          const entryLine = seriesRef.current!.createPriceLine({
              price: pos.entryPrice,
              color: pos.side === 'long' ? '#22c55e' : '#ef4444',
              lineWidth: 2,
              lineStyle: 2, // Dashed
              axisLabelVisible: true,
              title: '',
          });
          positionLinesRef.current.push(entryLine);
          
          // Stop Loss line
          if (pos.stopLoss) {
              const slLine = seriesRef.current!.createPriceLine({
                  price: pos.stopLoss,
                  color: '#ef4444',
                  lineWidth: 1,
                  lineStyle: 2,
                  axisLabelVisible: true,
                  title: 'SL',
              });
              positionLinesRef.current.push(slLine);
          }
          
          // Take Profit line
          if (pos.takeProfit) {
              const tpLine = seriesRef.current!.createPriceLine({
                  price: pos.takeProfit,
                  color: '#22c55e',
                  lineWidth: 1,
                  lineStyle: 2,
                  axisLabelVisible: true,
                  title: 'TP',
              });
              positionLinesRef.current.push(tpLine);
          }
      });
      
      // Calculate Y coordinates for overlay
      const updateCoords = () => {
          if (!seriesRef.current) return;
          const newCoords = new Map<string, { entryY: number, slY?: number, tpY?: number }>();
          
          positions.forEach(pos => {
              const entryY = seriesRef.current!.priceToCoordinate(pos.entryPrice);
              const slY = pos.stopLoss ? seriesRef.current!.priceToCoordinate(pos.stopLoss) : undefined;
              const tpY = pos.takeProfit ? seriesRef.current!.priceToCoordinate(pos.takeProfit) : undefined;
              
              if (entryY !== null) {
                  newCoords.set(pos.id, {
                      entryY: entryY as number,
                      slY: slY as number | undefined,
                      tpY: tpY as number | undefined,
                  });
              }
          });
          
          setPositionCoords(newCoords);
      };
      
      updateCoords();
      
      // Subscribe to chart changes to update coordinates
      const chart = chartRef.current;
      if (chart) {
          chart.timeScale().subscribeVisibleLogicalRangeChange(updateCoords);
          return () => {
              chart.timeScale().unsubscribeVisibleLogicalRangeChange(updateCoords);
          };
      }
  }, [positions]);

  // --- Interaction Logic ---

  const hitTest = (x: number, y: number) => {
      if (selectedDrawingId) {
          const d = drawings.find(dr => dr.id === selectedDrawingId);
          // Shapes kept as a list of points have no start/end handles of their own: a scenario path
          // exposes each corner, a freehand stroke only moves as a whole.
          if (d && hasPoints(d)) {
              if (d.tool === 'aiPath') {
                  const corner = (d.points ?? []).findIndex(pt => {
                      const px = toExactPixel(pt.time, pt.price);
                      return px !== null && isNearPoint({x, y}, px);
                  });
                  if (corner >= 0) return { id: d.id, part: 'point' as const, pointIndex: corner };
              }
          } else if (d) {
              const startPx = toPixel(d.start.time, d.start.price);
              const endPx = toPixel(d.end.time, d.end.price);
              if (startPx && isNearPoint({x, y}, startPx)) return { id: d.id, part: 'start' as const };
              if (endPx && isNearPoint({x, y}, endPx)) return { id: d.id, part: 'end' as const };
              // Position tool anchor points: entry line, TP line, SL line
              if ((d.tool === 'longPosition' || d.tool === 'shortPosition') && startPx && endPx && seriesRef.current) {
                  const entry = d.entryPrice ?? d.start.price;
                  const tp = d.takeProfit;
                  const sl = d.stopLoss;
                  const left = Math.min(startPx.x, endPx.x);
                  const right = Math.max(startPx.x, endPx.x, left + 250);
                  const midX = (left + right) / 2;
                  // TP handle (green dot at midX)
                  if (tp != null) { const tpY = seriesRef.current.priceToCoordinate(tp); if (tpY != null && isNearPoint({x, y}, {x: midX, y: tpY})) return { id: d.id, part: 'tp' as const }; }
                  // SL handle (red dot at midX)
                  if (sl != null) { const slY = seriesRef.current.priceToCoordinate(sl); if (slY != null && isNearPoint({x, y}, {x: midX, y: slY})) return { id: d.id, part: 'sl' as const }; }
                  // Entry line — anywhere along the entry horizontal line
                  const entryY = seriesRef.current.priceToCoordinate(entry);
                  if (entryY != null && Math.abs(y - entryY) < 8 && x >= left && x <= right) return { id: d.id, part: 'entry' as const };
                  // Width handles: left and right edges only near entry line height
                  if (entryY != null && Math.abs(y - entryY) < 15) {
                      if (Math.abs(x - left) < 10) return { id: d.id, part: 'start' as const };
                      if (Math.abs(x - right) < 10) return { id: d.id, part: 'end' as const };
                  }
              }
          }
      }

      for (let i = drawings.length - 1; i >= 0; i--) {
          const d = drawings[i];
          const p1 = toPixel(d.start.time, d.start.price);
          const p2 = toPixel(d.end.time, d.end.price);
          if (!p1 || !p2) continue;

          let hit = false;
          if (d.tool === 'trendline' || d.tool === 'arrow' || d.tool === 'ray' || d.tool === 'extendedLine' || d.tool === 'fibFan') hit = isNearLine({x, y}, p1, p2);
          else if (d.tool === 'rectangle' || d.tool === 'fibonacci' || d.tool === 'fibExtension' || d.tool === 'ellipse' || d.tool === 'triangle') hit = isInRect({x, y}, p1, p2);
          else if (d.tool === 'horizontal') hit = Math.abs(y - p1.y) < 6;
          else if (d.tool === 'vertical') hit = Math.abs(x - p1.x) < 6;
          else if (d.tool === 'text') hit = isNearPoint({x,y}, p1, 20);
          else if (d.tool === 'brush') {
              const pts = (d.points || []).map(pt => toExactPixel(pt.time, pt.price)).filter(pt => pt !== null) as { x: number, y: number }[];
              hit = pts.some(pt => isNearPoint({x, y}, pt, 8));
          }
          else if (d.tool === 'aiPath') {
              const pts = (d.points || []).map(pt => toExactPixel(pt.time, pt.price)).filter(pt => pt !== null) as Pt[];
              hit = pts.some((pt, i) => i > 0 && isNearLine({x, y}, pts[i - 1], pt));
          }
          else if (d.tool === 'aiCircle') hit = isNearPoint({x, y}, p1, AI_CIRCLE_RY);
          else if (d.tool === 'longPosition' || d.tool === 'shortPosition') {
              // Hit anywhere in the position rectangle area (from TP to SL, left to right)
              if (seriesRef.current) {
                  const entry = d.entryPrice ?? d.start.price;
                  const sl = d.stopLoss ?? d.end.price;
                  const tp = d.takeProfit ?? entry;
                  const entryY = seriesRef.current.priceToCoordinate(entry);
                  const slY = seriesRef.current.priceToCoordinate(sl);
                  const tpY = seriesRef.current.priceToCoordinate(tp);
                  if (entryY != null && slY != null && tpY != null) {
                      const left = Math.min(p1.x, p2.x);
                      const right = Math.max(p1.x, p2.x, left + 250);
                      const top = Math.min(entryY, slY, tpY);
                      const bottom = Math.max(entryY, slY, tpY);
                      hit = x >= left && x <= right && y >= top - 5 && y <= bottom + 5;
                  }
              }
          }

          if (hit) return { id: d.id, part: 'body' as const };
      }
      return null;
  };

  // Get coordinates from mouse or touch event
  const getEventCoordinates = (e: React.MouseEvent | React.TouchEvent): {x: number, y: number} | null => {
      const rect = chartContainerRef.current?.getBoundingClientRect();
      if (!rect) return null;
      
      if ('touches' in e) {
          if (e.touches.length === 0) return null;
          const touch = e.touches[0];
          return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
      } else {
          return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
      const coords = getEventCoordinates(e);
      if (!coords) return;
      const { x, y } = coords;

      if (isPickingTime && onPickTime) {
          const at = toExactLogic(x, y);
          if (at) onPickTime(at.time, at.price);
          e.stopPropagation();
          return;
      }

      if (activeTool === 'alert' && onCreateAlert && seriesRef.current) {
          const price = seriesRef.current.coordinateToPrice(y);
          if (price) onCreateAlert(price);
          e.stopPropagation();
          return;
      }

      if (activeTool === 'cursor') {
          const hit = hitTest(x, y);
          if (hit) {
              const d = drawings.find(dr => dr.id === hit.id)!;
              if (!isAiDrawing(d)) e.stopPropagation(); // Stop event from reaching chart
              if (d.locked) return;

              setSelectedDrawingId(hit.id);
              // Lilith's shapes mark real prices: a click selects one, a drag always moves the chart.
              if (isAiDrawing(d)) return;
              setDragState({
                  id: hit.id,
                  part: hit.part,
                  pointIndex: 'pointIndex' in hit ? hit.pointIndex : undefined,
                  startMouse: { x, y },
                  initialStart: { ...d.start },
                  initialEnd: { ...d.end },
                  initialEntry: d.entryPrice,
                  initialSL: d.stopLoss,
                  initialTP: d.takeProfit,
                  initialPoints: d.points,
              });
              chartRef.current!.applyOptions({ handleScroll: false, handleScale: false });
          } else {
              setSelectedDrawingId(null);
          }
          return; // Let chart handle the event for scrolling/zooming
      }

      // Starting a new drawing
      e.stopPropagation();
      const logic = toLogic(x, y);
      if (logic) {
          setIsDrawing(true);
          tempDrawingRef.current = { start: {x, y}, end: {x, y} };
          if (activeTool === 'brush') brushPathRef.current = [{ x, y }];
          setDragState({
              id: 'temp',
              part: 'end',
              startMouse: { x, y },
              initialStart: logic,
              initialEnd: logic
          });
      }
  };

  const handleMouseMove = (e: React.MouseEvent | React.TouchEvent) => {
      const coords = getEventCoordinates(e);
      if (!coords) return;
      const { x, y } = coords;

      if (activeTool === 'cursor' && !dragState) {
          const hit = hitTest(x, y);
          setHoveredDrawingId(hit ? hit.id : null);
          const cursor = hit
              ? isAiDrawing(drawings.find(dr => dr.id === hit.id)!) ? 'pointer'
              : hit.part === 'body' ? 'move'
              : hit.part === 'tp' || hit.part === 'sl' || hit.part === 'entry' ? 'ns-resize'
              : hit.part === 'start' || hit.part === 'end' ? 'ew-resize'
              : 'crosshair'
              : 'default';
          chartContainerRef.current!.style.cursor = cursor;
      } else if (activeTool !== 'cursor') {
          chartContainerRef.current!.style.cursor = 'crosshair';
      }

      if (dragState) {
          e.stopPropagation(); // Stop chart from scrolling while dragging
          const logic = toLogic(x, y);
          if (!logic) return;

          if (isDrawing) {
              if (tempDrawingRef.current) tempDrawingRef.current = { ...tempDrawingRef.current, end: {x, y} };
              if (activeTool === 'brush') {
                  const path = brushPathRef.current;
                  const last = path[path.length - 1];
                  if (!last || Math.hypot(x - last.x, y - last.y) >= 1.5) brushPathRef.current = [...path, { x, y }];
              }
          } else {
              const drawing = drawings.find(d => d.id === dragState.id);
              if (!drawing) return;

              if (dragState.part === 'body') {
                  const startLogic = toLogic(dragState.startMouse.x, dragState.startMouse.y)!;
                  const dt = logic.time - startLogic.time;
                  const dp = logic.price - startLogic.price;

                  const updates: Partial<DrawingObject> = {
                      start: { time: dragState.initialStart.time + dt, price: dragState.initialStart.price + dp },
                      end: { time: dragState.initialEnd.time + dt, price: dragState.initialEnd.price + dp }
                  };
                  // Freehand strokes and AI paths live in `points`: shift them all, by exact time, not whole bars.
                  if (dragState.initialPoints) {
                      const from = toExactLogic(dragState.startMouse.x, dragState.startMouse.y);
                      const to = toExactLogic(x, y);
                      if (from && to) {
                          const pdt = to.time - from.time;
                          const pdp = to.price - from.price;
                          updates.points = dragState.initialPoints.map(pt => ({ time: pt.time + pdt, price: pt.price + pdp }));
                          updates.start = updates.points[0];
                          updates.end = updates.points[updates.points.length - 1];
                      }
                  }
                  // Move positions — update all price fields together using initial values
                  if (drawing.tool === 'longPosition' || drawing.tool === 'shortPosition') {
                      if (dragState.initialEntry != null) updates.entryPrice = dragState.initialEntry + dp;
                      if (dragState.initialSL != null) updates.stopLoss = dragState.initialSL + dp;
                      if (dragState.initialTP != null) updates.takeProfit = dragState.initialTP + dp;
                  }
                  onUpdateDrawing(drawing.id, updates);
              } else if (dragState.part === 'point') {
                  const at = toExactLogic(x, y);
                  const index = dragState.pointIndex ?? -1;
                  if (at && dragState.initialPoints && index >= 0) {
                      const points = dragState.initialPoints.map((pt, i) => (i === index ? at : pt));
                      onUpdateDrawing(drawing.id, { points, start: points[0], end: points[points.length - 1] });
                  }
              } else if (dragState.part === 'tp') {
                  // Drag TP handle — only update takeProfit price
                  onUpdateDrawing(drawing.id, { takeProfit: logic.price });
              } else if (dragState.part === 'sl') {
                  // Drag SL handle — update stopLoss price
                  onUpdateDrawing(drawing.id, { stopLoss: logic.price });
              } else if (dragState.part === 'entry') {
                  // Drag entry line — move entry price vertically, keep SL/TP distances
                  const isPosition = drawing.tool === 'longPosition' || drawing.tool === 'shortPosition';
                  if (isPosition && dragState.initialEntry != null) {
                      const dp = logic.price - dragState.initialEntry;
                      const updates: Partial<DrawingObject> = {
                          entryPrice: logic.price,
                          start: { ...drawing.start, price: logic.price },
                      };
                      if (dragState.initialSL != null) updates.stopLoss = dragState.initialSL + dp;
                      if (dragState.initialTP != null) updates.takeProfit = dragState.initialTP + dp;
                      onUpdateDrawing(drawing.id, updates);
                  }
              } else {
                  // For position tools: start/end only change TIME (width), not price
                  const isPosition = drawing.tool === 'longPosition' || drawing.tool === 'shortPosition';
                  if (isPosition) {
                      // Only update the time component, keep prices unchanged
                      if (dragState.part === 'start') {
                          onUpdateDrawing(drawing.id, { start: { time: logic.time, price: drawing.start.price } });
                      } else {
                          onUpdateDrawing(drawing.id, { end: { time: logic.time, price: drawing.end.price } });
                      }
                  } else {
                      onUpdateDrawing(drawing.id, { [dragState.part]: logic });
                  }
              }
          }
      }
  };

  const handleMouseUp = (e: React.MouseEvent | React.TouchEvent) => {
      if (dragState) {
          if (isDrawing) {
              const coords = getEventCoordinates(e);
              const logicStart = dragState.initialStart;
              const logicEnd = coords ? toLogic(coords.x, coords.y) : null;
              
              // Measure tool is ephemeral — show the readout while dragging, never persist it
              if (logicEnd && activeTool === 'measure') {
                  setIsDrawing(false);
                  setDragState(null);
                  tempDrawingRef.current = null;
                  brushPathRef.current = [];
                  return;
              }

              if (logicEnd) {
                  // Use saved defaults from localStorage
                  const defaultStyle: DrawingStyle = getDefaultDrawingStyle();

                  const newDrawing: DrawingObject = {
                      id: Date.now().toString(),
                      tool: activeTool,
                      start: logicStart,
                      end: logicEnd,
                      style: { ...defaultStyle, showLabel: false, fontSize: 12 }
                  };

                  // Brush: persist the full freehand path (converted to logic space)
                  if (activeTool === 'brush' && brushPathRef.current.length > 1) {
                      const pathPoints = brushPathRef.current
                          .map(p => toExactLogic(p.x, p.y))
                          .filter(p => p !== null) as { time: number; price: number }[];
                      if (pathPoints.length > 1) {
                          newDrawing.points = pathPoints;
                          newDrawing.start = pathPoints[0];
                          newDrawing.end = pathPoints[pathPoints.length - 1];
                      }
                  }

                  // For position tools, auto-calculate entry/SL/TP
                  if (activeTool === 'longPosition' || activeTool === 'shortPosition') {
                      const isLong = activeTool === 'longPosition';
                      const entry = logicStart.price;
                      const sl = logicEnd.price;
                      const risk = Math.abs(entry - sl);
                      const tp = isLong ? entry + risk * 2 : entry - risk * 2;
                      newDrawing.entryPrice = entry;
                      newDrawing.stopLoss = sl;
                      newDrawing.takeProfit = tp;
                      newDrawing.positionSide = isLong ? 'long' : 'short';
                      newDrawing.style = { ...defaultStyle, lineColor: '#ffffff', showLabel: true, fontSize: 10 };
                  }

                  onAddDrawing(newDrawing);
                  // Not auto-selected: the settings bar popping over a fresh drawing hid what was just drawn.
                  // Auto-reset to cursor after drawing
                  onDrawingComplete?.();
              }
          }
      }
      setIsDrawing(false);
      setDragState(null);
      tempDrawingRef.current = null;
      brushPathRef.current = [];
      releaseChart();
  };

  // Mouse release is caught on the whole window: letting go over a panel must still end the drag.
  const handleMouseUpRef = useRef(handleMouseUp);
  handleMouseUpRef.current = handleMouseUp;
  useEffect(() => {
      if (!dragState && !isDrawing) return;
      const up = (e: MouseEvent) => handleMouseUpRef.current(e as unknown as React.MouseEvent);
      window.addEventListener('mouseup', up);
      return () => window.removeEventListener('mouseup', up);
  }, [dragState, isDrawing]);

  // A replay cuts the future off: bring its last candle into view instead of leaving an empty chart.
  const shownLength = useRef(data.length);
  useEffect(() => {
      if (data.length > 0 && data.length < shownLength.current - 1) chartRef.current?.timeScale().scrollToRealTime();
      shownLength.current = data.length;
  }, [data.length]);

  // Fresh AI shapes must be seen: fit the price scale to them, and bring the future into view for a path.
  const shownProjection = useRef<string | null>(null);
  useEffect(() => {
      const fresh = drawings.find(d => isAiDrawing(d) && d.animate && d.createdAt && Date.now() - d.createdAt < FRESH_PROJECTION_MS);
      if (!fresh || shownProjection.current === fresh.id) return;
      shownProjection.current = fresh.id;
      // New AI shapes: refit the price scale so all of them are on screen, and show the future for a path.
      chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      if (drawings.some(d => d.tool === 'aiPath' && d.createdAt && Date.now() - d.createdAt < FRESH_PROJECTION_MS)) {
          chartRef.current?.timeScale().scrollToRealTime();
      }
  }, [drawings]);

  /** The last candle is off the right edge, and Lilith's forecast with it. */
  const [isAwayFromNow, setIsAwayFromNow] = useState(false);

  // Near the left edge of the loaded history: ask for the page before it.
  useEffect(() => {
      const ts = chartRef.current?.timeScale();
      if (!ts) return;
      const onRange = (range: { from: number; to: number } | null) => {
          // Right after a symbol change the view jumps around while it settles; that is not the user scrolling back.
          if (Date.now() - symbolChangedAtRef.current < SYMBOL_SETTLE_MS) return;
          setIsAwayFromNow(Boolean(range && range.to < dataLengthRef.current - 1));
          if (range && range.from < OLDER_EDGE_BARS) onNeedOlderRef.current?.();
      };
      ts.subscribeVisibleLogicalRangeChange(onRange);
      return () => ts.unsubscribeVisibleLogicalRangeChange(onRange);
  }, []);

  // A drawing tool owns the mouse: the chart must not pan, zoom or coast under the pen.
  useEffect(() => {
      const isFree = activeTool === 'cursor' && !dragState;
      chartRef.current?.applyOptions({
          handleScroll: isFree,
          handleScale: isFree,
          kineticScroll: { mouse: isFree, touch: isFree },
      });
  }, [activeTool, dragState]);

  // --- Rendering ---
  const redrawCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || !seriesRef.current) return;

      // Self-heal the backing buffer size every frame instead of relying only on
      // ResizeObserver, whose callback can lag a frame behind a layout change
      // (e.g. toggling the AI panel) — a stale canvas.width/height made ray /
      // extended-line / fib-fan overshoot far past the real chart edge.
      // The backing buffer follows the screen's pixel density, so lines stay crisp on Retina;
      // everything below draws in CSS pixels through `view` and the transform.
      const dpr = window.devicePixelRatio || 1;
      const view = { width: canvas.width / dpr, height: canvas.height / dpr };
      if (chartContainerRef.current) {
          const w = chartContainerRef.current.clientWidth;
          const h = chartContainerRef.current.clientHeight;
          if (w > 0 && h > 0 && (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr))) {
              canvas.width = Math.round(w * dpr);
              canvas.height = Math.round(h * dpr);
          }
          view.width = w;
          view.height = h;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, view.width, view.height);

      alerts?.forEach(a => {
           if (!a.isActive) return;
           const y = seriesRef.current!.priceToCoordinate(a.targetPrice);
           if (y) {
               const accent = accentHex();
               ctx.save();
               // A tag by the price scale, not a line across the candles: an alert is a bell, not a level.
               const right = view.width - (chartRef.current?.priceScale('right').width() ?? 0);
               const text = tr('алерт {0} {1}', a.condition === 'above' ? '↑' : '↓', formatPrice(a.targetPrice));
               ctx.font = '600 12px Inter, sans-serif';
               const width = ctx.measureText(text).width + 16;
               ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
               ctx.beginPath(); ctx.moveTo(right - width - 48, y); ctx.lineTo(right, y); ctx.stroke();
               ctx.setLineDash([]);
               ctx.fillStyle = accent;
               ctx.beginPath(); ctx.roundRect(right - width, y - 11, width, 22, 6); ctx.fill();
               ctx.fillStyle = '#0a0a0a';
               ctx.textBaseline = 'middle';
               ctx.fillText(text, right - width + 8, y + 0.5);
               ctx.restore();
           }
      });

      // Live brush preview — pixel-space path, drawn directly while dragging
      if (isDrawing && activeTool === 'brush' && brushPathRef.current.length > 1) {
          ctx.save();
          ctx.strokeStyle = accentHex();
          strokeFreehand(ctx, brushPathRef.current, 2);
          ctx.restore();
      }

      const allDrawings = [...drawings];
      const tempDrawing = tempDrawingRef.current;
      if (isDrawing && tempDrawing && dragState?.initialStart && dragState?.initialEnd && activeTool !== 'brush') {
          // Render temp drawing while dragging to create
          const tempStart = toLogic(tempDrawing.start.x, tempDrawing.start.y)!;
          const tempEnd = toLogic(tempDrawing.end.x, tempDrawing.end.y)!;
          const isPositionTool = activeTool === 'longPosition' || activeTool === 'shortPosition';
          const tempObj: any = { 
              id: 'temp', 
              tool: activeTool, 
              start: tempStart, 
              end: tempEnd, 
              style: { 
                  lineColor: '#ffffff', lineWidth: 2, lineStyle: 0, 
                  fillColor: '#ffffff', fillOpacity: 0.2, fillEnabled: true,
                  showLabel: false, fontSize: 12
              }
          };
          if (isPositionTool) {
              const isLong = activeTool === 'longPosition';
              const entry = tempStart.price;
              const sl = tempEnd.price;
              const risk = Math.abs(entry - sl);
              tempObj.entryPrice = entry;
              tempObj.stopLoss = sl;
              tempObj.takeProfit = isLong ? entry + risk * 2 : entry - risk * 2;
              tempObj.positionSide = isLong ? 'long' : 'short';
          }
          allDrawings.push(tempObj);
      }

      // Confine drawings to the plot area — without this, lines/shapes that
      // reach the edge (ray, extended line, fib fan, or just a trendline
      // dragged near the axis) render over the price-scale digits on the
      // right and the date labels on the bottom instead of stopping at them.
      const rightGutter = chartRef.current?.priceScale('right').width() ?? 0;
      const bottomGutter = chartRef.current?.timeScale().height() ?? 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, view.width - rightGutter), Math.max(0, view.height - bottomGutter));
      ctx.clip();

      // Price-scale marks for the selected shape sit over the axis, outside the clip: queue them for later.
      const axisMarks: (() => void)[] = [];

      allDrawings.forEach(d => {
          const p1 = toPixel(d.start.time, d.start.price);
          const p2 = toPixel(d.end.time, d.end.price);
          if (!p1 || !p2) return;

          const isSelected = d.id === selectedDrawingId;
          const isHovered = d.id === hoveredDrawingId;
          // Fallback defaults if style is missing
          const style = d.style || { lineColor: '#fff', lineWidth: 1, lineStyle: 0, fillColor: '#fff', fillOpacity: 0.1, fillEnabled: true, showLabel: false, fontSize: 12 };

          // Chalk reveal progress — 1 (fully drawn) unless this is a fresh AI drawing
          const chalkDuration = CHALK_DURATION[d.tool];
          let animProgress = 1;
          if (d.animate && d.createdAt && chalkDuration) {
              animProgress = Math.min(1, easeOutCubic((Date.now() - d.createdAt) / chalkDuration));
          }
          const isAnimating = animProgress < 1;

          ctx.save();
          ctx.strokeStyle = style.lineColor;
          ctx.lineWidth = style.lineWidth;
          ctx.setLineDash(style.lineStyle === 1 ? [5, 5] : style.lineStyle === 2 ? [2, 2] : []);

          // The projection shows selection by its corner handles; a glow boxed its translucent cone.
          if ((isSelected || isHovered) && d.tool !== 'aiPath') {
              ctx.shadowColor = style.lineColor;
              ctx.shadowBlur = 10;
          }

          ctx.beginPath();
          if (d.tool === 'trendline' || d.tool === 'arrow') {
              if (isAnimating) {
                  const ex = p1.x + (p2.x - p1.x) * animProgress;
                  const ey = p1.y + (p2.y - p1.y) * animProgress;
                  chalkStroke(ctx, p1.x, p1.y, ex, ey, style.lineColor, style.lineWidth);
              } else if (isAiDrawing(d)) {
                  drawChalkPolyline(ctx, [p1, p2], style.lineColor, style.lineWidth);
              } else {
                  ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
              }
              if (d.tool === 'arrow' && !isAnimating) {
                  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
                  ctx.beginPath(); ctx.moveTo(p2.x, p2.y);
                  ctx.lineTo(p2.x - 10 * Math.cos(angle - Math.PI/6), p2.y - 10 * Math.sin(angle - Math.PI/6));
                  ctx.lineTo(p2.x - 10 * Math.cos(angle + Math.PI/6), p2.y - 10 * Math.sin(angle + Math.PI/6));
                  ctx.fillStyle = style.lineColor; ctx.fill();
              }
          } else if (d.tool === 'rectangle') {
              const w = (p2.x - p1.x) * (isAnimating ? animProgress : 1);
              const h = p2.y - p1.y;

              if (style.fillEnabled !== false) {
                  ctx.fillStyle = hexToRgba(style.fillColor, (style.fillOpacity ?? 0.2) * animProgress);
                  ctx.fillRect(p1.x, p1.y, w, h);
              }

              if (isAnimating) {
                  chalkStroke(ctx, p1.x, p1.y, p1.x + w, p1.y, style.lineColor, style.lineWidth);
                  chalkStroke(ctx, p1.x, p1.y + h, p1.x + w, p1.y + h, style.lineColor, style.lineWidth);
              } else {
                  ctx.strokeRect(p1.x, p1.y, w, h);
              }

          } else if (d.tool === 'horizontal') {
              if (isAiDrawing(d)) {
                  // From the first touch to the axis, with a dot on every touch: the line shows why it is there.
                  const from = Math.max(0, Math.min(p1.x, view.width - rightGutter));
                  // Before the first touch the line is a hint, so scrolling back never loses the level.
                  ctx.save();
                  ctx.globalAlpha = 0.55 * animProgress; ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
                  ctx.beginPath(); ctx.moveTo(0, p1.y); ctx.lineTo(from, p1.y); ctx.stroke();
                  ctx.restore();
                  const to = from + (view.width - rightGutter - from) * animProgress;
                  drawChalkPolyline(ctx, [{ x: from, y: p1.y }, { x: (from + to) / 2, y: p1.y }, { x: to, y: p1.y }], style.lineColor, style.lineWidth);
                  ctx.fillStyle = style.lineColor;
                  d.touches?.forEach(t => {
                      const at = toPixel(t.time, t.price);
                      if (!at || at.x > to) return;
                      ctx.beginPath(); ctx.arc(at.x, at.y, 4, 0, Math.PI * 2); ctx.fill();
                  });
              } else {
                  ctx.moveTo(0, p1.y); ctx.lineTo(view.width, p1.y); ctx.stroke();
              }
          } else if (d.tool === 'vertical') {
              ctx.moveTo(p1.x, 0); ctx.lineTo(p1.x, view.height); ctx.stroke();
          } else if (d.tool === 'fibonacci') {
               const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
               const h = p2.y - p1.y;
               levels.forEach(l => {
                   const y = p1.y + h * l;
                   ctx.beginPath(); ctx.moveTo(p1.x, y); ctx.lineTo(p2.x, y); ctx.stroke();
                   ctx.fillStyle = style.lineColor; ctx.font = '10px sans-serif'; ctx.fillText(l.toString(), p1.x, y - 2);
               });
          } else if (d.tool === 'fibExtension') {
               // Extension levels beyond 100%, projected off the start→end swing
               const levels = [0, 0.382, 0.618, 1, 1.618, 2.618];
               const h = p2.y - p1.y;
               levels.forEach(l => {
                   const y = p1.y + h * l;
                   ctx.beginPath(); ctx.moveTo(p1.x, y); ctx.lineTo(p2.x, y); ctx.stroke();
                   ctx.fillStyle = style.lineColor; ctx.font = '10px sans-serif'; ctx.fillText((l * 100).toFixed(1) + '%', p1.x, y - 2);
               });
          } else if (d.tool === 'fibFan') {
               const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
               const rayLen = view.width + view.height;
               levels.forEach(l => {
                   const fy = p1.y + (p2.y - p1.y) * l;
                   const dx = p2.x - p1.x, dy = fy - p1.y;
                   const len = Math.hypot(dx, dy) || 1;
                   const scale = rayLen / len;
                   ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + dx * scale, p1.y + dy * scale); ctx.stroke();
               });
          } else if (d.tool === 'ray') {
               const dx = p2.x - p1.x, dy = p2.y - p1.y;
               const len = Math.hypot(dx, dy) || 1;
               const scale = (view.width + view.height) / len;
               if (isAnimating) {
                   chalkStroke(ctx, p1.x, p1.y, p1.x + dx * scale * animProgress, p1.y + dy * scale * animProgress, style.lineColor, style.lineWidth);
               } else {
                   ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + dx * scale, p1.y + dy * scale); ctx.stroke();
               }
          } else if (d.tool === 'extendedLine') {
               const dx = p2.x - p1.x, dy = p2.y - p1.y;
               const len = Math.hypot(dx, dy) || 1;
               const scale = (view.width + view.height) / len;
               ctx.moveTo(p1.x - dx * scale, p1.y - dy * scale);
               ctx.lineTo(p2.x + dx * scale, p2.y + dy * scale);
               ctx.stroke();
          } else if (d.tool === 'ellipse') {
               const cx = (p1.x + p2.x) / 2, cy = (p1.y + p2.y) / 2;
               const rx = Math.abs(p2.x - p1.x) / 2, ry = Math.abs(p2.y - p1.y) / 2;
               ctx.beginPath();
               ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
               if (style.fillEnabled !== false) { ctx.fillStyle = hexToRgba(style.fillColor, style.fillOpacity ?? 0.2); ctx.fill(); }
               ctx.stroke();
          } else if (d.tool === 'triangle') {
               const topX = (p1.x + p2.x) / 2;
               ctx.beginPath();
               ctx.moveTo(topX, p1.y);
               ctx.lineTo(p2.x, p2.y);
               ctx.lineTo(p1.x, p2.y);
               ctx.closePath();
               if (style.fillEnabled !== false) { ctx.fillStyle = hexToRgba(style.fillColor, style.fillOpacity ?? 0.2); ctx.fill(); }
               ctx.stroke();
          } else if (d.tool === 'aiPath') {
               // Scenario path: drawn leg by leg into the future, arrowhead once it lands.
               const pts = (d.points || []).map(pt => toExactPixel(pt.time, pt.price)).filter(pt => pt !== null) as Pt[];
               drawProjection(ctx, pts, animProgress, style.lineColor, style.lineWidth);
          } else if (d.tool === 'aiCircle') {
               drawChalkCircle(ctx, p1, AI_CIRCLE_RX, AI_CIRCLE_RY, animProgress, style.lineColor, style.lineWidth);
          } else if (d.tool === 'brush') {
               const pts = (d.points || []).map(pt => toExactPixel(pt.time, pt.price)).filter(pt => pt !== null) as { x: number, y: number }[];
               if (pts.length > 1) strokeFreehand(ctx, pts, ctx.lineWidth);
          } else if (d.tool === 'measure') {
               ctx.setLineDash([4, 4]);
               ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
               ctx.setLineDash([]);
               const priceDiff = d.end.price - d.start.price;
               const pctDiff = d.start.price !== 0 ? (priceDiff / d.start.price) * 100 : 0;
               const secDiff = d.end.time - d.start.time;
               const bars = data.length > 1 ? Math.round(Math.abs(secDiff) / ((data[data.length - 1].time - data[0].time) / (data.length - 1))) : 0;
               const label = `${priceDiff >= 0 ? '+' : ''}${priceDiff.toFixed(2)} (${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%)  ${bars} bars`;
               const lx = (p1.x + p2.x) / 2, ly = (p1.y + p2.y) / 2;
               ctx.font = '11px Inter';
               const textW = ctx.measureText(label).width;
               ctx.fillStyle = pctDiff >= 0 ? 'rgba(255,255,255,0.9)' : 'rgba(150,150,150,0.9)';
               ctx.fillRect(lx - textW / 2 - 6, ly - 20, textW + 12, 18);
               ctx.fillStyle = '#0a0a0a';
               ctx.fillText(label, lx - textW / 2, ly - 7);
          } else if (d.tool === 'text') {
              ctx.font = `${style.fontSize || 16}px Inter`;
              ctx.fillStyle = style.lineColor;
              ctx.fillText(d.text || "Text", p1.x, p1.y);
          } else if (d.tool === 'longPosition' || d.tool === 'shortPosition') {
              // Position tool — classic red/green with 4 control points
              const isLong = d.tool === 'longPosition';
              const entry = d.entryPrice ?? d.start.price;
              const sl = d.stopLoss ?? d.end.price;
              const tp = d.takeProfit ?? (isLong ? entry + (entry - sl) * 2 : entry - (sl - entry) * 2);
              
              const entryY = seriesRef.current!.priceToCoordinate(entry);
              const slY = seriesRef.current!.priceToCoordinate(sl);
              const tpY = seriesRef.current!.priceToCoordinate(tp);
              
              if (entryY != null && slY != null && tpY != null) {
                  const left = Math.min(p1.x, p2.x);
                  const right = Math.max(p1.x, p2.x, left + 250);
                  
                  // TP zone (profit) — green
                  ctx.save();
                  ctx.fillStyle = 'rgba(38, 166, 154, 0.12)';
                  ctx.fillRect(left, Math.min(entryY, tpY), right - left, Math.abs(tpY - entryY));
                  ctx.strokeStyle = 'rgba(38, 166, 154, 0.3)';
                  ctx.lineWidth = 1; ctx.setLineDash([]);
                  ctx.strokeRect(left, Math.min(entryY, tpY), right - left, Math.abs(tpY - entryY));
                  ctx.restore();
                  
                  // SL zone (loss) — red
                  ctx.save();
                  ctx.fillStyle = 'rgba(239, 83, 80, 0.12)';
                  ctx.fillRect(left, Math.min(entryY, slY), right - left, Math.abs(slY - entryY));
                  ctx.strokeStyle = 'rgba(239, 83, 80, 0.3)';
                  ctx.lineWidth = 1; ctx.setLineDash([]);
                  ctx.strokeRect(left, Math.min(entryY, slY), right - left, Math.abs(slY - entryY));
                  ctx.restore();
                  
                  // Entry line — solid white
                  ctx.save();
                  ctx.strokeStyle = '#ffffff';
                  ctx.lineWidth = 2;
                  ctx.setLineDash([]);
                  ctx.beginPath(); ctx.moveTo(left, entryY); ctx.lineTo(right, entryY); ctx.stroke();
                  ctx.restore();
                  
                  // TP line — green
                  ctx.save();
                  ctx.strokeStyle = '#26a69a';
                  ctx.lineWidth = 1.5;
                  ctx.setLineDash([5, 3]);
                  ctx.beginPath(); ctx.moveTo(left, tpY); ctx.lineTo(right, tpY); ctx.stroke();
                  ctx.restore();
                  
                  // SL line — red
                  ctx.save();
                  ctx.strokeStyle = '#ef5350';
                  ctx.lineWidth = 1.5;
                  ctx.setLineDash([5, 3]);
                  ctx.beginPath(); ctx.moveTo(left, slY); ctx.lineTo(right, slY); ctx.stroke();
                  ctx.restore();
                  
                  // Labels
                  const drawPositionLabel = (label: string, price: number, y: number, bgColor: string, textColor: string) => {
                      ctx.save();
                      const priceText = price.toFixed(price < 1 ? 6 : price < 100 ? 4 : 2);
                      const fullText = `${label}  ${priceText}`;
                      ctx.font = 'bold 10px Inter';
                      const tw = ctx.measureText(fullText).width;
                      ctx.fillStyle = bgColor;
                      ctx.beginPath();
                      ctx.roundRect(right - tw - 18, y - 9, tw + 14, 18, 3);
                      ctx.fill();
                      ctx.fillStyle = textColor;
                      ctx.textBaseline = 'middle';
                      ctx.fillText(fullText, right - tw - 12, y);
                      ctx.restore();
                  };
                  
                  drawPositionLabel(isLong ? 'LONG' : 'SHORT', entry, entryY, '#ffffff', '#000000');
                  drawPositionLabel('TP', tp, tpY, '#26a69a', '#ffffff');
                  drawPositionLabel('SL', sl, slY, '#ef5350', '#ffffff');
                  
                  // R:R ratio + P&L in profit zone center  
                  const risk = Math.abs(entry - sl);
                  const reward = Math.abs(tp - entry);
                  const rr = risk > 0 ? (reward / risk).toFixed(2) : '∞';
                  const profitPct = ((reward / entry) * 100).toFixed(2);
                  const lossPct = ((risk / entry) * 100).toFixed(2);
                  
                  ctx.save();
                  ctx.textBaseline = 'middle';
                  // Profit zone info 
                  const tpMidY = (Math.min(entryY, tpY) + Math.max(entryY, tpY)) / 2;
                  ctx.font = 'bold 10px Inter';
                  ctx.fillStyle = 'rgba(38, 166, 154, 0.7)';
                  ctx.fillText(`+${profitPct}%`, left + 8, tpMidY - 6);
                  ctx.font = '9px Inter';
                  ctx.fillStyle = 'rgba(38, 166, 154, 0.5)';
                  ctx.fillText(`R:R  1:${rr}`, left + 8, tpMidY + 8);
                  // Loss zone info
                  const slMidY = (Math.min(entryY, slY) + Math.max(entryY, slY)) / 2;
                  ctx.font = 'bold 10px Inter';
                  ctx.fillStyle = 'rgba(239, 83, 80, 0.7)';
                  ctx.fillText(`-${lossPct}%`, left + 8, slMidY);
                  ctx.restore();

                  // Draw anchor dots if selected (4 points: entry-left, entry-right, tp, sl)
                  if (isSelected) {
                      const drawAnchorDot = (ax: number, ay: number, color: string) => {
                          ctx.save();
                          ctx.fillStyle = color; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
                          ctx.beginPath(); ctx.arc(ax, ay, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                          ctx.restore();
                      };
                      drawAnchorDot(left, entryY, '#ffffff');
                      drawAnchorDot(right, entryY, '#ffffff');
                      drawAnchorDot((left + right) / 2, tpY, '#26a69a');
                      drawAnchorDot((left + right) / 2, slY, '#ef5350');
                  }
              }
          }
          ctx.restore();

          // Draw price labels on right side (price scale) for selected drawing or while drawing
          if (isSelected || d.id === 'temp') {
              const labelColor = accentHex();
              
              const drawPriceLabel = (price: number, y: number) => axisMarks.push(() => {
                  ctx.save();
                  const priceText = formatAxisPrice(price);
                  ctx.font = 'bold 11px Inter';
                  const textWidth = ctx.measureText(priceText).width;
                  const labelWidth = textWidth + 20; // Wider label
                  const labelHeight = 22;
                  const labelX = view.width - labelWidth - 3;
                  const labelY = y - labelHeight / 2;
                  
                  // Background
                  ctx.fillStyle = labelColor;
                  ctx.beginPath();
                  ctx.roundRect(labelX, labelY, labelWidth, labelHeight, 3);
                  ctx.fill();
                  
                  // Arrow pointing to line
                  ctx.beginPath();
                  ctx.moveTo(labelX, y);
                  ctx.lineTo(labelX - 6, y - 4);
                  ctx.lineTo(labelX - 6, y + 4);
                  ctx.closePath();
                  ctx.fill();
                  
                  // Text
                  ctx.fillStyle = '#ffffff';
                  ctx.textAlign = 'center';
                  ctx.textBaseline = 'middle';
                  ctx.fillText(priceText, labelX + labelWidth / 2, y);
                  ctx.restore();
              });
              
              // Draw range highlight between two prices
              const drawPriceRange = (y1: number, y2: number) => axisMarks.push(() => {
                  ctx.save();
                  const rangeWidth = 85; // Wider range
                  const rangeX = view.width - rangeWidth - 3;
                  const top = Math.min(y1, y2);
                  const bottom = Math.max(y1, y2);
                  const height = bottom - top;
                  
                  // Draw range background
                  ctx.fillStyle = accentRgba(0.12);
                  ctx.fillRect(rangeX, top, rangeWidth, height);
                  
                  // Draw range border
                  ctx.strokeStyle = labelColor;
                  ctx.lineWidth = 1;
                  ctx.setLineDash([]);
                  ctx.strokeRect(rangeX, top, rangeWidth, height);
                  ctx.restore();
              });
              
              // Draw labels based on tool type
              if (d.tool === 'horizontal') {
                  drawPriceLabel(d.start.price, p1.y);
              } else if (['trendline', 'arrow', 'rectangle', 'ellipse', 'triangle', 'ray', 'extendedLine', 'measure'].includes(d.tool)) {
                  // Draw range highlight first (below labels)
                  if (Math.abs(p1.y - p2.y) > 10) {
                      drawPriceRange(p1.y, p2.y);
                  }
                  // Show both start and end prices
                  drawPriceLabel(d.start.price, p1.y);
                  if (Math.abs(p1.y - p2.y) > 25) { // Only show second if not too close
                      drawPriceLabel(d.end.price, p2.y);
                  }
              } else if (d.tool === 'fibonacci') {
                  // Draw range for fib
                  drawPriceRange(p1.y, p2.y);
                  // Show fib levels prices
                  const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
                  const priceRange = d.end.price - d.start.price;
                  levels.forEach(l => {
                      const levelPrice = d.start.price + priceRange * l;
                      const y = p1.y + (p2.y - p1.y) * l;
                      drawPriceLabel(levelPrice, y);
                  });
              }
          }

          if (isSelected) {
              const drawAnchor = (x:number, y:number) => {
                  ctx.fillStyle = 'white'; ctx.strokeStyle = accentHex(); ctx.lineWidth = 2;
                  ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
              };
              if (d.tool === 'aiPath') {
                  (d.points ?? []).forEach(pt => {
                      const px = toExactPixel(pt.time, pt.price);
                      if (px) drawAnchor(px.x, px.y);
                  });
              } else if (!hasPoints(d)) {
                  drawAnchor(p1.x, p1.y);
                  drawAnchor(p2.x, p2.y);
              }
          }
      });

      // AI labels go last so no shape covers the words, and are stacked so no two overlap.
      // They end at the plot's right edge: past it the price scale covers them.
      const plotRight = view.width - rightGutter;
      const plotBottom = view.height - bottomGutter;
      /** A label whose price is off the screen waits at that edge with an arrow instead of vanishing. */
      const keepInView = (y: number) =>
          y < LABEL_EDGE_PX ? { y: LABEL_EDGE_PX, arrow: '↑ ' } : y > plotBottom - LABEL_EDGE_PX ? { y: plotBottom - LABEL_EDGE_PX, arrow: '↓ ' } : { y, arrow: '' };
      const tags: { text: string; x: number; y: number; color: string; alpha: number; align: 'left' | 'right' }[] = [];
      allDrawings.forEach(d => {
          if (!d.label && d.tool !== 'aiPath') return;
          const p1 = toPixel(d.start.time, d.start.price);
          const p2 = toPixel(d.end.time, d.end.price);
          if (!p1 || !p2) return;
          const duration = CHALK_DURATION[d.tool];
          const progress = d.animate && d.createdAt && duration ? Math.min(1, (Date.now() - d.createdAt) / duration) : 1;
          const alpha = labelAlpha(progress);
          // Words in chalk, the forecast in the accent: the shapes themselves are already in colour.
          const color = d.tool === 'aiPath' || !isAiDrawing(d) ? d.style?.lineColor ?? '#ffffff' : CHALK_TEXT;
          const text = d.label ?? '';
          if (d.tool === 'horizontal') {
              const at = keepInView(p1.y - 14);
              tags.push({ text: `${at.arrow}${text ? `${text} · ` : ''}${formatAxisPrice(d.start.price)}`, x: plotRight - 10, y: at.y, color, alpha, align: 'right' });
          } else if (d.tool === 'rectangle') {
              tags.push({ text, x: Math.min(p1.x, p2.x) + 6, y: Math.min(p1.y, p2.y) + 14, color: '#ffffff', alpha, align: 'left' });
          } else if (d.tool === 'aiCircle') {
              // The words belong to the circle: they leave the screen with it.
              if (p1.x > plotRight || p1.x < 0) return;
              tags.push({ text, x: p1.x + AI_CIRCLE_RX + 8, y: p1.y, color, alpha, align: 'left' });
          } else if (d.tool === 'aiPath') {
              // The answer to "where does price go": target price and move from now, on the arrow's tip.
              const from = d.points?.[0]?.price ?? d.start.price;
              const target = d.end.price;
              const pct = from ? ((target - from) / from) * 100 : 0;
              const move = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
              const end = toExactPixel(d.end.time, d.end.price) ?? p2;
              const isRightEdge = end.x > plotRight - 220;
              // The forecast scrolled away: its answer stays at the edge it left by.
              if (end.x < 0) return;
              const at = keepInView(end.y);
              const tagX = Math.min(end.x, plotRight) + (isRightEdge ? -12 : 12);
              tags.push({ text: `${at.arrow}${text ? `${text} · ` : ''}${formatAxisPrice(target)} (${move})${end.x > plotRight ? ' →' : ''}`, x: tagX, y: at.y, color, alpha, align: isRightEdge ? 'right' : 'left' });
              // Honest by default: every forecast carries what the backtest says it is worth.
              tags.push({ text: d.withinNoise ? NOISE_NOTE : COIN_NOTE, x: tagX, y: at.y + TAG_GAP, color: NOISE_NOTE_COLOR, alpha, align: isRightEdge ? 'right' : 'left' });
          } else {
              const isRightEdge = p2.x > plotRight - 180;
              tags.push({ text, x: isRightEdge ? p2.x - 10 : p2.x + 10, y: p2.y - 14, color, alpha, align: isRightEdge ? 'right' : 'left' });
          }
      });
      const stackedY = stackLabels(tags.map(t => t.y), TAG_GAP);
      tags.forEach((t, k) => drawTag(ctx, t.text, t.x, stackedY[k], t.color, t.alpha, t.align, plotRight - 8));
      ctx.restore();
      axisMarks.forEach(mark => mark());

      // Candle countdown right under the live price on the axis, so price and time-to-close read together.
      const lastCandle = data[data.length - 1];
      const priceY = lastCandle && seriesRef.current ? seriesRef.current.priceToCoordinate(lastCandle.close) : null;
      if (priceY !== null && priceY !== undefined && rightGutter > 0) {
          const top = priceY + COUNTDOWN_OFFSET_PX;
          if (top + COUNTDOWN_HEIGHT_PX < view.height - bottomGutter) {
              ctx.save();
              ctx.fillStyle = boardColor('--bg-panel', '#151515');
              ctx.fillRect(view.width - rightGutter, top, rightGutter, COUNTDOWN_HEIGHT_PX);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
              ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(axisCountdown(timeLeft), view.width - rightGutter / 2, top + COUNTDOWN_HEIGHT_PX / 2 + 0.5);
              ctx.restore();
          }
      }

      // Draw entry marker if present
      if (entryMarker && entryMarker.symbol === symbol && seriesRef.current) {
          const y = seriesRef.current.priceToCoordinate(entryMarker.price);
          if (y !== null) {
              ctx.save();
              // Draw horizontal line at entry price
              ctx.setLineDash([5, 5]);
              ctx.strokeStyle = '#00ff88';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(view.width, y);
              ctx.stroke();
              
              // Draw label
              ctx.setLineDash([]);
              ctx.fillStyle = '#00ff88';
              ctx.font = 'bold 11px Inter';
              const labelText = `Entry: $${entryMarker.price.toLocaleString()}`;
              const textWidth = ctx.measureText(labelText).width;
              
              // Background for label
              ctx.fillStyle = 'rgba(0, 255, 136, 0.2)';
              ctx.fillRect(10, y - 20, textWidth + 16, 18);
              ctx.strokeStyle = '#00ff88';
              ctx.lineWidth = 1;
              ctx.strokeRect(10, y - 20, textWidth + 16, 18);
              
              // Text
              ctx.fillStyle = '#00ff88';
              ctx.fillText(labelText, 18, y - 7);
              
              // Draw arrow marker
              ctx.beginPath();
              ctx.moveTo(view.width - 30, y);
              ctx.lineTo(view.width - 20, y - 8);
              ctx.lineTo(view.width - 20, y + 8);
              ctx.closePath();
              ctx.fill();
              
              ctx.restore();
          }
      }

      // Draw Volume Profile on the right side
      if (chartIndicatorSettings?.volumeProfile?.enabled && data.length > 0 && seriesRef.current) {
          const vpSettings = chartIndicatorSettings.volumeProfile;
          const rowCount = vpSettings.rowCount || 24;
          
          // Calculate price range from visible data
          const prices = data.map(d => [d.high, d.low]).flat();
          const minPrice = Math.min(...prices);
          const maxPrice = Math.max(...prices);
          const priceRange = maxPrice - minPrice;
          const priceStep = priceRange / rowCount;
          
          // Build volume profile - volume at each price level
          const volumeAtPrice: { price: number; volume: number }[] = [];
          for (let i = 0; i < rowCount; i++) {
              const levelPrice = minPrice + priceStep * i + priceStep / 2;
              volumeAtPrice.push({ price: levelPrice, volume: 0 });
          }
          
          // Assign candle volumes to price levels (simple: whole candle volume to close level)
          data.forEach(candle => {
              const candleVolume = candle.high - candle.low; // Use price range as volume proxy
              const levelIndex = Math.floor((candle.close - minPrice) / priceStep);
              if (levelIndex >= 0 && levelIndex < rowCount) {
                  volumeAtPrice[levelIndex].volume += candleVolume;
              }
          });
          
          // Find max volume and POC (Point of Control)
          const maxVolume = Math.max(...volumeAtPrice.map(v => v.volume));
          let pocIndex = 0;
          let pocVolume = 0;
          volumeAtPrice.forEach((v, i) => {
              if (v.volume > pocVolume) {
                  pocVolume = v.volume;
                  pocIndex = i;
              }
          });
          
          // Calculate Value Area (70% of total volume around POC)
          const totalVolume = volumeAtPrice.reduce((sum, v) => sum + v.volume, 0);
          const targetVolume = totalVolume * (vpSettings.valueAreaPercent / 100);
          let valueAreaVolume = volumeAtPrice[pocIndex].volume;
          let upperIndex = pocIndex;
          let lowerIndex = pocIndex;
          
          while (valueAreaVolume < targetVolume && (upperIndex < rowCount - 1 || lowerIndex > 0)) {
              const upperVol = upperIndex < rowCount - 1 ? volumeAtPrice[upperIndex + 1].volume : 0;
              const lowerVol = lowerIndex > 0 ? volumeAtPrice[lowerIndex - 1].volume : 0;
              
              if (upperVol >= lowerVol && upperIndex < rowCount - 1) {
                  upperIndex++;
                  valueAreaVolume += volumeAtPrice[upperIndex].volume;
              } else if (lowerIndex > 0) {
                  lowerIndex--;
                  valueAreaVolume += volumeAtPrice[lowerIndex].volume;
              }
          }
          
          // Draw volume profile bars on right side
          const profileWidth = 80; // Width of profile area
          const profileRight = view.width - 10; // Right edge position
          
          ctx.save();
          volumeAtPrice.forEach((level, i) => {
              const y = seriesRef.current!.priceToCoordinate(level.price);
              if (y === null) return;
              
              const barWidth = (level.volume / maxVolume) * profileWidth;
              const barHeight = Math.max(2, priceStep * 0.8 * (view.height / priceRange));
              const x = profileRight - barWidth;
              
              // Color based on POC, Value Area, or regular
              if (i === pocIndex) {
                  ctx.fillStyle = hexToRgba(vpSettings.pocColor, 0.8);
              } else if (i >= lowerIndex && i <= upperIndex) {
                  ctx.fillStyle = hexToRgba(vpSettings.valueAreaColor, 0.5);
              } else {
                  ctx.fillStyle = hexToRgba(vpSettings.volumeColor, 0.3);
              }
              
              ctx.fillRect(x, y - barHeight / 2, barWidth, barHeight);
              
              // POC line
              if (i === pocIndex) {
                  ctx.strokeStyle = vpSettings.pocColor;
                  ctx.lineWidth = 1;
                  ctx.setLineDash([3, 3]);
                  ctx.beginPath();
                  ctx.moveTo(0, y);
                  ctx.lineTo(profileRight - barWidth - 5, y);
                  ctx.stroke();
                  ctx.setLineDash([]);
                  
                  // POC label
                  ctx.font = '9px Inter';
                  ctx.fillStyle = vpSettings.pocColor;
                  ctx.fillText('POC', 5, y + 3);
              }
          });
          ctx.restore();
      }

  }, [drawings, selectedDrawingId, hoveredDrawingId, isDrawing, activeTool, alerts, entryMarker, symbol, chartIndicatorSettings, data, timeLeft]);

  useEffect(() => {
      let rafId: number;
      const loop = () => { redrawCanvas(); rafId = requestAnimationFrame(loop); };
      loop();
      return () => cancelAnimationFrame(rafId);
  }, [redrawCanvas]);

  useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
          if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
              onDeleteDrawing(selectedDrawingId);
              setSelectedDrawingId(null);
          }
      };
      window.addEventListener('keydown', handleKey);
      return () => window.removeEventListener('keydown', handleKey);
  }, [selectedDrawingId]);

  const selectedDrawing = drawings.find(d => d.id === selectedDrawingId);
  // The settings bar is position: fixed, so convert the shape's chart pixels into window pixels,
  // then put the bar just above the shape, or below it when the chart header is in the way.
  const popupPos = (() => {
      if (!selectedDrawing || !chartContainerRef.current) return null;
      const a = toPixel(selectedDrawing.start.time, selectedDrawing.start.price);
      const b = toPixel(selectedDrawing.end.time, selectedDrawing.end.price);
      if (!a || !b) return null;
      const rect = chartContainerRef.current.getBoundingClientRect();
      const top = rect.top + Math.min(a.y, b.y);
      const bottom = rect.top + Math.max(a.y, b.y);
      const above = top - POPUP_GAP_PX - POPUP_HEIGHT_PX;
      const y = above > rect.top + CHART_HEADER_PX ? above : bottom + POPUP_GAP_PX;
      return { x: rect.left + Math.min(a.x, b.x), y };
  })();

  // Wrapper for onUpdateDrawing to save style defaults
  const handleUpdateDrawing = useCallback((id: string, updates: Partial<DrawingObject>) => {
    onUpdateDrawing(id, updates);
    // If style is being updated, save it as new default
    if (updates.style) {
      saveDrawingDefaults(updates.style);
    }
  }, [onUpdateDrawing, saveDrawingDefaults]);

  return (
    <div className="relative w-full h-full group" onContextMenu={e => e.preventDefault()}>
        {selectedDrawing && popupPos && (
            <DrawingSettingsPopup 
                drawing={selectedDrawing} 
                position={popupPos} 
                onUpdate={handleUpdateDrawing}
                onDelete={(id) => { onDeleteDrawing(id); setSelectedDrawingId(null); }}
                onDuplicate={(d) => onAddDrawing({...d, id: Date.now().toString(), start: {...d.start, time: d.start.time + 3600}, end: {...d.end, time: d.end.time + 3600}})}
                onClose={() => setSelectedDrawingId(null)}
            />
        )}
        
        <div className="absolute top-2 sm:top-4 left-2 sm:left-4 z-20 pointer-events-none text-xs tabular-nums">
             <h1 className="text-sm sm:text-lg font-semibold text-white mb-0.5 sm:mb-1">{symbol} <span className="hidden font-normal text-[var(--text-secondary)] sm:inline">{CHART_TYPE_LABEL[chartType] ?? chartType}</span> <span className="text-[var(--tb-accent)] tabular-nums">{data.length > 0 && data[data.length-1]?.close != null ? formatPrice(data[data.length-1].close) : ''}</span></h1>
             <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6 mt-0.5 sm:mt-1">
                {ohlc && (
                    <div className="flex space-x-2 sm:space-x-3 text-[10px] sm:text-[11px]">
                        <span className="text-gray-500">O <span className="text-white">{ohlc.o}</span></span>
                        <span className="text-gray-500">H <span className="text-white">{ohlc.h}</span></span>
                        <span className="text-gray-500">L <span className="text-white">{ohlc.l}</span></span>
                        <span className="text-gray-500">C <span className="text-white">{ohlc.c}</span></span>
                        <span className={`${ohlc.change >= 0 ? 'text-green-400' : 'text-red-400'}`}>{ohlc.change >= 0 ? '+' : ''}{ohlc.change.toFixed(2)}%</span>
                    </div>
                )}
                <div className="flex items-center gap-1 sm:gap-2 text-[11px] sm:text-xs w-fit">
                    <span className="text-[var(--text-secondary)]">{tr('Свеча закроется через')}</span>
                    <span className={`${timeLeft === '00:00' ? 'text-orange-400' : 'text-gray-300'}`}>{timeLeft}</span>
                </div>
            </div>
            
            {/* Trade Buttons & Indicators */}
            <div className="flex flex-col gap-1 mt-2 pointer-events-auto">
                {/* Trade Buttons Row */}
                {onBuy && onSell && (
                    <div className="flex items-center gap-1">
                        <button
                            onClick={onSell}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-[11px] font-medium rounded transition-colors"
                        >
                            <span>{tr('Продать')}</span>
                            <span className="font-mono text-[10px] opacity-90">{currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </button>
                        <button
                            onClick={onBuy}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-green-600 hover:bg-green-500 text-white text-[11px] font-medium rounded transition-colors"
                        >
                            <span>{tr('Купить')}</span>
                            <span className="font-mono text-[10px] opacity-90">{currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </button>
                    </div>
                )}
                
                {/* Indicators Button with dropdown (below trade buttons) */}
                <div className="relative">
                    <button
                        onClick={() => setShowActiveIndicatorsMenu(!showActiveIndicatorsMenu)}
                        className="flex items-center gap-1.5 px-2 py-1 bg-[#111]/90 border border-[#333] rounded text-[11px] text-gray-300 hover:text-white hover:border-gray-500 transition-all"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                        </svg>
                        <span>{tr('Индикаторы')}</span>
                        <span className="text-gray-500 text-[10px]">
                            ({indicators.filter(i => i.active).length + 
                              (chartIndicatorSettings?.volumeProfile?.enabled ? 1 : 0) +
                              (chartIndicatorSettings?.vwap?.enabled ? 1 : 0) +
                              (chartIndicatorSettings?.bollinger?.enabled ? 1 : 0) +
                              (chartIndicatorSettings?.volume?.enabled ? 1 : 0)})
                        </span>
                        <svg className={`w-3 h-3 transition-transform ${showActiveIndicatorsMenu ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>
                    
                    {/* Dropdown Menu */}
                    {showActiveIndicatorsMenu && (
                        <>
                            <div className="fixed inset-0 z-40" onClick={() => setShowActiveIndicatorsMenu(false)} />
                            <div className="absolute top-full left-0 mt-1 w-64 bg-[#0a0a0a] border border-[var(--border-color)] rounded-lg shadow-xl z-50 overflow-hidden">
                                <div className="p-2 border-b border-[var(--border-color)] flex justify-between items-center">
                                    <span className="text-xs text-gray-400">{tr('Активные индикаторы')}</span>
                                    <button
                                        onClick={() => { setShowActiveIndicatorsMenu(false); setShowIndicatorsModal(true); }}
                                        className="text-[10px] text-[var(--accent-blue)] hover:text-white flex items-center gap-1"
                                    >
                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                        </svg>
                                        {tr('Добавить')}
                                    </button>
                                </div>
                                <div className="max-h-[300px] overflow-y-auto">
                                    {/* SMA/EMA/RSI */}
                                    {indicators.filter(ind => ind.active).map(ind => (
                                        <div key={ind.id} className="flex items-center justify-between px-3 py-2 hover:bg-[#1a1a1a] border-b border-[#1a1a1a]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded" style={{ backgroundColor: ind.color }} />
                                                <span className="text-xs text-white">{ind.type}({ind.period})</span>
                                            </div>
                                            {onToggleIndicator && (
                                                <button 
                                                    onClick={() => onToggleIndicator(ind.id)}
                                                    className="text-gray-500 hover:text-red-400 transition-colors"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                    
                                    {/* Volume Profile */}
                                    {chartIndicatorSettings?.volumeProfile?.enabled && (
                                        <div className="flex items-center justify-between px-3 py-2 hover:bg-[#1a1a1a] border-b border-[#1a1a1a]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded bg-blue-500" />
                                                <span className="text-xs text-white">{tr('Профиль объёма')}</span>
                                            </div>
                                            {onChartIndicatorToggle && (
                                                <button 
                                                    onClick={() => onChartIndicatorToggle('volumeProfile', false)}
                                                    className="text-gray-500 hover:text-red-400 transition-colors"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    
                                    {/* VWAP */}
                                    {chartIndicatorSettings?.vwap?.enabled && (
                                        <div className="flex items-center justify-between px-3 py-2 hover:bg-[#1a1a1a] border-b border-[#1a1a1a]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded" style={{ backgroundColor: chartIndicatorSettings.vwap.color }} />
                                                <span className="text-xs text-white">VWAP</span>
                                            </div>
                                            {onChartIndicatorToggle && (
                                                <button 
                                                    onClick={() => onChartIndicatorToggle('vwap', false)}
                                                    className="text-gray-500 hover:text-red-400 transition-colors"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    
                                    {/* Bollinger */}
                                    {chartIndicatorSettings?.bollinger?.enabled && (
                                        <div className="flex items-center justify-between px-3 py-2 hover:bg-[#1a1a1a] border-b border-[#1a1a1a]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded" style={{ backgroundColor: chartIndicatorSettings.bollinger.color }} />
                                                <span className="text-xs text-white">Bollinger({chartIndicatorSettings.bollinger.period})</span>
                                            </div>
                                            {onChartIndicatorToggle && (
                                                <button 
                                                    onClick={() => onChartIndicatorToggle('bollinger', false)}
                                                    className="text-gray-500 hover:text-red-400 transition-colors"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    
                                    {/* Volume */}
                                    {chartIndicatorSettings?.volume?.enabled && (
                                        <div className="flex items-center justify-between px-3 py-2 hover:bg-[#1a1a1a]">
                                            <div className="flex items-center gap-2">
                                                <div className="w-3 h-3 rounded bg-amber-500" />
                                                <span className="text-xs text-white">{tr('Объём')}</span>
                                            </div>
                                            {onChartIndicatorToggle && (
                                                <button 
                                                    onClick={() => onChartIndicatorToggle('volume', false)}
                                                    className="text-gray-500 hover:text-red-400 transition-colors"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                    </svg>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    
                                    {/* Empty state */}
                                    {indicators.filter(i => i.active).length === 0 && 
                                     !chartIndicatorSettings?.volumeProfile?.enabled &&
                                     !chartIndicatorSettings?.vwap?.enabled &&
                                     !chartIndicatorSettings?.bollinger?.enabled &&
                                     !chartIndicatorSettings?.volume?.enabled && (
                                        <div className="px-3 py-4 text-center text-xs text-gray-500">
                                            No active indicators
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>

            </div>
        </div>

        {/* Chart container */}
        <div 
            ref={chartContainerRef} 
            className={`w-full h-full ${activeTool !== 'cursor' ? 'touch-none' : 'touch-auto'}`}
            onMouseDown={(e) => {
                if (activeTool !== 'cursor' || drawings.length > 0 || isPickingTime) {
                    handleMouseDown(e);
                }
            }}
            onMouseMove={handleMouseMove}
            onTouchStart={(e) => {
                // Only handle touch for drawing tools and replay picking, let chart handle otherwise
                if (activeTool !== 'cursor' || isPickingTime) {
                    e.preventDefault();
                    handleMouseDown(e as any);
                } else if (drawings.length > 0) {
                    // Check if touching a drawing
                    const touch = e.touches[0];
                    const rect = chartContainerRef.current?.getBoundingClientRect();
                    if (rect) {
                        const x = touch.clientX - rect.left;
                        const y = touch.clientY - rect.top;
                        const hit = hitTest(x, y);
                        if (hit && !isAiDrawing(drawings.find(dr => dr.id === hit.id)!)) {
                            e.preventDefault();
                            handleMouseDown(e as any);
                        }
                    }
                }
            }}
            onTouchMove={(e) => {
                if (dragState || isDrawing) {
                    e.preventDefault();
                    handleMouseMove(e as any);
                }
            }}
            onTouchEnd={(e) => {
                if (dragState || isDrawing) {
                    e.preventDefault();
                    // Use last touch position for touchend
                    const lastTouch = (e as React.TouchEvent).changedTouches?.[0];
                    if (lastTouch && chartContainerRef.current) {
                        const rect = chartContainerRef.current.getBoundingClientRect();
                        const fakeEvent = {
                            clientX: lastTouch.clientX,
                            clientY: lastTouch.clientY,
                            touches: [lastTouch],
                            stopPropagation: () => {},
                        } as any;
                        handleMouseUp(fakeEvent);
                    } else {
                        handleMouseUp(e as any);
                    }
                }
            }}
        />
        
        {isAwayFromNow && (
            <button type="button" onClick={() => chartRef.current?.timeScale().scrollToRealTime()}
                className="absolute bottom-12 right-24 z-30 h-9 rounded-lg bg-[#1a1a1a] px-3 text-xs font-medium text-white shadow-lg hover:bg-[#252525]">
                {tr('К последней свече →')}
            </button>
        )}

        {/* Canvas overlay for drawings - always pointer-events none */}
        <canvas 
            ref={canvasRef} 
            className="absolute top-0 left-0 z-10 w-full h-full pointer-events-none"
        />
        
        {/* Indicators Modal */}
        {showIndicatorsModal && (
            <>
                <div className="fixed inset-0 bg-black/60 z-[200]" onClick={() => setShowIndicatorsModal(false)} />
                <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-[450px] max-h-[80vh] bg-[#0a0a0a] border border-[var(--border-color)] rounded-xl shadow-2xl z-[201] overflow-hidden flex flex-col">
                    <div className="p-4 border-b border-[var(--border-color)] flex justify-between items-center">
                        <h2 className="text-white font-semibold flex items-center gap-2">
                            <svg className="w-5 h-5 text-[var(--accent-blue)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                            </svg>
                            {tr('Индикаторы')}
                        </h2>
                        <button 
                            onClick={() => setShowIndicatorsModal(false)}
                            className="text-gray-500 hover:text-white transition-colors p-1"
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                    
                    <div className="p-4 overflow-y-auto flex-1 space-y-4">
                        {/* Moving Averages */}
                        <div>
                            <h3 className="text-xs text-gray-500 font-semibold mb-2">{tr('Скользящие средние')}</h3>
                            <div className="space-y-2">
                                {indicators.map(ind => (
                                    <div 
                                        key={ind.id}
                                        className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                                            ind.active 
                                                ? 'bg-[var(--accent-blue)]/10 border-[var(--accent-blue)]/50' 
                                                : 'bg-[#111] border-[#222] hover:border-[#333]'
                                        }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <div 
                                                className="w-8 h-8 rounded-lg flex items-center justify-center"
                                                style={{ background: `linear-gradient(135deg, ${ind.color}, ${ind.color}88)` }}
                                            >
                                                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                                                </svg>
                                            </div>
                                            <div>
                                                <p className="text-white text-sm font-medium">{ind.type}({ind.period})</p>
                                                <p className="text-[10px] text-gray-500">
                                                    {ind.type === 'SMA' ? 'Simple Moving Average' : 
                                                     ind.type === 'EMA' ? 'Exponential Moving Average' : 
                                                     'Relative Strength Index'}
                                                </p>
                                            </div>
                                        </div>
                                        <label className="relative inline-flex items-center cursor-pointer">
                                            <input 
                                                type="checkbox" 
                                                checked={ind.active}
                                                onChange={() => onToggleIndicator?.(ind.id)}
                                                className="sr-only peer" 
                                            />
                                            <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-blue)]"></div>
                                        </label>
                                    </div>
                                ))}
                            </div>
                        </div>
                        
                        {/* Chart Overlays */}
                        <div>
                            <h3 className="text-xs text-gray-500 font-semibold mb-2">{tr('Поверх графика')}</h3>
                            <div className="space-y-2">
                                {/* Volume Profile */}
                                <div className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                                    chartIndicatorSettings?.volumeProfile?.enabled 
                                        ? 'bg-white/[0.04] border-[var(--tb-accent)]' 
                                        : 'bg-[#111] border-[#222] hover:border-[#333]'
                                }`}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center">
                                            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                                            </svg>
                                        </div>
                                        <div>
                                            <p className="text-white text-sm font-medium">{tr('Профиль объёма')}</p>
                                            <p className="text-[10px] text-gray-500">{tr('Объём по ценовым уровням')}</p>
                                        </div>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            checked={chartIndicatorSettings?.volumeProfile?.enabled ?? false}
                                            onChange={(e) => onChartIndicatorToggle?.('volumeProfile', e.target.checked)}
                                            className="sr-only peer" 
                                        />
                                        <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-blue)]"></div>
                                    </label>
                                </div>
                                
                                {/* VWAP */}
                                <div className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                                    chartIndicatorSettings?.vwap?.enabled 
                                        ? 'bg-white/[0.04] border-[var(--tb-accent)]' 
                                        : 'bg-[#111] border-[#222] hover:border-[#333]'
                                }`}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center">
                                            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                                            </svg>
                                        </div>
                                        <div>
                                            <p className="text-white text-sm font-medium">VWAP</p>
                                            <p className="text-[10px] text-gray-500">{tr('Средняя цена, взвешенная по объёму')}</p>
                                        </div>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            checked={chartIndicatorSettings?.vwap?.enabled ?? false}
                                            onChange={(e) => onChartIndicatorToggle?.('vwap', e.target.checked)}
                                            className="sr-only peer" 
                                        />
                                        <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-blue)]"></div>
                                    </label>
                                </div>
                                
                                {/* Bollinger Bands */}
                                <div className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                                    chartIndicatorSettings?.bollinger?.enabled 
                                        ? 'bg-green-500/10 border-green-500/50' 
                                        : 'bg-[#111] border-[#222] hover:border-[#333]'
                                }`}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center">
                                            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                            </svg>
                                        </div>
                                        <div>
                                            <p className="text-white text-sm font-medium">{tr('Полосы Боллинджера')}</p>
                                            <p className="text-[10px] text-gray-500">{tr('Полосы волатильности')}</p>
                                        </div>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            checked={chartIndicatorSettings?.bollinger?.enabled ?? false}
                                            onChange={(e) => onChartIndicatorToggle?.('bollinger', e.target.checked)}
                                            className="sr-only peer" 
                                        />
                                        <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-blue)]"></div>
                                    </label>
                                </div>
                            </div>
                        </div>
                        
                        {/* Lower Indicators */}
                        <div>
                            <h3 className="text-xs text-gray-500 font-semibold mb-2">{tr('Нижние панели')}</h3>
                            <div className="space-y-2">
                                {/* Volume */}
                                <div className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                                    chartIndicatorSettings?.volume?.enabled 
                                        ? 'bg-amber-500/10 border-amber-500/50' 
                                        : 'bg-[#111] border-[#222] hover:border-[#333]'
                                }`}>
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-center">
                                            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                                            </svg>
                                        </div>
                                        <div>
                                            <p className="text-white text-sm font-medium">{tr('Объём')}</p>
                                            <p className="text-[10px] text-gray-500">{tr('Столбцы объёма торгов')}</p>
                                        </div>
                                    </div>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input 
                                            type="checkbox" 
                                            checked={chartIndicatorSettings?.volume?.enabled ?? false}
                                            onChange={(e) => onChartIndicatorToggle?.('volume', e.target.checked)}
                                            className="sr-only peer" 
                                        />
                                        <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-blue)]"></div>
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>
                    
                    <div className="p-4 border-t border-[var(--border-color)]">
                        <button
                            onClick={() => setShowIndicatorsModal(false)}
                            className="w-full py-2 bg-[var(--accent-blue)] text-white font-medium rounded-lg hover:opacity-90 transition-colors"
                        >
                            {tr('Готово')}
                        </button>
                    </div>
                </div>
            </>
        )}
        
        {/* Position Overlays with info/buttons - positioned using chart coordinates */}
        {positions.map(pos => {
            const coords = positionCoords.get(pos.id);
            if (!coords || coords.entryY === null) return null;
            
            const pnl = pos.side === 'long' 
                ? (currentPrice - pos.entryPrice) * pos.quantity
                : (pos.entryPrice - currentPrice) * pos.quantity;
            const pnlPercent = ((pos.side === 'long' 
                ? (currentPrice - pos.entryPrice) 
                : (pos.entryPrice - currentPrice)) / pos.entryPrice) * 100;
            const isProfit = pnl >= 0;
            
            // Calculate SL/TP PnL
            const slPnl = pos.stopLoss ? (pos.side === 'long' 
                ? (pos.stopLoss - pos.entryPrice) * pos.quantity
                : (pos.entryPrice - pos.stopLoss) * pos.quantity) : 0;
            const tpPnl = pos.takeProfit ? (pos.side === 'long'
                ? (pos.takeProfit - pos.entryPrice) * pos.quantity
                : (pos.entryPrice - pos.takeProfit) * pos.quantity) : 0;
            
            return (
                <React.Fragment key={pos.id}>
                    {/* Entry line overlay */}
                    <div 
                        className="absolute left-0 right-14 pointer-events-auto z-20"
                        style={{ top: coords.entryY }}
                    >
                        {/* Position info badge */}
                        <div className={`absolute left-2 -top-3 px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 ${
                            pos.side === 'long' ? 'bg-green-500/90 text-white' : 'bg-red-500/90 text-white'
                        }`}>
                            <span>{pos.side === 'long' ? '▲ LONG' : '▼ SHORT'}</span>
                            <span className="opacity-70">@ ${pos.entryPrice.toFixed(2)}</span>
                            <span className="ml-1">x{pos.quantity}</span>
                            <button 
                                onClick={() => onClosePosition?.(pos.id)}
                                className="ml-1 p-0.5 hover:bg-white/20 rounded"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                            </button>
                        </div>
                        
                        {/* PnL badge - moved left */}
                        <div className={`absolute right-2 -top-3 px-2 py-0.5 rounded text-[10px] font-semibold font-mono ${
                            isProfit ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                        }`}>
                            {isProfit ? '+' : ''}{pnl.toFixed(2)} USD ({pnlPercent.toFixed(2)}%)
                        </div>
                        
                        {/* Action buttons - drag to place SL/TP */}
                        {(!pos.stopLoss || !pos.takeProfit) && (
                            <div className="absolute left-1/2 -translate-x-1/2 -bottom-5 flex gap-1">
                                {!pos.stopLoss && (
                                    <button
                                        className="px-2 py-0.5 bg-red-500/80 hover:bg-red-500 text-white text-[9px] font-semibold rounded cursor-grab active:cursor-grabbing"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            // Create initial SL at entry price and start dragging
                                            const initialSL = pos.side === 'long' 
                                                ? pos.entryPrice * 0.98  // 2% below for long
                                                : pos.entryPrice * 1.02; // 2% above for short
                                            onUpdatePosition?.(pos.id, { stopLoss: initialSL });
                                            setDraggingSlTp({ posId: pos.id, type: 'sl', startY: e.clientY, isNew: true });
                                            chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                                        }}
                                        onTouchStart={(e) => {
                                            e.stopPropagation();
                                            const touch = e.touches[0];
                                            const initialSL = pos.side === 'long' 
                                                ? pos.entryPrice * 0.98 
                                                : pos.entryPrice * 1.02;
                                            onUpdatePosition?.(pos.id, { stopLoss: initialSL });
                                            setDraggingSlTp({ posId: pos.id, type: 'sl', startY: touch.clientY, isNew: true });
                                            chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                                        }}
                                    >
                                        + SL ↕
                                    </button>
                                )}
                                {!pos.takeProfit && (
                                    <button
                                        className="px-2 py-0.5 bg-green-500/80 hover:bg-green-500 text-white text-[9px] font-semibold rounded cursor-grab active:cursor-grabbing"
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            // Create initial TP at entry price and start dragging
                                            const initialTP = pos.side === 'long'
                                                ? pos.entryPrice * 1.02  // 2% above for long
                                                : pos.entryPrice * 0.98; // 2% below for short
                                            onUpdatePosition?.(pos.id, { takeProfit: initialTP });
                                            setDraggingSlTp({ posId: pos.id, type: 'tp', startY: e.clientY, isNew: true });
                                            chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                                        }}
                                        onTouchStart={(e) => {
                                            e.stopPropagation();
                                            const touch = e.touches[0];
                                            const initialTP = pos.side === 'long'
                                                ? pos.entryPrice * 1.02
                                                : pos.entryPrice * 0.98;
                                            onUpdatePosition?.(pos.id, { takeProfit: initialTP });
                                            setDraggingSlTp({ posId: pos.id, type: 'tp', startY: touch.clientY, isNew: true });
                                            chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                                        }}
                                    >
                                        + TP ↕
                                    </button>
                                )}
                            </div>
                        )}
                    </div>
                    
                    {/* Stop Loss draggable overlay */}
                    {pos.stopLoss && coords.slY !== undefined && (
                        <div 
                            className="absolute left-0 right-14 pointer-events-auto z-20 cursor-ns-resize group"
                            style={{ top: coords.slY }}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDraggingSlTp({ posId: pos.id, type: 'sl', startY: e.clientY, startPrice: pos.stopLoss! });
                                chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                            }}
                            onTouchStart={(e) => {
                                e.stopPropagation();
                                const touch = e.touches[0];
                                setDraggingSlTp({ posId: pos.id, type: 'sl', startY: touch.clientY, startPrice: pos.stopLoss! });
                                chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                            }}
                        >
                            <div className="h-1 bg-red-500/50 group-hover:bg-red-500/80 transition-colors" />
                            <div className="absolute left-2 -top-3 px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-2 bg-red-500/90 text-white">
                                <svg className="w-3 h-3 cursor-grab" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M8 6h2v2H8V6zm6 0h2v2h-2V6zM8 11h2v2H8v-2zm6 0h2v2h-2v-2zm-6 5h2v2H8v-2zm6 0h2v2h-2v-2z"/>
                                </svg>
                                <span>SL @ ${pos.stopLoss.toFixed(2)}</span>
                                <span className={`${slPnl >= 0 ? 'text-green-300' : 'text-red-200'}`}>
                                    ({slPnl >= 0 ? '+' : ''}{slPnl.toFixed(2)})
                                </span>
                            </div>
                        </div>
                    )}
                    
                    {/* Take Profit draggable overlay */}
                    {pos.takeProfit && coords.tpY !== undefined && (
                        <div 
                            className="absolute left-0 right-14 pointer-events-auto z-20 cursor-ns-resize group"
                            style={{ top: coords.tpY }}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDraggingSlTp({ posId: pos.id, type: 'tp', startY: e.clientY, startPrice: pos.takeProfit! });
                                chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                            }}
                            onTouchStart={(e) => {
                                e.stopPropagation();
                                const touch = e.touches[0];
                                setDraggingSlTp({ posId: pos.id, type: 'tp', startY: touch.clientY, startPrice: pos.takeProfit! });
                                chartRef.current?.applyOptions({ handleScroll: false, handleScale: false });
                            }}
                        >
                            <div className="h-1 bg-green-500/50 group-hover:bg-green-500/80 transition-colors" />
                            <div className="absolute left-2 -top-3 px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-2 bg-green-500/90 text-white">
                                <svg className="w-3 h-3 cursor-grab" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M8 6h2v2H8V6zm6 0h2v2h-2V6zM8 11h2v2H8v-2zm6 0h2v2h-2v-2zm-6 5h2v2H8v-2zm6 0h2v2h-2v-2z"/>
                                </svg>
                                <span>TP @ ${pos.takeProfit.toFixed(2)}</span>
                                <span className={`${tpPnl >= 0 ? 'text-green-200' : 'text-red-300'}`}>
                                    ({tpPnl >= 0 ? '+' : ''}{tpPnl.toFixed(2)})
                                </span>
                            </div>
                        </div>
                    )}
                </React.Fragment>
            );
        })}
        
        {/* Global mouse/touch handlers for SL/TP drag */}
        {draggingSlTp && (
            <div 
                className="fixed inset-0 z-50 cursor-ns-resize"
                onMouseMove={(e) => {
                    if (!draggingSlTp || !seriesRef.current) return;
                    const rect = chartContainerRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const y = e.clientY - rect.top;
                    const newPrice = seriesRef.current.coordinateToPrice(y as Coordinate);
                    if (newPrice !== null) {
                        lastDragPriceRef.current = newPrice as number;
                        const update = draggingSlTp.type === 'sl' 
                            ? { stopLoss: newPrice as number }
                            : { takeProfit: newPrice as number };
                        onUpdatePosition?.(draggingSlTp.posId, update);
                    }
                }}
                onMouseUp={() => {
                    const dragInfo = draggingSlTpRef.current;
                    const finalPrice = lastDragPriceRef.current;
                    console.log('MouseUp', { dragInfo, finalPrice, dontShowConfirmation });
                    
                    if (dragInfo && finalPrice) {
                        if (dontShowConfirmation) {
                            // Already confirmed - just save
                            console.log('Skipping confirmation');
                        } else {
                            // Show confirmation modal
                            console.log('Showing confirmation modal');
                            setPendingSlTp({ 
                                posId: dragInfo.posId, 
                                type: dragInfo.type, 
                                price: finalPrice,
                                originalPrice: dragInfo.isNew ? undefined : dragInfo.startPrice 
                            });
                        }
                    }
                    setDraggingSlTp(null);
                    lastDragPriceRef.current = null;
                    chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
                }}
                onTouchMove={(e) => {
                    if (!draggingSlTp || !seriesRef.current) return;
                    const rect = chartContainerRef.current?.getBoundingClientRect();
                    if (!rect) return;
                    const touch = e.touches[0];
                    const y = touch.clientY - rect.top;
                    const newPrice = seriesRef.current.coordinateToPrice(y as Coordinate);
                    if (newPrice !== null) {
                        lastDragPriceRef.current = newPrice as number;
                        const update = draggingSlTp.type === 'sl' 
                            ? { stopLoss: newPrice as number }
                            : { takeProfit: newPrice as number };
                        onUpdatePosition?.(draggingSlTp.posId, update);
                    }
                }}
                onTouchEnd={() => {
                    const dragInfo = draggingSlTpRef.current;
                    const finalPrice = lastDragPriceRef.current;
                    
                    if (dragInfo && finalPrice) {
                        if (dontShowConfirmation) {
                            // Already confirmed - just save
                        } else {
                            // Show confirmation modal
                            setPendingSlTp({ 
                                posId: dragInfo.posId, 
                                type: dragInfo.type, 
                                price: finalPrice,
                                originalPrice: dragInfo.isNew ? undefined : dragInfo.startPrice 
                            });
                        }
                    }
                    setDraggingSlTp(null);
                    lastDragPriceRef.current = null;
                    chartRef.current?.applyOptions({ handleScroll: true, handleScale: true });
                }}
            />
        )}
        
        {/* SL/TP Confirmation Modal */}
        {pendingSlTp && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm">
                <div className="bg-[#1a1a1a] border border-[#333] rounded-2xl shadow-2xl w-[300px] overflow-hidden">
                    {/* Header */}
                    <div className={`px-4 py-3 ${
                        pendingSlTp.type === 'sl' ? 'bg-red-500/20' : 'bg-green-500/20'
                    }`}>
                        <h3 className={`font-semibold text-lg ${
                            pendingSlTp.type === 'sl' ? 'text-red-400' : 'text-green-400'
                        }`}>
                            {pendingSlTp.type === 'sl' ? '🛑 Stop Loss' : '🎯 Take Profit'}
                        </h3>
                    </div>
                    
                    {/* Content */}
                    <div className="p-4">
                        <div className="text-center mb-4">
                            <p className="text-gray-400 text-sm mb-2">{tr('Установить на цену:')}</p>
                            <p className={`text-2xl font-semibold font-mono ${
                                pendingSlTp.type === 'sl' ? 'text-red-400' : 'text-green-400'
                            }`}>
                                ${pendingSlTp.price.toFixed(2)}
                            </p>
                        </div>
                        
                        {/* Buttons */}
                        <div className="flex gap-2">
                            <button
                                onClick={() => {
                                    // Cancel - revert to original or remove
                                    if (pendingSlTp.originalPrice) {
                                        const update = pendingSlTp.type === 'sl'
                                            ? { stopLoss: pendingSlTp.originalPrice }
                                            : { takeProfit: pendingSlTp.originalPrice };
                                        onUpdatePosition?.(pendingSlTp.posId, update);
                                    } else {
                                        const update = pendingSlTp.type === 'sl'
                                            ? { stopLoss: undefined }
                                            : { takeProfit: undefined };
                                        onUpdatePosition?.(pendingSlTp.posId, update);
                                    }
                                    setPendingSlTp(null);
                                }}
                                className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-medium rounded-lg transition-colors"
                            >
                                {tr('Отмена')}
                            </button>
                            <button
                                onClick={() => {
                                    // Confirm - already saved, just close
                                    setPendingSlTp(null);
                                }}
                                className={`flex-1 py-2.5 font-semibold rounded-lg transition-colors ${
                                    pendingSlTp.type === 'sl' 
                                        ? 'bg-red-500 hover:bg-red-600 text-white'
                                        : 'bg-green-500 hover:bg-green-600 text-white'
                                }`}
                            >
                                {tr('Подтвердить ✓')}
                            </button>
                        </div>
                        
                        {/* Don't show again */}
                        <label className="flex items-center justify-center gap-2 mt-4 pt-3 border-t border-[#333] cursor-pointer">
                            <input 
                                type="checkbox"
                                checked={dontShowConfirmation}
                                onChange={(e) => {
                                    setDontShowConfirmation(e.target.checked);
                                    localStorage.setItem('tv_hide_sltp_confirmation', e.target.checked.toString());
                                }}
                                className="w-4 h-4 rounded bg-gray-700 border-gray-600"
                            />
                            <span className="text-xs text-gray-400">{tr('Больше не спрашивать')}</span>
                        </label>
                    </div>
                </div>
            </div>
        )}
    </div>
  );
};

export default Chart;
