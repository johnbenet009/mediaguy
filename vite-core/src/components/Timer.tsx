import React, { useEffect } from 'react';

interface TimerProps {
  minutes: number;
  seconds: number;
  isAttention: boolean;
  isComplete: boolean;
  fullscreen?: boolean;
  isRunning?: boolean;
  showTime?: boolean;
  backgroundOpacityOverride?: number;
}

export function Timer({ minutes, seconds, isAttention, isComplete, fullscreen = false, isRunning = false, showTime = true, backgroundOpacityOverride }: TimerProps) {
  const [scale, setScale] = React.useState(() => {
    const savedSizes = localStorage.getItem('displaySizes');
    if (savedSizes) {
      const sizes = JSON.parse(savedSizes);
      return sizes.timer || 100;
    }
    return 100;
  });
  const [backgroundOpacity, setBackgroundOpacity] = React.useState(80);
  const [churchLogo, setChurchLogo] = React.useState<string | null>(null);

  useEffect(() => {
    const updateSettings = () => {
      const savedSizes = localStorage.getItem('displaySizes');
      if (savedSizes) {
        const sizes = JSON.parse(savedSizes);
        setScale(sizes.timer);
      }
      
      const savedOpacity = localStorage.getItem('backgroundOpacity');
      if (savedOpacity) {
        setBackgroundOpacity(parseInt(savedOpacity));
      }
      
      const savedLogo = localStorage.getItem('churchLogo');
      if (savedLogo) {
        setChurchLogo(savedLogo);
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
    const scaledSize = (baseSize * scale) / 100;
    return fullscreen ? `min(${scaledSize}vw, 30vw, 50vh)` : `${scaledSize}rem`;
  };

  // Calculate timer color states
  const totalSeconds = minutes * 60 + seconds;
  const isWarningTime = totalSeconds <= 120 && totalSeconds > 60 && isRunning; // 2 minutes to 1 minute
  const isCriticalTime = totalSeconds <= 60 && totalSeconds > 0 && isRunning; // Below 1 minute
  const isFlashTime = totalSeconds <= 120 && totalSeconds > 60 && isRunning; // Flash at 2 minutes and below
  const isBackgroundFlash = totalSeconds <= 60 && totalSeconds > 0 && isRunning; // Background flash at 1 minute
  
  // Get timer color based on time remaining
  const getTimerColor = () => {
    if (!isRunning) return '#ffffff'; // White when not running
    if (isCriticalTime) return '#ef4444'; // Red
    if (isWarningTime) return '#eab308'; // Yellow
    return '#84cc16'; // Lemon/Lime green
  };

  return (
    <div className={timerClasses}>
      <div className="absolute inset-0 z-[1]" style={{ backgroundColor: isBackgroundFlash ? 'transparent' : `rgba(0, 0, 0, ${(backgroundOpacityOverride ?? backgroundOpacity) / 100})` }} />
      <div
        className={`
          absolute inset-0 z-[2] flex items-center justify-center font-bold
          transition-all duration-500 ease-in-out
          ${isAttention ? 'animate-[attention_0.4s_ease-in-out_5]' : ''}
          ${isComplete ? 'animate-[timerComplete_0.5s_ease-in-out_5]' : ''}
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
            maxWidth: '96vw',
            whiteSpace: 'nowrap',
            color: getTimerColor(),
            textShadow: '2px 2px 4px rgba(0,0,0,0.8)'
          }}
        >
          {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
        </div>}
      </div>
      
      {/* Church Logo Display */}
      {churchLogo && (
        <div className="absolute top-4 left-4 z-10">
          <img 
            src={churchLogo} 
            alt="Church Logo" 
            className="max-h-16 max-w-32 object-contain opacity-90"
            style={{
              filter: 'drop-shadow(2px 2px 4px rgba(0,0,0,0.8))'
            }}
          />
        </div>
      )}
    </div>
  );
}