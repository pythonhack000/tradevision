
import React from 'react';
import { TrendingUp, Sparkles, Settings2, Wallet } from './Icons';
import { sfx } from '../portfolio/sound/sfx';
import { ChartMode } from '../types';

interface SidebarProps {
  currentMode: ChartMode;
  onModeChange: (mode: ChartMode) => void;
  onSettingsClick?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ currentMode, onModeChange: changeMode, onSettingsClick }) => {
  const onModeChange = (mode: ChartMode) => {
    sfx.play('select');
    changeMode(mode);
  };
  const getButtonClass = (mode: ChartMode) => {
    const isActive = currentMode === mode;
    return `w-full p-2 sm:p-3 flex justify-center items-center transition-all duration-200 border-l-2 touch-active ${isActive 
        ? 'border-[var(--accent-blue)] text-white bg-[#2d2d2d]' 
        : 'border-transparent text-gray-400 hover:text-white hover:bg-[#252525] active:bg-[#2d2d2d]'
    }`;
  };

  return (
    <aside className="hidden sm:flex flex-shrink-0 w-[44px] sm:w-[50px] bg-[var(--bg-secondary)] border-r border-[var(--border-color)] flex-col items-center py-1 sm:py-2 space-y-1 sm:space-y-2 z-20">
      <button 
        className={getButtonClass('standard')} 
        onClick={() => onModeChange('standard')}
        title="Chart Mode"
      >
        <TrendingUp className="h-5 w-5" />
      </button>

      <button 
        className={getButtonClass('ai')} 
        onClick={() => onModeChange('ai')}
        title="AI Assistant"
      >
        <Sparkles className="h-5 w-5" />
      </button>

      <button
        className={getButtonClass('portfolio')}
        onClick={() => onModeChange('portfolio')}
        title="Мой капитал"
      >
        <Wallet className="h-5 w-5" />
      </button>

      <div className="flex-grow"></div>

      <button
        onClick={onSettingsClick}
        className="w-full p-2 sm:p-3 flex justify-center items-center text-gray-400 hover:text-white hover:bg-[#252525] active:bg-[#2d2d2d] transition-colors touch-active mb-2"
        title="Settings"
      >
        <Settings2 className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
    </aside>
  );
};

export default Sidebar;
