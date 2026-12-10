/**
 * Floating Drawing Toolbar
 * A draggable toolbar for favorite drawing tools, similar to TradingView
 */

import { tr } from '../utils/i18n';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { DrawingTool, DrawingStyle } from '../types';

interface FavoriteDrawingTool {
  id: string;
  tool: DrawingTool;
  icon: React.ReactNode;
  name: string;
}

interface FloatingDrawingToolbarProps {
  isVisible: boolean;
  onClose: () => void;
  activeTool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  favorites: FavoriteDrawingTool[];
  onUpdateFavorites: (favorites: FavoriteDrawingTool[]) => void;
}

// SVG Icons for drawing tools
const DrawingIcons = {
  trendline: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M7.354 21.354l14-14-.707-.707-14 14z"></path>
        <path d="M22.5 7c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM5.5 24c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"></path>
      </g>
    </svg>
  ),
  horizontal: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M4 15h8.5v-1h-8.5zM16.5 15h8.5v-1h-8.5z"></path>
        <path d="M14.5 16c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"></path>
      </g>
    </svg>
  ),
  rectangle: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M7.5 6h13v-1h-13z"></path>
        <path d="M7.5 23h13v-1h-13z"></path>
        <path d="M5 7.5v13h1v-13z"></path>
        <path d="M22 7.5v13h1v-13z"></path>
        <path d="M5.5 7c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM22.5 7c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM22.5 24c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM5.5 24c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"></path>
      </g>
    </svg>
  ),
  vertical: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M15 4v8.5h-1v-8.5zM15 16.5v8.5h-1v-8.5z"></path>
        <path d="M16 14.5c0 .828-.672 1.5-1.5 1.5s-1.5-.672-1.5-1.5.672-1.5 1.5-1.5 1.5.672 1.5 1.5zm1 0c0-1.381-1.119-2.5-2.5-2.5s-2.5 1.119-2.5 2.5 1.119 2.5 2.5 2.5 2.5-1.119 2.5-2.5z"></path>
      </g>
    </svg>
  ),
  fibonacci: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M3 5h22v-1h-22z"></path>
        <path d="M3 17h22v-1h-22z"></path>
        <path d="M3 11h19.5v-1h-19.5z"></path>
        <path d="M5.5 23h19.5v-1h-19.5z"></path>
        <path d="M3.5 24c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM24.5 12c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"></path>
      </g>
    </svg>
  ),
  text: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <path fill="currentColor" d="M8 6.5c0-.28.22-.5.5-.5H14v16h-2v1h5v-1h-2V6h5.5c.28 0 .5.22.5.5V9h1V6.5c0-.83-.67-1.5-1.5-1.5h-12C7.67 5 7 5.67 7 6.5V9h1V6.5Z"></path>
    </svg>
  ),
  arrow: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor">
        <path d="M5.854 21.854l17-17-.708-.708-17 17z"></path>
        <path d="M22 4h-8v1h6.293l-17 17 .707.707 17-17V12h1V4z"></path>
      </g>
    </svg>
  ),
  longPosition: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28" fill="none">
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M4.5 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 6.5A2.5 2.5 0 0 1 6.95 6H24v1H6.95A2.5 2.5 0 0 1 2 6.5zM4.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 16.5a2.5 2.5 0 0 1 4.95-.5h13.1a2.5 2.5 0 1 1 0 1H6.95A2.5 2.5 0 0 1 2 16.5zM22.5 15a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm-18 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM2 22.5a2.5 2.5 0 0 1 4.95-.5H24v1H6.95A2.5 2.5 0 0 1 2 22.5z"></path>
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M22.4 8.94l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.39.63-.41-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91zm-4 1.8l-1.4.63-.4-.91 1.39-.63.41.91z"></path>
    </svg>
  ),
  shortPosition: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28" fill="none">
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M4.5 24a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 22.5a2.5 2.5 0 0 0 4.95.5H24v-1H6.95a2.5 2.5 0 0 0-4.95.5zM4.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 12.5a2.5 2.5 0 0 0 4.95.5h13.1a2.5 2.5 0 1 0 0-1H6.95a2.5 2.5 0 0 0-4.95.5zM22.5 14a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm-18-6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM2 6.5a2.5 2.5 0 0 0 4.95.5H24V6H6.95A2.5 2.5 0 0 0 2 6.5z"></path>
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M22.4 20.06l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.39-.63-.41.91 1.39.63.41-.91zm-4-1.8l-1.4-.63-.4.91 1.39.63.41-.91zm-4-1.8L9 14.03l-.4.91 1.39.63.41-.91z"></path>
    </svg>
  ),
  brush: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor" fillRule="nonzero">
        <path d="M1.789 23l.859-.854.221-.228c.18-.19.38-.409.597-.655.619-.704 1.238-1.478 1.815-2.298.982-1.396 1.738-2.776 2.177-4.081 1.234-3.667 5.957-4.716 8.923-1.263 3.251 3.785-.037 9.38-5.379 9.38h-9.211zm9.211-1c4.544 0 7.272-4.642 4.621-7.728-2.45-2.853-6.225-2.015-7.216.931-.474 1.408-1.273 2.869-2.307 4.337-.599.852-1.241 1.653-1.882 2.383l-.068.078h6.853z"></path>
        <path d="M18.182 6.002l-1.419 1.286c-1.031.935-1.075 2.501-.096 3.48l1.877 1.877c.976.976 2.553.954 3.513-.045l5.65-5.874-.721-.693-5.65 5.874c-.574.596-1.507.609-2.086.031l-1.877-1.877c-.574-.574-.548-1.48.061-2.032l1.419-1.286-.672-.741z"></path>
      </g>
    </svg>
  ),
  dateRange: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <g fill="currentColor">
        <path fillRule="nonzero" d="M6.5 23v1h17.5v-17.5h-1v16.5z"></path>
        <path fillRule="nonzero" d="M21.5 5v-1h-17.5v17.5h1v-16.5z"></path>
        <path fillRule="nonzero" d="M4.5 25c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5zM23.5 6c.828 0 1.5-.672 1.5-1.5s-.672-1.5-1.5-1.5-1.5.672-1.5 1.5.672 1.5 1.5 1.5zm0 1c-1.381 0-2.5-1.119-2.5-2.5s1.119-2.5 2.5-2.5 2.5 1.119 2.5 2.5-1.119 2.5-2.5 2.5z"></path>
        <path fillRule="nonzero" d="M13 9v13h1v-13z"></path>
        <path d="M13.5 6l2.5 3h-5z"></path>
        <path fillRule="nonzero" d="M19 14h-13v1h13z"></path>
        <path d="M19 17v-5l3 2.5z"></path>
      </g>
    </svg>
  ),
  path: (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="28" height="28">
      <path fill="currentColor" d="M11 10.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zm4 7a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0zm11-8.8V13h1V7h-6v1h4.3l-7.42 7.41a2.49 2.49 0 0 0-2.76 0l-3.53-3.53a2.5 2.5 0 1 0-4.17 0L1 18.29l.7.71 6.42-6.41a2.49 2.49 0 0 0 2.76 0l3.53 3.53a2.5 2.5 0 1 0 4.17 0z"></path>
    </svg>
  ),
};

