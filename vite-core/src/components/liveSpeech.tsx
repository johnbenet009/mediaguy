import {useEffect, useState, useSyncExternalStore} from 'react';
import {LiveCaptionOverlay,captionBackground,captionFonts,defaultCaptionStyle,readCaptionStyle} from './LiveCaptionOverlay';
import {NewsTickerOverlay} from './NewsTickerOverlay';
import type {ComponentProps} from 'react';

let state = {style:readCaptionStyle(),preview:false, project:false, language:'en', listening:false, preparing:false, error:'', notice:'', text:''};
const subscribers = new Set<()=>void>();
function subscribe(fn:()=>void) {
  subscribers.add(fn);
  return ()=>{ subscribers.delete(fn); };
}
function update(patch:Partial<typeof state>) {
  const previous = state;
  state = {...state,...patch};
  const audience = state.project ? state.text : '';
  if ((audience && state.style!==previous.style) || audience !== (previous.project ? previous.text : '')) {
    window.electronAPI?.remotePublish?.({caption:{enabled:!!audience,text:audience,style:state.style}});
  }
  subscribers.forEach(fn=>fn());
}

let command: ((action:string)=>void) | undefined;
let expiry:number | undefined;
let generation=0;
let pending:string | undefined;
let busy=false;
let failed=false;

// Only translate the newest utterance waiting behind a running request.
async function translate() {
  if (busy || pending===undefined || failed) return;
  busy=true;
  const token=generation;
  const text=pending;
  pending=undefined;
  try {
    const api=window.electronAPI?.translateLiveCaption;
    if (!api) throw Error();
    const result=await api({language:state.language,text});
    if (generation===token) update({text:result,notice:''});
  } catch {
    if (generation===token) {
      failed=true;
      update({text:'',notice:'Translation unavailable. Check Chrome and the language download, or select English.'});
    }
  } finally {
    window.setTimeout(()=>{if(generation===token){busy=false;void translate();}},250);
  }
}

function configure(patch:Partial<typeof state>) {
  const next={...state,...patch};
  const active=next.listening && (next.preview || next.project);
  if(!active || next.language!==state.language || !state.listening || !(state.preview||state.project)) {
    generation++;
    clearTimeout(expiry);
    failed=false;
    busy=false;
    const prepare=active && next.language!=='en';
    pending=prepare?'':undefined;
    update({...patch,text:'',notice:prepare?'Preparing translation in Chrome...':''});
    if(prepare) void translate();
  } else update(patch);
}

export function captionSpeech(value:string) {
  if(!state.listening || !(state.preview || state.project) || !value.trim()) return;
  clearTimeout(expiry);
  expiry=window.setTimeout(()=>{
    generation++;
    pending=undefined;
    busy=false;
    update({text:''});
  },6000);
  const text=value.slice(-320);
  if(state.language==='en') update({text});
  else {
    pending=text;
    if(!busy && !failed) void translate();
  }
}

export function useSpeechBridge(listening:boolean, preparing:boolean, error:string, handler:{current:(request:{action?:string})=>void}) {
  useEffect(()=>{
    command=action=>handler.current({action});
    return ()=>{command=undefined;configure({listening:false,preparing:false});};
  },[handler]);
  useEffect(()=>configure({listening,preparing,error}),[listening,preparing,error]);
  return {showLiveCaptions:useSyncExternalStore(subscribe,()=>state.project),setShowLiveCaptions:(project:boolean)=>configure({project})};
}

function changeStyle(patch:Partial<typeof state.style>){
  const style={...state.style,...patch};
  update({style});
  try {localStorage.setItem('captionStyle',JSON.stringify(style));} catch { /* Session only */ }
}

