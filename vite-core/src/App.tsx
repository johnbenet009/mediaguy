import { Moon, Sun } from 'lucide-react';
import './operator-theme.css';
import { notifyAction } from './components/actionDialog';
import { resolveNavigationOrder } from './navigationOrder.js';
import { TimerVisibilityButtons } from './components/TimerVisibilityButtons';
import { CLOCK_MODES, type ClockMode } from './components/clockMode';
import { BrandingOverlay } from './components/BrandingOverlay';
import { useTimerOverlay, setTimerOverlay } from './components/timerOverlay';
import { ServiceRundown } from './components/ServiceRundown';
import { loadBibleTranslation, loadBundledBibleTranslation, CANONICAL_BIBLE_BOOKS, isBundledBibleTranslation } from './components/bibleTranslationStorage';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Timer } from './components/Timer';
import { TimerControls } from './components/TimerControls';
import { AlertBanner } from './components/AlertBanner';
import { ProgramList } from './components/ProgramList';
import { ExtraTimeTimer } from './components/ExtraTimeTimer';
import { Program, TimerState, ExtraTimeState, Category, RemoteCommand } from './types';
import { Play, Pause, RefreshCw, AlertTriangle, FolderPlus, FileText, HelpCircle, Plus, RotateCcw, Layout, Trash2, X, Minus, Square, SkipForward, Radio, GripVertical, Camera } from 'lucide-react';
import { DisplaySettings } from './components/DisplaySettings';
import { BibleSongsTab, SongSlide, Verse } from './components/BibleSongsTab';
import { persistStoredSongsDurable, readStoredSongsDurable } from './songLibrary';
import { NextProgramNotification } from './components/NextProgramNotification';
import { AutoRunDisplay } from './components/AutoRunDisplay';
import { DeleteConfirmation } from './components/DeleteConfirmation';
import { CategoryManager } from './components/CategoryManager';
import { ExportImportManager } from './components/ExportImportManager';
import { HelpShortcut, HowToGuide } from './components/HowToGuide';
import { AddProgramModal } from './components/AddProgramModal';
import { AutoRunBanner } from './components/AutoRunBanner';
import { RemoteAccessModal } from './components/RemoteAccessModal';
import { RemoteCameraMixer } from './components/RemoteCameraMixer';
import type { ScheduledVideoPlayback, ScheduledVideoStartResult } from './components/scheduledVideo';
import { useProjectionSettings, type ProjectionSettings } from './components/projectionSettings';
import { ProjectionBackground } from './components/ProjectionBackground';
import { parseStoredValue } from './components/storageRecovery';
import { OutputStatusStrip } from './components/OutputStatusStrip';

type TimerHistoryEntry = { id: string; programName: string; duration: number; timestamp: number };
type TranscribeBibleSuggestion = { id: number; book: string; chapter: number; verse: number; label: string; countdown: number };
type StoredSong = { id: string; title: string; lyrics: string; slides?: SongSlide[]; sourceUrl?: string; themeOverride?: Partial<ProjectionSettings>; updatedAt: number };
const BIBLE_AUTO_PROJECT_DELAY_SECONDS = 2;

const SONG_FONTS = ['Arial', 'Arial Black', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const escapeSongText = (text: string) => text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/\r?\n/g, '<br>');

const makeRemoteSongSlides = (lyrics: string, style: Omit<SongSlide, 'html'>): SongSlide[] =>
  lyrics.split(/\r?\n\s*\r?\n/)
    .map(stanza => stanza.trim())
    .filter(Boolean)
    .map(stanza => ({ ...style, html: escapeSongText(stanza) }));

const isProgram = (value: unknown): value is Program =>
  isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
  typeof value.duration === 'number' && typeof value.categoryId === 'string' &&
  (value.notes === undefined || typeof value.notes === 'string');

const isCategory = (value: unknown): value is Category =>
  isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string';

const isTimerState = (value: unknown): value is TimerState =>
  isRecord(value) && typeof value.minutes === 'number' && Number.isFinite(value.minutes) &&
  typeof value.seconds === 'number' && Number.isFinite(value.seconds) &&
  typeof value.isRunning === 'boolean' && typeof value.isPaused === 'boolean' &&
  typeof value.isAttention === 'boolean' &&
  (value.isComplete === undefined || typeof value.isComplete === 'boolean') &&
  (value.programName === undefined || typeof value.programName === 'string');

const isTimerHistoryEntry = (value: unknown): value is TimerHistoryEntry =>
  isRecord(value) && typeof value.id === 'string' && typeof value.programName === 'string' &&
  typeof value.duration === 'number' && typeof value.timestamp === 'number';

