import { confirmAction } from './actionDialog';
import { memo, useEffect, useRef, useState } from 'react';
import { CalendarDays, Download, ExternalLink, Facebook, Instagram, Loader2 } from 'lucide-react';
import JSZip from 'jszip';

type Account = {id:string;name:string;instagram?:{id:string;username:string}|null};
export type MetaResponse = {ok:boolean;error?:string;account?:Account|null;accounts?:Account[];persisted?:boolean;id?:string};
type Graphic = {day:number;headline:string;attribution:string;dataUrl:string};
const localDate = (date:Date) => new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
const button = 'inline-flex items-center justify-center gap-2 rounded-md border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40';
const field = 'w-full rounded-md border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100';
const suite = () => window.electronAPI?.openExternalUrl?.('https://business.facebook.com/latest/planner');
export function MetaConnection({onAccount}:{onAccount?:(account:Account|null)=>void}) {
    const [account,setAccount]=useState<Account|null>(null);
    const [pages,setPages]=useState<Account[]>([]);
    const [token,setToken]=useState('');
    const [status,setStatus]=useState('');
    const [busy,setBusy]=useState(false);
    const [remembered,setRemembered]=useState(false);
    useEffect(()=>{void window.electronAPI?.socialMetaStatus?.().then(r=>{setAccount(r.account||null);setRemembered(!!r.persisted);}).catch(()=>setStatus('Could not read account status.'));},[]);
    const run=async (action:()=>Promise<MetaResponse>|undefined, mode:string)=>{
        setBusy(true);setStatus('');
        try {
            const result=await action();
            if(!result?.ok) throw new Error(result?.error||'Available in the desktop app only.');
            if(mode==='connect'){setPages(result.accounts||[]);setToken('');}
            if(mode==='select'||mode==='disconnect'){const a=result.account||null;setAccount(a);onAccount?.(a);setRemembered(!!result.persisted);setPages([]);}
        } catch(e){setStatus(e instanceof Error?e.message:'Connection failed.');} finally{setBusy(false);}
    };
    return <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
        <h3 className="flex items-center gap-2 font-semibold text-white"><Facebook size={18} className="text-blue-400"/> Publish to Facebook & Instagram</h3>
        <p className="text-sm text-slate-300">The easiest way: sign in to Meta Business Suite, choose your church Page, and schedule the posts there. No developer account required.</p>
        <button className={button+' bg-blue-800'} onClick={suite}><ExternalLink size={15}/> Open Meta Business Suite</button>
        <details className="rounded-lg border border-slate-700 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-200">Direct posting · advanced setup</summary>
            <div className="mt-3 space-y-3 text-sm text-slate-300">
                <p>For a church with its own Meta developer app. Use Graph API Explorer to sign in and generate a user access token with Page and Instagram publishing permissions. Never share the token or app secret. Select a Page to save its publishing credential securely on this PC. Meta may require reconnecting if the credential expires or is revoked.</p>
                <button className={button} onClick={()=>window.electronAPI?.openExternalUrl?.('https://developers.facebook.com/tools/explorer/')}><ExternalLink size={14}/> Graph API Explorer</button>
                <p className="text-xs leading-relaxed text-slate-400">Permissions: pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish. Your Page must have a linked professional Instagram account for Instagram posting. Development apps only work for authorized roles; broader use requires Meta approval.</p>
                {account?<div className="rounded-lg bg-emerald-950/50 p-3"><p className="font-semibold text-emerald-200">{account.name}</p><p className="text-xs">{account.instagram ? '@'+account.instagram.username : 'No linked Instagram account'} · {remembered?'Page token saved securely on this PC':'Session only — secure storage unavailable'}</p><button disabled={busy} className={button+' mt-2'} onClick={()=>void run(()=>window.electronAPI?.socialMetaDisconnect?.(),'disconnect')}>Disconnect</button></div>:<>
                    <label className="block text-xs font-semibold">User access token<input type="password" autoComplete="off" className={field+' mt-1'} value={token} onChange={e=>setToken(e.target.value)} placeholder="Paste token from Meta"/></label>
                    <button className={button} disabled={busy||!token.trim()} onClick={()=>void run(()=>window.electronAPI?.socialMetaConnect?.(token),'connect')}>{busy?<Loader2 size={14} className="animate-spin"/>:null} Find my Pages</button>
                    {pages.map(page=><button key={page.id} className={button+' w-full justify-start'} disabled={busy} onClick={()=>void run(()=>window.electronAPI?.socialMetaSelect?.(page.id),'select')}>{page.name}{page.instagram?' · Instagram linked':''}</button>)}
                </>}
                {status&&<p role="alert" className="text-amber-200">{status}</p>}
            </div>
        </details>
    </div>;
}

