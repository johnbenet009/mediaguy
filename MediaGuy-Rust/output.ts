import { usePerformanceProfile } from './performanceSettings';
export function useLocalMediaStream(sourceId: string, enabled: boolean) {
  const [profile] = usePerformanceProfile();
  const direct = enabled && sourceId.startsWith('device:') && !!window.electronAPI?.mediaRelay;
  const key = direct ? profile + sourceId : '';
  const [result,setResult] = useState<{key:string,stream:MediaStream|null,fail?:()=>void}|null>(null);
  useEffect(()=>{
    setResult(null);
    if (!key) return;
    return openDirect(sourceId.slice(7), PERFORMANCE_PROFILES[profile],
      (stream:MediaStream,fail:()=>void)=>{console.info('[projection] direct',stream.getVideoTracks()[0].getSettings().width);setResult({key,stream,fail});},
      ()=>{console.warn('[projection] using relay');setResult({key,stream:null});});
  },[key,profile,sourceId]);
  const current = result?.key === key ? result : null;
  const relay = useRelayStream(sourceId, enabled && (!direct || current?.stream === null));
  useEffect(()=>{
    if (!current?.stream) return;
    const observe = stallCounter(current.fail);
    let previous: {video:HTMLVideoElement,frames:number,time:number}|undefined;
    const timer = setInterval(()=>{
      const video = Array.from(document.querySelectorAll('video')).find(v=>v.srcObject===current.stream);
      if (!video || document.hidden) { observe(null,0); previous=undefined; return; }
      const {totalVideoFrames,droppedVideoFrames}=video.getVideoPlaybackQuality();
      const frames=totalVideoFrames-droppedVideoFrames;
      observe(video,frames);
      const time=performance.now();
      const fps=previous?.video===video ? Math.max(0,1000*(frames-previous.frames)/(time-previous.time)) : 0;
      previous={video,frames,time};
      window.electronAPI?.mediaRelay?.({requestId:'direct',sourceId,type:'quality',
        quality:{width:video.videoWidth,height:video.videoHeight,fps}});
    },2000);
    return ()=>clearInterval(timer);
  },[current,sourceId]);
  return current?.stream || relay;
}


