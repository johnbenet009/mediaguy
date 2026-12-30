import { useCallback, useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from 'react';
import { parseYouTubeSource } from './youtubeSource.js';
import { cueTime, type YouTubeCue, type YouTubeStatus, type YouTubeControl } from './youtubePlayback.js';

type Props = {
  url: string; name: string; muted: boolean; volume: number; loop: 'none'|'one'|'all'; autoplay: boolean;
  mode?: 'preview'|'program'|'output'; cue?: YouTubeCue|null; clockOffset?:number;
  controlRef?: MutableRefObject<YouTubeControl|null>; onStatus?: (status:YouTubeStatus)=>void;
  className?: string; style?: CSSProperties;
};

let desktopPlayerUrl: Promise<string> | undefined;
function getDesktopPlayerUrl() {
  if (!desktopPlayerUrl) desktopPlayerUrl=(window.electronAPI?.getYouTubePlayerUrl?.()||Promise.resolve('')).then(url=>{
    if(!/^http:\/\/127\.0\.0\.1:\d+\/youtube-player\.html$/.test(url)){desktopPlayerUrl=undefined;return '';}
    return url;
  }).catch(()=>{desktopPlayerUrl=undefined;return '';});
  return desktopPlayerUrl;
}

export function YouTubePlayer({url,name,muted,volume,loop,autoplay,mode='program',cue,clockOffset=0,controlRef,onStatus,className,style}:Props) {
  const desktop=window.location.protocol==='file:';
  const [baseUrl,setBaseUrl]=useState(desktop?'':new URL('/youtube-player.html',window.location.origin).href);
  const [playingFrame,setPlayingFrame]=useState(false);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const frame=useRef<HTMLIFrameElement>(null);
  const ready=useRef(false);
  const initialSent=useRef(false);
  const expectCue=useRef(Boolean(cue));
  const preferences=useRef({muted,volume:volume*100,loop});
  const cueRef=useRef(cue);cueRef.current=cue;
  const statusRef=useRef(onStatus);statusRef.current=onStatus;
  preferences.current={muted:muted||mode==='output',volume:volume*100,loop};
  const send=useCallback((data:object)=>{if(baseUrl)frame.current?.contentWindow?.postMessage(data,new URL(baseUrl).origin);},[baseUrl]);
  const sendCue=useCallback(()=>{
    const value=cueRef.current;
    if(!value||(!ready.current)|| (mode!=='output'&&initialSent.current))return;
    initialSent.current=true;
    send({type:'mediaguy-youtube-cue',time:mode==='output'?cueTime(value,Date.now()+clockOffset):value.time,index:value.index,playing:value.playing});
  },[send,mode,clockOffset]);

  useEffect(()=>{
    if(!desktop)return;
    let active=true;
    void getDesktopPlayerUrl().then(result=>{if(active){setBaseUrl(result);setFailed(!result);if(!result)statusRef.current?.({ready:false,time:0,duration:0,index:0,state:-1,muted:true,error:'Could not open the YouTube player.'});}});
    return()=>{active=false;};
  },[desktop,attempt]);

  useEffect(()=>{
    if(!baseUrl)return;
    const origin=new URL(baseUrl).origin;
    const update=(event:MessageEvent)=>{
      if(event.origin!==origin||event.source!==frame.current?.contentWindow)return;
      // The outgoing player remains mounted while its picture fades away.
      // Its clock must not replace the incoming program cue.
      if(frame.current?.closest('[aria-hidden="true"][data-outgoing]'))return;
      const data=event.data;
      if(data?.type==='mediaguy-youtube-ready'){
        ready.current=true;initialSent.current=false;
        send({type:'mediaguy-youtube-settings',...preferences.current});
        sendCue();
      }else if(data?.type==='mediaguy-youtube-status'){
        if(data.state===1)setPlayingFrame(true);
        statusRef.current?.({ready:data.ready===true,time:Math.max(0,Number(data.time)||0),duration:Math.max(0,Number(data.duration)||0),index:Math.max(0,Number(data.index)||0),state:Number(data.state),muted:data.muted!==false,blocked:data.blocked===true,error:typeof data.error==='string'?data.error:undefined});
      }
    };
    window.addEventListener('message',update);
    const controller:YouTubeControl={send:command=>send({type:'mediaguy-youtube-command',...command})};
    if(controlRef)controlRef.current=controller;
    return()=>{window.removeEventListener('message',update);if(controlRef?.current===controller)controlRef.current=null;};
  },[baseUrl,controlRef,send,sendCue,mode]);

  useEffect(()=>{send({type:'mediaguy-youtube-settings',...preferences.current});},[send,muted,volume,loop,mode]);
  useEffect(()=>{sendCue();},[sendCue,cue]);
  const parsed=parseYouTubeSource(url);
  if(!parsed)return null;
  if(!baseUrl)return <div className={className} style={style}>{failed&&mode!=='output'&&<button type="button" onClick={()=>{setFailed(false);setAttempt(a=>a+1);}} className="m-3 rounded bg-cyan-800 px-3 py-2 text-xs">Retry YouTube</button>}</div>;
  const src=baseUrl+'?'+new URLSearchParams({video:parsed.videoId,list:parsed.playlistId,autoplay:autoplay?'1':'0',mode,cue:expectCue.current?'1':'0'}).toString();
  return <iframe data-playing-frame={playingFrame} ref={frame} src={src} title={name||'YouTube video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" scrolling="no" onLoad={()=>send({type:'mediaguy-youtube-settings',...preferences.current})} className={className} style={{display:'block',border:0,...style,...(mode==='output'?{opacity:playingFrame?1:0,pointerEvents:'none'}:{})}}/>;
}
export function YouTubeSourcePlaceholder({name,className='',style}:{name:string;className?:string;style?:CSSProperties}) {
  return <div className={className} style={style}><div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-950 px-3 text-center text-xs text-slate-400"><span className="grid h-9 w-12 place-items-center rounded-lg bg-red-700 text-lg text-white">▶</span><span className="max-w-full truncate font-medium text-slate-200">{name||'YouTube video'}</span><span>Select to cue in Preview</span></div></div>;
}
