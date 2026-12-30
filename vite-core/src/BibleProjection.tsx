import { NewsTickerOverlay } from './components/NewsTickerOverlay';
import { BrandingOverlay } from './components/BrandingOverlay';
import { isTransparentProgram, LiveProgramBackground } from './components/LiveProgramBackground';
import { LiveCaptionOverlay } from './components/LiveCaptionOverlay';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SongSlide, Verse } from './components/BibleSongsTab';
import { ProjectionSurface } from './components/ProjectionSurface';
import { useOutputProjectionSettings } from './components/projectionSettings';
import { useRemoteState } from './remote/useRemoteState';
import { RemoteCameraVideo } from './remote/RemoteCameraVideo';
import type { ProjectionSettings } from './components/projectionSettings';
import { ScheduledVideoPlayer } from './components/ScheduledVideoPlayer';
import type { ScheduledVideoPlayback } from './components/scheduledVideo';
import { DisplayLaunchSplash } from './components/DisplayLaunchSplash';
import { useDisplayLaunchSplash } from './components/useDisplayLaunchSplash';
import { clearProjectionContent, hasProjectionContent, PROJECTION_CLEAR_SIGNAL_KEY } from './components/projectionState.js';

interface ProjectionData {
  verses: Verse[];
  songTitle?: string;
  songText?: string;
  songStyle?: SongSlide;
  theme: string;
  referenceOnly?: boolean;
  description?: string;
  translationName?: string;
  themeOverride?: Partial<ProjectionSettings> | null;
  projectionSettings?: Partial<ProjectionSettings> | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const readScheduledVideo = (value: string | null): ScheduledVideoPlayback | null => {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed) || typeof parsed.id !== 'string' || !parsed.id ||
      typeof parsed.name !== 'string' || typeof parsed.src !== 'string' || !parsed.src ||
      typeof parsed.startedAt !== 'number' || !Number.isFinite(parsed.startedAt) ||
      typeof parsed.durationSeconds !== 'number' || !Number.isFinite(parsed.durationSeconds) || parsed.durationSeconds <= 0 ||
      typeof parsed.segmentStartSeconds !== 'number' || !Number.isFinite(parsed.segmentStartSeconds) || parsed.segmentStartSeconds < 0 ||
      (parsed.stopAt !== null && (typeof parsed.stopAt !== 'number' || !Number.isFinite(parsed.stopAt) || parsed.stopAt <= parsed.startedAt)) ||
      (parsed.segmentEndSeconds !== null && (typeof parsed.segmentEndSeconds !== 'number' || !Number.isFinite(parsed.segmentEndSeconds) || parsed.segmentEndSeconds <= parsed.segmentStartSeconds)) ||
      typeof parsed.muted !== 'boolean' || typeof parsed.volume !== 'number' || !Number.isFinite(parsed.volume) || parsed.volume < 0 || parsed.volume > 1 ||
      (parsed.mode !== 'takeover' && parsed.mode !== 'background') ||
      (parsed.repeatMode !== 'once' && parsed.repeatMode !== 'repeat' && parsed.repeatMode !== 'segment') ||
      (parsed.fit !== 'cover' && parsed.fit !== 'contain' && parsed.fit !== 'fill' && parsed.fit !== 'boxed') ||
      (parsed.repeatMode === 'segment' && (parsed.segmentStartSeconds >= parsed.durationSeconds ||
        (parsed.segmentEndSeconds !== null && parsed.segmentEndSeconds > parsed.durationSeconds)))) {
      console.error('Invalid scheduled video playback data.');
      return null;
    }
    return {
      id: parsed.id,
      name: parsed.name,
      src: parsed.src,
      mode: parsed.mode,
      repeatMode: parsed.repeatMode,
      startedAt: parsed.startedAt,
      stopAt: parsed.stopAt,
      durationSeconds: parsed.durationSeconds,
      segmentStartSeconds: parsed.segmentStartSeconds,
      segmentEndSeconds: parsed.segmentEndSeconds,
      muted: parsed.muted,
      volume: parsed.volume,
      fit: parsed.fit,
    };
  } catch (error) {
    console.error('Could not load scheduled video playback data:', error);
    return null;
  }
};

