import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type Still = { src: string; fit: string; transform: string };
type Layer = { key: string; node: ReactNode; ready: boolean; still?: Still };
export function ReadyTransition({ sourceKey, children, animationName, available = true, pendingLabel }: { sourceKey: string; children: ReactNode; animationName?: string; available?: boolean; pendingLabel?: string }) {
  const [layers, setLayers] = useState<{ current: Layer; previous: Layer | null }>(() => ({current:{ key:sourceKey,node:children,ready:false },previous:null}));
  const latest = useRef(children);
  const root = useRef<HTMLDivElement>(null);
  const still = useRef<{key:string; frame:Still} | null>(null);
  const previousRoot = useRef<HTMLDivElement>(null);
  if (layers.current.key !== sourceKey) {
    setLayers({ current: {key:sourceKey,node:children,ready:false}, previous: layers.current.ready ? {...layers.current,node:latest.current,still:still.current?.key === layers.current.key ? still.current.frame : undefined} : layers.previous?.key === sourceKey ? null : layers.previous });
  } else latest.current = children;
  const ready = layers.current.ready && layers.current.key === sourceKey;
  useLayoutEffect(() => {
    if (ready || !available || !root.current) return;
    const host = root.current;
    let frame = 0;
    const check = (event?: Event) => {
      const media = host.querySelector('video,img,iframe');
      if (media instanceof HTMLVideoElement && (media.readyState < 2 || !media.videoWidth)) return;
      if (media instanceof HTMLImageElement && (!media.complete || !media.naturalWidth)) return;
      if (media instanceof HTMLIFrameElement && event?.target !== media) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setLayers(old => old.current.key === sourceKey ? {...old,current:{...old.current,ready:true}} : old));
    };
    host.addEventListener('loadeddata',check,true);
    host.addEventListener('playing',check,true);
    host.addEventListener('load',check,true);
    const interval = window.setInterval(() => check(), 150);
    check();
    return () => { cancelAnimationFrame(frame); window.clearInterval(interval); host.removeEventListener('loadeddata',check,true); host.removeEventListener('playing',check,true); host.removeEventListener('load',check,true); };
  }, [sourceKey, ready, available]);
  useLayoutEffect(() => {
    if (!ready || !root.current) return;
    const host = root.current;
    const canvas = document.createElement('canvas');
    const capture = () => {
      const video = host.querySelector('video');
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      try {
        canvas.width = Math.min(480, video.videoWidth);
        canvas.height = Math.max(1, Math.round(video.videoHeight * canvas.width / video.videoWidth));
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const style = getComputedStyle(video);
        still.current = {key:sourceKey,frame:{src:canvas.toDataURL('image/jpeg',0.85),fit:style.objectFit,transform:style.transform}};
      } catch { still.current = null; }
    };
    capture();
    const interval = window.setInterval(capture, 1000);
    return () => window.clearInterval(interval);
  }, [ready, sourceKey]);
  useLayoutEffect(() => {
    previousRoot.current?.querySelectorAll('video,audio').forEach(media => { (media as HTMLMediaElement).muted = true; });
    if (!ready || !layers.previous) return;
    const timeout = window.setTimeout(() => setLayers(old => old.current.key === sourceKey ? {...old,previous:null} : old), animationName ? 450 : 0);
    return () => window.clearTimeout(timeout);
  }, [ready, sourceKey, layers.previous, animationName]);
  return <>{layers.previous && <div key={layers.previous.key} ref={previousRoot} className="absolute inset-0 overflow-hidden" aria-hidden="true">{layers.previous.still ? <img src={layers.previous.still.src} alt="" className="absolute inset-0 h-full w-full" style={{objectFit:layers.previous.still.fit as React.CSSProperties["objectFit"], transform:layers.previous.still.transform}}/> : layers.previous.node}</div>}<div key={sourceKey} ref={root} className="absolute inset-0 overflow-hidden" style={{visibility:ready ? 'visible' : 'hidden', animation:ready && layers.previous && animationName ? animationName + ' 420ms ease both' : undefined}}>{children}</div>{!ready && pendingLabel && <div className="absolute bottom-2 right-2 rounded bg-black/75 px-2 py-1 text-xs text-amber-200">{pendingLabel}</div>}</>;
}