// Default favorite tools
const DEFAULT_FAVORITES: FavoriteDrawingTool[] = [
  { id: '1', tool: 'trendline', icon: DrawingIcons.trendline, name: tr('Трендовая линия') },
  { id: '2', tool: 'horizontal', icon: DrawingIcons.horizontal, name: tr('Горизонтальный уровень') },
  { id: '3', tool: 'rectangle', icon: DrawingIcons.rectangle, name: tr('Прямоугольник') },
  { id: '4', tool: 'vertical', icon: DrawingIcons.vertical, name: tr('Вертикаль') },
  { id: '5', tool: 'fibonacci', icon: DrawingIcons.fibonacci, name: tr('Фибоначчи') },
  { id: '6', tool: 'text', icon: DrawingIcons.text, name: tr('Текст') },
  { id: '7', tool: 'brush', icon: DrawingIcons.brush, name: tr('Кисть (B)') },
];

const STORAGE_KEY = 'tv_floating_toolbar_position';
/** Bottom edge of the symbol, price and OHLC lines drawn at the top of the chart. */
const CHART_HEADER_BOTTOM_PX = 160;
/** Distance from the window bottom: above the time axis and the mobile tab bar. */
const BOTTOM_OFFSET_PX = 150;
const FAVORITES_STORAGE_KEY = 'tv_favorite_drawing_tools';

