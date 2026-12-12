import React, { useRef, useState, useEffect } from 'react';
import { X, Image, RefreshCw, ZoomIn, ZoomOut, FastForward, Rewind, Monitor, Clock3, BookOpen, Play } from 'lucide-react';
import { DisplaySizeSettings } from '../types';
import { ProjectionSettingsPanel } from './ProjectionSettingsPanel';
import type { ProjectionSettings } from './projectionSettings';
import { HelpShortcut } from './HowToGuide';

interface DisplaySettingsProps {
  onClose: () => void;
  onClearCache?: () => void;
  onTimeFormatChange?: (use12Hour: boolean) => void; // notify parent when user toggles 12/24 hour format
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
    const saved = localStorage.getItem('use12HourFormat');
    return saved ? JSON.parse(saved) : false;
  });

  useEffect(() => {
    if (typeof onTimeFormatChange === 'function') {
      onTimeFormatChange(use12HourFormat);
    }
  }, [onTimeFormatChange, use12HourFormat]);
  const [sizes, setSizes] = useState<DisplaySizeSettings>(() => {
    const savedSizes = localStorage.getItem('displaySizes');
    const parsedSizes = savedSizes ? JSON.parse(savedSizes) : {};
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
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem('displaySizes', JSON.stringify(sizes));
    // Dispatch storage event for real-time updates
    window.dispatchEvent(new Event('storage'));
  }, [sizes]);

  const handleSplashUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        localStorage.setItem('splashImage', reader.result as string);
        alert('Custom splash screen image saved! Restart the app to see changes.');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleLogoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        localStorage.setItem('churchLogo', reader.result as string);
        window.dispatchEvent(new Event('storage'));
        alert('Church logo uploaded successfully!');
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

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-gray-800 p-4 sm:p-6 rounded-lg w-[min(96vw,1100px)] max-h-[92vh] overflow-y-auto custom-scrollbar">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h2 className="text-xl font-bold text-white">Display &amp; Background</h2>
            <p className="mt-1 text-xs text-gray-400">One place for screen assignments, projection backgrounds, and display styling.</p>
          </div>
          <div className="flex items-center gap-2">
            <HelpShortcut section="cameras" label="Display and background help" />
            <button onClick={onClose} aria-label="Close display settings" className="grid h-9 w-9 place-items-center text-gray-400 hover:text-white">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <section className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900/80">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-cyan-800/70 bg-cyan-950/70 text-cyan-300"><Monitor size={17} /></span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white">Screen assignments</h3>
                  <p className="mt-0.5 text-xs text-slate-400">Choose a display for each output. A shared screen shows whichever output is active.</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-[10px] font-semibold text-slate-400">{displays.filter(display => !display.isPrimary).length} secondary</span>
                <button type="button" onClick={onRefreshDisplays} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-200 transition hover:border-cyan-700 hover:bg-slate-700">
                  <RefreshCw size={12} /> Detect
                </button>
              </div>
            </header>
            <div className="grid gap-2.5 p-3 sm:grid-cols-2">
              <section className="min-w-0 rounded-lg border border-slate-700/80 bg-slate-950/50 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <Clock3 size={15} className="text-blue-300" />
                  <h4 className="flex-1 text-xs font-bold text-slate-100">Timer</h4>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${timerDisplay !== null ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>{timerDisplay !== null ? 'Assigned' : 'Not assigned'}</span>
                </div>
                <select aria-label="Timer display" value={timerDisplay ?? ''} onChange={event => onTimerDisplayChange(event.target.value ? Number(event.target.value) : null)} className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-white outline-none transition focus:border-cyan-500">
                  <option value="">Choose a secondary screen</option>
                  {displays.filter(display => !display.isPrimary).map(display => <option key={display.id} value={display.id}>{display.label}</option>)}
                </select>
                <button type="button" disabled={timerDisplay === null} onClick={() => { if (timerDisplay !== null) window.electronAPI?.testDisplay?.(timerDisplay, 'timer'); }} className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-700 px-2.5 text-[11px] font-semibold text-slate-300 transition hover:border-blue-700 hover:bg-blue-950/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test Timer display</button>
              </section>
              <section className="min-w-0 rounded-lg border border-slate-700/80 bg-slate-950/50 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <BookOpen size={15} className="text-cyan-300" />
                  <h4 className="flex-1 text-xs font-bold text-slate-100">Bible &amp; Songs</h4>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${bibleDisplay !== null ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>{bibleDisplay !== null ? 'Assigned' : 'Not assigned'}</span>
                </div>
                <select aria-label="Bible and Songs display" value={bibleDisplay ?? ''} onChange={event => onBibleDisplayChange(event.target.value ? Number(event.target.value) : null)} className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-white outline-none transition focus:border-cyan-500">
                  <option value="">Choose a secondary screen</option>
                  {displays.filter(display => !display.isPrimary).map(display => <option key={display.id} value={display.id}>{display.label}</option>)}
                </select>
                <button type="button" disabled={bibleDisplay === null} onClick={() => { if (bibleDisplay !== null) window.electronAPI?.testDisplay?.(bibleDisplay, 'bible'); }} className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-md border border-slate-700 px-2.5 text-[11px] font-semibold text-slate-300 transition hover:border-cyan-700 hover:bg-cyan-950/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"><Play size={11} /> Test Bible &amp; Songs display</button>
              </section>
            </div>
            {displays.filter(display => !display.isPrimary).length === 0 && <p role="status" className="border-t border-slate-800 px-4 py-2.5 text-xs text-amber-200">No secondary display detected. Connect one and choose Detect.</p>}
          </section>

          <ProjectionSettingsPanel settings={projectionSettings} onChange={onProjectionSettingsChange} embedded />

          {/* Splash Screen Settings */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white mb-2">Startup Splash Screen</h3>
            
            <div className="grid grid-cols-2 gap-3">
            <button 
              onClick={() => splashInputRef.current?.click()}
                className="bg-indigo-600 text-white px-4 py-2 rounded hover:bg-indigo-500 flex items-center justify-center text-sm"
              >
                <Image className="mr-2" size={16} />
                Upload Splash
              </button>
              
              <button 
                onClick={() => {
                  localStorage.removeItem('splashImage');
                  alert('Splash screen reset to default gradient background');
                }}
                className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-500 flex items-center justify-center text-sm"
              >
                <RefreshCw className="mr-2" size={16} />
                Reset Default
            </button>
            </div>
            <input
              ref={splashInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleSplashUpload}
            />
            
            <p className="text-xs text-gray-400 text-center">
              Custom splash images will override the default gradient background. 
              The gradient provides a modern, professional look.
            </p>
          </div>

          {/* Church Logo Settings */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white mb-2">Church Logo</h3>
            
            <div className="grid grid-cols-2 gap-3">
              <button 
                onClick={() => logoInputRef.current?.click()}
                className="bg-purple-600 text-white px-4 py-2 rounded hover:bg-purple-500 flex items-center justify-center text-sm"
              >
                <Image className="mr-2" size={16} />
                Upload Logo
              </button>
              
              <button 
                onClick={() => {
                  localStorage.removeItem('churchLogo');
                  // Force storage event to update all components
                  window.dispatchEvent(new StorageEvent('storage', {
                    key: 'churchLogo',
                    newValue: null,
                    oldValue: localStorage.getItem('churchLogo')
                  }));
                  alert('Church logo removed successfully!');
                }}
                className="bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-500 flex items-center justify-center text-sm"
              >
                <RefreshCw className="mr-2" size={16} />
                Remove Logo
              </button>
            </div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              onChange={handleLogoUpload}
              className="hidden"
            />
            
            <p className="text-xs text-gray-400 text-center">
              Upload your church logo to display on timer screens
            </p>
          </div>

          {/* Size Controls */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white mb-2">Size Controls</h3>
            
            {/* Grid Layout for Size Controls */}
            <div className="grid grid-cols-2 gap-3">
            {/* Timer Size */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="text-white text-sm mb-3 font-medium">Timer Size</div>
                <div className="flex items-center justify-center space-x-3">
                <button
                  onClick={() => adjustSize('timer', -10)}
                    className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease timer size"
                >
                    <ZoomOut size={16} />
                </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.timer}%</span>
                  </div>
                <button
                  onClick={() => adjustSize('timer', 10)}
                    className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase timer size"
                >
                    <ZoomIn size={16} />
                </button>
              </div>
            </div>

            {/* Alert Size */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="text-white text-sm mb-3 font-medium">Alert Size</div>
                <div className="flex items-center justify-center space-x-3">
                <button
                  onClick={() => adjustSize('alert', -10)}
                    className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease alert size"
                >
                    <ZoomOut size={16} />
                </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.alert}%</span>
                  </div>
                <button
                  onClick={() => adjustSize('alert', 10)}
                    className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase alert size"
                >
                    <ZoomIn size={16} />
                </button>
              </div>
            </div>

            {/* Alert Speed */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="text-white text-sm mb-3 font-medium">Alert Speed</div>
                <div className="flex items-center justify-center space-x-3">
                <button
                  onClick={() => adjustSize('alertSpeed', -10)}
                    className="bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease alert speed"
                >
                    <FastForward size={16} />
                </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.alertSpeed}%</span>
                  </div>
                <button
                  onClick={() => adjustSize('alertSpeed', 10)}
                    className="bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase alert speed"
                >
                    <Rewind size={16} />
                </button>
              </div>
            </div>

            {/* Next Program Size */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="text-white text-sm mb-3 font-medium">Up Next Size</div>
                <div className="flex items-center justify-center space-x-3">
                <button
                  onClick={() => adjustSize('nextProgram', -10)}
                    className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease up next size"
                >
                    <ZoomOut size={16} />
                </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.nextProgram}%</span>
                  </div>
                <button
                  onClick={() => adjustSize('nextProgram', 10)}
                    className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase up next size"
                >
                    <ZoomIn size={16} />
                </button>
              </div>
            </div>

              {/* Clock Size */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="text-white text-sm mb-3 font-medium">Clock Size</div>
                <div className="flex items-center justify-center space-x-3">
                  <button
                    onClick={() => adjustSize('clock', -10)}
                    className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease clock size"
                  >
                    <ZoomOut size={16} />
                  </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.clock}%</span>
                  </div>
                  <button
                    onClick={() => adjustSize('clock', 10)}
                    className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase clock size"
                  >
                    <ZoomIn size={16} />
                  </button>
                </div>
              </div>

              {/* Program Name Size */}
              <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
                <div className="flex justify-between items-center mb-3">
                  <div className="text-white text-sm font-medium">Program Name</div>
                  <button
                    onClick={() => setSizes(prev => ({ ...prev, showProgramName: !prev.showProgramName }))}
                    className={`p-1 rounded transition-colors ${sizes.showProgramName ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-400'}`}
                    title={sizes.showProgramName ? "Hide program name" : "Show program name"}
                  >
                    <Monitor size={14} />
                  </button>
                </div>
                <div className="flex items-center justify-center space-x-3">
                  <button
                    onClick={() => adjustSize('programName', -10)}
                    className="bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Decrease program name size"
                  >
                    <ZoomOut size={16} />
                  </button>
                  <div className="bg-gray-900 px-3 py-2 rounded-lg border border-gray-600 min-w-[50px] text-center">
                    <span className="text-white text-sm font-bold">{sizes.programName}%</span>
                  </div>
                  <button
                    onClick={() => adjustSize('programName', 10)}
                    className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white p-2 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl"
                    title="Increase program name size"
                  >
                    <ZoomIn size={16} />
                  </button>
                </div>
              </div>
            </div>

            {/* Time Format Setting */}
            <div className="bg-gradient-to-br from-gray-700 to-gray-800 p-4 rounded-lg border border-gray-600 shadow-lg">
              <div className="flex justify-between items-center mb-3">
                <div className="text-white text-sm font-medium">Clock Format</div>
                <span className="text-xs text-gray-400">{use12HourFormat ? '12-Hour Format' : '24-Hour Format'}</span>
              </div>
              <button
                onClick={toggleTimeFormat}
                className={`w-full py-2 px-4 rounded-lg font-medium transition-all duration-200 ${
                  use12HourFormat
                    ? 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white'
                    : 'bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white'
                }`}
                title="Toggle between 12-hour and 24-hour format"
              >
                {use12HourFormat ? '🕐 12-Hour (AM/PM)' : '⏰ 24-Hour Format'}
              </button>
              <p className="text-xs text-gray-400 mt-3 text-center">
                Click to toggle between 12-hour (AM/PM) and 24-hour time format
              </p>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-3">
            <button
              onClick={resetSizes}
                className="bg-gradient-to-r from-gray-600 to-gray-700 hover:from-gray-700 hover:to-gray-800 text-white px-4 py-3 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl flex items-center justify-center font-medium"
            >
                <RefreshCw className="mr-2" size={18} />
                Reset Sizes
            </button>
            
            {onClearCache && (
              <button
                onClick={onClearCache}
                  className="bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 text-white px-4 py-3 rounded-lg shadow-lg transition-all duration-200 hover:shadow-xl flex items-center justify-center font-medium"
                title="Clear cache and refresh"
              >
                  <RefreshCw className="mr-2" size={18} />
                Clear Cache
              </button>
            )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}