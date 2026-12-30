import {memo} from 'react';
import { InputTint, opacityOf } from '../components/mixerColor';
import { YouTubePipPlayer } from '../components/YouTubePipPlayer';
import { parseYouTubeSource } from '../components/youtubeSource.js';
import { matchesYouTubeCue } from '../components/youtubePlayback.js';
import { ReadyTransition, transitionNames } from '../components/ReadyTransition';
import { useLocalCameraFrame } from '../components/localCameraFrame';
import { useLocalMediaStream } from '../components/localMediaRelay';
import { useEffect, useRef, useState } from 'react';
import type { RemoteConnection } from './useRemoteState';
import { MediaSourceVideo } from '../components/MediaSourceVideo';
import { getPipCameraFrame } from './pipFrame';

function CameraVideo({ conn, enabled, className = '', textVisible = false, programVisible = true }: { conn: RemoteConnection; enabled: boolean; className?: string; textVisible?:boolean; programVisible?: boolean }) {
	const [streamState, setStream] = useState<{id: string; media: MediaStream} | null>(null);
	const [devicePipStreams, setDevicePipStreams] = useState<Record<string, MediaStream>>({});
	const [devicePipErrors, setDevicePipErrors] = useState<Record<string, string>>({});
	const [frameState, setFrameSrc] = useState<{id: string; src: string} | null>(null);
	const peerRef = useRef<RTCPeerConnection | null>(null);
	const candidatesRef = useRef<RTCIceCandidateInit[]>([]);
	const { sendSignal, onSignal, clientId } = conn;
	const cameraId = conn.state.cameraMixer?.programId;
	const stream = streamState?.id === cameraId ? streamState?.media || null : null;
	const frameSrc = frameState?.id === cameraId ? frameState?.src || '' : '';
		const programRevision = conn.state.cameraMixer?.programRevision || 0;
	const programSourceType = conn.state.cameraMixer?.programSourceType || 'remote';
	const localDeviceId = conn.state.cameraMixer?.localDeviceId;
	const solidColor = conn.state.cameraMixer?.programSolidColor || conn.state.cameraMixer?.solidColor || '#000000';
	const transition = conn.state.cameraMixer?.transition || 'cut';
	const cameraTransforms = conn.state.cameraMixer?.cameraTransforms || {};
	const cameraDigitalZoom = conn.state.cameraMixer?.cameraDigitalZoom || {};
	const zoomFor = (key: string) => {const value = cameraDigitalZoom[key];return Number.isFinite(value) ? Math.max(1,Math.min(3,value)) : 1;};
	const pipSources = conn.state.cameraMixer?.pipSources || [];
	const devicePipKey = JSON.stringify([...new Set(pipSources.filter(source => source.sourceType === 'device' && source.deviceId).map(source => source.deviceId as string))]);
	const mediaSources = conn.state.cameraMixer?.mediaSources || [];
	const programMediaId = conn.state.cameraMixer?.programMediaId;
	const mediaSource = mediaSources.find(source => source.id === programMediaId);
	const youtubeUrl=mediaSource?.items[mediaSource.activeIndex]?.src || '';
	const isYoutube=programSourceType==='video'&&Boolean(parseYouTubeSource(youtubeUrl));
	const youtubePlayback=conn.state.cameraMixer?.youtubePlayback;
	const cue=mediaSource&&matchesYouTubeCue(youtubePlayback,mediaSource.id,youtubeUrl)?youtubePlayback:null;
	const cameraFrame = conn.state.cameraFrame;
	const cameraFrames = conn.state.cameraFrames || {};
	const relayedFrame = cameraFrame && cameraFrame.cameraId === cameraId
		? `data:image/jpeg;base64,${cameraFrame.frame}`
		: '';
	const programRelayFrame = programSourceType === 'remote' && cameraId
		? cameraFrames[cameraId] || cameraFrames[`program:${cameraId}`] || ''
		: programSourceType === 'device' && localDeviceId
			? cameraFrames[`program:device:${localDeviceId}`] || ''
			: '';
	const isLocalOutput = Boolean(window.electronAPI?.mediaRelay);
  const localSourceId = programSourceType === 'device' && localDeviceId ? `device:${localDeviceId}` : cameraId || '';
  const localCameraEnabled = enabled && programVisible && isLocalOutput && ['device', 'remote'].includes(programSourceType);
  const localStream = useLocalMediaStream(localSourceId, localCameraEnabled);
  const visibleStream = localStream || stream;
  const localFallback = useLocalCameraFrame(localSourceId, localCameraEnabled && !localStream);

	const audioMuted = conn.state.cameraMixer?.audioMuted ?? true;
	const audioRef = useRef<HTMLAudioElement>(null);
	

	useEffect(() => {
		const deviceIds = JSON.parse(devicePipKey) as string[];
		if (!enabled || isLocalOutput || deviceIds.length === 0) {
			setDevicePipStreams({});
			setDevicePipErrors({});
			return;
		}
		if (!navigator.mediaDevices?.getUserMedia) {
			setDevicePipStreams({});
			setDevicePipErrors(Object.fromEntries(deviceIds.map(deviceId => [deviceId, 'Camera capture is unavailable'])));
			return;
		}
		let active = true;
		const openedStreams: Record<string, MediaStream> = {};
		const errors: Record<string, string> = {};
		void Promise.all(deviceIds.map(async deviceId => {
			try {
				const nextStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } }, audio: false });
				if (!active) {
					nextStream.getTracks().forEach(track => track.stop());
					return;
				}
				openedStreams[deviceId] = nextStream;
			} catch (error) {
				errors[deviceId] = error instanceof Error ? error.message : String(error);
				console.error(`Could not open device camera for PiP (${deviceId}):`, error);
			}
		})).then(() => {
			if (active) {
				setDevicePipStreams(openedStreams);
				setDevicePipErrors(errors);
			}
		});
		return () => {
			active = false;
			Object.values(openedStreams).forEach(openedStream => {
				openedStream.getTracks().forEach(track => track.stop());
			});
		};
	}, [enabled, devicePipKey, programSourceType, localDeviceId, isLocalOutput]);

	useEffect(() => {
		if (!enabled || isLocalOutput || !programVisible || programSourceType !== 'remote' || !cameraId || !clientId) {
			peerRef.current?.close();
			peerRef.current = null;
			setStream(null);
			setFrameSrc(null);
			return;
		}
		let alive = true;
		candidatesRef.current = [];
		const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
		const receivedStream = new MediaStream();
		peerRef.current = peer;
		peer.ontrack = event => {
			if (!alive) return;
			const nextStream = event.streams[0] || receivedStream;
			if (!receivedStream.getTracks().includes(event.track)) receivedStream.addTrack(event.track);
			setStream({id:cameraId, media:nextStream});
		};
		peer.onconnectionstatechange = () => {
			if (alive && ['failed', 'disconnected', 'closed'].includes(peer.connectionState)) setStream(null);
			if (alive && peer.connectionState === 'connected' && receivedStream.getTracks().length) setStream({id:cameraId,media:receivedStream});
		};
		peer.onicecandidate = event => {
			if (event.candidate) sendSignal(cameraId, { type: 'candidate', candidate: event.candidate.toJSON() });
		};
		const stopListening = onSignal(async ({ from, payload }) => {
			if (from !== cameraId) return;
			if (payload.type === 'video-frame' && typeof payload.frame === 'string') {
				if(peer.connectionState !== 'connected') {setStream(null);setFrameSrc({id:cameraId,src:`data:image/jpeg;base64,${payload.frame}`});}
				return;
			}
			if (peerRef.current !== peer) return;
			if (payload.type === 'offer' && typeof payload.sdp === 'string') {
				await peer.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
				for (const candidate of candidatesRef.current) await peer.addIceCandidate(candidate).catch(() => undefined);
				candidatesRef.current = [];
				const answer = await peer.createAnswer();
				await peer.setLocalDescription(answer);
				sendSignal(cameraId, { type: 'answer', sdp: answer.sdp });
			} else if (payload.type === 'candidate' && payload.candidate) {
				const candidate = payload.candidate as RTCIceCandidateInit;
				if (peer.remoteDescription) await peer.addIceCandidate(candidate).catch(() => undefined);
				else candidatesRef.current.push(candidate);
			}
		});
		sendSignal(cameraId, { type: 'connect', role: 'program', clientId });
		return () => {
			alive = false;
			stopListening();
			sendSignal(cameraId, {type:'disconnect'});
			peer.close();
			if (peerRef.current === peer) peerRef.current = null;
			setStream(null);
			setFrameSrc(null);
		};
	}, [enabled, programVisible, programSourceType, cameraId, clientId, sendSignal, onSignal, isLocalOutput]);

	useEffect(() => {
		if (audioRef.current) audioRef.current.srcObject = visibleStream;
	}, [visibleStream]);

	const sourceId = programSourceType === 'device'
		? localDeviceId
		: programSourceType === 'color'
			? 'solid-color'
			: ['network', 'image', 'video'].includes(programSourceType)
				? programMediaId
				: cameraId;
	const sourceKey = `${programSourceType}:${sourceId}:${programRevision}:${mediaSource?.items[mediaSource.activeIndex]?.src || ''}:${programSourceType === 'color' ? solidColor : ''}`;
	const transform = cameraTransforms[conn.state.cameraMixer?.programCameraKey || sourceId || ''] || { rotation: 0, flipX: false, flipY: false };
	const transformStyle = { transform: `scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1}) rotate(${transform.rotation}deg) scale(${zoomFor(conn.state.cameraMixer?.programCameraKey || sourceId || '')})` };
	const animationName = transitionNames[transition];
  const suppressTint = conn.state.cameraMixer?.programTextOnly && !textVisible;
  const alpha = programSourceType==='color' && opacityOf(solidColor)<100;
	const renderPipFeed = (pip: typeof pipSources[number]) => {
		const pipTransform = cameraTransforms[pip.transformKey || pip.id] || { rotation: 0, flipX: false, flipY: false };
		const pipStyle = { transform: `scaleX(${pipTransform.flipX ? -1 : 1}) scaleY(${pipTransform.flipY ? -1 : 1}) rotate(${pipTransform.rotation}deg) scale(${zoomFor(pip.transformKey || pip.id)})` };
		const pipFrame = getPipCameraFrame(cameraFrames, pip.sourceType, pip.cameraId, pip.deviceId);
		if (isLocalOutput && (pip.sourceType === 'remote' || pip.sourceType === 'device')) return <LocalPip sourceId={pip.sourceType === 'device' ? `device:${pip.deviceId}` : pip.cameraId || ''} fallback={pipFrame} style={pipStyle} />;
		if (pip.sourceType === 'remote' && pipFrame) return <img src={pipFrame} alt="PiP camera feed" style={pipStyle} className="absolute inset-0 h-full w-full object-cover" />;
		if (pip.sourceType === 'device') {
			const pipStream = pip.deviceId ? devicePipStreams[pip.deviceId] : null;
			if (pipStream) return <video autoPlay muted playsInline ref={element => { if (element && element.srcObject !== pipStream) element.srcObject = pipStream; }} style={pipStyle} className="absolute inset-0 h-full w-full object-cover" />;
			if (pipFrame) return <img src={pipFrame} alt="PiP device feed" style={pipStyle} className="absolute inset-0 h-full w-full object-cover" />;
			return <div className="absolute inset-0 grid place-items-center bg-slate-950 px-1 text-center text-[10px] text-slate-300">{pip.deviceId && devicePipErrors[pip.deviceId] ? 'Camera unavailable' : 'Connecting camera…'}</div>;
		}
		if ((pip.sourceType === 'image' || pip.sourceType === 'video') && pip.mediaId) {
			const media = mediaSources.find(source => source.id === pip.mediaId);
			if (media?.type === 'image') return <img src={media.items[media.activeIndex]?.src} alt={media.name} className="absolute inset-0 h-full w-full object-cover" />;
			if (media?.type === 'video') {
                const url=media.items[media.activeIndex]?.src;
                if(url&&parseYouTubeSource(url)){
                    const mainCue=isYoutube&&media.id===programMediaId&&matchesYouTubeCue(youtubePlayback,media.id,url)?youtubePlayback:null;
                    const pipCue=conn.state.cameraMixer?.pipYoutubePlayback?.[pip.id];
                    return <YouTubePipPlayer source={media} url={url} mode="output" muted cue={mainCue||(matchesYouTubeCue(pipCue,media.id,url)?pipCue:null)} clockOffset={conn.serverOffset}/>;
                }
                return <MediaSourceVideo source={media} mutedOverride className="absolute inset-0 h-full w-full" />;
            }
		}
		if (pip.sourceType === 'color') return <div style={{ ...pipStyle, backgroundColor: pip.color || solidColor }} className="absolute inset-0 h-full w-full" />;
		if (pip.sourceType === 'remote') return <div className="absolute inset-0 grid place-items-center bg-slate-950 px-1 text-center text-[10px] text-slate-300">Camera unavailable</div>;
		return <div className="absolute inset-0 bg-black" />;
	};
	if (!enabled) return null;
	return <div className={className}>
		{programVisible && <ReadyTransition progress={conn.state.mixFade} youtube={isYoutube} sourceKey={sourceKey} animationName={animationName} revealDesktop={alpha}>
        {isYoutube && mediaSource ? <MediaSourceVideo key={sourceKey} source={mediaSource} youtubeMode="output" mutedOverride youtubeCue={cue} clockOffset={conn.serverOffset} className="absolute inset-0 h-full w-full"/> : <>
		{programSourceType === 'color' ? <div data-desktop-tint={alpha?true:undefined} className="absolute inset-0" style={{ backgroundColor: alpha && suppressTint ? "transparent" : solidColor }} /> : programSourceType === 'image' && mediaSource ? (
			<img crossOrigin="anonymous" src={mediaSource.items[mediaSource.activeIndex]?.src} alt={mediaSource.name} className={`absolute inset-0 h-full w-full bg-black ${mediaSource.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: mediaSource.fit === 'boxed' ? 'contain' : mediaSource.fit, backgroundColor: mediaSource.fit === 'boxed' ? '#000' : undefined }} />
		) : (programSourceType === 'video' || programSourceType === 'network') && mediaSource ? (
			<MediaSourceVideo source={mediaSource} className="absolute inset-0 h-full w-full" />
		) : <>
		{visibleStream?.getVideoTracks().some(track => track.readyState === 'live') ? (
				<video autoPlay muted playsInline ref={element => { if (element && element.srcObject !== visibleStream) element.srcObject = visibleStream; }} style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
			) : localFallback || relayedFrame || frameSrc ? (
			<img src={localFallback || relayedFrame || frameSrc} alt="Camera Stream" style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : stream?.getVideoTracks().some(track => track.readyState === 'live') ? (
			<video autoPlay muted playsInline ref={element => { if (element && element.srcObject !== stream) element.srcObject = stream; }} style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : programRelayFrame ? (
			<img src={programRelayFrame} alt="Program camera feed" style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : (
			<video autoPlay muted playsInline ref={element => { if (element && element.srcObject !== stream) element.srcObject = stream; }} style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		)}
		
		</>}
		</>}</ReadyTransition>}
		{programVisible && programSourceType!=='color' && <InputTint color={suppressTint ? "transparent" : conn.state.cameraMixer?.programTint}/>}
		{programVisible && <audio ref={audioRef} autoPlay muted={audioMuted || isLocalOutput} />}
		{pipSources.map(pip => <div key={pip.id} className="absolute overflow-hidden rounded border-2 border-white/80 bg-black shadow-xl" style={{ left: `${pip.x}%`, top: `${pip.y}%`, width: `${pip.width}%`, height: `${pip.height}%`, zIndex: 5 }}>{renderPipFeed(pip)}</div>)}
	</div>;
}

function LocalPip({ sourceId, fallback, style }: { sourceId: string; fallback: string; style: React.CSSProperties }) {
  const stream = useLocalMediaStream(sourceId, Boolean(sourceId));
  return stream ? <video autoPlay muted playsInline ref={element => { if (element && element.srcObject !== stream) element.srcObject = stream; }} style={style} className="absolute inset-0 h-full w-full object-cover" /> : fallback ? <img src={fallback} alt="Camera fallback" style={style} className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0 grid place-items-center bg-black text-white text-xs">Connecting camera</div>;
}

// Caption, clock and transcript changes must not rebuild the video and PiP tree.
export const RemoteCameraVideo = memo(CameraVideo, (a,b) =>
  a.enabled===b.enabled && a.className===b.className &&
  a.textVisible===b.textVisible && a.programVisible===b.programVisible &&
  a.conn.clientId===b.conn.clientId && a.conn.serverOffset===b.conn.serverOffset &&
  a.conn.sendSignal===b.conn.sendSignal && a.conn.onSignal===b.conn.onSignal &&
  a.conn.state.mixFade===b.conn.state.mixFade &&
  a.conn.state.cameraMixer===b.conn.state.cameraMixer &&
  a.conn.state.cameraFrame===b.conn.state.cameraFrame &&
  a.conn.state.cameraFrames===b.conn.state.cameraFrames);
