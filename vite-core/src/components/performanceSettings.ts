import { useEffect, useState } from 'react';

export type PerformanceProfile = 'lite' | 'balanced' | 'high' | 'qhd' | 'ultra' | 'auto';
const hardwareCores = typeof navigator === "undefined"?4:navigator.hardwareConcurrency||4;
const automatic = hardwareCores<=4 ? {width:854,height:480,fps:15,transition:"cut",preview:5} as const : {width:1280,height:720,fps:24,transition:"fade",preview:10} as const;
export const PERFORMANCE_PROFILES = {
  auto: automatic,
  lite: { width: 854, height: 480, fps: 15, transition: 'cut', preview: 5 },
  balanced: { width: 1280, height: 720, fps: 24, transition: 'fade', preview: 10 },
  high: { width: 1920, height: 1080, fps: 30, transition: 'fade', preview: 15 },
  qhd: { width: 2560, height: 1440, fps: 30, transition: 'fade', preview: 15 },
  ultra: { width: 3840, height: 2160, fps: 30, transition: 'fade', preview: 15 },
} as const;
export function currentPerformanceProfile(): PerformanceProfile {
  const value = localStorage.getItem('mediaguy.performance');
  return value === 'auto' || value === 'lite' || value === 'balanced' || value === 'high' || value === 'qhd' || value === 'ultra' ? value : 'high';
}
export function usePerformanceProfile() {
  const [profile, setProfile] = useState(currentPerformanceProfile);
  useEffect(() => {
    const update = () => setProfile(currentPerformanceProfile());
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  const change = (value: PerformanceProfile) => {
    localStorage.setItem('mediaguy.performance', value);
    setProfile(value);
    window.dispatchEvent(new StorageEvent('storage', { key: 'mediaguy.performance', newValue: value }));
  };
  return [profile, change] as const;
}

export const PERFORMANCE_LABELS: Record<PerformanceProfile,string> = {auto:'Auto · '+(hardwareCores<=4?'480p':'720p'),lite:'480p · 15 fps (Lite)',balanced:'720p · 24 fps',high:'1080p · 30 fps',qhd:'1440p · 30 fps',ultra:'4K · 30 fps'};
