import { useProjectionSettings, projectionFontStack, type ProjectionSettings } from './projectionSettings';
import React, { useEffect } from 'react';

interface TimerProps {
  projectionOverride?: ProjectionSettings;
  minutes: number;
  seconds: number;
  isAttention: boolean;
  isComplete: boolean;
  fullscreen?: boolean;
  isRunning?: boolean;
  showTime?: boolean;
  backgroundOpacityOverride?: number;
}

export function Timer({ minutes, seconds, isAttention, isComplete, fullscreen = false, isRunning = false, showTime = true, backgroundOpacityOverride, projectionOverride }: TimerProps) {
  const [sharedProjection] = useProjectionSettings();
  const projection = projectionOverride || sharedProjection;
  const [scale, setScale] = React.useState(() => {
    const savedSizes = localStorage.getItem('displaySizes');
    if (savedSizes) {
      const sizes = safeSizes(savedSizes);
      return sizes.timer || 100;
    }
    return 100;
  });
  const [backgroundOpacity, setBackgroundOpacity] = React.useState(80);

  useEffect(() => {
    const updateSettings = () => {
      const savedSizes = localStorage.getItem('displaySizes');
      if (savedSizes) {
        const sizes = safeSizes(savedSizes);
        setScale(sizes.timer || 100);
      }
      
      const savedOpacity = localStorage.getItem('backgroundOpacity');
      if (savedOpacity) {
        setBackgroundOpacity(parseInt(savedOpacity));
      }
      

    };

    updateSettings();
    window.addEventListener('storage', updateSettings);
    return () => window.removeEventListener('storage', updateSettings);
  }, []);

  const timerClasses = fullscreen
    ? 'fixed inset-0 z-10 flex items-center justify-center'
    : 'relative w-full h-48 overflow-hidden';

  const getFontSize = () => {
    const baseSize = fullscreen ? 25 : 6; // Reduced from 8 for better preview fit
    const scaledSize = (baseSize * scale * projection.fontScale) / 10000;
    return fullscreen ? `min(${scaledSize}vw, 30vw, 50vh)` : `${scaledSize}rem`;
  };

  // Calculate timer color states
  const totalSeconds = minutes * 60 + seconds;
  const isWarningTime = totalSeconds <= 120 && totalSeconds > 60 && isRunning; // 2 minutes to 1 minute
  const isCriticalTime = totalSeconds <= 60 && totalSeconds > 0 && isRunning; // Below 1 minute
  const isFlashTime = !projection.reducedMotion && totalSeconds <= 120 && totalSeconds > 60 && isRunning; // Flash at 2 minutes and below
  const isBackgroundFlash = !projection.reducedMotion && totalSeconds <= 60 && totalSeconds > 0 && isRunning; // Background flash at 1 minute
  
  // Get timer color based on time remaining
  const getTimerColor = () => {
    if (!isRunning) return projection.textColor; // White when not running
    if (isCriticalTime) return projection.timerCriticalColor; // Red
    if (isWarningTime) return projection.timerWarningColor; // Yellow
    return projection.timerNormalColor; // Lemon/Lime green
  };

  return (
    <div className={timerClasses}>
      <div className="absolute inset-0 z-[1]" style={{ backgroundColor: isBackgroundFlash ? 'transparent' : `rgba(0, 0, 0, ${(backgroundOpacityOverride ?? backgroundOpacity) / 100})` }} />
      <div
        className={`
          absolute inset-0 z-[2] flex items-center justify-center font-bold
          transition-all duration-500 ease-in-out
          ${isAttention && !projection.reducedMotion ? 'animate-[attention_0.4s_ease-in-out_5]' : ''}
          ${isComplete && !projection.reducedMotion ? 'animate-[timerComplete_0.5s_ease-in-out_5]' : ''}
          ${isBackgroundFlash ? 'animate-lastMinute' : ''}
          text-white pointer-events-none
        `}
      >
        {showTime && <div
          className={`
            transition-all duration-300 ease-in-out transform
            ${isFlashTime && totalSeconds <= 120 && totalSeconds > 60 ? 'animate-pulse' : ''}
            ${isAttention ? 'scale-105' : 'scale-100'}
            ${isComplete ? 'scale-110' : ''}
          `}
          style={{ 
            fontSize: getFontSize(),
            fontFamily: projectionFontStack(projection.fontFamily),
            fontVariantNumeric: 'tabular-nums',
            fontWeight: projection.bold ? 700 : 400,
            maxWidth: '96vw',
            whiteSpace: 'nowrap',
            color: getTimerColor(),
            textShadow: '2px 2px 4px rgba(0,0,0,0.8)'
          }}
        >
          {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
        </div>}
      </div>
      

    </div>
  );
}
const safeSizes = (raw: string): {timer?: number} => { try { return JSON.parse(raw) || {}; } catch { return {}; } };
