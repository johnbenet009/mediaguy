import { useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import type { YouTubeStatus, YouTubeCommand } from './youtubePlayback.js';

function timestamp(value:number) {
  const total=Math.max(0,Math.floor(value||0));
  const sec=String(total%60).padStart(2,'0');
  const min=Math.floor(total/60);
  return min<60?min+':'+sec:Math.floor(min/60)+':'+String(min%60).padStart(2,'0')+':'+sec;
}
const button='grid h-8 w-8 shrink-0 place-items-center rounded border border-slate-700 bg-slate-900 text-slate-100 hover:bg-cyan-900 disabled:opacity-40';
export function YouTubeTransport({status,onCommand,playlist,muted,onMute,volume,onVolume}:{status:YouTubeStatus|null;onCommand:(command:YouTubeCommand)=>void;playlist:boolean;muted?:boolean;onMute?:()=>void;volume?:number;onVolume?:(v:number)=>void}) {
  const [scrub,setScrub]=useState<number|null>(null);
  const {time=0,duration=0,state=-1,ready=false}=status||{};
  const seek=(value:number)=>{setScrub(null);onCommand({action:'seek',time:value});};
  const playing=state===1||state===3;
  return <div className="space-y-1 rounded border border-slate-800 bg-slate-950 p-2">
    <div className="flex flex-wrap items-center gap-1.5">
      {playlist&&<button type="button" title="Previous video" aria-label="Previous video" className={button} disabled={!ready} onClick={()=>onCommand({action:'previous'})}><SkipBack size={14}/></button>}
      <button type="button" title={playing?'Pause':'Play'} aria-label={playing?'Pause':'Play'} className={button} disabled={!ready} onClick={()=>onCommand({action:playing?'pause':'play'})}>{playing?<Pause size={15}/>:<Play size={15}/>}</button>
      {playlist&&<button type="button" title="Next video" aria-label="Next video" className={button} disabled={!ready} onClick={()=>onCommand({action:'next'})}><SkipForward size={14}/></button>}
      <input type="range" min={0} max={Math.max(1,duration)} step={0.1} value={Math.min(Math.max(1,duration),scrub??time)} disabled={!ready||!duration} aria-label="Seek video" onPointerDown={()=>setScrub(time)} onChange={e=>{const v=Number(e.target.value);if(scrub===null)seek(v);else setScrub(v);}} onPointerUp={e=>seek(Number(e.currentTarget.value))} onPointerCancel={()=>setScrub(null)} className="min-w-16 flex-1 accent-cyan-500"/>
      <span className="shrink-0 text-[10px] tabular-nums text-slate-300">{timestamp(scrub??time)} / {duration?timestamp(duration):'—'}</span>
      {onMute&&<button type="button" aria-label={muted?'Unmute program audio':'Mute program audio'} title={muted?'Unmute program audio':'Mute program audio'} onClick={onMute} className={button}>{muted?<VolumeX size={15}/>:<Volume2 size={15}/>}</button>}
      {onVolume&&<input aria-label="Program volume" title="Program volume" type="range" min={0} max={1} step={.05} value={volume??1} onChange={e=>onVolume(Number(e.target.value))} className="w-14 accent-cyan-500"/>}
    </div>
    {status?.error?<p className="text-xs text-amber-200" role="alert">{status.error}</p>:status?.blocked?<p className="text-xs text-amber-200" role="status">Press Play to start the video.</p>:!ready?<p className="text-[10px] text-slate-400">Preparing video…</p>:null}
  </div>;
}
