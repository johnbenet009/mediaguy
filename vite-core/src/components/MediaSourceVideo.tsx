import { useEffect, useState, type MutableRefObject } from 'react';
import { parseYouTubeSource } from './youtubeSource.js';
import { YouTubePlayer, YouTubeSourcePlaceholder } from './YouTubePlayer';
import { type YouTubeCue, type YouTubeStatus, type YouTubeControl } from './youtubePlayback.js';
import { getVideoEndAction } from './videoPlayback.js';
import { getNetworkCameraMode } from './networkCameraSource.js';

type MediaItem = { name: string; src: string; streamMode?: 'auto' | 'video' | 'mjpeg' | 'iframe' };
type VideoSource = { id: string; items: MediaItem[]; activeIndex: number; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number; fit: 'cover' | 'contain' | 'fill' | 'boxed' };

export function MediaSourceVideo({ source, className = '', style, onAdvance, mutedOverride, youtubeMode = 'play', youtubeCue, youtubeControl, onYouTubeStatus, clockOffset }: { source: VideoSource; className?: string; style?: React.CSSProperties; onAdvance?: (nextIndex: number) => void; mutedOverride?: boolean; youtubeMode?: 'play' | 'preview' | 'thumbnail' | 'output'; youtubeCue?:YouTubeCue|null; youtubeControl?:MutableRefObject<YouTubeControl|null>; onYouTubeStatus?:(status:YouTubeStatus)=>void; clockOffset?:number }) {
  const [activeIndex, setActiveIndex] = useState(source.activeIndex);
  useEffect(() => setActiveIndex(source.activeIndex), [source.id, source.activeIndex]);
  const item = source.items[activeIndex];
  if (!item) return null;
  const youtube = parseYouTubeSource(item.src);
  if (youtube) {
    if (youtubeMode === 'thumbnail') return <YouTubeSourcePlaceholder name={item.name} className={className} style={style} />;
    return <YouTubePlayer key={`${source.id}:${activeIndex}:${item.src}`} url={item.src} name={item.name} muted={mutedOverride ?? source.muted} volume={source.volume} loop={source.loopMode} autoplay mode={youtubeMode==='preview'?'preview':youtubeMode==='output'?'output':'program'} cue={youtubeCue} controlRef={youtubeControl} onStatus={onYouTubeStatus} clockOffset={clockOffset} className={className} style={style} />;
  }
  const networkMode = getNetworkCameraMode(item.src, item.streamMode || 'auto');
  if (networkMode === 'mjpeg') {
    return <img
      key={`${source.id}:${activeIndex}:mjpeg`}
      src={item.src}
      alt={item.name || 'Network camera'}
      className={className}
      style={{ objectFit: source.fit === 'boxed' ? 'contain' : source.fit, ...style }}
    />;
  }
  if (networkMode === 'iframe') {
    return <iframe
      key={`${source.id}:${activeIndex}:iframe`}
      src={item.src}
      title={item.name || 'Network camera'}
      allow="fullscreen; autoplay; encrypted-media"
      referrerPolicy="no-referrer"
      className={className}
      style={{ border: 0, objectFit: source.fit === 'boxed' ? 'contain' : source.fit, ...style }}
    />;
  }
  return <video
    key={`${source.id}:${activeIndex}`}
    src={item.src}
    crossOrigin={item.src.startsWith('file:') ? 'anonymous' : undefined}
    autoPlay={youtubeMode!=='thumbnail' || !item.src.startsWith('mediaguy-media:')}
    preload={youtubeMode==='thumbnail'?'metadata':'auto'}
    muted={mutedOverride ?? source.muted}
    loop={source.loopMode === 'one'}
    playsInline
    ref={element => { if (element) element.volume = source.volume; }}
    onEnded={event => {
      if(youtubeMode==='thumbnail')return;
      const action = getVideoEndAction(source.loopMode, source.items.length, activeIndex);
      if (action.type === 'restart') {
        event.currentTarget.currentTime = 0;
        void event.currentTarget.play().catch(() => undefined);
      } else if (action.type === 'advance') {
        setActiveIndex(action.nextIndex);
        onAdvance?.(action.nextIndex);
      }
    }}
    className={className}
    style={{ objectFit: source.fit === 'boxed' ? 'contain' : source.fit, ...style }}
  />;
}
