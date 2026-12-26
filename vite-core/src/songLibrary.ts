import type { ProjectionSettings } from './components/projectionSettings';
import type { SongSlide } from './types';

export type SavedSong = {
  id: string;
  title: string;
  lyrics: string;
  slides?: SongSlide[];
  sourceUrl?: string;
  themeOverride?: Partial<ProjectionSettings>;
  updatedAt: number;
};

const STORAGE_SCHEMA_VERSION = 1;
const SONG_LIBRARY_STORAGE_KEY = 'bibleSongsLibrary';
const STORAGE_SCHEMA_VERSION_KEY = 'mediaguy.storageSchemaVersion';

const backupCorruptStorage = (key: string, raw: string) => {
  try {
    localStorage.setItem(`mediaguy.corrupt.${key}.${Date.now()}`, raw);
  } catch {
    // Best-effort backup only.
  }
};

const ensureStorageSchemaVersion = () => {
  try {
    if (!localStorage.getItem(STORAGE_SCHEMA_VERSION_KEY)) {
      localStorage.setItem(STORAGE_SCHEMA_VERSION_KEY, String(STORAGE_SCHEMA_VERSION));
    }
  } catch {
    // Ignore storage write failures.
  }
};

const parseStoredSongs = (raw: string, source: string): SavedSong[] | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      console.error(`Invalid ${source} song library format: expected an array.`);
      backupCorruptStorage(SONG_LIBRARY_STORAGE_KEY, raw);
      return null;
    }
    return parsed.filter((song): song is SavedSong =>
      Boolean(song && typeof (song as { id?: unknown }).id === 'string' && typeof (song as { title?: unknown }).title === 'string' && typeof (song as { lyrics?: unknown }).lyrics === 'string'));
  } catch (error) {
    console.error(`Failed to parse ${source} song library:`, error);
    backupCorruptStorage(SONG_LIBRARY_STORAGE_KEY, raw);
    return null;
  }
};

const legacySongFromEditor = (): SavedSong[] => {
  const title = localStorage.getItem('songEditorTitle') || '';
  const lyrics = localStorage.getItem('songEditorSlides') || '';
  return title.trim() || lyrics.trim() ? [{ id: 'legacy-song', title: title.trim() || 'Untitled song', lyrics, updatedAt: Date.now() }] : [];
};

export const readSongLibrary = (): SavedSong[] => {
  const saved = localStorage.getItem(SONG_LIBRARY_STORAGE_KEY);
  if (saved) {
    const parsed = parseStoredSongs(saved, 'localStorage');
    return parsed || [];
  }
  return legacySongFromEditor();
};

// localStorage throws QuotaExceededError when full (e.g. very large saved
// songs). Never let that escape an effect/handler — it previously blanked
// the whole app because there was no error boundary.
export const safeSetItem = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* storage full — keep the app alive */ }
};

export const writeSongLibraryCache = (songs: SavedSong[]) => {
  safeSetItem(SONG_LIBRARY_STORAGE_KEY, JSON.stringify(songs));
  ensureStorageSchemaVersion();
};

export const readStoredSongsDurable = async (): Promise<SavedSong[]> => {
  ensureStorageSchemaVersion();
  const db = window.electronAPI?.dbGet;
  if (db) {
    try {
      const raw = await db(SONG_LIBRARY_STORAGE_KEY);
      if (typeof raw === 'string' && raw.length > 0) {
        const parsed = parseStoredSongs(raw, 'database');
        if (parsed) {
          writeSongLibraryCache(parsed);
          return parsed;
        }
      }
    } catch (error) {
      console.error('Failed to read song library from database, falling back to localStorage:', error);
    }
  }

  const cached = readSongLibrary();

  // One-time migration: if DB has no songs but localStorage does, persist to DB.
  if (db && cached.length > 0) {
    try {
      const existing = await db(SONG_LIBRARY_STORAGE_KEY);
      const hasDbValue = typeof existing === 'string' && existing.trim().length > 0;
      if (!hasDbValue) {
        const result = await window.electronAPI?.dbSet?.(SONG_LIBRARY_STORAGE_KEY, cached);
        if (!result || result.ok === false) {
          console.error('Failed to migrate song library to database:', result?.error);
        } else {
          writeSongLibraryCache(cached);
        }
      }
    } catch (error) {
      console.error('Failed to migrate song library to database:', error);
    }
  }

  return cached;
};

export const persistStoredSongsDurable = async (songs: SavedSong[]): Promise<void> => {
  const result = await window.electronAPI?.dbSet?.(SONG_LIBRARY_STORAGE_KEY, songs);
  if (!result || result.ok === false) {
    throw new Error(result?.error || 'Database song save is unavailable.');
  }
  writeSongLibraryCache(songs);
};