const FloatingDrawingToolbar: React.FC<FloatingDrawingToolbarProps> = ({
  isVisible,
  onClose,
  activeTool,
  onToolChange,
  favorites,
  onUpdateFavorites,
}) => {
  // Default: centred above the time axis, clear of the price and OHLC header at the top of the chart.
  const getDefaultPosition = () => ({
    x: Math.max(100, (window.innerWidth / 2) - 150),
    y: Math.max(CHART_HEADER_BOTTOM_PX, window.innerHeight - BOTTOM_OFFSET_PX),
  });
  
  const [position, setPosition] = useState(getDefaultPosition);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Load position from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const pos = JSON.parse(saved);
        // Validate that position is within viewport
        const validX = Math.max(0, Math.min(window.innerWidth - 300, pos.x));
        const validY = Math.max(0, Math.min(window.innerHeight - 50, pos.y));
        // An old saved spot over the chart header hides the price; fall back to the default.
        setPosition(validY < CHART_HEADER_BOTTOM_PX ? getDefaultPosition() : { x: validX, y: validY });
      } else {
        setPosition(getDefaultPosition());
      }
    } catch (e) {
      console.error('Failed to load toolbar position', e);
    }
  }, []);

  // Save position to localStorage
  useEffect(() => {
    if (!isDragging) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(position));
      } catch (e) {
        console.error('Failed to save toolbar position', e);
      }
    }
  }, [position, isDragging]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (toolbarRef.current) {
      setIsDragging(true);
      dragOffset.current = {
        x: e.clientX - position.x,
        y: e.clientY - position.y,
      };
    }
  }, [position]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (toolbarRef.current && e.touches.length === 1) {
      setIsDragging(true);
      const touch = e.touches[0];
      dragOffset.current = {
        x: touch.clientX - position.x,
        y: touch.clientY - position.y,
      };
    }
  }, [position]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = Math.max(0, Math.min(window.innerWidth - 200, e.clientX - dragOffset.current.x));
        const newY = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragOffset.current.y));
        setPosition({ x: newX, y: newY });
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isDragging && e.touches.length === 1) {
        const touch = e.touches[0];
        const newX = Math.max(0, Math.min(window.innerWidth - 200, touch.clientX - dragOffset.current.x));
        const newY = Math.max(0, Math.min(window.innerHeight - 50, touch.clientY - dragOffset.current.y));
        setPosition({ x: newX, y: newY });
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.addEventListener('touchmove', handleTouchMove);
      document.addEventListener('touchend', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleMouseUp);
    };
  }, [isDragging]);

  if (!isVisible) return null;

  return (
    <div
      ref={toolbarRef}
      className="hidden sm:block fixed bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 select-none"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        touchAction: 'none',
      }}
    >
      <div className="flex items-center">
        {/* Drag Handle */}
        <div
          className="flex items-center justify-center px-2 py-3 cursor-grab active:cursor-grabbing text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-r border-[var(--border-color)]"
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 12" width="8" height="12" fill="currentColor">
            <rect width="2" height="2" rx="1"></rect>
            <rect width="2" height="2" rx="1" y="5"></rect>
            <rect width="2" height="2" rx="1" y="10"></rect>
            <rect width="2" height="2" rx="1" x="6"></rect>
            <rect width="2" height="2" rx="1" x="6" y="5"></rect>
            <rect width="2" height="2" rx="1" x="6" y="10"></rect>
          </svg>
        </div>

        {/* Favorite Tools */}
        <div className="flex items-center px-1">
          {favorites.map((fav) => (
            <button
              key={fav.id}
              onClick={() => onToolChange(fav.tool)}
              className={`p-2 rounded transition-colors ${
                activeTool === fav.tool
                  ? 'bg-[#333] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
              }`}
              title={fav.name}
            >
              <span className="[&>svg]:w-5 [&>svg]:h-5">{fav.icon}</span>
            </button>
          ))}
        </div>

        {/* Close Button */}
        <div className="border-l border-[var(--border-color)] px-1">
          <button
            onClick={onClose}
            className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white transition-colors"
            title={tr('Закрыть')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};

