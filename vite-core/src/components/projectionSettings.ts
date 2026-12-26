import { useEffect, useState } from 'react';

export interface ProjectionSettings {
  safeMargin: number;
  timerNormalColor: string;
  timerWarningColor: string;
  timerCriticalColor: string;
  reducedMotion: boolean;
  backgroundType: 'color' | 'image' | 'video' | 'camera' | 'mixer' | 'transparent';
  fontFamily: string;
  fontScale: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  lowercase: boolean;
  textColor: string;
  bgColor: string;
  bgImage: string;
  bgVideo: string;
  cameraDeviceId: string;
  cameraFlipHorizontal: boolean;
  cameraFlipVertical: boolean;
  bgDim: number;
  position: 'top' | 'center' | 'bottom' | 'left' | 'right';
  align: 'left' | 'center' | 'right' | 'justify';
  referenceFontScale: number;
  referenceColor: string;
  outlineSize: number;
  outlineColor: string;
  shadowColor: string;
  shadowSize: number;
  shadowDirection: number;
  referencePosition: 'top-full' | 'top-center' | 'top-left' | 'top-right' | 'bottom-full' | 'bottom-center' | 'bottom-left' | 'bottom-right';
  referenceBackground: 'none' | 'color';
  referenceBgColor: string;
  showVerseNumbers: boolean;
  showReference: boolean;
  showBookName: boolean;
  textShadow: boolean;
  lineSpacing: number;
  textBoxEnabled: boolean;
  textBoxColor: string;
  textBoxOpacity: number;
  textBoxMode: 'box' | 'line';
}

export const DEFAULT_DISPLAY_BACKGROUND_COLOR = '#1D4ED8';

export const DEFAULT_PROJECTION_SETTINGS: ProjectionSettings = {
  safeMargin: 5,
  timerNormalColor: '#84cc16',
  timerWarningColor: '#eab308',
  timerCriticalColor: '#ef4444',
  reducedMotion: true,
  backgroundType: 'mixer',
  fontFamily: 'sans',
  fontScale: 100,
  bold: true,
  italic: false,
  uppercase: false,
  lowercase: false,
  textColor: '#ffffff',
  bgColor: DEFAULT_DISPLAY_BACKGROUND_COLOR,
  bgImage: '',
  bgVideo: '',
  cameraDeviceId: '',
  cameraFlipHorizontal: false,
  cameraFlipVertical: false,
  bgDim: 0,
  position: 'center',
  align: 'center',
  referenceFontScale: 100,
  referenceColor: '',
  outlineSize: 0,
  outlineColor: '#000000',
  shadowColor: '#000000',
  shadowSize: 8,
  shadowDirection: 135,
  referencePosition: 'top-center',
  referenceBackground: 'none',
  referenceBgColor: '#000000',
  showVerseNumbers: true,
  showReference: true,
  showBookName: true,
  textShadow: true,
  lineSpacing: 1.25,
  textBoxEnabled: false,
  textBoxColor: '#000000',
  textBoxOpacity: 55,
  textBoxMode: 'box',
};

export const PROJECTION_SETTINGS_KEY = 'bibleScreenSettings';
const PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY = 'projectionBackgroundSourceMigrated';
const PROJECTION_BACKGROUND_COLOR_MIGRATION_KEY = 'projectionBackgroundColorMigrated';

export function normalizeProjectionSettings(value: unknown): ProjectionSettings {
  const defaults = DEFAULT_PROJECTION_SETTINGS;
  const result = { ...defaults };
  if (!value || typeof value !== 'object') return result;
  const saved = value as Record<string, unknown>;
  for (const key of Object.keys(defaults) as Array<keyof ProjectionSettings>) {
    const next = saved[key];
    const fallback = defaults[key];
    if (typeof next === typeof fallback && (typeof next !== 'number' || Number.isFinite(next))) (result as unknown as Record<string, unknown>)[key] = next;
  }
  if (!['mixer', 'color', 'image', 'video', 'camera', 'transparent'].includes(result.backgroundType)) result.backgroundType = 'mixer';
  if (!['top','center','bottom','left','right'].includes(result.position)) result.position = 'center';
  if (!['left','center','right','justify'].includes(result.align)) result.align = 'center';
  result.fontScale = Math.max(40, Math.min(200, result.fontScale));
  result.safeMargin = Math.max(2, Math.min(15, result.safeMargin));
  result.bgDim = Math.max(0, Math.min(100, result.bgDim));
  result.lineSpacing = Math.max(0.8, Math.min(2.5, result.lineSpacing));
  return result;
}