export const SocialPlanner = memo(function SocialPlanner({graphics}:{graphics:Graphic[]}) {
    const [account,setAccount]=useState<Account|null>(null);
    const [captions,setCaptions]=useState<Record<number,string>>({});
    const [dates,setDates]=useState<Record<number,string>>({});
    const [urls,setUrls]=useState<Record<number,string>>({});
    const [active,setActive]=useState(1);
    const [busy,setBusy]=useState('');
    const [status,setStatus]=useState<Record<string,string>>({});
    const planIdentity=useRef('');
    useEffect(()=>{void window.electronAPI?.socialMetaStatus?.().then(r=>setAccount(r.account||null)).catch(()=>undefined);},[]);
    useEffect(()=>{
        const identity=JSON.stringify(graphics.map(g=>[g.day,g.headline,g.attribution]));
        if(planIdentity.current===identity)return;
        planIdentity.current=identity;
        setCaptions(Object.fromEntries(graphics.map(g=>[g.day,g.headline+'\n\n'+g.attribution])));
        setDates(Object.fromEntries(graphics.map(g=>{const day=new Date();day.setDate(day.getDate()+g.day);day.setHours(9,0,0,0);return [g.day,localDate(day)];})));
        setActive(graphics[0]?.day||1);setStatus({});setUrls({});
    },[graphics]);
    const graphic=graphics.find(g=>g.day===active);
    const exportWeek=async()=>{
        setBusy('export');
        try {
            const zip=new JSZip();
            const rows=[['Day','Local date and time','Caption','Image']];
            for(const item of graphics){
                const name='day-'+item.day+'.jpg';
                zip.file(name,item.dataUrl.split(',')[1],{base64:true});
                zip.file('day-'+item.day+'-caption.txt',captions[item.day]||'');
                rows.push([String(item.day),dates[item.day]||'',captions[item.day]||'',name]);
            }
            const cell=(value:string)=>'"'+(/^[=+@-]/.test(value)?"'"+value:value).replace(/"/g,'""')+'"';
            zip.file('weekly-plan.csv',rows.map(row=>row.map(cell).join(',')).join('\r\n'));
            const url=URL.createObjectURL(await zip.generateAsync({type:'blob'}));
            const a=document.createElement('a');a.href=url;a.download='MediaGuy-weekly-social-plan.zip';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
        }catch{setStatus(s=>({...s,export:'Could not export the plan.'}));}finally{setBusy('');}
    };
    const submit=async(platform:string,scheduled:boolean)=>{
        if(!graphic||!account||busy)return;
        const key=active+'-'+platform;
        if(status[key]?.startsWith("Published")||status[key]?.startsWith("Scheduled")){if(!await confirmAction("This day was already sent to this platform. Send it again?"))return;}
        const when=scheduled?new Date(dates[active]||''):null;
        if(when&&(!Number.isFinite(when.getTime())||when.getTime()<Date.now()+900000)){setStatus(s=>({...s,[key]:'Choose a time at least 15 minutes from now.'}));return;}
        if(!await confirmAction((scheduled?'Schedule':'Publish')+' Day '+active+' to '+account.name+' on '+platform+'?'))return;
        setBusy(key);
        try{
            const result=await window.electronAPI?.socialMetaPublish?.({accountId:account.id,platform,caption:captions[active]||'',image:platform==='facebook'?graphic.dataUrl:undefined,imageUrl:platform==='instagram'?urls[active]:undefined,when:when?.toISOString()});
            if(!result?.ok)throw new Error(result?.error||'Desktop publishing unavailable.');
            setStatus(s=>({...s,[key]:(scheduled?'Scheduled':'Published')+' · '+result.id}));
        }catch(e){setStatus(s=>({...s,[key]:e instanceof Error?e.message:'Request failed. Check Business Suite before retrying.'}));}finally{setBusy('');}
    };
    const scheduleWeek=async()=>{
        if(!account||busy||!graphics.length)return;
        const pending=graphics.filter(g=>!/^Published|^Scheduled/.test(status[g.day+'-facebook']||''));
        const now=Date.now();
        if(!pending.length){setStatus(s=>({...s,week:'All posts already sent in this session.'}));return;}
        if(pending.some(g=>{const time=Date.parse(dates[g.day]||'');return !Number.isFinite(time)||time<now+15*60000||time>now+28*86400000;})){setStatus(s=>({...s,week:'Every unsent day must have a date 15 minutes to 28 days ahead.'}));return;}
        if(!await confirmAction('Schedule '+pending.length+' reviewed Facebook posts for '+account.name+' at their selected dates and times? This sends them to Meta.'))return;
        setBusy('week');
        let done=0;
        try {
            for(const g of pending){
                setStatus(s=>({...s,week:'Scheduling day '+g.day+' ('+(done+1)+'/'+pending.length+')…'}));
                const result=await window.electronAPI?.socialMetaPublish?.({accountId:account.id,platform:'facebook',caption:captions[g.day]||'',image:g.dataUrl,when:new Date(dates[g.day]).toISOString()});
                if(!result?.ok)throw new Error('Day '+g.day+': '+(result?.error||'Publishing unavailable.'));
                done++;
                setStatus(s=>({...s,[g.day+'-facebook']:'Scheduled · '+result.id}));
            }
            setStatus(s=>({...s,week:done+' posts scheduled. Verify them in Business Suite.'}));
        }catch(e){setStatus(s=>({...s,week:done+' scheduled before stopping. '+(e instanceof Error?e.message:'Request failed.')+' Check Business Suite before retrying.'}));}
        finally{setBusy('');}
    };
    return <section className="space-y-4 p-4">
        <MetaConnection onAccount={next=>{if(next?.id!==account?.id)setStatus({});setAccount(next);}}/>
        {graphic&&<div className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4">
            <header className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold text-white"><CalendarDays size={18} className="text-cyan-300"/> Weekly publishing plan</h3><button disabled={!!busy} className={button+' bg-cyan-900'} onClick={()=>void exportWeek()}><Download size={15}/> Export images + captions</button></header>
            <p className="text-xs text-slate-400">Review each day before publishing. Dates use your computer's local time.</p>
            <div className="grid grid-cols-7 gap-1">{graphics.map(g=><button key={g.day} onClick={()=>setActive(g.day)} className={button+' !px-1 '+(g.day===active?'bg-cyan-800':'')} aria-pressed={g.day===active}>{g.day}</button>)}</div>
            <div className="grid gap-4 sm:grid-cols-[minmax(100px,0.65fr)_minmax(0,1fr)]"><img src={graphic.dataUrl} alt={graphic.headline} className="max-h-80 w-full rounded-lg object-contain bg-slate-950"/><div className="space-y-3"><label className="block text-xs font-semibold text-slate-300">Caption<textarea className={field+' mt-1 min-h-28 resize-y'} maxLength={2200} value={captions[active]||''} onChange={e=>setCaptions(s=>({...s,[active]:e.target.value}))}/></label><label className="block text-xs font-semibold text-slate-300">Publish date & time<input className={field+' mt-1'} type="datetime-local" value={dates[active]||''} onChange={e=>setDates(s=>({...s,[active]:e.target.value}))}/></label><button className={button} onClick={()=>void navigator.clipboard.writeText(captions[active]||'').then(()=>setStatus(s=>({...s,copy:'Caption copied'}))).catch(()=>setStatus(s=>({...s,copy:'Could not copy; select the caption manually.'})))}>Copy caption</button><p className="text-xs text-cyan-300" role="status">{status.copy}</p></div></div>
            {account&&<div className="space-y-3 border-t border-slate-700 pt-3"><div className="flex flex-wrap gap-2"><button disabled={!!busy} className={button+' bg-blue-800'} onClick={()=>void submit('facebook',false)}><Facebook size={14}/> Post now</button><button disabled={!!busy} className={button} onClick={()=>void submit('facebook',true)}>Schedule Facebook</button></div><p role="status" className="text-xs text-cyan-200">{status[active+'-facebook']}</p><button disabled={!!busy} className={button+' bg-emerald-900'} onClick={()=>void scheduleWeek()}><CalendarDays size={14}/> Schedule remaining Facebook posts</button><p role="status" className="text-xs text-cyan-200">{status.week}</p>{account.instagram&&<><label className="block text-xs text-slate-300">Public JPEG URL for Instagram<input value={urls[active]||''} onChange={e=>setUrls(s=>({...s,[active]:e.target.value}))} className={field+' mt-1'} placeholder="https://…/image.jpg"/></label><button className={button} disabled={!!busy||!urls[active]} onClick={()=>void submit('instagram',false)}><Instagram size={14}/> Publish Instagram</button><p className="text-xs text-slate-400">For local images or Instagram scheduling, use Business Suite. Direct Instagram publishing needs a publicly hosted JPEG of the graphic.</p><p role="status" className="text-xs text-cyan-200">{status[active+'-instagram']}</p></>}</div>}
            {status.export&&<p role="alert" className="text-amber-200">{status.export}</p>}
        </div>}
    </section>;
});
