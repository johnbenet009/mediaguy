import { useEffect, useState } from 'react';
import type { SongSlide, Verse } from './components/BibleSongsTab';
import { ProjectionSurface } from './components/ProjectionSurface';
import { useProjectionSettings } from './components/projectionSettings';
import { useRemoteState } from './remote/useRemoteState';
import { RemoteCameraVideo } from './remote/RemoteCameraVideo';
import type { ProjectionSettings } from './components/projectionSettings';
import { DisplayLaunchSplash } from './components/DisplayLaunchSplash';
import { useDisplayLaunchSplash } from './components/useDisplayLaunchSplash';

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

export default function BibleProjection() {
  const [data, setData] = useState<ProjectionData | null>(null);
  const showLaunchSplash = useDisplayLaunchSplash();
  const [settings] = useProjectionSettings();
  const remote = useRemoteState();

  useEffect(() => {
    const loadProjection = (stored: string | null) => {
      if (!stored) return;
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
        setData(projection);
      } catch {
        console.error('invalid projection data');
      }
    };
    loadProjection(localStorage.getItem('bibleProjectionData'));
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'bibleProjectionData') loadProjection(event.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setData(previous => previous ? { ...previous, verses: [], referenceOnly: false, description: '' } : previous);
        const stored = localStorage.getItem('bibleProjectionData');
        if (stored) {
          try {
            const projection = JSON.parse(stored);
            localStorage.setItem('bibleProjectionData', JSON.stringify({ ...projection, verses: [], referenceOnly: false, description: '' }));
          } catch { /* ignore invalid projection data */ }
        }
        return;
      }
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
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
  }, []);

  if (showLaunchSplash) return <DisplayLaunchSplash />;

  if (!data) {
    return (
      <div className="fixed inset-0 overflow-hidden" style={{ backgroundColor: settings.bgColor, color: settings.textColor }}>
        <RemoteCameraVideo conn={remote} enabled className="absolute inset-0 z-0 h-full w-full object-cover" />
        <p className="absolute inset-0 z-10 flex items-center justify-center">Loading Bible...</p>
      </div>
    );
  }

  const effectiveSettings = {
    ...settings,
    ...(data.themeOverride || {}),
    backgroundType: 'mixer' as const,
    bgColor: settings.bgColor,
    bgImage: '',
    bgVideo: '',
    cameraDeviceId: '',
    bgDim: 0,
  };
  const liveFeedBackground = <RemoteCameraVideo conn={remote} enabled className="absolute inset-0 z-0 h-full w-full object-cover" />;

  return (
    <div className="fixed inset-0">
      {data.description && <div className="absolute left-0 right-0 top-[5%] z-10 text-center text-[3cqh] font-semibold" style={{ color: effectiveSettings.textColor }}>{data.description}</div>}
      <ProjectionSurface settings={effectiveSettings} verses={data.verses} songText={data.songText} songStyle={data.songStyle} referenceOnly={data.referenceOnly} translationName={data.translationName} backgroundOverlay={liveFeedBackground} className="h-full w-full" />
    </div>
  );
}
