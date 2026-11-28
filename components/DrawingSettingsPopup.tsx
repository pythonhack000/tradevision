
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { DrawingObject, DrawingStyle } from '../types';
import { Lock, Settings2 } from './Icons';

interface DrawingSettingsPopupProps {
    drawing: DrawingObject;
    position: { x: number; y: number };
    onUpdate: (id: string, updates: Partial<DrawingObject>) => void;
    onDelete: (id: string) => void;
    onDuplicate: (drawing: DrawingObject) => void;
    onClose: () => void;
}

const DrawingSettingsPopup: React.FC<DrawingSettingsPopupProps> = ({
    drawing, position, onUpdate, onDelete, onDuplicate, onClose
}) => {
    const { style } = drawing;
    const toolbarRef = useRef<HTMLDivElement>(null);
    
    // Load saved position from localStorage or use default (top center)
    const getInitialPosition = () => {
        const saved = localStorage.getItem('tv_drawing_settings_pos');
        if (saved) {
            try {
                return JSON.parse(saved);
            } catch { }
        }
        // Default position: top center
        return { x: Math.max(10, window.innerWidth / 2 - 200), y: 60 };
    };
    
    // Dragging state - position is independent of drawing position
    const [pos, setPos] = useState(getInitialPosition);
    const [isDragging, setIsDragging] = useState(false);
    const dragOffset = useRef({ x: 0, y: 0 });
    
    // Dropdowns
    const [showColorPicker, setShowColorPicker] = useState(false);
    const [showWidthPicker, setShowWidthPicker] = useState(false);
    const [showStylePicker, setShowStylePicker] = useState(false);
    const [showFillMenu, setShowFillMenu] = useState(false);

    const updateStyle = (updates: Partial<DrawingStyle>) => {
        onUpdate(drawing.id, { style: { ...style, ...updates } });
    };

    const getHexColor = (color: string) => {
        if (color && color.startsWith('#')) return color;
        return '#ffffff'; 
    };

    // TradingView color palette
    const colorRows = [
        // Grayscale
        ['#ffffff', '#dbdbdb', '#b8b8b8', '#9c9c9c', '#808080', '#636363', '#4a4a4a', '#2e2e2e', '#0f0f0f', '#000000'],
        // Main colors
        ['#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63'],
        // Very light
        ['#fccbcd', '#ffe0b2', '#fff9c4', '#c8e6c9', '#ace5dc', '#b2ebf2', '#bbd9fb', '#d1c4e9', '#e1bee7', '#f8bbd0'],
        // Light
        ['#faa1a4', '#ffcc80', '#fff59d', '#a5d6a7', '#70ccbd', '#80deea', '#90bff9', '#b39ddb', '#ce93d8', '#f48fb1'],
        // Medium-light
        ['#f77c80', '#ffb74d', '#fff176', '#81c784', '#42bda8', '#4dd0e1', '#5b9cf6', '#9575cd', '#ba68c8', '#f06292'],
        // Medium
        ['#f7525f', '#ffa726', '#ffee58', '#66bb6a', '#22ab94', '#26c6da', '#3179f5', '#7e57c2', '#ab47bc', '#ec407a'],
        // Dark
        ['#b22833', '#f57c00', '#fbc02d', '#388e3c', '#056656', '#0097a7', '#1848cc', '#512da8', '#7b1fa2', '#c2185b'],
        // Very dark
        ['#801922', '#e65100', '#f57f17', '#1b5e20', '#00332a', '#006064', '#0c3299', '#311b92', '#4a148c', '#880e4f'],
    ];

    const lineWidths = [1, 2, 3, 4];
    const lineStyles = [
        { value: 0, label: 'Solid' },
        { value: 1, label: 'Dashed' },
        { value: 2, label: 'Dotted' },
    ];

    // Drag handlers
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        setIsDragging(true);
        dragOffset.current = {
            x: e.clientX - pos.x,
            y: e.clientY - pos.y,
        };
        e.preventDefault();
    }, [pos]);

    const handleTouchStart = useCallback((e: React.TouchEvent) => {
        if (e.touches.length === 1) {
            setIsDragging(true);
            const touch = e.touches[0];
            dragOffset.current = {
                x: touch.clientX - pos.x,
                y: touch.clientY - pos.y,
            };
        }
    }, [pos]);

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (isDragging) {
                const newX = Math.max(0, Math.min(window.innerWidth - 400, e.clientX - dragOffset.current.x));
                const newY = Math.max(0, Math.min(window.innerHeight - 50, e.clientY - dragOffset.current.y));
                const newPos = { x: newX, y: newY };
                setPos(newPos);
                // Save position immediately during drag
                localStorage.setItem('tv_drawing_settings_pos', JSON.stringify(newPos));
            }
        };

        const handleTouchMove = (e: TouchEvent) => {
            if (isDragging && e.touches.length === 1) {
                const touch = e.touches[0];
                const newX = Math.max(0, Math.min(window.innerWidth - 400, touch.clientX - dragOffset.current.x));
                const newY = Math.max(0, Math.min(window.innerHeight - 50, touch.clientY - dragOffset.current.y));
                const newPos = { x: newX, y: newY };
                setPos(newPos);
                // Save position immediately during drag
                localStorage.setItem('tv_drawing_settings_pos', JSON.stringify(newPos));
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

    // Close dropdowns when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
                setShowColorPicker(false);
                setShowWidthPicker(false);
                setShowStylePicker(false);
                setShowFillMenu(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const closeAllDropdowns = () => {
        setShowColorPicker(false);
        setShowWidthPicker(false);
        setShowStylePicker(false);
        setShowFillMenu(false);
    };

    return (
        <div
            ref={toolbarRef}
            className="fixed bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shadow-xl z-[60] select-none"
            style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                touchAction: 'none',
            }}
            onMouseDown={(e) => e.stopPropagation()}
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

                {/* Line Color */}
                <div className="relative px-1">
                    <button
                        onClick={() => {
                            closeAllDropdowns();
                            setShowColorPicker(!showColorPicker);
                        }}
                        className="p-2 rounded hover:bg-[#2a2a2a] transition-colors flex items-center gap-1"
                        title="Цвет линии"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
                            <path d="M10.62.72a2.47 2.47 0 0 1 3.5 0l1.16 1.16c.96.97.96 2.54 0 3.5l-.58.58-8.9 8.9-1 1-.14.14H0v-4.65l.14-.15 1-1 8.9-8.9.58-.58Zm2.8.7a1.48 1.48 0 0 0-2.1 0l-.23.23 3.26 3.26.23-.23c.58-.58.58-1.52 0-2.1l-1.16-1.16Zm.23 4.2-3.26-3.27-8.2 8.2 3.25 3.27 8.2-8.2Zm-8.9 8.9-3.27-3.26-.5.5V15h3.27l.5-.5Z"></path>
                        </svg>
                        <div
                            className="w-4 h-4 rounded border border-[var(--border-color)]"
                            style={{ backgroundColor: getHexColor(style.lineColor) }}
                        />
                    </button>
                    
                    {showColorPicker && (
                        <div className="absolute top-full left-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2 shadow-xl z-[70]">
                            <div className="flex flex-col gap-0.5">
                                {colorRows.map((row, rowIndex) => (
                                    <div key={rowIndex} className={`flex gap-0.5 ${rowIndex === 2 ? 'mt-2' : ''}`}>
                                        {row.map((color) => (
                                            <button
                                                key={color}
                                                onClick={() => {
                                                    updateStyle({ lineColor: color });
                                                    setShowColorPicker(false);
                                                }}
                                                className={`w-5 h-5 rounded-sm transition-all ${
                                                    getHexColor(style.lineColor).toLowerCase() === color.toLowerCase()
                                                        ? 'ring-2 ring-white ring-offset-1 ring-offset-[var(--bg-secondary)] scale-110'
                                                        : 'hover:ring-1 hover:ring-white/40'
                                                } ${color === '#ffffff' ? 'border border-[#4a4a4a]' : ''}`}
                                                style={{ backgroundColor: color }}
                                            />
                                        ))}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Line Width */}
                <div className="relative px-1 border-l border-[var(--border-color)]">
                    <button
                        onClick={() => {
                            closeAllDropdowns();
                            setShowWidthPicker(!showWidthPicker);
                        }}
                        className="p-2 rounded hover:bg-[#2a2a2a] transition-colors flex items-center gap-1"
                        title="Толщина линии"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 2" width="18" height="2">
                            <rect width="18" height="2" fill="currentColor" rx="1"></rect>
                        </svg>
                        <span className="text-xs text-[var(--text-secondary)] ml-1">{style.lineWidth}px</span>
                    </button>
                    
                    {showWidthPicker && (
                        <div className="absolute top-full left-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2 shadow-xl z-[70] min-w-[100px]">
                            {lineWidths.map((width) => (
                                <button
                                    key={width}
                                    onClick={() => {
                                        updateStyle({ lineWidth: width });
                                        setShowWidthPicker(false);
                                    }}
                                    className={`w-full px-3 py-2 flex items-center gap-3 rounded transition-colors ${
                                        style.lineWidth === width
                                            ? 'bg-[#333] text-white'
                                            : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
                                    }`}
                                >
                                    <svg width="30" height={width * 2 + 2} viewBox={`0 0 30 ${width * 2 + 2}`}>
                                        <rect x="0" y="1" width="30" height={width} fill="currentColor" rx={width / 2} />
                                    </svg>
                                    <span className="text-xs">{width}px</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Line Style */}
                <div className="relative px-1">
                    <button
                        onClick={() => {
                            closeAllDropdowns();
                            setShowStylePicker(!showStylePicker);
                        }}
                        className="p-2 rounded hover:bg-[#2a2a2a] transition-colors"
                        title="Стиль линии"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
                            {style.lineStyle === 0 && <path stroke="currentColor" strokeWidth="2" d="M4 14h20" />}
                            {style.lineStyle === 1 && <path stroke="currentColor" strokeWidth="2" strokeDasharray="6 4" d="M4 14h20" />}
                            {style.lineStyle === 2 && <path stroke="currentColor" strokeWidth="2" strokeDasharray="2 3" d="M4 14h20" />}
                        </svg>
                    </button>
                    
                    {showStylePicker && (
                        <div className="absolute top-full left-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-2 shadow-xl z-[70] min-w-[100px]">
                            {lineStyles.map((ls) => (
                                <button
                                    key={ls.value}
                                    onClick={() => {
                                        updateStyle({ lineStyle: ls.value });
                                        setShowStylePicker(false);
                                    }}
                                    className={`w-full px-3 py-2 flex items-center gap-3 rounded transition-colors ${
                                        style.lineStyle === ls.value
                                            ? 'bg-[#333] text-white'
                                            : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
                                    }`}
                                >
                                    <svg width="30" height="10" viewBox="0 0 30 10">
                                        <line x1="0" y1="5" x2="30" y2="5" stroke="currentColor" strokeWidth="2"
                                            strokeDasharray={ls.value === 0 ? 'none' : ls.value === 1 ? '6 4' : '2 3'} />
                                    </svg>
                                    <span className="text-xs">{ls.label}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Settings (for rectangle fill) */}
                {drawing.tool === 'rectangle' && (
                    <div className="relative px-1 border-l border-[var(--border-color)]">
                        <button
                            onClick={() => {
                                closeAllDropdowns();
                                setShowFillMenu(!showFillMenu);
                            }}
                            className="p-2 rounded hover:bg-[#2a2a2a] transition-colors"
                            title="Заливка"
                        >
                            <Settings2 className="w-5 h-5" />
                        </button>
                        
                        {showFillMenu && (
                            <div className="absolute top-full right-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3 shadow-xl z-[70] w-48">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs text-[var(--text-secondary)]">Заливка</span>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input type="checkbox" checked={style.fillEnabled !== false}
                                            onChange={() => updateStyle({ fillEnabled: !style.fillEnabled })}
                                            className="sr-only peer" />
                                        <div className="w-8 h-4 bg-[#333] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-gray-500"></div>
                                    </label>
                                </div>
                                
                                {style.fillEnabled !== false && (
                                    <>
                                        <div className="flex items-center gap-2 mb-2">
                                            <div className="relative w-6 h-6 rounded border border-[var(--border-color)] cursor-pointer"
                                                style={{ backgroundColor: getHexColor(style.fillColor) }}>
                                                <input type="color" value={getHexColor(style.fillColor)}
                                                    onChange={(e) => updateStyle({ fillColor: e.target.value })}
                                                    className="absolute opacity-0 w-full h-full cursor-pointer" />
                                            </div>
                                            <span className="text-xs text-[var(--text-secondary)]">Цвет</span>
                                        </div>
                                        
                                        <div className="flex items-center gap-2">
                                            <input type="range" min="0" max="0.5" step="0.01"
                                                value={style.fillOpacity ?? 0.2}
                                                onChange={(e) => updateStyle({ fillOpacity: parseFloat(e.target.value) })}
                                                className="flex-1 h-1 bg-[#333] rounded-lg appearance-none cursor-pointer" />
                                            <span className="text-xs text-[var(--text-secondary)] w-8">
                                                {Math.round((style.fillOpacity ?? 0.2) * 100)}%
                                            </span>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* Position tool settings (entry/SL/TP price editing) */}
                {(drawing.tool === 'longPosition' || drawing.tool === 'shortPosition') && (
                    <div className="relative px-1 border-l border-[var(--border-color)]">
                        <button
                            onClick={() => {
                                closeAllDropdowns();
                                setShowFillMenu(!showFillMenu);
                            }}
                            className="p-2 rounded hover:bg-[#2a2a2a] transition-colors"
                            title="Настройки позиции"
                        >
                            <Settings2 className="w-5 h-5" />
                        </button>
                        
                        {showFillMenu && (
                            <div className="absolute top-full right-0 mt-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3 shadow-xl z-[70] w-56 space-y-2">
                                <div className="text-[10px] font-semibold text-[var(--text-primary)] mb-1">
                                    {drawing.tool === 'longPosition' ? '🟢 Long Position' : '🔴 Short Position'}
                                </div>
                                <div>
                                    <label className="text-[9px] text-[var(--text-secondary)]">Цена входа</label>
                                    <input type="number" step="any" 
                                        value={drawing.entryPrice ?? ''}
                                        onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            if (!isNaN(v)) onUpdate(drawing.id, { entryPrice: v, start: { ...drawing.start, price: v } });
                                        }}
                                        className="w-full bg-black/30 border border-[var(--border-color)] rounded px-2 py-1 text-[10px] text-white font-mono focus:outline-none focus:border-white/30" />
                                </div>
                                <div>
                                    <label className="text-[9px] text-[#ef5350]">Стоп-лосс</label>
                                    <input type="number" step="any"
                                        value={drawing.stopLoss ?? ''}
                                        onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            if (!isNaN(v)) onUpdate(drawing.id, { stopLoss: v });
                                        }}
                                        className="w-full bg-black/30 border border-[var(--border-color)] rounded px-2 py-1 text-[10px] text-white font-mono focus:outline-none focus:border-[#ef5350]/50" />
                                </div>
                                <div>
                                    <label className="text-[9px] text-[#26a69a]">Тейк-профит</label>
                                    <input type="number" step="any"
                                        value={drawing.takeProfit ?? ''}
                                        onChange={(e) => {
                                            const v = parseFloat(e.target.value);
                                            if (!isNaN(v)) onUpdate(drawing.id, { takeProfit: v });
                                        }}
                                        className="w-full bg-black/30 border border-[var(--border-color)] rounded px-2 py-1 text-[10px] text-white font-mono focus:outline-none focus:border-[#26a69a]/50" />
                                </div>
                                {drawing.entryPrice && drawing.stopLoss && drawing.takeProfit && (
                                    <div className="text-[9px] text-[var(--text-secondary)] border-t border-[var(--border-color)] pt-1.5 flex justify-between">
                                        <span>R:R 1:{(Math.abs(drawing.takeProfit - drawing.entryPrice) / Math.abs(drawing.entryPrice - drawing.stopLoss)).toFixed(2)}</span>
                                        <span className="text-[#26a69a]">+{((Math.abs(drawing.takeProfit - drawing.entryPrice) / drawing.entryPrice) * 100).toFixed(2)}%</span>
                                        <span className="text-[#ef5350]">-{((Math.abs(drawing.entryPrice - drawing.stopLoss) / drawing.entryPrice) * 100).toFixed(2)}%</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* Separator */}
                <div className="h-6 w-px bg-[var(--border-color)] mx-1"></div>

                {/* Lock */}
                <button
                    onClick={() => onUpdate(drawing.id, { locked: !drawing.locked })}
                    className={`p-2 rounded transition-colors ${
                        drawing.locked ? 'bg-[#333] text-yellow-400' : 'text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white'
                    }`}
                    title={drawing.locked ? 'Unlock' : 'Lock'}
                >
                    {drawing.locked ? (
                        <Lock className="w-5 h-5" />
                    ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="20" height="20" fill="currentColor">
                            <path fillRule="evenodd" d="M14 6a3 3 0 0 0-3 3v3h8.5a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 6 21.5v-7A2.5 2.5 0 0 1 8.5 12H10V9a4 4 0 0 1 8 0h-1a3 3 0 0 0-3-3zm-1 11a1 1 0 1 1 2 0v2a1 1 0 1 1-2 0v-2zm-6-2.5c0-.83.67-1.5 1.5-1.5h11c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-11A1.5 1.5 0 0 1 7 21.5v-7z"></path>
                        </svg>
                    )}
                </button>

                {/* Delete */}
                <button
                    onClick={() => onDelete(drawing.id)}
                    className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-red-400 transition-colors"
                    title="Удалить"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="20" height="20" fill="currentColor">
                        <path d="M18 7h5v1h-2.01l-1.33 14.64a1.5 1.5 0 0 1-1.5 1.36H9.84a1.5 1.5 0 0 1-1.49-1.36L7.01 8H5V7h5V6c0-1.1.9-2 2-2h4a2 2 0 0 1 2 2v1Zm-6-2a1 1 0 0 0-1 1v1h6V6a1 1 0 0 0-1-1h-4ZM8.02 8l1.32 14.54a.5.5 0 0 0 .5.46h8.33a.5.5 0 0 0 .5-.46L19.99 8H8.02Z"></path>
                    </svg>
                </button>

                {/* Duplicate */}
                <button
                    onClick={() => onDuplicate(drawing)}
                    className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white transition-colors"
                    title="Дублировать"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="9" y="9" width="13" height="13" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                </button>

                {/* Close */}
                <div className="border-l border-[var(--border-color)] px-1">
                    <button
                        onClick={onClose}
                        className="p-2 rounded text-[var(--text-secondary)] hover:bg-[#2a2a2a] hover:text-white transition-colors"
                        title="Закрыть"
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

export default DrawingSettingsPopup;
