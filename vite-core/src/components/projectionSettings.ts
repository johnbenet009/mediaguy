import { useEffect, useState } from 'react';

export interface ProjectionSettings {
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
  bgDim: 45,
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

export function loadProjectionSettings(): ProjectionSettings {
  const shouldMigrateBackgroundSource = localStorage.getItem(PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY) !== 'true';
  const shouldMigrateBackgroundColor = localStorage.getItem(PROJECTION_BACKGROUND_COLOR_MIGRATION_KEY) !== 'true';
  try {
    const raw = localStorage.getItem(PROJECTION_SETTINGS_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const settings = {
        ...DEFAULT_PROJECTION_SETTINGS,
        ...saved,
        bgColor: shouldMigrateBackgroundColor && saved.bgColor === '#000000'
          ? DEFAULT_DISPLAY_BACKGROUND_COLOR
          : saved.bgColor || DEFAULT_PROJECTION_SETTINGS.bgColor,
        backgroundType: 'mixer' as const,
      };
      if (shouldMigrateBackgroundSource || shouldMigrateBackgroundColor || saved.backgroundType !== 'mixer') {
        localStorage.setItem(PROJECTION_SETTINGS_KEY, JSON.stringify(settings));
      }
      localStorage.setItem(PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY, 'true');
      localStorage.setItem(PROJECTION_BACKGROUND_COLOR_MIGRATION_KEY, 'true');
      return settings;
    }
  } catch { /* corrupt settings */ }
  localStorage.setItem(PROJECTION_BACKGROUND_SOURCE_MIGRATION_KEY, 'true');
  localStorage.setItem(PROJECTION_BACKGROUND_COLOR_MIGRATION_KEY, 'true');
  return DEFAULT_PROJECTION_SETTINGS;
}

export function saveProjectionSettings(settings: ProjectionSettings) {
  const sharedSettings = { ...settings, backgroundType: 'mixer' as const };
  const serialized = JSON.stringify(sharedSettings);
  localStorage.setItem(PROJECTION_SETTINGS_KEY, serialized);
  window.dispatchEvent(new StorageEvent('storage', { key: PROJECTION_SETTINGS_KEY, newValue: serialized }));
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
      const next = { ...prev, ...patch, backgroundType: 'mixer' as const };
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