/**
 * AI Chart Analysis Engine
 * Performs deep technical analysis on chart data and generates visual annotations
 * for the AI to reference when explaining market conditions
 */

import type { CandleData } from '../types';
import type { ChartAction, AnalysisData } from '../store/aiStore';

// ============================================================================
// TYPES
// ============================================================================

export interface ChartAnalysisResult {
  trend: TrendAnalysis;
  levels: LevelAnalysis;
  patterns: PatternResult[];
  zones: ZoneResult[];
  signals: SignalResult[];
  volatility: VolatilityAnalysis;
  chartActions: ChartAction[];
  summary: string;
  confidence: number;
}

interface TrendAnalysis {
  direction: 'bullish' | 'bearish' | 'ranging';
  strength: number; // 0-100
  ema20: number;
  ema50: number;
  ema200?: number;
  trendSince?: number; // candle index where trend started
}

interface LevelAnalysis {
  support: PriceLevel[];
  resistance: PriceLevel[];
  pivotPoints: { pp: number; r1: number; r2: number; r3: number; s1: number; s2: number; s3: number };
}

interface PriceLevel {
  price: number;
  strength: number; // 0-100
  touches: number;
  type: 'support' | 'resistance';
  source: string;
}

interface PatternResult {
  name: string;
  type: 'bullish' | 'bearish' | 'neutral';
  confidence: number;
  startIndex: number;
  endIndex: number;
  description: string;
}

interface ZoneResult {
  type: 'supply' | 'demand' | 'fvg' | 'orderblock';
  priceTop: number;
  priceBottom: number;
  strength: number;
  startTime: number;
  endTime: number;
  mitigated: boolean;
}

interface SignalResult {
  type: 'BUY' | 'SELL' | 'HOLD';
  strength: 'STRONG' | 'MODERATE' | 'WEAK';
  entry: number;
  stopLoss: number;
  takeProfit1: number;
  takeProfit2: number;
  takeProfit3: number;
  riskReward: number;
  reasoning: string[];
}

interface VolatilityAnalysis {
  atr: number;
  atrPercent: number;
  bollingerWidth: number;
  regime: 'low' | 'normal' | 'high' | 'extreme';
  isSqueezing: boolean;
}

// ============================================================================
// INDICATOR CALCULATIONS
// ============================================================================

function calcEMA(data: number[], period: number): number[] {
  const result: number[] = [];
  const multiplier = 2 / (period + 1);
  result[0] = data[0];
  for (let i = 1; i < data.length; i++) {
    result[i] = (data[i] - result[i - 1]) * multiplier + result[i - 1];
  }
  return result;
}

function calcSMA(data: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) { result.push(data[i]); continue; }
    let sum = 0;
    for (let j = 0; j < period; j++) sum += data[i - j];
    result.push(sum / period);
  }
  return result;
}

function calcRSI(data: number[], period: number = 14): number[] {
  const result: number[] = new Array(data.length).fill(50);
  if (data.length < period + 1) return result;
  
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const change = data[i] - data[i - 1];
    if (change > 0) avgGain += change;
    else avgLoss -= change;
  }
  avgGain /= period;
  avgLoss /= period;
  
  for (let i = period; i < data.length; i++) {
    if (i > period) {
      const change = data[i] - data[i - 1];
      avgGain = (avgGain * (period - 1) + (change > 0 ? change : 0)) / period;
      avgLoss = (avgLoss * (period - 1) + (change < 0 ? -change : 0)) / period;
    }
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    result[i] = 100 - (100 / (1 + rs));
  }
  return result;
}

function calcMACD(data: number[]): { macd: number[]; signal: number[]; histogram: number[] } {
  const ema12 = calcEMA(data, 12);
  const ema26 = calcEMA(data, 26);
  const macdLine: number[] = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const histogram = macdLine.map((v, i) => v - signalLine[i]);
  return { macd: macdLine, signal: signalLine, histogram };
}

function calcATR(candles: CandleData[], period: number = 14): number[] {
  const result: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close)
    );
    if (i < period) {
      result.push(tr);
    } else {
      result.push((result[i - 1] * (period - 1) + tr) / period);
    }
  }
  return result;
}

