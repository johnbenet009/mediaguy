import { ProjectionThemeStudio } from './ProjectionThemeStudio';
import React, { useEffect, useState, type ReactNode } from 'react';
import { X, Settings2, RotateCcw, Bold, Italic, Type, Ruler, Palette, Layers, Sparkles, Move, BookOpen, Eye, Square, type LucideIcon } from 'lucide-react';
import { DEFAULT_PROJECTION_SETTINGS, projectionFontStack, textBoxBackground, type ProjectionSettings } from './projectionSettings';

interface Props {
  settings: ProjectionSettings;
  onChange: (patch: Partial<ProjectionSettings>) => void;
  onClose?: () => void;
  embedded?: boolean;
}

const labelCls = 'text-[11px] font-bold uppercase tracking-widest text-slate-400';
const selectCls = 'h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-white outline-none transition focus:border-cyan-500';

function Group({ title, subtitle, icon: Icon, chipCls, titleCls, children, className = '' }: { title: string; subtitle?: string; icon: LucideIcon; chipCls: string; titleCls: string; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 ${className}`}>
      <header className="mb-3 flex items-center gap-2.5">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${chipCls}`}><Icon size={14} /></span>
        <div className="min-w-0">
          <h4 className={`text-[11px] font-bold uppercase tracking-widest ${titleCls}`}>{title}</h4>
          {subtitle && <p className="truncate text-[10px] text-slate-500">{subtitle}</p>}
        </div>
      </header>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function SliderRow({ label, display, min, max, step, value, ariaLabel, accentCls, onChange }: { label: string; display: string; min: number; max: number; step: number; value: number; ariaLabel?: string; accentCls: string; onChange: (value: number) => void }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className={labelCls.replace('mb-1.5', '')}>{label}</span>
        <span className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-200">{display}</span>
      </div>
      <input aria-label={ariaLabel} type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(Number(event.target.value))} className={`h-6 w-full ${accentCls}`} />
    </div>
  );
}

function ColorRow({ label, value, ariaLabel, onChange }: { label: string; value: string; ariaLabel?: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">{label}</span>
      <span className="flex items-center gap-2">
        <input aria-label={ariaLabel} type="color" value={value} onChange={event => onChange(event.target.value)} className="h-9 w-11 shrink-0 cursor-pointer rounded-lg border border-slate-700 bg-slate-950 p-0.5" />
        <span className="truncate rounded-md border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300">{value}</span>
      </span>
    </label>
  );
}