function App() {
  const [appearance,setAppearance]=useState<'light'|'dark'>(()=>localStorage.getItem('mediaguy.operatorTheme')==='light'?'light':'dark');
  React.useLayoutEffect(()=>{
    const root=document.documentElement;
    root.dataset.mgTheme=appearance;
    try{localStorage.setItem('mediaguy.operatorTheme',appearance)}catch{/* Session-only when storage is unavailable. */}
    return ()=>{delete root.dataset.mgTheme};
  },[appearance]);
  const openStage=async()=>{
    const selected=localStorage.getItem('mediaguy.stageDisplay');
    if (!selected || !stageScreens.some(d=>d.id===Number(selected))) {
      void notifyAction('Assign an unused screen to Stage under Display settings > Screens.');
      return;
    }
    try{
      const result=await window.electronAPI?.openConfidenceMonitor?.(selected?Number(selected):null);
      if(!result?.ok)void notifyAction(result?.message||'Stage display is unavailable.');
    }catch{void notifyAction('Could not open Stage. Check the display assignment.')}
  };
  const [showSplash, setShowSplash] = useState(true);
  const [appVersion, setAppVersion] = useState('1.0.4');
  const [appUpdate, setAppUpdate] = useState<AppUpdateStatus>({ status: 'idle' });
  const [dismissedUpdateKey, setDismissedUpdateKey] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeBibleSuggestion, setTranscribeBibleSuggestion] = useState<TranscribeBibleSuggestion | null>(null);
  const [autoProjectBible, setAutoProjectBible] = useState(() => localStorage.getItem('stageTimerAutoProjectBible') === 'true');
  const transcribeBibleSuggestionIdRef = useRef(0);
  const jumpToBibleSuggestionRef = useRef<(suggestion: TranscribeBibleSuggestion, autoProject: boolean, navigateToBible?: boolean) => void>(() => undefined);
  const [contextHelpSection, setContextHelpSection] = useState<string | null>(null);
  const [setupTimer, setSetupTimer] = useState<TimerState>({
    minutes: 0,
    seconds: 0,
    isRunning: false,
    isPaused: false,
    isAttention: false,
  });

  useEffect(() => {
    const openContextHelp = (event: Event) => {
      const section = (event as CustomEvent<{ section?: string }>).detail?.section;
      setContextHelpSection(section || 'start');
    };
    window.addEventListener('mediaguy:open-help', openContextHelp);
    return () => window.removeEventListener('mediaguy:open-help', openContextHelp);
  }, []);

  const [liveTimer, setLiveTimer] = useState<TimerState>(() => {
    const fallback: TimerState = {
      minutes: 0,
      seconds: 0,
      isRunning: false,
      isPaused: false,
      isAttention: false,
    };
    const restored = parseStoredValue<unknown>('timerState', localStorage.getItem('timerState'), null);
    if (!isTimerState(restored)) return fallback;
    if (restored.isRunning && !restored.isPaused) {
      const deadline = parseStoredValue<unknown>('timerDeadline', localStorage.getItem('timerDeadline'), null);
      if (typeof deadline !== 'number' || !Number.isFinite(deadline) || deadline <= 0) {
        return { ...restored, isRunning: false };
      }
      const secondsRemaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      return {
        ...restored,
        minutes: Math.floor(secondsRemaining / 60),
        seconds: secondsRemaining % 60,
        isRunning: secondsRemaining > 0,
      };
    }
    return restored;
  });

  const [timerDeadline, setTimerDeadline] = useState<number | null>(() => {
    const stored = parseStoredValue<unknown>('timerDeadline', localStorage.getItem('timerDeadline'), null);
    return typeof stored === 'number' && Number.isFinite(stored) && stored > Date.now() ? stored : null;
  });

  useEffect(() => {
    try {
      if (!localStorage.getItem('mediaguy.storageSchemaVersion')) {
        localStorage.setItem('mediaguy.storageSchemaVersion', '1');
      }
    } catch {
      // Storage may be unavailable in private browsing; the app still runs.
    }
  }, []);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.getAppUpdateStatus || !api.onAppUpdateStatus) return;
    let active = true;
    void api.getAppVersion?.().then(version => { if (active && version) setAppVersion(version); }).catch(() => undefined);
    void api.getAppUpdateStatus().then(status => { if (active) setAppUpdate(status); }).catch(() => undefined);
    const unsubscribe = api.onAppUpdateStatus(status => {
      if (!active) return;
      setAppUpdate(status);
      if (status.status === 'available' || status.status === 'downloaded') setDismissedUpdateKey('');
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  const timerDeadlineRef = useRef<number | null>(null);
  useEffect(() => {
    timerDeadlineRef.current = timerDeadline;
    if (timerDeadline === null) {
      localStorage.removeItem('timerDeadline');
    } else {
      localStorage.setItem('timerDeadline', String(timerDeadline));
    }
    window.dispatchEvent(new Event('storage'));
  }, [timerDeadline]);

  const [lastRunDurationSec, setLastRunDurationSec] = useState<number>(() => {
    const stored = parseStoredValue<unknown>('lastRunDurationSec', localStorage.getItem('lastRunDurationSec'), 0);
    return typeof stored === 'number' && Number.isFinite(stored) && stored >= 0 ? stored : 0;
  });
  useEffect(() => {
    localStorage.setItem('lastRunDurationSec', String(lastRunDurationSec || 0));
  }, [lastRunDurationSec]);

  const [extraTime, setExtraTime] = useState<ExtraTimeState>({
    minutes: 0,
    seconds: 0,
    isRunning: false,
    isPaused: false,
  });

  const [programs, setPrograms] = useState<Program[]>(() => {
    const stored = parseStoredValue<unknown>('programs', localStorage.getItem('programs'), []);
    return Array.isArray(stored) ? stored.filter(isProgram) : [];
  });

  const [categories, setCategories] = useState<Category[]>(() => {
    const stored = parseStoredValue<unknown>('categories', localStorage.getItem('categories'), []);
    return Array.isArray(stored) ? stored.filter(isCategory) : [];
  });
  
  const [alertMessage, setAlertMessage] = useState('');
  const [isAlertFlashing, setIsAlertFlashing] = useState(false);
  const [showAlert, setShowAlert] = useState(false);
  const [textCase, setTextCase] = useState<'normal' | 'uppercase' | 'lowercase' | 'capitalize'>(() => {
    return (localStorage.getItem('textCase') as 'normal' | 'uppercase' | 'lowercase' | 'capitalize') || 'normal';
  });
  const [unreadCameraCount,setUnreadCameraCount] = useState(0);
  const [showRundown, setShowRundown] = useState(false);
  const [showDisplaySettings, setShowDisplaySettings] = useState(false);
  const [clockMode, setClockMode] = useState<ClockMode>('off');
  const showClock = clockMode !== 'off';
  const setShowClock = (show: boolean) => setClockMode(show ? 'brief' : 'off');
  useEffect(() => { if (clockMode !== 'brief') return; const id = window.setTimeout(()=>setClockMode('off'),5000); return ()=>window.clearTimeout(id); },[clockMode]);
  const [currentTime, setCurrentTime] = useState('');
  const [use12HourFormat, setUse12HourFormat] = useState(() => {
    const stored = parseStoredValue<unknown>('use12HourFormat', localStorage.getItem('use12HourFormat'), false);
    return typeof stored === 'boolean' ? stored : false;
  });

  // callback passed to DisplaySettings to keep parent state in sync
  const handleTimeFormatChange = (use12: boolean) => {
    setUse12HourFormat(use12);
  };

  // Always keep clock updated with user-selected time format
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      // Use user-selected time format (12 or 24 hour)
      const formattedTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: use12HourFormat });
      setCurrentTime(formattedTime);
      localStorage.setItem('currentTime', JSON.stringify(formattedTime));
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, [use12HourFormat]);

  useEffect(() => {
    localStorage.setItem('showClock', JSON.stringify(showClock));
    localStorage.setItem('clockMode', clockMode);
    window.dispatchEvent(new Event('storage'));
  }, [showClock, clockMode]);

  const [clockScale, setClockScale] = useState(100);
  const [programNameScale, setProgramNameScale] = useState(100);
  const [showProgramName, setShowProgramName] = useState(true);
  const [showNextProgram, setShowNextProgram] = useState<Program | null>(null);
  const [availableDisplays, setAvailableDisplays] = useState<Array<{ id: number; label: string; isPrimary: boolean; isUsedByMainTimer: boolean }>>([]);
  const [projectionSettings, updateProjectionSettings] = useProjectionSettings();
  const [selectedTheme, setSelectedTheme] = useState<string>(() => {
    const saved = localStorage.getItem('projectionTheme');
    return saved || 'dark';
  });
  const [selectedBibleDisplay, setSelectedBibleDisplay] = useState<number | null>(() => {
    const saved = localStorage.getItem('bibleDisplay') || localStorage.getItem('projectDisplay');
    return saved ? Number(saved) : null;
  });
  const [selectedTimerDisplay, setSelectedTimerDisplay] = useState<number | null>(() => {
    const saved = localStorage.getItem('timerDisplay') || localStorage.getItem('projectDisplay');
    return saved ? Number(saved) : null;
  });
  const stageScreens = availableDisplays.filter(d=>!d.isPrimary && d.id!==selectedTimerDisplay && d.id!==selectedBibleDisplay);
  const canUseStage = stageScreens.length>0 && availableDisplays.filter(d=>!d.isPrimary).length>=2;
  const selectedTimerDisplayRef = useRef(selectedTimerDisplay);
  selectedTimerDisplayRef.current = selectedTimerDisplay;

  const [isBibleProjected, setIsBibleProjected] = useState(false);
  const [displayOutputState, setDisplayOutputState] = useState<DisplayOutputState | null>(null);
  const [outputError, setOutputError] = useState('');
  const timerOverlayMode = useTimerOverlay();
  const [timerBackgroundCleared, setTimerBackgroundCleared] = useState(false);
  const timerBackgroundSourceRef = useRef<string>((() => {
    try {
      const mixer = JSON.parse(localStorage.getItem('remoteCameraMixer') || '{}');
      return `${mixer.programSourceType || 'color'}:${mixer.programMediaId || mixer.programId || mixer.localDeviceId || ''}:${mixer.programRevision || 0}:${mixer.programSolidColor || mixer.solidColor || ''}`;
    } catch { return ''; }
  })());

  useEffect(() => {
    const handleMixerChange = (event: Event) => {
      const mixer = (event as CustomEvent<{ programSourceType?: string; programMediaId?: string | null; programId?: string | null; localDeviceId?: string | null; programRevision?: number; solidColor?: string; programSolidColor?: string }>).detail;
      const sourceKey = `${mixer.programSourceType || 'color'}:${mixer.programMediaId || mixer.programId || mixer.localDeviceId || ''}:${mixer.programRevision || 0}:${mixer.programSolidColor || mixer.solidColor || ''}`;
      if (sourceKey !== timerBackgroundSourceRef.current) {
        timerBackgroundSourceRef.current = sourceKey;
        setTimerBackgroundCleared(false);
      }
    };
    window.addEventListener('camera-mixer-change', handleMixerChange);
    return () => window.removeEventListener('camera-mixer-change', handleMixerChange);
  }, []);

  useEffect(() => window.electronAPI?.onBibleProjectionClosed?.(() => {
    localStorage.setItem('activeProjection', 'none');
    setIsBibleProjected(false);
  }), []);

  useEffect(() => {
    let active = true;
    const unsubscribeState = window.electronAPI?.onDisplayOutputState?.(state => {
      if (active) setDisplayOutputState(state);
    });
    void window.electronAPI?.getDisplayOutputState?.().then(state => {
      if (active) setDisplayOutputState(state);
    }).catch(() => undefined);
    const unsubscribeBibleError = window.electronAPI?.onBibleProjectionDisplayUnavailable?.(message => {
      if (!active) return;
      setOutputError(message || 'The Bible/Songs display is unavailable.');
      setIsBibleProjected(false);
      localStorage.setItem('activeProjection', 'none');
    });
    const unsubscribeTimerError = window.electronAPI?.onTimerDisplayUnavailable?.(message => {
      if (active) setOutputError(message || 'The Timer display is unavailable.');
    });
    const unsubscribeTimerClosed = window.electronAPI?.onTimerDisplayClosed?.(() => {
      if (active) setOutputError('');
    });
    return () => {
      active = false;
      unsubscribeState?.();
      unsubscribeBibleError?.();
      unsubscribeTimerError?.();
      unsubscribeTimerClosed?.();
    };
  }, []);

  const [navigationOrder, setNavigationOrder] = useState<Array<'main' | 'bible' | 'cameras' | 'guide'>>(() => {
    try {
      const saved = parseStoredValue<unknown>('appNavigationOrder', localStorage.getItem('appNavigationOrder'), null);
      return resolveNavigationOrder(saved, localStorage.getItem('appNavigationOrderVersion') === '2');
    } catch {
      return resolveNavigationOrder(null, false);
    }
  });
  const [activeTab, setActiveTab] = useState<'main' | 'guide' | 'bible' | 'songs' | 'cameras'>(() => navigationOrder[0]);
  const draggedNavigationTab = useRef<'main' | 'bible' | 'cameras' | 'guide' | null>(null);

  useEffect(() => {
    localStorage.setItem('appNavigationOrder', JSON.stringify(navigationOrder));
    localStorage.setItem('appNavigationOrderVersion', '2');
  }, [navigationOrder]);

  useEffect(() => {
    const handleTranscriptionState = (event: Event) => {
      setIsTranscribing(Boolean((event as CustomEvent<{ isListening?: boolean }>).detail?.isListening));
    };
    window.addEventListener('stage-timer-transcription-state', handleTranscriptionState);
    return () => window.removeEventListener('stage-timer-transcription-state', handleTranscriptionState);
  }, []);

  useEffect(() => {
    const handleBibleSuggestion = (event: Event) => {
      const detail = (event as CustomEvent<Omit<TranscribeBibleSuggestion, 'countdown' | 'id'>>).detail;
      if (!detail || typeof detail.book !== 'string' || !Number.isInteger(detail.chapter) || !Number.isInteger(detail.verse)) return;
      setTranscribeBibleSuggestion({ ...detail, id: ++transcribeBibleSuggestionIdRef.current, countdown: autoProjectBible ? BIBLE_AUTO_PROJECT_DELAY_SECONDS : 10 });
    };
    const clearBibleSuggestion = () => setTranscribeBibleSuggestion(null);
    window.addEventListener('stage-timer-bible-suggestion', handleBibleSuggestion);
    window.addEventListener('stage-timer-bible-suggestion-cancel', clearBibleSuggestion);
    return () => {
      window.removeEventListener('stage-timer-bible-suggestion', handleBibleSuggestion);
      window.removeEventListener('stage-timer-bible-suggestion-cancel', clearBibleSuggestion);
    };
  }, [autoProjectBible]);

  useEffect(() => {
    if (!transcribeBibleSuggestion) return;
    const timeout = window.setTimeout(() => {
      if (transcribeBibleSuggestion.countdown <= 1) {
        if (autoProjectBible) jumpToBibleSuggestionRef.current(transcribeBibleSuggestion, true, false);
        else setTranscribeBibleSuggestion(current => current?.id === transcribeBibleSuggestion.id ? null : current);
        return;
      }
      setTranscribeBibleSuggestion(current => current?.id === transcribeBibleSuggestion.id
        ? { ...current, countdown: current.countdown - 1 }
        : current);
    }, 1000);
    return () => window.clearTimeout(timeout);
  }, [autoProjectBible, transcribeBibleSuggestion]);

  useEffect(() => {
    let active = true;
    const refreshDisplays = () => window.electronAPI?.getDisplays?.().then(displays => {
      if (!active) return;
      setAvailableDisplays(displays);
    }).catch(error => console.error('Failed to load displays:', error));
    void refreshDisplays?.();
    const unsubscribe = window.electronAPI?.onDisplaysChanged?.(() => void refreshDisplays?.());
    return () => { active = false; unsubscribe?.(); };
  }, []);

  const [isTimerComplete, setIsTimerComplete] = useState(false);
  const [selectedCategory] = useState<string>('');
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [showExportImportManager, setShowExportImportManager] = useState(false);
  const [showAddProgramModal, setShowAddProgramModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<{
    isOpen: boolean;
    programId: string;
    programName: string;
  }>({
    isOpen: false,
    programId: '',
    programName: '',
  });

  const [setupTab, setSetupTab] = useState<'timer' | 'extra'>('timer');
  const [timerHistory, setTimerHistory] = useState<TimerHistoryEntry[]>(() => {
    const saved = localStorage.getItem('timerHistory');
    const parsed = parseStoredValue<unknown>('timerCollection', saved, []);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [autoRun, setAutoRun] = useState(() => localStorage.getItem('autoTimerEnabled') === 'true');
  const [autoCooldownSec, setAutoCooldownSec] = useState(() => {
    const saved = Number(localStorage.getItem('autoTimerCooldownSec'));
    return saved >= 3 && saved <= 300 ? saved : 30;
  });
  const [showRemoteModal, setShowRemoteModal] = useState(false);
  const [remoteClients, setRemoteClients] = useState(0);
  const [remoteRunning, setRemoteRunning] = useState(false);
  const [autoQueueCategoryId, setAutoQueueCategoryId] = useState(() => localStorage.getItem('autoTimerCategoryId') || '');
  const [autoQueueIds, setAutoQueueIds] = useState<string[]>(() => {
    const saved = localStorage.getItem('autoTimerQueue');
    const parsed = parseStoredValue<unknown>('timerCollection', saved, []);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [autoQueueIndex, setAutoQueueIndex] = useState(() => Number(localStorage.getItem('autoTimerQueueIndex') || 0));
  const [autoTransition, setAutoTransition] = useState<{ programId: string; programName: string; deadline: number } | null>(() => {
    const saved = localStorage.getItem('autoTimerTransition');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });
  const startProgramRef = useRef<(program: Program, fromQueue?: boolean) => void>(() => undefined);

  // Clock update refs removed - now using a single consistent effect for time updates

  // Case changer functions
  const handleCaseChange = () => {
    const cases: ('normal' | 'uppercase' | 'lowercase' | 'capitalize')[] = ['normal', 'uppercase', 'lowercase', 'capitalize'];
    const currentIndex = cases.indexOf(textCase);
    const nextIndex = (currentIndex + 1) % cases.length;
    const newCase = cases[nextIndex];
    setTextCase(newCase);
    localStorage.setItem('textCase', newCase);
    window.dispatchEvent(new Event('storage'));
  };

  const getProcessedAlertMessage = () => {
    switch (textCase) {
      case 'uppercase':
        return alertMessage.toUpperCase();
      case 'lowercase':
        return alertMessage.toLowerCase();
      case 'capitalize':
        return alertMessage.replace(/\b\w/g, l => l.toUpperCase());
      default:
        return alertMessage;
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (window.electronAPI?.dbGetAll) {
      window.electronAPI.dbGetAll().then(data => {
        if (!isRecord(data)) return;
        if (Array.isArray(data.programs)) setPrograms(data.programs.filter(isProgram));
        if (Array.isArray(data.categories)) setCategories(data.categories.filter(isCategory));
        if (Array.isArray(data.timerHistory)) setTimerHistory(data.timerHistory.filter(isTimerHistoryEntry));
        if (typeof data.projectionTheme === 'string') setSelectedTheme(data.projectionTheme);
        if (typeof data.projectDisplay === 'number') {
          setSelectedBibleDisplay(current => current ?? data.projectDisplay as number);
          setSelectedTimerDisplay(current => current ?? data.projectDisplay as number);
        }
        if (typeof data.use12HourFormat === 'boolean') setUse12HourFormat(data.use12HourFormat);
        if (data.textCase === 'normal' || data.textCase === 'uppercase' || data.textCase === 'lowercase' || data.textCase === 'capitalize') setTextCase(data.textCase);
        if (typeof data.autoTimerEnabled === 'boolean') setAutoRun(data.autoTimerEnabled);
        if (typeof data.autoTimerCategoryId === 'string') setAutoQueueCategoryId(data.autoTimerCategoryId);
        if (Array.isArray(data.autoTimerQueue)) setAutoQueueIds(data.autoTimerQueue.filter((id): id is string => typeof id === 'string'));
        if (typeof data.autoTimerQueueIndex === 'number' && Number.isFinite(data.autoTimerQueueIndex)) setAutoQueueIndex(data.autoTimerQueueIndex);
      }).catch(err => console.error('Failed to load from SQLite DB:', err));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('programs', JSON.stringify(programs));
    window.electronAPI?.dbSet?.('programs', programs);
  }, [programs]);

  useEffect(() => {
    localStorage.setItem('categories', JSON.stringify(categories));
    window.electronAPI?.dbSet?.('categories', categories);
  }, [categories]);

  useEffect(() => {
    localStorage.setItem('autoTimerEnabled', String(autoRun));
    localStorage.setItem('autoTimerCategoryId', autoQueueCategoryId);
    localStorage.setItem('autoTimerQueue', JSON.stringify(autoQueueIds));
    localStorage.setItem('autoTimerQueueIndex', String(autoQueueIndex));
    localStorage.setItem('autoTimerTransition', JSON.stringify(autoTransition));
    localStorage.setItem('autoTimerCooldownSec', String(autoCooldownSec));
    localStorage.setItem('autoTimerDisplay', JSON.stringify({
      enabled: autoRun,
      nextProgramName: autoTransition?.programName ?? '',
      deadline: autoTransition?.deadline ?? null,
    }));
    window.dispatchEvent(new Event('storage'));
  }, [autoRun, autoQueueCategoryId, autoQueueIds, autoQueueIndex, autoTransition, autoCooldownSec]);

  useEffect(() => {
    localStorage.setItem('timerState', JSON.stringify({
      minutes: liveTimer.minutes,
      seconds: liveTimer.seconds,
      isRunning: liveTimer.isRunning,
      isPaused: liveTimer.isPaused,
      isAttention: liveTimer.isAttention,
      isComplete: isTimerComplete,
      programName: liveTimer.programName,
    }));
    
    // Dispatch storage event for timer display windows
    localStorage.setItem('liveTimer', JSON.stringify({
      minutes: liveTimer.minutes,
      seconds: liveTimer.seconds,
      isRunning: liveTimer.isRunning,
      isPaused: liveTimer.isPaused,
      isAttention: liveTimer.isAttention,
      isComplete: isTimerComplete,
      programName: liveTimer.programName,
    }));
    window.dispatchEvent(new Event('storage'));
  }, [liveTimer, isTimerComplete]);

  useEffect(() => {
    localStorage.setItem('extraTime', JSON.stringify(extraTime));
    window.dispatchEvent(new Event('storage'));
  }, [extraTime]);

  useEffect(() => {
    localStorage.setItem('alertState', JSON.stringify({
      message: alertMessage,
      isFlashing: isAlertFlashing,
      show: showAlert,
    }));
    
    // Dispatch storage events for timer display windows
    localStorage.setItem('alertMessage', alertMessage);
    localStorage.setItem('showAlert', JSON.stringify(showAlert));
    window.dispatchEvent(new Event('storage'));
  }, [alertMessage, isAlertFlashing, showAlert]);

  useEffect(() => {
    localStorage.setItem('nextProgram', JSON.stringify(showNextProgram));
  }, [showNextProgram]);

  useEffect(() => {
    if (selectedTimerDisplay !== null) {
      localStorage.setItem('timerDisplay', String(selectedTimerDisplay));
      window.electronAPI?.saveSelectedDisplay?.(selectedTimerDisplay);
    } else {
      localStorage.removeItem('timerDisplay');
    }
  }, [selectedTimerDisplay]);

  useEffect(() => {
    localStorage.setItem('use12HourFormat', JSON.stringify(use12HourFormat));
    window.dispatchEvent(new Event('storage'));
  }, [use12HourFormat]);

  useEffect(() => {
    localStorage.setItem('projectionTheme', selectedTheme);
    window.dispatchEvent(new Event('storage'));
  }, [selectedTheme]);

  useEffect(() => {
    if (!window.electronAPI?.getDisplays) {
      setSelectedBibleDisplay(null);
      setSelectedTimerDisplay(null);
      return;
    }
    window.electronAPI.getDisplays().then(setAvailableDisplays).catch(error => console.error('Failed to load displays:', error));
    return window.electronAPI.onDisplaysChanged?.(setAvailableDisplays);
  }, []);

  useEffect(() => {
    if (availableDisplays.length === 0) return;
    const secondaryDisplays = availableDisplays.filter(display => !display.isPrimary);
    const defaultDisplayId = secondaryDisplays[0]?.id ?? null;
    if (!secondaryDisplays.some(display => display.id === selectedBibleDisplay)) setSelectedBibleDisplay(defaultDisplayId);
    if (!secondaryDisplays.some(display => display.id === selectedTimerDisplay)) setSelectedTimerDisplay(defaultDisplayId);
  }, [availableDisplays, selectedBibleDisplay, selectedTimerDisplay]);

  useEffect(() => {
    if (selectedBibleDisplay !== null) {
      localStorage.setItem('bibleDisplay', String(selectedBibleDisplay));
      localStorage.setItem('projectDisplay', String(selectedBibleDisplay));
    } else {
      localStorage.removeItem('bibleDisplay');
      localStorage.removeItem('projectDisplay');
    }
  }, [selectedBibleDisplay]);
  useEffect(() => {
    // refresh list whenever user goes to a tab that might project output
    if ((activeTab === 'bible' || activeTab === 'songs') && window.electronAPI?.getDisplays) {
      window.electronAPI.getDisplays().then(setAvailableDisplays).catch(error => console.error('Failed to refresh displays:', error));
    }
  }, [activeTab]);

  const openTimerOutputOn = useCallback(async (displayId: number, startupSplash = false): Promise<boolean> => {
    if (!window.electronAPI?.openTimerDisplay) {
      setOutputError('Timer output control is unavailable in this app session.');
      return false;
    }
    try {
      const result = await window.electronAPI.openTimerDisplay(displayId, startupSplash);
      if (!result?.ok) {
        setOutputError(result?.message || 'The Timer display is unavailable.');
        return false;
      }
      setOutputError('');
      return true;
    } catch (error) {
      console.error('Could not open the Timer display:', error);
      setOutputError(error instanceof Error ? error.message : 'The Timer display is unavailable.');
      return false;
    }
  }, []);

  const ensureTimerOutput = useCallback(async (startupSplash = false) => {
    try {
      const displays = await window.electronAPI?.getDisplays?.();
      if (!displays) return;
      const target = displays.find(display => !display.isPrimary && display.id === selectedTimerDisplayRef.current)
        || displays.find(display => !display.isPrimary);
      if (!target) return;
      if (selectedTimerDisplayRef.current !== target.id) setSelectedTimerDisplay(target.id);
      const state = await window.electronAPI?.getDisplayOutputState?.();
      const output = state?.outputs[String(target.id)];
      if (startupSplash && state && localStorage.getItem('scheduledVideoPlayback') && !Object.values(state.outputs).some(item => item.kind === 'video' && (item.status === 'live' || item.status === 'opening'))) localStorage.removeItem('scheduledVideoPlayback');
      if (output && (output.status === 'live' || output.status === 'opening')) return;
      await openTimerOutputOn(target.id, startupSplash);
    } catch {
      setOutputError('Could not initialize the Timer display. Check the external screen and try again.');
    }
  }, [openTimerOutputOn]);

  useEffect(() => {
    void ensureTimerOutput(true);
  }, [ensureTimerOutput]);

  const changeNavigationTab = (nextTab: typeof activeTab) => {
    setActiveTab(nextTab);

  };

  const jumpToBibleSuggestion = (suggestion: TranscribeBibleSuggestion, autoProject: boolean, navigateToBible = true) => {
    const reference = { book: suggestion.book, chapter: suggestion.chapter, verse: suggestion.verse, autoProject };
    localStorage.setItem('pendingTranscribeBibleReference', JSON.stringify(reference));
    window.dispatchEvent(new CustomEvent('stage-timer-bible-reference-request', { detail: reference }));
    setTranscribeBibleSuggestion(null);
    if (navigateToBible) changeNavigationTab('bible');
  };
  jumpToBibleSuggestionRef.current = jumpToBibleSuggestion;

  const updateAutoProjectBible = (enabled: boolean) => {
    setAutoProjectBible(enabled);
    localStorage.setItem('stageTimerAutoProjectBible', String(enabled));
    setTranscribeBibleSuggestion(current => current ? { ...current, countdown: enabled ? BIBLE_AUTO_PROJECT_DELAY_SECONDS : 10 } : current);
  };

  const openBibleOutputOn = async (displayId: number, options?: { allowReplace?: boolean; kind?: 'bible' | 'song' | 'video' }): Promise<boolean> => {
    if (!window.electronAPI?.openBibleProjection) {
      setOutputError('Bible/Songs output control is unavailable in this app session.');
      return false;
    }
    try {
      const result = await window.electronAPI.openBibleProjection(displayId, options);
      if (!result?.ok) {
        setOutputError(result?.message || 'The Bible/Songs display is unavailable.');
        setIsBibleProjected(false);
        return false;
      }
      setOutputError('');
      setIsBibleProjected(true);
      return true;
    } catch (error) {
      console.error('Could not open the Bible/Songs display:', error);
      setOutputError(error instanceof Error ? error.message : 'The Bible/Songs display is unavailable.');
      setIsBibleProjected(false);
      return false;
    }
  };

  const presentBibleOutput = async (
    displayId: number,
    projection: Record<string, unknown>,
    options?: { allowReplace?: boolean; kind?: 'bible' | 'song' | 'video' },
  ): Promise<boolean> => {
    const previousActive = localStorage.getItem('activeProjection');
    const previousData = localStorage.getItem('bibleProjectionData');
    const restoreProjectionState = () => {
      if (previousActive === null) localStorage.removeItem('activeProjection');
      else localStorage.setItem('activeProjection', previousActive);
      if (previousData === null) localStorage.removeItem('bibleProjectionData');
      else localStorage.setItem('bibleProjectionData', previousData);
    };
    localStorage.setItem('activeProjection', 'bible');
    localStorage.setItem('bibleProjectionData', JSON.stringify(projection));
    window.electronAPI?.publishProjectionScene?.(projection);
    const opened = await openBibleOutputOn(displayId, { ...options, kind: options?.kind || 'bible' });
    if (!opened) restoreProjectionState();
    return opened;
  };

  const projectBibleVerses = async (verses: Verse[], options?: { referenceOnly?: boolean; description?: string; translationName?: string }): Promise<boolean> => {
    const targetIsExternal = availableDisplays.some(display => display.id === selectedBibleDisplay && !display.isPrimary);
    if (selectedBibleDisplay === null || !targetIsExternal || !(verses.length > 0 || options?.referenceOnly)) return false;
    return presentBibleOutput(selectedBibleDisplay, {
      verses,
      songTitle: '',
      songText: '',
      theme: selectedTheme,
      referenceOnly: Boolean(options?.referenceOnly),
      description: options?.description || '',
      translationName: options?.translationName || '',
    }, { kind: 'bible' });
  };

  const projectSongSlide = async (title: string, slide: SongSlide, settings?: Partial<ProjectionSettings>): Promise<boolean> => {
    const targetIsExternal = availableDisplays.some(display => display.id === selectedBibleDisplay && !display.isPrimary);
    if (selectedBibleDisplay === null || !targetIsExternal) return false;
    return presentBibleOutput(selectedBibleDisplay, {
      verses: [],
      songTitle: title,
      songText: slide.html,
      songStyle: slide,
      theme: selectedTheme,
      referenceOnly: false,
      description: '',
      themeOverride: settings || null,
    }, { kind: 'song' });
  };

  const projectRundownBible = async (reference: string) => {
    const match = reference.trim().match(/^(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/);
    if (!match) return false;
    const name = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
    const book = CANONICAL_BIBLE_BOOKS.find(item => item.name.toLowerCase().replace(/[^a-z0-9]/g, '') === name);
    if (!book) return false;
    const id = localStorage.getItem('stageTimerBibleTranslation') || 'KJV';
    const translation = isBundledBibleTranslation(id) ? await loadBundledBibleTranslation(id, CANONICAL_BIBLE_BOOKS) : await loadBibleTranslation(id);
    const verses = translation?.verses.filter(verse => verse.book === book.id && verse.chapter === Number(match[2]) && verse.verse >= Number(match[3]) && verse.verse <= Number(match[4] || match[3])) || [];
    return projectBibleVerses(verses, { translationName: translation?.name });
  };

  const scheduledVideoTarget = availableDisplays.find(display => display.id === selectedBibleDisplay && !display.isPrimary);
  const scheduledVideoTargetError = selectedBibleDisplay === null
    ? 'Select an external Bible/Songs display in Display Settings.'
    : !scheduledVideoTarget
      ? 'The selected Bible/Songs display is unavailable.'
      : !window.electronAPI?.openScheduledVideoProjection
          ? 'Bible/Songs projection is unavailable in this app session.'
          : '';
  const startScheduledVideo = async (playback: ScheduledVideoPlayback): Promise<ScheduledVideoStartResult> => {
    const target = availableDisplays.find(display => display.id === selectedBibleDisplay && !display.isPrimary);
    if (!target) return { ok: false, message: 'Select an available external Bible/Songs display first.' };
    if (!window.electronAPI?.openScheduledVideoProjection) return { ok: false, message: 'Scheduled video output is unavailable in this app session.' };
    const previousActive = localStorage.getItem('activeProjection');
    const restoreActiveProjection = () => {
      if (previousActive === null) localStorage.removeItem('activeProjection');
      else localStorage.setItem('activeProjection', previousActive);
    };
    const clearPlaybackIfCurrent = () => {
      const stored = localStorage.getItem('scheduledVideoPlayback');
      if (stored && (JSON.parse(stored) as { id?: unknown }).id === playback.id) {
        localStorage.removeItem('scheduledVideoPlayback');
      }
    };
    try {
      localStorage.setItem('scheduledVideoPlayback', JSON.stringify(playback));
      localStorage.setItem('activeProjection', 'bible');
      const result = await window.electronAPI.openScheduledVideoProjection(target.id, playback.id);
      if (!result.ok) {
        clearPlaybackIfCurrent();
        restoreActiveProjection();
        return { ok: false, message: result.message || 'Could not open the scheduled video output.' };
      }
      setIsBibleProjected(true);
      return { ok: true };
    } catch (error) {
      console.error('Could not launch the scheduled Bible/Songs video:', error);
      try {
        clearPlaybackIfCurrent();
        restoreActiveProjection();
      } catch (cleanupError) {
        console.error('Could not clear the failed scheduled video state:', cleanupError);
      }
      return { ok: false, message: error instanceof Error ? error.message : 'Could not open the scheduled video output.' };
    }
  };
  const stopScheduledVideo = async (playbackId: string) => {
    if (!window.electronAPI?.stopScheduledVideoProjection) {
      throw new Error('Scheduled video output control is unavailable in this app session.');
    }
    const result = await window.electronAPI.stopScheduledVideoProjection(playbackId);
    if (!result.ok) throw new Error(result.message || 'Could not restore the Timer display.');
    try {
      const stored = localStorage.getItem('scheduledVideoPlayback');
      if (stored) {
        try {
          if ((JSON.parse(stored) as { id?: unknown }).id === playbackId) localStorage.removeItem('scheduledVideoPlayback');
        } catch (error) {
          console.error('Could not inspect scheduled video state before stopping:', error);
          localStorage.removeItem('scheduledVideoPlayback');
        }
      }
    } catch (error) {
      console.error('Could not clear the scheduled video output state:', error);
      throw error;
    }
  };

  const clearProjectionContent = async () => {
    if (!localStorage.getItem('scheduledVideoPlayback')) {
      await window.electronAPI?.closeBibleProjection?.().then(result => {
        if (result.ok) { setIsBibleProjected(false); localStorage.setItem('activeProjection', 'none'); }
        else setOutputError(result.message || 'Could not return to timer.');
      }).catch(error => setOutputError(String(error)));
    }
    const current = localStorage.getItem('bibleProjectionData');
    if (current) {
      try {
        const projection = JSON.parse(current);
        localStorage.setItem('bibleProjectionData', JSON.stringify({ ...projection, verses: [], songTitle: '', songText: '', referenceOnly: false, description: '' }));
      } catch (error) {
        console.error('Could not clear Bible/Songs projection content:', error);
      }
    }
    window.electronAPI?.publishProjectionScene?.(null);
    window.dispatchEvent(new Event('stage-timer-projection-content-cleared'));
  };

  const refreshProjectDisplays = () => {
    window.electronAPI?.getDisplays?.()
      .then(setAvailableDisplays)
      .catch(error => console.error('Failed to refresh displays:', error));
  };

  const changeBibleDisplay = async (displayId: number | null) => {
    const previousDisplayId = selectedBibleDisplay;
    if (localStorage.getItem('scheduledVideoPlayback')) {
      setOutputError('Stop the scheduled video before changing the Bible/Songs display.');
      return;
    }
    setSelectedBibleDisplay(displayId);
    if (!isBibleProjected) return;
    if (displayId !== null && availableDisplays.some(display => display.id === displayId && !display.isPrimary)) {
      const projection = localStorage.getItem('bibleProjectionData');
      let kind: 'bible' | 'song' = 'bible';
      if (projection) {
        try {
          kind = (JSON.parse(projection) as { songTitle?: unknown }).songTitle ? 'song' : 'bible';
        } catch {
          console.error('Could not determine the current projection kind.');
        }
      }
      const opened = await openBibleOutputOn(displayId, { kind });
      if (!opened) setSelectedBibleDisplay(previousDisplayId);
      return;
    }
    try {
      const result = await window.electronAPI?.closeBibleProjection?.();
      if (result && !result.ok) {
        setOutputError(result.message || 'The Bible/Songs display could not be closed.');
        setSelectedBibleDisplay(previousDisplayId);
        return;
      }
      localStorage.setItem('activeProjection', 'none');
      setIsBibleProjected(false);
      setOutputError('');
    } catch (error) {
      console.error('Could not close the Bible/Songs display:', error);
      setOutputError(error instanceof Error ? error.message : 'The Bible/Songs display could not be closed.');
      setSelectedBibleDisplay(previousDisplayId);
    }
  };

  const changeTimerDisplay = async (displayId: number | null) => {
    const previousDisplayId = selectedTimerDisplay;
    if (localStorage.getItem('scheduledVideoPlayback')) {
      setOutputError('Stop the scheduled video before changing the Timer display.');
      return;
    }
    setSelectedTimerDisplay(displayId);
    const applyTimerDisplay = async (timerOutputIsOpen: boolean) => {
      if (activeTab !== 'main' && !timerOutputIsOpen) return;
      if (displayId !== null && availableDisplays.some(display => display.id === displayId && !display.isPrimary)) {
        const opened = await openTimerOutputOn(displayId);
        if (!opened) setSelectedTimerDisplay(previousDisplayId);
        return;
      }
      try {
        const result = await window.electronAPI?.closeTimerDisplay?.();
        if (result && !result.ok) {
          setOutputError(result.message || 'The Timer display could not be closed.');
          setSelectedTimerDisplay(previousDisplayId);
          return;
        }
        setOutputError('');
      } catch (error) {
        console.error('Could not close the Timer display:', error);
        setOutputError(error instanceof Error ? error.message : 'The Timer display could not be closed.');
        setSelectedTimerDisplay(previousDisplayId);
      }
    };
    if (activeTab === 'main') {
      await applyTimerDisplay(true);
      return;
    }
    try {
      const displays = await window.electronAPI?.getDisplays?.();
      await applyTimerDisplay(Boolean(displays?.some(display => display.id === previousDisplayId && display.isUsedByMainTimer)));
    } catch (error) {
      console.error('Failed to check the active Timer screen:', error);
    }
  };

  useEffect(() => {
    const updateDisplaySettings = () => {
      const savedSizes = localStorage.getItem('displaySizes');
      if (savedSizes) {
        const sizes = JSON.parse(savedSizes);
        setClockScale(sizes.clock || 100);
        setProgramNameScale(sizes.programName || 100);
        setShowProgramName(sizes.showProgramName !== undefined ? sizes.showProgramName : true);
      }

      const savedFormat = localStorage.getItem('use12HourFormat');
      if (savedFormat !== null) {
        setUse12HourFormat(JSON.parse(savedFormat));
      }

      const savedTheme = localStorage.getItem('projectionTheme');
      if (savedTheme) setSelectedTheme(savedTheme);
    };

    updateDisplaySettings();
    window.addEventListener('storage', updateDisplaySettings);
    return () => window.removeEventListener('storage', updateDisplaySettings);
  }, []);

  useEffect(() => {
    localStorage.setItem('timerHistory', JSON.stringify(timerHistory));
  }, [timerHistory]);

  // Clean up expired timer history entries (48 hours)
  useEffect(() => {
    const cleanupHistory = () => {
      const now = Date.now();
      const fortyEightHours = 48 * 60 * 60 * 1000; // 48 hours in milliseconds
      
      setTimerHistory(prev => 
        prev.filter(entry => now - entry.timestamp < fortyEightHours)
      );
    };

    // Clean up immediately and then every hour
    cleanupHistory();
    const interval = setInterval(cleanupHistory, 60 * 60 * 1000); // Every hour
    
    return () => clearInterval(interval);
  }, []);

  // REMOVED: Conflicting clock update effect that was causing blinking
  // The main effect above handles time updates consistently

  // Keyboard shortcuts
  useEffect(() => {
    if (liveTimer.isRunning && liveTimer.minutes === 0 && liveTimer.seconds === 0) {
      setIsTimerComplete(true);
      setTimeout(() => setIsTimerComplete(false), 2500);
    }
  }, [liveTimer]);

  useEffect(() => {
    let interval: NodeJS.Timeout | undefined;
    if (liveTimer.isRunning && !liveTimer.isPaused && timerDeadlineRef.current) {
      const tick = () => {
        const now = Date.now();
        const deadline = timerDeadlineRef.current!;
        const remainingMs = Math.max(0, deadline - now);
        const remainingSec = Math.ceil(remainingMs / 1000);
        const mins = Math.floor(remainingSec / 60);
        const secs = remainingSec % 60;
        setLiveTimer(prev => ({
          ...prev,
          minutes: mins,
          seconds: secs,
        }));
        if (remainingSec <= 0) {
          setIsTimerComplete(true);
          setLiveTimer(prev => ({ ...prev, isRunning: false, isPaused: false, minutes: 0, seconds: 0 }));
          setTimerDeadline(null);
        }
      };
      tick();
      interval = setInterval(tick, 250);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [liveTimer.isRunning, liveTimer.isPaused, timerDeadline]);

  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (extraTime.isRunning && !extraTime.isPaused) {
      interval = setInterval(() => {
        setExtraTime(prev => {
          if (prev.seconds === 0 && prev.minutes === 0) {
            return { ...prev, isRunning: false };
          }

          let newSeconds = prev.seconds - 1;
          let newMinutes = prev.minutes;

          if (newSeconds < 0) {
            newSeconds = 59;
            newMinutes--;
          }

          return {
            ...prev,
            minutes: newMinutes,
            seconds: newSeconds,
          };
        });
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [extraTime.isRunning, extraTime.isPaused]);

  const handleProgramDelete = (id: string) => {
    const program = programs.find(p => p.id === id);
    if (program) {
      setDeleteConfirmation({
        isOpen: true,
        programId: id,
        programName: program.name,
      });
    }
  };

  const confirmDelete = () => {
    setPrograms(prev => prev.filter(p => p.id !== deleteConfirmation.programId));
    setDeleteConfirmation({
      isOpen: false,
      programId: '',
      programName: '',
    });
  };

  const handleSetupTimerAdjust = (minutes: number) => {
    setSetupTimer(prev => ({
      ...prev,
      minutes: Math.max(0, prev.minutes + minutes),
    }));
  };

  const handleSetupSecondsAdjust = (seconds: number) => {
    setSetupTimer(prev => {
      const totalSeconds = prev.minutes * 60 + prev.seconds + seconds;
      if (totalSeconds < 0) return { ...prev, minutes: 0, seconds: 0 };
      return {
        ...prev,
        minutes: Math.floor(totalSeconds / 60),
        seconds: totalSeconds % 60,
      };
    });
  };

  const addProgram = (programData: Omit<Program, 'id'>) => {
    const newProgram: Program = {
        id: Date.now().toString(),
      ...programData
    };
    setPrograms(prev => [...prev, newProgram]);
  };

  const addCategory = (name: string) => {
    setCategories(prev => [...prev, {
      id: Date.now().toString(),
      name
    }]);
  };

  const updateCategory = (category: Category) => {
    setCategories(prev => prev.map(c => 
      c.id === category.id ? category : c
    ));
  };

  const deleteCategory = (id: string) => {
    setCategories(prev => prev.filter(c => c.id !== id));
    setPrograms(prev => prev.filter(p => p.categoryId !== id));
  };

  const startLiveTimer = () => {
    const currentDuration = setupTimer.minutes * 60 + setupTimer.seconds;
    const durationSec = currentDuration > 0 ? currentDuration : lastRunDurationSec;
    if (durationSec <= 0) return;
    setTimerOverlay('auto');
    setTimerBackgroundCleared(false);
    void ensureTimerOutput();
    const minutes = Math.floor(durationSec / 60);
    const seconds = durationSec % 60;
    setLiveTimer({ minutes, seconds, isRunning: true, isPaused: false, isAttention: false, programName: liveTimer.programName });
    setLastRunDurationSec(durationSec);
    setTimerDeadline(Date.now() + durationSec * 1000);
    setExtraTime(prev => ({ ...prev, isRunning: false }));
  };

  const startRemoteDuration = (minutesValue: number, secondsValue: number) => {
    const minutes = Math.floor(minutesValue);
    const seconds = Math.floor(secondsValue);
    if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || minutes < 0 || minutes > 1439 || seconds < 0 || seconds > 59) return;
    const durationSec = minutes * 60 + seconds;
    if (durationSec <= 0) return;
    setTimerOverlay('auto');
    setTimerBackgroundCleared(false);
    void ensureTimerOutput();
    if (autoRun) stopAutoRun();
    setSetupTimer(prev => ({ ...prev, minutes, seconds, isRunning: false, isPaused: false }));
    setLiveTimer({ minutes, seconds, isRunning: true, isPaused: false, isAttention: false, programName: undefined });
    setLastRunDurationSec(durationSec);
    setTimerDeadline(Date.now() + durationSec * 1000);
    setIsTimerComplete(false);
    setExtraTime(prev => ({ ...prev, isRunning: false }));
  };

  const pauseLiveTimer = () => {
    // Capture remaining, clear deadline
    setLiveTimer(prev => {
      let remainingSec = prev.minutes * 60 + prev.seconds;
      if (timerDeadlineRef.current) {
        remainingSec = Math.max(0, Math.ceil((timerDeadlineRef.current - Date.now()) / 1000));
      }
      return { ...prev, isPaused: true, minutes: Math.floor(remainingSec / 60), seconds: remainingSec % 60 };
    });
    setTimerDeadline(null);
  };

  const resumeLiveTimer = () => {
    setTimerBackgroundCleared(false);
    void ensureTimerOutput();
    setLiveTimer(prev => ({ ...prev, isPaused: false }));
    const remaining = liveTimer.minutes * 60 + liveTimer.seconds;
    if (remaining > 0) {
      setTimerDeadline(Date.now() + remaining * 1000);
    }
  };

  const resetLiveTimer = () => {
    setTimerOverlay('auto');
    setLiveTimer({
      minutes: 0,
      seconds: 0,
      isRunning: false,
      isPaused: false,
      isAttention: false,
      programName: undefined,
    });
    setTimerDeadline(null);
    setIsTimerComplete(false);
    if (autoRun) stopAutoRun();
  };

  const clearTimerScreen = (clearBackground: boolean) => {
    resetLiveTimer();
    setExtraTime({ minutes: 0, seconds: 0, isRunning: false, isPaused: false });
    setShowNextProgram(null);
    setShowClock(false);
    setTimerBackgroundCleared(clearBackground);
  };

  const restartLiveTimer = () => {
    const durationSec = lastRunDurationSec || (setupTimer.minutes * 60 + setupTimer.seconds);
    if (durationSec <= 0) return;
    setTimerOverlay('auto');
    setTimerBackgroundCleared(false);
    void ensureTimerOutput();
    setLiveTimer({
      minutes: Math.floor(durationSec / 60),
      seconds: durationSec % 60,
      isRunning: true,
      isPaused: false,
      isAttention: false,
      programName: liveTimer.programName,
    });
    setTimerDeadline(Date.now() + durationSec * 1000);
    setIsTimerComplete(false);
    setExtraTime(prev => ({ ...prev, isRunning: false }));
  };

  const toggleAttention = () => {
    setLiveTimer(prev => ({ ...prev, isAttention: !prev.isAttention }));
    if (!liveTimer.isAttention) {
      setTimeout(() => {
        setLiveTimer(prev => ({ ...prev, isAttention: false }));
      }, 2000);
    }
  };

  const skipToNextProgramRef = useRef<() => void>(() => undefined);
  const keyboardActionsRef = useRef({ startLiveTimer, pauseLiveTimer, resumeLiveTimer, resetLiveTimer, toggleAttention });
  keyboardActionsRef.current = { startLiveTimer, pauseLiveTimer, resumeLiveTimer, resetLiveTimer, toggleAttention };

  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (activeTab !== 'main' || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) {
        return;
      }

      switch (event.key.toLowerCase()) {
        case ' ':
          event.preventDefault();
          if (!liveTimer.isRunning) keyboardActionsRef.current.startLiveTimer();
          else if (liveTimer.isPaused) keyboardActionsRef.current.resumeLiveTimer();
          else keyboardActionsRef.current.pauseLiveTimer();
          break;
        case 's':
          if (event.ctrlKey || event.metaKey) return;
          keyboardActionsRef.current.resetLiveTimer();
          break;
        case 'r':
          if (event.ctrlKey || event.metaKey) return;
          keyboardActionsRef.current.resetLiveTimer();
          break;
        case 'a':
          keyboardActionsRef.current.toggleAttention();
          break;
        case 'n':
          if (event.ctrlKey || event.metaKey) return;
          skipToNextProgramRef.current();
          break;
        case 'c':
          setShowClock(true);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [activeTab, liveTimer.isRunning, liveTimer.isPaused]);

  const startExtraTime = () => {
    if (!liveTimer.isRunning || (liveTimer.minutes === 0 && liveTimer.seconds === 0)) {
      setTimerOverlay('auto');
      setTimerBackgroundCleared(false);
      void ensureTimerOutput();
      setExtraTime(prev => ({ ...prev, isRunning: true, isPaused: false }));
      setLiveTimer({
        minutes: 0,
        seconds: 0,
        isRunning: false,
        isPaused: false,
        isAttention: false,
      });
    }
  };

  const stopExtraTime = () => {
    setExtraTime(prev => ({ ...prev, isRunning: false }));
  };

  const startProgram = (program: Program, fromQueue = false) => {
    if (!fromQueue) setTimerOverlay('auto');
    setTimerBackgroundCleared(false);
    void ensureTimerOutput();

    setLiveTimer({
      minutes: program.duration,
      seconds: 0,
      isRunning: true,
      isPaused: false,
      isAttention: false,
      programName: program.name,
    });
    setExtraTime(prev => ({ ...prev, isRunning: false }));
    setIsTimerComplete(false);
    setAutoTransition(null);
    const queuedIndex = autoQueueIds.indexOf(program.id);
    if (queuedIndex >= 0 && (fromQueue || autoRun)) setAutoQueueIndex(queuedIndex);
    else if (autoRun && !fromQueue) stopAutoRun();
    setLastRunDurationSec(program.duration * 60);
    setTimerDeadline(Date.now() + program.duration * 60 * 1000);
    
    // Add to timer history
    const historyEntry = {
      id: Date.now().toString(),
      programName: program.name,
      duration: program.duration,
      timestamp: Date.now()
    };
    setTimerHistory(prev => [historyEntry, ...prev]);
  };

  startProgramRef.current = startProgram;

  const getOrderedAutoPrograms = (categoryId: string) => programs.filter(program => program.categoryId === categoryId);

  const startAutoRun = (categoryId: string, startProgramId?: string) => {
    const queue = getOrderedAutoPrograms(categoryId);
    if (queue.length === 0) return;
    const startIndex = startProgramId ? queue.findIndex(program => program.id === startProgramId) : 0;
    const effectiveIndex = startIndex >= 0 ? startIndex : 0;
    const activeQueue = queue.slice(effectiveIndex);
    if (activeQueue.length === 0) return;
    const ids = queue.map(program => program.id);
    setAutoQueueCategoryId(categoryId);
    setAutoQueueIds(ids);
    setAutoQueueIndex(effectiveIndex);
    setAutoRun(true);
    setAutoTransition(null);
    startProgram(activeQueue[0], true);
  };

  const stopAutoRun = () => {
    setAutoRun(false);
    setAutoQueueCategoryId('');
    setAutoTransition(null);
    setAutoQueueIds([]);
    setAutoQueueIndex(0);
  };

  const startQueuedNextProgram = () => {
    if (!autoTransition) return;
    const nextProgram = programs.find(program => program.id === autoTransition.programId);
    if (!nextProgram) {
      stopAutoRun();
      return;
    }
    setAutoQueueIndex(autoQueueIds.indexOf(nextProgram.id));
    startProgramRef.current(nextProgram, true);
  };

  const skipToNextProgram = () => {
    if (!autoRun) return;
    if (autoTransition) {
      startQueuedNextProgram();
      return;
    }
    setExtraTime(prev => ({ ...prev, isRunning: false, isPaused: false }));
    setLiveTimer(prev => ({
      ...prev,
      minutes: 0,
      seconds: 0,
      isRunning: false,
      isPaused: false,
      isAttention: false,
    }));
    setTimerDeadline(null);
    setIsTimerComplete(true);
    setTimeout(() => setIsTimerComplete(false), 2500);
  };
  skipToNextProgramRef.current = skipToNextProgram;

  const reorderProgram = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    setPrograms(previous => {
      const source = previous.find(program => program.id === sourceId);
      const target = previous.find(program => program.id === targetId);
      if (!source || !target || source.categoryId !== target.categoryId) return previous;

      const categoryPrograms = previous.filter(program => program.categoryId === source.categoryId);
      const remaining = categoryPrograms.filter(program => program.id !== sourceId);
      const targetIndex = remaining.findIndex(program => program.id === targetId);
      remaining.splice(targetIndex, 0, source);

      let categoryIndex = 0;
      return previous.map(program => program.categoryId === source.categoryId
        ? remaining[categoryIndex++]
        : program
      );
    });
  };

  const reorderCategory = (sourceId: string, targetId: string) => {
    setCategories(previous => {
      const sourceIndex = previous.findIndex(category => category.id === sourceId);
      const targetIndex = previous.findIndex(category => category.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return previous;
      const reordered = [...previous];
      const [category] = reordered.splice(sourceIndex, 1);
      reordered.splice(targetIndex, 0, category);
      return reordered;
    });
  };

  useEffect(() => {
    if (!isTimerComplete || !autoRun || autoTransition) return;
    const nextProgram = autoQueueCategoryId && programs.find(program => program.id === autoQueueIds[autoQueueIndex + 1]);
    if (nextProgram) {
      setAutoTransition({
        programId: nextProgram.id,
        programName: nextProgram.name,
        deadline: Date.now() + autoCooldownSec * 1000,
      });
    } else {
      setAutoRun(false);
      setAutoQueueCategoryId('');
      setAutoQueueIds([]);
      setAutoQueueIndex(0);
    }
  }, [isTimerComplete, autoRun, autoTransition, programs, autoQueueIds, autoQueueIndex, autoQueueCategoryId, autoCooldownSec]);

  useEffect(() => {
    if (!autoRun || !autoTransition) return;
    const remainingMs = autoTransition.deadline - Date.now();
    if (remainingMs > 0) {
      const timeout = setTimeout(() => {
        const nextProgram = programs.find(program => program.id === autoTransition.programId);
        if (nextProgram) {
          const nextIndex = autoQueueIds.indexOf(nextProgram.id);
          setAutoQueueIndex(nextIndex);
          startProgramRef.current(nextProgram, true);
        } else {
          stopAutoRun();
        }
      }, remainingMs);
      return () => clearTimeout(timeout);
    }

    const nextProgram = programs.find(program => program.id === autoTransition.programId);
    if (nextProgram) {
      const nextIndex = autoQueueIds.indexOf(nextProgram.id);
      setAutoQueueIndex(nextIndex);
      startProgramRef.current(nextProgram, true);
    } else {
      stopAutoRun();
    }
  }, [autoRun, autoTransition, autoQueueIds, programs]);

  const addTimeToLiveTimer = (minutes: number) => {
    if (liveTimer.isRunning) {
      setLiveTimer(prev => ({
        ...prev,
        minutes: Math.max(0, prev.minutes + minutes)
      }));
      if (!liveTimer.isPaused && timerDeadlineRef.current) {
        setTimerDeadline(timerDeadlineRef.current + minutes * 60 * 1000);
      }
    }
  };

  const addSecondsToLiveTimer = (seconds: number) => {
    if (liveTimer.isRunning) {
      setLiveTimer(prev => {
        const totalSeconds = prev.minutes * 60 + prev.seconds + seconds;
        const newMinutes = Math.floor(Math.max(0, totalSeconds) / 60);
        const newSeconds = Math.max(0, totalSeconds) % 60;
        return {
          ...prev,
          minutes: newMinutes,
          seconds: newSeconds
        };
      });
      if (!liveTimer.isPaused && timerDeadlineRef.current) {
        setTimerDeadline(timerDeadlineRef.current + seconds * 1000);
      }
    }
  };

  const clearCacheAndRefresh = async () => {
    try {
      const result = await window.electronAPI?.clearCache?.();
      if (!result) {
        void notifyAction('Cache clearing is unavailable in this app session.');
      } else if (!result.success) {
        void notifyAction(`Unable to clear the app cache: ${result.error || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Failed to clear the app cache:', error);
      void notifyAction('Unable to clear the app cache. See the app log for details.');
    }
  };

  const handleProgramEdit = (program: Program) => {
    setPrograms(prev => prev.map(p => 
      p.id === program.id ? program : p
    ));
  };

  const runTimerFromHistory = (historyEntry: { programName: string; duration: number }) => {
    setLiveTimer({
      minutes: historyEntry.duration,
      seconds: 0,
      isRunning: true,
      isPaused: false,
      isAttention: false,
      programName: historyEntry.programName,
    });
    setExtraTime(prev => ({ ...prev, isRunning: false }));
    setLastRunDurationSec(historyEntry.duration * 60);
    setTimerDeadline(Date.now() + historyEntry.duration * 60 * 1000);
    
    // Add new entry to history
    const newHistoryEntry = {
      id: Date.now().toString(),
      programName: historyEntry.programName,
      duration: historyEntry.duration,
      timestamp: Date.now()
    };
    setTimerHistory(prev => [newHistoryEntry, ...prev]);
  };

  const clearTimerHistory = () => {
    setTimerHistory([]);
  };

  const handleImportPrograms = (importedPrograms: Program[]) => {
    setPrograms(prev => [...prev, ...importedPrograms]);
  };

  const handleImportCategories = (importedCategories: Category[]) => {
    setCategories(prev => {
      const existingNames = new Set(prev.map(cat => cat.name.toLowerCase()));
      const newCategories = importedCategories.filter(cat => !existingNames.has(cat.name.toLowerCase()));
      return [...prev, ...newCategories];
    });
  };

  // ---- LAN remote access: publish state and apply remote commands ----
  // Avoid sending the entire programme library with every clock tick.
  useEffect(() => {
    window.electronAPI?.remotePublish?.({programs, categories});
  }, [programs, categories]);
  useEffect(() => {
    window.electronAPI?.remotePublish?.({timerDisplayId:selectedTimerDisplay,bibleDisplayId:selectedBibleDisplay});
  }, [selectedTimerDisplay,selectedBibleDisplay]);
  useEffect(() => {
    window.electronAPI?.remotePublish?.({

      timerDeadline,
      timer: {
        minutes: liveTimer.minutes,
        seconds: liveTimer.seconds,
        isRunning: liveTimer.isRunning,
        isPaused: liveTimer.isPaused,
        isAttention: liveTimer.isAttention,
        isComplete: isTimerComplete,
        programName: liveTimer.programName || '',
        backgroundCleared: timerBackgroundCleared,
        overlayMode: timerOverlayMode,
      },
      extraTime,
      auto: {
        enabled: autoRun,
        categoryId: autoQueueCategoryId,
        queueIds: autoQueueIds,
        index: autoQueueIndex,
        transition: autoTransition,
        cooldownSec: autoCooldownSec,
      },
      alert: { message: alertMessage, show: showAlert, flashing: isAlertFlashing },
      clock: { time: currentTime, use12: use12HourFormat, show: showClock, mode: clockMode },
      nextProgram: showNextProgram ? { name: showNextProgram.name, duration: showNextProgram.duration } : null,
    });
  }, [timerDeadline, liveTimer, isTimerComplete, extraTime, autoRun, autoQueueCategoryId, autoQueueIds, autoQueueIndex, autoTransition, autoCooldownSec, alertMessage, showAlert, isAlertFlashing, currentTime, use12HourFormat, showClock, clockMode, showNextProgram, timerBackgroundCleared, timerOverlayMode]);

  const remoteCommandHandlerRef = useRef<(command: RemoteCommand) => void>(() => undefined);
  const runRemoteCommand = async (command: RemoteCommand) => {
    if (!command) return;
    if (command.scope === 'songs') {
      const requestId = typeof command.requestId === 'string' && command.requestId.length <= 128 ? command.requestId : '';
      const reply = (ok: boolean, message: string) => {
        if (requestId) window.electronAPI?.remotePublish?.({ songCommandResult: { requestId, ok, message } });
      };
      const remoteSongs = (library: StoredSong[]) => library.map(song => ({
        id: song.id,
        title: song.title,
        lyrics: song.lyrics,
        slides: song.slides?.length ? song.slides : makeRemoteSongSlides(song.lyrics, {
          fontFamily: 'Arial', fontSize: 44, color: '#ffffff', bold: true, italic: false, useGlobalStyle: false,
        }),
        sourceUrl: song.sourceUrl,
        updatedAt: song.updatedAt,
      }));
      const publishLibrary = (library: StoredSong[]) => {
        window.electronAPI?.remotePublish?.({ songs: remoteSongs(library) });
      };
      const persistLibrary = async (library: StoredSong[], detail: { updatedSong?: StoredSong; deletedSongId?: string }) => {
        try {
          await persistStoredSongsDurable(library);
          window.dispatchEvent(new CustomEvent('mediaguy:remote-song-library-updated', { detail: { library, ...detail } }));
          publishLibrary(library);
          return true;
        } catch (error) {
          console.error('Failed to save the remote song library:', error);
          reply(false, 'The main computer could not save this song. Check its available storage and try again.');
          return false;
        }
      };
      const projectSong = async (song: StoredSong, slideIndex: number): Promise<'end' | 'slide' | false> => {
        const slides = song.slides?.length ? song.slides : makeRemoteSongSlides(song.lyrics, {
          fontFamily: 'Arial', fontSize: 44, color: '#ffffff', bold: true, italic: false, useGlobalStyle: false,
        });
        const isEndCue = slideIndex === slides.length;
        const slide = isEndCue && slides.length
          ? { ...slides[slides.length - 1], html: '' }
          : slides[slideIndex];
        const targetIsExternal = availableDisplays.some(display => display.id === selectedBibleDisplay && !display.isPrimary);
        if (!slide || (!isEndCue && !slide.html.trim()) || selectedBibleDisplay === null || !targetIsExternal || !window.electronAPI?.openBibleProjection) return false;
        const projected = await projectSongSlide(song.title, slide, song.themeOverride);
        if (!projected) return false;
        window.electronAPI?.remotePublish?.({
          songProjection: { songId: song.id, title: song.title, slideIndex, isShowing: true },
        });
        return isEndCue ? 'end' : 'slide';
      };

      if (command.action === 'list') {
        publishLibrary(await readStoredSongsDurable());
        return;
      }
      if (command.action === 'save') {
        const title = typeof command.title === 'string' ? command.title.trim() : '';
        const lyrics = typeof command.lyrics === 'string' ? command.lyrics : '';
        const stanzas = lyrics.split(/\r?\n\s*\r?\n/).map(stanza => stanza.trim()).filter(Boolean);
        if (!title || !stanzas.length || title.length > 160 || lyrics.length > 80000 || stanzas.length > 100) {
          reply(false, 'Could not save: add a title and lyrics, with no more than 160 title characters, 80,000 lyric characters, or 100 stanzas.');
          return;
        }
        const fontFamily = typeof command.fontFamily === 'string' && SONG_FONTS.includes(command.fontFamily) ? command.fontFamily : 'Arial';
        const requestedFontSize = Number(command.fontSize);
        const style = {
          fontFamily,
          fontSize: Number.isFinite(requestedFontSize) ? Math.min(128, Math.max(18, Math.round(requestedFontSize))) : 44,
          color: typeof command.color === 'string' && /^#[0-9a-f]{6}$/i.test(command.color) ? command.color : '#ffffff',
          bold: typeof command.bold === 'boolean' ? command.bold : true,
          italic: typeof command.italic === 'boolean' ? command.italic : false,
          useGlobalStyle: false,
        };
        const songId = typeof command.songId === 'string' && command.songId.trim().length > 0 && command.songId.length <= 128
          ? command.songId
          : `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const library = await readStoredSongsDurable();
        const existing = library.find(song => song.id === songId);
        const song: StoredSong = {
          ...existing,
          id: songId,
          title,
          lyrics,
          slides: makeRemoteSongSlides(lyrics, style),
          sourceUrl: existing?.sourceUrl,
          themeOverride: existing?.themeOverride,
          updatedAt: Date.now(),
        };
        const nextLibrary = existing
          ? library.map(item => item.id === songId ? song : item)
          : [song, ...library];
        if (!await persistLibrary(nextLibrary, { updatedSong: song })) return;

        if (command.projectSlideIndex !== undefined) {
          const slideIndex = Number(command.projectSlideIndex);
          if (!Number.isInteger(slideIndex) || slideIndex < 0) {
            reply(false, 'Song saved, but the requested stanza number was invalid.');
            return;
          }
          const projectionResult = await projectSong(song, slideIndex);
          if (!projectionResult) {
            reply(false, `Song saved, but stanza ${slideIndex + 1} could not be projected. Select an external display on the main computer.`);
            return;
          }
          reply(true, projectionResult === 'end'
            ? `Saved "${title}" and projected the blank end-of-song slide.`
            : `Saved "${title}" and projected stanza ${slideIndex + 1}.`);
          return;
        }
        reply(true, `Saved "${title}" to the song library.`);
        return;
      }
      if (command.action === 'delete') {
        const songId = typeof command.songId === 'string' ? command.songId : '';
        const library = await readStoredSongsDurable();
        const song = library.find(item => item.id === songId);
        if (!song) {
          reply(false, 'That song was not found in the library.');
          return;
        }
        if (await persistLibrary(library.filter(item => item.id !== songId), { deletedSongId: songId })) {
          reply(true, `Deleted "${song.title}" from the song library.`);
        }
        return;
      }
      if (command.action === 'project') {
        const song = (await readStoredSongsDurable()).find(item => item.id === command.songId);
        const slideIndex = Number(command.slideIndex);
        const projectionResult = song && Number.isInteger(slideIndex) ? await projectSong(song, slideIndex) : false;
        if (!song || !projectionResult) {
          reply(false, 'Could not project that stanza. Check the song and external display selection.');
          return;
        }
        reply(true, projectionResult === 'end'
          ? `Projected the blank end-of-song slide for "${song.title}".`
          : `Projected stanza ${slideIndex + 1} of "${song.title}".`);
        return;
      }
      if (command.action === 'hide') {
        clearProjectionContent();
        window.electronAPI?.remotePublish?.({
          songProjection: { songId: '', title: '', slideIndex: 0, isShowing: false },
        });
        reply(true, 'Projection cleared.');
        return;
      }
      return;
    }
    if (command.scope === 'bible') {
      if (command.action === 'select') {
        localStorage.setItem('remoteBibleSelection', JSON.stringify({ bookId: command.bookId, chapter: command.chapter, verse: command.verse }));
        window.electronAPI?.remotePublish?.({ bible: { bookId: Number(command.bookId), chapter: Number(command.chapter), verse: Number(command.verse), presented: '', isShowing: false } });
        window.dispatchEvent(new Event('storage'));
        return;
      }
      const selectedBibleDisplayIsExternal = availableDisplays.some(display => display.id === selectedBibleDisplay && !display.isPrimary);
      if (command.action === 'show' && command.verseData && selectedBibleDisplay !== null && selectedBibleDisplayIsExternal) {
        localStorage.setItem('activeProjection', 'bible');
        localStorage.setItem('bibleProjectionData', JSON.stringify({ verses: [command.verseData], theme: selectedTheme, referenceOnly: false, description: '' }));
        localStorage.setItem('remoteBibleSelection', JSON.stringify({ bookId: command.bookId, chapter: command.chapter, verse: command.verse }));
        window.electronAPI?.remotePublish?.({ bible: { bookId: Number(command.bookId), chapter: Number(command.chapter), verse: Number(command.verse), presented: `${command.verseData.book_name} ${command.verseData.chapter}:${command.verseData.verse}`, isShowing: true } });
        window.electronAPI?.publishProjectionScene?.({ verses: [command.verseData], theme: selectedTheme, referenceOnly: false, description: '' });
        await openBibleOutputOn(selectedBibleDisplay);
        return;
      }
      if (command.action === 'hide') {
        clearProjectionContent();
        const current = localStorage.getItem('bibleProjectionData');
        if (current) {
          try {
            const projection = JSON.parse(current);
            localStorage.setItem('bibleProjectionData', JSON.stringify({ ...projection, verses: [], songTitle: '', songText: '', referenceOnly: false, description: '' }));
          } catch { /* ignore invalid projection data */ }
        }
        window.electronAPI?.remotePublish?.({ bible: { ...(command.bible || {}), isShowing: false, presented: '' } });
        return;
      }
      return;
    }
    if (command.scope !== 'timer') return;
    switch (command.action) {
      case 'start': startLiveTimer(); break;
      case 'startDuration':
        startRemoteDuration(Number(command.minutes), Number(command.seconds));
        break;
      case 'pause': pauseLiveTimer(); break;
      case 'resume': resumeLiveTimer(); break;
      case 'stop': resetLiveTimer(); break;
      case 'clearScreen': clearTimerScreen(Boolean(command.clearBackground)); break;
      case 'restart': restartLiveTimer(); break;
      case 'attention': toggleAttention(); break;
      case 'addMinutes': addTimeToLiveTimer(Number(command.value) || 0); break;
      case 'addSeconds': addSecondsToLiveTimer(Number(command.value) || 0); break;
      case 'nextProgram': skipToNextProgram(); break;
      case 'startProgram': {
        const program = programs.find(p => p.id === command.id);
        if (program) startProgram(program);
        break;
      }
      case 'autoStart':
        if (typeof command.categoryId === 'string') startAutoRun(command.categoryId, command.programId);
        break;
      case 'autoStop': stopAutoRun(); break;
      case 'setCooldown': {
        const value = Math.round(Number(command.value));
        if (value >= 3 && value <= 300) setAutoCooldownSec(value);
        break;
      }
      case 'alert':
        if (command.mode === 'clear') {
          setAlertMessage('');
          setShowAlert(false);
          setIsAlertFlashing(false);
        } else {
          if (typeof command.message === 'string') setAlertMessage(command.message);
          if (command.mode === 'flash') {
            setIsAlertFlashing(true);
            setTimeout(() => setIsAlertFlashing(false), 2500);
          } else {
            setShowAlert(true);
          }
        }
        break;
      case 'clock': setShowClock(Boolean(command.show)); break;
      case 'extraStart': startExtraTime(); break;
      case 'extraStop': stopExtraTime(); break;
    }
  };

  remoteCommandHandlerRef.current = (command) => {
    void runRemoteCommand(command);
  };

  useEffect(() => {
    const unsubscribe = window.electronAPI?.onRemoteCommand?.((command) => {
      remoteCommandHandlerRef.current(command);
    });
    const unsubscribeClients = window.electronAPI?.onRemoteClientsChanged?.((count: number) => setRemoteClients(count));
    const onLocalCommand = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail.action !== 'string') return;
      const scope = typeof detail.scope === 'string' ? detail.scope : 'timer';
      remoteCommandHandlerRef.current({ ...detail, scope } as RemoteCommand);
    };
    window.addEventListener('stage-local-remote-command', onLocalCommand);
    window.electronAPI?.remoteStatus?.().then(status => {
      setRemoteRunning(Boolean(status?.running));
      setRemoteClients(status?.clients || 0);
    }).catch(() => undefined);
    return () => {
      unsubscribe?.();
      unsubscribeClients?.();
      window.removeEventListener('stage-local-remote-command', onLocalCommand);
    };
  }, []);

  if (showSplash) {
    const customSplashImage = localStorage.getItem('splashImage');
    
    if (customSplashImage) {
    return (
      <div 
        className="fixed inset-0 bg-cover bg-center bg-no-repeat flex flex-col items-center justify-center"
        style={{ 
            backgroundImage: `url(${customSplashImage})`,
          backgroundSize: 'cover'
        }}
      >
        <div className="bg-black bg-opacity-50 p-8 rounded-lg text-center">
            <img src="./icon.png" alt="" className="mx-auto mb-6 h-24 w-24 rounded-2xl object-contain" />
          <h1 className="text-6xl font-bold text-white mb-4">MediaGuy</h1>
          <p className="text-xl text-white opacity-80">
            Live event tools for your team
          </p>
          </div>
        </div>
      );
    }

    return (
      <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#101722] text-white">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-700 bg-[#17212e] px-5">
          <img src="./icon.png" alt="" className="h-8 w-8 rounded object-contain" />
          <span className="text-sm font-bold tracking-tight">MediaGuy</span>
          <span className="text-xs text-slate-500">{appVersion}</span>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <div className="w-full max-w-3xl">
            <div className="flex items-center gap-5 sm:gap-7">
              <img src="./icon.png" alt="" className="h-20 w-20 shrink-0 rounded-2xl object-contain sm:h-28 sm:w-28" />
              <div>
                <p className="text-xs font-bold uppercase text-cyan-300">Church & live event control</p>
                <h1 className="mt-2 text-4xl font-bold sm:text-6xl">MediaGuy</h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">Keep the programme moving, scripture ready, and your team in sync.</p>
              </div>
            </div>
            <div className="mt-10 grid grid-cols-2 border-y border-slate-700 sm:grid-cols-4">
              {[
                { label: 'Timer', color: 'border-blue-500' },
                { label: 'Bible & Songs', color: 'border-cyan-400' },
                { label: 'Auto Detect', color: 'border-red-400' },
                { label: 'Display & Background', color: 'border-emerald-400' },
              ].map(item => <div key={item.label} className={`border-l-2 ${item.color} px-3 py-3 text-xs font-semibold text-slate-300 sm:px-4 sm:text-sm`}>{item.label}</div>)}
            </div>
            <div className="mt-8 flex items-center gap-3 text-xs text-slate-400" role="status" aria-live="polite">
              <span className="flex h-5 items-end gap-1" aria-hidden="true"><span className="h-2 w-1 bg-cyan-400 animate-pulse" /><span className="h-4 w-1 bg-cyan-400 animate-pulse [animation-delay:150ms]" /><span className="h-3 w-1 bg-cyan-400 animate-pulse [animation-delay:300ms]" /></span>
              Preparing your workspace
            </div>
          </div>
        </div>
      </div>
    );
  }

  const navigationTabs = [
    { id: 'main', label: 'Timer', Icon: Layout, active: activeTab === 'main', activeClass: 'bg-blue-600 text-white shadow-lg', onClick: () => changeNavigationTab('main'), draggable: true },
    { id: 'bible', label: 'Bible/Songs', Icon: FileText, active: activeTab === 'bible' || activeTab === 'songs', activeClass: 'bg-blue-600 text-white shadow-lg', onClick: () => setActiveTab(activeTab === 'songs' ? 'bible' : 'songs'), draggable: true },
    { id: 'cameras', label: 'Display & Background', Icon: Camera, active: activeTab === 'cameras', activeClass: 'bg-cyan-700 text-white shadow-lg', onClick: () => changeNavigationTab('cameras'), draggable: true },
    { id: 'guide', label: 'Help', Icon: HelpCircle, active: activeTab === 'guide', activeClass: 'bg-purple-600 text-white shadow-lg', onClick: () => changeNavigationTab('guide'), draggable: false },
  ] as const;

  const reorderNavigationTab = (targetId: typeof navigationOrder[number]) => {
    const sourceId = draggedNavigationTab.current;
    draggedNavigationTab.current = null;
    if (!sourceId || sourceId === targetId) return;
    setNavigationOrder(order => {
      const next = [...order];
      const sourceIndex = next.indexOf(sourceId);
      const targetIndex = next.indexOf(targetId);
      next.splice(sourceIndex, 1);
      next.splice(targetIndex, 0, sourceId);
      return next;
    });
  };

  const checkForUpdates = () => {
    if (!window.electronAPI?.checkForAppUpdates) {
      setAppUpdate({ status: 'unsupported', message: 'Update checks are available in installed builds.' });
      return;
    }
    setDismissedUpdateKey('');
    setAppUpdate(current => ({ ...current, status: 'checking', message: 'Checking GitHub Releases…' }));
    void window.electronAPI.checkForAppUpdates().then(status => {
      if (status.status !== 'checking') setAppUpdate(status);
    }).catch(() => {
      setAppUpdate(current => ({ ...current, status: 'error', message: 'Could not check for updates. Check your connection and try again.' }));
    });
  };

  const downloadUpdate = () => {
    if (!window.electronAPI?.downloadAppUpdate) return;
    setAppUpdate(current => ({ ...current, status: 'downloading', percent: 0, message: 'Starting download…' }));
    void window.electronAPI.downloadAppUpdate().then(status => {
      if (status.status !== 'downloading') setAppUpdate(status);
    }).catch(() => {
      setAppUpdate(current => ({ ...current, status: 'error', message: 'The update could not be downloaded. Try again later.' }));
    });
  };

  // Render control panel
  return (
    <div className={`${activeTab === 'bible' || activeTab === 'songs' || activeTab === 'cameras' ? 'h-screen overflow-hidden' : 'min-h-screen'} bg-gray-900 flex flex-col`}>
      {/* Top Navigation Bar */}
      <div className="app-titlebar sticky top-0 z-50 shrink-0 bg-gray-800 border-b border-gray-700 px-2 sm:px-3 py-2 flex flex-nowrap items-center gap-2 shadow-md select-none" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties & { WebkitAppRegion: 'drag' | 'no-drag' }}>
        <div className="flex shrink-0 cursor-default items-center gap-2" title="Drag to move MediaGuy">
          <img draggable={false} src="./icon.png" alt="MediaGuy" className="h-8 w-8 rounded object-contain" />
          <h1 className="text-xl font-bold text-white tracking-tight">MediaGuy <span className="text-xs text-blue-400 font-normal">v{appVersion}</span></h1>
        </div>
        
        <div className="flex min-w-0 flex-1 flex-nowrap overflow-x-auto bg-gray-900 rounded-lg p-1 border border-gray-700">
          {navigationOrder.map(id => {
            const tab = navigationTabs.find(item => item.id === id);
            if (!tab) return null;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                draggable={tab.draggable}
                onClick={tab.onClick}
                onDragStart={event => { if (tab.draggable) { draggedNavigationTab.current = tab.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', tab.id); } }}
                onDragOver={event => { if (tab.draggable) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } }}
                onDrop={event => { if (tab.draggable) { event.preventDefault(); reorderNavigationTab(tab.id); } }}
                onDragEnd={() => { draggedNavigationTab.current = null; }}
                title={tab.draggable ? 'Drag to reorder' : 'Help & documentation'}
                aria-label={`${tab.label}${tab.draggable ? ', draggable navigation tab' : ''}`}
                className={`group flex shrink-0 cursor-grab items-center space-x-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-bold transition-all active:cursor-grabbing sm:px-3 ${tab.active ? tab.activeClass : 'text-gray-400 hover:text-white'}`}
              >
                {tab.draggable && <GripVertical size={12} className="hidden text-gray-500 opacity-60 group-hover:opacity-100 sm:block" />}
                <Icon size={16} />
                <span>{tab.label}</span>{tab.id==='cameras' && unreadCameraCount>0 && <span title="New phone camera messages" className="mg-unread-camera rounded-full px-1.5 py-0.5 text-[10px] font-bold">{unreadCameraCount}</span>}
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" aria-label="Light mode" aria-pressed={appearance==='light'}
            title={appearance==='light'?'Switch to dark mode':'Switch to light mode'}
            onClick={()=>setAppearance(appearance==='dark'?'light':'dark')}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-600 bg-slate-800 text-slate-100 hover:border-cyan-400">
            {appearance==='dark'?<Sun size={17}/>:<Moon size={17}/>}
          </button>
          <button type="button" onClick={() => setShowRundown(true)} title="Service rundown" className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">Rundown</button>
          <button type="button" onClick={()=>void openStage()} disabled={!canUseStage} title={canUseStage?'Open stage confidence window':'Stage requires a separate screen beyond the audience display'} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed">Stage</button>
          <HelpShortcut
            section={activeTab === 'cameras' ? 'cameras' : activeTab === 'songs' ? 'songs' : activeTab === 'bible' ? 'bible' : activeTab === 'main' ? 'timer' : 'start'}
          />
          <button
            onClick={() => setShowRemoteModal(true)}
            aria-label="Remote access"
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all ${remoteRunning ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20' : 'border-gray-600 bg-gray-700/50 text-gray-300 hover:bg-gray-700'}`}
            title="Remote access: control this app from phones and tablets on your network"
          >
            <Radio size={14} />
            {remoteRunning && <span className={`absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full border border-gray-900 ${remoteClients > 0 ? 'bg-emerald-400' : 'bg-emerald-700'}`} />}
          </button>
          <div className="hidden text-sm font-mono font-bold text-blue-400 md:block" aria-label="System clock" title="System clock · drag to move window">
            {currentTime}
          </div>
          <div className="flex items-center">
            <button
              onClick={() => window.electronAPI?.windowMinimize?.()}
              className="w-9 h-8 flex items-center justify-center text-gray-300 hover:text-white hover:bg-gray-700 rounded"
              title="Minimize"
            >
              <Minus size={16} />
            </button>
            <button
              onClick={() => window.electronAPI?.windowToggleMaximize?.()}
              className="w-9 h-8 flex items-center justify-center text-gray-300 hover:text-white hover:bg-gray-700 rounded"
              title="Maximize"
            >
              <Square size={14} />
            </button>
            <button
              onClick={() => window.electronAPI?.windowClose?.()}
              className="w-9 h-8 flex items-center justify-center text-gray-300 hover:text-white hover:bg-red-600 rounded"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      </div>

      <div className={`flex-1 min-h-0 w-full ${activeTab === 'bible' || activeTab === 'songs' ? 'p-0 overflow-hidden' : activeTab === 'cameras' ? 'p-2 sm:p-4 overflow-hidden' : 'p-2 sm:p-4 overflow-y-auto'}`}>
        <div className={`h-full min-h-0 ${activeTab === 'bible' || activeTab === 'songs' ? 'block' : 'hidden'}`}>
          <BibleSongsTab
            availableDisplays={availableDisplays}
            selectedDisplay={selectedBibleDisplay}
            sharedTimerDisplay={selectedTimerDisplay !== null && selectedTimerDisplay === selectedBibleDisplay}
            onTimerVisibilityChange={()=>setTimerBackgroundCleared(false)}
            onRefreshDisplays={refreshProjectDisplays}
            onOpenDisplaySettings={() => setShowDisplaySettings(true)}
            projectionSettings={projectionSettings}
            projectBible={projectBibleVerses}
            projectSong={projectSongSlide}
            clearProjection={clearProjectionContent}
            isProjecting={isBibleProjected}
            onCloseProjection={clearProjectionContent}
            isTranscribing={isTranscribing}
            autoProjectBible={autoProjectBible}
            onAutoProjectBibleChange={updateAutoProjectBible}
          />
        </div>

        {activeTab === 'main' ? (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Setup Section */}
            <div className="space-y-4">
              <h2 className="text-2xl font-bold text-white mb-2">Setup</h2>
            
            {/* Tab Navigation */}
            <div className="flex space-x-1 bg-gray-800 p-1 rounded-lg">
              <button
                onClick={() => setSetupTab('timer')}
                className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors ${
                  setupTab === 'timer'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-400 hover:text-white hover:bg-gray-700'
                }`}
              >
                Timer Setup
              </button>
              <button
                onClick={() => setSetupTab('extra')}
                className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition-colors ${
                  setupTab === 'extra'
                    ? 'bg-blue-600 text-white'
                    : 'text-gray-400 hover:text-white hover:bg-gray-700'
                }`}
              >
                Extra Time Setup
              </button>
            </div>

            {/* Tab Content */}
            {setupTab === 'timer' && (
              <div className="space-y-4">
            <Timer
              minutes={setupTimer.minutes}
              seconds={setupTimer.seconds}
              isAttention={false}
              isComplete={false}
            />
            <TimerControls
              onAdjustTime={handleSetupTimerAdjust}
              onAdjustSeconds={handleSetupSecondsAdjust}
              onReset={() => setSetupTimer(prev => ({ ...prev, minutes: 0, seconds: 0 }))}
              showStartButton={true}
              onStart={startLiveTimer}
            />
              </div>
            )}

            {setupTab === 'extra' && (
              <div className="space-y-4">
                <div className="bg-black rounded-lg overflow-hidden">
                  <ExtraTimeTimer
                    minutes={extraTime.minutes}
                    seconds={extraTime.seconds}
                    isRunning={extraTime.isRunning}
                  />
                </div>
                <TimerControls
                  onAdjustTime={(minutes) => setExtraTime(prev => ({
                    ...prev,
                    minutes: Math.max(0, prev.minutes + minutes),
                  }))}
                  onAdjustSeconds={(seconds) => setExtraTime(prev => {
                    const totalSeconds = prev.minutes * 60 + prev.seconds + seconds;
                    if (totalSeconds < 0) return { ...prev, minutes: 0, seconds: 0 };
                    return {
                      ...prev,
                      minutes: Math.floor(totalSeconds / 60),
                      seconds: totalSeconds % 60,
                    };
                  })}
                  onReset={() => setExtraTime({
                    minutes: 0,
                    seconds: 0,
                    isRunning: false,
                    isPaused: false,
                  })}
                />
                <div className="flex space-x-2">
                  <button
                    onClick={startExtraTime}
                    disabled={liveTimer.isRunning && (liveTimer.minutes > 0 || liveTimer.seconds > 0)}
                    className={`w-full px-4 py-2 rounded ${
                      liveTimer.isRunning && (liveTimer.minutes > 0 || liveTimer.seconds > 0)
                        ? 'bg-gray-600 cursor-not-allowed'
                        : 'bg-green-600 hover:bg-green-500'
                    } text-white`}
                  >
                    Start Extra Time
                  </button>
                  {extraTime.isRunning && (
                    <button
                      onClick={stopExtraTime}
                      className="w-full bg-red-600 text-white px-4 py-2 rounded hover:bg-red-500"
                    >
                      Stop Extra Time
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Live Preview Section */}
          <div className="space-y-4">
            {autoRun && autoTransition && (
              <AutoRunBanner
                programName={autoTransition.programName}
                categoryName={categories.find(category => category.id === autoQueueCategoryId)?.name || 'Program queue'}
                deadline={autoTransition.deadline}
                onStartNow={startQueuedNextProgram}
              />
            )}
            <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-2">
              <h2 className="text-xl sm:text-2xl font-bold text-white">Live</h2>
              <div className="flex flex-wrap gap-1 justify-center sm:justify-end">
                <div role="group" aria-label="Clock display" className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1"><span className="px-1 text-xs font-semibold text-slate-400">Clock</span>{CLOCK_MODES.map(mode=><button type="button" key={mode.value} aria-pressed={clockMode===mode.value} onClick={()=>{setClockMode(mode.value);if(mode.value!=='off')setTimerBackgroundCleared(false);}} className={`rounded px-2 py-1.5 text-xs font-semibold ${clockMode===mode.value?'bg-cyan-700 text-white':'text-slate-300 hover:bg-slate-800'}`}>{mode.label}</button>)}</div>
              </div>
            </div>
            <div className={`relative isolate overflow-hidden rounded-lg ${isTimerComplete ? 'animate-[timerComplete_0.5s_ease-in-out_5]' : ''}`}>
              {!timerBackgroundCleared && <ProjectionBackground settings={projectionSettings} className="z-0" />}
              {showClock && (
                <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                  <span 
                    className={`font-bold text-white ${clockMode==='flash' ? 'animate-pulse' : ''}`}
                    style={{
                      fontSize: `${2.5 * clockScale / 100}rem`, // Scale based on clock size setting
                      fontFamily: 'Arial, sans-serif',
                      textShadow: '2px 2px 4px rgba(0,0,0,0.8)',
                      letterSpacing: '0.02em',
                      maxWidth: '90%',
                      textAlign: 'center'
                    }}
                  >
                    {currentTime}
                  </span>
                </div>
              )}
              {showClock ? <div className="h-48"/> : !extraTime.isRunning ? (
                <>
                  <Timer
                    minutes={liveTimer.minutes}
                    seconds={liveTimer.seconds}
                    isAttention={liveTimer.isAttention}
                    isComplete={isTimerComplete}
                    fullscreen={false}
                    isRunning={liveTimer.isRunning}
                    backgroundOpacityOverride={0}
                  />
                  {showProgramName && liveTimer.programName && (
                    <div 
                      className="absolute top-4 left-0 right-0 text-center z-10 pointer-events-none"
                      style={{
                        fontSize: `${1.2 * programNameScale / 100}rem`,
                        color: 'rgba(255, 255, 255, 0.8)',
                        textShadow: '2px 2px 4px rgba(0,0,0,0.8)',
                        fontWeight: 'bold',
                        fontFamily: 'Arial, sans-serif'
                      }}
                    >
                      Now: {liveTimer.programName}
                    </div>
                  )}
                </>
              ) : (
                <div className="bg-black animate-extraTimeBg rounded-lg overflow-hidden">
                  <ExtraTimeTimer
                    minutes={extraTime.minutes}
                    seconds={extraTime.seconds}
                    isRunning={extraTime.isRunning}
                  />
                </div>
              )}
              {showNextProgram && (
                <NextProgramNotification 
                  programName={showNextProgram.name}
                  fullscreen={false}
                  compact={true}
                  duration={showNextProgram.duration}
                />
              )}
              {(showAlert || isAlertFlashing) && (
                <div className="absolute bottom-0 left-0 right-0 z-10">
                  <AlertBanner 
                    message={getProcessedAlertMessage()}
                    isFlashing={isAlertFlashing}
                    fullscreen={false}
                  />
                </div>
              )}
              {autoRun && (
                <div className="absolute bottom-3 left-0 right-0 text-center z-20 pointer-events-none">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wider text-amber-300 bg-amber-950/70 border border-amber-500/30 backdrop-blur-md shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                    Autopilot active
                  </span>
                </div>
              )}
              <BrandingOverlay />
              {autoRun && autoTransition && (
                <AutoRunDisplay
                  programName={autoTransition.programName}
                  deadline={autoTransition.deadline}
                  compact
                />
              )}
            </div>
            

              
              {/* Autopilot control strip */}
              {autoRun && (
                <div className="rounded-lg border border-amber-500/40 bg-gradient-to-r from-amber-950/70 via-gray-900 to-gray-900 p-2 shadow-lg">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-amber-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                        Autopilot · Program {Math.min(autoQueueIndex + 1, autoQueueIds.length)} of {autoQueueIds.length}
                      </div>
                      <div className="mt-0.5 truncate text-sm font-bold text-white">
                        {autoTransition
                          ? `Cooldown â†’ ${autoTransition.programName}`
                          : (() => {
                              const upcoming = programs.find(p => p.id === autoQueueIds[autoQueueIndex + 1]);
                              return upcoming ? `Next: ${upcoming.name}` : 'Last program in queue';
                            })()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-800/80 px-2 py-1" title="Cooldown countdown before the next program starts automatically">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mr-1">Cooldown</span>
                        <button
                          onClick={() => setAutoCooldownSec(prev => Math.max(3, prev - 5))}
                          className="w-6 h-6 rounded bg-gray-700 text-white hover:bg-gray-600 text-xs font-bold"
                        >âˆ’</button>
                        <span className="w-9 text-center font-mono text-sm font-bold text-amber-300">{autoCooldownSec}s</span>
                        <button
                          onClick={() => setAutoCooldownSec(prev => Math.min(300, prev + 5))}
                          className="w-6 h-6 rounded bg-gray-700 text-white hover:bg-gray-600 text-xs font-bold"
                        >+</button>
                      </div>
                      <button
                        onClick={skipToNextProgram}
                        disabled={!liveTimer.isRunning && !extraTime.isRunning && !autoTransition}
                        title="End the current program now and start the next-program cooldown (N)"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-black tracking-wide text-white shadow-md shadow-blue-900/30 transition-all hover:bg-blue-500 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <SkipForward size={14} />
                        NEXT PROG
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <TimerVisibilityButtons onChange={()=>setTimerBackgroundCleared(false)} />
              {/* Live Timer Controls - Mobile Friendly Layout */}
            <div className="space-y-4">
              {/* Primary Controls */}
              <div className="flex space-x-2">
                {!liveTimer.isRunning ? (
                  <button
                    onClick={startLiveTimer}
                    className="flex-1 bg-green-600 text-white px-4 py-2 rounded hover:bg-green-500"
                  >
                    <Play className="inline-block mr-2" size={18} />
                    Start
                  </button>
                ) : (
                  <>
                    <button
                      onClick={liveTimer.isPaused ? resumeLiveTimer : pauseLiveTimer}
                      className="flex-1 bg-yellow-600 text-white px-4 py-2 rounded hover:bg-yellow-500"
                    >
                      {liveTimer.isPaused ? (
                        <>
                          <Play className="inline-block mr-2" size={18} />
                          Resume
                        </>
                      ) : (
                        <>
                          <Pause className="inline-block mr-2" size={18} />
                          Pause
                        </>
                      )}
                    </button>
                    <button
                      onClick={restartLiveTimer}
                      className="flex-1 bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-500"
                    >
                      <RotateCcw className="inline-block mr-2" size={18} />
                      Restart
                    </button>
                    <button
                      onClick={resetLiveTimer}
                      className="flex-1 bg-red-600 text-white px-4 py-2 rounded hover:bg-red-500"
                    >
                      <RefreshCw className="inline-block mr-2" size={18} />
                      Stop
                    </button>
                  </>
                )}
                <button
                  onClick={toggleAttention}
                  className="bg-orange-600 text-white px-4 py-2 rounded hover:bg-orange-500"
                >
                  <AlertTriangle className="inline-block mr-2" size={18} />
                  Attention!
                </button>
              </div>

              <button type="button" onClick={() => clearTimerScreen(false)} title="Reset the timer and keep the global background" className="inline-flex min-h-10 items-center justify-center gap-2 rounded border border-gray-700 bg-gray-800 px-3 text-xs font-bold text-gray-200 hover:bg-gray-700"><Trash2 size={14} /> Reset timer</button>
              
              {/* Minute Controls - Grid Layout */}
              {liveTimer.isRunning && (
                <div className="grid grid-cols-6 gap-1">
                  <button
                    onClick={() => addTimeToLiveTimer(-10)}
                    className="bg-red-800 text-white px-2 py-2 rounded hover:bg-red-700 text-sm"
                  >
                    -10m
                  </button>
                  <button
                    onClick={() => addTimeToLiveTimer(-5)}
                    className="bg-red-600 text-white px-2 py-2 rounded hover:bg-red-500 text-sm"
                  >
                    -5m
                  </button>
                  <button
                    onClick={() => addTimeToLiveTimer(-1)}
                    className="bg-orange-500 text-white px-2 py-2 rounded hover:bg-orange-400 text-sm"
                  >
                    -1m
                  </button>
                  <button
                    onClick={() => addTimeToLiveTimer(1)}
                    className="bg-blue-500 text-white px-2 py-2 rounded hover:bg-blue-400 text-sm"
                  >
                    +1m
                  </button>
                  <button
                    onClick={() => addTimeToLiveTimer(5)}
                    className="bg-green-600 text-white px-2 py-2 rounded hover:bg-green-500 text-sm"
                  >
                    +5m
                  </button>
                  <button
                    onClick={() => addTimeToLiveTimer(10)}
                    className="bg-green-800 text-white px-2 py-2 rounded hover:bg-green-700 text-sm"
                  >
                    +10m
                  </button>
                </div>
              )}
              
              {/* Second Controls - Grid Layout */}
              {liveTimer.isRunning && (
                <div className="grid grid-cols-6 gap-1">
                  <button
                    onClick={() => addSecondsToLiveTimer(-10)}
                    className="bg-red-700 text-white px-2 py-2 rounded hover:bg-red-600 text-sm"
                  >
                    -10s
                  </button>
                  <button
                    onClick={() => addSecondsToLiveTimer(-5)}
                    className="bg-red-500 text-white px-2 py-2 rounded hover:bg-red-400 text-sm"
                  >
                    -5s
                  </button>
                  <button
                    onClick={() => addSecondsToLiveTimer(-1)}
                    className="bg-orange-500 text-white px-2 py-2 rounded hover:bg-orange-400 text-sm"
                  >
                    -1s
                  </button>
                  <button
                    onClick={() => addSecondsToLiveTimer(1)}
                    className="bg-blue-500 text-white px-2 py-2 rounded hover:bg-blue-400 text-sm"
                  >
                    +1s
                  </button>
                  <button
                    onClick={() => addSecondsToLiveTimer(5)}
                    className="bg-green-500 text-white px-2 py-2 rounded hover:bg-green-400 text-sm"
                  >
                    +5s
                  </button>
                  <button
                    onClick={() => addSecondsToLiveTimer(10)}
                    className="bg-green-700 text-white px-2 py-2 rounded hover:bg-green-600 text-sm"
                  >
                    +10s
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex gap-2">
                <button
                  onClick={handleCaseChange}
                  className={`px-3 py-2 rounded text-sm font-medium transition-colors ${
                    textCase === 'normal' ? 'bg-gray-600 text-white' :
                    textCase === 'uppercase' ? 'bg-blue-600 text-white' :
                    textCase === 'lowercase' ? 'bg-green-600 text-white' :
                    'bg-purple-600 text-white'
                  }`}
                  title={`Case: ${textCase}`}
                >
                  {textCase === 'normal' ? 'Aa' : textCase === 'uppercase' ? 'AA' : textCase === 'lowercase' ? 'aa' : 'Aa'}
                </button>
              <input
                type="text"
                placeholder="Alert message..."
                  className="flex-1 p-2 rounded bg-gray-800 text-white"
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
              />
              </div>
              <div className="flex space-x-2">
                <button
                  onClick={() => setShowAlert(true)}
                  className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-500"
                >
                  Show Alert
                </button>
                <button
                  onClick={() => {
                    setIsAlertFlashing(true);
                    setTimeout(() => setIsAlertFlashing(false), 2500);
                  }}
                  className="bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-500"
                >
                  Flash Alert
                </button>
                <button
                  onClick={() => {
                    setAlertMessage('');
                    setShowAlert(false);
                    setIsAlertFlashing(false);
                  }}
                  className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-500"
                >
                 Clear Alert
                </button>
              </div>
            </div>
          </div>
        </div>


        {/* Bottom Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-6">
          <div className="lg:col-span-2 bg-gray-800 p-4 rounded">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl text-white">Order of Program</h2>
              <div className="flex flex-wrap justify-end gap-2">
              <button
                  onClick={() => setShowAddProgramModal(true)}
                  className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-500 flex items-center space-x-2 transition-colors"
              >
                  <Plus size={16} />
                  <span>Add Program</span>
              </button>
                <button
                  onClick={() => setShowCategoryManager(true)}
                  className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-500 flex items-center space-x-2 transition-colors"
                >
                  <FolderPlus size={16} />
                  <span>Categories</span>
                </button>
                <button
                  onClick={() => setShowExportImportManager(true)}
                  className="bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-500 flex items-center space-x-2 transition-colors"
                >
                  <FileText size={16} />
                  <span>Export/Import</span>
                </button>
              </div>
            </div>
            <ProgramList
              programs={programs}
              categories={categories}
              onDelete={handleProgramDelete}
              onStart={startProgram}
              onNotify={(program) => {
                setShowNextProgram(program);
                setTimeout(() => {
                  setShowNextProgram(null);
                }, 5000);
              }}
              onEdit={handleProgramEdit}
              onReorder={reorderProgram}
              onReorderCategory={reorderCategory}
              onStartAutoRun={startAutoRun}
              onStopAutoRun={stopAutoRun}
              autoRunCategoryId={autoQueueCategoryId}
              currentProgramName={liveTimer.programName}
              isRunning={liveTimer.isRunning}
            />
          </div>

          {/* Timer History */}
          <div className="bg-gray-800 p-4 rounded">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl text-white">Timer History</h2>
                <button
                onClick={clearTimerHistory}
                className="bg-red-600 text-white px-3 py-1 rounded hover:bg-red-500 text-sm"
                disabled={timerHistory.length === 0}
              >
                Clear All
                </button>
            </div>
            
            <div className="max-h-96 overflow-y-auto space-y-2 custom-scrollbar">
              {timerHistory.length === 0 ? (
                <div className="text-gray-400 text-center py-8">
                  No timer history yet
                </div>
              ) : (
                timerHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="bg-gray-700 p-3 rounded-lg flex justify-between items-center"
                  >
                    <div>
                      <div className="text-white font-medium">{entry.programName}</div>
                      <div className="text-gray-400 text-sm">
                        {entry.duration} min • {new Date(entry.timestamp).toLocaleString()}
                      </div>
                    </div>
                  <button
                      onClick={() => runTimerFromHistory(entry)}
                      className="bg-green-600 text-white px-3 py-1 rounded hover:bg-green-500 text-sm"
                  >
                      Run Again
                  </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </>
    ) : activeTab === 'guide' ? (
          <div className="mx-auto w-full xl:max-w-[1600px] 2xl:max-w-[1900px]">
            <HowToGuide
              variant="page"
              updateStatus={appUpdate}
              appVersion={appVersion}
              onCheckForUpdates={checkForUpdates}
              onDownloadUpdate={downloadUpdate}
              onInstallUpdate={() => void window.electronAPI?.installAppUpdate?.()}
              onOpenUpdateRelease={() => void window.electronAPI?.openAppUpdateRelease?.()}
            />
          </div>
        ) : null}
        <div className={`h-full min-h-0 ${activeTab === 'cameras' ? 'block' : 'hidden'}`}>
          <RemoteCameraMixer
            projecting={Object.values(displayOutputState?.outputs||{}).some(o=>o.status==="live"&&(o.kind==="bible"||o.kind==="song"))}
            active={activeTab === 'cameras'}
            hasAudience={remoteClients>0||Object.values(displayOutputState?.outputs||{}).some(output=>output.status==='live'||output.status==='opening')}
            remoteAudienceCount={remoteClients}
            onUnreadChange={setUnreadCameraCount}
            onOpenDisplaySettings={() => setShowDisplaySettings(true)}
            scheduledVideoTargetLabel={scheduledVideoTarget?.label || 'No external Bible/Songs display'}
            scheduledVideoTargetError={scheduledVideoTargetError}
            onStartScheduledVideo={startScheduledVideo}
            onStopScheduledVideo={stopScheduledVideo}
          />
        </div>
      </div>


      {showRundown && <ServiceRundown programs={programs} onStart={async program => { if (localStorage.getItem('scheduledVideoPlayback')) throw new Error('Stop the scheduled video first.'); await clearProjectionContent(); startProgram(program); if (selectedTimerDisplay !== null) await openTimerOutputOn(selectedTimerDisplay); }} onBible={projectRundownBible} onSong={projectSongSlide} onReturn={async () => { if (localStorage.getItem('scheduledVideoPlayback')) throw new Error('Stop the scheduled video first.'); await clearProjectionContent(); if (selectedTimerDisplay !== null) await openTimerOutputOn(selectedTimerDisplay); }} onClose={() => setShowRundown(false)} />}
      {showDisplaySettings && (
          <DisplaySettings 
            onClose={() => setShowDisplaySettings(false)} 
            onClearCache={clearCacheAndRefresh}
            onTimeFormatChange={handleTimeFormatChange}
            displays={availableDisplays}
            timerDisplay={selectedTimerDisplay}
            bibleDisplay={selectedBibleDisplay}
            onTimerDisplayChange={changeTimerDisplay}
            onBibleDisplayChange={changeBibleDisplay}
            onRefreshDisplays={refreshProjectDisplays}
            projectionSettings={projectionSettings}
            onProjectionSettingsChange={updateProjectionSettings}
          />
      )}

      {contextHelpSection && (
        <HowToGuide
          variant="modal"
          initialSection={contextHelpSection}
          onClose={() => setContextHelpSection(null)}
          updateStatus={appUpdate}
          appVersion={appVersion}
          onCheckForUpdates={checkForUpdates}
          onDownloadUpdate={downloadUpdate}
          onInstallUpdate={() => void window.electronAPI?.installAppUpdate?.()}
          onOpenUpdateRelease={() => void window.electronAPI?.openAppUpdateRelease?.()}
        />
      )}

      {showCategoryManager && (
        <CategoryManager
          isOpen={showCategoryManager}
          onClose={() => setShowCategoryManager(false)}
          categories={categories}
          programs={programs}
          onAdd={addCategory}
          onUpdate={updateCategory}
          onDelete={deleteCategory}
        />
      )}

      {deleteConfirmation.isOpen && (
        <DeleteConfirmation
          isOpen={deleteConfirmation.isOpen}
          onClose={() => setDeleteConfirmation(prev => ({ ...prev, isOpen: false }))}
          onConfirm={confirmDelete}
          programName={deleteConfirmation.programName}
        />
      )}

      {showExportImportManager && (
        <ExportImportManager
          isOpen={showExportImportManager}
          onClose={() => setShowExportImportManager(false)}
          programs={programs}
          categories={categories}
          onImportPrograms={handleImportPrograms}
          onImportCategories={handleImportCategories}
        />
      )}


      {showRemoteModal && (
        <RemoteAccessModal
          onClose={() => setShowRemoteModal(false)}
          onStatusChange={(running, clients) => { setRemoteRunning(running); setRemoteClients(clients); }}
        />
      )}

      {showAddProgramModal && (
        <AddProgramModal
          isOpen={showAddProgramModal}
          onClose={() => setShowAddProgramModal(false)}
          onSave={addProgram}
          categories={categories}
          initialCategory={selectedCategory}
        />
      )}
      {['available', 'downloading', 'downloaded', 'error'].includes(appUpdate.status) && dismissedUpdateKey !== `${appUpdate.status}:${appUpdate.version || ''}` && (
        <section role="status" aria-live="polite" className="fixed bottom-5 left-5 z-[140] w-[min(26rem,calc(100vw-2.5rem))] border border-cyan-500/40 bg-gray-950 p-4 text-white shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase text-cyan-300">{appUpdate.status === 'error' ? 'Update check failed' : 'MediaGuy update'}</p>
              <p className="mt-1 text-base font-bold">
                {appUpdate.status === 'available' ? `Version ${appUpdate.version} is available` : appUpdate.status === 'downloading' ? 'Downloading update' : appUpdate.status === 'downloaded' ? `Version ${appUpdate.version} is ready` : appUpdate.message}
              </p>
            </div>
            <button type="button" onClick={() => setDismissedUpdateKey(`${appUpdate.status}:${appUpdate.version || ''}`)} aria-label="Dismiss update notice" className="grid h-8 w-8 shrink-0 place-items-center text-gray-400 hover:bg-gray-800 hover:text-white"><X size={16} /></button>
          </div>
          {appUpdate.status === 'available' && appUpdate.releaseNotes && <p className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-gray-300">{appUpdate.releaseNotes}</p>}
          {appUpdate.status === 'downloading' && <div className="mt-3 h-1.5 overflow-hidden bg-gray-800"><div className="h-full bg-cyan-400 transition-[width]" style={{ width: `${appUpdate.percent ?? 0}%` }} /></div>}
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-[11px] text-gray-500">Installed: {appVersion}{appUpdate.status === 'downloading' && appUpdate.percent !== undefined ? ` · ${appUpdate.percent}%` : ''}</span>
            {appUpdate.status === 'available' && appUpdate.installMode === 'manual' && <button type="button" onClick={() => void window.electronAPI?.openAppUpdateRelease?.()} className="min-h-10 bg-cyan-700 px-4 text-sm font-bold text-white hover:bg-cyan-600">Open release</button>}
            {appUpdate.status === 'available' && appUpdate.installMode !== 'manual' && <button type="button" onClick={downloadUpdate} className="min-h-10 bg-cyan-700 px-4 text-sm font-bold text-white hover:bg-cyan-600">Download update</button>}
            {appUpdate.status === 'downloaded' && <button type="button" onClick={() => void window.electronAPI?.installAppUpdate?.()} className="min-h-10 bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-600">Restart to install</button>}
            {appUpdate.status === 'error' && <button type="button" onClick={() => void window.electronAPI?.checkForAppUpdates?.().then(setAppUpdate)} className="min-h-10 border border-gray-600 px-4 text-sm font-semibold text-gray-200 hover:bg-gray-800">Try again</button>}
            {appUpdate.status === 'available' && <button type="button" onClick={() => setDismissedUpdateKey(`${appUpdate.status}:${appUpdate.version || ''}`)} className="min-h-10 px-2 text-sm text-gray-400 hover:text-white">Later</button>}
          </div>
        </section>
      )}
      {transcribeBibleSuggestion && (
        <section role="status" aria-live="polite" className="fixed bottom-5 right-5 z-[140] w-[min(24rem,calc(100vw-2.5rem))] border border-emerald-500/50 bg-gray-950 p-4 text-white shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase text-emerald-300">Scripture heard</p>
              <p className="mt-1 text-lg font-bold">I heard {transcribeBibleSuggestion.label}</p>
            </div>
            <button type="button" onClick={() => setTranscribeBibleSuggestion(null)} aria-label="Dismiss Scripture suggestion" className="flex h-8 w-8 items-center justify-center text-gray-400 hover:bg-gray-800 hover:text-white"><X size={16} /></button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-400">{autoProjectBible ? 'Auto-projecting' : 'Closing'} in {transcribeBibleSuggestion.countdown}s</span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => jumpToBibleSuggestion(transcribeBibleSuggestion, autoProjectBible)} className="bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-600">Jump to Bible</button>
              {autoProjectBible && <button type="button" onClick={() => setTranscribeBibleSuggestion(null)} className="border border-gray-600 px-3 py-2 text-sm font-semibold text-gray-200 hover:bg-gray-800">Cancel</button>}
            </div>
          </div>
        </section>
      )}
      <OutputStatusStrip
        state={displayOutputState}
        error={outputError}
        remoteRunning={remoteRunning}
        remoteConnected={remoteRunning && remoteClients > 0}
        onDismissError={() => {
          setOutputError('');
          setDisplayOutputState(current => current ? { ...current, lastError: null } : current);
        }}
      />
</div>
  );
}

export default App;