function calcBollingerBands(data: number[], period: number = 20, stdDev: number = 2): { upper: number[]; middle: number[]; lower: number[] } {
  const middle = calcSMA(data, period);
  const upper: number[] = [];
  const lower: number[] = [];
  
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      upper.push(middle[i] + data[i] * 0.02);
      lower.push(middle[i] - data[i] * 0.02);
      continue;
    }
    let sumSq = 0;
    for (let j = 0; j < period; j++) {
      const diff = data[i - j] - middle[i];
      sumSq += diff * diff;
    }
    const sd = Math.sqrt(sumSq / period);
    upper.push(middle[i] + sd * stdDev);
    lower.push(middle[i] - sd * stdDev);
  }
  
  return { upper, middle, lower };
}

// ============================================================================
// SWING POINT DETECTION
// ============================================================================

function findSwingPoints(candles: CandleData[], lookback: number = 5): { highs: { index: number; price: number }[]; lows: { index: number; price: number }[] } {
  const highs: { index: number; price: number }[] = [];
  const lows: { index: number; price: number }[] = [];
  
  for (let i = lookback; i < candles.length - lookback; i++) {
    let isHigh = true;
    let isLow = true;
    
    for (let j = 1; j <= lookback; j++) {
      if (candles[i].high <= candles[i - j].high || candles[i].high <= candles[i + j].high) isHigh = false;
      if (candles[i].low >= candles[i - j].low || candles[i].low >= candles[i + j].low) isLow = false;
    }
    
    if (isHigh) highs.push({ index: i, price: candles[i].high });
    if (isLow) lows.push({ index: i, price: candles[i].low });
  }
  
  return { highs, lows };
}

// ============================================================================
// LEVEL DETECTION
// ============================================================================

function detectKeyLevels(candles: CandleData[]): LevelAnalysis {
  if (candles.length < 20) {
    const price = candles[candles.length - 1]?.close || 0;
    return {
      support: [{ price: price * 0.95, strength: 50, touches: 1, type: 'support', source: 'calculated' }],
      resistance: [{ price: price * 1.05, strength: 50, touches: 1, type: 'resistance', source: 'calculated' }],
      pivotPoints: { pp: price, r1: price * 1.02, r2: price * 1.04, r3: price * 1.06, s1: price * 0.98, s2: price * 0.96, s3: price * 0.94 },
    };
  }
  
  const swings = findSwingPoints(candles, 3);
  const currentPrice = candles[candles.length - 1].close;
  const tolerance = currentPrice * 0.005; // 0.5% tolerance
  
  // Cluster swing points into levels
  const allPoints = [
    ...swings.highs.map(h => ({ price: h.price, type: 'high' as const })),
    ...swings.lows.map(l => ({ price: l.price, type: 'low' as const })),
  ];
  
  const levels: PriceLevel[] = [];
  const used = new Set<number>();
  
  for (let i = 0; i < allPoints.length; i++) {
    if (used.has(i)) continue;
    const cluster = [allPoints[i]];
    used.add(i);
    
    for (let j = i + 1; j < allPoints.length; j++) {
      if (used.has(j)) continue;
      if (Math.abs(allPoints[j].price - allPoints[i].price) < tolerance) {
        cluster.push(allPoints[j]);
        used.add(j);
      }
    }
    
    if (cluster.length >= 2) {
      const avgPrice = cluster.reduce((s, p) => s + p.price, 0) / cluster.length;
      const type = avgPrice > currentPrice ? 'resistance' : 'support';
      levels.push({
        price: avgPrice,
        strength: Math.min(100, cluster.length * 25),
        touches: cluster.length,
        type,
        source: 'swing_cluster',
      });
    }
  }
  
  // Sort by distance from current price
  const support = levels.filter(l => l.type === 'support').sort((a, b) => b.price - a.price).slice(0, 5);
  const resistance = levels.filter(l => l.type === 'resistance').sort((a, b) => a.price - b.price).slice(0, 5);
  
  // Pivot points
  const lastCandle = candles[candles.length - 1];
  const prevCandles = candles.slice(-24); // last 24 candles
  const high = Math.max(...prevCandles.map(c => c.high));
  const low = Math.min(...prevCandles.map(c => c.low));
  const close = lastCandle.close;
  const pp = (high + low + close) / 3;
  
  return {
    support,
    resistance,
    pivotPoints: {
      pp,
      r1: 2 * pp - low,
      r2: pp + (high - low),
      r3: high + 2 * (pp - low),
      s1: 2 * pp - high,
      s2: pp - (high - low),
      s3: low - 2 * (high - pp),
    },
  };
}

