import React from 'react';
import { 
  MousePointer2, Crosshair, TrendingUp, Minus, SeparatorVertical, 
  Square, GitMerge, Type, Magnet, LockOpen, Eye, Trash2, Star
} from './Icons';
import { DrawingTool } from '../types';

interface DrawingToolbarProps {
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  onClearDrawings: () => void;
  onOpenTemplates?: () => void;
  onToggleFavorites?: () => void;
  isFavoritesVisible?: boolean;
  isHidden: boolean;
}

const DrawingToolbar: React.FC<DrawingToolbarProps> = ({ activeTool, onToolChange, onClearDrawings, onOpenTemplates, onToggleFavorites, isFavoritesVisible = true, isHidden }) => {
  if (isHidden) return null;

  const tools: { id: DrawingTool; icon: React.ReactNode; label: string }[] = [
    { id: 'cursor', icon: <MousePointer2 className="h-5 w-5" />, label: 'Cursor' },
    { id: 'crosshair', icon: <Crosshair className="h-5 w-5" />, label: 'Crosshair' },
    { id: 'trendline', icon: <TrendingUp className="h-5 w-5" />, label: 'Trend Line' },
    { id: 'horizontal', icon: <Minus className="h-5 w-5" />, label: 'Horizontal Line' },
    { id: 'vertical', icon: <SeparatorVertical className="h-5 w-5" />, label: 'Vertical Line' },
    { id: 'rectangle', icon: <Square className="h-5 w-5" />, label: 'Rectangle' },
    { id: 'longPosition', icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="20" height="20" fill="none"><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M4.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 6.5A2.5 2.5 0 0 1 6.95 6H24v1H6.95A2.5 2.5 0 0 1 2 6.5zM4.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 16.5a2.5 2.5 0 0 1 4.95-.5h13.1a2.5 2.5 0 1 1 0 1H6.95A2.5 2.5 0 0 1 2 16.5zM22.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-18 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 22.5a2.5 2.5 0 0 1 4.95-.5H24v1H6.95A2.5 2.5 0 0 1 2 22.5z"></path><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M22.4 8.94l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91z"></path></svg>, label: 'Long Position' },
    { id: 'shortPosition', icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="20" height="20" fill="none"><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M4.5 24a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 22.5a2.5 2.5 0 0 0 4.95.5H24v-1H6.95a2.5 2.5 0 0 0-4.95.5zM4.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 12.5a2.5 2.5 0 0 0 4.95.5h13.1a2.5 2.5 0 1 0 0-1H6.95a2.5 2.5 0 0 0-4.95.5zM22.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm-18-6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 6.5a2.5 2.5 0 0 0 4.95.5H24V6H6.95A2.5 2.5 0 0 0 2 6.5z"></path><path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M22.4 20.06l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.4-.63-.4.91 1.39.63.41-.91zm-4-1.8L9 14.03l-.4.91 1.39.63.41-.91z"></path></svg>, label: 'Short Position' },
    { id: 'text', icon: <Type className="h-5 w-5" />, label: 'Text' },
  ];

  return (
    <div className="hidden sm:flex flex-shrink-0 w-[44px] sm:w-[50px] bg-[var(--bg-primary)] border-r border-[var(--border-color)] flex-col items-center py-1 sm:py-2 space-y-0.5 sm:space-y-1 overflow-y-auto z-10">
      {tools.map((tool, index) => (
        <React.Fragment key={tool.id}>
           {index === 2 && <div className="h-px w-6 sm:w-8 bg-[var(--border-color)] my-0.5 sm:my-1"></div>}
           <button
             onClick={() => onToolChange(tool.id)}
             className={`p-2 sm:p-3 rounded transition-colors touch-active ${
               activeTool === tool.id 
                 ? 'bg-[#2d2d2d] text-[var(--accent-blue)]' 
                 : 'text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#2d2d2d]'
             }`}
             title={tool.label}
           >
             <span className="[&>svg]:h-4 [&>svg]:w-4 sm:[&>svg]:h-5 sm:[&>svg]:w-5">{tool.icon}</span>
           </button>
        </React.Fragment>
      ))}
      
      <div className="h-px w-6 sm:w-8 bg-[var(--border-color)] my-0.5 sm:my-1"></div>
      
      <button className="p-2 sm:p-3 rounded text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#2d2d2d] touch-active" title="Magnet Mode">
        <Magnet className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
      <button className="p-2 sm:p-3 rounded text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#2d2d2d] touch-active" title="Lock">
        <LockOpen className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
      <button className="p-2 sm:p-3 rounded text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#2d2d2d] touch-active" title="Hide">
        <Eye className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
      <button 
        onClick={onClearDrawings}
        className="p-2 sm:p-3 rounded text-[var(--text-secondary)] hover:bg-[#252525] hover:text-red-400 active:bg-[#2d2d2d] touch-active" 
        title="Delete All"
      >
        <Trash2 className="h-4 w-4 sm:h-5 sm:w-5" />
      </button>
      
      {onOpenTemplates && (
        <>
          <div className="h-px w-6 sm:w-8 bg-[var(--border-color)] my-0.5 sm:my-1"></div>
          <button 
            onClick={onOpenTemplates}
            className="p-2 sm:p-3 rounded text-[var(--text-secondary)] hover:bg-[#252525] hover:text-[var(--accent-blue)] active:bg-[#2d2d2d] touch-active" 
            title="Drawing Templates"
          >
            <svg className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
            </svg>
          </button>
        </>
      )}
      
      {/* Floating Favorites Toolbar Toggle */}
      {onToggleFavorites && (
        <>
          <div className="flex-1"></div>
          <button 
            onClick={onToggleFavorites}
            className={`p-2 sm:p-3 rounded transition-colors touch-active ${
              isFavoritesVisible
                ? 'bg-[#2d2d2d] text-yellow-400'
                : 'text-[var(--text-secondary)] hover:bg-[#252525] hover:text-yellow-400 active:bg-[#2d2d2d]'
            }`}
            title="Show Favorite Drawing Tools"
          >
            <Star className={`h-4 w-4 sm:h-5 sm:w-5 ${isFavoritesVisible ? 'fill-current' : ''}`} />
          </button>
        </>
      )}
    </div>
  );
};

export default DrawingToolbar;