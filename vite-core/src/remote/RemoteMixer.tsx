import {useState} from 'react';
import {Link} from 'react-router-dom';
import {PinGate,ConnectionBadge} from './RemoteShell';
import {useRemoteState} from './useRemoteState';
import {TakeFader} from '../components/TakeFader';

const button='min-h-12 break-words rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-semibold active:bg-cyan-900';
function Slider({title,value,max,commit}:{title:string;value:number;max:number;commit:(n:number)=>void}){
  const [drag,setDrag]=useState<number|null>(null);
  const finish=()=>{if(drag!==null)commit(drag);setDrag(null);};
  return <label className="block text-sm text-slate-300">{title} <strong>{drag??value}</strong>
    <input className="block h-11 w-full touch-none accent-cyan-400" type="range" min={0} max={max} value={drag??value}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onChange={e=>setDrag(e.target.valueAsNumber)}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish} onPointerCancel={()=>setDrag(null)}/>
  </label>;
}

export default function RemoteMixer(){
  const conn=useRemoteState();
  const deck=conn.state.mixerDeck;
  const send=(action:string,id?:string,value?:number)=>conn.sendCommand('mixer',action,{id,value});
  return <PinGate conn={conn}>
    <div className="min-h-dvh bg-slate-950 text-white">
      <main className="mx-auto max-w-xl space-y-4 p-4 text-sm">
        <header className="flex items-center justify-between gap-2"><Link className="text-cyan-300" to="/remote">Back</Link><h1 className="text-base font-bold">Display &amp; Background</h1><ConnectionBadge connected={conn.connected}/></header>
        {deck?<fieldset disabled={!conn.connected} className="min-w-0 space-y-4 disabled:opacity-50">
          <div className="grid grid-cols-2 gap-2">
            <div className="break-words rounded-lg border border-cyan-800 bg-cyan-950 p-3"><small className="block text-cyan-300">PREVIEW</small>{deck.preview}</div>
            <div className="break-words rounded-lg border border-rose-800 bg-rose-950 p-3"><small className="block text-rose-300">PROGRAM</small>{deck.program}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Take live transition" className={button} value={deck.transition} onChange={e=>send('transition',e.target.value)}>{deck.transitions.map(t=><option key={t}>{t}</option>)}</select>
            <button className="rounded-lg bg-emerald-700 text-base font-bold disabled:opacity-40" disabled={!deck.ready} onClick={()=>send('take')}>Take live</button>
          </div>
          <TakeFader transition={deck.transition} ready={deck.ready} move={n=>send('fade',undefined,n)}/>
          {deck.youtube && <section>
            <Slider title="YouTube preview (seconds)" value={deck.position} max={Math.ceil(deck.duration)} commit={n=>send('seek',undefined,n)}/>
            <div className="grid grid-cols-2 gap-2"><button className={button} onClick={()=>send('play')}>Play preview</button><button className={button} onClick={()=>send('pause')}>Pause</button></div>
          </section>}
          <h2 className="font-semibold text-cyan-300">Select a source to preview</h2>
          <div className="grid grid-cols-2 gap-2">{deck.sources.map(s=><button key={s.id} className={button} onClick={()=>send('preview',s.id)}>{s.name}</button>)}</div>
          <Slider title="Preview overlay (%)" max={100} value={deck.tint} commit={n=>send('tint',undefined,n)}/>
          <select aria-label="Overlay visibility" className={button+' w-full'} value={deck.textOnly?'text':'always'} onChange={e=>send('visibility',e.target.value)}>
            <option value="always">Always</option><option value="text">Bible &amp; lyrics only</option>
          </select>
          <div className="grid grid-cols-2 gap-2"><button className={button} onClick={()=>send('mute')}>{deck.muted?'Unmute':'Mute'} program</button>
            <button className={button} onClick={()=>conn.sendCommand('transcribe',conn.state.transcribe?.isListening?'stop':'start')}>{conn.state.transcribe?.isListening?'Stop':'Start'} transcription</button>
          </div>
        </fieldset>:<p>Waiting for the desktop mixer...</p>}
      </main>
    </div>
  </PinGate>;
}
