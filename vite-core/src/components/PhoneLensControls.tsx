import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { clampZoom, type CameraFacing, type PhoneControl } from '../remote/phoneCameraControls.js';

export function PhoneLensControls({control,onFacing,onDevice,onZoom,label='Phone camera',compact=false}:{control:PhoneControl;onFacing:(facing:CameraFacing)=>void;onDevice?:(id:string)=>void;onZoom:(zoom:number)=>void;label?:string;compact?:boolean}) {
  const [draft,setDraft]=useState(control.zoom);
  const current=useRef(control.zoom);
  const timer=useRef<number>();
  const send=useRef(onZoom);send.current=onZoom;
  useEffect(()=>{current.current=control.zoom;setDraft(control.zoom);if(control.busy)window.clearTimeout(timer.current);},[control.zoom,control.deviceId,control.facing,control.busy,control.error]);
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  const change=(value:number)=>{
    const zoom=clampZoom(value,control.min,control.max,control.step);
    current.current=zoom;setDraft(zoom);window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>send.current(zoom),90);
  };
  const amount=Math.max(control.step,Math.ceil(.2/control.step-1e-8)*control.step);
  const selected=control.deviceId&&control.devices?.some(d=>d.id===control.deviceId)&&onDevice?'device:'+control.deviceId:control.facing;
  const button='flex shrink-0 items-center justify-center rounded border border-slate-700 bg-slate-950 text-cyan-100 hover:bg-cyan-900 disabled:opacity-35 '+(compact?'h-8 min-w-8':'h-11 min-w-11');
  return <div className="min-w-0 space-y-1" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
    <div className="flex min-w-0 items-center gap-1">
      <select aria-label={label+' lens'} title="Select available camera lens" value={selected} disabled={control.busy} onChange={e=>{window.clearTimeout(timer.current);const v=e.target.value;if(v.startsWith('device:'))onDevice?.(v.slice(7));else onFacing(v as CameraFacing);}} className={'min-w-0 flex-1 truncate rounded border border-slate-700 bg-slate-950 px-1.5 text-white '+(compact?'h-8 text-xs':'h-11 text-sm')}>
        <option value="environment">Back camera</option><option value="user">Front camera</option>
        {!!control.devices?.length&&onDevice&&<optgroup label="Available lenses">{control.devices.map(d=><option key={d.id} value={'device:'+d.id}>{d.label}</option>)}</optgroup>}
      </select>
      <div className="flex shrink-0 items-center gap-0.5">
        <button type="button" title="Zoom out" aria-label={'Zoom out '+label} disabled={control.busy||draft<=control.min+.0001} onClick={()=>change(current.current-amount)} className={button}><Minus size={16}/></button>
        <button type="button" title="Reset zoom" aria-label={'Reset zoom '+label} disabled={control.busy} onClick={()=>change(Math.max(control.min,Math.min(control.max,1)))} className={button+' px-1 text-xs font-bold tabular-nums'}>{draft.toFixed(1)}×</button>
        <button type="button" title="Zoom in" aria-label={'Zoom in '+label} disabled={control.busy||draft>=control.max-.0001} onClick={()=>change(current.current+amount)} className={button}><Plus size={16}/></button>
      </div>
    </div>
    {(control.busy||control.error||!compact)&&<div role="status" className="text-xs text-slate-400">{control.busy?'Switching lens…':control.error|| (control.mode==='native'?'Camera zoom':'Digital zoom · cropped picture')}</div>}
  </div>;
}
