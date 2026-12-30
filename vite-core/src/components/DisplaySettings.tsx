import { notifyAction } from './actionDialog';
import { BrandingSettings } from './BrandingOverlay';
import React, { useRef, useState, useEffect, type ReactNode } from 'react';
import { X, Image, RefreshCw, Minus, Plus, Monitor, Clock3, BookOpen, Play, Type, Timer, Palette, Eye, EyeOff, Check, type LucideIcon } from 'lucide-react';
import { DisplaySizeSettings } from '../types';
import { ProjectionSettingsPanel } from './ProjectionSettingsPanel';
import { useOutputStyles, type ProjectionSettings } from './projectionSettings';
import { HelpShortcut } from './HowToGuide';

interface DisplaySettingsProps {
  onClose: () => void;
  onClearCache?: () => void;
  onTimeFormatChange?: (use12Hour: boolean) => void;
  displays: Array<{ id: number; label: string; isPrimary: boolean; isUsedByMainTimer: boolean }>;
  timerDisplay: number | null;
  bibleDisplay: number | null;
  onTimerDisplayChange: (displayId: number | null) => void;
  onBibleDisplayChange: (displayId: number | null) => void;
  onRefreshDisplays: () => void;
  projectionSettings: ProjectionSettings;
  onProjectionSettingsChange: (patch: Partial<ProjectionSettings>) => void;
}

const DEFAULT_SIZES: DisplaySizeSettings = {
  timer: 100,
  alert: 100,
  nextProgram: 100,
  alertSpeed: 100,
  clock: 100,
  programName: 100,
  showProgramName: true,
};

