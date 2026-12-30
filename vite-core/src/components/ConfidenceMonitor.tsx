import { opacityOf } from './mixerColor';
import { useEffect, useState } from 'react';
import { useRemoteState } from '../remote/useRemoteState';

export default function ConfidenceMonitor() {
  const {state} = useRemoteState();
  const [clock,setClock] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 500); return () => window.clearInterval(timer); }, []);
  useEffect(()=>{
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')void window.electronAPI?.closeConfidenceMonitor?.()};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[]);
  const feed=state.cameraMixer;
  const transparent=feed?.programSourceType==='color' && opacityOf(feed.programSolidColor)<100;
  const timer = state.timer;
  const seconds = timer?.isRunning && !timer.isPaused && state.timerDeadline ? Math.max(0,Math.ceil((state.timerDeadline-clock)/1000)) : (timer?.minutes || 0)*60+(timer?.seconds || 0);
  return <main data-projection-alpha={transparent} className="fixed inset-0 flex flex-col overflow-hidden p-[4vw] text-white" style={{backgroundColor:transparent?(feed?.programTextOnly?"transparent":feed?.programSolidColor):"#020617",textShadow:transparent?"0 2px 5px #000,0 0 2px #000":undefined}}><header className="flex justify-between text-[3vw] text-slate-400"><span>STAGE CONFIDENCE</span><span>{new Date(clock).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span></header><div className="flex flex-1 flex-col items-center justify-center text-center"><p className="text-[4vw] text-slate-300">{timer?.programName || 'No active programme'}</p><p className={`font-mono font-bold leading-none text-[min(24vw,44vh)] ${seconds <= 60 ? 'text-red-400' : 'text-green-400'}`}>{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</p><p className="text-[3vw]">{timer?.isPaused ? 'PAUSED' : timer?.isRunning ? 'RUNNING' : 'READY'}</p></div><footer className="grid grid-cols-2 gap-4 border-t border-slate-700 pt-4 text-[2.5vw]"><div><span className="text-slate-400">UP NEXT</span><p>{state.nextProgram?.name || state.auto?.transition?.programName || '—'}</p></div><div><span className="text-slate-400">MESSAGE</span><p>{state.alert?.show ? state.alert.message : '—'}</p></div></footer></main>;
}
