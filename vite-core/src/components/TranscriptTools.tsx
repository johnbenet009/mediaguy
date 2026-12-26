import { useState } from 'react';

type Segment = { speaker: string; text: string; startTime: number; endTime: number };
type Archive = { id: string; date: string; title: string; text: string; segments: Segment[] };
const key = 'mediaguy.transcriptHistory';
const load = (): Archive[] => { try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } };
const button = 'rounded border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40';
const stamp = (ms: number) => new Date(Math.max(0,ms)).toISOString().slice(11,23);
export function TranscriptTools({ transcript, segments, listening, captions, onCaptions, onRestore }: { transcript: string; segments: Segment[]; listening: boolean; captions: boolean; onCaptions: (value: boolean) => void; onRestore: (text: string, segments: Segment[]) => void }) {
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
  return <div className="border-b border-slate-700 bg-slate-900 p-3"><div className="flex flex-wrap gap-2 items-center"><button className={button} onClick={() => setShow(!show)}>{show ? 'Hide archive' : 'Transcript archive'}</button><button className={button} onClick={download} disabled={!segments.length}>Export VTT</button><label className="flex gap-2 text-sm text-slate-100 items-center"><input type="checkbox" checked={captions} onChange={e => onCaptions(e.target.checked)}/> Show live captions on output</label></div>{show && <div className="mt-3 space-y-2"><div className="flex gap-2"><input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Service name" className={`${button} flex-1`}/><button disabled={!transcript.trim()} className={button} onClick={() => { save([{ id:crypto.randomUUID(),date:new Date().toISOString(),title:title.trim() || 'Service transcript',text:transcript,segments },...archives]); setTitle(''); }}>Archive current</button></div>{archives.map(item => <div key={item.id} className="flex items-center gap-2 border border-slate-700 rounded p-2"><div className="flex-1"><p className="text-sm text-white">{item.title}</p><p className="text-xs text-slate-400">{new Date(item.date).toLocaleString()}</p></div><button disabled={listening} className={button} onClick={() => { if (window.confirm('Replace current transcript with this archive?')) onRestore(item.text,item.segments); }}>Restore</button><button className={button} onClick={() => { if (window.confirm('Delete archive?')) save(archives.filter(a=>a.id!==item.id)); }}>Delete</button></div>)}<p className="text-xs text-slate-400">WebVTT uses recognition completion timestamps, not exact word timing. Stop recording before restoring an archive.</p><p role="status" className="text-xs text-cyan-300">{message}</p></div>}</div>;
}
