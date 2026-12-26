import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Play, Settings2, Square, Trash2, X } from 'lucide-react';
import type { ScheduledVideoPlayback, ScheduledVideoPlan, ScheduledVideoStartResult } from './scheduledVideo';

const PLAN_KEY = 'scheduledVideoPlan';
const STATUS_KEY = 'scheduledVideoPlaybackStatus';
const LATE_START_TOLERANCE_MS = 5000;

type VideoSource = {
  id: string;
  type: 'video';
  name: string;
  items: Array<{ name: string; src: string }>;
  fit: 'cover' | 'contain' | 'fill' | 'boxed';
  muted: boolean;
  volume: number;
};

const formatLocalDateTime = (date: Date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
};

const isScheduledVideoPlan = (value: unknown): value is ScheduledVideoPlan => {
  if (typeof value !== 'object' || value === null) return false;
  const plan = value as Partial<ScheduledVideoPlan>;
  const validModes = ['takeover', 'background'];
  const validRepeatModes = ['once', 'repeat', 'segment'];
  const validStatuses = ['scheduled', 'playing', 'completed', 'missed', 'failed', 'cancelled'];
  const validFits = ['cover', 'contain', 'fill', 'boxed'];
  return typeof plan.id === 'string' && Boolean(plan.id) &&
    typeof plan.sourceId === 'string' && Boolean(plan.sourceId) &&
    typeof plan.itemIndex === 'number' && Number.isInteger(plan.itemIndex) && plan.itemIndex >= 0 &&
    typeof plan.sourceName === 'string' && typeof plan.itemName === 'string' &&
    typeof plan.startsAt === 'number' && Number.isFinite(plan.startsAt) &&
    typeof plan.mode === 'string' && validModes.includes(plan.mode) &&
    typeof plan.repeatMode === 'string' && validRepeatModes.includes(plan.repeatMode) &&
    typeof plan.segmentStartSeconds === 'number' && Number.isFinite(plan.segmentStartSeconds) && plan.segmentStartSeconds >= 0 &&
    (plan.segmentEndSeconds === null || (typeof plan.segmentEndSeconds === 'number' &&
      Number.isFinite(plan.segmentEndSeconds) && plan.segmentEndSeconds > plan.segmentStartSeconds)) &&
    (plan.stopAt === null || (typeof plan.stopAt === 'number' && Number.isFinite(plan.stopAt) && plan.stopAt > plan.startsAt)) &&
    typeof plan.durationSeconds === 'number' && Number.isFinite(plan.durationSeconds) && plan.durationSeconds > 0 &&
    typeof plan.muted === 'boolean' &&
    typeof plan.volume === 'number' && Number.isFinite(plan.volume) && plan.volume >= 0 && plan.volume <= 1 &&
    typeof plan.fit === 'string' && validFits.includes(plan.fit) &&
    typeof plan.status === 'string' && validStatuses.includes(plan.status) &&
    (plan.startedAt === undefined || (typeof plan.startedAt === 'number' && Number.isFinite(plan.startedAt))) &&
    (plan.error === undefined || typeof plan.error === 'string') &&
    (plan.repeatMode !== 'segment' || (plan.segmentStartSeconds < plan.durationSeconds &&
      (plan.segmentEndSeconds === null || plan.segmentEndSeconds <= plan.durationSeconds)));
};

const readStoredPlan = (): { plan: ScheduledVideoPlan | null; error: string } => {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return { plan: null, error: '' };
    const value: unknown = JSON.parse(raw);
    if (isScheduledVideoPlan(value)) return { plan: value, error: '' };
    return { plan: null, error: 'The saved video schedule is invalid and was not loaded.' };
  } catch (error) {
    console.error('Could not restore the scheduled video plan:', error);
    return { plan: null, error: 'The saved video schedule could not be read.' };
  }
};

