import './takeFader.css';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';

export type MixerDeck={
  sources:{id:string;name:string}[];preview:string;program:string;ready:boolean;
  transitions:readonly string[];transition:string;muted:boolean;youtube:boolean;
  tint:number;textOnly:boolean;duration:number;position:number;
};

let level=0;
const listeners=new Set<()=>void>();
function watch(fn:()=>void){listeners.add(fn);return ()=>{listeners.delete(fn);};}
function publish(next:number){
  if(level===next)return;
  level=next;
  listeners.forEach(fn=>fn());
  window.electronAPI?.remotePublish?.({mixFade:level});
}
export function useProgramProgress(){
  return useSyncExternalStore(watch,()=>level);
}

// A gesture issues one take. Further samples scrub that take, including
// dragging back toward the outgoing picture. Release resumes the animation.
export function useManualFade(ready:boolean,take:()=>void){
  const gesture=useRef({active:false,timer:0});
  useEffect(()=>()=>{clearTimeout(gesture.current.timer);publish(0);},[]);
  return (value:number)=>{
    if(!Number.isFinite(value)||value<0||value>100)return;
    const g=gesture.current;
    clearTimeout(g.timer);
    const finish=()=>{g.active=false;publish(0);};
    if(value===0){finish();return;}
    if(!g.active){
      if(!ready)return;
      g.active=true;
      publish(value/100);
      take();
    }else publish(value/100);
    if(value===100)finish();
    else g.timer=window.setTimeout(finish,10000);
  };
}

export function TakeFader({ready,move,transition}:{ready:boolean;move:(value:number)=>void;transition:string}){
  const [value,setValue]=useState(0);
  const active=useRef(false);
  const sent=useRef(0);
  const keepAlive=useRef(0);
  const latest=useRef(0);
  const dispatch=useRef(move);
  dispatch.current=move;
  useEffect(()=>()=>clearInterval(keepAlive.current),[]);
  function change(n:number){
    const first=!active.current;
    if(first && !n)return;
    active.current=true;
    latest.current=Math.max(1,Math.min(99,n));
    setValue(n);
    if(first)keepAlive.current=window.setInterval(()=>dispatch.current(latest.current),3000);
    const now=performance.now();
    if(first || now-sent.current>=32){move(latest.current);sent.current=now;}
  }
  function finish(){
    if(!active.current)return;
    active.current=false;
    clearInterval(keepAlive.current);
    move(0);
    setValue(0);
  }
  return <div className="mg-fader" title="Drag to start the selected transition. Release to finish.">
    <div><span style={{textTransform:'capitalize'}}>{transition.replace('-',' ')}</span><b>{value?value+'%':'FADER'}</b></div>
    <input type="range" aria-label="Manual transition" min="0" max="100" value={value}
      disabled={!ready&&!active.current} onChange={e=>change(e.target.valueAsNumber)}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} onBlur={finish}
      onKeyUp={finish}/>
    <small>{transition==='cut'?'Drag to cut':'Release to finish'}</small>
  </div>;
}
