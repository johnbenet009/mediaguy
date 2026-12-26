import { useEffect, useState } from 'react';
import { buildYouTubeEmbedUrl, parseYouTubeSource } from './youtubeSource.js';
import { getVideoEndAction } from './videoPlayback.js';
import { getNetworkCameraMode } from './networkCameraSource.js';

type MediaItem = { name: string; src: string; streamMode?: 'auto' | 'video' | 'mjpeg' | 'iframe' };
type VideoSource = { id: string; items: MediaItem[]; activeIndex: number; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number; fit: 'cover' | 'contain' | 'fill' | 'boxed' };

export function MediaSourceVideo({ source, className = '', style, onAdvance, mutedOverride }: { source: VideoSource; className?: string; style?: React.CSSProperties; onAdvance?: (nextIndex: number) => void; mutedOverride?: boolean }) {
  const [activeIndex, setActiveIndex] = useState(source.activeIndex);
  useEffect(() => setActiveIndex(source.activeIndex), [source.id, source.activeIndex]);
  const item = source.items[activeIndex];
  if (!item) return null;
  const youtube = parseYouTubeSource(item.src);
  if (youtube) {
    const embedUrl = buildYouTubeEmbedUrl(item.src, source.loopMode, mutedOverride ?? source.muted);
    return <iframe
      key={`${source.id}:${activeIndex}:${embedUrl}`}
      src={embedUrl}
      title={item.name || 'YouTube video'}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      referrerPolicy="origin"
      className={className}
      style={{ border: 0, objectFit: source.fit === 'boxed' ? 'contain' : source.fit, ...style }}
    />;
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
    autoPlay
    muted={mutedOverride ?? source.muted}
    loop={source.loopMode === 'one'}
    playsInline
    ref={element => { if (element) element.volume = source.volume; }}
    onEnded={event => {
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
