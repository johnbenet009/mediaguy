import { DEFAULT_PHONE_CONTROL, describePhoneTrack, applyPhoneZoom, type CameraFacing, type PhoneControl } from './phoneCameraControls.js';
import { PhoneLensControls } from '../components/PhoneLensControls';
import { createVoiceEncoder } from './voiceRelay.js';
import { tuneVideoSender } from '../components/cameraQuality.js';
import { encodeRelayFrame, RELAY_INTERVAL_MS } from './cameraRelay';
import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Home, ShieldAlert, Mic, MicOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useRemoteState } from './useRemoteState';
import { ConnectionBadge, PinGate } from './RemoteShell';

export default function RemoteCameraControl() {
	const conn = useRemoteState();
	const [facingMode, setFacingMode] = useState<CameraFacing>('environment');
    const [cameraControl, setCameraControl] = useState<PhoneControl>(DEFAULT_PHONE_CONTROL);
    const controlRef = useRef<PhoneControl>(DEFAULT_PHONE_CONTROL);
    const switchingRef = useRef(false);
    const zoomingRef = useRef(false);
    const pendingZoom = useRef<number | null>(null);
    const actionsRef = useRef<{ select: (facing: string) => void; zoom: (value: number) => void }>({select: () => undefined, zoom: () => undefined});
    const publishControl = (next: PhoneControl) => {controlRef.current = next;setCameraControl(next);};
	const [stream, setStream] = useState<MediaStream | null>(null);
	const [error, setError] = useState('');
	const [starting, setStarting] = useState(false);
	const [includeAudio, setIncludeAudio] = useState(false);
    const [phoneMuted,setPhoneMuted]=useState(false);
    const [voiceRequested,setVoiceRequested]=useState(false);
    const [voiceActive,setVoiceActive]=useState(false);
    const voiceContext=useRef<AudioContext|null>(null);
    const mutedRef=useRef(phoneMuted);mutedRef.current=phoneMuted;
	const [cameraName, setCameraName] = useState(() => localStorage.getItem('stageCameraName') || '');
	const [cameraKey] = useState(() => {
		const saved = localStorage.getItem('stageCameraKey');
		if (saved) return saved;
		const generated = globalThis.crypto?.randomUUID?.() || `camera-${Date.now()}-${Math.random().toString(36).slice(2)}`;
		localStorage.setItem('stageCameraKey', generated);
		return generated;
	});
	const [relayActive, setRelayActive] = useState(false);
	const [operatorDraft,setOperatorDraft] = useState('');
	const requestedPeers = useRef(new Map<string, number>());
	const quality = useRef({width:1920,height:1080,fps:30});
	const [incomingMessage, setIncomingMessage] = useState<{ id: string; text: string } | null>(null);
	const [replyDraft, setReplyDraft] = useState('');
	const { sendSignal, onSignal, clientId } = conn;
	const peers = useRef(new Map<string, RTCPeerConnection>());
	const queuedCandidates = useRef(new Map<string, RTCIceCandidateInit[]>());
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const registeredRef = useRef(false);
    const mountedRef = useRef(true);
	const connectedRef = useRef(conn.connected);
	connectedRef.current = conn.connected;
	const cameraApiAvailable = Boolean(navigator.mediaDevices?.getUserMedia);
	const validCameraInvite = conn.auth.role === 'camera';
    const [screenAwake,setScreenAwake]=useState(false);
    useEffect(()=>{
        if(!stream||!navigator.wakeLock)return;
        let disposed=false;
        let lock:WakeLockSentinel|null=null;
        const acquire=async()=>{
            if(disposed||document.visibilityState!=='visible'||(lock&&!lock.released))return;
            try{const next=await navigator.wakeLock.request('screen');if(disposed){await next.release();return;}lock=next;setScreenAwake(true);next.addEventListener('release',()=>{if(!disposed)setScreenAwake(false);});}catch{if(!disposed)setScreenAwake(false);}
        };
        void acquire();
        document.addEventListener('visibilitychange',acquire);
        return()=>{disposed=true;document.removeEventListener('visibilitychange',acquire);void lock?.release().catch(()=>undefined);setScreenAwake(false);};
    },[stream]);


	useEffect(() => {
		if (videoRef.current) videoRef.current.srcObject = stream;
	}, [stream]);

	useEffect(() => {
		if (!conn.connected) {
			registeredRef.current = false;
			peers.current.forEach(peer => peer.close());
			peers.current.clear();
			requestedPeers.current.clear();
			setRelayActive(false);setVoiceRequested(false);
			queuedCandidates.current.clear();
		}
	}, [conn.connected]);

	useEffect(() => {
		if (!stream || !conn.connected || !conn.auth.ok || !validCameraInvite) return;
		const label = cameraName.trim() || `Phone camera ${cameraKey.slice(-4)}`;
		localStorage.setItem('stageCameraName', label);
		sendSignal('host', { type: 'register', label, cameraKey, audioEnabled: stream.getAudioTracks().length>0, audioMuted:mutedRef.current, cameraControl });
		registeredRef.current = true;
	}, [stream, conn.connected, conn.auth.ok, validCameraInvite, cameraName, cameraKey, sendSignal, cameraControl]);

	useEffect(() => {
		if (!stream || !conn.connected || !conn.auth.ok || !validCameraInvite || !registeredRef.current) return;
		const label = cameraName.trim() || `Phone camera ${cameraKey.slice(-4)}`;
		const heartbeat = window.setInterval(() => sendSignal('host', { type: 'register', label, cameraKey, audioEnabled: stream.getAudioTracks().length>0, audioMuted:mutedRef.current, cameraControl: controlRef.current }), 4000);
		return () => window.clearInterval(heartbeat);
	}, [stream, conn.connected, conn.auth.ok, validCameraInvite, cameraName, cameraKey, sendSignal]);

	useEffect(() => onSignal(({ from, payload }) => { void (async () => {
        if (from === 'host' && payload.type === 'camera-select' && typeof payload.cameraId === 'string') {actionsRef.current.select(payload.cameraId);return;}
        if (from === 'host' && payload.type === 'camera-zoom' && typeof payload.zoom === 'number' && Number.isFinite(payload.zoom)) {actionsRef.current.zoom(payload.zoom);return;}
        if(from==='host'&&payload.type==='camera-relay-audio'){setVoiceRequested(payload.enabled===true);return;}
		if (from === 'host' && payload.type === 'camera-quality') {
			const width=Number(payload.width),height=Number(payload.height),fps=Number(payload.fps);
			if(width>=480&&width<=3840&&height>=360&&height<=2160&&fps>=10&&fps<=30){quality.current={width,height,fps};streamRef.current?.getVideoTracks().forEach(track=>void track.applyConstraints({...track.getConstraints(),width:{ideal:width},height:{ideal:height},frameRate:{ideal:fps,max:fps}}).then(()=>Promise.all([...peers.current.values()].flatMap(peer=>peer.getSenders().map(sender=>tuneVideoSender(sender,quality.current))))).catch(()=>undefined));}
			return;
		}
		if (from === 'host' && payload.type === 'camera-message' && typeof payload.id === 'string' && typeof payload.text === 'string') {
			setIncomingMessage({ id: payload.id, text: payload.text });
			setReplyDraft('');
			return;
		}
		if (payload.type === 'disconnect') {
			requestedPeers.current.delete(from);if(from==='host')setVoiceRequested(false);
			peers.current.get(from)?.close();
			peers.current.delete(from);
			queuedCandidates.current.delete(from);
			return;
		}
		if (payload.type === 'connect' && stream) {
			requestedPeers.current.set(from, Date.now());
			peers.current.get(from)?.close();
			const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
			peers.current.set(from, peer);
			stream.getTracks().forEach(track => peer.addTrack(track, stream));
            peer.addEventListener('connectionstatechange',()=>{if(peer.connectionState==='connected')void Promise.all(peer.getSenders().map(sender=>tuneVideoSender(sender,quality.current)));});
			peer.onicecandidate = event => {
				if (event.candidate) sendSignal(from, { type: 'candidate', candidate: event.candidate.toJSON() });
			};
			const offer = await peer.createOffer();
			await peer.setLocalDescription(offer);
            await Promise.all(peer.getSenders().map(sender=>tuneVideoSender(sender,quality.current)));
			sendSignal(from, { type: 'offer', sdp: offer.sdp });
			return;
		}
		const peer = peers.current.get(from);
		if (!peer) return;
		if (payload.type === 'answer' && typeof payload.sdp === 'string') {
			await peer.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
			for (const candidate of queuedCandidates.current.get(from) || []) await peer.addIceCandidate(candidate).catch(() => undefined);
			queuedCandidates.current.delete(from);
		} else if (payload.type === 'candidate' && payload.candidate) {
			if (peer.remoteDescription) await peer.addIceCandidate(payload.candidate as RTCIceCandidateInit).catch(() => undefined);
			else queuedCandidates.current.set(from, [...(queuedCandidates.current.get(from) || []), payload.candidate as RTCIceCandidateInit]);
		}
	})().catch(error=>console.warn('Camera connection negotiation failed',error)); }), [onSignal, sendSignal, stream]);

	useEffect(() => {
		if (!stream || !conn.connected || !validCameraInvite) return;
		const canvas = document.createElement('canvas');
		const tick = () => {
			const targets = [...requestedPeers.current].filter(([id, started]) => {
				const peer = peers.current.get(id);
				return Date.now() - started >= 3500 && peer?.connectionState !== 'connected';
			});
			setRelayActive(targets.length > 0);
			if (!targets.length || !videoRef.current) return;
			try {
				const frame = encodeRelayFrame(videoRef.current,canvas);
				if (frame) targets.forEach(([id]) => sendSignal(id,{type:'video-frame',frame}));
			} catch (error) { console.warn('Phone video relay is temporarily unavailable',error); }
		};
		const timer = window.setInterval(tick, RELAY_INTERVAL_MS);
		return () => window.clearInterval(timer);
	}, [stream,conn.connected,validCameraInvite,sendSignal]);

    useEffect(()=>{
        if(!stream||!includeAudio||phoneMuted||!voiceRequested||!relayActive||!conn.connected)return;
        const context=voiceContext.current;
        if(!context||!stream.getAudioTracks().length)return;
        let source:MediaStreamAudioSourceNode,processor:ScriptProcessorNode,silent:GainNode;
        try{
            source=context.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
            processor=context.createScriptProcessor(4096,1,1);
            silent=context.createGain();silent.gain.value=0;
            const encode=createVoiceEncoder(context.sampleRate,data=>{
                const started=requestedPeers.current.get('host');
                if(started&&Date.now()-started>=3500&&peers.current.get('host')?.connectionState!=='connected'&&!mutedRef.current)sendSignal('host',{type:'audio-frame',data});
            });
            processor.onaudioprocess=event=>encode(event.inputBuffer.getChannelData(0));
            source.connect(processor);processor.connect(silent);silent.connect(context.destination);
            void context.resume().then(()=>setVoiceActive(true)).catch(()=>setVoiceActive(false));
        }catch{setVoiceActive(false);return;}
        return()=>{setVoiceActive(false);processor.onaudioprocess=null;source.disconnect();processor.disconnect();silent.disconnect();};
    },[stream,includeAudio,phoneMuted,voiceRequested,relayActive,conn.connected,sendSignal]);
    const togglePhoneMute=()=>{
        const next=!phoneMuted;mutedRef.current=next;setPhoneMuted(next);
        streamRef.current?.getAudioTracks().forEach(track=>{track.enabled=!next;});
        sendSignal('host',{type:'camera-audio-state',enabled:true,muted:next});
    };

    useEffect(() => {
        mountedRef.current = true;
        const activePeers = peers.current;
        return () => {
            mountedRef.current = false;
            if (registeredRef.current && connectedRef.current) sendSignal('host', {type: 'unregister'});
            activePeers.forEach(peer => peer.close());
            streamRef.current?.getTracks().forEach(track => track.stop());
            streamRef.current = null;
            pendingZoom.current = null;
            void voiceContext.current?.close().catch(()=>undefined);voiceContext.current=null;
        };
    }, [sendSignal]);

	const startCamera = async () => {
		setStarting(true);
		setError('');setPhoneMuted(false);mutedRef.current=false;
		try {
            if(includeAudio){try{voiceContext.current=new AudioContext();void voiceContext.current.resume().catch(()=>undefined);}catch{voiceContext.current=null;}}
			if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not provide camera access on this connection. Use a secure HTTPS remote link or a native app with camera permission support.');
			const next = await navigator.mediaDevices.getUserMedia({
				video: { facingMode, width: { ideal: quality.current.width }, height: { ideal: quality.current.height }, frameRate:{ideal:quality.current.fps,max:quality.current.fps} },
				audio: includeAudio?{echoCancellation:true,noiseSuppression:true,autoGainControl:true}:false,
			});
			if (!mountedRef.current) {next.getTracks().forEach(track=>track.stop());return;}
            streamRef.current = next;
            const control = await inspectCamera(next.getVideoTracks()[0], facingMode);
            if (!mountedRef.current || streamRef.current !== next) return;
            publishControl(control);setFacingMode(control.facing);
			setStream(next);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'Camera access was denied.');
            void voiceContext.current?.close().catch(()=>undefined);voiceContext.current=null;
		} finally {
			setStarting(false);
		}
	};

    const setZoom = async (value: number) => {
        if (switchingRef.current || !streamRef.current) return;
        pendingZoom.current = value;
        if (zoomingRef.current) return;
        zoomingRef.current = true;
        try {
            while (pendingZoom.current !== null && !switchingRef.current) {
                const target = pendingZoom.current;
                pendingZoom.current = null;
                const track: MediaStreamTrack | undefined = streamRef.current?.getVideoTracks()[0];
                if (!track || track.readyState !== 'live') break;
                const next = await applyPhoneZoom(track, controlRef.current, target);
                if (streamRef.current?.getVideoTracks()[0] === track && !switchingRef.current) publishControl(next);
            }
        } catch {
            if (streamRef.current) publishControl({...controlRef.current, error: 'Could not change zoom. Try again.'});
        } finally {zoomingRef.current = false;}
    };

    const inspectCamera = async (track: MediaStreamTrack, facing: CameraFacing): Promise<PhoneControl> => {
        const control = describePhoneTrack(track, facing);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(()=>[]);
        return {...control, deviceId:track.getSettings().deviceId, devices:devices.filter(d=>d.kind==='videoinput' && d.deviceId).slice(0,24).map((d,i)=>({id:d.deviceId,label:d.label || 'Camera '+(i+1)}))};
    };
    const switchCamera = async (selection: string) => {
        const deviceId = selection.startsWith('device:') ? selection.slice(7) : undefined;
        if (deviceId && !controlRef.current.devices?.some(d=>d.id===deviceId)) return;
        if (!deviceId && selection !== 'user' && selection !== 'environment') return;
        const newFacingMode: CameraFacing = deviceId ? controlRef.current.facing : selection as CameraFacing;
        const previousStream = streamRef.current;
        if (!previousStream || switchingRef.current || (deviceId ? deviceId === controlRef.current.deviceId : false)) return;
        switchingRef.current = true;
        setStarting(true);
        pendingZoom.current = null;
        const previousControl = controlRef.current;
        publishControl({...previousControl, busy: true, error: ''});
        setError('');
        const acquire = async (facing: CameraFacing, id?: string) => {
            const next = await navigator.mediaDevices.getUserMedia({video: {...(id ? {deviceId:{exact:id}} : {facingMode:{exact:facing}}), width: {ideal: quality.current.width}, height: {ideal: quality.current.height}, frameRate: {ideal: quality.current.fps, max: quality.current.fps}}, audio: false});
            const track = next.getVideoTracks()[0];
            const actual = track?.getSettings().facingMode;
            if (!track || (id && track.getSettings().deviceId && track.getSettings().deviceId !== id) || (!id && actual && actual !== facing)) {next.getTracks().forEach(item => item.stop());throw new Error('Camera unavailable');}
            return track;
        };
        const install = async (track: MediaStreamTrack, facing: CameraFacing, message = '') => {
            if (!mountedRef.current || streamRef.current !== previousStream) {track.stop();return;}
            const next = new MediaStream([track, ...previousStream.getAudioTracks()]);
            streamRef.current = next;
            setStream(next);
            const control = await inspectCamera(track, facing);
            if (!mountedRef.current || streamRef.current !== next) return;
            setFacingMode(control.facing);
            publishControl({...control, busy: false, error: message});
            await Promise.all([...peers.current.values()].map(async peer => {
                const sender = peer.getSenders().find(item => item.track?.kind === 'video');
                if (!sender) return;
                try {await sender.replaceTrack(track);await tuneVideoSender(sender, quality.current);} catch {peer.close();}
            }));
        };
        try {
            previousStream.getVideoTracks().forEach(track => track.stop());
            const track = await acquire(newFacingMode, deviceId);
            await install(track, newFacingMode);
        } catch {
            if (streamRef.current === previousStream) {
                try {await install(await acquire(previousControl.facing, previousControl.deviceId), previousControl.facing, 'Could not switch camera. Previous camera restored.');}
                catch {if (streamRef.current === previousStream) {stopCamera();setError('Camera unavailable. Start sharing again.');}}
            }
        } finally {switchingRef.current = false;setStarting(false);}
    };
    actionsRef.current = {select: facing => void switchCamera(facing), zoom: value => void setZoom(value)};

	const stopCamera = () => {
		if (registeredRef.current) sendSignal('host', { type: 'unregister' });
		registeredRef.current = false;
		peers.current.forEach(peer => peer.close());
		peers.current.clear();
		requestedPeers.current.clear();
		setRelayActive(false);setVoiceRequested(false);setPhoneMuted(false);
        void voiceContext.current?.close().catch(()=>undefined);voiceContext.current=null;
		streamRef.current?.getTracks().forEach(track => track.stop());
		streamRef.current = null;
        pendingZoom.current = null;
        publishControl({...DEFAULT_PHONE_CONTROL, facing: facingMode});
		setStream(null);
	};

    useEffect(()=>{
      if(!conn.auth.disconnectedByOperator&&!conn.auth.invalidCamera)return;
      streamRef.current?.getTracks().forEach(track=>track.stop());
      streamRef.current=null;
      setStream(null);
      void voiceContext.current?.close().catch(()=>undefined);voiceContext.current=null;
    },[conn.auth.disconnectedByOperator,conn.auth.invalidCamera]);

	return (
		<PinGate conn={conn}>
			<div className="min-h-dvh bg-slate-950 text-white">
				<header className="flex items-center gap-3 border-b border-slate-800 px-3 py-3 sm:px-5">
					<Link to="/remote" className="rounded p-2 text-slate-300 hover:bg-slate-800" title="Remote home"><Home className="h-4 w-4" /></Link>
					<Camera className="h-5 w-5 text-cyan-300" /><h1 className="flex-1 font-bold">Remote Camera</h1><ConnectionBadge connected={conn.connected} />
				</header>
				<main className="mx-auto max-w-xl space-y-4 p-3 sm:p-5">
					<div className="relative aspect-video overflow-hidden border border-slate-800 bg-black">
						<video ref={videoRef} autoPlay muted playsInline style={{transform: `scale(${cameraControl.digitalZoom})`}} className="h-full w-full object-cover" />
						{!stream && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500"><CameraOff className="mx-auto mb-2 h-7 w-7" />Camera preview</div>}
						{stream && <span className={`absolute left-2 top-2 rounded px-2 py-1 text-[10px] font-bold uppercase ${conn.connected?'bg-red-700':'bg-amber-700'}`}>{!conn.connected?'Reconnecting…':relayActive?voiceActive?'Sharing video + voice':'Sharing video · relay':'Camera sharing'}</span>}

					</div>
                    {stream && <PhoneLensControls control={cameraControl} onFacing={facing=>void switchCamera(facing)} onDevice={id=>void switchCamera("device:"+id)} onZoom={value=>void setZoom(value)} />}
					{!validCameraInvite && <div role="status" className="flex gap-2 border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100"><ShieldAlert className="h-4 w-4 shrink-0" /><span>Open the camera-only invitation link from the host. This page requires that link so camera access does not grant control of the timer or Bible.</span></div>}
					{(!window.isSecureContext || !cameraApiAvailable) && <div role="status" className="flex gap-2 border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100"><ShieldAlert className="h-4 w-4 shrink-0" /><span>This link cannot access your camera. Ask the MediaGuy operator for a new secure link, then open it in Safari or Chrome. If you are using offline Wi-Fi, complete the one-time phone setup first.</span></div>}
					<label className="block text-xs font-semibold text-slate-400">Camera name<input value={cameraName} disabled={Boolean(stream)} onChange={event => setCameraName(event.target.value)} placeholder={`Phone camera ${clientId.slice(-4)}`} maxLength={40} className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-500 disabled:opacity-60" /></label>
                    {!stream ? <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded border border-slate-700 bg-slate-900 p-3 text-sm"><input type="checkbox" checked={includeAudio} disabled={starting} onChange={event=>setIncludeAudio(event.target.checked)} className="mt-1 h-4 w-4 accent-cyan-500"/><span><strong>Send microphone audio</strong><span className="mt-1 block text-xs text-slate-300">Enable before starting if you are preaching or speaking. Leave off for a silent camera and lower data use. Your own preview stays silent to prevent feedback.</span></span></label>: <div className="rounded border border-slate-700 bg-slate-900 p-3 text-sm">{includeAudio?<div className="flex items-center justify-between gap-2"><span>{phoneMuted?'Your microphone is muted':'Microphone is being shared'}<span className="block text-xs text-slate-400">The operator controls whether it is heard on air.</span></span><button type="button" onClick={togglePhoneMute} className={phoneMuted?'rounded bg-red-800 px-3 py-2 font-bold':'rounded bg-cyan-800 px-3 py-2 font-bold'}>{phoneMuted?<MicOff size={18}/>:<Mic size={18}/>}<span className="text-xs">{phoneMuted?'Unmute':'Mute'}</span></button></div>:<p className="text-slate-300">Video only. To add audio, stop sharing, enable the microphone, then start again.</p>}{relayActive&&includeAudio&&!phoneMuted&&<p className="mt-2 text-xs text-amber-200">{voiceActive?'Low-bandwidth voice relay active.':'Voice relay waits for the operator to take your camera live and unmute audio.'}</p>}</div>}

					{error && <p role="alert" className="border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
					{stream ? <button type="button" onClick={stopCamera} className="min-h-12 w-full rounded bg-red-700 px-4 font-bold hover:bg-red-600"><CameraOff className="mr-2 inline h-4 w-4" />Stop sharing</button> : <button type="button" disabled={starting || switchingRef.current || !validCameraInvite || !cameraApiAvailable || !conn.connected || !clientId} onClick={() => void startCamera()} className="min-h-12 w-full rounded bg-cyan-700 px-4 font-bold text-white hover:bg-cyan-600 disabled:cursor-not-allowed disabled:opacity-40"><Camera className="mr-2 inline h-4 w-4" />{starting ? 'Starting camera...' : 'Start camera'}</button>}
					{stream && <form onSubmit={event=>{event.preventDefault();if(operatorDraft.trim()){sendSignal('host',{type:'camera-operator-message',id:crypto.randomUUID(),text:operatorDraft.trim()});setOperatorDraft('');}}} className="flex gap-2"><input value={operatorDraft} onChange={event=>setOperatorDraft(event.target.value)} maxLength={500} placeholder="Message the operator" className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-900 p-2"/><button disabled={!operatorDraft.trim()} className="rounded bg-cyan-800 px-3 text-sm font-bold disabled:opacity-40">Send</button></form>}
					<p className="text-center text-xs text-slate-400">{screenAwake?'Screen stays awake while sharing. Keep this page open.':'Keep this page open and your phone unlocked while sharing the camera.'}</p>
				</main>
				{incomingMessage && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/90 p-4" role="dialog" aria-modal="true" aria-labelledby="camera-message-title"><section className="w-full max-w-lg border border-cyan-700 bg-slate-900 p-5 shadow-2xl"><h2 id="camera-message-title" className="text-lg font-bold text-cyan-100">Message from the stage</h2><p className="mt-4 whitespace-pre-wrap break-words border-l-2 border-cyan-500 pl-3 text-base leading-relaxed">{incomingMessage.text}</p><label className="mt-5 block text-xs font-semibold text-slate-400">Reply<input value={replyDraft} onChange={event => setReplyDraft(event.target.value)} maxLength={500} placeholder="Optional reply" className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-950 px-3 text-sm text-white placeholder:text-slate-500" /></label><div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => { sendSignal('host', { type: 'camera-message-ack', id: incomingMessage.id }); setIncomingMessage(null); }} className="min-h-11 border border-slate-600 px-4 text-sm font-semibold hover:bg-slate-800">Okay</button><button type="button" onClick={() => { if (replyDraft.trim()) sendSignal('host', { type: 'camera-message-reply', id: incomingMessage.id, text: replyDraft.trim() }); sendSignal('host', { type: 'camera-message-ack', id: incomingMessage.id }); setIncomingMessage(null); }} className="min-h-11 bg-cyan-700 px-4 text-sm font-bold hover:bg-cyan-600">Reply and acknowledge</button></div></section></div>}
			</div>
		</PinGate>
	);
}
