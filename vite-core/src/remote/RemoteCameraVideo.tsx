import { useEffect, useRef, useState } from 'react';
import type { RemoteConnection } from './useRemoteState';
import { MediaSourceVideo } from '../components/MediaSourceVideo';
import { DEFAULT_DISPLAY_BACKGROUND_COLOR } from '../components/projectionSettings';
import { getPipCameraFrame } from './pipFrame';

const transitionNames: Record<string, string> = {
	fade: 'cameraFadeIn', dissolve: 'cameraDissolveIn',
	'wipe-left': 'cameraWipeLeft', 'wipe-right': 'cameraWipeRight', 'wipe-up': 'cameraWipeUp', 'wipe-down': 'cameraWipeDown',
	'slide-left': 'cameraSlideLeft', 'slide-right': 'cameraSlideRight', 'zoom-in': 'cameraZoomIn', 'zoom-out': 'cameraZoomOut', flip: 'cameraFlipIn',
};

export function RemoteCameraVideo({ conn, enabled, className = '', programVisible = true }: { conn: RemoteConnection; enabled: boolean; className?: string; programVisible?: boolean }) {
	const [stream, setStream] = useState<MediaStream | null>(null);
	const [devicePipStreams, setDevicePipStreams] = useState<Record<string, MediaStream>>({});
	const [devicePipErrors, setDevicePipErrors] = useState<Record<string, string>>({});
	const [frameSrc, setFrameSrc] = useState<string>('');
	const peerRef = useRef<RTCPeerConnection | null>(null);
	const candidatesRef = useRef<RTCIceCandidateInit[]>([]);
	const { sendSignal, onSignal, clientId } = conn;
	const cameraId = conn.state.cameraMixer?.programId;
		const programRevision = conn.state.cameraMixer?.programRevision || 0;
	const programSourceType = conn.state.cameraMixer?.programSourceType || 'remote';
	const localDeviceId = conn.state.cameraMixer?.localDeviceId;
	const solidColor = conn.state.cameraMixer?.programSolidColor || conn.state.cameraMixer?.solidColor || DEFAULT_DISPLAY_BACKGROUND_COLOR;
	const transition = conn.state.cameraMixer?.transition || 'cut';
	const cameraTransforms = conn.state.cameraMixer?.cameraTransforms || {};
	const pipSources = conn.state.cameraMixer?.pipSources || [];
	const devicePipKey = JSON.stringify([...new Set(pipSources.filter(source => source.sourceType === 'device' && source.deviceId).map(source => source.deviceId as string))]);
	const mediaSources = conn.state.cameraMixer?.mediaSources || [];
	const programMediaId = conn.state.cameraMixer?.programMediaId;
	const mediaSource = mediaSources.find(source => source.id === programMediaId);
	const cameraFrame = conn.state.cameraFrame;
	const cameraFrames = conn.state.cameraFrames || {};
	const relayedFrame = cameraFrame && cameraFrame.cameraId === cameraId
		? `data:image/jpeg;base64,${cameraFrame.frame}`
		: '';
	const programRelayFrame = programSourceType === 'remote' && cameraId
		? cameraFrames[`program:${cameraId}`] || ''
		: programSourceType === 'device' && localDeviceId
			? cameraFrames[`program:device:${localDeviceId}`] || ''
			: '';
	const audioMuted = conn.state.cameraMixer?.audioMuted ?? true;
	const audioRef = useRef<HTMLAudioElement>(null);
	const outputVideoRef = useRef<HTMLVideoElement | null>(null);
	const outputImageRef = useRef<HTMLImageElement | null>(null);
	const outgoingFrameRef = useRef('');
	const previousSourceRef = useRef<string | null>(null);
	const [outgoingFrame, setOutgoingFrame] = useState('');

	useEffect(() => {
		const interval = window.setInterval(() => {
			const video = outputVideoRef.current;
			const image = outputImageRef.current;
			try {
				const canvas = document.createElement('canvas');
				if (video && video.readyState >= 2) {
					canvas.width = video.videoWidth;
					canvas.height = video.videoHeight;
					canvas.getContext('2d')?.drawImage(video, 0, 0);
				} else if (image?.complete && image.naturalWidth > 0) {
					canvas.width = image.naturalWidth;
					canvas.height = image.naturalHeight;
					canvas.getContext('2d')?.drawImage(image, 0, 0);
				}
				if (canvas.width && canvas.height) outgoingFrameRef.current = canvas.toDataURL('image/jpeg', 0.8);
			} catch { /* Keep the last frame if capture is temporarily unavailable. */ }
		}, 250);
		return () => window.clearInterval(interval);
	}, []);

	useEffect(() => {
		const deviceIds = JSON.parse(devicePipKey) as string[];
		if (!enabled || deviceIds.length === 0) {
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
			Object.entries(openedStreams).forEach(([deviceId, openedStream]) => {
				openedStream.getTracks().forEach(track => track.stop());
			});
		};
	}, [enabled, devicePipKey, programSourceType, localDeviceId]);

	useEffect(() => {
		if (!enabled || !programVisible || programSourceType === 'device' || !cameraId || !clientId) {
			peerRef.current?.close();
			peerRef.current = null;
			setStream(null);
			setFrameSrc('');
			return;
		}
		let alive = true;
		const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
		const receivedStream = new MediaStream();
		peerRef.current = peer;
		peer.ontrack = event => {
			if (!alive) return;
			const nextStream = event.streams[0] || receivedStream;
			if (!event.streams[0] && !nextStream.getTracks().includes(event.track)) nextStream.addTrack(event.track);
			setStream(nextStream);
		};
		peer.onconnectionstatechange = () => {
			if (alive && ['failed', 'disconnected', 'closed'].includes(peer.connectionState)) setStream(null);
		};
		peer.onicecandidate = event => {
			if (event.candidate) sendSignal(cameraId, { type: 'candidate', candidate: event.candidate.toJSON() });
		};
		const stopListening = onSignal(async ({ from, payload }) => {
			if (from !== cameraId) return;
			if (payload.type === 'video-frame' && typeof payload.frame === 'string') {
				setFrameSrc(`data:image/jpeg;base64,${payload.frame}`);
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
			peer.close();
			if (peerRef.current === peer) peerRef.current = null;
			setStream(null);
			setFrameSrc('');
		};
	}, [enabled, programVisible, programSourceType, cameraId, clientId, sendSignal, onSignal]);

	useEffect(() => {
		if (audioRef.current) audioRef.current.srcObject = stream;
	}, [stream]);

	const sourceId = programSourceType === 'device'
		? localDeviceId
		: programSourceType === 'color'
			? 'solid-color'
			: programSourceType === 'network'
				? programMediaId
				: cameraId;
	const sourceKey = `${programSourceType}:${sourceId}:${programRevision}`;
	const transform = cameraTransforms[conn.state.cameraMixer?.programCameraKey || sourceId || ''] || { rotation: 0, flipX: false, flipY: false };
	const transformStyle = { transform: `scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1}) rotate(${transform.rotation}deg)` };
	const animationName = transitionNames[transition];
	const renderPipFeed = (pip: typeof pipSources[number]) => {
		const pipTransform = cameraTransforms[pip.transformKey || pip.id] || { rotation: 0, flipX: false, flipY: false };
		const pipStyle = { transform: `scaleX(${pipTransform.flipX ? -1 : 1}) scaleY(${pipTransform.flipY ? -1 : 1}) rotate(${pipTransform.rotation}deg)` };
		const pipFrame = getPipCameraFrame(cameraFrames, pip.sourceType, pip.cameraId, pip.deviceId);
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
			if (media?.type === 'video') return <MediaSourceVideo source={media} mutedOverride className="absolute inset-0 h-full w-full" />;
		}
		if (pip.sourceType === 'color') return <div style={{ ...pipStyle, backgroundColor: pip.color || solidColor }} className="absolute inset-0 h-full w-full" />;
		if (pip.sourceType === 'remote') return <div className="absolute inset-0 grid place-items-center bg-slate-950 px-1 text-center text-[10px] text-slate-300">Camera unavailable</div>;
		return <div className="absolute inset-0 bg-black" />;
	};
	useEffect(() => {
		const cacheSolidColor = () => {
			if (programSourceType !== 'color') return;
			const canvas = document.createElement('canvas');
			canvas.width = 1;
			canvas.height = 1;
			const context = canvas.getContext('2d');
			if (context) {
				context.fillStyle = solidColor;
				context.fillRect(0, 0, 1, 1);
				outgoingFrameRef.current = canvas.toDataURL('image/jpeg', 0.8);
			}
		};
		if (previousSourceRef.current && previousSourceRef.current !== sourceKey && transition !== 'cut' && outgoingFrameRef.current) {
			setOutgoingFrame(outgoingFrameRef.current);
			const timeout = window.setTimeout(() => setOutgoingFrame(''), 460);
			cacheSolidColor();
			previousSourceRef.current = sourceKey;
			return () => window.clearTimeout(timeout);
		}
		previousSourceRef.current = sourceKey;
		setOutgoingFrame('');
		cacheSolidColor();
		return undefined;
	}, [sourceKey, transition, programSourceType, solidColor]);
	if (!enabled || (programVisible && programSourceType === 'remote' && !cameraId) || (programVisible && programSourceType === 'device' && !localDeviceId)) return null;
	return <div className={className}>
		{programVisible && outgoingFrame && <img src={outgoingFrame} alt="Previous camera input" className="absolute inset-0 h-full w-full object-cover" />}
		{programVisible && <div key={sourceKey} className="absolute inset-0" style={animationName ? { animation: `${animationName} 420ms ease both` } : undefined}>
		{programSourceType === 'color' ? <div className="absolute inset-0" style={{ backgroundColor: solidColor }} /> : programSourceType === 'image' && mediaSource ? (
			<img crossOrigin="anonymous" src={mediaSource.items[mediaSource.activeIndex]?.src} alt={mediaSource.name} className={`absolute inset-0 h-full w-full ${mediaSource.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: mediaSource.fit === 'boxed' ? 'contain' : mediaSource.fit, backgroundColor: mediaSource.fit === 'boxed' ? '#000' : undefined }} />
		) : programSourceType === 'video' && mediaSource ? (
			<MediaSourceVideo source={mediaSource} className="absolute inset-0 h-full w-full" />
		) : <>
		{relayedFrame || frameSrc ? (
			<img ref={outputImageRef} src={relayedFrame || frameSrc} alt="Camera Stream" style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : stream?.getVideoTracks().some(track => track.readyState === 'live') ? (
			<video autoPlay muted playsInline ref={element => { outputVideoRef.current = element; if (element && element.srcObject !== stream) element.srcObject = stream; }} style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : programRelayFrame ? (
			<img ref={outputImageRef} src={programRelayFrame} alt="Program camera feed" style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		) : (
			<video autoPlay muted playsInline ref={element => { outputVideoRef.current = element; if (element && element.srcObject !== stream) element.srcObject = stream; }} style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />
		)}
		<audio ref={audioRef} autoPlay muted={audioMuted} />
		</>}
		</div>}
		{pipSources.map(pip => <div key={pip.id} className="absolute overflow-hidden rounded border-2 border-white/80 bg-black shadow-xl" style={{ left: `${pip.x}%`, top: `${pip.y}%`, width: `${pip.width}%`, height: `${pip.height}%`, zIndex: 5 }}>{renderPipFeed(pip)}</div>)}
	</div>;
}