// Active Drawing Toolbar - shows when a drawing is selected
interface ActiveDrawingToolbarProps {
  isVisible: boolean;
  selectedDrawing: { id: string; tool: DrawingTool; style: DrawingStyle } | null;
  onStyleChange: (style: Partial<DrawingStyle>) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onLock: () => void;
  isLocked: boolean;
  initialPosition?: { x: number; y: number };
}

export const ActiveDrawingToolbar: React.FC<ActiveDrawingToolbarProps> = ({
  isVisible,
  selectedDrawing,
  onStyleChange,
  onDelete,
  onDuplicate,
  onLock,
  isLocked,
  initialPosition = { x: 200, y: 80 },
}) => {
  const [position, setPosition] = useState(initialPosition);
  const [isDragging, setIsDragging] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const toolbarRef = useRef<HTMLDivElement>(null);

  const colors = [
    '#ffffff', '#808080', '#404040', '#000000',
    '#ef5350', '#f44336', '#e91e63', '#9c27b0',
    '#673ab7', '#3f51b5', '#2196f3', '#03a9f4',
    '#00bcd4', '#009688', '#4caf50', '#8bc34a',
    '#cddc39', '#ffeb3b', '#ffc107', '#ff9800',
  ];

  const lineWidths = [1, 2, 3, 4];

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    setIsDragging(true);
    dragOffset.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
  }, [position]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      const touch = e.touches[0];
      dragOffset.current = {
        x: touch.clientX - position.x,
        y: touch.clientY - position.y,
      };
    }
  }, [position]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = Math.max(0, Math.min(window.innerWidth - 300, e.clientX - dragOffset.current.x));
        const newY = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragOffset.current.y));
        setPosition({ x: newX, y: newY });
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isDragging && e.touches.length === 1) {
        const touch = e.touches[0];
        const newX = Math.max(0, Math.min(window.innerWidth - 300, touch.clientX - dragOffset.current.x));
        const newY = Math.max(0, Math.min(window.innerHeight - 50, touch.clientY - dragOffset.current.y));
        setPosition({ x: newX, y: newY });
      }
    };

    const handleMouseUp = () => setIsDragging(false);

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.addEventListener('touchmove', handleTouchMove);
      document.addEventListener('touchend', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleMouseUp);
    };
  }, [isDragging]);

  // Update position when initialPosition changes
  useEffect(() => {
    setPosition(initialPosition);
  }, [initialPosition.x, initialPosition.y]);

  if (!isVisible || !selectedDrawing) return null;

  return (
    <div
      ref={toolbarRef}
      className="fixed bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl z-50 select-none"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        touchAction: 'none',
      }}
    >
      <div className="flex items-center">
        {/* Drag Handle */}
        <div
          className="flex items-center justify-center px-2 py-3 cursor-grab active:cursor-grabbing text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-r border-[var(--border-color)]"
          onMouseDown={handleMouseDown}
          onTouchStart={handleTouchStart}
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 12" width="8" height="12" fill="currentColor">
            <rect width="2" height="2" rx="1"></rect>
            <rect width="2" height="2" rx="1" y="5"></rect>
            <rect width="2" height="2" rx="1" y="10"></rect>
            <rect width="2" height="2" rx="1" x="6"></rect>
            <rect width="2" height="2" rx="1" x="6" y="5"></rect>
            <rect width="2" height="2" rx="1" x="6" y="10"></rect>
          </svg>
        </div>

        {/* Color Picker */}
        <div className="relative px-1">
          <button
            onClick={() => setShowColorPicker(!showColorPicker)}
            className="p-2 rounded hover:bg-[#2a2a2a] transition-colors flex items-center gap-1"
            title={tr('Цвет линии')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
              <path d="M10.62.72a2.47 2.47 0 0 1 3.5 0l1.16 1.16c.96.97.96 2.54 0 3.5l-.58.58-8.9 8.9-1 1-.14.14H0v-4.65l.14-.15 1-1 8.9-8.9.58-.58Zm2.8.7a1.48 1.48 0 0 0-2.1 0l-.23.23 3.26 3.26.23-.23c.58-.58.58-1.52 0-2.1l-1.16-1.16Zm.23 4.2-3.26-3.27-8.2 8.2 3.25 3.27 8.2-8.2Zm-8.9 8.9-3.27-3.26-.5.5V15h3.27l.5-.5Z"></path>
            </svg>
            <div
              className="w-4 h-4 rounded border border-[var(--border-color)]"
              style={{ backgroundColor: selectedDrawing.style.lineColor }}
            />
          </button>
          
          {showColorPicker && (
            <div className="absolute top-full left-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2 shadow-xl z-60">
              <div className="grid grid-cols-4 gap-1">
                {colors.map((color) => (
                  <button
                    key={color}
                    onClick={() => {
                      onStyleChange({ lineColor: color });
                      setShowColorPicker(false);
                    }}
                    className={`w-6 h-6 rounded border ${
                      selectedDrawing.style.lineColor === color
                        ? 'border-white'
                        : 'border-[var(--border-color)]'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Line Width */}
        <div className="flex items-center px-1 border-l border-[var(--border-color)]">
          {lineWidths.map((width) => (
            <button
              key={width}
              onClick={() => onStyleChange({ lineWidth: width })}
              className={`p-2 rounded transition-colors ${
                selectedDrawing.style.lineWidth === width
                  ? 'bg-[#333] text-white'
                  : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
              }`}
              title={`${width}px`}
            >
              <svg width="18" height="18" viewBox="0 0 18 18">
                <rect
                  x="0"
                  y={9 - width / 2}
                  width="18"
                  height={width}
                  fill="currentColor"
                  rx={width / 2}
                />
              </svg>
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex items-center px-1 border-l border-[var(--border-color)]">
          {/* Duplicate */}
          <button
            onClick={onDuplicate}
            className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white transition-colors"
            title={tr('Дублировать')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>

          {/* Lock */}
          <button
            onClick={onLock}
            className={`p-2 rounded transition-colors ${
              isLocked
                ? 'bg-[#333] text-yellow-400'
                : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
            }`}
            title={isLocked ? 'Unlock' : 'Lock'}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="18" height="18" fill="currentColor">
              <path fillRule="evenodd" d="M14 6a3 3 0 0 0-3 3v3h8.5a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 6 21.5v-7A2.5 2.5 0 0 1 8.5 12H10V9a4 4 0 0 1 8 0h-1a3 3 0 0 0-3-3zm-1 11a1 1 0 1 1 2 0v2a1 1 0 1 1-2 0v-2zm-6-2.5c0-.83.67-1.5 1.5-1.5h11c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-11A1.5 1.5 0 0 1 7 21.5v-7z"></path>
            </svg>
          </button>

          {/* Delete */}
          <button
            onClick={onDelete}
            className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-red-400 transition-colors"
            title={tr('Удалить')}
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="18" height="18" fill="currentColor">
              <path d="M18 7h5v1h-2.01l-1.33 14.64a1.5 1.5 0 0 1-1.5 1.36H9.84a1.5 1.5 0 0 1-1.49-1.36L7.01 8H5V7h5V6c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v1Zm-6-2a1 1 0 0 0-1 1v1h6V6a1 1 0 0 0-1-1h-4ZM8.02 8l1.32 14.54a.5.5 0 0 0 .5.46h8.33a.5.5 0 0 0 .5-.46L19.99 8H8.02Z"></path>
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};

export { DEFAULT_FAVORITES, DrawingIcons };
export type { FavoriteDrawingTool };
export default FloatingDrawingToolbar;
