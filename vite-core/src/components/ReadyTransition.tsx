import {useProgramProgress} from './TakeFader';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export const transitionNames: Record<string, string> = {
	fade: 'cameraFadeIn', dissolve: 'cameraDissolveIn',
	'wipe-left': 'cameraWipeLeft', 'wipe-right': 'cameraWipeRight', 'wipe-up': 'cameraWipeUp', 'wipe-down': 'cameraWipeDown',
	'slide-left': 'cameraSlideLeft', 'slide-right': 'cameraSlideRight', 'zoom-in': 'cameraZoomIn', 'zoom-out': 'cameraZoomOut', flip: 'cameraFlipIn',
};

const opposite:Record<string,string>={
  cameraWipeLeft:'cameraWipeRight', cameraWipeRight:'cameraWipeLeft',
  cameraWipeUp:'cameraWipeDown', cameraWipeDown:'cameraWipeUp',
  cameraSlideLeft:'cameraSlideRight', cameraSlideRight:'cameraSlideLeft',
  cameraZoomIn:'cameraZoomOut', cameraZoomOut:'cameraZoomIn',
};

type Still = { src: string; fit: string; transform: string };
type Layer = { key: string; node: ReactNode; ready: boolean; still?: Still };
export function ReadyTransition({ manualProgram, progress, youtube, sourceKey, children, animationName, revealDesktop = false, available = true, pendingLabel }: { manualProgram?:boolean; progress?:number; youtube?:boolean; sourceKey: string; children: ReactNode; animationName?: string; revealDesktop?: boolean; available?: boolean; pendingLabel?: string }) {
  const [layers, setLayers] = useState<{ current: Layer; previous: Layer | null }>(() => ({current:{ key:sourceKey,node:children,ready:false },previous:null}));
  const localProgress=useProgramProgress();
  const fraction=manualProgram ? localProgress : progress;
  const scrubbing=!!fraction && !!animationName;
  const scrub=useRef({key:sourceKey,fraction:0});
  if(scrub.current.key!==sourceKey)scrub.current={key:sourceKey,fraction:0};
  if(scrubbing)scrub.current.fraction=fraction!;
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
      if (youtube && (!(media instanceof HTMLIFrameElement) || media.dataset.playingFrame!=='true')) return;
      if (!youtube && media instanceof HTMLIFrameElement && event?.target !== media) return;
      if(frame)return;
      frame = requestAnimationFrame(() => setLayers(old => old.current.key === sourceKey ? {...old,current:{...old.current,ready:true}} : old));
    };
    host.addEventListener('loadeddata',check,true);
    host.addEventListener('playing',check,true);
    host.addEventListener('load',check,true);
    const interval = window.setInterval(() => check(), 150);
    check();
    return () => { cancelAnimationFrame(frame); window.clearInterval(interval); host.removeEventListener('loadeddata',check,true); host.removeEventListener('playing',check,true); host.removeEventListener('load',check,true); };
  }, [sourceKey, ready, available, youtube]);
  useLayoutEffect(() => {
    if (!ready || !root.current) return;
    const host = root.current;
    const canvas = document.createElement('canvas');
    const capture = () => {
      const video = host.querySelector('video');
      // File videos can keep playing underneath the incoming layer. Only
      // camera streams need a fallback frame when the old track is released.
      if (!video?.srcObject || video.readyState < 2 || !video.videoWidth) return;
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
    const oldPlayer=previousRoot.current?.querySelector<HTMLIFrameElement>('iframe[data-playing-frame]');
    if(oldPlayer)oldPlayer.contentWindow?.postMessage({type:'mediaguy-youtube-settings',muted:true},new URL(oldPlayer.src).origin);
    if (!ready || !layers.previous || scrubbing) return;
    // Wait for the actual animation to finish, including on a busy projector.
    const finish = () => setLayers(old => old.current.key === sourceKey ? {...old, previous:null} : old);
    const animated = revealDesktop ? previousRoot.current : root.current;
    const ended = (event:AnimationEvent) => { if(event.target===animated)finish(); };
    animated?.addEventListener('animationend',ended);
    const timeout = window.setTimeout(finish, animationName ? 1500 : 0);
    return () => { animated?.removeEventListener('animationend',ended); window.clearTimeout(timeout); };
  }, [ready, sourceKey, layers.previous, animationName, revealDesktop, scrubbing]);
  // Animating a transparent incoming layer alone cannot reveal the desktop.
  // Animate the outgoing picture away instead, with the new tint underneath.
  const effect = ready && layers.previous && animationName;
  const manual=scrub.current.fraction>0;
  // A negative delay samples the existing keyframes without repainting video
  // into a canvas on every pointer event. Resume from that offset on release.
  const timing=manual ? ' 420ms linear -'+(420*scrub.current.fraction)+'ms' : ' 420ms ease';
  const state=scrubbing?' paused both':' running both';
  const outgoing = effect && revealDesktop ? (opposite[effect] || effect) + timing + ' reverse' + state : undefined;
  const incoming = effect && !revealDesktop ? effect + timing + state : undefined;
  return <>
    {layers.previous && <div key={layers.previous.key} ref={previousRoot} data-outgoing=""
      className="absolute inset-0 overflow-hidden" aria-hidden="true"
      style={{animation:outgoing,zIndex:outgoing?1:undefined}}>
      {layers.previous.still ? <img src={layers.previous.still.src} alt="" className="absolute inset-0 h-full w-full"
        style={{objectFit:layers.previous.still.fit as React.CSSProperties["objectFit"], transform:layers.previous.still.transform}}/> : layers.previous.node}
    </div>}
    <div key={sourceKey} ref={root} className="absolute inset-0 overflow-hidden"
      style={{visibility:ready?'visible':'hidden',animation:incoming}}>{children}</div>
    {!ready && pendingLabel && <div className="absolute bottom-2 right-2 rounded bg-black/75 px-2 py-1 text-xs text-amber-200">{pendingLabel}</div>}
  </>;
}
