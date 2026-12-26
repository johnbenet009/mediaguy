import { brandingRotation } from './brandingRotation.js';
import { useEffect, useState } from 'react';

type Position = 'top-left' | 'top-center' | 'top-right' | 'middle-left' | 'center' | 'middle-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
type Logo = { id: string; src: string; name: string; seconds: number; position: Position; opacity: number; size: number };
type Branding = { enabled: boolean; rotate: boolean; logos: Logo[]; startedAt: number };
const KEY = 'mediaguy.branding.v1';
const positions: Position[] = ['top-left','top-center','top-right','middle-left','center','middle-right','bottom-left','bottom-center','bottom-right'];
const makeLogo = (src: string, name: string): Logo => ({ id: crypto.randomUUID(), src, name, seconds: 15, position: 'top-left', opacity: 90, size: 12 });
const clamp = (n: number, min: number, max: number, fallback: number) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
function readBranding(): Branding {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const value = JSON.parse(raw) as Branding;
      if (Array.isArray(value.logos)) return { enabled: value.enabled !== false, rotate: value.rotate !== false, startedAt: Number(value.startedAt) || 0, logos: value.logos.filter(l => l && typeof l.src === 'string' && l.src).map(l => ({ ...l, seconds: clamp(l.seconds, 1, 86400, 15), opacity: clamp(l.opacity, 0, 100, 90), size: clamp(l.size, 3, 75, 12), position: positions.includes(l.position) ? l.position : 'top-left' })) };
    }
  } catch (error) { console.warn('Could not read branding preferences', error); }
  const old = localStorage.getItem('churchLogo');
  return { enabled: true, rotate: true, startedAt: 0, logos: old ? [{ ...makeLogo(old, 'Church logo'), id: 'legacy-logo' }] : [] };
}
function useBranding() {
  const [value, setValue] = useState(readBranding);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (!event.key || event.key === KEY || event.key === 'churchLogo') setValue(readBranding()); };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const save = (next: Branding) => {
    localStorage.setItem(KEY, JSON.stringify(next));
    setValue(next);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
  };
  return [value, save] as const;
}
function LogoImage({ logo }: { logo: Logo }) {
  const horizontal = logo.position.endsWith('left') ? 'start' : logo.position.endsWith('right') ? 'end' : 'center';
  const vertical = logo.position.startsWith('top') ? 'start' : logo.position.startsWith('bottom') ? 'end' : 'center';
  return <div className="absolute inset-0 pointer-events-none grid p-[2%]" style={{ justifyItems: horizontal, alignItems: vertical }}><img src={logo.src} alt="" style={{ width: logo.size + '%', maxHeight: '93%', objectFit: 'contain', opacity: logo.opacity / 100, filter: 'drop-shadow(0 2px 4px #0008)' }} /></div>;
}
export function BrandingOverlay() {
  const [value] = useBranding();
  const [active, setActive] = useState(0);
  useEffect(() => {
    let timeout: number | undefined;
    const update = () => {
      if (!value.enabled || !value.rotate || value.logos.length < 2) { setActive(0); return; }
      const {index,nextMs} = brandingRotation(value.logos,value.startedAt,Date.now());
      setActive(index);
      timeout = window.setTimeout(update, nextMs + 10);
    };
    update();
    return () => window.clearTimeout(timeout);
  }, [value]);
  const logo = value.logos[active] || value.logos[0];
  return value.enabled && logo ? <div className="absolute inset-0 z-40 pointer-events-none"><LogoImage logo={logo} /></div> : null;
}
export function BrandingSettings() {
  const [value, save] = useBranding();
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const logo = value.logos.find(l => l.id === selected) || value.logos[0];
  const patch = (change: Partial<Logo>) => save({ ...value, logos: value.logos.map(l => l.id === logo?.id ? { ...l, ...change } : l) });
  const add = async () => {
    try {
      const files = await window.electronAPI?.selectCameraMedia?.('image');
      if (!files?.length) return;
      const logos = files.map(file => makeLogo(file.src, file.name));
      save({ ...value, enabled: true, startedAt: Date.now(), logos: [...value.logos, ...logos] });
      setSelected(logos[0].id);
      setError('');
    } catch { setError('Could not import logo. Please try another file.'); }
  };
  return <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-4 sm:col-span-2 space-y-3 text-slate-100">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-bold">On-screen branding</h4><p className="text-xs text-slate-400">PNG, JPEG, WebP and animated GIF. Shared across live displays.</p></div><button type="button" onClick={() => void add()} className="rounded-lg bg-cyan-700 hover:bg-cyan-600 px-3 py-2 text-xs font-bold text-white">+ Add logos</button></div>
    <div className="flex flex-wrap gap-4 text-xs"><label><input type="checkbox" checked={value.enabled} onChange={e => save({...value, enabled:e.target.checked})} /> Show branding</label><label><input type="checkbox" checked={value.rotate} onChange={e => save({...value, rotate:e.target.checked, startedAt:Date.now()})} /> Rotate logos</label></div>
    {error && <p className="text-xs text-red-300">{error}</p>}
    {logo ? <div className="grid gap-4 sm:grid-cols-[1fr_1fr]"><div className="space-y-2"><div className="relative aspect-video overflow-hidden rounded-lg bg-slate-950 border border-slate-700"><div className="absolute inset-0 grid place-items-center text-xl font-semibold text-slate-500">Live display</div><LogoImage logo={logo} /></div><div className="flex flex-wrap gap-1">{value.logos.map((l,i) => <button type="button" key={l.id} onClick={() => setSelected(l.id)} className={`rounded border px-2 py-1 text-xs ${l.id === logo.id ? 'border-cyan-400 bg-cyan-950 text-cyan-100' : 'border-slate-600 text-slate-200'}`}>{i+1}. {l.name}</button>)}</div></div><div className="space-y-3 text-xs"><label className="block">Position<div className="grid grid-cols-3 gap-1 mt-1">{positions.map(p => <button type="button" key={p} aria-label={p} title={p} onClick={() => patch({position:p})} className={`rounded border py-1 ${p === logo.position ? 'border-cyan-400 bg-cyan-900 text-white' : 'border-slate-600 text-slate-300'}`}>{p.replace('middle-','').replace(/-/g,' ')}</button>)}</div></label><label className="block">Size · {logo.size}%<input className="block w-full accent-cyan-500" type="range" min="3" max="75" value={logo.size} onChange={e=>patch({size:+e.target.value})}/></label><label className="block">Opacity · {logo.opacity}%<input className="block w-full accent-cyan-500" type="range" min="0" max="100" value={logo.opacity} onChange={e=>patch({opacity:+e.target.value})}/></label><label className="flex gap-2 items-center">Duration (seconds)<input type="number" min="1" max="86400" value={logo.seconds} onChange={e=>patch({seconds:clamp(+e.target.value,1,86400,15)})} className="w-24 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-white"/></label><div className="flex gap-2"><button type="button" onClick={()=>save({...value, startedAt:Date.now()})} className="rounded bg-slate-700 px-2 py-1">Restart rotation</button><button type="button" onClick={()=>save({...value, logos:[logo,...value.logos.filter(l=>l.id!==logo.id)], startedAt:Date.now()})} className="rounded bg-slate-700 px-2 py-1">Move first</button><button type="button" onClick={()=>save({...value, logos:value.logos.filter(l=>l.id!==logo.id),startedAt:Date.now()})} className="rounded bg-red-950 text-red-200 px-2 py-1">Remove</button></div></div></div> : <p className="text-xs text-slate-400">Add your first logo to configure its appearance.</p>}
  </div>;
}