export const ProjectionSettingsPanel: React.FC<Props> = ({ settings, onChange, onClose, embedded = false }) => {
  const [systemFonts, setSystemFonts] = useState<string[]>([]);

  useEffect(() => {
    const queryFonts = (window as Window & { queryLocalFonts?: () => Promise<Array<{ family: string }>> }).queryLocalFonts;
    if (queryFonts) {
      void queryFonts.call(window).then(fonts => {
        setSystemFonts([...new Set(fonts.map(font => font.family))].sort((a, b) => a.localeCompare(b)));
      }).catch(() => undefined);
    }
  }, []);

  const toggle = (key: keyof ProjectionSettings, text: string) => {
    const active = Boolean(settings[key]);
    return (
      <button
        type="button"
        onClick={() => onChange({ [key]: !settings[key] } as Partial<ProjectionSettings>)}
        className={`flex h-8 w-full items-center justify-between rounded-lg border px-2.5 text-xs font-semibold transition-all duration-200 hover:border-slate-500 ${active ? 'border-cyan-800 bg-cyan-950/60 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-400'}`}
      >
        {text}
        <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-200 ${active ? 'bg-cyan-500' : 'bg-slate-700'}`}>
          <span className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-transform duration-200 ${active ? 'translate-x-[16px]' : 'translate-x-[2px]'}`} />
        </span>
      </button>
    );
  };

  const caseBtn = (active: boolean, text: string, title: string, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-pressed={active} title={title} className={`h-8 flex-1 rounded-md text-xs font-bold transition-all duration-200 ${active ? 'bg-violet-600 text-white shadow-lg shadow-violet-950/50' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>{text}</button>
  );

  const previewShadow = settings.textShadow ? '0 2px 6px rgba(0,0,0,0.45)' : 'none';

  const chooseBackground = async (type: 'image' | 'video') => {
    try {
      const files = await window.electronAPI?.selectCameraMedia?.(type);
      if (files?.[0]) onChange(type === 'image' ? { backgroundType: 'image', bgImage: files[0].src } : { backgroundType: 'video', bgVideo: files[0].src });
    } catch (error) { console.error('Could not import background', error); }
  };

  const groups = (
    <>
      <ProjectionThemeStudio settings={settings} onChange={onChange} />
      <Group title="Background" subtitle="Follow mixer or select an independent background" icon={Layers} chipCls="border-cyan-800 bg-cyan-950 text-cyan-300" titleCls="text-cyan-300">
        <select aria-label="Background source" className={selectCls} value={settings.backgroundType} onChange={event => onChange({ backgroundType: event.target.value as ProjectionSettings['backgroundType'] })}>
          <option value="mixer">Follow live mixer</option><option value="color">Solid color</option><option value="image">Image</option><option value="video">Video</option><option value="transparent">Transparent layer</option>
          {settings.backgroundType === 'camera' && <option value="camera">Legacy camera</option>}
        </select>
        <ColorRow label="Background color" value={settings.bgColor} onChange={value => onChange({ bgColor: value })} />
        <div className="flex gap-2"><button type="button" className="rounded border border-slate-700 px-3 py-2 text-xs text-white" onClick={() => void chooseBackground('image')}>Choose image</button><button type="button" className="rounded border border-slate-700 px-3 py-2 text-xs text-white" onClick={() => void chooseBackground('video')}>Choose video</button></div>
        <SliderRow label="Background dimming" display={`${settings.bgDim}%`} min={0} max={90} step={5} value={settings.bgDim} accentCls="accent-cyan-500" onChange={value => onChange({ bgDim: value })} />
      </Group>
      <Group title="Timer style" icon={Ruler} chipCls="border-blue-800 bg-blue-950 text-blue-300" titleCls="text-blue-300">
        <ColorRow label="Running" value={settings.timerNormalColor} onChange={value => onChange({ timerNormalColor: value })} />
        <ColorRow label="Warning" value={settings.timerWarningColor} onChange={value => onChange({ timerWarningColor: value })} />
        <ColorRow label="Critical" value={settings.timerCriticalColor} onChange={value => onChange({ timerCriticalColor: value })} />
        {toggle('reducedMotion', 'Reduce timer flashing')}
      </Group>
      <div className="min-w-0 overflow-hidden rounded-xl border border-slate-800" aria-hidden="true">
        <div
          className="flex h-[86px] flex-col items-center justify-center gap-1 px-4 text-center transition-all duration-300"
          style={{
            backgroundColor: settings.bgColor,
            color: settings.textColor,
            fontFamily: projectionFontStack(settings.fontFamily),
            fontWeight: settings.bold ? 700 : 400,
            fontStyle: settings.italic ? 'italic' : 'normal',
            textTransform: settings.uppercase ? 'uppercase' : settings.lowercase ? 'lowercase' : 'none',
            textShadow: previewShadow,
            WebkitTextStroke: settings.outlineSize > 0 ? `${settings.outlineSize}px ${settings.outlineColor}` : undefined,
          }}
        >
          <p style={{ fontSize: `${Math.max(11, 15 * (settings.fontScale / 100))}px`, lineHeight: settings.lineSpacing, backgroundColor: textBoxBackground(settings), padding: settings.textBoxEnabled ? '0.2em 0.55em' : undefined, borderRadius: settings.textBoxEnabled ? 6 : undefined, WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' }} className="whitespace-pre-wrap break-words">
            <sup className="mr-1 text-[0.55em] opacity-75">16</sup>For God so loved the world…
          </p>
          {settings.showReference && <p className="text-[10px] font-bold uppercase tracking-widest opacity-90" style={{ color: settings.referenceColor || settings.textColor, fontSize: `${Math.max(8, 10 * (settings.fontScale / 100) * ((settings.referenceFontScale ?? 100) / 100))}px` }}>John 3:16</p>}
        </div>
        <p className="border-t border-slate-800 bg-slate-950 px-3 py-1.5 text-center text-[10px] text-slate-500">Live preview - applies to Bible verses &amp; song lyrics on both displays</p>
      </div>

      <Group title="Font" subtitle="Typeface, weight & letter case" icon={Type} chipCls="border-violet-800/70 bg-violet-950/70 text-violet-300" titleCls="text-violet-300">
        <select value={settings.fontFamily} onChange={e => onChange({ fontFamily: e.target.value as ProjectionSettings['fontFamily'] })} className={selectCls} aria-label="Font family">
          <option value="sans">Sans serif (Arial)</option>
          <option value="serif">Serif (Georgia)</option>
          <option value="mono">Monospace (Courier)</option>
          {systemFonts.filter(font => !['Arial', 'Georgia', 'Courier New'].includes(font)).map(font => <option key={font} value={font}>{font}</option>)}
        </select>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => onChange({ bold: !settings.bold })} title="Bold" aria-pressed={settings.bold} className={`grid h-8 flex-1 place-items-center rounded-lg border transition-all duration-200 ${settings.bold ? 'border-violet-700 bg-violet-600 text-white shadow-lg shadow-violet-950/50' : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'}`}><Bold size={14} /></button>
          <button type="button" onClick={() => onChange({ italic: !settings.italic })} title="Italic" aria-pressed={settings.italic} className={`grid h-8 flex-1 place-items-center rounded-lg border transition-all duration-200 ${settings.italic ? 'border-violet-700 bg-violet-600 text-white shadow-lg shadow-violet-950/50' : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'}`}><Italic size={14} /></button>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1" aria-label="Text case">
          {caseBtn(!settings.uppercase && !settings.lowercase, 'Aa', 'Normal case', () => onChange({ uppercase: false, lowercase: false }))}
          {caseBtn(settings.uppercase, 'AA', 'Uppercase', () => onChange({ uppercase: true, lowercase: false }))}
          {caseBtn(settings.lowercase, 'aa', 'Lowercase', () => onChange({ uppercase: false, lowercase: true }))}
        </div>
      </Group>

      <Group title="Size & Spacing" subtitle="How big the words look" icon={Ruler} chipCls="border-blue-800/70 bg-blue-950/70 text-blue-300" titleCls="text-blue-300">
        <SliderRow label="Safe area" display={`${settings.safeMargin}%`} min={2} max={15} step={1} value={settings.safeMargin} accentCls="accent-cyan-500" onChange={value => onChange({ safeMargin: value })} />
        <SliderRow label="Text size" display={`${settings.fontScale}%`} min={50} max={160} step={5} value={settings.fontScale} accentCls="accent-blue-500" onChange={value => onChange({ fontScale: value })} />
        <SliderRow label="Line spacing" display={settings.lineSpacing.toFixed(2)} min={1} max={2} step={0.05} value={settings.lineSpacing} accentCls="accent-sky-400" onChange={value => onChange({ lineSpacing: value })} />
      </Group>

      <Group title="Text Colour" subtitle="Main verse & lyric colour" icon={Palette} chipCls="border-pink-800/70 bg-pink-950/70 text-pink-300" titleCls="text-pink-300">
        <ColorRow label="Text color" value={settings.textColor} ariaLabel="Text color" onChange={value => onChange({ textColor: value })} />
      </Group>

      <Group title="Text Background" subtitle="Box behind Bible verses & song lyrics - best over live camera" icon={Square} chipCls="border-teal-800/70 bg-teal-950/70 text-teal-300" titleCls="text-teal-300">
        {toggle('textBoxEnabled', 'Enable text background')}
        {settings.textBoxEnabled && <>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1" aria-label="Text background mode">
            <button type="button" aria-pressed={settings.textBoxMode === 'box'} onClick={() => onChange({ textBoxMode: 'box' })} className={`h-8 rounded-md text-xs font-bold transition-all duration-200 ${settings.textBoxMode === 'box' ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/50' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>Whole block</button>
            <button type="button" aria-pressed={settings.textBoxMode === 'line'} onClick={() => onChange({ textBoxMode: 'line' })} className={`h-8 rounded-md text-xs font-bold transition-all duration-200 ${settings.textBoxMode === 'line' ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/50' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>Per line</button>
          </div>
          <ColorRow label="Background color" value={settings.textBoxColor} ariaLabel="Text background color" onChange={value => onChange({ textBoxColor: value })} />
          <SliderRow label="Opacity" display={`${settings.textBoxOpacity}%`} min={0} max={100} step={5} value={settings.textBoxOpacity} ariaLabel="Text background opacity" accentCls="accent-teal-500" onChange={value => onChange({ textBoxOpacity: value })} />
          <p className="text-[11px] leading-relaxed text-slate-500">Whole block puts one translucent box behind all the text. Per line highlights each verse or lyric line - best when the background is a live camera feed.</p>
        </>}
      </Group>

      <Group title="Text Outline" subtitle="Border around each letter" icon={Layers} chipCls="border-orange-800/70 bg-orange-950/70 text-orange-300" titleCls="text-orange-300">
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <SliderRow label="Outline size" display={`${settings.outlineSize}px`} min={0} max={8} step={0.5} value={settings.outlineSize} ariaLabel="Text outline size" accentCls="accent-orange-500" onChange={value => onChange({ outlineSize: value })} />
          <ColorRow label="Color" value={settings.outlineColor} ariaLabel="Text outline color" onChange={value => onChange({ outlineColor: value })} />
        </div>
      </Group>

      <Group title="Text Shadow" subtitle="Soft shadow behind words" icon={Sparkles} chipCls="border-indigo-800/70 bg-indigo-950/70 text-indigo-300" titleCls="text-indigo-300">
        {toggle('textShadow', 'Enable shadow')}
        {settings.textShadow && <>
          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <SliderRow label="Shadow size" display={`${settings.shadowSize}px`} min={0} max={32} step={1} value={settings.shadowSize} ariaLabel="Text shadow size" accentCls="accent-indigo-500" onChange={value => onChange({ shadowSize: value })} />
            <ColorRow label="Color" value={settings.shadowColor} ariaLabel="Text shadow color" onChange={value => onChange({ shadowColor: value })} />
          </div>
          <SliderRow label="Direction" display={`${settings.shadowDirection}°`} min={0} max={360} step={15} value={settings.shadowDirection} ariaLabel="Text shadow direction" accentCls="accent-indigo-400" onChange={value => onChange({ shadowDirection: value })} />
        </>}
      </Group>

      <Group title="Placement" subtitle="Where text sits on screen" icon={Move} chipCls="border-cyan-800/70 bg-cyan-950/70 text-cyan-300" titleCls="text-cyan-300">
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">Verse position</span>
            <select value={settings.position} onChange={e => onChange({ position: e.target.value as ProjectionSettings['position'] })} className={selectCls}>
              <option value="top">Top</option>
              <option value="center">Center</option>
              <option value="bottom">Bottom</option>
              <option value="left">Left side</option>
              <option value="right">Right side</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">Alignment</span>
            <select value={settings.align} onChange={e => onChange({ align: e.target.value as ProjectionSettings['align'] })} className={selectCls}>
              <option value="center">Centered</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
              <option value="justify">Justified</option>
            </select>
          </label>
        </div>
      </Group>

      <Group title="Reference Label" subtitle="The book / verse title bar" icon={BookOpen} chipCls="border-rose-800/70 bg-rose-950/70 text-rose-300" titleCls="text-rose-300">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">Book / reference position</span>
          <select aria-label="Book reference position" value={settings.referencePosition} onChange={event => onChange({ referencePosition: event.target.value as ProjectionSettings['referencePosition'] })} className={selectCls}>
            <option value="top-full">Top, full width</option>
            <option value="top-center">Top, centered</option>
            <option value="top-left">Top left</option>
            <option value="top-right">Top right</option>
            <option value="bottom-full">Bottom, full width</option>
            <option value="bottom-center">Bottom, centered</option>
            <option value="bottom-left">Bottom left</option>
            <option value="bottom-right">Bottom right</option>
          </select>
        </label>
        <SliderRow label="Reference font size" display={`${settings.referenceFontScale ?? 100}%`} min={40} max={200} step={5} value={settings.referenceFontScale ?? 100} ariaLabel="Reference font size" accentCls="accent-rose-500" onChange={value => onChange({ referenceFontScale: value })} />
        <div className="grid grid-cols-2 gap-2.5">
          <ColorRow label="Reference color" value={settings.referenceColor || settings.textColor} ariaLabel="Reference text color" onChange={value => onChange({ referenceColor: value })} />
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-widest text-slate-400">Ref. background</span>
            <select aria-label="Reference background mode" value={settings.referenceBackground} onChange={event => onChange({ referenceBackground: event.target.value as ProjectionSettings['referenceBackground'] })} className={selectCls}>
              <option value="none">Transparent</option><option value="color">Solid color</option>
            </select>
          </label>
        </div>
        {settings.referenceBackground === 'color' && <ColorRow label="Background color" value={settings.referenceBgColor} ariaLabel="Reference background color" onChange={value => onChange({ referenceBgColor: value })} />}
      </Group>

      <Group title="Display Options" subtitle="What extra labels to show" icon={Eye} chipCls="border-emerald-800/70 bg-emerald-950/70 text-emerald-300" titleCls="text-emerald-300">
        <div className="space-y-2">
          {toggle('showVerseNumbers', 'Verse numbers')}
          {toggle('showBookName', 'Book name')}
          {toggle('showReference', 'Reference / title')}
        </div>
      </Group>
    </>
  );

  if (embedded) {
    return (
      <div className="p-4">
        <p className="mb-3 flex items-center gap-2 rounded-lg border border-violet-900/70 bg-violet-950/30 px-3 py-2 text-[11px] leading-relaxed text-violet-200/90">
          <Settings2 size={13} className="shrink-0" />
          Choose a shared background or follow the live Program feed.
          <button type="button" onClick={() => onChange({ ...DEFAULT_PROJECTION_SETTINGS })} title="Reset to defaults" className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md border border-violet-800 bg-violet-950 px-2 py-1 text-[10px] font-bold text-violet-200 transition hover:bg-violet-900">
            <RotateCcw size={11} /> Reset style
          </button>
        </p>
        <div className="grid gap-3 lg:grid-cols-2 [&>*:first-child]:lg:col-span-2">{groups}</div>
      </div>
    );
  }

  return (
    <div className="absolute top-0 right-0 h-full w-80 max-w-[90vw] bg-gray-900/98 backdrop-blur border-l border-gray-700 shadow-2xl z-40 flex flex-col animate-slide-in-right">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
        <h2 className="text-sm font-bold text-white flex items-center gap-2"><Settings2 size={15} className="text-blue-400" /> Shared display style</h2>
        <div className="flex items-center gap-1">
          <button onClick={() => onChange({ ...DEFAULT_PROJECTION_SETTINGS })} title="Reset to defaults" className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-400 hover:text-white"><RotateCcw size={14} /></button>
          {onClose && <button onClick={onClose} aria-label="Close settings" className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-400 hover:text-white"><X size={15} /></button>}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
        <p className="text-[11px] leading-relaxed text-gray-500">Choose a shared background or follow the live Program feed.</p>
        {groups}
      </div>
    </div>
  );
};
