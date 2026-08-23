import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send } from './Icons';
import { ChatMessage, CandleData, Exchange } from '../types';
import { detectSupplyDemandZones, detectSupportResistance, analyzeChart } from '../utils/localAI';
import { getTradingAI, AgentResponse, ChartDrawingCommand } from '../services/tradingAI';

interface AIPanelProps {
  isVisible: boolean;
  currentSymbol: string;
  currentTimeframe: string;
  currentPrice: number;
  chartData: CandleData[];
  onDrawCommand: (command: any) => void;
  connectedExchanges?: Exchange[];
}

// Indicator calculation helpers
function calculateIndicators(data: CandleData[]): Array<{name: string; value: number; signal: 'bullish' | 'bearish' | 'neutral'; weight: number}> {
  if (!data || data.length < 20) return [];
  
  const indicators: Array<{name: string; value: number; signal: 'bullish' | 'bearish' | 'neutral'; weight: number}> = [];
  const closes = data.map(d => d.close);
  const lastClose = closes[closes.length - 1];
  
  // SMA 20
  const sma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  indicators.push({
    name: 'SMA20',
    value: sma20,
    signal: lastClose > sma20 ? 'bullish' : lastClose < sma20 ? 'bearish' : 'neutral',
    weight: 0.8
  });
  
  // SMA 50
  if (data.length >= 50) {
    const sma50 = closes.slice(-50).reduce((a, b) => a + b, 0) / 50;
    indicators.push({
      name: 'SMA50',
      value: sma50,
      signal: lastClose > sma50 ? 'bullish' : lastClose < sma50 ? 'bearish' : 'neutral',
      weight: 0.7
    });
  }
  
  // RSI
  const rsiPeriod = 14;
  if (data.length >= rsiPeriod + 1) {
    let gains = 0;
    let losses = 0;
    for (let i = data.length - rsiPeriod; i < data.length; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff > 0) gains += diff;
      else losses -= diff;
    }
    const avgGain = gains / rsiPeriod;
    const avgLoss = losses / rsiPeriod;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    const rsi = 100 - (100 / (1 + rs));
    
    indicators.push({
      name: 'RSI',
      value: rsi,
      signal: rsi < 30 ? 'bullish' : rsi > 70 ? 'bearish' : 'neutral',
      weight: 0.9
    });
  }
  
  // Volume trend
  if (data.length >= 10) {
    const recentVol = data.slice(-5).reduce((sum, c) => sum + (c.volume || 0), 0) / 5;
    const prevVol = data.slice(-10, -5).reduce((sum, c) => sum + (c.volume || 0), 0) / 5;
    indicators.push({
      name: 'Volume',
      value: recentVol,
      signal: recentVol > prevVol * 1.2 ? 'bullish' : recentVol < prevVol * 0.8 ? 'bearish' : 'neutral',
      weight: 0.6
    });
  }
  
  return indicators;
}

