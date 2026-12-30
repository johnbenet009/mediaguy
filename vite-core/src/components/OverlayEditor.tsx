import { useState, useEffect, useRef } from 'react';
import { Camera, ImagePlus, Play, Square, Trash2, X, Check } from 'lucide-react';
import { NewsTickerOverlay } from './NewsTickerOverlay';
import { SermonCard,styles,backgrounds,defaultColour } from './SermonCard';
import { sermonFonts,DEFAULT_TICKER,hasTickerContent,normalizeTicker,normalizeSermon,type NewsTicker,type Sermon } from './newsTickerState.js';

const read=(key:string)=>{try{return JSON.parse(localStorage.getItem('mediaguy.'+key)||'null')}catch{return null}};
type Preset={name:string;id:string;ticker:NewsTicker};
const sample=normalizeSermon({name:'Pastor Daniel James',title:'Walking by Faith',reference:'2 Corinthians 5:7'});
const sampleMini=normalizeSermon({name:'Pastor Daniel',title:'Walking by Faith',reference:'2 Cor. 5:7'});
async function prepare(src:string){
  if(!src)return '';
  const image=new Image();image.src=src;await image.decode();
  const ratio=Math.min(1,560/Math.max(image.width,image.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(image.width*ratio));
  canvas.height=Math.max(1,Math.round(image.height*ratio));
  const context=canvas.getContext('2d');
  if(!context)throw Error('Unable to resize this photo.');
  context.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [.87,.74,.6,.45,.3]){
    const value=canvas.toDataURL('image/jpeg',quality);
    if(value.length<=180000)return value;
  }
  throw Error('Choose a smaller picture.');
}

