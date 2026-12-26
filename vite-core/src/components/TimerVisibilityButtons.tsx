import { useTimerOverlay, setTimerOverlay } from './timerOverlay';
export function TimerVisibilityButtons({ compact = false, onChange }: { compact?: boolean; onChange?: () => void }) {
  const mode = useTimerOverlay();
  const options = [{value:'auto',label:'Auto'},{value:'hidden',label:'Hide'},{value:'shown',label:'Show'}] as const;
  return <div role="group" aria-label="Timer visibility" className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1">
    <span className="px-1 text-[10px] font-semibold text-slate-400">{compact ? 'Timer' : 'Timer on display'}</span>
    {options.map(o=><button key={o.value} type="button" title={o.value==='auto'?'Show only active timers':o.value==='hidden'?'Hide timer, keep background':'Always display timer'} aria-pressed={mode===o.value} onClick={()=>{setTimerOverlay(o.value);onChange?.();}} className={`rounded px-2 py-1.5 text-xs font-semibold ${mode===o.value?'bg-cyan-700 text-white':'text-slate-300 hover:bg-slate-800'}`}>{o.label}</button>)}
  </div>;
}