function Section({ id, title, subtitle, icon: Icon, headerCls, chipCls, right, children, delay = 0 }: { id: string; title: string; subtitle: string; icon: LucideIcon; headerCls: string; chipCls: string; right?: ReactNode; children: ReactNode; delay?: number }) {
  return (
    <section id={id} className="ds-section-in scroll-mt-4 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60 shadow-lg shadow-black/20" style={{ animationDelay: `${delay}ms` }}>
      <header className={`flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-gradient-to-r px-4 py-3 ${headerCls}`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border shadow-lg ${chipCls}`}><Icon size={17} /></span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{subtitle}</p>
          </div>
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

function Stepper({ label, value, dotCls, onDecrease, onIncrease, extra }: { label: string; value: number; dotCls: string; onDecrease: () => void; onIncrease: () => void; extra?: ReactNode }) {
  const btnCls = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-all duration-200 hover:border-slate-500 hover:bg-slate-800 hover:text-white active:scale-90';
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5 transition-colors duration-200 hover:border-slate-700">
      <span className={`h-2 w-2 shrink-0 rounded-full ${dotCls}`} />
      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-200">{label}</span>
      {extra}
      <button type="button" onClick={onDecrease} className={btnCls} title={`Decrease ${label.toLowerCase()} size`}><Minus size={14} /></button>
      <span className="w-12 shrink-0 text-center text-sm font-bold tabular-nums text-white">{value}%</span>
      <button type="button" onClick={onIncrease} className={btnCls} title={`Increase ${label.toLowerCase()} size`}><Plus size={14} /></button>
    </div>
  );
}

export function DisplaySettings({
  onClose,
  onClearCache,
  onTimeFormatChange,
  displays,
  timerDisplay,
  bibleDisplay,
  onTimerDisplayChange,
  onBibleDisplayChange,
  onRefreshDisplays,
  projectionSettings,
  onProjectionSettingsChange,
}: DisplaySettingsProps) {
  const [use12HourFormat, setUse12HourFormat] = useState(() => {
    try { return JSON.parse(localStorage.getItem('use12HourFormat') || 'false') === true; } catch { return false; }
  });

  useEffect(() => {
    if (typeof onTimeFormatChange === 'function') {
      onTimeFormatChange(use12HourFormat);
    }
  }, [onTimeFormatChange, use12HourFormat]);

  const [sizes, setSizes] = useState<DisplaySizeSettings>(() => {
    const savedSizes = localStorage.getItem('displaySizes');
    let parsedSizes = DEFAULT_SIZES;
    try { parsedSizes = { ...DEFAULT_SIZES, ...JSON.parse(savedSizes || '{}') }; } catch { parsedSizes = DEFAULT_SIZES; }
    return {
      timer: parsedSizes.timer || DEFAULT_SIZES.timer,
      alert: parsedSizes.alert || DEFAULT_SIZES.alert,
      nextProgram: parsedSizes.nextProgram || DEFAULT_SIZES.nextProgram,
      alertSpeed: parsedSizes.alertSpeed || DEFAULT_SIZES.alertSpeed,
      clock: parsedSizes.clock || DEFAULT_SIZES.clock,
      programName: parsedSizes.programName || DEFAULT_SIZES.programName,
      showProgramName: parsedSizes.showProgramName !== undefined ? parsedSizes.showProgramName : DEFAULT_SIZES.showProgramName,
    };
  });

  const splashInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem('displaySizes', JSON.stringify(sizes));
    window.dispatchEvent(new Event('storage'));
  }, [sizes]);

  const handleSplashUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        localStorage.setItem('splashImage', reader.result as string);
        void notifyAction('Custom splash screen image saved! Restart the app to see changes.');
      };
      reader.readAsDataURL(file);
    }
  };

  const adjustSize = (key: 'timer' | 'alert' | 'nextProgram' | 'alertSpeed' | 'clock' | 'programName', amount: number) => {
    setSizes(prev => ({
      ...prev,
      [key]: Math.max(10, Math.min(300, prev[key] + amount)),
    }));
  };

  const resetSizes = () => {
    setSizes(DEFAULT_SIZES);
  };

  const toggleTimeFormat = () => {
    const newFormat = !use12HourFormat;
    setUse12HourFormat(newFormat);
    localStorage.setItem('use12HourFormat', JSON.stringify(newFormat));
    window.dispatchEvent(new Event('storage'));
  };

  const secondaryDisplays = displays.filter(display => !display.isPrimary);
  const stageScreens = secondaryDisplays.length<2 ? [] : secondaryDisplays.filter(d=>d.id!==timerDisplay && d.id!==bibleDisplay);
  const [stage,setStage]=useState(()=>localStorage.getItem('mediaguy.stageDisplay')||'');
  const [section, setSection] = useState('ds-screens');
  const [styleScope, setStyleScope] = useState('shared');
  const { styles, update, reset } = useOutputStyles();
  const editedSettings = styleScope === 'shared' ? projectionSettings : styles[styleScope] || projectionSettings;
  const editSettings = (patch: Partial<ProjectionSettings>) => styleScope === 'shared' ? onProjectionSettingsChange(patch) : update(styleScope, { ...editedSettings, ...patch });
  const pages=useRef<HTMLDivElement>(null);
  const scrollTo = (id:string)=>{setSection(id);pages.current?.scrollTo(0,0)};

  const navChip = (id: string, label: string, Icon: LucideIcon) => (
    <button type="button" onClick={() => scrollTo(id)} aria-current={section === id ? 'page' : undefined} className={`flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-semibold transition-colors ${section === id ? 'border-blue-500 bg-blue-600 text-white' : 'border-transparent bg-slate-800 text-slate-200 hover:border-slate-600 hover:bg-slate-700'}`}><Icon size={16} />{label}</button>
  );

  const assignedPill = (assigned: boolean) => (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${assigned ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${assigned ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'}`} />
      {assigned ? 'Assigned' : 'Not assigned'}
    </span>
  );

  return (
    <div
      className="ds-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="display-settings-shell flex h-[min(860px,94vh)] max-h-full w-full max-w-[1180px] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl shadow-black/60">
        <header className="shrink-0 border-b border-slate-800 bg-slate-950/80 px-5 pb-3.5 pt-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-cyan-500 via-blue-600 to-violet-600 text-white shadow-lg shadow-blue-950/60">
                <Monitor size={21} />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-white">Display &amp; Background</h2>
                <p className="mt-0.5 text-xs text-slate-400">Screens, projection style, timer sizes and branding - changes apply instantly.</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <HelpShortcut section="cameras" label="Display and background help" />
              <button type="button" onClick={onClose} aria-label="Close display settings" className="grid h-9 w-9 place-items-center rounded-lg border border-slate-800 text-slate-400 transition-all duration-200 hover:rotate-90 hover:border-slate-600 hover:bg-slate-800 hover:text-white">
                <X size={18} />
              </button>
            </div>
          </div>
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Display settings sections">
            {navChip('ds-screens', 'Screens', Monitor)}
            {navChip('ds-text', 'Style & themes', Type)}
            {navChip('ds-timer', 'Timer layout', Timer)}
            {navChip('ds-branding', 'Branding', Palette)}
          </nav>
        </header>

        <div ref={pages} data-section={section} className="display-settings-pages custom-scrollbar flex-1 overflow-y-auto p-5">
          <Section
            id="ds-screens"
            title="Screen Assignments"
            subtitle="Choose which physical screen shows the timer, and which shows Bible & Songs."
            icon={Monitor}
            headerCls="from-cyan-950/70 via-slate-950 to-slate-950"
            chipCls="border-cyan-800/70 bg-cyan-950/70 text-cyan-300 shadow-cyan-950/50"
            delay={0}
            right={(
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold text-slate-400">{secondaryDisplays.length} secondary</span>
                <button type="button" onClick={onRefreshDisplays} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-cyan-800 bg-cyan-950/70 px-2.5 text-[11px] font-semibold text-cyan-100 transition-all duration-200 hover:bg-cyan-900 active:scale-95">
                  <RefreshCw size={12} /> Detect
                </button>
              </div>
            )}
          >
            <div className="grid gap-3 p-3.5 sm:grid-cols-2">
              <div className="min-w-0 rounded-xl border border-blue-800/60 bg-blue-950/20 p-3.5 transition-colors duration-200 hover:border-blue-700">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600/25 text-blue-300"><Clock3 size={14} /></span>
                  <h4 className="flex-1 text-xs font-bold text-slate-100">Timer Display</h4>
                  {assignedPill(timerDisplay !== null)}
                </div>
                <select aria-label="Timer display" value={timerDisplay ?? ''} onChange={event => onTimerDisplayChange(event.target.value ? Number(event.target.value) : null)} className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-white outline-none transition focus:border-cyan-500">
                  <option value="">Choose a secondary screen</option>
                  {secondaryDisplays.map(display => <option key={display.id} value={display.id}>{display.label}</option>)}
                </select>
                <button type="button" disabled={timerDisplay === null} onClick={async () => { if (timerDisplay !== null) { const r = await window.electronAPI?.testDisplay?.(timerDisplay, 'timer'); if (r && r.ok === false) void notifyAction(r.message || 'Could not test the Timer display.'); } }} className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-blue-800/70 bg-blue-950/50 px-2.5 text-[11px] font-semibold text-blue-200 transition-all duration-200 hover:bg-blue-900/60 hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test Timer display</button>
              </div>
              <div className="min-w-0 rounded-xl border border-cyan-800/60 bg-cyan-950/20 p-3.5 transition-colors duration-200 hover:border-cyan-700">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-cyan-600/25 text-cyan-300"><BookOpen size={14} /></span>
                  <h4 className="flex-1 text-xs font-bold text-slate-100">Bible &amp; Songs Display</h4>
                  {assignedPill(bibleDisplay !== null)}
                </div>
                <select aria-label="Bible and Songs display" value={bibleDisplay ?? ''} onChange={event => onBibleDisplayChange(event.target.value ? Number(event.target.value) : null)} className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-white outline-none transition focus:border-cyan-500">
                  <option value="">Choose a secondary screen</option>
                  {secondaryDisplays.map(display => <option key={display.id} value={display.id}>{display.label}</option>)}
                </select>
                <button type="button" disabled={bibleDisplay === null} onClick={async () => { if (bibleDisplay !== null) { const r = await window.electronAPI?.testDisplay?.(bibleDisplay, 'bible'); if (r && r.ok === false) void notifyAction(r.message || 'Could not test the Bible/Songs display.'); } }} className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-800/70 bg-cyan-950/50 px-2.5 text-[11px] font-semibold text-cyan-200 transition-all duration-200 hover:bg-cyan-900/60 hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test Bible &amp; Songs display</button>
              </div>
            </div>
            <div className="mx-3.5 mb-3.5 rounded-xl border border-slate-700 bg-slate-900 p-3">
              <label className="block text-xs font-bold text-slate-100">Stage display
                <select aria-label="Stage display" className="my-2 block h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2" disabled={!stageScreens.length} value={stageScreens.some(d=>String(d.id)===stage)?stage:''} onChange={event=>{
                  void window.electronAPI?.closeConfidenceMonitor?.();
                  const next=event.target.value;setStage(next);localStorage.setItem('mediaguy.stageDisplay',next);
                }}>
                  <option value="">{stageScreens.length?'Choose a dedicated screen':'No separate screen available'}</option>
                  {stageScreens.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
              <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                <span>{stageScreens.length?'Open Stage from the toolbar. Press Escape on Stage to close it.':'Stage needs a separate display. Timer and Bible/Songs screens are reserved for the audience.'}</span>
                <button type="button" className="rounded border border-slate-600 px-3 py-2" onClick={()=>void window.electronAPI?.closeConfidenceMonitor?.()}>Close Stage</button>
              </div>
            </div>
            {timerDisplay !== null && timerDisplay === bibleDisplay && <div className="mx-4 mb-4 rounded-lg border border-emerald-800 bg-emerald-950/60 p-4 text-sm text-emerald-100"><strong>Shared screen</strong><p className="mt-1 text-xs">Bible and lyrics temporarily replace the timer. Escape returns to the running countdown.</p></div>}
            <div className="mx-3.5 mb-3.5 flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-700 bg-slate-900 px-3 py-2.5 text-[11px] text-slate-400">
              <span className="h-6 w-11 shrink-0 rounded-md border border-slate-600 shadow-inner" style={{ backgroundColor: projectionSettings.bgColor }} aria-hidden="true" />
              <span><span className="font-bold text-slate-200">Background:</span> the live Program feed (camera / image / video) chosen in the Display &amp; Background tab.</span>
              <span className="ml-auto rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300">Base colour {projectionSettings.bgColor}</span>
            </div>
            {secondaryDisplays.length === 0 && <p role="status" className="mx-3.5 mb-3.5 rounded-xl border border-amber-800/70 bg-amber-950/40 px-3 py-2.5 text-xs text-amber-200">No secondary display detected. Connect one, then choose Detect.</p>}
          </Section>

          <Section
            id="ds-text"
            title="Projection Text Style"
            subtitle="Fonts, colours, outline, shadow and placement for Bible verses and song lyrics."
            icon={Type}
            headerCls="from-violet-950/70 via-slate-950 to-slate-950"
            chipCls="border-violet-800/70 bg-violet-950/70 text-violet-300 shadow-violet-950/50"
            delay={60}
          >
            <div className="mx-4 mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
              <label className="flex-1 min-w-48 text-sm font-semibold text-slate-200">Style target
                <select value={styleScope} onChange={event => setStyleScope(event.target.value)} className="mt-2 block w-full rounded-md border border-slate-600 bg-slate-950 px-3 py-2 text-white">
                  <option value="shared">Shared defaults (all outputs)</option>
                  {secondaryDisplays.flatMap(display => ['timer', 'bible'].map(role => <option key={`${display.id}:${role}`} value={`${display.id}:${role}`}>{display.label} · {role === 'timer' ? 'Timer' : 'Bible & Songs'}</option>))}
                </select>
              </label>
              {styleScope !== 'shared' && <button className="rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700" onClick={() => reset(styleScope)}>Use shared style</button>}
              <p className="basis-full text-xs text-slate-300">Choose individual styles for each display and mode, even when using only one external screen.</p>
            </div>
            <ProjectionSettingsPanel settings={editedSettings} onChange={editSettings} embedded />
          </Section>

          <Section
            id="ds-timer"
            title="Timer Display Sizes"
            subtitle="How big each element looks on the stage (timer) screen."
            icon={Timer}
            headerCls="from-amber-950/70 via-slate-950 to-slate-950"
            chipCls="border-amber-800/70 bg-amber-950/70 text-amber-300 shadow-amber-950/50"
            delay={120}
            right={(
              <button type="button" onClick={resetSizes} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-800 bg-amber-950/70 px-2.5 text-[11px] font-semibold text-amber-100 transition-all duration-200 hover:bg-amber-900 active:scale-95">
                <RefreshCw size={12} /> Reset sizes
              </button>
            )}
          >
            <div className="space-y-3 p-3.5">
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                <Stepper label="Timer Size" value={sizes.timer} dotCls="bg-blue-400" onDecrease={() => adjustSize('timer', -10)} onIncrease={() => adjustSize('timer', 10)} />
                <Stepper label="Alert Size" value={sizes.alert} dotCls="bg-rose-400" onDecrease={() => adjustSize('alert', -10)} onIncrease={() => adjustSize('alert', 10)} />
                <Stepper label="Alert Speed" value={sizes.alertSpeed} dotCls="bg-orange-400" onDecrease={() => adjustSize('alertSpeed', -10)} onIncrease={() => adjustSize('alertSpeed', 10)} />
                <Stepper label="Up Next Size" value={sizes.nextProgram} dotCls="bg-violet-400" onDecrease={() => adjustSize('nextProgram', -10)} onIncrease={() => adjustSize('nextProgram', 10)} />
                <Stepper label="Clock Size" value={sizes.clock} dotCls="bg-emerald-400" onDecrease={() => adjustSize('clock', -10)} onIncrease={() => adjustSize('clock', 10)} />
                <Stepper
                  label="Program Name"
                  value={sizes.programName}
                  dotCls="bg-cyan-400"
                  onDecrease={() => adjustSize('programName', -10)}
                  onIncrease={() => adjustSize('programName', 10)}
                  extra={(
                    <button
                      type="button"
                      onClick={() => setSizes(prev => ({ ...prev, showProgramName: !prev.showProgramName }))}
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-all duration-200 active:scale-90 ${sizes.showProgramName ? 'border-cyan-700 bg-cyan-950 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-500'}`}
                      title={sizes.showProgramName ? 'Hide program name' : 'Show program name'}
                      aria-label={sizes.showProgramName ? 'Hide program name' : 'Show program name'}
                    >
                      {sizes.showProgramName ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                  )}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2.5">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Clock3 size={14} className="text-emerald-300" /> Clock Format</span>
                <div className="flex flex-1 gap-1.5 sm:max-w-sm" role="group" aria-label="Clock format">
                  <button type="button" onClick={() => { if (!use12HourFormat) toggleTimeFormat(); }} aria-pressed={use12HourFormat} className={`h-9 flex-1 rounded-lg text-xs font-bold transition-all duration-200 active:scale-[0.98] ${use12HourFormat ? 'bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-950/50' : 'border border-slate-700 bg-slate-950 text-slate-400 hover:text-white'}`}>12-Hour (AM/PM)</button>
                  <button type="button" onClick={() => { if (use12HourFormat) toggleTimeFormat(); }} aria-pressed={!use12HourFormat} className={`h-9 flex-1 rounded-lg text-xs font-bold transition-all duration-200 active:scale-[0.98] ${!use12HourFormat ? 'bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-lg shadow-purple-950/50' : 'border border-slate-700 bg-slate-950 text-slate-400 hover:text-white'}`}>24-Hour</button>
                </div>
                <span className="text-[11px] text-slate-500">{use12HourFormat ? '12-Hour Format' : '24-Hour Format'}</span>
                {onClearCache && (
                  <button type="button" onClick={onClearCache} title="Clear cache and refresh" className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-purple-800 bg-purple-950/60 px-2.5 text-[11px] font-semibold text-purple-100 transition-all duration-200 hover:bg-purple-900 active:scale-95">
                    <RefreshCw size={12} /> Clear Cache
                  </button>
                )}
              </div>
            </div>
          </Section>

          <Section
            id="ds-branding"
            title="Branding"
            subtitle="Manage live logos, rotation and startup splash."
            icon={Palette}
            headerCls="from-pink-950/70 via-slate-950 to-slate-950"
            chipCls="border-pink-800/70 bg-pink-950/70 text-pink-300 shadow-pink-950/50"
            delay={180}
          >
            <div className="grid gap-3 p-3.5 sm:grid-cols-2">
              <BrandingSettings />
              <div className="rounded-xl border border-indigo-800/60 bg-indigo-950/20 p-3.5 transition-colors duration-200 hover:border-indigo-700">
                <h4 className="flex items-center gap-2 text-xs font-bold text-slate-100"><Image size={14} className="text-indigo-300" /> Startup Splash Screen</h4>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">Shown briefly when a display window opens. Your image replaces the default gradient.</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => splashInputRef.current?.click()} className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-indigo-600 px-3 text-xs font-bold text-white shadow-lg shadow-indigo-950/50 transition-all duration-200 hover:brightness-110 active:scale-[0.98]">
                    <Image size={14} /> Upload Splash
                  </button>
                  <button type="button" onClick={() => { localStorage.removeItem('splashImage'); void notifyAction('Splash screen reset to default gradient background'); }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-300 transition-all duration-200 hover:border-slate-500 hover:text-white active:scale-[0.98]">
                    <RefreshCw size={13} /> Reset Default
                  </button>
                </div>
                <input ref={splashInputRef} type="file" accept="image/*" className="hidden" onChange={handleSplashUpload} />
              </div>

            </div>
          </Section>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-800 bg-slate-950/80 px-5 py-3">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><Check size={13} className="text-emerald-400" /> Changes apply instantly to the selected style target.</p>
          <button type="button" onClick={onClose} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-5 text-xs font-bold text-white shadow-lg shadow-blue-950/50 transition-all duration-200 hover:brightness-110 active:scale-[0.98]">
            <Check size={14} /> Done
          </button>
        </footer>
      </div>
    </div>
  );
}


