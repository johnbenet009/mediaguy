import { useCallback, useEffect, useRef, useState } from 'react';
import type { NewsTicker } from '../components/newsTickerState.js';
import type { YouTubeCue } from '../components/youtubePlayback.js';
import type { SongSlide } from '../types';

export interface RemoteTimerState {
	minutes: number;
	seconds: number;
	isRunning: boolean;
	isPaused: boolean;
	isAttention: boolean;
	isComplete: boolean;
	programName: string;
	backgroundCleared?: boolean;
	overlayMode?: 'auto'|'hidden'|'shown';
}

export interface RemoteState {
  mixFade?:number;
  mixerDeck?:import('../components/TakeFader').MixerDeck;
	serverTime?: number;
	newsTicker?: NewsTicker;
    timerDeadline?: number | null;
    timerDisplayId?: number | null;
    bibleDisplayId?: number | null;
    caption?: { enabled: boolean; text: string; style?: import('../components/LiveCaptionOverlay').CaptionStyle };
	timer?: RemoteTimerState;
	extraTime?: { isRunning: boolean; minutes: number; seconds: number };
	programs?: Array<{ id: string; name: string; duration: number; categoryId?: string }>;
	categories?: Array<{ id: string; name: string; color?: string }>;
	auto?: {
		enabled: boolean;
		categoryId: string;
		queueIds: string[];
		index: number;
		transition: { programId: string; programName: string; deadline: number } | null;
		cooldownSec: number;
	};
	alert?: { message: string; show: boolean; flashing: boolean };
	clock?: { time: string; use12: boolean; show: boolean; mode?: 'off'|'brief'|'permanent'|'flash' };
	nextProgram?: { id: string; name: string; duration: number } | null;
	transcribe?: {
		transcript: string;
		interim: string;
		isListening: boolean;
		status: string;
		bibleReference?: { book: string; chapter: number; verse: number; label: string } | null;
	};
	bible?: {
		books: Array<{ id: number; name: string }>;
		bookId: number | null;
		chapter: number | null;
		verse: number | null;
		presented: string;
		isShowing: boolean;
	};
	songs?: Array<{ id: string; title: string; lyrics: string; slides?: SongSlide[]; sourceUrl?: string; updatedAt: number }>;
	songProjection?: { songId: string; title: string; slideIndex: number; isShowing: boolean };
	songCommandResult?: { requestId: string; ok: boolean; message: string };
	cameraMixer?: {
		cameras: Array<{ id: string; label: string }>;
		programId: string | null;
		programRevision?: number;
        youtubePlayback?: YouTubeCue|null;
        pipYoutubePlayback?: Record<string,YouTubeCue>;
		programSourceType?: 'remote' | 'device' | 'color' | 'image' | 'video' | 'network';
		localDeviceId?: string | null;
		programMediaId?: string | null;
		mediaSources?: Array<{ id: string; type: 'image' | 'video' | 'network'; name: string; items: Array<{ name: string; src: string; streamMode?: 'auto' | 'video' | 'mjpeg' | 'iframe' }>; activeIndex: number; fit: 'cover' | 'contain' | 'fill' | 'boxed'; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number }>;
		programCameraKey?: string;
		solidColor?: string;
		programSolidColor?: string;
		programTextOnly?: boolean;
		programTint?: string;
		transition?: string;
		cameraDigitalZoom?: Record<string, number>;
		cameraTransforms?: Record<string, { rotation: 0 | 90 | 180 | 270; flipX: boolean; flipY: boolean }>;
		pipSources?: Array<{ id: string; transformKey?: string; sourceType: 'remote' | 'device' | 'color' | 'image' | 'video'; cameraId?: string; deviceId?: string; mediaId?: string; color?: string; x: number; y: number; width: number; height: number }>;
		audioMuted: boolean;
	};
	cameraFrame?: { cameraId: string; frame: string } | null;
	cameraFrames?: Record<string, string>;
}

interface AuthInfo {
	required: boolean;
	ok: boolean;
	role?: 'camera' | 'remote';
	pinRejected?: boolean;
    invalidCamera?: boolean;
    disconnectedByOperator?: boolean;
	retryAfterMs?: number;
}

