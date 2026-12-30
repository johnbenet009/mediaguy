import { NewsTickerOverlay } from './components/NewsTickerOverlay';
import { BrandingOverlay } from './components/BrandingOverlay';
import { useTimerOverlay, timerOverlayVisible } from './components/timerOverlay';
import type { ProjectionSettings } from './components/projectionSettings';
import { LiveCaptionOverlay } from './components/LiveCaptionOverlay';
import { useEffect, useState, useRef } from 'react';
import { Timer } from './components/Timer';
import { ExtraTimeTimer } from './components/ExtraTimeTimer';
import { AlertBanner } from './components/AlertBanner';
import { NextProgramNotification } from './components/NextProgramNotification';
import { AutoRunDisplay } from './components/AutoRunDisplay';
import { useRemoteState } from './remote/useRemoteState';
import { useOutputProjectionSettings } from './components/projectionSettings';
import { isTransparentProgram, LiveProgramBackground } from './components/LiveProgramBackground';
import { DisplayLaunchSplash } from './components/DisplayLaunchSplash';
import { useDisplayLaunchSplash } from './components/useDisplayLaunchSplash';
import BibleProjection from './BibleProjection';
import { parseTimerDisplayValue, timerDisplayStateChanged } from './components/timerDisplayState.js';

function TimerDisplay() {
    const remote = useRemoteState();
  const [suppressLaunchSplash, setSuppressLaunchSplash] = useState(false);
  const transparent=isTransparentProgram(remote);
  const showLaunchSplash = useDisplayLaunchSplash(suppressLaunchSplash || transparent);
  const [showBibleProjection, setShowBibleProjection] = useState(false);
  const [timerHandoffRevision, setTimerHandoffRevision] = useState(0);
  const projectionSettings = useOutputProjectionSettings('timer');
  const bibleSettings = useOutputProjectionSettings('bible');
  const [scheduledBackground, setScheduledBackground] = useState(false);
  const [textVisible,setTextVisible] = useState(false);
  const [bibleOverride, setBibleOverride] = useState<Partial<ProjectionSettings> | null>(null);
  const timerOverlayMode = useTimerOverlay();
  const [timerState, setTimerState] = useState({
    minutes: 0,
    seconds: 0,
    isRunning: false,
    isPaused: false,
    isAttention: false,
    isComplete: false,
    programName: '',
  });

  useEffect(() => {
    let active = true;
    let received = false;
    const apply = (route: 'timer' | 'bible') => {
      setSuppressLaunchSplash(true);
      setShowBibleProjection(route === 'bible');
      if (route === 'timer') setTimerHandoffRevision(revision => revision + 1);
    };
    const off = window.electronAPI?.onDisplayHandoff?.(route => { received = true; apply(route); });
    void window.electronAPI?.getOutputContext?.().then(context => {
      if (active && !received && context.route === 'bible') apply(context.route);
    });
    return () => { active = false; off?.(); };
  }, []);

  const [timerDeadline, setTimerDeadline] = useState<number | null>(() => {
    const s = localStorage.getItem('timerDeadline');
    return s ? Number(s) : null;
  });
  const deadlineRef = useRef<number | null>(null);
  useEffect(() => {
    deadlineRef.current = timerDeadline;
  }, [timerDeadline]);
  const [extraTime, setExtraTime] = useState({
    minutes: 0,
    seconds: 0,
    isRunning: false,
  });
  const [alertState, setAlertState] = useState({
    message: '',
    isFlashing: false,
    show: false,
  });
  const [nextProgram, setNextProgram] = useState<string | { name: string; duration: number } | null>(null);
  const [autoTimerDisplay, setAutoTimerDisplay] = useState<{ enabled: boolean; nextProgramName: string; deadline: number | null }>(() => {
    try {
      return JSON.parse(localStorage.getItem('autoTimerDisplay') || '{"enabled":false,"nextProgramName":"","deadline":null}');
    } catch {
      return { enabled: false, nextProgramName: '', deadline: null };
    }
  });
  const [currentTimestamp, setCurrentTimestamp] = useState(Date.now());
  const [handoffFadeUntil, setHandoffFadeUntil] = useState<number | null>(null);
  const [showClock, setShowClock] = useState(false);
  const [clockMode,setClockMode] = useState(()=>localStorage.getItem('clockMode') || 'off');
  const [currentTime, setCurrentTime] = useState('');
  const [clockScale, setClockScale] = useState(100);
  const [programNameScale, setProgramNameScale] = useState(100);
  const [showProgramName, setShowProgramName] = useState(true);
  const [textCase, setTextCase] = useState<'normal' | 'uppercase' | 'lowercase' | 'capitalize'>(() => {
    return (localStorage.getItem('textCase') as 'normal' | 'uppercase' | 'lowercase' | 'capitalize') || 'normal';
  });

  // Clock update refs removed - time updates are now handled by App.tsx

  // Text case processing function
  const getProcessedAlertMessage = (message: string) => {
    switch (textCase) {
      case 'uppercase':
        return message.toUpperCase();
      case 'lowercase':
        return message.toLowerCase();
      case 'capitalize':
        return message.replace(/\b\w/g, l => l.toUpperCase());
      default:
        return message;
    }
  };

  useEffect(() => {
    const loadInitialStates = () => {
      const storedTimerState = localStorage.getItem('timerState');
      const storedExtraTime = localStorage.getItem('extraTime');
      const storedAlertState = localStorage.getItem('alertState');
      const storedNextProgram = localStorage.getItem('nextProgram');
      const storedShowClock = localStorage.getItem('showClock');
      setClockMode(localStorage.getItem('clockMode') || 'off');
      const storedCurrentTime = localStorage.getItem('currentTime');
      const storedDisplaySizes = localStorage.getItem('displaySizes');
      const storedDeadline = localStorage.getItem('timerDeadline');
      const storedAutoTimerDisplay = localStorage.getItem('autoTimerDisplay');

      if (storedTimerState) setTimerState(parseTimerDisplayValue(storedTimerState, { minutes:0, seconds:0, isRunning:false, isPaused:false, isAttention:false, isComplete:false, programName:"" }));
      if (storedExtraTime) setExtraTime(parseTimerDisplayValue(storedExtraTime, {minutes:0,seconds:0,isRunning:false}));
      if (storedAlertState) setAlertState(parseTimerDisplayValue(storedAlertState, {message:"",isFlashing:false,show:false}));
      if (storedNextProgram) setNextProgram(parseTimerDisplayValue(storedNextProgram, null));
      if (storedShowClock) setShowClock(parseTimerDisplayValue(storedShowClock, false));
      if (storedCurrentTime) setCurrentTime(parseTimerDisplayValue(storedCurrentTime, ''));
      if (storedDisplaySizes) {
        const sizes = parseTimerDisplayValue(storedDisplaySizes, {} as {clock?:number;programName?:number;showProgramName?:boolean});
        setClockScale(sizes.clock || 100);
        setProgramNameScale(sizes.programName || 100);
        setShowProgramName(sizes.showProgramName !== undefined ? sizes.showProgramName : true);
      }
      if (storedDeadline) setTimerDeadline(Number(storedDeadline));
      if (storedAutoTimerDisplay) setAutoTimerDisplay(parseTimerDisplayValue(storedAutoTimerDisplay, {enabled:false,nextProgramName:"",deadline:null}));
      

    };

    loadInitialStates();

    const syncTimerState = () => {
      const storedTimerState = localStorage.getItem('timerState');
      setTimerState(previous => timerDisplayStateChanged(previous, storedTimerState)
        ? parseTimerDisplayValue(storedTimerState, previous)
        : previous);
      const storedDeadline = localStorage.getItem('timerDeadline');
      if (storedDeadline) {
        const nextDeadline = Number(storedDeadline);
        if (Number.isFinite(nextDeadline)) setTimerDeadline(previous => previous === nextDeadline ? previous : nextDeadline);
      }
      const storedExtraTime = localStorage.getItem('extraTime');
      setExtraTime(previous => timerDisplayStateChanged(previous, storedExtraTime)
        ? parseTimerDisplayValue(storedExtraTime, previous)
        : previous);
      const storedAutoTimerDisplay = localStorage.getItem('autoTimerDisplay');
      setAutoTimerDisplay(previous => timerDisplayStateChanged(previous, storedAutoTimerDisplay)
        ? parseTimerDisplayValue(storedAutoTimerDisplay, previous)
        : previous);
    };
    const syncInterval = window.setInterval(syncTimerState, 1000);
    
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key) {
        // Handle generic storage event by reloading all states
        loadInitialStates();
        return;
      }

      let newValue;
      try {
        newValue = e.newValue ? JSON.parse(e.newValue) : null;
      } catch {
        // If it's not JSON, use the raw value (for strings like churchLogo if they are not JSON)
        newValue = e.newValue;
      }
      
      switch (e.key) {
        case 'timerState':
          if (newValue) setTimerState(newValue);
          break;
        case 'timerDeadline':
          setTimerDeadline(newValue ? Number(newValue) : null);
          break;
        case 'autoTimerDisplay':
          if (newValue) {
            if (autoTimerDisplay.deadline && !newValue.deadline && newValue.enabled) {
              setHandoffFadeUntil(Date.now() + 900);
            }
            setAutoTimerDisplay(newValue);
          }
          break;
        case 'extraTime':
          if (newValue) setExtraTime(newValue);
          break;
        case 'alertState':
          if (newValue) setAlertState(newValue);
          break;
        case 'nextProgram':
          setNextProgram(newValue);
          break;
        case 'clockMode':
          setClockMode(e.newValue || 'off');
          break;
        case 'showClock':
          if (newValue !== null) {
            // Ensure newValue is boolean if it was stringified
            setShowClock(typeof newValue === 'string' ? JSON.parse(newValue) : newValue);
          }
          break;
        case 'currentTime':
          if (newValue) setCurrentTime(newValue);
          break;
        case 'displaySizes':
          if (newValue) {
            // newValue is already parsed by the try-catch block above
            setClockScale(newValue.clock || 100);
            setProgramNameScale(newValue.programName || 100);
            setShowProgramName(newValue.showProgramName !== undefined ? newValue.showProgramName : true);
          }
          break;
        case 'textCase':
          if (newValue) {
            setTextCase(newValue as 'normal' | 'uppercase' | 'lowercase' | 'capitalize');
          }
          break;
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.clearInterval(syncInterval);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [autoTimerDisplay.deadline, timerHandoffRevision]);

  useEffect(() => {
    if ((!autoTimerDisplay.enabled || !autoTimerDisplay.deadline) && !handoffFadeUntil) return;
    const interval = setInterval(() => setCurrentTimestamp(Date.now()), 250);
    const fadeTimeout = handoffFadeUntil
      ? setTimeout(() => setHandoffFadeUntil(null), Math.max(0, handoffFadeUntil - Date.now()))
      : null;
    return () => {
      clearInterval(interval);
      if (fadeTimeout) clearTimeout(fadeTimeout);
    };
  }, [autoTimerDisplay.enabled, autoTimerDisplay.deadline, handoffFadeUntil]);

  // REMOVED: Conflicting clock update effect
  // The main App.tsx effect handles time updates with consistent 24-hour format

  // Deadline-based ticking to avoid background freezes
  useEffect(() => {
    let interval: NodeJS.Timeout | undefined;
    if (timerState.isRunning && !timerState.isPaused && deadlineRef.current) {
      const tick = () => {
        const now = Date.now();
        const deadline = deadlineRef.current!;
        const remainingMs = Math.max(0, deadline - now);
        const remainingSec = Math.ceil(remainingMs / 1000);
        const mins = Math.floor(remainingSec / 60);
        const secs = remainingSec % 60;
        setTimerState(prev => prev.minutes === mins && prev.seconds === secs && (remainingSec > 0 || prev.isComplete) ? prev : ({
          ...prev,
          minutes: mins,
          seconds: secs,
          isComplete: remainingSec <= 0 ? true : prev.isComplete,
        }));
      };
      tick();
      interval = setInterval(tick, 250);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [timerState.isRunning, timerState.isPaused, timerDeadline]);



  const hasTimerContent = timerOverlayVisible(timerOverlayMode, timerState, extraTime.isRunning, Boolean(autoTimerDisplay.enabled && autoTimerDisplay.deadline && currentTimestamp < autoTimerDisplay.deadline + 900) || Boolean(handoffFadeUntil && currentTimestamp < handoffFadeUntil));
  const backgroundSettings = showBibleProjection ? { ...bibleSettings, ...bibleOverride } : projectionSettings;

  return (
    <div className="fixed inset-0 overflow-hidden" data-projection-alpha={transparent} style={{backgroundColor:transparent ? "transparent":"black"}}>
      <div ><LiveCaptionOverlay caption={showBibleProjection && textVisible ? undefined : remote.state.caption} />
      {!showLaunchSplash && <NewsTickerOverlay ticker={remote.state.newsTicker} captionActive={!(showBibleProjection && textVisible) && remote.state.caption?.enabled}/>}</div>
      {(!showLaunchSplash && !scheduledBackground && (showBibleProjection || !remote.state.timer?.backgroundCleared)) && <LiveProgramBackground textVisible={showBibleProjection && textVisible} settings={backgroundSettings} connection={remote} />}
      <div >{showBibleProjection ? <BibleProjection suppressLaunchSplash embedded onTextVisible={setTextVisible} onThemeOverride={setBibleOverride} onScheduledChange={setScheduledBackground} connection={remote} /> : <>
      {hasTimerContent && !showClock && <> 
      {(autoTimerDisplay.enabled && autoTimerDisplay.deadline && currentTimestamp < autoTimerDisplay.deadline + 900) || (handoffFadeUntil !== null && currentTimestamp < handoffFadeUntil) ? (
        <AutoRunDisplay transparent={transparent}
          programName={autoTimerDisplay.nextProgramName}
          deadline={autoTimerDisplay.deadline || currentTimestamp}
          animationClass={handoffFadeUntil ? 'animate-handoff-out' : 'animate-handoff-in'}
        />
      ) : !extraTime.isRunning ? (
        <>
          <Timer
            projectionOverride={transparent?{...projectionSettings,reducedMotion:true}:projectionSettings}
            minutes={timerState.minutes}
            seconds={timerState.seconds}
            isAttention={timerState.isAttention}
            isComplete={timerState.isComplete}
            fullscreen={true}
            isRunning={timerState.isRunning}
            showTime={hasTimerContent}
            backgroundOpacityOverride={0}
          />
          {showProgramName && timerState.programName && (
            <div 
              className="absolute top-10 left-0 right-0 text-center z-10 pointer-events-none"
              style={{
                fontSize: `${3 * programNameScale / 100}vw`,
                color: 'rgba(255, 255, 255, 0.8)',
                textShadow: '2px 2px 4px rgba(0,0,0,0.8)',
                fontWeight: 'bold',
                fontFamily: 'Arial, sans-serif'
              }}
            >
              Now: {timerState.programName}
            </div>
          )}

        </>
      ) : (
        <div className={transparent?"absolute inset-0":"absolute inset-0 bg-black animate-extraTimeFlash"}>
          <ExtraTimeTimer
            minutes={extraTime.minutes}
            seconds={extraTime.seconds}
            isRunning={extraTime.isRunning}
            fullscreen={true}
            showAnimation={true}
          />
        </div>
      )}
      
      {nextProgram && (
        <NextProgramNotification 
          programName={typeof nextProgram === 'string' ? nextProgram : nextProgram.name}
          fullscreen={true}
          duration={typeof nextProgram === 'object' ? nextProgram.duration : 0}
        />
      )}

      </>}
          {showClock && (
            <div className="absolute inset-0 flex items-center justify-center z-20 [container-type:size]">
              <span 
                className={`font-bold text-white ${clockMode==='flash' ? 'animate-pulse' : ''}`}
                style={{
                  fontSize: `min(${Math.min(8 * clockScale / 100, 96 / Math.max(1, currentTime.length * 0.62))}cqw, 32cqh)`,
                  whiteSpace: 'nowrap',
                  fontFamily: 'Arial, sans-serif',
                  textShadow: '4px 4px 8px rgba(0,0,0,0.8)',
                  letterSpacing: '0.05em'
                }}
              >
                {currentTime}
              </span>
            </div>
          )}
      {(alertState.show || alertState.isFlashing) && (
        <div className="absolute bottom-0 left-0 right-0 z-50">
          <AlertBanner 
            message={getProcessedAlertMessage(alertState.message)}
            isFlashing={alertState.isFlashing}
            fullscreen={true}
          />
        </div>
      )}
      
      </>}
      <BrandingOverlay />
      {showLaunchSplash && <DisplayLaunchSplash />}</div>

    </div>
  );
}

export default TimerDisplay;
