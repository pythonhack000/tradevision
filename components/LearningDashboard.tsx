/**
 * Learning Dashboard
 * Shows AI learning progress and insights
 */

import React, { useState, useEffect } from 'react';
import { getSelfLearningSystem, getPerformanceCalculator } from '../services/tradingAI';
import type { PerformanceStats, IndicatorWeight, LearnedPattern } from '../services/tradingAI';

// ============================================================================
// TYPES
// ============================================================================

interface LearningDashboardProps {
  className?: string;
  compact?: boolean;
}

interface DashboardData {
  stats: PerformanceStats;
  indicators: IndicatorWeight[];
  patterns: LearnedPattern[];
  insights: string[];
  isCalibrated: boolean;
  recommendations: string[];
}

// ============================================================================
// COMPONENT
// ============================================================================

export const LearningDashboard: React.FC<LearningDashboardProps> = ({
  className = '',
  compact = false
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'indicators' | 'patterns'>('overview');
  
  // Load data
  useEffect(() => {
    loadData();
  }, []);
  
  async function loadData() {
    try {
      setIsLoading(true);
      
      const learningSystem = getSelfLearningSystem();
      await learningSystem.initialize();
      
      const stats = await learningSystem.getPerformanceStats();
      const insights = await learningSystem.getLearningInsights();
      
      // Get weights
      const weights = await learningSystem.getOptimizedWeights();
      
      // Get patterns
      const { getPatternMemory } = await import('../services/tradingAI');
      const patternMemory = getPatternMemory();
      await patternMemory.initialize();
      const patterns = await patternMemory.getWinningPatterns();
      
      setData({
        stats,
        indicators: weights.slice(0, 10),
        patterns: patterns.slice(0, 5),
        insights: insights.patternInsights,
        isCalibrated: insights.calibrationStatus.isCalibrated,
        recommendations: insights.calibrationStatus.recommendations
      });
      
    } catch (error) {
      console.error('[LearningDashboard] Error loading data:', error);
    } finally {
      setIsLoading(false);
    }
  }
  
  if (isLoading) {
    return (
      <div className={`bg-gray-900 rounded-lg p-4 ${className}`}>
        <div className="animate-pulse">
          <div className="h-6 bg-gray-800 rounded w-1/3 mb-4" />
          <div className="grid grid-cols-4 gap-4 mb-4">
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="h-20 bg-gray-800 rounded" />
            ))}
          </div>
          <div className="h-40 bg-gray-800 rounded" />
        </div>
      </div>
    );
  }
  
  if (!data) {
    return (
      <div className={`bg-gray-900 rounded-lg p-4 text-center ${className}`}>
        <p className="text-gray-400">Не удалось загрузить данные</p>
        <button
          onClick={loadData}
          className="mt-2 px-4 py-2 bg-blue-600 rounded text-sm text-white hover:bg-blue-500"
        >
          Повторить
        </button>
      </div>
    );
  }
  
  // Compact view
  if (compact) {
    return (
      <div className={`bg-gray-900 rounded-lg p-4 ${className}`}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            AI Learning
            <span className={`w-2 h-2 rounded-full ${data.isCalibrated ? 'bg-white' : 'bg-neutral-600'}`} />
          </h3>
          <span className="text-xs text-gray-500">
            {data.stats.totalTrades} signals
          </span>
        </div>
        
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Win Rate"
            value={`${data.stats.winRate.toFixed(0)}%`}
            color={data.stats.winRate >= 50 ? 'green' : 'red'}
          />
          <StatCard
            label="Profit Factor"
            value={data.stats.profitFactor.toFixed(2)}
            color={data.stats.profitFactor >= 1 ? 'green' : 'red'}
          />
        </div>
        
        {data.insights.length > 0 && (
          <div className="mt-3 text-xs text-gray-400">
            {data.insights[0]}
          </div>
        )}
      </div>
    );
  }
  
  // Full view
  return (
    <div className={`bg-gray-900 rounded-lg overflow-hidden ${className}`}>
      {/* Header */}
      <div className="px-4 py-3 bg-gray-800 border-b border-gray-700">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                        AI Learning Dashboard
            <span className={`px-2 py-0.5 rounded text-xs ${
              data.isCalibrated 
                ? 'bg-green-900/50 text-green-400' 
                : 'bg-yellow-900/50 text-yellow-400'
            }`}>
              {data.isCalibrated ? 'Calibrated' : 'Learning'}
            </span>
          </h3>
          <button
            onClick={loadData}
            className="text-xs text-gray-400 hover:text-white"
          >
            ↻ Обновить
          </button>
        </div>
      </div>
      
      {/* Stats Grid */}
      <div className="p-4 grid grid-cols-4 gap-3">
        <StatCard
          label="Всего сигналов"
          value={data.stats.totalTrades.toString()}
          color="blue"
        />
        <StatCard
          label="Win Rate"
          value={`${data.stats.winRate.toFixed(1)}%`}
          color={data.stats.winRate >= 50 ? 'green' : 'red'}
        />
        <StatCard
          label="Profit Factor"
          value={data.stats.profitFactor.toFixed(2)}
          color={data.stats.profitFactor >= 1 ? 'green' : 'red'}
        />
        <StatCard
          label="Sharpe Ratio"
          value={data.stats.sharpeRatio?.toFixed(2) || 'N/A'}
          color={data.stats.sharpeRatio && data.stats.sharpeRatio >= 1 ? 'green' : 'gray'}
        />
      </div>
      
      {/* Tabs */}
      <div className="px-4 border-b border-gray-800">
        <div className="flex gap-4">
          {[
            { id: 'overview', label: 'Обзор' },
            { id: 'indicators', label: 'Индикаторы' },
            { id: 'patterns', label: 'Паттерны' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`py-2 text-sm border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-500 text-white'
                  : 'border-transparent text-gray-400 hover:text-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      
      {/* Tab Content */}
      <div className="p-4">
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Insights */}
            {data.insights.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">
                  Инсайты
                </h4>
                <div className="space-y-2">
                  {data.insights.map((insight, i) => (
                    <div key={i} className="p-2 bg-gray-800 rounded text-sm text-gray-300">
                      {insight}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Recommendations */}
            {data.recommendations.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">
                  Рекомендации
                </h4>
                <div className="space-y-2">
                  {data.recommendations.map((rec, i) => (
                    <div key={i} className="p-2 bg-blue-900/20 border border-blue-800 rounded text-sm text-blue-300">
                      {rec}
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {/* Empty state */}
            {data.insights.length === 0 && data.recommendations.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                <p>Недостаточно данных для анализа</p>
                <p className="text-sm mt-1">Начните торговать, чтобы AI мог учиться</p>
              </div>
            )}
          </div>
        )}
        
        {activeTab === 'indicators' && (
          <div>
            <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">
              Эффективность индикаторов
            </h4>
            <div className="space-y-2">
              {data.indicators.map((ind, i) => (
                <div key={i} className="flex items-center justify-between p-2 bg-gray-800 rounded">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white">{ind.indicator}</span>
                    <span className="text-xs text-gray-500">
                      {ind.sampleSize} сигналов
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-1.5 bg-gray-700 rounded overflow-hidden">
                      <div
                        className={`h-full ${ind.weight >= 0.7 ? 'bg-green-500' : ind.weight >= 0.4 ? 'bg-yellow-500' : 'bg-red-500'}`}
                        style={{ width: `${ind.weight * 100}%` }}
                      />
                    </div>
                    <span className={`text-xs font-mono ${
                      ind.weight >= 0.7 ? 'text-green-400' : ind.weight >= 0.4 ? 'text-yellow-400' : 'text-red-400'
                    }`}>
                      {(ind.weight * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
              
              {data.indicators.length === 0 && (
                <div className="text-center py-4 text-gray-500 text-sm">
                  Нет данных по индикаторам
                </div>
              )}
            </div>
          </div>
        )}
        
        {activeTab === 'patterns' && (
          <div>
            <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">
              Выигрышные паттерны
            </h4>
            <div className="space-y-2">
              {data.patterns.map((pattern, i) => (
                <div key={i} className="p-3 bg-gray-800 rounded">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-white">
                      {pattern.description}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      pattern.winRate >= 70 ? 'bg-green-900/50 text-green-400' : 'bg-blue-900/50 text-blue-400'
                    }`}>
                      {pattern.winRate.toFixed(0)}% win rate
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span>{pattern.occurrences} сигналов</span>
                    <span>Avg PnL: {pattern.avgPnl.toFixed(2)}%</span>
                  </div>
                </div>
              ))}
              
              {data.patterns.length === 0 && (
                <div className="text-center py-4 text-gray-500 text-sm">
                  Выигрышные паттерны ещё не определены
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

interface StatCardProps {
  label: string;
  value: string;
  color: 'green' | 'red' | 'blue' | 'gray' | 'yellow';
}

const StatCard: React.FC<StatCardProps> = ({ label, value, color }) => {
  const colorClasses = {
    green: 'text-green-400',
    red: 'text-red-400',
    blue: 'text-blue-400',
    gray: 'text-gray-400',
    yellow: 'text-yellow-400'
  };
  
  return (
    <div className="p-3 bg-gray-800 rounded-lg">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className={`text-lg font-bold ${colorClasses[color]}`}>{value}</div>
    </div>
  );
};

export default LearningDashboard;
