import { useState } from 'react';
import { ArrowDown, ArrowUp, X, Play, Plus, Trash2 } from 'lucide-react';
import type { Program, SongSlide } from '../types';
import { readSongLibrary } from '../songLibrary';

type Cue = { id: string; kind: 'timer' | 'bible' | 'song' | 'return'; label: string; value: string };
const key = 'mediaguy.serviceCues';
const read = (): Cue[] => { try { const data = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(data) ? data.filter(item => item?.id && ['timer','bible','song','return'].includes(item.kind)) : []; } catch { return []; } };
const btn = 'rounded-md border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40';

export function ServiceRundown({ programs, onStart, onBible, onSong, onReturn, onClose }: { programs: Program[]; onStart: (p: Program) => Promise<void>; onBible: (text: string) => Promise<boolean>; onSong: (title: string, slide: SongSlide) => Promise<boolean>; onReturn: () => Promise<void>; onClose: () => void }) {
  const [cues, setCues] = useState(read);
  const [kind, setKind] = useState<Cue['kind']>('timer');
  const [value, setValue] = useState('');
  const [active, setActive] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const songs = readSongLibrary();
  const save = (next: Cue[]) => { try { localStorage.setItem(key, JSON.stringify(next)); setCues(next); } catch { setStatus('Storage is full; changes not saved.'); } };
  const add = () => {
    const label = kind === 'timer' ? programs.find(p => p.id === value)?.name : kind === 'song' ? songs.find(s => s.id === value)?.title : kind === 'return' ? 'Return to timer' : value.trim();
    if (!label) return;
    save([...cues, { id: crypto.randomUUID(), kind, label, value }]); setValue('');
  };
  const move = (i: number, delta: number) => { const next = [...cues]; const j = i + delta; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; save(next); };
  const run = async (cue: Cue) => {
    setBusy(true); setStatus('');
    try {
      if (cue.kind === 'timer') { const p = programs.find(item => item.id === cue.value); if (!p) throw new Error('Programme is missing.'); await onStart(p); }
      else if (cue.kind === 'bible') { if (!await onBible(cue.value)) throw new Error('Could not project scripture. Use Book chapter:verse.'); }
      else if (cue.kind === 'song') { const song = songs.find(item => item.id === cue.value); const slide = song?.slides?.find(s => s.html.trim()) || (song?.lyrics.trim() ? { html: song.lyrics.split(/\n\s*\n/)[0].replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>'), fontFamily:'Arial', fontSize:44, color:'#ffffff', bold:true, italic:false, useGlobalStyle:true } : undefined); if (!song || !slide || !await onSong(song.title, slide)) throw new Error('Song slide unavailable.'); }
      else await onReturn();
      setActive(cue.id); setStatus(`Cue played: ${cue.label}`);
    } catch (error) { setStatus(String(error)); }
    finally { setBusy(false); }
  };
  const next = cues[cues.findIndex(cue => cue.id === active) + 1];
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-black/75 p-4">
    <div role="dialog" aria-label="Service rundown" className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
      <header className="flex items-center justify-between border-b border-slate-700 p-5"><div><h2 className="text-xl font-bold">Service rundown</h2><p className="text-sm text-slate-400">Prepare your cues and take them live in order.</p></div><button onClick={onClose} className={btn} aria-label="Close rundown"><X size={18}/></button></header>
      <div className="flex flex-wrap gap-2 p-4 border-b border-slate-700"><select className={btn} value={kind} onChange={e => { setKind(e.target.value as Cue['kind']); setValue(''); }}><option value="timer">Timer programme</option><option value="bible">Bible reference</option><option value="song">Song (first slide)</option><option value="return">Return to timer</option></select>
      {(kind === 'timer' || kind === 'song') ? <select className={`${btn} flex-1`} value={value} onChange={e => setValue(e.target.value)}><option value="">Select {kind === 'timer' ? 'programme' : 'song'}</option>{(kind === 'timer' ? programs.map(p => ({id:p.id,name:p.name})) : songs.map(s => ({id:s.id,name:s.title}))).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select> : kind === 'bible' ? <input className={`${btn} flex-1`} placeholder="John 3:16" value={value} onChange={e => setValue(e.target.value)}/> : null}<button onClick={add} className="flex items-center gap-2 rounded bg-blue-600 px-4 py-2 font-semibold text-white"><Plus size={16}/> Add cue</button></div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-2">{!cues.length && <p className="p-8 text-center text-slate-400">No cues yet. Add your first programme, scripture or song.</p>}{cues.map((cue,i) => <div key={cue.id} className={`flex flex-wrap items-center gap-2 rounded-lg border p-3 ${active === cue.id ? 'border-emerald-500 bg-emerald-950' : 'border-slate-700 bg-slate-800'}`}><span className="w-6 text-slate-400">{i+1}</span><div className="flex-1 min-w-32"><p className="font-semibold">{cue.label}</p><p className="text-xs uppercase text-slate-400">{cue.kind}</p></div><button className={btn} onClick={() => move(i,-1)} disabled={i === 0} aria-label="Move cue up"><ArrowUp size={16}/></button><button className={btn} onClick={() => move(i,1)} disabled={i === cues.length-1} aria-label="Move cue down"><ArrowDown size={16}/></button><button className={btn} onClick={() => save(cues.filter(c => c.id !== cue.id))} aria-label="Remove cue"><Trash2 size={16}/></button><button className="flex gap-2 items-center rounded bg-emerald-700 px-3 py-2 text-white disabled:opacity-40" disabled={busy} onClick={() => void run(cue)}><Play size={15}/> Take live</button></div>)}</div>
      <footer className="flex items-center gap-3 border-t border-slate-700 p-4"><p role="status" className="flex-1 text-sm text-slate-300">{status || 'Cues are saved locally.'}</p><button disabled={!next || busy} className={btn} onClick={() => next && void run(next)}>Next cue</button></footer>
    </div>
  </div>;
}