const probeVideoDuration = (src: string) => new Promise<number>((resolve, reject) => {
  const video = document.createElement('video');
  video.preload = 'metadata';
  const timeout = window.setTimeout(() => {
    cleanup();
    reject(new Error('Timed out while checking the selected video.'));
  }, 15000);
  const cleanup = () => {
    window.clearTimeout(timeout);
    video.removeEventListener('loadedmetadata', loaded);
    video.removeEventListener('error', failed);
    video.removeAttribute('src');
    video.load();
  };
  const loaded = () => {
    const duration = video.duration;
    cleanup();
    if (Number.isFinite(duration) && duration > 0) resolve(duration);
    else reject(new Error('The selected video has no usable duration.'));
  };
  const failed = () => {
    cleanup();
    reject(new Error('The selected video file could not be opened.'));
  };
  video.addEventListener('loadedmetadata', loaded, { once: true });
  video.addEventListener('error', failed, { once: true });
  video.src = src;
  video.load();
});

export function ScheduledVideoScheduler({
  sources,
  targetLabel,
  targetError,
  onStart,
  onStop,
  isOpen,
  initialSelection,
  onClose,
  onOpen,
  onOpenDisplaySettings,
}: {
  sources: VideoSource[];
  targetLabel: string;
  targetError: string;
  onStart: (playback: ScheduledVideoPlayback) => ScheduledVideoStartResult | Promise<ScheduledVideoStartResult>;
  onStop: (playbackId: string) => void | Promise<void>;
  isOpen: boolean;
  initialSelection: string | null;
  onClose: () => void;
  onOpen: () => void;
  onOpenDisplaySettings: () => void;
}) {
  const [storedState] = useState(readStoredPlan);
  const [plan, setPlan] = useState<ScheduledVideoPlan | null>(storedState.plan);
  const [storageError, setStorageError] = useState(storedState.error);
  const [message, setMessage] = useState('');
  const [selectedAssetKey, setSelectedAssetKey] = useState('');
  const [startsAtInput, setStartsAtInput] = useState(() => formatLocalDateTime(new Date(Date.now() + 60000)));
  const [mode, setMode] = useState<ScheduledVideoPlayback['mode']>('takeover');
  const [repeatMode, setRepeatMode] = useState<ScheduledVideoPlayback['repeatMode']>('once');
  const [segmentStartInput, setSegmentStartInput] = useState('0');
  const [segmentEndInput, setSegmentEndInput] = useState('');
  const [stopAtInput, setStopAtInput] = useState('');
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isScheduling, setIsScheduling] = useState(false);
  const [showReplaceConfirmation, setShowReplaceConfirmation] = useState(false);
  const planRef = useRef(plan);
  const appliedSelectionRef = useRef<string | null>(null);
  const sourcesRef = useRef(sources);
  const onStartRef = useRef(onStart);
  const onStopRef = useRef(onStop);
  const activePlanIdRef = useRef<string | null>(null);
  const startingPlanIdRef = useRef<string | null>(null);
  const stoppingPlanIdRef = useRef<string | null>(null);

  planRef.current = plan;
  sourcesRef.current = sources;
  onStartRef.current = onStart;
  onStopRef.current = onStop;

  const videoOptions = sources.flatMap((source, sourceIndex) => source.items.map((item, itemIndex) => ({
    key: JSON.stringify([source.id, itemIndex]),
    source,
    sourceIndex,
    item,
    itemIndex,
  })));
  const selectedVideo = videoOptions.find(option => option.key === selectedAssetKey);

  useEffect(() => {
    if (selectedAssetKey && videoOptions.some(option => option.key === selectedAssetKey)) return;
    const firstOption = videoOptions[0];
    setSelectedAssetKey(firstOption?.key || '');
    if (firstOption) {
      setMuted(firstOption.source.muted);
      setVolume(firstOption.source.volume);
    }
  }, [selectedAssetKey, videoOptions]);

  useEffect(() => {
    if (!isOpen) {
      appliedSelectionRef.current = null;
      return;
    }
    const selection = initialSelection || '';
    if (appliedSelectionRef.current === selection) return;
    appliedSelectionRef.current = selection;
    setMessage('');
    setShowReplaceConfirmation(false);
    const option = videoOptions.find(item => item.key === selection);
    if (option) {
      setSelectedAssetKey(selection);
      setMuted(option.source.muted);
      setVolume(option.source.volume);
    }
  }, [initialSelection, isOpen, videoOptions]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (showReplaceConfirmation) setShowReplaceConfirmation(false);
      else onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, onClose, showReplaceConfirmation]);

  useEffect(() => {
    try {
      if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
      else localStorage.removeItem(PLAN_KEY);
      setStorageError('');
    } catch (error) {
      console.error('Could not save the scheduled video plan:', error);
      setStorageError('The schedule is active in memory but could not be saved for restart recovery.');
    }
  }, [plan]);

  useEffect(() => {
    const updatePlan = (next: ScheduledVideoPlan | null) => {
      planRef.current = next;
      setPlan(next);
    };
    const setPlaybackStopped = async (current: ScheduledVideoPlan, status: 'completed' | 'cancelled') => {
      if (stoppingPlanIdRef.current === current.id) return;
      stoppingPlanIdRef.current = current.id;
      let stopError: string | null = null;
      if (activePlanIdRef.current === current.id) {
        try {
          await onStopRef.current(current.id);
        } catch (error) {
          console.error('Could not restore the output after scheduled video playback:', error);
          stopError = error instanceof Error ? error.message : 'Could not restore the previous output.';
        }
      }
      activePlanIdRef.current = null;
      updatePlan(stopError
        ? { ...current, status: 'failed', error: `Playback stopped, but the previous output could not be restored: ${stopError}` }
        : { ...current, status, error: undefined });
      stoppingPlanIdRef.current = null;
    };
    const buildPlayback = (current: ScheduledVideoPlan): ScheduledVideoPlayback | null => {
      const source = sourcesRef.current.find(item => item.id === current.sourceId);
      const item = source?.items[current.itemIndex];
      if (!item) {
        updatePlan({ ...current, status: 'failed', error: 'The selected video is no longer available. Re-add it and create a new schedule.' });
        return null;
      }
      return {
        id: current.id,
        name: current.itemName,
        src: item.src,
        mode: current.mode,
        repeatMode: current.repeatMode,
        startedAt: current.startedAt || current.startsAt,
        stopAt: current.stopAt,
        durationSeconds: current.durationSeconds,
        segmentStartSeconds: current.segmentStartSeconds,
        segmentEndSeconds: current.segmentEndSeconds,
        muted: current.muted,
        volume: current.volume,
        fit: current.fit,
      };
    };
    const startPlayback = async (current: ScheduledVideoPlan) => {
      if (startingPlanIdRef.current === current.id || stoppingPlanIdRef.current === current.id) return;
      startingPlanIdRef.current = current.id;
      const playback = buildPlayback(current);
      if (!playback) {
        startingPlanIdRef.current = null;
        return;
      }
      try {
        const result = await onStartRef.current(playback);
        if (!result.ok) {
          if (planRef.current?.id === current.id) updatePlan({ ...current, status: 'failed', error: result.message });
          activePlanIdRef.current = null;
          return;
        }
        const latest = planRef.current;
        if (!latest || latest.id !== current.id ||
          (latest.status !== 'scheduled' && latest.status !== 'playing') ||
          stoppingPlanIdRef.current === current.id) {
          await onStopRef.current(current.id);
          return;
        }
        activePlanIdRef.current = current.id;
        updatePlan({ ...latest, status: 'playing', startedAt: playback.startedAt, error: undefined });
        setMessage('');
      } catch (error) {
        console.error('Could not start the scheduled video:', error);
        if (planRef.current?.id === current.id &&
          (planRef.current.status === 'scheduled' || planRef.current.status === 'playing')) {
          updatePlan({ ...current, status: 'failed', error: error instanceof Error ? error.message : 'Could not open the scheduled video output.' });
        }
        activePlanIdRef.current = null;
      } finally {
        if (startingPlanIdRef.current === current.id) startingPlanIdRef.current = null;
      }
    };
    const tick = () => {
      const current = planRef.current;
      if (!current) return;
      const now = Date.now();
      if (current.status === 'playing') {
        if ((current.stopAt !== null && now >= current.stopAt) ||
          (current.repeatMode === 'once' && now >= (current.startedAt || current.startsAt) + current.durationSeconds * 1000)) {
          void setPlaybackStopped(current, 'completed');
        } else if (activePlanIdRef.current !== current.id) {
          void startPlayback(current);
        }
        return;
      }
      if (current.status !== 'scheduled' || now < current.startsAt) return;
      if (now - current.startsAt > LATE_START_TOLERANCE_MS || (current.stopAt !== null && now >= current.stopAt)) {
        updatePlan({ ...current, status: 'missed', error: 'MediaGuy was not ready at the scheduled time. The video was not started late.' });
        return;
      }
      void startPlayback(current);
    };
    const handlePlaybackStatus = (event: StorageEvent) => {
      if (event.key !== STATUS_KEY || !event.newValue) return;
      try {
        const status = JSON.parse(event.newValue) as { id?: unknown; status?: unknown; message?: unknown };
        const current = planRef.current;
        if (!current || current.status !== 'playing' || status.id !== current.id) return;
        if (status.status === 'completed') void setPlaybackStopped(current, 'completed');
        else if (status.status === 'failed') {
          if (stoppingPlanIdRef.current === current.id) return;
          stoppingPlanIdRef.current = current.id;
          void (async () => {
            let restoreError = '';
            if (activePlanIdRef.current === current.id) {
              try {
                await onStopRef.current(current.id);
              } catch (error) {
                console.error('Could not restore the output after scheduled video playback failed:', error);
                restoreError = error instanceof Error ? error.message : 'Could not restore the previous output.';
              }
            }
            activePlanIdRef.current = null;
            updatePlan({
              ...current,
              status: 'failed',
              error: `${typeof status.message === 'string' ? status.message : 'The scheduled video could not be played.'}${restoreError ? ` Timer restoration failed: ${restoreError}` : ''}`,
            });
            stoppingPlanIdRef.current = null;
          })();
        }
      } catch (error) {
        console.error('Could not read scheduled video playback status:', error);
      }
    };
    const interval = window.setInterval(tick, 200);
    window.addEventListener('storage', handlePlaybackStatus);
    tick();
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('storage', handlePlaybackStatus);
    };
  }, []);

  const scheduleVideo = async (replaceExisting = false) => {
    setMessage('');
    setShowReplaceConfirmation(false);
    if (targetError) {
      setMessage(targetError);
      return;
    }
    if (!selectedVideo) {
      setMessage('Add a video in Background sources, then select it here.');
      return;
    }
    const startsAt = new Date(startsAtInput).getTime();
    if (!Number.isFinite(startsAt) || startsAt <= Date.now()) {
      setMessage('Choose a future local date and time.');
      return;
    }
    const stopAt = repeatMode !== 'once' && stopAtInput ? new Date(stopAtInput).getTime() : null;
    if (stopAt !== null && (!Number.isFinite(stopAt) || stopAt <= startsAt)) {
      setMessage('The stop time must be after the start time.');
      return;
    }
    const segmentStartSeconds = Number(segmentStartInput);
    const segmentEndSeconds = segmentEndInput.trim() ? Number(segmentEndInput) : null;
    if (repeatMode === 'segment' && (!Number.isFinite(segmentStartSeconds) || segmentStartSeconds < 0 ||
      (segmentEndSeconds !== null && (!Number.isFinite(segmentEndSeconds) || segmentEndSeconds <= segmentStartSeconds)))) {
      setMessage('Enter a valid loop range. Leave the end blank to loop to the video end.');
      return;
    }
    if (plan && ['scheduled', 'playing'].includes(plan.status) && !replaceExisting) {
      setShowReplaceConfirmation(true);
      return;
    }

    setIsScheduling(true);
    try {
      const durationSeconds = await probeVideoDuration(selectedVideo.item.src);
      if (repeatMode === 'segment' &&
        (segmentStartSeconds >= durationSeconds || (segmentEndSeconds !== null && segmentEndSeconds > durationSeconds))) {
        throw new Error('The loop range must fit within the selected video duration.');
      }
      if (plan?.status === 'playing') await onStopRef.current(plan.id);
      activePlanIdRef.current = null;
      const nextPlan: ScheduledVideoPlan = {
        id: globalThis.crypto?.randomUUID?.() || `video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        sourceId: selectedVideo.source.id,
        itemIndex: selectedVideo.itemIndex,
        sourceName: selectedVideo.source.name,
        itemName: selectedVideo.item.name,
        startsAt,
        mode,
        repeatMode,
        segmentStartSeconds,
        segmentEndSeconds,
        stopAt,
        durationSeconds,
        muted,
        volume,
        fit: selectedVideo.source.fit,
        status: 'scheduled',
      };
      setPlan(nextPlan);
      planRef.current = nextPlan;
      setMessage('Video schedule saved. Keep MediaGuy running and the selected output connected.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not validate the selected video.');
    } finally {
      setIsScheduling(false);
    }
  };

  const cancelPlan = async () => {
    const current = planRef.current;
    activePlanIdRef.current = null;
    let next: ScheduledVideoPlan | null = current ? { ...current, status: 'cancelled', error: undefined } : null;
    if (current?.status === 'playing') {
      try {
        await onStopRef.current(current.id);
      } catch (error) {
        console.error('Could not restore the output after stopping the scheduled video:', error);
        if (next) next = { ...next, status: 'failed', error: error instanceof Error ? error.message : 'Could not restore the previous output.' };
      }
    }
    planRef.current = next;
    setPlan(next);
    setMessage('');
  };

  const clearPlan = () => {
    activePlanIdRef.current = null;
    planRef.current = null;
    setPlan(null);
    setMessage('');
  };

  const activePlan = plan && (plan.status === 'scheduled' || plan.status === 'playing');
  const planStatusLabel = !plan ? '' :
    plan.status === 'scheduled' ? 'SCHEDULED' :
    plan.status === 'playing' ? 'PLAYING NOW' :
    plan.status === 'completed' ? 'COMPLETED' :
    plan.status === 'missed' ? 'MISSED' :
    plan.status === 'failed' ? 'FAILED' :
    'CANCELLED';
  const planStatusTone = !plan ? '' :
    plan.status === 'failed' || plan.status === 'missed' ? 'border-rose-800 bg-rose-950/50 text-rose-200' :
    plan.status === 'playing' ? 'border-emerald-700 bg-emerald-950/50 text-emerald-200' :
    plan.status === 'scheduled' ? 'border-amber-700 bg-amber-950/50 text-amber-200' :
    'border-slate-700 bg-slate-900 text-slate-300';
  const repeatSummary = !plan ? '' :
    plan.repeatMode === 'once' ? 'Play once, then restore output' :
    plan.repeatMode === 'repeat' ? 'Repeat the full video' :
    `Play once, then loop ${plan.segmentStartSeconds}s–${plan.segmentEndSeconds ?? 'video end'}`;

  return (
    <>
      {plan && <div role={plan.status === 'failed' || plan.status === 'missed' ? 'alert' : 'status'} className={`mb-3 flex flex-wrap items-center gap-2 border px-3 py-2 ${planStatusTone}`}>
        <span className="shrink-0 border px-2 py-1 text-[10px] font-bold tracking-wide">{planStatusLabel}</span>
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-white" title={plan.itemName}>{plan.itemName}</span>
        <span className="text-[10px] text-slate-300">{plan.status === 'playing' ? 'Started' : 'Starts'} {new Date(plan.startedAt || plan.startsAt).toLocaleString()}</span>
        <button type="button" onClick={onOpen} className="min-h-8 border border-slate-600 px-2 text-[10px] font-bold text-slate-200 hover:bg-slate-800">Manage cue</button>
        {activePlan
          ? <button type="button" onClick={() => void cancelPlan()} className="inline-flex min-h-8 items-center gap-1 border border-rose-800 px-2 text-[10px] font-bold text-rose-200 hover:bg-rose-950"><Square size={11} />Cancel</button>
          : <button type="button" onClick={clearPlan} aria-label="Clear scheduled video status" title="Clear status" className="grid h-8 w-8 place-items-center border border-slate-700 text-slate-300 hover:bg-slate-800"><Trash2 size={12} /></button>}
        {plan.error && <p className="basis-full text-[10px] text-rose-200">{plan.error}</p>}
      </div>}

      {isOpen && <div className="fixed inset-0 z-[160] grid place-items-center overflow-y-auto bg-black/75 p-3 sm:p-6" role="presentation" onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}>
        <section role="dialog" aria-modal="true" aria-labelledby="scheduled-video-title" className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto border border-slate-700 bg-slate-950 text-white shadow-2xl">
          <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-800 bg-slate-950 px-4 py-3 sm:px-5">
            <CalendarClock className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0 flex-1">
              <h2 id="scheduled-video-title" className="text-base font-bold">Schedule video cue</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">Choose when this clip should start and what it should replace.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close schedule dialog" className="grid h-9 w-9 shrink-0 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white"><X size={17} /></button>
          </header>

          <div className="space-y-4 p-4 sm:p-5">
            {plan ? (
              <div className={`flex flex-wrap items-start gap-3 border p-3 ${planStatusTone}`}>
                <span className="shrink-0 border px-2 py-1 text-[10px] font-bold">{planStatusLabel}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-bold text-white" title={plan.itemName}>{plan.itemName}</p>
                  <p className="mt-1 text-[11px] text-slate-300">Existing cue · {new Date(plan.startsAt).toLocaleString()} (local)</p>
                  <p className="mt-1 text-[11px] text-slate-400">{plan.sourceName} · {plan.mode === 'takeover' ? 'Take over Bible/Song content' : 'Background only'} · {repeatSummary}</p>
                  {plan.error && <p className="mt-1 text-[11px] text-rose-200">{plan.error}</p>}
                </div>
              </div>
            ) : (
              <div role="status" className="flex flex-wrap items-center gap-2 border border-slate-700 bg-slate-900/60 px-3 py-2">
                <span className="shrink-0 border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] font-bold text-slate-300">NOT SCHEDULED</span>
                <span className="text-[11px] text-slate-400">This video has not been scheduled yet.</span>
              </div>
            )}

            {targetError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 border border-rose-800/80 bg-rose-950/40 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-rose-200">Cannot schedule to this output</p>
                  <p className="mt-1 text-[11px] text-rose-100/90">{targetError}</p>
                </div>
                <button type="button" onClick={onOpenDisplaySettings} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 border border-rose-700 px-3 text-xs font-bold text-rose-100 hover:bg-rose-900/70"><Settings2 size={13} />Display settings</button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">Output: <span className="font-semibold text-slate-200">{targetLabel}</span> · If Timer is on this display, it is temporarily replaced and restored after playback.</p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-300 sm:col-span-2">Video clip
                <select value={selectedAssetKey} onChange={event => {
                  setSelectedAssetKey(event.target.value);
                  const option = videoOptions.find(item => item.key === event.target.value);
                  if (option) {
                    setMuted(option.source.muted);
                    setVolume(option.source.volume);
                  }
                }} disabled={videoOptions.length === 0} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                  {videoOptions.length === 0 && <option value="">No videos added</option>}
                  {videoOptions.map(option => <option key={option.key} value={option.key}>
                    {option.item.name} · {option.source.items.length > 1
                      ? `${option.source.name} (${option.itemIndex + 1}/${option.source.items.length})`
                      : `Source ${option.sourceIndex + 1}`}
                  </option>)}
                </select>
                {selectedVideo && <span className="mt-1.5 block break-all border border-slate-800 bg-slate-900/60 px-3 py-2 text-xs text-slate-200" title={selectedVideo.item.name}>
                  Selected: <strong>{selectedVideo.item.name}</strong>
                  <span className="mt-1 block text-[10px] font-normal text-slate-500">{selectedVideo.source.name} · Clip {selectedVideo.itemIndex + 1} of {selectedVideo.source.items.length}</span>
                </span>}
              </label>

              <label className="text-xs font-semibold text-slate-300">Start at (local time)
                <input type="datetime-local" value={startsAtInput} onChange={event => setStartsAtInput(event.target.value)} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
              </label>
              <label className="text-xs font-semibold text-slate-300">Playback
                <select value={mode} onChange={event => setMode(event.target.value as ScheduledVideoPlayback['mode'])} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                  <option value="takeover">Take over Bible/Song content</option>
                  <option value="background">Replace background only</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-300">After first play
                <select value={repeatMode} onChange={event => setRepeatMode(event.target.value as ScheduledVideoPlayback['repeatMode'])} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white">
                  <option value="once">Stop and restore output</option>
                  <option value="repeat">Repeat the whole video</option>
                  <option value="segment">Loop a segment after the full video</option>
                </select>
              </label>
              {repeatMode === 'segment' && <>
                <label className="text-xs font-semibold text-slate-300">Loop from (seconds)
                  <input type="number" min="0" step="0.1" value={segmentStartInput} onChange={event => setSegmentStartInput(event.target.value)} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
                </label>
                <label className="text-xs font-semibold text-slate-300">Loop to (seconds; blank = video end)
                  <input type="number" min="0" step="0.1" value={segmentEndInput} onChange={event => setSegmentEndInput(event.target.value)} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
                </label>
              </>}
              {repeatMode !== 'once' && <label className="text-xs font-semibold text-slate-300">Stop repeating at (optional)
                <input type="datetime-local" value={stopAtInput} onChange={event => setStopAtInput(event.target.value)} className="mt-1.5 min-h-10 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white" />
              </label>}
              <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
                <label className="inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-slate-300"><input type="checkbox" checked={muted} onChange={event => setMuted(event.target.checked)} className="accent-amber-500" />Mute scheduled video</label>
                {!muted && <label className="min-w-40 flex-1 text-xs font-semibold text-slate-300">Volume
                  <input type="range" min="0" max="1" step="0.05" value={volume} onChange={event => setVolume(Number(event.target.value))} className="mt-1 block w-full accent-amber-500" />
                </label>}
              </div>
            </div>

            {repeatMode === 'segment' && <p className="text-[10px] text-slate-500">The video plays from the beginning once, then repeats the selected range until the stop time or manual stop.</p>}
            {storageError && <p role="alert" className="text-xs text-rose-300">{storageError}</p>}
            {message && <p role="status" className="border-l-2 border-amber-500 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">{message}</p>}

            {showReplaceConfirmation && (
              <div role="alertdialog" aria-labelledby="replace-cue-title" className="border border-amber-700 bg-amber-950/50 p-3">
                <p id="replace-cue-title" className="text-sm font-bold text-amber-100">Replace the current video cue?</p>
                <p className="mt-1 text-xs text-slate-300">The existing {plan?.status === 'playing' ? 'playing' : 'scheduled'} cue for <strong>{plan?.itemName}</strong> will be replaced by <strong>{selectedVideo?.item.name}</strong>.</p>
                <div className="mt-3 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowReplaceConfirmation(false)} className="min-h-9 border border-slate-600 px-3 text-xs font-semibold text-slate-300 hover:bg-slate-800">Keep current cue</button>
                  <button type="button" onClick={() => void scheduleVideo(true)} disabled={isScheduling} className="min-h-9 bg-amber-700 px-3 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-40">{isScheduling ? 'Checking video…' : 'Replace cue'}</button>
                </div>
              </div>
            )}

            <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
              <button type="button" onClick={onClose} className="min-h-10 border border-slate-700 px-4 text-xs font-semibold text-slate-300 hover:bg-slate-800">Close</button>
              <button type="button" onClick={() => void scheduleVideo()} disabled={isScheduling || !videoOptions.length || Boolean(targetError) || showReplaceConfirmation} className="inline-flex min-h-10 items-center gap-2 bg-amber-700 px-4 text-xs font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40">
                <Play className="h-3.5 w-3.5" />{isScheduling ? 'Checking video…' : activePlan ? 'Replace scheduled cue' : 'Schedule video'}
              </button>
            </footer>
          </div>
        </section>
      </div>}
    </>
  );
}
