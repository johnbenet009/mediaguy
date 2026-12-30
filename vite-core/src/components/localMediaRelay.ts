import { useEffect, useRef, useState } from 'react';
import { tuneLocalVideoSender, nextRelayAdaptation, preferLocalVideoCodec } from './cameraQuality.js';
import { currentPerformanceProfile, PERFORMANCE_PROFILES } from './performanceSettings';

type RelayMessage = { requestId: string; sourceId: string; type: 'offer' | 'answer' | 'close' | 'unavailable' | 'quality' | 'candidate'; candidate?: RTCIceCandidateInit; quality?: {width:number;height:number;fps:number}; description?: RTCSessionDescriptionInit; from?: number; target?: number };

const gather = (peer: RTCPeerConnection) => new Promise<void>(resolve => {
  if (peer.iceGatheringState === 'complete') return resolve();
  const finish = () => {
    clearTimeout(timeout);
    peer.removeEventListener('icegatheringstatechange', change);
    resolve();
  };
  const change = () => { if (peer.iceGatheringState === 'complete') finish(); };
  const timeout = window.setTimeout(finish, 1800);
  peer.addEventListener('icegatheringstatechange', change);
});

export function useLocalMediaHost(streams: Record<string, MediaStream>, onQuality?: (sourceId:string, output:number, quality:{width:number;height:number;fps:number})=>void) {
  const onQualityRef=useRef(onQuality); onQualityRef.current=onQuality;
  const streamsRef = useRef(streams);
  streamsRef.current = streams;
  useEffect(() => {
    const peers = new Map<string, RTCPeerConnection>();
    const pending = new Map<string,RTCIceCandidateInit[]>();
    const adaptation = new Map<string, {scale:number;low:number;high:number}>();
    const off = window.electronAPI?.onMediaRelay?.(async (message: RelayMessage) => {
      if (!message.from) return;
      const key = message.from + ':' + message.requestId;
      const previous = peers.get(key);
      if (message.type === 'quality' && message.quality && previous) {
        onQualityRef.current?.(message.sourceId,message.from,message.quality);
        const profile = PERFORMANCE_PROFILES[currentPerformanceProfile()];
        const track = previous.getSenders().find(sender => sender.track?.kind === 'video')?.track;
        const targetFps = Math.min(profile.fps, track?.getSettings().frameRate || profile.fps);
        const old = adaptation.get(key) || {scale:1,low:0,high:0};
        const next = nextRelayAdaptation(old,message.quality.fps,targetFps);
        adaptation.set(key,next);
        if (next.scale !== old.scale) void Promise.all(previous.getSenders().map(sender=>tuneLocalVideoSender(sender,profile,next.scale)));
        return;
      }
      if (message.type === 'close') { previous?.close(); peers.delete(key); pending.delete(key); adaptation.delete(key); return; }
      if(message.type==='candidate' && message.candidate && previous){if(previous.remoteDescription)void previous.addIceCandidate(message.candidate).catch(()=>undefined);else pending.set(key,[...(pending.get(key)||[]),message.candidate]);return;}
      if (message.type !== 'offer' || !message.description) return;
      previous?.close();
      pending.delete(key);
      adaptation.delete(key);
      const source = streamsRef.current[message.sourceId];
      const reply = (type: RelayMessage['type'], description?: RTCSessionDescriptionInit) => window.electronAPI?.mediaRelay?.({ target: message.from, requestId: message.requestId, sourceId: message.sourceId, type, description });
      if (!source?.getVideoTracks().some(track => track.readyState === 'live')) { peers.delete(key); reply('unavailable'); return; }
      const peer = new RTCPeerConnection({ iceServers: [] });
      peers.set(key, peer);
      let answerSent=false;
      const sendCandidate=(candidate:RTCIceCandidateInit)=>window.electronAPI?.mediaRelay?.({target:message.from,requestId:message.requestId,sourceId:message.sourceId,type:'candidate',candidate});
      peer.onicecandidate=event=>{if(event.candidate&&peers.get(key)===peer){const candidate=event.candidate.toJSON();if(answerSent)sendCandidate(candidate);}};
      peer.onconnectionstatechange = () => {
        if (['closed', 'failed'].includes(peer.connectionState)) {
          if (peers.get(key) === peer) { peers.delete(key); pending.delete(key); adaptation.delete(key); }
          peer.close();
        }
      };
      try {
        await peer.setRemoteDescription(message.description);
        for(const candidate of pending.get(key)||[])await peer.addIceCandidate(candidate).catch(()=>undefined);pending.delete(key);
        for (const track of source.getVideoTracks()) if (track.readyState === 'live') peer.addTrack(track, source);
        await peer.setLocalDescription(await peer.createAnswer());
        const quality = PERFORMANCE_PROFILES[currentPerformanceProfile()];
        await Promise.all(peer.getSenders().map(sender=>tuneLocalVideoSender(sender,quality)));
        peer.onconnectionstatechange = () => {
          if (peer.connectionState === 'connected') void Promise.all(peer.getSenders().map(sender=>tuneLocalVideoSender(sender,PERFORMANCE_PROFILES[currentPerformanceProfile()])));
          if (['closed','failed'].includes(peer.connectionState)) { if(peers.get(key)===peer) { peers.delete(key); pending.delete(key); adaptation.delete(key); } peer.close(); }
        };
        await gather(peer);
        if (peers.get(key) === peer && peer.localDescription) {reply('answer', peer.localDescription.toJSON());answerSent=true;}
      } catch {
        if (peers.get(key) === peer) { peers.delete(key); pending.delete(key); adaptation.delete(key); }
        peer.close();
        reply('unavailable');
      }
    });
    const qualityChanged = (event:StorageEvent) => {if(event.key==='mediaguy.performance') { adaptation.clear(); for(const peer of peers.values()) void Promise.all(peer.getSenders().map(sender=>tuneLocalVideoSender(sender,PERFORMANCE_PROFILES[currentPerformanceProfile()]))); }};
    window.addEventListener('storage',qualityChanged);
    return () => { window.removeEventListener('storage',qualityChanged); off?.(); for (const peer of peers.values()) peer.close(); peers.clear(); };
  }, []);
}