export function MixerSpeechControls(){
  const s=useSyncExternalStore(subscribe,()=>state);
  const [open,setOpen]=useState(false);
  const running=s.listening||s.preparing;
  return <>
    <button type="button" aria-pressed={running} className={running?'bg-emerald-950':''} onClick={()=>command?.(running?'stop':'start')}>{s.preparing?'Cancel':running?'Stop':'Start'} transcription</button>
    <div className="relative" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
      <button type="button" className="rounded border px-2 py-1.5 text-xs font-semibold" style={{borderColor:'var(--line)',color:s.error?'#ef4444':s.project?'var(--accent)':undefined}} aria-expanded={open} title={s.error||s.notice} onClick={()=>setOpen(!open)}>CC {s.project?(s.listening?'On air':'Projection'):s.preview?'Preview':'Captions'} {(s.error||s.notice)?'!':''}</button>
      {open && <div tabIndex={-1} className="absolute top-full right-0 z-50 mt-1 grid max-h-[65vh] w-64 overflow-y-auto gap-3 rounded-lg border p-4 text-xs shadow-xl" style={{background:'var(--surface)',borderColor:'var(--line)',color:'var(--ink)'}}>
        <strong>Live captions</strong>
        <label><input type="checkbox" checked={s.preview} onChange={e=>configure({preview:e.target.checked})}/> Preview</label>
        <label><input type="checkbox" checked={s.project} onChange={e=>configure({project:e.target.checked})}/> Program &amp; projection</label>
        <label>Caption language<select className="mt-1 w-full rounded p-2" style={{background:'var(--control)'}} value={s.language} onChange={e=>configure({language:e.target.value})}>
          {Object.entries({en:'English (original)',fr:'French',es:'Spanish',pt:'Portuguese',de:'German',ar:'Arabic',zh:'Chinese'}).map(([code,name])=><option key={code} value={code}>{name}</option>)}
        </select></label>
        <label>Font<select aria-label="Caption font" className="mt-1 w-full rounded p-2" style={{background:'var(--control)'}} value={s.style.font} onChange={e=>changeStyle({font:e.target.value})}>
          {captionFonts.map(font=><option key={font}>{font}</option>)}
        </select></label>
        <label>Maximum lines
          <select aria-label="Maximum caption lines" className="mt-1 w-full rounded p-2" style={{background:'var(--control)'}} value={s.style.lines} onChange={e=>changeStyle({lines:Number(e.target.value)})}>
            <option value="1">1 line</option>
            <option value="2">2 lines</option>
            <option value="3">3 lines</option>
          </select>
        </label>
        <p style={{color:'var(--soft)'}}>Older lines roll off as new words appear. The full transcript is kept.</p>
        <label>Size <output>{Math.round(s.style.size/3*100)}%</output>
          <input aria-label="Caption size" className="block w-full" type="range" min="1.5" max="6" step="0.15" value={s.style.size} onChange={e=>changeStyle({size:e.target.valueAsNumber})}/>
        </label>
        <div className="flex justify-between">
          <label>Text <input type="color" aria-label="Caption text color" value={s.style.color} onChange={e=>changeStyle({color:e.target.value})}/></label>
          <label>Background <input type="color" aria-label="Caption background color" value={s.style.background} onChange={e=>changeStyle({background:e.target.value})}/></label>
        </div>
        <label>Background opacity <output>{s.style.backgroundOpacity}%</output>
          <input aria-label="Caption background opacity" className="block w-full" type="range" min="0" max="100" step="1" value={s.style.backgroundOpacity} onChange={e=>changeStyle({backgroundOpacity:e.target.valueAsNumber})}/>
        </label>
        <div className="rounded p-2 text-center font-semibold" style={{fontFamily:s.style.font,fontSize:s.style.size*5,color:s.style.color,background:captionBackground(s.style)}}>Live captions</div>
        <button type="button" onClick={()=>changeStyle(defaultCaptionStyle)}>Reset caption style</button>
        <p style={{color:'var(--soft)'}}>{s.error||s.notice||(!running?'Start transcription to caption English speech. ':'')+(s.language==='en'?'Only new speech appears.':'Chrome may download a language pack on first use.')}</p>
      </div>}
    </div>
  </>;
}

export function MixerCaptions({preview=false,ticker,projecting}:{projecting:boolean;preview?:boolean;ticker?:ComponentProps<typeof NewsTickerOverlay>['ticker']}) {
  const s=useSyncExternalStore(subscribe,()=>state);
  const enabled=!projecting && !!s.text && (preview?s.preview:s.project);
  return <>
    {!preview && <NewsTickerOverlay ticker={ticker} captionActive={enabled}/>}
    <LiveCaptionOverlay caption={{enabled,text:s.text,style:s.style}}/>
  </>;
}