type RemoteSignal = { from: string; payload: Record<string, unknown> };

export function useRemoteState() {
	const [state, setState] = useState<RemoteState>(() => {
    if (location.protocol !== 'file:' || !window.electronAPI?.onLocalDisplayState) return {};
    try { const mixer = JSON.parse(localStorage.getItem('remoteCameraMixer') || 'null'); return mixer && typeof mixer === 'object' ? { cameraMixer: mixer } : {}; } catch { return {}; }
  });
	const [connected, setConnected] = useState(false);
	const [auth, setAuth] = useState<AuthInfo>({ required: false, ok: true });
	const [serverOffset, setServerOffset] = useState(0);
	const [clientId, setClientId] = useState('');
	const wsRef = useRef<WebSocket | null>(null);
	const retryRef = useRef(0);
	const reconnectTimer = useRef<number | undefined>(undefined);
	const generationRef = useRef(0);
	const aliveRef = useRef(true);
	const pinRef = useRef(sessionStorage.getItem('remotePin') || '');
	const [cameraToken, setCameraToken] = useState(() => new URLSearchParams(location.hash.split('?')[1] || '').get('cameraToken') || '');
	const cameraTokenRef = useRef(cameraToken);
	const refreshingCameraTokenRef = useRef(false);
	cameraTokenRef.current = cameraToken;
	const localBridge = location.protocol === 'file:' && !!window.electronAPI?.onLocalDisplayState && !!window.electronAPI?.onLocalSignal;

	const refreshCameraToken = useCallback(async () => {
		if (location.protocol === 'file:') {
			const status = await window.electronAPI?.remoteStatus?.();
			return status?.cameraInviteToken || '';
		}
		const response = await fetch(`${location.origin}/camera-invite.json`, { cache: 'no-store' });
		if (!response.ok) return '';
		const data = await response.json() as { cameraToken?: string };
		return typeof data.cameraToken === 'string' ? data.cameraToken : '';
	}, []);

	const connect = useCallback(() => {
		if (!aliveRef.current) return;
		const generation = generationRef.current;
		const open = async () => {
			let socketUrl: string;
			if (location.protocol === 'file:') {
				const status = await window.electronAPI?.remoteStatus?.();
				if (!status?.running || !status.port) throw new Error('Remote server is not running');
				socketUrl = `ws://127.0.0.1:${status.port}/ws`;
			} else {
				const proto = location.protocol === 'https:' ? 'wss' : 'ws';
				socketUrl = `${proto}://${location.host}/ws`;
			}
			if (!aliveRef.current || generation !== generationRef.current) return;
			const ws = new WebSocket(socketUrl);
			wsRef.current = ws;
			ws.onopen = () => {
				retryRef.current = 0;
				setAuth({ required: false, ok: false });
				setConnected(true);
				ws.send(JSON.stringify({ type: 'hello', pin: pinRef.current, cameraToken }));
			};
			ws.onmessage = event => {
				try {
					const message = JSON.parse(event.data);
					if (message.type === 'auth') {
						if (message.reason === 'invalid-camera-token' && !refreshingCameraTokenRef.current) {
							refreshingCameraTokenRef.current = true;
						void refreshCameraToken().then(freshToken => {
							if (freshToken && freshToken !== cameraTokenRef.current) setCameraToken(freshToken);
						}).catch(() => undefined).finally(() => { refreshingCameraTokenRef.current = false; });
						}
						setAuth({
							required: !!message.required,
							ok: !!message.ok,
							role: message.role === 'camera' ? 'camera' : 'remote',
							pinRejected: !!message.pinRejected,
                                invalidCamera: message.reason === 'invalid-camera-token',
							retryAfterMs: typeof message.retryAfterMs === 'number' ? message.retryAfterMs : undefined,
						});
						if (typeof message.clientId === 'string') setClientId(message.clientId);
					} else if (message.type === 'signal' && typeof message.from === 'string' && message.payload) {
					window.dispatchEvent(new CustomEvent('stage-remote-signal', { detail: { from: message.from, payload: message.payload } }));
					} else if ((message.type === 'state' || message.type === 'state-patch') && message.state) {
					setState(previous => message.type === 'state-patch' ? {...previous,...message.state} : message.state);
					if (typeof message.state.serverTime === 'number') setServerOffset(message.state.serverTime - Date.now());
					}
				} catch { /* ignore malformed frames */ }
			};
			ws.onclose = event => {
				if (wsRef.current !== ws) return;
				setConnected(false);
                if(event.code===4004){setAuth({required:true,ok:false,disconnectedByOperator:true});return;}
				if (!aliveRef.current) return;
				const delay = Math.min(8000, 500 * Math.pow(2, retryRef.current));
				retryRef.current += 1;
				reconnectTimer.current = window.setTimeout(connect, delay);
			};
			ws.onerror = () => ws.close();
		};
		void open().catch(() => {
			if (!aliveRef.current || generation !== generationRef.current) return;
			const delay = Math.min(8000, 500 * Math.pow(2, retryRef.current));
			retryRef.current += 1;
			reconnectTimer.current = window.setTimeout(connect, delay);
		});
	}, [cameraToken, refreshCameraToken]);

	useEffect(() => {
		aliveRef.current = true;
		generationRef.current += 1;
		if (localBridge) {
			setConnected(true);
			setAuth({ required: false, ok: true, role: 'remote' });
			setClientId('local-display');
			let receivedState = false;
			void window.electronAPI?.getLocalDisplayState?.().then(snapshot => {
				if (aliveRef.current && snapshot && typeof snapshot === 'object') setState(previous => receivedState ? {...snapshot,...previous} as RemoteState : snapshot as RemoteState);
			}).catch(() => undefined);
			const unsubscribeState = window.electronAPI?.onLocalDisplayState?.(snapshot => {
				receivedState = true;
				if (snapshot && typeof snapshot === 'object') setState(previous => ({ ...previous, ...snapshot } as RemoteState));
			});
			const unsubscribeSignal = window.electronAPI?.onLocalSignal?.(signal => {
				if (signal && typeof signal.from === 'string' && signal.payload) {
					window.dispatchEvent(new CustomEvent('stage-remote-signal', { detail: { from: signal.from, payload: signal.payload } }));
				}
			});
			return () => {
				aliveRef.current = false;
				unsubscribeState?.();
				unsubscribeSignal?.();
			};
		}
		connect();
		return () => {
			aliveRef.current = false;
			generationRef.current += 1;
			window.clearTimeout(reconnectTimer.current);
			wsRef.current?.close();
		};
	}, [connect, localBridge]);

	const submitPin = useCallback((pin: string) => {
		pinRef.current = pin;
		sessionStorage.setItem('remotePin', pin);
		if (localBridge) return;
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'hello', pin, cameraToken }));
	}, [cameraToken, localBridge]);

	const sendCommand = useCallback((scope: string, action: string, payload?: Record<string, unknown>) => {
		if (localBridge) {
			window.dispatchEvent(new CustomEvent('stage-local-remote-command', { detail: { scope, action, ...payload } }));
			return;
		}
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'command', command: { scope, action, ...payload } }));
	}, [localBridge]);

	const sendSignal = useCallback((to: string, payload: Record<string, unknown>) => {
		if (localBridge) {
			window.electronAPI?.localSendSignal?.(to, payload);
			return;
		}
		const ws = wsRef.current;
		if (ws && ws.readyState === WebSocket.OPEN && (!['video-frame','audio-frame'].includes(String(payload.type)) || ws.bufferedAmount < 180000)) ws.send(JSON.stringify({ type: 'signal', to, payload }));
	}, [localBridge]);

	const onSignal = useCallback((callback: (signal: RemoteSignal) => void) => {
		const listener = (event: Event) => callback((event as CustomEvent<RemoteSignal>).detail);
		window.addEventListener('stage-remote-signal', listener);
		return () => window.removeEventListener('stage-remote-signal', listener);
	}, []);

	return { state, connected, auth, submitPin, sendCommand, sendSignal, onSignal, serverOffset, clientId };
}

export type RemoteConnection = ReturnType<typeof useRemoteState>;