export function useLocalMediaStream(sourceId: string, enabled: boolean) {
  const [stream, setStream] = useState<{id: string; media: MediaStream} | null>(null);
  useEffect(() => {
    setStream(null);
    if (!enabled || !sourceId || !window.electronAPI?.mediaRelay) return;
    let alive = true;
    let peer: RTCPeerConnection | null = null;
    let requestId = '';
    let retry: number | undefined;
    let pendingCandidates:RTCIceCandidateInit[]=[];
    const send = (type: RelayMessage['type'], description?: RTCSessionDescriptionInit) => window.electronAPI?.mediaRelay?.({ requestId, sourceId, type, description });
    const connect = async () => {
      if (!alive) return;
      window.clearTimeout(retry);
      if (requestId) send('close');
      setStream(null);
      peer?.close();
      requestId = crypto.randomUUID();
      const current = new RTCPeerConnection({ iceServers: [] });
      peer = current;
      pendingCandidates=[];
      let offerSent=false;
      const sendCandidate=(candidate:RTCIceCandidateInit)=>window.electronAPI?.mediaRelay?.({requestId,sourceId,type:'candidate',candidate});
      current.onicecandidate=event=>{if(event.candidate && alive && peer===current){const candidate=event.candidate.toJSON();if(offerSent)sendCandidate(candidate);}};
      const videoTransceiver = current.addTransceiver('video', { direction: 'recvonly' });
      preferLocalVideoCodec(videoTransceiver, RTCRtpReceiver.getCapabilities('video'));
      const receiving = new MediaStream();
      current.ontrack = event => {
        if (!alive || peer !== current) return;
        receiving.addTrack(event.track);
        const show = () => { if(alive && peer===current && receiving.getVideoTracks().some(track=>!track.muted && track.readyState==='live')) { window.clearTimeout(retry); setStream({id:sourceId,media:receiving}); } };
        event.track.addEventListener('unmute', show);
        if(event.track.kind==='video')event.track.addEventListener('mute',()=>{if(alive&&peer===current){window.clearTimeout(retry);retry=window.setTimeout(()=>{if(event.track.muted && peer===current){setStream(null);void connect();}},3500);}});
        if(event.track.kind==='video') event.track.addEventListener('ended',()=>{if(alive && peer===current){setStream(null);window.clearTimeout(retry);retry=window.setTimeout(()=>void connect(),1000);}});
        show();
      };
      current.onconnectionstatechange = () => {
        if (!alive || peer !== current) return;
        if (current.connectionState === 'connected') {
          window.clearTimeout(retry);
          if (receiving.getVideoTracks().some(track=>!track.muted && track.readyState==='live')) setStream({id:sourceId,media:receiving});
          else retry=window.setTimeout(()=>{if(!receiving.getVideoTracks().some(track=>!track.muted && track.readyState==='live'))void connect();},6500);
        }
        else if (['failed', 'disconnected'].includes(current.connectionState)) {
          setStream(null);
          window.clearTimeout(retry);
          retry = window.setTimeout(() => void connect(), 1800);
        }
      };
      try {
        await current.setLocalDescription(await current.createOffer());
        await gather(current);
        if (!alive || peer !== current || !current.localDescription) return;
        send('offer', current.localDescription.toJSON());offerSent=true;
        retry = window.setTimeout(() => void connect(), 6500);
      } catch {
        if (alive && peer === current) retry = window.setTimeout(() => void connect(), 2500);
      }
    };
    const currentRetry = () => { window.clearTimeout(retry); retry = window.setTimeout(() => void connect(), 2200); };
    const off = window.electronAPI.onMediaRelay?.(async (message: RelayMessage) => {
      if (!alive || message.requestId !== requestId) return;
      if (message.type === 'answer' && message.description && peer) {
        try { await peer.setRemoteDescription(message.description);for(const candidate of pendingCandidates)await peer.addIceCandidate(candidate).catch(()=>undefined);pendingCandidates=[]; } catch { currentRetry(); }
      } else if(message.type==='candidate' && message.candidate && peer){
        if(peer.remoteDescription)void peer.addIceCandidate(message.candidate).catch(()=>undefined);else pendingCandidates.push(message.candidate);
      } else if (message.type === 'unavailable') {
        window.clearTimeout(retry);
        retry = window.setTimeout(() => void connect(), 2200);
      }
    });
    let stalledSamples = 0;
    let emptySamples = 0;
    let statsPeer: RTCPeerConnection | null = null;
    let previousStats: {peer: RTCPeerConnection; timestamp: number; frames: number} | null = null;
    let statsInFlight=false;
    const poll = window.setInterval(() => {
      const current=peer;
      if(statsInFlight || current?.connectionState!=='connected') return;
      statsInFlight=true;
      void current.getStats().then(stats=>{
        if(!alive || current!==peer)return;
        if (statsPeer !== current) { statsPeer = current; emptySamples = 0; stalledSamples = 0; }
        let sawVideo = false;
        stats.forEach(report=>{
          if(report.type!=='inbound-rtp' || (report.kind || report.mediaType)!=='video' || !report.frameWidth || !report.frameHeight) return;
          sawVideo = true;
          const fps = previousStats?.peer===current && report.timestamp > previousStats.timestamp && typeof report.framesDecoded === 'number'
            ? Math.max(0,(report.framesDecoded-previousStats.frames)*1000/(report.timestamp-previousStats.timestamp)) : report.framesPerSecond || 0;
          stalledSamples = previousStats?.peer === current && fps === 0 ? stalledSamples + 1 : 0;
          if (typeof report.framesDecoded === 'number') previousStats={peer:current,timestamp:report.timestamp,frames:report.framesDecoded};
          window.electronAPI?.mediaRelay?.({requestId,sourceId,type:'quality',quality:{width:report.frameWidth,height:report.frameHeight,fps}});
          if (stalledSamples >= 2 && current === peer) {
            stalledSamples = 0;
            setStream(null);
            currentRetry();
          }
        });
        emptySamples = sawVideo ? 0 : emptySamples + 1;
        if (emptySamples >= 3 && current === peer) {
          emptySamples = 0;
          setStream(null);
          currentRetry();
        }
      }).catch(()=>undefined).finally(()=>{statsInFlight=false;});
    },2000);
    void connect();
    return () => { window.clearInterval(poll); alive = false; window.clearTimeout(retry); if (requestId) send('close'); off?.(); peer?.close(); };
  }, [sourceId, enabled]);
  return enabled && stream?.id === sourceId ? stream.media : null;
}
