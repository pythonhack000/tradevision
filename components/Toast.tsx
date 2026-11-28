import React, { useEffect } from 'react';
import { BellRing, X, Check } from './Icons';
import { sfx } from '../portfolio/sound/sfx';

interface ToastProps {
  message: string;
  type: 'success' | 'alert' | 'info';
  onClose: () => void;
}

const Toast: React.FC<ToastProps> = ({ message, type, onClose }) => {
  useEffect(() => {
    if (type === 'alert') sfx.play('heatUp');
    else if (type === 'success') sfx.play('saved');
  }, [type, message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 5000);
    return () => clearTimeout(timer);
  }, [onClose]);

  // Monochrome style - all notifications in black/white/gray
  const bgClass = type === 'alert' 
    ? 'bg-white text-black border border-gray-300' 
    : type === 'success' 
    ? 'bg-[#1a1a1a] text-white border border-gray-700' 
    : 'bg-[#333] text-white border border-gray-600';

  return (
    <div className={`fixed top-4 right-4 z-[100] flex items-center gap-3 p-4 rounded-lg shadow-2xl ${bgClass} animate-fade-in min-w-[300px]`}>
      <div className={`${type === 'alert' ? 'bg-black/10' : 'bg-white/10'} p-2 rounded-full`}>
        {type === 'alert' ? <BellRing className="h-5 w-5" /> : <Check className="h-5 w-5" />}
      </div>
      <div className="flex-grow">
        <h4 className="font-semibold text-sm ">{type === 'alert' ? 'Ценовой алерт' : 'Уведомление'}</h4>
        <p className="text-sm font-medium opacity-80">{message}</p>
      </div>
      <button onClick={onClose} className="opacity-50 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default Toast;