export function loadProjectionSettings(): ProjectionSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(PROJECTION_SETTINGS_KEY) || '{}');
    const settings = normalizeProjectionSettings(saved);
    if (localStorage.getItem(PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY) !== 'true') settings.backgroundType = 'mixer';
    localStorage.setItem(PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY, 'true');
    localStorage.setItem(PROJECTION_BACKGROUND_COLOR_MIGRATION_KEY, 'true');
    return settings;
  } catch { return { ...DEFAULT_PROJECTION_SETTINGS }; }
}

export function saveProjectionSettings(settings: ProjectionSettings) {
  const serialized = JSON.stringify(normalizeProjectionSettings(settings));
  try {
    localStorage.setItem(PROJECTION_SETTINGS_KEY, serialized);
    window.dispatchEvent(new StorageEvent('storage', { key: PROJECTION_SETTINGS_KEY, newValue: serialized }));
  } catch (error) { console.error('Could not save projection settings', error); }
}

export const OUTPUT_STYLES_KEY = 'mediaguy.outputStyles';
type OutputStyles = Record<string, ProjectionSettings>;
const loadOutputStyles = (): OutputStyles => {
  try { const raw = JSON.parse(localStorage.getItem(OUTPUT_STYLES_KEY) || '{}'); return Object.fromEntries(Object.entries(raw).filter(([key]) => /^-?\d+:(timer|bible)$/.test(key)).map(([key, value]) => [key, normalizeProjectionSettings(value)])); } catch { return {}; }
};
export function useOutputStyles() {
  const [styles, setStyles] = useState(loadOutputStyles);
  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (!event.key || event.key === OUTPUT_STYLES_KEY) setStyles(loadOutputStyles()); };
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  const save = (next: OutputStyles) => { localStorage.setItem(OUTPUT_STYLES_KEY, JSON.stringify(next)); setStyles(next); window.dispatchEvent(new StorageEvent('storage', { key: OUTPUT_STYLES_KEY })); };
  return { styles, update: (key: string, settings: ProjectionSettings) => save({ ...loadOutputStyles(), [key]: normalizeProjectionSettings(settings) }), reset: (key: string) => { const next = loadOutputStyles(); delete next[key]; save(next); } };
}
export function useOutputProjectionSettings(role: 'timer' | 'bible') {
  const [shared] = useProjectionSettings();
  const { styles } = useOutputStyles();
  const [displayId, setDisplayId] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () => void window.electronAPI?.getOutputContext?.().then(context => { if (active) setDisplayId(context.displayId); });
    refresh();
    const off = window.electronAPI?.onDisplayHandoff?.(refresh);
    return () => { active = false; off?.(); };
  }, []);
  return displayId === null ? shared : styles[`${displayId}:${role}`] || shared;
}

export function useProjectionSettings(): [ProjectionSettings, (patch: Partial<ProjectionSettings>) => void] {
  const [settings, setSettings] = useState<ProjectionSettings>(loadProjectionSettings);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PROJECTION_SETTINGS_KEY || e.key === null) setSettings(loadProjectionSettings());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const update = (patch: Partial<ProjectionSettings>) => {
    setSettings(prev => {
      const next = normalizeProjectionSettings({ ...prev, ...patch });
      saveProjectionSettings(next);
      return next;
    });
  };

  return [settings, update];
}

export const FONT_STACKS: Record<string, string> = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: 'Arial, Helvetica, sans-serif',
  mono: '"Courier New", Courier, monospace',
};

export const projectionFontStack = (fontFamily: string) =>
  FONT_STACKS[fontFamily] || `"${fontFamily.replace(/["\\]/g, '')}", sans-serif`;

export const withOpacity = (hex: string, opacityPercent: number) => {
  const alpha = Math.max(0, Math.min(100, opacityPercent)) / 100;
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex || '');
  if (!match) return `rgba(0, 0, 0, ${alpha})`;
  let value = match[1];
  if (value.length === 3) value = value.split('').map(char => char + char).join('');
  const int = parseInt(value, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
};

export const textBoxBackground = (settings: Pick<ProjectionSettings, 'textBoxEnabled' | 'textBoxColor' | 'textBoxOpacity'>) =>
  settings.textBoxEnabled ? withOpacity(settings.textBoxColor, settings.textBoxOpacity) : 'transparent';