// ============================================================================
// ZONE DETECTION (Supply, Demand, FVG, Order Blocks)
// ============================================================================

function detectZones(candles: CandleData[]): ZoneResult[] {
  if (candles.length < 10) return [];
  const zones: ZoneResult[] = [];
  const currentPrice = candles[candles.length - 1].close;
  
  // Order Blocks
  for (let i = 2; i < candles.length - 1; i++) {
    const prev = candles[i - 1];
    const curr = candles[i];
    const next = candles[i + 1];
    
    // Bullish OB: bearish candle followed by strong bullish move
    if (prev.close > prev.open && curr.close < curr.open && next.close > next.open) {
      const moveSize = (next.close - curr.open) / curr.open;
      if (moveSize > 0.005) { // 0.5% minimum
        zones.push({
          type: 'orderblock',
          priceTop: curr.open,
          priceBottom: curr.close,
          strength: Math.min(100, moveSize * 5000),
          startTime: curr.time,
          endTime: candles[candles.length - 1].time,
          mitigated: currentPrice < curr.close,
        });
      }
    }
    
    // Bearish OB: bullish candle followed by strong bearish move
    if (prev.close < prev.open && curr.close > curr.open && next.close < next.open) {
      const moveSize = (curr.open - next.close) / curr.open;
      if (moveSize > 0.005) {
        zones.push({
          type: 'orderblock',
          priceTop: curr.close,
          priceBottom: curr.open,
          strength: Math.min(100, moveSize * 5000),
          startTime: curr.time,
          endTime: candles[candles.length - 1].time,
          mitigated: currentPrice > curr.close,
        });
      }
    }
  }
  
  // FVGs
  for (let i = 2; i < candles.length; i++) {
    const c1 = candles[i - 2];
    const c3 = candles[i];
    
    // Bullish FVG
    if (c3.low > c1.high) {
      zones.push({
        type: 'fvg',
        priceTop: c3.low,
        priceBottom: c1.high,
        strength: Math.min(100, ((c3.low - c1.high) / c1.high) * 10000),
        startTime: c1.time,
        endTime: candles[candles.length - 1].time,
        mitigated: currentPrice <= c1.high,
      });
    }
    
    // Bearish FVG
    if (c1.low > c3.high) {
      zones.push({
        type: 'fvg',
        priceTop: c1.low,
        priceBottom: c3.high,
        strength: Math.min(100, ((c1.low - c3.high) / c3.high) * 10000),
        startTime: c1.time,
        endTime: candles[candles.length - 1].time,
        mitigated: currentPrice >= c1.low,
      });
    }
  }
  
  // Supply/Demand Zones
  const swings = findSwingPoints(candles, 3);
  
  for (const high of swings.highs.slice(-5)) {
    const zone = candles[high.index];
    zones.push({
      type: 'supply',
      priceTop: zone.high,
      priceBottom: Math.min(zone.open, zone.close),
      strength: 60,
      startTime: zone.time,
      endTime: candles[candles.length - 1].time,
      mitigated: currentPrice > zone.high,
    });
  }
  
  for (const low of swings.lows.slice(-5)) {
    const zone = candles[low.index];
    zones.push({
      type: 'demand',
      priceTop: Math.max(zone.open, zone.close),
      priceBottom: zone.low,
      strength: 60,
      startTime: zone.time,
      endTime: candles[candles.length - 1].time,
      mitigated: currentPrice < zone.low,
    });
  }
  
  // Sort by strength and take top zones
  return zones
    .filter(z => !z.mitigated)
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 15);
}

// ============================================================================
// PATTERN DETECTION
// ============================================================================