export function OverlayEditor({open,live,onClose,onLiveChange}:{
 open:boolean;live:NewsTicker|null;onClose:()=>void;onLiveChange:(t:NewsTicker|null)=>void
}){
 const [speaker,setSpeaker]=useState(()=>normalizeSermon(read('sermonDraft')));
 const [draft,setDraft]=useState(()=>normalizeTicker(read('newsTickerDraft')));
 const [sermon,setSermon]=useState(true);
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [name,setName]=useState('');
 const [presets,setPresets]=useState<Preset[]>(()=>{
   const raw=read('newsTickerPresets');
   return Array.isArray(raw)?raw.filter(p=>p?.ticker&&typeof p.name==='string').slice(0,50):[];
 });
 const file=useRef<HTMLInputElement>(null);
 const generation=useRef(0);
 const currentLive=useRef(live);currentLive.current=live;
 useEffect(()=>{
   try{
     localStorage.setItem('mediaguy.newsTickerDraft',JSON.stringify({...draft,enabled:false}));
     localStorage.setItem('mediaguy.sermonDraft',JSON.stringify(speaker));
     localStorage.setItem('mediaguy.newsTickerPresets',JSON.stringify(presets));
   }catch{setMessage('Storage is full. Remove unused saved designs to save these changes.')}
 },[draft,speaker,presets]);
 useEffect(()=>{
   if(!open)return;
   const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();onClose()}};
   window.addEventListener('keydown',escape,true);
   return ()=>window.removeEventListener('keydown',escape,true);
 },[open,onClose]);
 useEffect(()=>{
   window.electronAPI?.remotePublish?.({newsTicker:live||{...DEFAULT_TICKER}});
 },[live]);
 if(!open)return null;
 const patch=(changes:Partial<NewsTicker>)=>setDraft(s=>normalizeTicker({...s,...changes}));
 const edit=(changes:Partial<Sermon>)=>setSpeaker(s=>normalizeSermon({...s,...changes}));
 const image=sermon?speaker.image:draft.image;
 const photo=(src:string)=>sermon?edit({image:src}):patch({image:src});
 const hasSpeaker=Boolean(speaker.name.trim()||speaker.title.trim()||speaker.reference.trim());
 const ready=sermon?hasSpeaker:hasTickerContent(draft);
 const tickLive=!!live?.enabled,cardLive=!!live?.sermon;
 const active=sermon?cardLive:tickLive;
 const preview:NewsTicker=sermon?{...(live||DEFAULT_TICKER),sermon:hasSpeaker?speaker:{...speaker,name:sample.name,title:sample.title,reference:sample.reference}}:{...draft,enabled:true,sermon:live?.sermon};
 const update=(value:NewsTicker)=>onLiveChange(value.enabled||value.sermon?value:null);
 const stop=()=>{
   generation.current++;
   setBusy(false);
   update(sermon?{...(live||DEFAULT_TICKER),sermon:undefined}:{...DEFAULT_TICKER,sermon:live?.sermon});
 };
 const apply=async()=>{
   const token=++generation.current;
   setBusy(true);setMessage('');
   try{
     const src=await prepare(image);
     if(token!==generation.current)return;
     const prior=currentLive.current||DEFAULT_TICKER;
     update(sermon?{...prior,sermon:{...speaker,image:src}}:{...draft,enabled:true,image:src,revision:Date.now(),sermon:prior.sermon});
   }catch{setMessage('Photo unavailable. Reopen it or remove it before going live.')}
   finally{if(token===generation.current)setBusy(false)}
 };
 const save=()=>{
   const ticker=sermon?{...DEFAULT_TICKER,sermon:speaker}:{...draft,enabled:false,sermon:undefined};
   setPresets(old=>[{id:crypto.randomUUID(),name:name.trim(),ticker},...old].slice(0,50));setName('');
 };
 const field=(label:string,value:string,max:number,placeholder:string,change:(v:string)=>void)=>
   <label>{label}<input value={value} maxLength={max} placeholder={placeholder} onChange={e=>change(e.target.value)}/></label>;
 const range=(label:string,value:number,min:number,max:number,fn:(x:number)=>void,suffix='%')=>
   <label><span className="flex justify-between">{label}<span className="font-mono text-cyan-300">{value}{suffix}</span></span>
   <input type="range" value={value} min={min} max={max} onChange={e=>fn(+e.target.value)}/></label>;
 return <div className="mg-studio fixed inset-0 z-[100] grid place-items-center bg-black/75 p-3" onMouseDown={e=>{if(e.currentTarget===e.target)onClose()}}>
  <section role="dialog" aria-modal="true" aria-label="Sermon and ticker" className="flex max-h-[96vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0b1220] text-slate-100 shadow-2xl">
   <header className="flex shrink-0 items-center gap-3 border-b border-slate-700 px-5 py-3">
    <h2 className="mr-auto text-lg font-bold">Audience overlays</h2>
    <div className="flex rounded-lg bg-black/35 p-1 text-sm font-semibold">
     {[true,false].map(tab=><button key={String(tab)} aria-pressed={sermon===tab} disabled={busy} className={'rounded-md px-4 py-2 '+(sermon===tab?'bg-slate-700 text-white':'text-slate-400')} onClick={()=>{setSermon(tab);setMessage('');setName('')}}>{tab?'Sermon':'Announcements'}{(tab?cardLive:tickLive)&&<span className="ml-2 text-xs text-emerald-300">● Live</span>}</button>)}
    </div><button title="Close studio" onClick={onClose} className="rounded p-2 hover:bg-slate-800"><X size={19}/></button>
   </header>
   <div className="grid min-h-0 items-start gap-5 overflow-auto p-5 md:grid-cols-[minmax(280px,2fr)_minmax(0,3fr)]">
    <div className="space-y-4">
     {sermon?<>{field('Preacher name',speaker.name,76,sample.name,v=>edit({name:v}))}
       {field('Sermon title',speaker.title,140,sample.title,v=>edit({title:v}))}
       {field('Bible reference (optional)',speaker.reference,80,sample.reference,v=>edit({reference:v}))}</>:
       <>{field('Headline',draft.title,150,'Church notices',title=>patch({title}))}
       <label>Announcement<textarea rows={3} value={draft.message} maxLength={1800} onChange={e=>patch({message:e.target.value})} placeholder="Add the message for your congregation"/></label>
       {field('Date or time',draft.date,100,'Sunday at 9 am',date=>patch({date}))}</>}
     <div className="rounded-xl border border-slate-700 p-3">
       <div className="flex items-center gap-3">
         {image?<img alt="Selected" src={image} className="h-14 w-14 rounded-full object-cover" style={{objectPosition:'50% '+(sermon?speaker.focus:50)+'%'}}/>:<div className="grid h-12 w-12 place-items-center rounded-full bg-slate-800 text-slate-400"><Camera size={22}/></div>}
         <div className="min-w-0 flex-1"><h3 className="mb-1 text-xs font-semibold">{sermon?'Preacher portrait':'Picture'} <span className="text-slate-400">(optional)</span></h3>
         <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" ref={file} style={{display:'none'}} onChange={async e=>{
           const chosen=e.target.files?.[0];e.target.value='';if(!chosen)return;
           const url=URL.createObjectURL(chosen);setBusy(true);
           try{photo(await prepare(url));setMessage('')}catch{setMessage('Choose a readable JPG, PNG or WebP photo.')}finally{URL.revokeObjectURL(url);setBusy(false)}
         }}/>
         <button disabled={busy} onClick={()=>file.current?.click()} className="inline-flex items-center gap-2 text-xs font-bold text-cyan-300"><ImagePlus size={15}/>{image?'Replace':'Upload photo'}</button></div>
         {image&&<button title="Remove photo" onClick={()=>photo('')}><X size={16}/></button>}
       </div>
       {sermon&&image&&<div className="mt-2">{range('Vertical crop',speaker.focus,0,100,focus=>edit({focus}))}</div>}
     </div>
     {sermon?<><div className="grid grid-cols-3 gap-2">{(['left','center','right'] as const).map(align=><button key={align} className="mg-choice capitalize" aria-pressed={speaker.align===align} onClick={()=>edit({align})}>{align}</button>)}</div>
     {range('Card size',speaker.scale,55,155,scale=>edit({scale}))}
     <div className="space-y-3 rounded-xl border border-slate-700 p-3">
       <div className="flex items-center justify-between"><label className="flex items-center">Card background <input aria-label="Card background" type="color" value={speaker.cardColor||backgrounds[speaker.style]} onChange={e=>edit({cardColor:e.target.value})}/></label>
       <button type="button" className="text-xs text-cyan-300" onClick={()=>edit({cardColor:'',cardWidth:0,cardOpacity:100,scale:100})}>Reset card</button></div>
       {range('Background opacity',speaker.cardOpacity,0,100,cardOpacity=>edit({cardOpacity}))}
       <label><input type="checkbox" checked={!!speaker.cardWidth} onChange={e=>edit({cardWidth:e.target.checked?50:0})}/> Set card width</label>
       {!!speaker.cardWidth&&range('Width',speaker.cardWidth,30,92,cardWidth=>edit({cardWidth}))}
     </div>
     {([['nameStyle','Preacher name'],['titleStyle','Sermon title'],['referenceStyle','Bible reference']] as const).map(([key,label])=>{
       const line=speaker[key];
       const change=(v:Partial<typeof line>)=>edit({[key]:{...line,...v}});
       return <fieldset key={key} className="space-y-2 rounded-xl border border-slate-700 p-3">
         <legend className="px-1 text-xs font-bold text-cyan-100">{label}</legend>
         <div className="flex items-center gap-2">
          <select aria-label={label+' font'} value={line.font} onChange={e=>change({font:e.target.value})}>{sermonFonts.map(font=><option key={font} style={{fontFamily:font}}>{font}</option>)}</select>
          <input type="color" aria-label={label+' colour'} value={line.color||defaultColour(speaker,key)} onChange={e=>change({color:e.target.value})}/>
          <button className="text-xs text-cyan-300" onClick={()=>change({font:sermonFonts[0],size:100,color:''})}>Reset</button>
         </div>
         {range(label+' size',line.size,50,180,size=>change({size}))}
       </fieldset>
     })}</>:<>
       <div className="grid grid-cols-2 gap-3">
        <label>Placement<select value={draft.position} onChange={e=>patch({position:e.target.value as NewsTicker['position']})}><option value="bottom">Bottom</option><option value="top">Top</option></select></label>
        <label>Motion<select value={draft.mode} onChange={e=>patch({mode:e.target.value as NewsTicker['mode']})}><option value="scroll">Scrolling</option><option value="static">Fixed text</option></select></label>
        <label>Text colour <input type="color" value={draft.foreground} onChange={e=>patch({foreground:e.target.value})}/></label>
        <label>Background <input type="color" value={draft.background} onChange={e=>patch({background:e.target.value})}/></label>
       </div>
       {draft.mode==='scroll'&&range('Speed',draft.speed,20,240,speed=>patch({speed}),'')}
       {range('Text size',draft.size,20,76,size=>patch({size}),'')}
       {range('Opacity',draft.opacity,0,100,opacity=>patch({opacity}))}
     </>}
    </div>
    <div className="min-w-0 space-y-3 self-start md:sticky md:top-0">
      <div className="mg-preview relative aspect-video overflow-hidden rounded-xl border border-slate-700">
       <span className="absolute left-3 top-3 rounded bg-black/45 px-2 py-1 text-[10px] font-bold uppercase tracking-widest">{sermon&&!ready?'Sample layout':'Preview'}</span>
       <NewsTickerOverlay ticker={preview}/>
      </div>
      {sermon&&<div className="grid grid-cols-4 gap-2">{styles.map(([style,label])=>
        <button key={style} onClick={()=>edit({style,align:style==='cinema'?'center':speaker.align})} className="mg-choice" aria-pressed={speaker.style===style}>
          <div className="grid aspect-[2/1] place-items-center overflow-hidden rounded bg-slate-600" style={{containerType:'inline-size'}}>
           <div className="flex w-full justify-center" style={{transform:'scale(2.2)'}}><SermonCard value={{...sampleMini,style,image:speaker.image}}/></div>
          </div>
          <span className="mt-1 flex items-center justify-center gap-1">{speaker.style===style&&<Check size={13}/>}{label}</span>
        </button>)}</div>}
      <div className="flex items-end gap-2"><label className="min-w-0 flex-1">Saved {sermon?'sermons':'announcements'}<input placeholder="Preset name" value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
       <button onClick={save} disabled={!ready||!name.trim()} className="rounded-lg bg-slate-700 px-4 py-3 text-xs font-bold">Save preset</button></div>
      <div className="flex flex-wrap gap-2">{presets.filter(p=>!!p.ticker.sermon===sermon).map(p=><div key={p.id} className="flex max-w-full rounded border border-slate-700"><button className="truncate px-3 py-1 text-xs" onClick={()=>{if(sermon)setSpeaker(normalizeSermon(p.ticker.sermon));else setDraft(normalizeTicker(p.ticker))}}>{p.name}</button><button title="Delete preset" className="p-2" onClick={()=>setPresets(arr=>arr.filter(v=>v.id!==p.id))}><Trash2 size={13}/></button></div>)}</div>
    </div>
   </div>
   <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-700 px-5 py-3 text-xs">
    <div className="mr-auto"><strong className={active?'text-emerald-300':'text-slate-400'}>{sermon?'Sermon':'Announcement'} {active?'on air':'off air'}</strong><div className="text-slate-400">{active?'Apply changes to update the audience display.':'Open an audience display before going live.'}</div></div>
    {message&&<span role="alert" className="text-amber-300">{message}</span>}
    <button className="flex items-center gap-2 rounded-lg border border-red-800 px-4 py-3 font-bold text-red-200" onClick={stop} disabled={!active}><Square size={14}/>Stop {sermon?'sermon':'announcement'}</button>
    <button className="flex items-center gap-2 rounded-lg bg-emerald-400 px-5 py-3 font-bold text-emerald-950" disabled={!ready||busy} onClick={()=>void apply()}><Play size={14}/>{active?'Apply live':'Go live'}</button>
   </footer>
  </section>
 </div>
}

