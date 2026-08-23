/**
 * Trading AI Panel
 * Main chat interface for the Trading AI
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { getTradingAI, AgentResponse, ChartDrawingCommand } from '../services/tradingAI';

// ============================================================================
// TYPES
// ============================================================================

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  signal?: AgentResponse['signal'];
  chartCommands?: ChartDrawingCommand[];
  sources?: Array<{ title: string; source: string; relevance: number }>;
  reasoning?: string;
}

interface TradingAIPanelProps {
  symbol?: string;
  marketData?: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  };
  indicators?: Array<{
    name: string;
    value: number;
    signal: 'bullish' | 'bearish' | 'neutral';
    weight?: number;
  }>;
  patterns?: Array<{
    name: string;
    type: 'bullish' | 'bearish' | 'neutral';
    confidence: number;
  }>;
  onChartCommand?: (commands: ChartDrawingCommand[]) => void;
  onSignalGenerated?: (signal: AgentResponse['signal']) => void;
  className?: string;
}

// ============================================================================
// COMPONENT
// ============================================================================

export const TradingAIPanel: React.FC<TradingAIPanelProps> = ({
  symbol,
  marketData,
  indicators,
  patterns,
  onChartCommand,
  onSignalGenerated,
  className = ''
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [showSources, setShowSources] = useState<string | null>(null);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tradingAI = getTradingAI();
  
  // Initialize AI
  useEffect(() => {
    tradingAI.initialize().then(() => {
      setIsInitialized(true);
      
      // Add welcome message
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: `TradeVision AI ready.

Commands:
- Market analysis
- Trading signals
- Pattern explanations
- Strategy recommendations
- Statistics

${symbol ? `Current: ${symbol}` : 'Select a trading pair.'}`,
        timestamp: Date.now()
      }]);
    });
  }, []);
  
  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);
  
  // Send message
  const sendMessage = useCallback(async (text?: string) => {
    const messageText = text || input.trim();
    if (!messageText || isLoading) return;
    
    setInput('');
    
    // Add user message
    const userMessage: Message = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: messageText,
      timestamp: Date.now()
    };
    
    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);
    
    try {
      // Process with AI
      const response = await tradingAI.chat(messageText, {
        symbol,
        marketData,
        indicators,
        patterns
      });
      
      // Add assistant message
      const assistantMessage: Message = {
        id: `assistant_${Date.now()}`,
        role: 'assistant',
        content: response.message,
        timestamp: Date.now(),
        signal: response.signal,
        chartCommands: response.chartCommands,
        sources: response.sources,
        reasoning: response.reasoning
      };
      
      setMessages(prev => [...prev, assistantMessage]);
      
      // Execute chart commands
      if (response.chartCommands && onChartCommand) {
        onChartCommand(response.chartCommands);
      }
      
      // Notify about signal
      if (response.signal && onSignalGenerated) {
        onSignalGenerated(response.signal);
      }
      
    } catch (error) {
      console.error('[TradingAIPanel] Error:', error);
      
      setMessages(prev => [...prev, {
        id: `error_${Date.now()}`,
        role: 'assistant',
        content: 'Error occurred. Try again.',
        timestamp: Date.now()
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }, [input, isLoading, symbol, marketData, indicators, patterns, onChartCommand, onSignalGenerated, tradingAI]);
  
  // Quick action buttons
  const quickActions = [
    { label: 'Analyze', action: 'Analyze current market' },
    { label: 'Signal', action: 'Generate trading signal' },
    { label: 'Stats', action: 'Show my statistics' },
    { label: 'Strategy', action: 'What strategy to use?' },
  ];
  
  return (
    <div className={`flex flex-col h-full bg-gray-900 rounded-lg overflow-hidden ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-gradient-to-r from-gray-600 to-gray-800 flex items-center justify-center">
            <span className="text-xs font-mono text-white">AI</span>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Trading AI</h3>
            <span className={`text-xs ${isInitialized ? 'text-green-400' : 'text-yellow-400'}`}>
              {isInitialized ? '● Онлайн' : '○ Загрузка...'}
            </span>
          </div>
        </div>
        
        {symbol && (
          <div className="px-2 py-1 bg-gray-700 rounded text-xs text-gray-300">
            {symbol}
          </div>
        )}
      </div>
      
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-lg px-4 py-2 ${
                message.role === 'user'
                  ? 'bg-white text-black'
                  : 'bg-gray-800 text-gray-100'
              }`}
            >
              {/* Message content */}
              <div className="text-sm whitespace-pre-wrap">
                {formatMessage(message.content)}
              </div>
              
              {/* Signal card */}
              {message.signal && (
                <SignalCard signal={message.signal} />
              )}
              
              {/* Reasoning */}
              {message.reasoning && (
                <div className="mt-2 pt-2 border-t border-gray-700">
                  <button
                    onClick={() => setShowSources(showSources === message.id ? null : message.id)}
                    className="text-xs text-gray-400 hover:text-gray-300"
                  >
                    {showSources === message.id ? '▼' : '▶'} Обоснование
                  </button>
                  {showSources === message.id && (
                    <div className="mt-2 text-xs text-gray-400 whitespace-pre-wrap">
                      {message.reasoning}
                    </div>
                  )}
                </div>
              )}
              
              {/* Sources */}
              {message.sources && message.sources.length > 0 && (
                <div className="mt-2 pt-2 border-t border-gray-700">
                  <div className="text-xs text-gray-500">
                    Источники:
                    {message.sources.map((source, i) => (
                      <span key={i} className="ml-1 text-gray-400">
                        {source.source}
                        {i < message.sources!.length - 1 && ','}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Timestamp */}
              <div className="mt-1 text-xs text-gray-500 text-right">
                {new Date(message.timestamp).toLocaleTimeString()}
              </div>
            </div>
          </div>
        ))}
        
        {/* Loading indicator */}
        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-gray-800 rounded-lg px-4 py-3">
              <div className="flex space-x-1">
                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
        
        <div ref={messagesEndRef} />
      </div>
      
      {/* Quick actions */}
      <div className="px-4 py-2 flex gap-2 overflow-x-auto border-t border-gray-800">
        {quickActions.map((action, i) => (
          <button
            key={i}
            onClick={() => sendMessage(action.action)}
            disabled={isLoading}
            className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 rounded-full text-xs text-gray-300 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            {action.label}
          </button>
        ))}
      </div>
      
      {/* Input */}
      <div className="p-4 border-t border-gray-800">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Задайте вопрос..."
            disabled={isLoading || !isInitialized}
            className="flex-1 px-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-400 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim() || !isInitialized}
            className="px-4 py-2 bg-white hover:bg-gray-200 rounded-lg text-sm font-medium text-black transition-colors disabled:opacity-50 disabled:hover:bg-white"
          >
            {isLoading ? '...' : '→'}
          </button>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// SIGNAL CARD SUB-COMPONENT
// ============================================================================

interface SignalCardProps {
  signal: NonNullable<AgentResponse['signal']>;
}

const SignalCard: React.FC<SignalCardProps> = ({ signal }) => {
  const isLong = signal.type === 'LONG';
  const bgColor = isLong ? 'bg-green-900/30' : 'bg-red-900/30';
  const borderColor = isLong ? 'border-green-600' : 'border-red-600';
  
  return (
    <div className={`mt-3 p-3 rounded-lg ${bgColor} border ${borderColor}`}>
      <div className="flex items-center justify-between mb-2">
        <span className={`font-bold ${isLong ? 'text-green-400' : 'text-red-400'}`}>
          {signal.type} {signal.symbol}
        </span>
        <span className="text-xs text-gray-400">
          {signal.confidence}% confidence
        </span>
      </div>
      
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div>
          <div className="text-gray-500">Вход</div>
          <div className="text-white font-mono">{signal.entry.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-gray-500">Stop-Loss</div>
          <div className="text-red-400 font-mono">{signal.stopLoss.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-gray-500">Take-Profit</div>
          <div className="text-green-400 font-mono">{signal.takeProfit.toFixed(2)}</div>
        </div>
      </div>
      
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-gray-500">R:R</span>
        <span className="text-white">1:{signal.riskReward.toFixed(1)}</span>
      </div>
    </div>
  );
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function formatMessage(content: string): React.ReactNode {
  // Simple markdown-like formatting
  const parts = content.split(/(\*\*[^*]+\*\*)/g);
  
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

export default TradingAIPanel;
