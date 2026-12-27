import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, RefreshCw, Search } from 'lucide-react';

import { AUTO_FREE_MODEL, type OpenRouterSelection } from './openrouterPreferences';

type Model = { id: string; name: string; free: boolean; contextLength: number };
const field = 'w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none disabled:opacity-50';

export function OpenRouterSettings({ selection, onSelection }: { selection: OpenRouterSelection; onSelection: (value: OpenRouterSelection) => void }) {
  const [key, setKey] = useState('');
  const [configured, setConfigured] = useState(false);
  const [models, setModels] = useState<Model[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [loaded, setLoaded] = useState(false);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setMessage('');
    try {
      const result = await window.electronAPI?.getOpenRouterModels?.();
      if (request !== sequence.current) return;
      if (!result) throw new Error('Model catalogue is unavailable. Use the updated desktop app.');
      setConfigured(result.configured);
      if (!result.ok) {
        setLoaded(false);
        setModels([]);
        if (result.configured) setMessage(result.error || 'Could not load models.');
        return;
      }
      setModels(result.models);
      setLoaded(true);
    } catch (error) {
      if (request === sequence.current) {
        setMessage(error instanceof Error ? error.message : 'Could not load models.');
        setLoaded(false);
        setModels([]);
      }
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, []);
  const cancelRefresh = useCallback(() => { sequence.current++; }, []);
  useEffect(() => {
    void refresh();
    return cancelRefresh;
  }, [refresh, cancelRefresh]);
  const save = async () => {
    if (!key.trim() || saving || loading) return;
    setSaving(true);
    setMessage('');
    try {
      const result = await window.electronAPI?.saveOpenRouterKey?.(key.trim());
      if (!result?.ok) throw new Error(result?.error || 'Could not securely save the API key.');
      setKey('');
      setConfigured(true);
      localStorage.removeItem('openrouterApiKey');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save the key.');
    } finally { setSaving(false); }
  };
  const selected = models.find(model => model.id === selection.id);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return models.filter(model => model.id === selection.id || !query || (model.name + ' ' + model.id).toLowerCase().includes(query));
  }, [models, search, selection.id]);
  const selectModel = (id: string) => {
    if (id === AUTO_FREE_MODEL) onSelection({ id, billing: 'free' });
    else {
      const model = models.find(item => item.id === id);
      if (model) onSelection({ id, billing: model.free ? 'free' : 'paid' });
    }
  };
  return <div className="space-y-4 rounded-lg border border-slate-700 bg-slate-900/50 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold text-white">OpenRouter</h4>
      {configured && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300"><Check size={14}/> Key saved securely</span>}
    </div>
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-300" htmlFor="openrouter-key">API key</label>
      <div className="flex flex-wrap gap-2">
        <input id="openrouter-key" type="password" autoComplete="new-password" value={key} onChange={event=>setKey(event.target.value)} placeholder={configured?'Enter a new key to replace the saved key':'Paste your OpenRouter key'} className={field+' min-w-0 flex-1 basis-48'}/>
        <button type="button" disabled={!key.trim()||saving||loading} onClick={()=>void save()} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-cyan-800 px-3 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-40">{saving?<Loader2 size={14} className="animate-spin"/>:<Check size={14}/>} Save key</button>
      </div>
      <p className="text-xs text-slate-400">Get a key at <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">openrouter.ai/keys</a>.</p>
    </div>
    <div className="space-y-2 border-t border-slate-700 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="openrouter-model" className="text-sm font-semibold text-slate-200">Model</label>
        <button type="button" disabled={loading||saving} onClick={()=>void refresh()} className="inline-flex items-center gap-1.5 rounded border border-slate-600 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"><RefreshCw size={12} className={loading?'animate-spin':''}/> {loading?'Loading…':'Refresh models'}</button>
      </div>
      {models.length>0 && <label className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-3"><Search size={14} className="shrink-0 text-slate-400"/><input aria-label="Search OpenRouter models" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search models…" className="min-w-0 flex-1 bg-transparent py-2 text-xs text-white outline-none"/></label>}
      <select id="openrouter-model" value={selection.id} onChange={event=>selectModel(event.target.value)} className={field}>
        <option value={AUTO_FREE_MODEL}>AutoFree — recommended</option>
        {selection.id!==AUTO_FREE_MODEL&&!selected&&<option value={selection.id}>{selection.id} — {loaded?'unavailable':'saved'}</option>}
        <optgroup label="Free / zero-price models">{filtered.filter(model=>model.free).map(model=><option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}</optgroup>
        <optgroup label="Paid / variable-price models">{filtered.filter(model=>!model.free).map(model=><option key={model.id} value={model.id}>{model.name} ({model.id})</option>)}</optgroup>
      </select>
      {selection.id===AUTO_FREE_MODEL
        ? <p className="rounded-md border border-emerald-800 bg-emerald-950/40 px-3 py-2 text-xs leading-relaxed text-emerald-200">OpenRouter chooses an available free model each time you generate. No paid model will be substituted. Free usage limits still apply.</p>
        : <p className={selection.billing==='paid'?'text-xs text-amber-300':'text-xs text-slate-300'}>{selection.billing==='paid'?'This model may use paid credits. MediaGuy will ask before generating.':'Free-only selection; if pricing changes, MediaGuy stops rather than charging.'}</p>}
      {loaded&&selection.id!==AUTO_FREE_MODEL&&!selected&&<p role="alert" className="text-xs text-amber-300">This saved model is no longer listed. Choose AutoFree or a different model.</p>}
      {selected&&selected.free!==(selection.billing==='free')&&<p className="text-xs text-amber-300">Pricing has changed. Select AutoFree, or choose the model again to review its current price category.</p>}
      {loaded&&<p className="text-xs text-slate-400">{models.length.toLocaleString()} text/chat models loaded · {models.filter(model=>model.free).length.toLocaleString()} free or zero-price.</p>}
      {!configured&&!loading&&<p className="text-xs text-slate-400">Save a key to load the current catalogue. AutoFree is already selected by default for new setups.</p>}
      {message&&<p role="alert" className="rounded border border-amber-800 bg-amber-950/30 p-2 text-xs text-amber-200">{message}</p>}
    </div>
  </div>;
}
