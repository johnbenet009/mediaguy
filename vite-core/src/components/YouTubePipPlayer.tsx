import { useLayoutEffect, useRef, useState } from 'react';
import { YouTubePlayer } from './YouTubePlayer';
import { pipPlayerViewport } from './pipYouTubePlayback.js';
import type { YouTubeCue, YouTubeStatus } from './youtubePlayback.js';

type Props = {
    source: { id:string; name:string; muted:boolean; volume:number; loopMode:'none'|'one'|'all' };
    url:string;
    mode:'program'|'output';
    muted:boolean;
    cue?:YouTubeCue|null;
    clockOffset?:number;
    onStatus?:(status:YouTubeStatus)=>void;
};

export function YouTubePipPlayer({source,url,mode,muted,cue,clockOffset,onStatus}:Props) {
    const container=useRef<HTMLDivElement>(null);
    const [size,setSize]=useState<ReturnType<typeof pipPlayerViewport>>(null);
    useLayoutEffect(()=>{
        const element=container.current;
        if(!element)return;
        const resize=()=>{
            const next=pipPlayerViewport(element.clientWidth,element.clientHeight);
            if(next)setSize(previous=>previous?.width===next.width&&previous.height===next.height&&previous.scale===next.scale?previous:next);
        };
        resize();
        if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);}
        const observer=new ResizeObserver(resize);
        observer.observe(element);
        return()=>observer.disconnect();
    },[]);
    return <div ref={container} className="pointer-events-none absolute inset-0 overflow-hidden bg-black">
        {size&&<div style={{position:'absolute',top:0,left:0,width:size.width,height:size.height,transform:`scale(${size.scale})`,transformOrigin:'top left'}}>
            <YouTubePlayer key={source.id+':'+url+':'+mode} url={url} name={source.name} muted={muted} volume={source.volume} loop={source.loopMode} autoplay mode={mode} cue={cue} clockOffset={clockOffset} onStatus={onStatus} className="absolute inset-0 h-full w-full"/>
        </div>}
    </div>;
}