const AIPanel: React.FC<AIPanelProps> = ({ 
  isVisible, 
  currentSymbol,
  currentTimeframe,
  currentPrice,
  chartData, 
  onDrawCommand, 
}) => {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { 
      id: '1', 
      role: 'assistant', 
      content: `Ready. Ask me anything about trading.`, 
      timestamp: Date.now()
    }
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);
  const [displayedText, setDisplayedText] = useState('');
  const [aiInitialized, setAiInitialized] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tradingAI = getTradingAI();
  
  // Initialize Trading AI
  useEffect(() => {
    tradingAI.initialize().then(() => {
      setAiInitialized(true);
      console.log('[AIPanel] Trading AI initialized');
    }).catch(err => {
      console.error('[AIPanel] Failed to initialize Trading AI:', err);
    });
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, displayedText]);

  // Typing effect for AI messages
  const typeMessage = useCallback((messageId: string, fullText: string) => {
    setTypingMessageId(messageId);
    setDisplayedText('');
    let index = 0;
    
    const typeNextChar = () => {
      if (index < fullText.length) {
        setDisplayedText(fullText.slice(0, index + 1));
        index++;
        setTimeout(typeNextChar, 15 + Math.random() * 25);
      } else {
        setTypingMessageId(null);
        setIsLoading(false);
      }
    };
    
    typeNextChar();
  }, []);

  // Add message with typing effect
  const addAIMessage = useCallback((content: string) => {
    const newId = Date.now().toString();
    setMessages(prev => [...prev, {
      id: newId,
      role: 'assistant',
      content: content,
      timestamp: Date.now()
    }]);
    typeMessage(newId, content);
  }, [typeMessage]);

  // Draw Supply & Demand Zones
  const handleLocalSupplyDemand = useCallback(() => {
    if (!chartData || chartData.length < 20) {
      addAIMessage('waiting for data...');
      return;
    }

    setIsLoading(true);
    
    const zones = detectSupplyDemandZones(chartData);
    
    if (zones.length === 0) {
      addAIMessage('no zones found');
      return;
    }
    
    zones.forEach(zone => {
      onDrawCommand({
        type: 'ZONE',
        priceTop: zone.priceTop,
        priceBottom: zone.priceBottom,
        zoneType: zone.type.toUpperCase(),
      });
    });

    const d = zones.filter(z => z.type === 'demand').length;
    const s = zones.filter(z => z.type === 'supply').length;

    addAIMessage(`drew ${zones.length} zones — ${d} demand · ${s} supply`);
  }, [chartData, onDrawCommand, addAIMessage]);

  // Draw Support & Resistance
  const handleLocalSupportResistance = useCallback(() => {
    if (!chartData || chartData.length < 20) {
      addAIMessage('waiting for data...');
      return;
    }

    setIsLoading(true);
    
    const levels = detectSupportResistance(chartData);
    
    if (levels.length === 0) {
      addAIMessage('no levels found');
      return;
    }
    
    levels.forEach(level => {
      onDrawCommand({
        type: 'HORIZONTAL',
        value: level.price,
      });
    });

    const sup = levels.filter(l => l.type === 'support').length;
    const res = levels.filter(l => l.type === 'resistance').length;

    addAIMessage(`drew ${levels.length} levels — ${sup} support · ${res} resistance`);
  }, [chartData, onDrawCommand, addAIMessage]);

  // Full Analysis
  const handleLocalFullAnalysis = useCallback(() => {
    if (!chartData || chartData.length < 20) {
      addAIMessage('waiting for data...');
      return;
    }

    setIsLoading(true);
    
    const analysis = analyzeChart(chartData);
    
    analysis.zones.forEach(zone => {
      onDrawCommand({
        type: 'ZONE',
        priceTop: zone.priceTop,
        priceBottom: zone.priceBottom,
        zoneType: zone.type.toUpperCase(),
      });
    });

    analysis.supportResistance.forEach(level => {
      onDrawCommand({
        type: 'HORIZONTAL',
        value: level.price,
      });
    });

    const total = analysis.zones.length + analysis.supportResistance.length;

    addAIMessage(`${analysis.sentiment} ${analysis.confidence}% — ${total} drawings`);
  }, [chartData, onDrawCommand, addAIMessage]);

  // Generate AI response for general questions
  // Handle Trading AI response with chart commands
  const handleTradingAIResponse = useCallback(async (userText: string) => {
    if (!aiInitialized) {
      addAIMessage('AI is loading, please wait...');
      return;
    }
    
    setIsLoading(true);
    
    try {
      console.log('[AIPanel] Calling Trading AI with:', userText);
      
      // Prepare last 50 candles for analysis
      const recentCandles = chartData?.slice(-50) || [];
      const lastCandle = recentCandles[recentCandles.length - 1];
      
      const marketData = lastCandle ? {
        open: lastCandle.open,
        high: lastCandle.high,
        low: lastCandle.low,
        close: lastCandle.close,
        volume: lastCandle.volume || 0
      } : undefined;
      
      // Calculate indicators
      const indicators = calculateIndicators(chartData);
      
      // Prepare candle data for AI analysis
      const candleData = recentCandles.map(c => ({
        o: c.open,
        h: c.high,
        l: c.low,
        c: c.close,
        v: c.volume || 0,
        t: c.time
      }));
      
      // Call Trading AI with full chart data
      const response = await tradingAI.chat(userText, {
        symbol: currentSymbol,
        marketData,
        indicators,
        candles: candleData // Pass candle data for AI analysis
      });
      
      console.log('[AIPanel] Trading AI response:', response);
      
      // Execute chart commands if any
      if (response.chartCommands && response.chartCommands.length > 0) {
        response.chartCommands.forEach(cmd => {
          if (cmd.type === 'horizontal') {
            onDrawCommand({
              type: 'HORIZONTAL',
              value: cmd.params.price,
              color: cmd.color,
              label: cmd.label
            });
          } else if (cmd.type === 'zone') {
            onDrawCommand({
              type: 'ZONE',
              priceTop: cmd.params.y1,
              priceBottom: cmd.params.y2,
              color: cmd.color
            });
          } else if (cmd.type === 'trendline') {
            onDrawCommand({
              type: 'TRENDLINE',
              startPrice: cmd.params.startPrice,
              endPrice: cmd.params.endPrice,
              color: cmd.color
            });
          }
        });
      }
      
      // Build message with sources
      let messageText = response.message;
      
      if (response.sources && response.sources.length > 0) {
        messageText += '\n\n[src: ' + response.sources.map(s => s.source).join(', ') + ']';
      }
      
      addAIMessage(messageText);
      
    } catch (error) {
      console.error('[AIPanel] Trading AI error:', error);
      addAIMessage('Error connecting to AI. Check console for details.');
    }
  }, [aiInitialized, chartData, currentSymbol, tradingAI, onDrawCommand, addAIMessage]);

  const handleSend = useCallback(() => {
    if (!input.trim() || isLoading) return;

    setMessages(prev => [...prev, {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: Date.now()
    }]);
    setInput('');

    // ALL queries go to Gemini AI - it will decide what to draw
    handleTradingAIResponse(input);
  }, [input, isLoading, handleTradingAIResponse]);

  const handleSuggestionClick = useCallback((suggestion: string) => {
    setInput(suggestion);
  }, []);

  if (!isVisible) return null;

  return (
    <aside className="w-full sm:w-80 bg-black border-l border-neutral-800 flex flex-col h-full">
      {/* Header */}
      <div className="px-4 py-3 border-b border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`w-1.5 h-1.5 rounded-full ${aiInitialized ? 'bg-white' : 'bg-neutral-600 animate-pulse'}`} />
          <span className="text-white text-[10px] font-mono tracking-wider uppercase">ai</span>
        </div>
        <span className="text-neutral-500 text-[10px] font-mono">{currentSymbol} · {currentTimeframe}</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0" ref={scrollRef}>
        {messages.map(msg => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <span className={`text-[11px] leading-relaxed max-w-[90%] ${
              msg.role === 'user' 
                ? 'text-white bg-neutral-800 px-3 py-1.5 rounded-2xl rounded-br-sm' 
                : 'text-neutral-400'
            }`}>
              {typingMessageId === msg.id ? displayedText : msg.content}
              {typingMessageId === msg.id && <span className="animate-pulse">|</span>}
            </span>
          </div>
        ))}
        {isLoading && !typingMessageId && (
          <div className="flex justify-start">
            <span className="text-neutral-600 text-[11px] flex gap-1">
              <span className="animate-bounce" style={{ animationDelay: '0ms' }}>·</span>
              <span className="animate-bounce" style={{ animationDelay: '150ms' }}>·</span>
              <span className="animate-bounce" style={{ animationDelay: '300ms' }}>·</span>
            </span>
          </div>
        )}
      </div>

      {/* Quick Commands */}
      <div className="px-4 py-2 flex gap-1 flex-wrap border-t border-neutral-800/50">
        {['signal', 'analyze'].map(cmd => (
          <button 
            key={cmd}
            onClick={() => handleSuggestionClick(cmd === 'signal' ? 'generate signal' : cmd)}
            disabled={isLoading || !chartData || chartData.length < 20}
            className="px-2 py-0.5 text-[9px] font-mono text-neutral-600 hover:text-white transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
          >
            /{cmd}
          </button>
        ))}
      </div>

      {/* Input */}
      <div className="px-4 py-3 border-t border-neutral-800">
        <div className="flex gap-2 items-center">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder=">"
            className="flex-1 px-3 py-1.5 bg-transparent border-b border-neutral-800 text-white text-[11px] font-mono placeholder-neutral-700 focus:outline-none focus:border-neutral-600"
          />
          <button 
            onClick={handleSend}
            disabled={isLoading || !input.trim()}
            className="text-neutral-600 hover:text-white transition-colors disabled:opacity-20 disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default AIPanel;
