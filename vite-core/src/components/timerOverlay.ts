import { useEffect, useState } from 'react';
type Mode = 'auto' | 'hidden' | 'shown';
const key = 'mediaguy.timerOverlay';
const read = (): Mode => {
  const value = localStorage.getItem(key);
  return value === 'shown' || value === 'hidden' ? value : 'auto';
};
export function setTimerOverlay(mode: Mode) {
  localStorage.setItem(key, mode);
  window.dispatchEvent(new StorageEvent('storage', { key }));
}
export function useTimerOverlay() {
  const [mode, setMode] = useState(read);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (!event.key || event.key === key) setMode(read()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return mode;
}

export { timerOverlayVisible } from './timerOverlayState.js';
