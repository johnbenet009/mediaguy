import {SermonCard} from './SermonCard';
import { useLayoutEffect, useRef, useState } from 'react';
import { hasTickerContent, normalizeTicker, type NewsTicker } from './newsTickerState.js';
import './newsTicker.css';

export function NewsTickerOverlay({ticker, captionActive=false}: {ticker?:NewsTicker;captionActive?:boolean}) {
  const config=normalizeTicker(ticker);
  const viewport=useRef<HTMLDivElement>(null), content=useRef<HTMLDivElement>(null);
  const [geometry,setGeometry]=useState({height:0,width:0,travel:0,seconds:1});
  const visible=config.enabled&&hasTickerContent(config);
  useLayoutEffect(()=>{
    if(!visible||!viewport.current||!content.current)return;
    const outer=viewport.current,inner=content.current;
    const measure=()=>{const width=outer.clientWidth,travel=width+inner.scrollWidth;const speed=config.speed*Math.max(.2,width/1920);setGeometry(previous=>previous.height===outer.offsetHeight&&previous.width===width&&previous.travel===travel&&previous.seconds===travel/(speed||1)?previous:{height:outer.offsetHeight,width,travel,seconds:travel/(speed||1)});};
    const observer=new ResizeObserver(measure);observer.observe(outer);observer.observe(inner);measure();
    return()=>observer.disconnect();
  },[visible,config.speed,config.title,config.message,config.date,config.image,config.size,config.mode,config.revision]);
  const sermon=config.sermon;
  const reserve=visible && config.position==='bottom';
  const banner=sermon && (sermon.name.trim()||sermon.title.trim()||sermon.reference.trim()) ?
    <div className="sermon-layer" data-align={sermon.align} style={{bottom:captionActive?'15%':0,paddingBottom:reserve?'calc(2% + var(--ticker-height, 0px))':'3%'}}>
      <SermonCard value={sermon}/>
    </div>:null;
  if(!visible)return banner;
  const staticMode=config.mode==='static';
  return <><div className="absolute inset-0 pointer-events-none" style={{"--ticker-height":geometry.height+"px"} as React.CSSProperties}>{banner}</div><div ref={viewport} aria-label="News ticker" className={`mg-news-ticker pointer-events-none absolute inset-x-0 z-30 overflow-hidden ${config.position==='top'?'top-0':captionActive?'bottom-[15%]':'bottom-0'}`} style={{backgroundColor:config.background+Math.round(config.opacity*2.55).toString(16).padStart(2,'0'),color:config.foreground,containerType:'inline-size'}}>
    <div key={config.revision} ref={content} className={`mg-news-content flex items-center gap-[1.5cqw] py-[.55cqw] px-[1.4cqw] ${staticMode?'w-full justify-center flex-wrap text-center':'w-max whitespace-nowrap'}`} style={{fontSize:`clamp(9px,${config.size/19.2}cqw,76px)`,lineHeight:1.25,fontWeight:600,...(!staticMode?{animation:geometry.width?`mg-news-scroll ${geometry.seconds}s linear infinite`:undefined,'--mg-start':geometry.width+'px','--mg-end':-(geometry.travel-geometry.width)+'px'}:{})} as React.CSSProperties}>
      {config.image&&<img src={config.image} alt="" className="h-[3.4em] w-[3.4em] shrink-0 rounded-md object-cover"/>}
      {config.title&&<strong className={staticMode?'break-words max-w-full':''}>{config.title}</strong>}
      {config.message&&<span className={staticMode?'break-words max-w-full':'whitespace-pre'}>{config.message.replace(/\r?\n/g,'   •   ')}</span>}
      {config.date&&<span className="opacity-90">{config.date}</span>}
    </div>
  </div></>;
}