const loadSavedSongThemeOverride = (title: string): Partial<ProjectionSettings> | undefined => {
  try {
    const savedSongs: unknown = JSON.parse(localStorage.getItem('bibleSongsLibrary') || '[]');
    if (!Array.isArray(savedSongs)) return undefined;
    const song = savedSongs.find((item): item is Record<string, unknown> => isRecord(item) && item.title === title);
    return isRecord(song?.themeOverride) ? song.themeOverride as Partial<ProjectionSettings> : undefined;
  } catch (error) {
    console.error('Could not restore the saved song theme:', error);
    return undefined;
  }
};

type BibleProps = { suppressLaunchSplash?: boolean; embedded?: boolean; onThemeOverride?: (value: Partial<ProjectionSettings> | null) => void; onTextVisible?: (visible:boolean)=>void; onScheduledChange?: (value: boolean) => void; connection?: ReturnType<typeof useRemoteState> };
export default function BibleProjection(props: BibleProps) {
  return props.connection ? <BibleContent {...props} remote={props.connection} /> : <StandaloneBible {...props} />;
}
function StandaloneBible(props: BibleProps) {
  const remote = useRemoteState();
  return <BibleContent {...props} remote={remote} />;
}
function BibleContent({ suppressLaunchSplash = false, embedded = false, onThemeOverride, onScheduledChange, onTextVisible, remote }: BibleProps & {remote: ReturnType<typeof useRemoteState>}) {
  const [data, setData] = useState<ProjectionData | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;
  const showLaunchSplash = useDisplayLaunchSplash(suppressLaunchSplash || isTransparentProgram(remote));
  const settings = useOutputProjectionSettings('bible');
  const [scheduledVideo, setScheduledVideo] = useState(() => readScheduledVideo(localStorage.getItem('scheduledVideoPlayback')));
  const [finishedScheduleId, setFinishedScheduleId] = useState('');

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'scheduledVideoPlayback') setScheduledVideo(readScheduledVideo(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const loadProjection = (stored: string | null) => {
      if (!stored) {
        dataRef.current = null;
        setData(null);
        return;
      }
      try {
        const projection = JSON.parse(stored) as ProjectionData;
        if (projection.projectionSettings && !projection.themeOverride) {
          const legacySettings = projection.projectionSettings;
          const isFullStyleSnapshot = 'fontFamily' in legacySettings && 'fontScale' in legacySettings && 'position' in legacySettings;
          projection.themeOverride = isFullStyleSnapshot
            ? projection.songTitle ? loadSavedSongThemeOverride(projection.songTitle) : undefined
            : legacySettings;
          delete projection.projectionSettings;
        }
        dataRef.current = projection;
        setData(projection);
      } catch {
        console.error('invalid projection data');
      }
    };
    loadProjection(localStorage.getItem('bibleProjectionData'));
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'bibleProjectionData') loadProjection(event.newValue);
    };
    let active = true;
    let updated = false;
    const off = window.electronAPI?.onProjectionScene?.(scene => { updated = true; loadProjection(scene ? JSON.stringify(scene) : null); });
    void window.electronAPI?.getProjectionScene?.().then(scene => { if (active && !updated && scene) loadProjection(JSON.stringify(scene)); });
    window.addEventListener('storage', onStorage);
    return () => { active = false; off?.(); window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const clearedState = dataRef.current ? clearProjectionContent(dataRef.current) : null;
        dataRef.current = clearedState;
        setData(clearedState);
        const stored = localStorage.getItem('bibleProjectionData');
        if (stored) {
          try {
            const projection = JSON.parse(stored) as ProjectionData;
            const cleared = clearProjectionContent(projection);
            dataRef.current = cleared;
            setData(cleared);
            localStorage.setItem('bibleProjectionData', JSON.stringify(cleared));
          } catch { /* ignore invalid projection data */ }
        }
        if (!scheduledVideo) {
          const closeProjection = window.electronAPI?.closeBibleProjection;
          if (closeProjection) {
            void closeProjection().catch(error => {
              console.error('Could not close the Bible/Songs projection:', error);
            });
          }
        }
        try {
          localStorage.setItem(PROJECTION_CLEAR_SIGNAL_KEY, `${Date.now()}-${Math.random()}`);
        } catch (error) {
          console.error('Could not notify the operator that the projection was cleared:', error);
        }
        return;
      }
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        if (!hasProjectionContent(dataRef.current)) return;
        window.electronAPI?.navigateBibleProjection?.(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
        return;
      }
      // Forward alphanumeric keys and Backspace to the control window so the
      // quick-lookup modal can be opened/operated while the projection is active.
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if ((e.key.length === 1 && /^[a-z0-9]$/i.test(e.key)) || e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          window.electronAPI?.typeBibleProjectionKey?.(e.key);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scheduledVideo]);

  useLayoutEffect(() => {
    onThemeOverride?.(data?.themeOverride || null);
    return () => onThemeOverride?.(null);
  }, [data?.themeOverride, onThemeOverride]);

  const activeScheduledVideo = scheduledVideo?.id === finishedScheduleId ? null : scheduledVideo;
  const textVisible = Boolean(hasProjectionContent(data));
  useLayoutEffect(() => {
    onTextVisible?.(textVisible);
    return () => onTextVisible?.(false);
  }, [textVisible, onTextVisible]);
  useLayoutEffect(() => { onScheduledChange?.(Boolean(activeScheduledVideo)); return () => onScheduledChange?.(false); }, [activeScheduledVideo, onScheduledChange]);
  const finishScheduledVideo = (id: string) => setFinishedScheduleId(id);
  const effectiveSettings = { ...settings, ...(data?.themeOverride || {}) };
  return (
    <div className="fixed inset-0 overflow-hidden z-10" data-projection-alpha={isTransparentProgram(remote)} style={{backgroundColor:embedded||isTransparentProgram(remote)?"transparent":"black"}}>
      {!embedded && (!showLaunchSplash && !activeScheduledVideo) && <LiveProgramBackground textVisible={textVisible} settings={effectiveSettings} connection={remote} />}
      <div className="absolute inset-0">{!embedded && <LiveCaptionOverlay caption={textVisible ? undefined : remote.state.caption} />}
      {!embedded && !showLaunchSplash && <NewsTickerOverlay ticker={remote.state.newsTicker} captionActive={!(textVisible) && remote.state.caption?.enabled}/>}
      {activeScheduledVideo?.mode === 'background' && <><ScheduledVideoPlayer schedule={activeScheduledVideo} className="z-0" onFinish={() => finishScheduledVideo(activeScheduledVideo.id)} /><RemoteCameraVideo conn={remote} enabled programVisible={false} className="absolute inset-0 z-10 h-full w-full" /></>}
      {data && <><ProjectionSurface live hideBackground settings={effectiveSettings} verses={data.verses} songText={data.songText} songStyle={data.songStyle} referenceOnly={data.referenceOnly} translationName={data.translationName} className="h-full w-full z-10" />
      {data.description && <div className="absolute left-0 right-0 top-[5%] z-10 text-center text-[3cqh] font-semibold" style={{ color: effectiveSettings.textColor }}>{data.description}</div>}</>}
      {activeScheduledVideo?.mode === 'takeover' && <ScheduledVideoPlayer schedule={activeScheduledVideo} className="z-20" onFinish={() => finishScheduledVideo(activeScheduledVideo.id)} />}
      {!embedded && <BrandingOverlay />}
      {showLaunchSplash && <DisplayLaunchSplash />}</div>
    </div>
  );
}