function detectPatterns(candles: CandleData[]): PatternResult[] {
  if (candles.length < 5) return [];
  const patterns: PatternResult[] = [];
  const len = candles.length;
  
  // Recent candles
  const last = candles[len - 1];
  const prev = candles[len - 2];
  const prev2 = candles[len - 3];
  
  const body = (c: CandleData) => Math.abs(c.close - c.open);
  const upperWick = (c: CandleData) => c.high - Math.max(c.open, c.close);
  const lowerWick = (c: CandleData) => Math.min(c.open, c.close) - c.low;
  const isBullish = (c: CandleData) => c.close > c.open;
  const isBearish = (c: CandleData) => c.close < c.open;
  
  // Bullish Engulfing
  if (isBearish(prev) && isBullish(last) && last.open <= prev.close && last.close >= prev.open) {
    patterns.push({
      name: 'Bullish Engulfing',
      type: 'bullish',
      confidence: 75,
      startIndex: len - 2,
      endIndex: len - 1,
      description: 'Strong bullish reversal pattern - buyers overwhelmed sellers',
    });
  }
  
  // Bearish Engulfing
  if (isBullish(prev) && isBearish(last) && last.open >= prev.close && last.close <= prev.open) {
    patterns.push({
      name: 'Bearish Engulfing',
      type: 'bearish',
      confidence: 75,
      startIndex: len - 2,
      endIndex: len - 1,
      description: 'Strong bearish reversal pattern - sellers overwhelmed buyers',
    });
  }
  
  // Hammer
  if (lowerWick(last) > body(last) * 2 && upperWick(last) < body(last) * 0.3) {
    patterns.push({
      name: 'Hammer',
      type: 'bullish',
      confidence: 65,
      startIndex: len - 1,
      endIndex: len - 1,
      description: 'Potential bullish reversal - buyers rejected lower prices',
    });
  }
  
  // Shooting Star
  if (upperWick(last) > body(last) * 2 && lowerWick(last) < body(last) * 0.3) {
    patterns.push({
      name: 'Shooting Star',
      type: 'bearish',
      confidence: 65,
      startIndex: len - 1,
      endIndex: len - 1,
      description: 'Potential bearish reversal - sellers rejected higher prices',
    });
  }
  
  // Doji
  if (body(last) < (last.high - last.low) * 0.1) {
    patterns.push({
      name: 'Doji',
      type: 'neutral',
      confidence: 55,
      startIndex: len - 1,
      endIndex: len - 1,
      description: 'Indecision candle - market equilibrium, watch for breakout direction',
    });
  }
  
  // Morning Star
  if (len >= 3 && isBearish(prev2) && body(prev) < body(prev2) * 0.3 && isBullish(last) && last.close > (prev2.open + prev2.close) / 2) {
    patterns.push({
      name: 'Morning Star',
      type: 'bullish',
      confidence: 80,
      startIndex: len - 3,
      endIndex: len - 1,
      description: 'Strong 3-candle bullish reversal pattern',
    });
  }
  
  // Evening Star
  if (len >= 3 && isBullish(prev2) && body(prev) < body(prev2) * 0.3 && isBearish(last) && last.close < (prev2.open + prev2.close) / 2) {
    patterns.push({
      name: 'Evening Star',
      type: 'bearish',
      confidence: 80,
      startIndex: len - 3,
      endIndex: len - 1,
      description: 'Strong 3-candle bearish reversal pattern',
    });
  }
  
  // Three White Soldiers
  if (len >= 3 && isBullish(prev2) && isBullish(prev) && isBullish(last) &&
      prev.close > prev2.close && last.close > prev.close &&
      body(prev2) > (prev2.high - prev2.low) * 0.5 &&
      body(prev) > (prev.high - prev.low) * 0.5 &&
      body(last) > (last.high - last.low) * 0.5) {
    patterns.push({
      name: 'Three White Soldiers',
      type: 'bullish',
      confidence: 85,
      startIndex: len - 3,
      endIndex: len - 1,
      description: 'Very strong bullish continuation - sustained buying pressure',
    });
  }
  
  // Double Top / Bottom (simplified)
  const swings = findSwingPoints(candles.slice(-50), 3);
  if (swings.highs.length >= 2) {
    const h1 = swings.highs[swings.highs.length - 2];
    const h2 = swings.highs[swings.highs.length - 1];
    const tolerance = candles[len - 1].close * 0.005;
    if (Math.abs(h1.price - h2.price) < tolerance && h2.index > h1.index + 5) {
      patterns.push({
        name: 'Double Top',
        type: 'bearish',
        confidence: 70,
        startIndex: Math.max(0, len - 50 + h1.index),
        endIndex: len - 50 + h2.index,
        description: `Double rejection at $${h1.price.toLocaleString()} - bearish reversal signal`,
      });
    }
  }
  if (swings.lows.length >= 2) {
    const l1 = swings.lows[swings.lows.length - 2];
    const l2 = swings.lows[swings.lows.length - 1];
    const tolerance = candles[len - 1].close * 0.005;
    if (Math.abs(l1.price - l2.price) < tolerance && l2.index > l1.index + 5) {
      patterns.push({
        name: 'Double Bottom',
        type: 'bullish',
        confidence: 70,
        startIndex: Math.max(0, len - 50 + l1.index),
        endIndex: len - 50 + l2.index,
        description: `Double bounce at $${l1.price.toLocaleString()} - bullish reversal signal`,
      });
    }
  }
  
  return patterns;
}

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

