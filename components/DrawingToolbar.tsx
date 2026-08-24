import React, { useState, useRef, useEffect } from 'react';
import {
  MousePointer2, Crosshair, TrendingUp, Minus, SeparatorVertical,
  Square, GitMerge, Type, Magnet, LockOpen, Eye, Trash2, Star, ChevronRight,
  PenTool, Circle, Ruler, MoveUpRight, ArrowLeftRight, Radar, Waypoints, Triangle, ArrowUpRight
} from './Icons';
import { DrawingTool } from '../types';

interface DrawingToolbarProps {
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  onClearDrawings: () => void;
  onToggleFavorites?: () => void;
  isFavoritesVisible?: boolean;
  isHidden: boolean;
}

interface ToolEntry { id: DrawingTool; icon: React.ReactNode; label: string; }
interface ToolGroup { id: string; label: string; tools: ToolEntry[]; }

// Grouped like TradingView's left toolbar: one visible icon per group (the
// last tool picked from it), click to open a flyout with the rest of the
// group's tools. Keeps the column short instead of one long scrolling list.
const GROUPS: ToolGroup[] = [
  { id: 'cursor', label: 'Cursors', tools: [
      { id: 'cursor', icon: <MousePointer2 className="h-5 w-5" />, label: 'Cursor' },
      { id: 'crosshair', icon: <Crosshair className="h-5 w-5" />, label: 'Crosshair' },
  ]},
  { id: 'lines', label: 'Lines', tools: [
      { id: 'trendline', icon: <TrendingUp className="h-5 w-5" />, label: 'Trend Line' },
      { id: 'ray', icon: <MoveUpRight className="h-5 w-5" />, label: 'Ray' },
      { id: 'extendedLine', icon: <ArrowLeftRight className="h-5 w-5" />, label: 'Extended Line' },
      { id: 'arrow', icon: <ArrowUpRight className="h-5 w-5" />, label: 'Arrow' },
      { id: 'horizontal', icon: <Minus className="h-5 w-5" />, label: 'Horizontal Line' },
      { id: 'vertical', icon: <SeparatorVertical className="h-5 w-5" />, label: 'Vertical Line' },
  ]},
  { id: 'fib', label: 'Fibonacci', tools: [
      { id: 'fibonacci', icon: <GitMerge className="h-5 w-5" />, label: 'Fib Retracement' },
      { id: 'fibExtension', icon: <Waypoints className="h-5 w-5" />, label: 'Fib Extension' },
      { id: 'fibFan', icon: <Radar className="h-5 w-5" />, label: 'Fib Fan' },
  ]},
  { id: 'shapes', label: 'Shapes', tools: [
      { id: 'rectangle', icon: <Square className="h-5 w-5" />, label: 'Rectangle' },
      { id: 'ellipse', icon: <Circle className="h-5 w-5" />, label: 'Ellipse' },
      { id: 'triangle', icon: <Triangle className="h-5 w-5" />, label: 'Triangle' },
  ]},
  { id: 'annotate', label: 'Annotate', tools: [
      { id: 'brush', icon: <PenTool className="h-5 w-5" />, label: 'Brush' },
      { id: 'text', icon: <Type className="h-5 w-5" />, label: 'Text' },
      { id: 'measure', icon: <Ruler className="h-5 w-5" />, label: 'Measure' },
  ]},
];

const DrawingToolbar: React.FC<DrawingToolbarProps> = ({ activeTool, onToolChange, onClearDrawings, onToggleFavorites, isFavoritesVisible = true, isHidden }) => {
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [lastToolByGroup, setLastToolByGroup] = useState<Record<string, DrawingTool>>({});
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpenGroupId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (isHidden) return null;

  const currentToolFor = (group: ToolGroup): ToolEntry => {
    const activeInGroup = group.tools.find(t => t.id === activeTool);
    if (activeInGroup) return activeInGroup;
    const lastId = lastToolByGroup[group.id];
    return group.tools.find(t => t.id === lastId) || group.tools[0];
  };

  const pickTool = (group: ToolGroup, tool: ToolEntry) => {
    setLastToolByGroup(prev => ({ ...prev, [group.id]: tool.id }));
    onToolChange(tool.id);
    setOpenGroupId(null);
  };

  return (
    <div ref={containerRef} className="hidden sm:flex flex-shrink-0 w-[44px] sm:w-[50px] bg-[var(--bg-primary)] border-r border-[var(--border-color)] flex-col items-center py-1 sm:py-2 space-y-0.5 sm:space-y-1 z-10">
      {GROUPS.map((group) => {
        const current = currentToolFor(group);
        const isGroupActive = group.tools.some(t => t.id === activeTool);
        const isOpen = openGroupId === group.id;
        return (
          <div key={group.id} className="relative">
            <button
              onClick={() => {
                if (group.tools.length === 1) { pickTool(group, group.tools[0]); return; }
                setOpenGroupId(isOpen ? null : group.id);
              }}
              className={`relative p-2 sm:p-3 rounded transition-colors touch-active ${
                isGroupActive || isOpen
                  ? 'bg-[#2d2d2d] text-[var(--accent-blue)]'
                  : 'text-[var(--text-secondary)] hover:bg-[#252525] hover:text-white active:bg-[#2d2d2d]'
              }`}
              title={current.label}
            >
              <span className="[&>svg]:h-4 [&>svg]:w-4 sm:[&>svg]:h-5 sm:[&>svg]:w-5">{current.icon}</span>
              {group.tools.length > 1 && (
                <span className="absolute bottom-0 right-0 text-[var(--text-secondary)] opacity-60">
                  <ChevronRight className="h-2 w-2 rotate-45" />
                </span>
              )}
            </button>

            {isOpen && (
              <div className="absolute left-full top-0 ml-1.5 w-48 bg-[#1c1c1c] border border-white/15 rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.6)] overflow-hidden z-50 py-1.5">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/40 border-b border-white/10 mb-1">{group.label}</div>
                {group.tools.map(tool => (
                  <button
                    key={tool.id}
                    onClick={() => pickTool(group, tool)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm font-medium transition-colors ${
                      activeTool === tool.id ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="[&>svg]:h-4 [&>svg]:w-4">{tool.icon}</span>
                    {tool.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}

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
