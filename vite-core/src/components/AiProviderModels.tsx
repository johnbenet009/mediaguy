import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, RefreshCw, Search } from 'lucide-react';

export type DirectProvider = 'gemini' | 'openai' | 'copilot';

const details = {
  gemini: { name: 'Google Gemini', url: 'https://aistudio.google.com/app/apikey', link: 'Google AI Studio', note: 'Free-tier availability depends on your model, region and account. Paid usage may apply.' },
  openai: { name: 'OpenAI', url: 'https://platform.openai.com/api-keys', link: 'OpenAI API keys', note: 'API billing applies. The catalogue does not report text-generation compatibility for every model.' },
  copilot: { name: 'GitHub Copilot', url: 'https://github.com/settings/tokens', link: 'GitHub tokens', note: 'Your Copilot plan and model quota determine availability and usage charges.' },
};
const field = 'w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none disabled:opacity-50';

export function AiProviderModels({ provider, selected, onSelect, onCredentialChange }: { provider: DirectProvider; selected: string; onSelect: (id: string) => void; onCredentialChange: () => void }) {
  const info = details[provider];
  const [key, setKey] = useState('');
  const [configured, setConfigured] = useState(false);
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    setLoading(true);
    setMessage('');
    setLoaded(false);
    setModels([]);
    try {
      const response = await window.electronAPI?.getAiProviderModels?.(provider);
      if (request !== sequence.current) return;
      if (!response) throw new Error('Model discovery is unavailable. Use the updated desktop app.');
      setConfigured(response.configured);
      if (!response.ok) {
        if (response.configured) setMessage(response.error || 'Could not load models.');
        return;
      }
      setModels(response.models);
      setLoaded(true);
    } catch (error) {
      if (request === sequence.current) setMessage(error instanceof Error ? error.message : 'Could not load models.');
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }, [provider]);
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
      const api = window.electronAPI;
      const result = provider === 'gemini' ? await api?.saveGeminiKey?.(key.trim()) : provider === 'openai' ? await api?.saveOpenAIKey?.(key.trim()) : await api?.saveCopilotToken?.(key.trim());
      if (!result?.ok) throw new Error(result?.error || 'Could not securely save your credential.');
      setKey('');
      setConfigured(true);
      if (provider !== 'copilot') localStorage.removeItem(provider + 'ApiKey');
      onCredentialChange();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save your credential.');
    } finally { setSaving(false); }
  };
  const removeToken = async () => {
    setSaving(true);
    try {
      const result = await window.electronAPI?.clearCopilotToken?.();
      if (!result?.ok) throw new Error('Could not remove saved token.');
      setKey('');
      onCredentialChange();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not remove token.');
    } finally { setSaving(false); }
  };
  const filtered = useMemo(() => models.filter(model => model.id === selected || (model.name + ' ' + model.id).toLowerCase().includes(search.trim().toLowerCase())), [models, selected, search]);
  const found = models.some(model => model.id === selected);
  return <div className="space-y-4 rounded-lg border border-slate-700 bg-slate-900/50 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold text-white">{info.name}</h4>
      {configured && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300"><Check size={14}/> Saved securely</span>}
    </div>
    <div className="space-y-2">
      <label className="block text-sm font-semibold text-slate-300" htmlFor={provider+'-key'}>{provider==='copilot'?'GitHub token with Copilot access':'API key'}</label>
      <div className="flex flex-wrap gap-2">
        <input id={provider+'-key'} type="password" autoComplete="new-password" value={key} onChange={event=>setKey(event.target.value)} placeholder={configured?'Enter a new key to replace the saved one':'Paste your key or token'} className={field+' min-w-0 flex-1 basis-48'}/>
        <button type="button" disabled={!key.trim()||saving||loading} onClick={()=>void save()} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-cyan-800 px-3 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-40">{saving?<Loader2 size={14} className="animate-spin"/>:<Check size={14}/>} Save {provider==='copilot'?'token':'key'}</button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-400">Get credentials at <a href={info.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">{info.link}</a>.</p>
        {provider==='copilot'&&configured&&<button type="button" disabled={saving||loading} onClick={()=>void removeToken()} className="text-xs text-red-300 hover:underline disabled:opacity-40">Remove token</button>}
      </div>
    </div>
    <div className="space-y-2 border-t border-slate-700 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={provider+'-model'} className="text-sm font-semibold text-slate-200">Model</label>
        <button type="button" disabled={loading||saving} onClick={()=>void refresh()} className="inline-flex items-center gap-1.5 rounded border border-slate-600 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"><RefreshCw size={12} className={loading?'animate-spin':''}/> {loading?'Loading…':'Refresh models'}</button>
      </div>
      {models.length>0&&<label className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-3"><Search size={14} className="shrink-0 text-slate-400"/><input aria-label={'Search '+info.name+' models'} value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search models…" className="min-w-0 flex-1 bg-transparent py-2 text-xs text-white outline-none"/></label>}
      <select id={provider+'-model'} value={selected} disabled={loading||saving||!loaded} onChange={event=>onSelect(event.target.value)} className={field}>
        <option value="">Choose a model</option>
        {selected&&!found&&<option value={selected} disabled>{selected} — {loaded?'unavailable':'saved'}</option>}
        {filtered.map(model=><option key={model.id} value={model.id}>{model.name===model.id?model.id:model.name+' ('+model.id+')'}</option>)}
      </select>
      {loaded&&selected&&!found&&<p role="alert" className="text-xs text-amber-300">Your saved model is no longer listed. Choose another model.</p>}
      {loaded&&<p className="text-xs text-slate-400">{models.length.toLocaleString()} models loaded. {models.length===0?'No suitable models returned for this account.':''}</p>}
      {!configured&&!loading&&<p className="text-xs text-slate-400">Save your key or token to load models.</p>}
      <p className="text-xs text-slate-400">{info.note}</p>
      {message&&<p role="alert" className="rounded border border-amber-800 bg-amber-950/30 p-2 text-xs text-amber-200">{message}</p>}
    </div>
  </div>;
}