export function analyzeChart(candles: CandleData[]): ChartAnalysisResult {
  if (!candles || candles.length < 5) {
    return {
      trend: { direction: 'ranging', strength: 0, ema20: 0, ema50: 0 },
      levels: { support: [], resistance: [], pivotPoints: { pp: 0, r1: 0, r2: 0, r3: 0, s1: 0, s2: 0, s3: 0 } },
      patterns: [],
      zones: [],
      signals: [],
      volatility: { atr: 0, atrPercent: 0, bollingerWidth: 0, regime: 'normal', isSqueezing: false },
      chartActions: [],
      summary: 'Insufficient data for analysis.',
      confidence: 0,
    };
  }
  
  const closes = candles.map(c => c.close);
  const currentPrice = closes[closes.length - 1];
  const len = candles.length;
  
  // Indicators
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, Math.min(50, len));
  const ema200 = len >= 200 ? calcEMA(closes, 200) : undefined;
  const rsi = calcRSI(closes, 14);
  const macd = calcMACD(closes);
  const atr = calcATR(candles, 14);
  const bb = calcBollingerBands(closes, 20, 2);
  
  // Trend
  const ema20Val = ema20[len - 1];
  const ema50Val = ema50[len - 1];
  const ema200Val = ema200 ? ema200[len - 1] : undefined;
  
  let trendScore = 0;
  if (currentPrice > ema20Val) trendScore += 20;
  if (currentPrice > ema50Val) trendScore += 20;
  if (ema20Val > ema50Val) trendScore += 15;
  if (ema200Val && currentPrice > ema200Val) trendScore += 15;
  if (rsi[len - 1] > 50) trendScore += 10;
  if (macd.histogram[len - 1] > 0) trendScore += 10;
  if (macd.macd[len - 1] > macd.signal[len - 1]) trendScore += 10;
  
  const trendDirection = trendScore >= 60 ? 'bullish' : trendScore <= 30 ? 'bearish' : 'ranging';
  
  const trend: TrendAnalysis = {
    direction: trendDirection,
    strength: trendDirection === 'ranging' ? 50 : trendScore,
    ema20: ema20Val,
    ema50: ema50Val,
    ema200: ema200Val,
  };
  
  // Levels
  const levels = detectKeyLevels(candles);
  
  // Patterns
  const patterns = detectPatterns(candles);
  
  // Zones
  const zones = detectZones(candles);
  
  // Volatility
  const atrVal = atr[len - 1];
  const atrPercent = (atrVal / currentPrice) * 100;
  const bbWidth = (bb.upper[len - 1] - bb.lower[len - 1]) / bb.middle[len - 1] * 100;
  const prevBBWidth = len > 20 ? (bb.upper[len - 20] - bb.lower[len - 20]) / bb.middle[len - 20] * 100 : bbWidth;
  const isSqueezing = bbWidth < prevBBWidth * 0.7;
  
  const volatility: VolatilityAnalysis = {
    atr: atrVal,
    atrPercent,
    bollingerWidth: bbWidth,
    regime: atrPercent > 5 ? 'extreme' : atrPercent > 3 ? 'high' : atrPercent > 1 ? 'normal' : 'low',
    isSqueezing,
  };
  
  // Signals
  const signals: SignalResult[] = [];
  const rsiVal = rsi[len - 1];
  const macdHistVal = macd.histogram[len - 1];
  const prevMacdHistVal = macd.histogram[len - 2];
  
  const bullishReasons: string[] = [];
  const bearishReasons: string[] = [];
  
  if (trendDirection === 'bullish') bullishReasons.push(`Uptrend (score: ${trendScore})`);
  if (trendDirection === 'bearish') bearishReasons.push(`Downtrend (score: ${trendScore})`);
  if (rsiVal < 30) bullishReasons.push(`RSI oversold (${rsiVal.toFixed(1)})`);
  if (rsiVal > 70) bearishReasons.push(`RSI overbought (${rsiVal.toFixed(1)})`);
  if (macdHistVal > 0 && prevMacdHistVal <= 0) bullishReasons.push('MACD bullish crossover');
  if (macdHistVal < 0 && prevMacdHistVal >= 0) bearishReasons.push('MACD bearish crossover');
  if (currentPrice < bb.lower[len - 1]) bullishReasons.push('Price below lower Bollinger Band');
  if (currentPrice > bb.upper[len - 1]) bearishReasons.push('Price above upper Bollinger Band');
  
  patterns.forEach(p => {
    if (p.type === 'bullish' && p.confidence >= 70) bullishReasons.push(`${p.name} pattern`);
    if (p.type === 'bearish' && p.confidence >= 70) bearishReasons.push(`${p.name} pattern`);
  });
  
  // Determine signal
  const bullishScore = bullishReasons.length;
  const bearishScore = bearishReasons.length;
  
  if (bullishScore >= 3) {
    const nearestSupport = levels.support[0]?.price || currentPrice * 0.95;
    const nearestResistance = levels.resistance[0]?.price || currentPrice * 1.05;
    const slDistance = Math.max(atrVal * 1.5, currentPrice - nearestSupport);
    
    signals.push({
      type: 'BUY',
      strength: bullishScore >= 5 ? 'STRONG' : bullishScore >= 3 ? 'MODERATE' : 'WEAK',
      entry: currentPrice,
      stopLoss: currentPrice - slDistance,
      takeProfit1: currentPrice + slDistance * 1.5,
      takeProfit2: currentPrice + slDistance * 2.5,
      takeProfit3: nearestResistance,
      riskReward: (nearestResistance - currentPrice) / slDistance,
      reasoning: bullishReasons,
    });
  } else if (bearishScore >= 3) {
    const nearestSupport = levels.support[0]?.price || currentPrice * 0.95;
    const nearestResistance = levels.resistance[0]?.price || currentPrice * 1.05;
    const slDistance = Math.max(atrVal * 1.5, nearestResistance - currentPrice);
    
    signals.push({
      type: 'SELL',
      strength: bearishScore >= 5 ? 'STRONG' : bearishScore >= 3 ? 'MODERATE' : 'WEAK',
      entry: currentPrice,
      stopLoss: currentPrice + slDistance,
      takeProfit1: currentPrice - slDistance * 1.5,
      takeProfit2: currentPrice - slDistance * 2.5,
      takeProfit3: nearestSupport,
      riskReward: (currentPrice - nearestSupport) / slDistance,
      reasoning: bearishReasons,
    });
  } else {
    signals.push({
      type: 'HOLD',
      strength: 'WEAK',
      entry: currentPrice,
      stopLoss: currentPrice - atrVal * 2,
      takeProfit1: currentPrice + atrVal * 2,
      takeProfit2: currentPrice + atrVal * 4,
      takeProfit3: currentPrice + atrVal * 6,
      riskReward: 1,
      reasoning: ['No clear directional bias', 'Wait for confirmation'],
    });
  }
  
  // Generate Chart Actions (these tell the AI panel what to draw on the chart)
  const chartActions: ChartAction[] = [];
  
  // Draw key support/resistance  
  for (const s of levels.support.slice(0, 3)) {
    chartActions.push({
      type: 'draw_line',
      params: { price: s.price, color: '#22c55e', lineStyle: 1, label: `S ${s.touches}x` },
      label: `Support at $${s.price.toLocaleString()}`,
      animated: true,
    });
  }
  for (const r of levels.resistance.slice(0, 3)) {
    chartActions.push({
      type: 'draw_line',
      params: { price: r.price, color: '#ef4444', lineStyle: 1, label: `R ${r.touches}x` },
      label: `Resistance at $${r.price.toLocaleString()}`,
      animated: true,
    });
  }
  
  // Draw zones
  for (const zone of zones.slice(0, 6)) {
    chartActions.push({
      type: 'draw_zone',
      params: {
        priceTop: zone.priceTop,
        priceBottom: zone.priceBottom,
        color: zone.type === 'supply' || zone.type === 'orderblock' ? '#ef4444' : '#22c55e',
        zoneType: zone.type,
        opacity: 0.15,
      },
      label: `${zone.type.toUpperCase()} zone $${zone.priceBottom.toLocaleString()} - $${zone.priceTop.toLocaleString()}`,
      animated: true,
    });
  }
  
  // Signal markers
  for (const sig of signals) {
    if (sig.type !== 'HOLD') {
      chartActions.push({
        type: 'add_marker',
        params: {
          price: sig.entry,
          type: sig.type === 'BUY' ? 'arrowUp' : 'arrowDown',
          color: sig.type === 'BUY' ? '#22c55e' : '#ef4444',
          text: `${sig.strength} ${sig.type}`,
        },
        label: `${sig.strength} ${sig.type} signal at $${sig.entry.toLocaleString()}`,
        animated: true,
      });
      
      // SL/TP lines
      chartActions.push({
        type: 'draw_line',
        params: { price: sig.stopLoss, color: '#ef4444', lineStyle: 2, label: 'SL' },
        label: `Stop Loss at $${sig.stopLoss.toLocaleString()}`,
        animated: true,
      });
      chartActions.push({
        type: 'draw_line',
        params: { price: sig.takeProfit1, color: '#22c55e', lineStyle: 2, label: 'TP1' },
        label: `Take Profit 1 at $${sig.takeProfit1.toLocaleString()}`,
        animated: true,
      });
      chartActions.push({
        type: 'draw_line',
        params: { price: sig.takeProfit2, color: '#22c55e', lineStyle: 2, label: 'TP2' },
        label: `Take Profit 2 at $${sig.takeProfit2.toLocaleString()}`,
        animated: true,
      });
    }
  }
  
  // Summary
  const confidence = Math.min(95, Math.max(20,
    (patterns.reduce((s, p) => s + p.confidence, 0) / Math.max(1, patterns.length)) * 0.3 +
    (zones.length > 0 ? 20 : 0) +
    (levels.support.length + levels.resistance.length > 3 ? 15 : 5) +
    (signals[0]?.type !== 'HOLD' ? 20 : 0) +
    (trendDirection !== 'ranging' ? 10 : 0)
  ));
  
  let summary = `📊 ${trendDirection.toUpperCase()} trend (${trend.strength}% strength). `;
  summary += `RSI: ${rsiVal.toFixed(1)}, ATR: ${atrPercent.toFixed(2)}% (${volatility.regime}). `;
  if (isSqueezing) summary += '⚡ Bollinger squeeze detected - breakout imminent. ';
  if (patterns.length > 0) summary += `Patterns: ${patterns.map(p => p.name).join(', ')}. `;
  if (signals[0]?.type !== 'HOLD') {
    const sig = signals[0];
    summary += `Signal: ${sig.strength} ${sig.type} | Entry: $${sig.entry.toLocaleString()} | SL: $${sig.stopLoss.toLocaleString()} | TP1: $${sig.takeProfit1.toLocaleString()} (R:R ${sig.riskReward.toFixed(1)}). `;
  }
  summary += `${levels.support.length} support & ${levels.resistance.length} resistance levels identified. `;
  summary += `${zones.filter(z => !z.mitigated).length} active zones.`;
  
  return {
    trend,
    levels,
    patterns,
    zones,
    signals,
    volatility,
    chartActions,
    summary,
    confidence,
  };
}

