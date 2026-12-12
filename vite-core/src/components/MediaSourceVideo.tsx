import { useEffect, useState } from 'react';

type MediaItem = { name: string; src: string };
type VideoSource = { id: string; items: MediaItem[]; activeIndex: number; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number; fit: 'cover' | 'contain' | 'fill' | 'boxed' };

export function MediaSourceVideo({ source, className = '', style, onAdvance, mutedOverride }: { source: VideoSource; className?: string; style?: React.CSSProperties; onAdvance?: (nextIndex: number) => void; mutedOverride?: boolean }) {
  const [activeIndex, setActiveIndex] = useState(source.activeIndex);
  useEffect(() => setActiveIndex(source.activeIndex), [source.id, source.activeIndex]);
  const item = source.items[activeIndex];
  if (!item) return null;
  return <video
    key={`${source.id}:${activeIndex}`}
    src={item.src}
    crossOrigin="anonymous"
    autoPlay
    muted={mutedOverride ?? source.muted}
    loop={source.loopMode === 'one'}
    playsInline
    ref={element => { if (element) element.volume = source.volume; }}
    onEnded={() => { if (source.loopMode === 'all' && source.items.length > 1) { const nextIndex = (activeIndex + 1) % source.items.length; setActiveIndex(nextIndex); onAdvance?.(nextIndex); } }}
    className={className}
    style={{ objectFit: source.fit === 'boxed' ? 'contain' : source.fit, ...style }}
  />;
}
