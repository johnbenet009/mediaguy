import { useRef, useState } from 'react';
import { normalizeProjectionSettings, type ProjectionSettings } from './projectionSettings';
import { usePerformanceProfile, type PerformanceProfile } from './performanceSettings';

type Theme = { id: string; name: string; settings: ProjectionSettings };
const storageKey = 'mediaguy.projectionThemes';
const readThemes = (): Theme[] => {
  try {
    const items = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(items) ? items.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string').map(item => ({ ...item, settings: normalizeProjectionSettings(item.settings) })) : [];
  } catch { return []; }
};
const button = 'rounded-md border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700 disabled:text-slate-500 disabled:bg-slate-900 disabled:cursor-not-allowed';
export function ProjectionThemeStudio({ settings, onChange }: { settings: ProjectionSettings; onChange: (patch: Partial<ProjectionSettings>) => void }) {
  const [themes, setThemes] = useState(readThemes);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const [profile, setProfile] = usePerformanceProfile();
  const input = useRef<HTMLInputElement>(null);
  const save = (next: Theme[]) => {
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setThemes(next); return true; }
    catch { setMessage('Could not save themes. Storage may be full.'); return false; }
  };
  const store = () => {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    const previous = themes.find(theme => theme.name.toLowerCase() === clean.toLowerCase());
    const theme = { id: previous?.id || crypto.randomUUID(), name: clean, settings: normalizeProjectionSettings(settings) };
    if (save([...themes.filter(item => item.id !== theme.id), theme])) { setSelected(theme.id); setMessage('Theme saved.'); }
  };
  const exportThemes = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, themes }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'mediaguy-themes.json'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importThemes = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Theme file is too large.');
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.themes)) throw new Error('Invalid theme file.');
      const items: Theme[] = data.themes.slice(0, 100).filter((item: Theme) => item && typeof item.name === 'string').map((item: Theme) => ({ id: crypto.randomUUID(), name: item.name.slice(0, 80), settings: normalizeProjectionSettings(item.settings) }));
      if (save([...themes, ...items])) setMessage('Themes imported.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Import failed.'); }
  };
  const selectedTheme = themes.find(theme => theme.id === selected);
  return <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-4">
    <div><h3 className="text-sm font-bold text-white">Theme Studio</h3><p className="text-xs text-slate-400">Save and reuse presentation styles. Applying a theme updates the shared output.</p></div>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Theme name" value={name} onChange={event => setName(event.target.value)} placeholder="Theme name" maxLength={80} className="min-w-36 flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
      <button className={button} type="button" onClick={store} disabled={!name.trim()}>Save current</button>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {themes.map(theme => <button key={theme.id} type="button" onClick={() => { setSelected(theme.id); setName(theme.name); }} aria-pressed={selected === theme.id} className={`overflow-hidden rounded-md border text-left ${selected === theme.id ? 'border-cyan-400' : 'border-slate-700'}`}>
        <div className="grid aspect-video place-items-center text-center text-base font-bold" style={{ background: theme.settings.bgColor, color: theme.settings.textColor, fontFamily: theme.settings.fontFamily }}>Aa</div>
        <div className="truncate px-2 py-1 text-xs text-slate-200">{theme.name}</div>
      </button>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={!selectedTheme} onClick={() => { if (selectedTheme) { onChange(selectedTheme.settings); setMessage('Theme applied.'); } }}>Apply selected</button>
      <button type="button" className={button} disabled={!selectedTheme} onClick={() => { if (save(themes.filter(theme => theme.id !== selected))) { setSelected(''); setName(''); } }}>Delete selected</button>
      <button type="button" className={button} onClick={exportThemes}>Export</button>
      <button type="button" className={button} onClick={() => input.current?.click()}>Import</button>
      <input type="file" hidden ref={input} accept=".json" onChange={event => { void importThemes(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
    <label className="block text-xs font-semibold text-slate-300">Performance profile
      <select value={profile} onChange={event => setProfile(event.target.value as PerformanceProfile)} className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
        <option value="auto">Auto · based on processor</option><option value="lite">Lite · 480p / 15 fps</option><option value="balanced">Balanced · 720p / 24 fps</option><option value="high">High · 1080p / 30 fps</option><option value="qhd">1440p / 30 fps</option><option value="ultra">4K / 30 fps</option>
      </select>
    </label>
    <p className="text-xs text-slate-400">Camera profile changes apply to newly opened cameras. Lite mode uses cuts instead of animated camera transitions.</p>
    {message && <p role="status" className="text-xs text-cyan-300">{message}</p>}
  </section>;
}
