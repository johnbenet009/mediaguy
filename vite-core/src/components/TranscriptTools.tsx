import { confirmAction } from './actionDialog';
import { readList, saveList } from './workspaceLists';
import { useState } from 'react';
import { Archive, X } from 'lucide-react';
import { OperatorDialog } from './OperatorDialog';

type Segment = { speaker: string; text: string; startTime: number; endTime: number };
type Archive = { id: string; date: string; title: string; text: string; segments: Segment[] };
const key = 'mediaguy.transcriptHistory';
const load = (): Archive[] => { try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } };
const button = 'rounded border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40';
const stamp = (ms: number) => new Date(Math.max(0,ms)).toISOString().slice(11,23);
export function TranscriptTools({ transcript, segments, listening, onRestore }: { transcript: string; segments: Segment[]; listening: boolean; onRestore: (text: string, segments: Segment[]) => void }) {
  const [markers,setMarkers]=useState(()=>readList<{id:string;note:string;at:number;excerpt:string}>('mediaguy.transcriptMarkers'));
  const [note,setNote]=useState('');
  const [tab,setTab]=useState<'archive'|'notes'>('archive');
  const [archiveSearch,setArchiveSearch]=useState('');
  const markerSave=(next:typeof markers)=>{try{saveList('mediaguy.transcriptMarkers',next);setMarkers(next);}catch{setMessage('Could not save markers.');}};
  const [archives,setArchives] = useState(load);
  const [show,setShow] = useState(false);
  const [message,setMessage] = useState('');
  const [title,setTitle] = useState('');
  const save = (items: Archive[]) => { try { localStorage.setItem(key,JSON.stringify(items)); setArchives(items); setMessage('Saved.'); } catch { setMessage('Storage full. Export text before archiving.'); } };
  const download = () => {
    if (!segments.length) return;
    const start = segments[0].startTime;
    const vtt = 'WEBVTT\n\n' + segments.map((segment,index) => {
      const from = Math.max(0,segment.startTime-start);
      const next = segments[index+1]?.startTime;
      const to = next ? Math.max(from+1,next-start) : from+3000;
      return `${stamp(from)} --> ${stamp(to)}\n${segment.text.replace(/-->/g,'→').replace(/\n+/g,' ')}\n\n`;
    }).join('');
    const url = URL.createObjectURL(new Blob([vtt],{type:'text/vtt'})); const a = document.createElement('a'); a.href=url; a.download='mediaguy-captions.vtt'; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  };
  return <><button type="button" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-slate-700 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800" onClick={()=>setShow(true)} title="Transcript archives, notes and subtitle export"><Archive size={14}/> Library</button>
    {show && <OperatorDialog label="Transcript library" onClose={()=>setShow(false)} width="44rem">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-700 px-4 py-3"><h2 className="text-lg font-bold">Transcript library</h2><button className={button} aria-label="Close transcript library" onClick={()=>setShow(false)}><X size={16}/></button></header>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-700 p-3">
        <button className={button+(tab==='archive'?' border-cyan-400 bg-cyan-950':'')} aria-pressed={tab==='archive'} onClick={()=>setTab('archive')}>Archives ({archives.length})</button>
        <button className={button+(tab==='notes'?' border-cyan-400 bg-cyan-950':'')} aria-pressed={tab==='notes'} onClick={()=>setTab('notes')}>Notes ({markers.length})</button>
        <button className={button+' ml-auto'} onClick={download} disabled={!segments.length} title="Export timed subtitles (.vtt)">Export subtitles</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{tab==='notes'&&<div className="mt-3 space-y-2"><div className="flex gap-2"><input placeholder="Speaker name, key point or sermon note" value={note} onChange={e=>setNote(e.target.value)} className={button+" min-w-0 flex-1"}/><button className={button} disabled={!note.trim()} onClick={()=>{markerSave([{id:crypto.randomUUID(),note:note.trim().slice(0,250),at:Date.now(),excerpt:transcript.slice(-300)},...markers].slice(0,250));setNote('');}}>Add note</button></div>{markers.map(marker=><div key={marker.id} className="rounded border border-slate-700 p-2"><div className="flex gap-2 items-center"><p className="flex-1 text-sm text-white">{marker.note}</p><button className={button} onClick={()=>markerSave(markers.filter(m=>m.id!==marker.id))}>Remove</button></div><p className="text-xs text-slate-400">{new Date(marker.at).toLocaleString()} · {marker.excerpt||'Manual note'}</p></div>)}<button className={button} disabled={!markers.length} onClick={()=>{const url=URL.createObjectURL(new Blob([markers.map(m=>new Date(m.at).toLocaleString()+" — "+m.note+"\n"+m.excerpt).join("\n\n")],{type:"text/plain"}));const a=document.createElement("a");a.href=url;a.download="mediaguy-sermon-notes.txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}>Export notes</button></div>}{tab==='archive' && <div className="mt-3 space-y-2"><input placeholder="Search transcript archives" value={archiveSearch} onChange={e=>setArchiveSearch(e.target.value)} className={button+" w-full"}/><div className="flex gap-2"><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Service name" className={`${button} flex-1`}/><button disabled={!transcript.trim()} className={button} onClick={() => { save([{ id:crypto.randomUUID(),date:new Date().toISOString(),title:title.trim() || 'Service transcript',text:transcript,segments },...archives]); setTitle(''); }}>Archive current</button></div>{archives.filter(item=>(item.title+" "+item.text).toLowerCase().includes(archiveSearch.toLowerCase())).map(item => <div key={item.id} className="flex items-center gap-2 border border-slate-700 rounded p-2"><div className="flex-1"><p className="text-sm text-white">{item.title}</p><p className="text-xs text-slate-400">{new Date(item.date).toLocaleString()}</p></div><button disabled={listening} className={button} onClick={async () => { if (await confirmAction('Replace current transcript with this archive?')) { onRestore(item.text,item.segments); setShow(false); } }}>Restore</button><button className={button} onClick={async () => { if (await confirmAction('Delete archive?')) save(archives.filter(a=>a.id!==item.id)); }}>Delete</button></div>)}<p className="text-xs text-slate-400">WebVTT uses recognition completion timestamps, not exact word timing. Stop recording before restoring an archive.</p></div>}</div><footer className="flex shrink-0 items-center justify-between border-t border-slate-700 p-3"><span role="status" className="text-xs text-cyan-300">{message}</span><button className={button} onClick={()=>setShow(false)}>Done</button></footer></OperatorDialog>}</>;
}