/**
 * Format analysis as context for AI prompt
 */
export function analysisToContext(analysis: ChartAnalysisResult): string {
  let ctx = '\n\n=== CHART TECHNICAL ANALYSIS ===\n';
  
  ctx += `\nTREND: ${analysis.trend.direction.toUpperCase()} (strength: ${analysis.trend.strength}%)\n`;
  ctx += `• EMA20: $${analysis.trend.ema20.toLocaleString()} | EMA50: $${analysis.trend.ema50.toLocaleString()}`;
  if (analysis.trend.ema200) ctx += ` | EMA200: $${analysis.trend.ema200.toLocaleString()}`;
  ctx += '\n';
  
  ctx += `\nVOLATILITY: ${analysis.volatility.regime} (ATR: ${analysis.volatility.atrPercent.toFixed(2)}%, BB Width: ${analysis.volatility.bollingerWidth.toFixed(2)}%)`;
  if (analysis.volatility.isSqueezing) ctx += ' ⚡ SQUEEZE DETECTED';
  ctx += '\n';
  
  if (analysis.levels.support.length > 0) {
    ctx += `\nSUPPORT LEVELS:\n`;
    analysis.levels.support.forEach(s => {
      ctx += `• $${s.price.toLocaleString()} (strength: ${s.strength}%, touches: ${s.touches})\n`;
    });
  }
  
  if (analysis.levels.resistance.length > 0) {
    ctx += `\nRESISTANCE LEVELS:\n`;
    analysis.levels.resistance.forEach(r => {
      ctx += `• $${r.price.toLocaleString()} (strength: ${r.strength}%, touches: ${r.touches})\n`;
    });
  }
  
  if (analysis.zones.length > 0) {
    ctx += `\nACTIVE ZONES:\n`;
    analysis.zones.slice(0, 8).forEach(z => {
      ctx += `• ${z.type.toUpperCase()} $${z.priceBottom.toLocaleString()}-$${z.priceTop.toLocaleString()} (strength: ${z.strength}%)\n`;
    });
  }
  
  if (analysis.patterns.length > 0) {
    ctx += `\nPATTERNS DETECTED:\n`;
    analysis.patterns.forEach(p => {
      ctx += `• ${p.name} [${p.type}] (confidence: ${p.confidence}%) - ${p.description}\n`;
    });
  }

  if (analysis.signals.length > 0 && analysis.signals[0].type !== 'HOLD') {
    const sig = analysis.signals[0];
    ctx += `\nSIGNAL: ${sig.strength} ${sig.type}\n`;
    ctx += `• Entry: $${sig.entry.toLocaleString()}\n`;
    ctx += `• Stop Loss: $${sig.stopLoss.toLocaleString()}\n`;
    ctx += `• TP1: $${sig.takeProfit1.toLocaleString()} | TP2: $${sig.takeProfit2.toLocaleString()} | TP3: $${sig.takeProfit3.toLocaleString()}\n`;
    ctx += `• R:R = ${sig.riskReward.toFixed(2)}\n`;
    ctx += `• Reasoning: ${sig.reasoning.join(', ')}\n`;
  }
  
  const pp = analysis.levels.pivotPoints;
  ctx += `\nPIVOT POINTS: R3=$${pp.r3.toLocaleString()} R2=$${pp.r2.toLocaleString()} R1=$${pp.r1.toLocaleString()} PP=$${pp.pp.toLocaleString()} S1=$${pp.s1.toLocaleString()} S2=$${pp.s2.toLocaleString()} S3=$${pp.s3.toLocaleString()}\n`;
  
  ctx += `\nANALYSIS CONFIDENCE: ${analysis.confidence}%\n`;
  
  return ctx;
}

export default { analyzeChart, analysisToContext };
