import { useEffect, useState } from 'react';

export type PerformanceProfile = 'lite' | 'balanced' | 'high' | 'qhd' | 'ultra';
export const PERFORMANCE_PROFILES = {
  lite: { width: 854, height: 480, fps: 15, transition: 'cut', preview: 5 },
  balanced: { width: 1280, height: 720, fps: 24, transition: 'fade', preview: 10 },
  high: { width: 1920, height: 1080, fps: 30, transition: 'fade', preview: 15 },
  qhd: { width: 2560, height: 1440, fps: 30, transition: 'fade', preview: 15 },
  ultra: { width: 3840, height: 2160, fps: 30, transition: 'fade', preview: 15 },
} as const;
export function currentPerformanceProfile(): PerformanceProfile {
  const value = localStorage.getItem('mediaguy.performance');
  return value === 'lite' || value === 'balanced' || value === 'high' || value === 'qhd' || value === 'ultra' ? value : 'high';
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

export const PERFORMANCE_LABELS: Record<PerformanceProfile,string> = {lite:'480p · 15 fps (Lite)',balanced:'720p · 24 fps',high:'1080p · 30 fps',qhd:'1440p · 30 fps',ultra:'4K · 30 fps'};
