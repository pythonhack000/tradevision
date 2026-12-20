
import { tr } from '../utils/i18n';
import React from 'react';
import { TrendingUp, GraduationCap, Settings2, Wallet, Newspaper, Radar } from './Icons';
import { ChartMode } from '../types';

interface SidebarProps {
  currentMode: ChartMode;
  onModeChange: (mode: ChartMode) => void;
  onSettingsClick?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentMode, onModeChange: changeMode, onSettingsClick }) => {
  const onModeChange = changeMode;
  const getButtonClass = (mode: ChartMode) => {
    const isActive = currentMode === mode;
    return `relative w-full p-2 sm:p-3 flex justify-center items-center transition-colors touch-active ${isActive
        ? 'text-white tb-chalk-v'
        : 'text-[var(--text-secondary)] hover:text-white'
    }`;
  };

  return (
    <aside className="hidden sm:flex flex-shrink-0 w-[44px] sm:w-[50px] bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex-col items-center py-1 sm:py-2 space-y-1 sm:space-y-2 z-20">
      <button 
        className={getButtonClass('standard')} 
        onClick={() => onModeChange('standard')}
        title={tr('График')}
      >
        <TrendingUp className="h-5 w-5" />
      </button>

      <button 
        className={getButtonClass('ai')} 
        onClick={() => onModeChange('ai')}
        data-sfx="open"
        title={tr('Лилит, учитель')}
      >
        <GraduationCap className="h-5 w-5" />
      </button>

      <button
        className={getButtonClass('portfolio')}
        onClick={() => onModeChange('portfolio')}
        title={tr('Мой капитал')}
      >
        <Wallet className="h-5 w-5" />
      </button>

      <button
        className={getButtonClass('news')}
        onClick={() => onModeChange('news')}
        title={tr('Новости')}
      >
        <Newspaper className="h-5 w-5" />
      </button>

      <button
        className={getButtonClass('signals')}
        onClick={() => onModeChange('signals')}
        title={tr('Проверка сигналов')}
      >
        <Radar className="h-5 w-5" />
      </button>

      <div className="flex-grow"></div>

      <button
        onClick={onSettingsClick}
        data-sfx="open"
        className="w-full p-2 sm:p-3 flex justify-center items-center text-gray-400 hover:text-white hover:bg-[#252525] active:bg-[#2d2d2d] transition-colors touch-active mb-2"
        title={tr('Настройки')}
      >
        <Settings2 className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
    </aside>
  );
};

export default Sidebar;
