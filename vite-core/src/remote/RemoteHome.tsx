import { Link } from 'react-router-dom';
import { Timer, Mic, BookOpen, Music, MonitorPlay, Smartphone, Monitor, ChevronRight, Radio, Camera } from 'lucide-react';
import { useRemoteState } from './useRemoteState';
import { ConnectionBadge, PinGate } from './RemoteShell';

const linkStyle='flex min-h-11 min-w-0 items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-200 hover:border-cyan-500 hover:bg-cyan-950 focus-visible:outline focus-visible:outline-cyan-400';

export default function RemoteHome() {
    const conn=useRemoteState();
    return <PinGate conn={conn}>
        <div className="min-h-dvh bg-slate-950 text-white">
            <header className="border-b border-slate-800 bg-slate-900">
                <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4 sm:px-6">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-cyan-900 text-cyan-200"><Radio size={22}/></div>
                    <div className="min-w-0 flex-1"><h1 className="text-lg font-bold">MediaGuy Remote</h1><p className="text-xs text-slate-400">Control your service from this device</p></div>
                    <ConnectionBadge connected={conn.connected}/>
                </div>
            </header>
            <main className="mx-auto max-w-4xl space-y-5 px-4 py-5 sm:px-6">
                <Link to="/remote/mixer" className={linkStyle+" min-h-14"}><MonitorPlay size={22} className="text-cyan-300"/>Display &amp; Background<ChevronRight size={16} className="ml-auto"/></Link>
                {!conn.connected&&<div role="status" className="rounded border border-amber-700/60 bg-amber-950/40 p-3 text-sm text-amber-100">Connection interrupted. Keep this page open while MediaGuy reconnects.</div>}
                <section className="space-y-3">
                    <h2 className="text-sm font-bold text-slate-300">Control panels</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <article className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                            <div className="mb-3 flex items-center gap-3"><Timer className="shrink-0 text-emerald-300" size={24}/><div><h3 className="font-bold">Timer</h3><p className="text-xs text-slate-400">Countdowns and programmes</p></div></div>
                            <div className="grid grid-cols-2 gap-2">
                                <Link to="/remote/timer/control?view=mini" className={linkStyle}><Smartphone size={16}/>Phone</Link>
                                <Link to="/remote/timer/control" className={linkStyle}><Monitor size={16}/>Full panel</Link>
                            </div>
                        </article>
                        <article className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                            <div className="mb-3 flex items-center gap-3"><Mic className="shrink-0 text-violet-300" size={24}/><div><h3 className="font-bold">Transcript</h3><p className="text-xs text-slate-400">Live speech and captions</p></div></div>
                            <div className="grid grid-cols-2 gap-2">
                                <Link to="/remote/transcribe/control?view=mini" className={linkStyle}><Smartphone size={16}/>Phone</Link>
                                <Link to="/remote/transcribe/control" className={linkStyle}><Monitor size={16}/>Full panel</Link>
                            </div>
                        </article>
                        <Link to="/remote/bible/control" className="flex min-h-24 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-cyan-500"><BookOpen size={24} className="shrink-0 text-amber-300"/><div className="flex-1"><h3 className="font-bold">Bible</h3><p className="text-xs text-slate-400">Find and project scripture</p></div><ChevronRight size={18}/></Link>
                        <Link to="/remote/songs/control" className="flex min-h-24 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 hover:border-cyan-500"><Music size={24} className="shrink-0 text-cyan-300"/><div className="flex-1"><h3 className="font-bold">Songs</h3><p className="text-xs text-slate-400">Edit and project lyrics</p></div><ChevronRight size={18}/></Link>
                    </div>
                </section>
                <section className="space-y-3">
                    <h2 className="text-sm font-bold text-slate-300">Live screens</h2>
                    <div className="grid gap-2 sm:grid-cols-2">
                        <Link to="/remote/timer/display" className={linkStyle+' min-h-14'}><MonitorPlay size={20} className="text-emerald-300"/>Timer display<ChevronRight size={16} className="ml-auto"/></Link>
                        <Link to="/remote/transcribe/display" className={linkStyle+' min-h-14'}><MonitorPlay size={20} className="text-violet-300"/>Live captions<ChevronRight size={16} className="ml-auto"/></Link>
                    </div>
                </section>
                <section className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
                    <Camera size={22} className="mt-1 shrink-0 text-cyan-300"/>
                    <div><h2 className="font-bold">Use this phone as a camera</h2><p className="mt-1 text-sm text-slate-400">On the main computer, open Display &amp; Background → Connect phone. Scan the camera QR code or open the shared camera link.</p>{conn.auth.role==='camera'&&<Link to="/remote/cameras" className={linkStyle+' mt-3'}>Open camera<ChevronRight size={16}/></Link>}</div>
                </section>
            </main>
        </div>
    </PinGate>;
}
