import { tr } from '../utils/i18n';
import React, { useState } from 'react';
import {
  Search, ChevronDown, CandlestickChart, Camera, GraduationCap, TrendingUp
} from './Icons';
import { Logo } from './Logo';
import { RadioPlayer } from '../portfolio/components/RadioPlayer';
import { Timeframe, ChartType } from '../types';

interface TopBarProps {
  symbol: string;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  chartType: ChartType;
  onChartTypeChange: (type: ChartType) => void;
  onSave: () => void;
  onSymbolSearch?: () => void;
  onScreenshot?: () => void;
  /** False on the capital and news screens, where chart controls do nothing. */
  isChartVisible: boolean;
  isTeacherOpen: boolean;
  onToggleTeacher: () => void;
  isReplay?: boolean;
  onReplay?: () => void;
}

const TopBar: React.FC<TopBarProps> = ({
  symbol,
  timeframe,
  onTimeframeChange,
  chartType,
  onChartTypeChange,
  onSave,
  onSymbolSearch,
  onScreenshot,
  isChartVisible,
  isTeacherOpen,
  onToggleTeacher,
  isReplay,
  onReplay,
}) => {
  const timeframes: Timeframe[] = ['1m', '5m', '15m', '1H', '4H', '1D'];
  const [showTypeMenu, setShowTypeMenu] = useState(false);

  const getTimeframeClass = (tf: Timeframe) => {
    const base = "px-2 sm:px-3 py-1 rounded text-[10px] sm:text-xs font-medium transition-colors touch-active";
    if (timeframe === tf) {
      return base + " text-[var(--text-primary)] tb-chalk";
    }
    return base + " text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#252525]";
  };

  const getChartTypeButtonClass = () => {
    const base = "p-2 rounded hover:bg-[#252525] hover:text-white flex gap-1 items-center";
    if (showTypeMenu) {
      return base + " text-white bg-[#252525]";
    }
    return base + " text-[var(--text-secondary)]";
  };

  const getChartTypeOptionClass = (type: ChartType) => {
    const base = "w-full text-left px-4 py-3 text-sm rounded-lg flex items-center gap-3 transition-colors";
    if (chartType === type) {
      return base + " bg-white/[0.12] text-white";
    }
    return base + " text-gray-300 hover:bg-[#1a1a1a]";
  };

  return (
    <header className="flex-shrink-0 h-[44px] sm:h-[50px] flex items-center px-2 sm:px-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] w-full overflow-x-auto scrollbar-hide">
      <div className="flex items-center space-x-2 sm:space-x-4 flex-shrink-0">
        <Logo />
        <button
          onClick={onSymbolSearch}
          data-sfx="open"
          className="flex items-center space-x-1 sm:space-x-2 px-2 sm:px-3 py-1 sm:py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] hover:border-gray-500 cursor-pointer transition-colors w-28 sm:w-44 group touch-active"
        >
          <Search className="h-3 w-3 sm:h-4 sm:w-4 text-[var(--text-secondary)]" />
          <span className="text-white text-xs sm:text-sm font-medium flex-1 text-left truncate">{symbol}</span>
          <span className="text-xs text-gray-600 group-hover:text-gray-400 hidden sm:inline">/</span>
        </button>
      </div>

      {isChartVisible && <div className="flex items-center space-x-0.5 sm:space-x-1 mx-2 sm:mx-4 border-l border-[var(--border-color)] pl-2 sm:pl-4 flex-shrink-0">
        {timeframes.map((tf) => (
          <button
            key={tf}
            onClick={() => onTimeframeChange(tf)}
            className={getTimeframeClass(tf)}
            data-sfx="timeframe"
          >
            {tf}
          </button>
        ))}
      </div>}

      {isChartVisible && <div className="flex items-center space-x-1 border-l border-[var(--border-color)] px-1 sm:px-2 relative flex-shrink-0 hidden sm:flex">
        <div className="relative">
          <button 
            onClick={() => setShowTypeMenu(!showTypeMenu)}
            className={getChartTypeButtonClass()} 
            title={tr('Тип графика')}
          >
            {chartType === 'Candlestick' && <CandlestickChart className="h-5 w-5" />}
            {chartType === 'Area' && <TrendingUp className="h-5 w-5" />}
            {chartType === 'Line' && <TrendingUp className="h-5 w-5" />}
            <ChevronDown className="h-3 w-3" />
          </button>

          {showTypeMenu && (
            <>
              <div className="fixed inset-0 z-[100]" onClick={() => setShowTypeMenu(false)} />
              <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[280px] bg-[#0a0a0a] border border-[var(--border-color)] rounded-xl shadow-2xl z-[101] overflow-hidden">
                <div className="p-3 border-b border-[var(--border-color)] flex justify-between items-center">
                  <h3 className="text-white text-sm font-semibold">{tr('Тип графика')}</h3>
                  <button onClick={() => setShowTypeMenu(false)} className="text-gray-500 hover:text-white transition-colors">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <div className="p-2">
                  <button 
                    onClick={() => { onChartTypeChange('Candlestick'); setShowTypeMenu(false); }}
                    className={getChartTypeOptionClass('Candlestick')}
                  >
                    <CandlestickChart className="h-5 w-5" />
                    <div><p className="font-medium">{tr('Свечи')}</p><p className="text-xs text-gray-500">{tr('Классические свечи')}</p></div>
                  </button>
                  <button 
                    onClick={() => { onChartTypeChange('Line'); setShowTypeMenu(false); }}
                    className={getChartTypeOptionClass('Line')}
                  >
                    <TrendingUp className="h-5 w-5" />
                    <div><p className="font-medium">{tr('Линия')}</p><p className="text-xs text-gray-500">{tr('Простая линия')}</p></div>
                  </button>
                  <button 
                    onClick={() => { onChartTypeChange('Area'); setShowTypeMenu(false); }}
                    className={getChartTypeOptionClass('Area')}
                  >
                    <TrendingUp className="h-5 w-5" />
                    <div><p className="font-medium">{tr('Область')}</p><p className="text-xs text-gray-500">{tr('Линия с заливкой')}</p></div>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {onReplay && (
          <button
            type="button"
            onClick={onReplay}
            title={tr('Реплей: вернуться в прошлое и прокрутить время вперёд')}
            className={`ml-1 rounded px-2 sm:px-3 py-1 text-[10px] sm:text-xs font-medium transition-colors ${isReplay ? 'bg-[var(--tb-accent)] text-black' : 'text-[var(--text-secondary)] hover:text-white'}`}
          >
            {isReplay ? tr('Выйти из реплея') : tr('Реплей')}
          </button>
        )}
      </div>}

      <div className="flex-grow"></div>

      <div className="flex items-center space-x-1 sm:space-x-2">
        <RadioPlayer />
        <span className="hidden 2xl:inline whitespace-nowrap text-xs text-[var(--text-secondary)] mx-2">{tr('Обучение, не совет')}</span>
        {isChartVisible && (
          <>
            <button onClick={onScreenshot} className="p-2 rounded hover:bg-[#252525] text-[var(--text-secondary)] hover:text-white hidden sm:block" title={tr('Скриншот (Ctrl+Shift+S)')}><Camera className="h-5 w-5" /></button>
            <button onClick={onSave} className="px-3 py-1.5 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white transition-colors hidden sm:block">{tr('Сохранить')}</button>
          </>
        )}
        <button
          onClick={onToggleTeacher}
          data-sfx="open"
          aria-pressed={isTeacherOpen}
          className={`hidden sm:flex shrink-0 items-center gap-2 whitespace-nowrap h-8 px-3 rounded-md text-xs font-semibold transition-colors ${isTeacherOpen ? 'bg-white/[0.12] text-white' : 'bg-[var(--tb-accent)] text-black'}`}
        >
          <GraduationCap className="h-4 w-4" />
          {tr('Спросить Лилит')}
        </button>
      </div>
    </header>
  );
};

export default TopBar;
