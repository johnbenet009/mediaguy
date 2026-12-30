import {TakeFader,useManualFade,type MixerDeck} from './TakeFader';
import { ColorPreview, InputTint, opacityOf, rgbOf, withOpacity } from './mixerColor';
import './mixer.css';
import { readList, saveList, sceneKey } from './workspaceLists';
import { loadProjectionSettings, saveProjectionSettings, type ProjectionSettings } from './projectionSettings';
import { setTimerOverlay } from './timerOverlay';
import { YouTubePipPlayer } from './YouTubePipPlayer';
import { selectPipCue, updatePipCue } from './pipYouTubePlayback.js';
import { createYouTubeCue, matchesYouTubeCue, cueTime, type YouTubeCue, type YouTubeStatus, type YouTubeControl } from './youtubePlayback.js';
import { YouTubeTransport } from './YouTubeTransport';
import { normalizePhoneControl, type PhoneControl } from '../remote/phoneCameraControls.js';
import { PhoneLensControls } from './PhoneLensControls';
import { VoicePlayback } from '../remote/voicePlayback';
import { OverlayEditor } from './OverlayEditor';
import { MixerSpeechControls, MixerCaptions } from './liveSpeech';
import type { NewsTicker } from './newsTickerState.js';
import { ReadyTransition, transitionNames } from './ReadyTransition';
import { currentPerformanceProfile, PERFORMANCE_PROFILES, PERFORMANCE_LABELS, usePerformanceProfile, type PerformanceProfile } from './performanceSettings';
import { fitCameraFrame } from './cameraQuality.js';
import { useLocalMediaHost } from './localMediaRelay';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CalendarClock, Camera, Check, ExternalLink, Eye, EyeOff, FlipHorizontal, FlipVertical, Layers, Loader2, MessageSquare, Mic, MicOff, MonitorUp, Palette, Pencil, QrCode, Radio, RefreshCw, RotateCcw, RotateCw, Send, Settings2, X } from 'lucide-react';
import { MediaSourceVideo } from './MediaSourceVideo';
import { ScheduledVideoScheduler } from './ScheduledVideoScheduler';
import type { ScheduledVideoPlayback, ScheduledVideoStartResult } from './scheduledVideo';
import { HelpShortcut } from './HowToGuide';
import { DEFAULT_DISPLAY_BACKGROUND_COLOR } from './projectionSettings';
import { parseYouTubeSource } from './youtubeSource.js';
import { parseNetworkCameraUrl } from './networkCameraSource.js';

type RemoteCamera = { id: string; label: string; cameraKey: string; control?: PhoneControl | null };
type DeviceCamera = { deviceId: string; label: string };
function cameraProblem(error:unknown) {
  if(error instanceof Error){
    if(error.name==='NotAllowedError')return 'Camera access blocked. Allow the camera prompt and check Windows Settings > Privacy & security > Camera > Let desktop apps access your camera.';
    if(error.name==='NotReadableError')return 'Camera busy or unavailable. Close other camera apps, reconnect the device and retry.';
    if(error.name==='NotFoundError'||error.name==='OverconstrainedError')return 'Camera unavailable. Reconnect it and refresh the list.';
    return error.message;
  }
  return 'Could not open the camera.';
}
type MediaItem = { name: string; src: string; streamMode?: 'auto' | 'video' | 'mjpeg' | 'iframe' };
type MediaSource = { id: string; type: 'image' | 'video' | 'network'; name: string; items: MediaItem[]; activeIndex: number; fit: 'cover' | 'contain' | 'fill' | 'boxed'; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number };
type PipSource = { id: string; transformKey?: string; sourceType: 'remote' | 'device' | 'color' | 'image' | 'video'; cameraId?: string; deviceId?: string; mediaId?: string; color?: string; x: number; y: number; width: number; height: number };
type CameraTransform = { rotation: 0 | 90 | 180 | 270; flipX: boolean; flipY: boolean };
type SavedScene = {id:string;name:string;sourceType:'remote'|'device'|'color'|'image'|'video'|'network';sourceKey:string;color:string;textOnly?:boolean;tint?:string;transition:string;pip:PipSource[];transforms:Record<string,CameraTransform>;style:ProjectionSettings;timer:'auto'|'hidden'|'shown';ticker:NewsTicker|null;brandingEnabled:boolean};
type PipTemplate = 'single' | 'duo' | 'trio' | 'quad' | 'free';
const TRANSITIONS = ['cut', 'fade', 'dissolve', 'wipe-left', 'wipe-right', 'wipe-up', 'wipe-down', 'slide-left', 'slide-right', 'zoom-in', 'zoom-out', 'flip'] as const;
const REMOTE_CAMERA_OFFLINE_MS = 15000;
const PIP_LAYOUTS: Record<PipTemplate, Array<Pick<PipSource, 'x' | 'y' | 'width' | 'height'>>> = {
  single: [{ x: 70, y: 64, width: 27, height: 27 }],
  duo: [{ x: 70, y: 8, width: 26, height: 25 }, { x: 70, y: 67, width: 26, height: 25 }],
  trio: [{ x: 74, y: 5, width: 21, height: 24 }, { x: 74, y: 38, width: 21, height: 24 }, { x: 74, y: 71, width: 21, height: 24 }],
  quad: [{ x: 3, y: 4, width: 26, height: 28 }, { x: 71, y: 4, width: 26, height: 28 }, { x: 3, y: 68, width: 26, height: 28 }, { x: 71, y: 68, width: 26, height: 28 }],
  free: [],
};
type CameraMode = 'local' | 'local-https' | 'online' | 'trusted-lan';
type TunnelStatus = { running: boolean; url: string; error: string; accessPin: string; stage?: string };

export function RemoteCameraMixer({
  active,
  projecting, hasAudience,
  remoteAudienceCount,
  onOpenDisplaySettings,
  onUnreadChange,
  scheduledVideoTargetLabel,
  scheduledVideoTargetError,
  onStartScheduledVideo,
  onStopScheduledVideo,
}: {
  active: boolean;
  projecting: boolean;
  hasAudience: boolean;
  remoteAudienceCount: number;
  onOpenDisplaySettings: () => void;
  onUnreadChange?: (count: number) => void;
  scheduledVideoTargetLabel: string;
  scheduledVideoTargetError: string;
  onStartScheduledVideo: (playback: ScheduledVideoPlayback) => ScheduledVideoStartResult | Promise<ScheduledVideoStartResult>;
  onStopScheduledVideo: (playbackId: string) => void | Promise<void>;
}) {
  const [profile, setProfile] = usePerformanceProfile();
  const [sceneOpen,setSceneOpen]=useState(false);
  const [scenes,setScenes]=useState(()=>readList<SavedScene>(sceneKey));
  const [sceneName,setSceneName]=useState('');
  const [sceneStatus,setSceneStatus]=useState('');
  const [mediaSearch,setMediaSearch]=useState('');
  const [mediaFilter,setMediaFilter]=useState('all');
  const [favorites,setFavorites]=useState(()=>readList<string>('mediaguy.mediaFavorites'));
  const [importing,setImporting]=useState(false);
  const [missingMedia,setMissingMedia]=useState<string[]>([]);

  const [mixerNotice,setMixerNotice]=useState('');

  const [tickerOpen,setTickerOpen]=useState(false);
  const [liveTicker,setLiveTicker]=useState<NewsTicker|null>(null);

  useEffect(()=>{if(!mixerNotice)return;const timer=window.setTimeout(()=>setMixerNotice(''),8000);return()=>window.clearTimeout(timer);},[mixerNotice]);
  const [savedMixer] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('remoteCameraMixer') || '{}');
      return saved && typeof saved === 'object' ? saved : {};
    }
    catch { return {}; }
  });
  const [cameras, setCameras] = useState<RemoteCamera[]>([]);
  const [mediaSources, setMediaSources] = useState<MediaSource[]>(() => Array.isArray(savedMixer.mediaSources) ? savedMixer.mediaSources : []);
  const [youtubeUrlDraft, setYoutubeUrlDraft] = useState('');
  const [youtubeUrlError, setYoutubeUrlError] = useState('');
  const [youtubeModalOpen, setYoutubeModalOpen] = useState(false);
  const [networkCameraModalOpen, setNetworkCameraModalOpen] = useState(false);
  const [networkCameraNameDraft, setNetworkCameraNameDraft] = useState('');
  const [networkCameraUrlDraft, setNetworkCameraUrlDraft] = useState('');
  const [networkCameraModeDraft, setNetworkCameraModeDraft] = useState<'auto' | 'video' | 'mjpeg' | 'iframe'>('auto');
  const [networkCameraError, setNetworkCameraError] = useState('');
  const [virtualCameraAvailable, setVirtualCameraAvailable] = useState(false);
  const [virtualCameraRunning, setVirtualCameraRunning] = useState(false);
  const [virtualCameraBusy, setVirtualCameraBusy] = useState(false);
  const [virtualCameraError, setVirtualCameraError] = useState('');
  const [sourceOrder, setSourceOrder] = useState<string[]>(() => Array.isArray(savedMixer.sourceOrder) ? savedMixer.sourceOrder : []);
  const draggingSourceKeyRef = useRef<string | null>(null);
  const [needsCameraAccess,setNeedsCameraAccess]=useState(true);
  const [deviceCameras, setDeviceCameras] = useState<DeviceCamera[]>([]);
  const [hiddenDeviceIds, setHiddenDeviceIds] = useState<Set<string>>(() => new Set(Array.isArray(savedMixer.hiddenDeviceIds) ? savedMixer.hiddenDeviceIds.filter((id: unknown): id is string => typeof id === 'string') : []));
  const hiddenDeviceIdsRef = useRef(hiddenDeviceIds);
  const [deviceCameraError, setDeviceCameraError] = useState('');
  const [deviceRefreshFeedback, setDeviceRefreshFeedback] = useState('');
  const [programId, setProgramId] = useState<string | null>(() =>
    savedMixer.programSourceType !== 'device' && typeof savedMixer.programId === 'string' ? savedMixer.programId : null
  );
  const [programRevision, setProgramRevision] = useState(0);
  const [youtubePlayback,setYoutubePlayback]=useState<YouTubeCue|null>(null);
  const youtubePlaybackRef=useRef<YouTubeCue|null>(null);
  const previewYouTubeControl=useRef<YouTubeControl|null>(null);
  const programYouTubeControl=useRef<YouTubeControl|null>(null);
  const [previewYouTubeStatus,setPreviewYouTubeStatus]=useState<YouTubeStatus|null>(null);
  const [programYouTubeStatus,setProgramYouTubeStatus]=useState<YouTubeStatus|null>(null);
  const previewYouTubeStatusRef=useRef<{sourceId:string;url:string;status:YouTubeStatus}|null>(null);
  const previewSeekRef=useRef<{sourceId:string;url:string;time:number;at:number}|null>(null);
  const updateYoutubePlayback=(cue:YouTubeCue|null)=>{youtubePlaybackRef.current=cue;setYoutubePlayback(cue);};

  const [programSourceType, setProgramSourceType] = useState<'remote' | 'device' | 'color' | 'image' | 'video' | 'network'>(() => {
    if (savedMixer.programSourceType === 'image' || savedMixer.programSourceType === 'video' || savedMixer.programSourceType === 'network') return savedMixer.programSourceType;
    if (savedMixer.programSourceType === 'color') return savedMixer.programSourceType;
    if (savedMixer.programSourceType === 'device') return 'device';
    return savedMixer.programSourceType === 'remote' || savedMixer.programId || savedMixer.programCameraKey ? 'remote' : 'color';
  });
  const [programMediaId, setProgramMediaId] = useState<string | null>(() => typeof savedMixer.programMediaId === 'string' ? savedMixer.programMediaId : null);
  const [localProgramDeviceId, setLocalProgramDeviceId] = useState<string | null>(() => savedMixer.programSourceType === 'device' && typeof savedMixer.localDeviceId === 'string' ? savedMixer.localDeviceId : null);
  const [solidColor, setSolidColor] = useState<string>(() => typeof savedMixer.solidColor === 'string' && savedMixer.solidColor.toUpperCase() !== '#102A43' ? savedMixer.solidColor : DEFAULT_DISPLAY_BACKGROUND_COLOR);
  const [programSolidColor, setProgramSolidColor] = useState<string>(() => typeof savedMixer.programSolidColor === 'string' ? savedMixer.programSolidColor : typeof savedMixer.solidColor === 'string' && savedMixer.solidColor.toUpperCase() !== '#102A43' ? savedMixer.solidColor : DEFAULT_DISPLAY_BACKGROUND_COLOR);
  const [programTint,setProgramTint]=useState<string>(()=>savedMixer.programTint||'transparent');
  const [programTextOnly,setProgramTextOnly]=useState(savedMixer.programTextOnly===true);
  const [textOnly,setTextOnly]=useState(programTextOnly);
  const suppressTint=programTextOnly && !projecting;
  const [overlayMode,setOverlayMode]=useState(programTint!=='transparent');
  const [overlayColor,setOverlayColor]=useState(rgbOf(programTint));
  const [overlayOpacity,setOverlayOpacity]=useState(programTint==='transparent'?25:opacityOf(programTint));
  const [backgroundRgb,setBackgroundRgb]=useState(rgbOf(solidColor));
  const lastInput=useRef('');
  const draftTint=overlayMode?withOpacity(overlayColor,overlayOpacity):'transparent';
  const [cameraTransforms, setCameraTransforms] = useState<Record<string, CameraTransform>>(() => savedMixer.cameraTransforms || {});
  const [transition, setTransition] = useState<string>(() => typeof savedMixer.previewTransition === 'string' ? savedMixer.previewTransition : typeof savedMixer.transition === 'string' ? savedMixer.transition : PERFORMANCE_PROFILES[profile].transition);
  const [liveTransition, setLiveTransition] = useState<string>(() => typeof savedMixer.liveTransition === 'string' ? savedMixer.liveTransition : typeof savedMixer.transition === 'string' ? savedMixer.transition : 'fade');
  const [pipTemplate, setPipTemplate] = useState<PipTemplate>('single');
  const [pipDraft, setPipDraft] = useState<PipSource[]>(() => Array.isArray(savedMixer.pipSources) ? savedMixer.pipSources : []);
  const [pipSources, setPipSources] = useState<PipSource[]>(() => Array.isArray(savedMixer.pipSources) ? savedMixer.pipSources : []);
  const [pipYoutubePlayback,setPipYoutubePlayback]=useState<Record<string,YouTubeCue>>({});
  const draftYouTubeRef=useRef<Record<string,{url:string;status:YouTubeStatus}>>({});
  useEffect(()=>{
    const ids=new Set(pipDraft.map(item=>item.id));
    for(const id of Object.keys(draftYouTubeRef.current))if(!ids.has(id))delete draftYouTubeRef.current[id];
  },[pipDraft]);

  const [draggingPipId, setDraggingPipId] = useState<string | null>(null);
  const [programCameraKey, setProgramCameraKey] = useState<string>(() =>
    savedMixer.programSourceType === 'device' && typeof savedMixer.localDeviceId === 'string'
      ? `device:${savedMixer.localDeviceId}`
      : String(savedMixer.programCameraKey || '')
  );
  const [previewCameraKey, setPreviewCameraKey] = useState<string>(() => {
    const key = String(savedMixer.previewCameraKey || '');
    return key.startsWith('device:') ? '' : key;
  });
  const visibleDeviceCameras = deviceCameras.filter(camera => !hiddenDeviceIds.has(camera.deviceId));
  const availableSourceKeys = ['solid-color', ...cameras.map(camera => `remote:${camera.id}`), ...visibleDeviceCameras.map(camera => `device:${camera.deviceId}`), ...mediaSources.map(source => `media:${source.id}`)];
  const orderedSourceKeys = [...sourceOrder.filter(key => availableSourceKeys.includes(key)), ...availableSourceKeys.filter(key => !sourceOrder.includes(key))];
  const [cameraStreams, setCameraStreams] = useState<Record<string, MediaStream>>({});
  const [outputQuality,setOutputQuality]=useState<Record<string,{width:number;height:number;fps:number;at:number}>>({});
  useLocalMediaHost(cameraStreams,(sourceId,output,quality)=>setOutputQuality(previous=>({...previous,[sourceId+':'+output]:{...quality,at:Date.now()}})));
  const programCameraStreamId = programSourceType === 'remote' && programId
    ? programId
    : programSourceType === 'device' && localProgramDeviceId
      ? `device:${localProgramDeviceId}`
      : null;
  const programCameraStream = programCameraStreamId ? cameraStreams[programCameraStreamId] : null;
  const [cameraFrames, setCameraFrames] = useState<Record<string, string>>({});
  const cameraFramesRef = useRef(cameraFrames);
  cameraFramesRef.current = cameraFrames;
  const camerasRef = useRef(cameras);
  camerasRef.current = cameras;
  const cameraLastSeenRef = useRef(new Map<string, number>());
  const [tilePreviewIds, setTilePreviewIds] = useState<Set<string>>(new Set());
  const [tilePreviewKeys, setTilePreviewKeys] = useState<Set<string>>(() => new Set(Array.isArray(savedMixer.tilePreviewKeys) ? savedMixer.tilePreviewKeys.filter((key: unknown): key is string => typeof key === 'string' && !key.startsWith('device:')) : []));
  const [hiddenTilePreviewKeys, setHiddenTilePreviewKeys] = useState<Set<string>>(() => new Set(Array.isArray(savedMixer.hiddenTilePreviewKeys) ? savedMixer.hiddenTilePreviewKeys.filter((key: unknown): key is string => typeof key === 'string') : []));
  const [previewCameraId, setPreviewCameraId] = useState<string | null>(null);
  const [mode, setMode] = useState<CameraMode>('local');
  const [selectedLanInterface, setSelectedLanInterface] = useState(0);
  const [trustedHostname,setTrustedHostname]=useState(()=>localStorage.getItem('mediaguy.trustedHostname')||'');
  const [serverStatus, setServerStatus] = useState<(RemoteServerStatus & { cameraInviteToken?: string }) | null>(null);
  const [tunnel, setTunnel] = useState<TunnelStatus>({ running: false, url: '', error: '', accessPin: '', stage: 'idle' });
  const [onlineAccessPin, setOnlineAccessPin] = useState('');
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [scheduleSelection, setScheduleSelection] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const [previewStatus, setPreviewStatus] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [renamingId, setRenamingId] = useState('');
  const [labelDraft, setLabelDraft] = useState('');
  const [messageCameraId, setMessageCameraId] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const cameraDigitalZoom = useMemo(() => Object.fromEntries(cameras.map(camera => [camera.cameraKey, camera.control?.digitalZoom || 1])), [cameras]);
  const [cameraMessages, setCameraMessages] = useState<Record<string, { id: string; text: string; status: string; reply?: string }>>({});
  const messageCameraIdRef = useRef('');
  messageCameraIdRef.current = active ? messageCameraId : '';
  useEffect(()=>{if(!active)setMessageCameraId('')},[active]);
  const [unreadCameraMessages, setUnreadCameraMessages] = useState<Record<string, boolean>>({});
  useEffect(()=>{onUnreadChange?.(Object.values(unreadCameraMessages).filter(Boolean).length);},[unreadCameraMessages,onUnreadChange]);
  const [audioMuted, setAudioMuted] = useState<boolean>(true);
  const [cameraAudioState,setCameraAudioState]=useState<Record<string,{enabled:boolean;muted:boolean}>>({});
  const audioStateRef=useRef(cameraAudioState);audioStateRef.current=cameraAudioState;
  const audioMutedRef=useRef(audioMuted);audioMutedRef.current=audioMuted;
  const voicePlayer=useRef<VoicePlayback|null>(null);if(!voicePlayer.current)voicePlayer.current=new VoicePlayback();
  useEffect(()=>{
    const player=voicePlayer.current;
    if(audioMuted||programSourceType!=='remote'||!programId){player?.mute();return;}
    player?.enable();
    window.electronAPI?.remoteSendSignal?.(programId,{type:'camera-relay-audio',enabled:true});
    return()=>{player?.mute();window.electronAPI?.remoteSendSignal?.(programId,{type:'camera-relay-audio',enabled:false});};
  },[audioMuted,programId,programSourceType]);
  useEffect(()=>()=>voicePlayer.current?.close(),[]);
  const recordAudioState=(id:string,enabled:boolean,muted:boolean)=>{
    if(audioStateRef.current[id]?.enabled===enabled && audioStateRef.current[id]?.muted===muted)return;
    setCameraAudioState(previous=>({...previous,[id]:{enabled,muted}}));
    if(id===programIdRef.current&&(!enabled||muted))voicePlayer.current?.clear();
  };
  const programIdRef = useRef(programId);
  const programCameraKeyRef = useRef(programCameraKey);
  const previewCameraIdRef = useRef(previewCameraId);
  const previewCameraKeyRef = useRef(previewCameraKey);
  const tilePreviewIdsRef = useRef(tilePreviewIds);
  const tilePreviewKeysRef = useRef(tilePreviewKeys);
  const hiddenTilePreviewKeysRef = useRef(hiddenTilePreviewKeys);
  const cameraStreamsRef = useRef(cameraStreams);
  const previewCanvasRef = useRef<HTMLDivElement>(null);
  const shortcutTimerRef = useRef<number | null>(null);
  const pendingShortcutRef = useRef('');
  const selectShortcutSourceRef = useRef<(index: number, live: boolean) => void>(() => undefined);
  const connectionRequestsRef = useRef(new Set<string>());
  const deviceRequestsRef = useRef(new Set<string>());
  const pipSourcesRef = useRef(pipSources);
  const pipDraftRef = useRef(pipDraft);
  const savedLabelsRef = useRef<Record<string, string>>(savedMixer.cameraLabels || {});
  const peersRef = useRef(new Map<string, RTCPeerConnection>());
  const candidatesRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  programIdRef.current = programId;
  programCameraKeyRef.current = programCameraKey;
  previewCameraKeyRef.current = previewCameraKey;
  tilePreviewIdsRef.current = tilePreviewIds;
  tilePreviewKeysRef.current = tilePreviewKeys;
  hiddenTilePreviewKeysRef.current = hiddenTilePreviewKeys;
  cameraStreamsRef.current = cameraStreams;
  hiddenDeviceIdsRef.current = hiddenDeviceIds;
  pipSourcesRef.current = pipSources;
  pipDraftRef.current = pipDraft;

  const removeRemoteCamera = (cameraId: string, fallbackProgram = true) => {
    const wasProgram = programIdRef.current === cameraId;
    const wasPreview = previewCameraIdRef.current === cameraId;
    cameraLastSeenRef.current.delete(cameraId);
    if(wasProgram)voicePlayer.current?.clear();
    setCameraAudioState(previous=>{const next={...previous};delete next[cameraId];return next;});
    setUnreadCameraMessages(previous=>{const next={...previous};delete next[cameraId];return next;});
    const nextFrames = { ...cameraFramesRef.current };
    delete nextFrames[cameraId];
    delete nextFrames[`program:${cameraId}`];
    delete nextFrames[`remote:${cameraId}`];
    cameraFramesRef.current = nextFrames;
    setCameraFrames(nextFrames);
    const nextStreams = { ...cameraStreamsRef.current };
    delete nextStreams[cameraId];
    cameraStreamsRef.current = nextStreams;
    setCameraStreams(nextStreams);
    const nextTileIds = new Set(tilePreviewIdsRef.current);
    nextTileIds.delete(cameraId);
    tilePreviewIdsRef.current = nextTileIds;
    setTilePreviewIds(nextTileIds);
    if (wasPreview) {
      previewCameraIdRef.current = null;
      setPreviewCameraId(null);
      setPreviewStatus('idle');
    }
    if (wasProgram && fallbackProgram) {
      programIdRef.current = null;
      setProgramId(null);
      setProgramSourceType('color');
      setProgramMediaId(null);
      setProgramRevision(revision => revision + 1);
    }
    setCameras(previous => previous.filter(camera => camera.id !== cameraId));
    peersRef.current.get(cameraId)?.close();
    peersRef.current.delete(cameraId);
    candidatesRef.current.delete(cameraId);
    connectionRequestsRef.current.delete(cameraId);
    window.electronAPI?.remotePublish?.({
      cameraFrames: nextFrames,
      ...(wasProgram ? { cameraFrame: null } : {}),
    });
  };
  const removeRemoteCameraRef = useRef(removeRemoteCamera);
  removeRemoteCameraRef.current = removeRemoteCamera;

  useEffect(() => {
    const activeDevices = deviceCameras.filter(camera => !hiddenDeviceIds.has(camera.deviceId));
    const availableKeys = ['solid-color', ...cameras.map(camera => `remote:${camera.id}`), ...activeDevices.map(camera => `device:${camera.deviceId}`), ...mediaSources.map(source => `media:${source.id}`)];
    const normalizedOrder = [...sourceOrder.filter(key => availableKeys.includes(key)), ...availableKeys.filter(key => !sourceOrder.includes(key))];
    const cameraLabels = { ...savedLabelsRef.current, ...Object.fromEntries(cameras.map(camera => [camera.cameraKey, camera.label])) };
    savedLabelsRef.current = cameraLabels;
    const mixer = { cameras, cameraLabels, programId, programRevision, youtubePlayback:programSourceType==='video'&&youtubePlayback?.sourceId===programMediaId?youtubePlayback:null, pipYoutubePlayback:Object.fromEntries(Object.entries(pipYoutubePlayback).filter(([id])=>pipSources.some(pip=>pip.id===id))), programSourceType, programMediaId, mediaSources, sourceOrder: normalizedOrder, localDeviceId: localProgramDeviceId, solidColor:programSolidColor, programSolidColor, programTint, programTextOnly, cameraTransforms, cameraDigitalZoom, transition: liveTransition, liveTransition, previewTransition: transition, pipSources, programCameraKey, previewCameraKey, tilePreviewKeys: [...tilePreviewKeys], hiddenTilePreviewKeys: [...hiddenTilePreviewKeys], hiddenDeviceIds: [...hiddenDeviceIds], audioMuted };
    window.electronAPI?.remotePublish?.({ cameraMixer: mixer });
    window.dispatchEvent(new CustomEvent('camera-mixer-change', { detail: mixer }));
    try{localStorage.setItem('remoteCameraMixer', JSON.stringify(mixer));}catch{setMixerNotice('Mixer settings could not be saved: storage is full.');}
  }, [cameras, deviceCameras, mediaSources, sourceOrder, programId, programRevision, youtubePlayback, pipYoutubePlayback, programSourceType, programMediaId, localProgramDeviceId, programSolidColor, programTint, programTextOnly, cameraTransforms, cameraDigitalZoom, transition, liveTransition, pipSources, programCameraKey, previewCameraKey, tilePreviewKeys, hiddenTilePreviewKeys, hiddenDeviceIds, audioMuted, profile]);

  const localFrameDemand = useRef(new Map<string, number>());
  useEffect(() => window.electronAPI?.onLocalCameraFrameDemand?.(sourceId => {
    const now = Date.now();
    for (const [key,time] of localFrameDemand.current) {
      if (now-time >= 1300) localFrameDemand.current.delete(key);
    }
    localFrameDemand.current.set(sourceId, now);
  }), []);
  const hasRemoteViewer = remoteAudienceCount > cameras.length;
  useEffect(() => {
    if (!programCameraStream || !programCameraStreamId || (!hasAudience && !virtualCameraRunning)) return;
    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const frameKey = `program:${programCameraStreamId}`;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = programCameraStream;
    let alive = true;
    let encoding = false;
    let started = false;
    let lastRemote = 0;
    let lastMediaTime = -1;
    let nextFrame: number | undefined;
    const poll = () => {
      if (!alive) return;
      nextFrame = window.setTimeout(poll, profile === 'lite' ? 100 : 67);
      const now = Date.now();
      const localNeeded = now - (localFrameDemand.current.get(programCameraStreamId) || 0) < 1300;
      const remoteNeeded = (hasRemoteViewer || virtualCameraRunning) && now - lastRemote >= 250;
      if ((!localNeeded && !remoteNeeded) || encoding) {
        if (!localNeeded && !remoteNeeded && !hasRemoteViewer && !virtualCameraRunning && started) {
          started = false;
          video.pause();
        }
        return;
      }
      if (!started) {
        started = true;
        void video.play().catch(() => { started = false; });
      }
      if (!context || video.readyState < 2 || !video.videoWidth || !video.videoHeight || video.currentTime === lastMediaTime) return;
      const dimensions = fitCameraFrame(video.videoWidth, video.videoHeight, Math.min(PERFORMANCE_PROFILES[profile].width, 1280));
      if (canvas.width !== dimensions.width || canvas.height !== dimensions.height) { canvas.width = dimensions.width; canvas.height = dimensions.height; }
      encoding = true;
      lastMediaTime = video.currentTime;
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(blob => {
          if (!alive || !blob) { encoding = false; return; }
          const reader = new FileReader();
          reader.onloadend = () => {
            encoding = false;
            if (!alive || typeof reader.result !== 'string') return;
            if (localNeeded) window.electronAPI?.writeLocalCameraFrame?.(programCameraStreamId, reader.result);
            if (remoteNeeded) {
              lastRemote = Date.now();
              window.electronAPI?.remotePublish?.({ cameraFrames: { ...cameraFramesRef.current, [frameKey]: reader.result } });
            }
          };
          reader.onerror = () => { encoding = false; };
          reader.readAsDataURL(blob);
        }, 'image/jpeg', 0.76);
      } catch { encoding = false; }
    };
    poll();
    return () => {
      alive = false;
      window.clearTimeout(nextFrame);
      video.pause();
      video.srcObject = null;
      window.electronAPI?.writeLocalCameraFrame?.(programCameraStreamId, null);
      const frames = { ...cameraFramesRef.current };
      delete frames[frameKey];
      window.electronAPI?.remotePublish?.({ cameraFrames: frames });
    };
  }, [programCameraStream, programCameraStreamId, profile, hasAudience, hasRemoteViewer, virtualCameraRunning]);

  useEffect(() => {
    if (programSourceType !== 'remote' || (programId && cameras.some(camera => camera.id === programId))) return;
    programIdRef.current = null;
    setProgramId(null);
    setProgramSourceType('color');
    setProgramMediaId(null);
    setProgramRevision(revision => revision + 1);
  }, [cameras, programId, programSourceType]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      for (const camera of camerasRef.current) {
        const lastSeen = cameraLastSeenRef.current.get(camera.id);
        if (lastSeen && now - lastSeen > REMOTE_CAMERA_OFFLINE_MS) removeRemoteCameraRef.current(camera.id);
      }
    }, 3000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let active = true;
    const refreshDeviceCameras = async () => {
      try {
        const devices = await navigator.mediaDevices?.enumerateDevices();
        if (!active || !devices) return;
        const inputs=devices.filter(device=>device.kind==='videoinput');
        setNeedsCameraAccess(!inputs.length||inputs.some(device=>!device.deviceId||!device.label));
        if(!inputs.length||inputs.every(device=>!device.deviceId)){setDeviceCameras([]);return;}
        setDeviceCameras(devices.filter(device => device.kind === 'videoinput' && device.deviceId).map((device, index) => ({
          deviceId: device.deviceId,
          label: device.label || `Device camera ${index + 1}`,
        })));
        setDeviceCameraError('');
      } catch {
        if (active) setDeviceCameraError('Could not list device cameras. Check camera permission.');
      }
    };
    void refreshDeviceCameras();
    window.addEventListener('focus',refreshDeviceCameras);
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDeviceCameras);
    return () => {
      active = false;
      window.removeEventListener('focus',refreshDeviceCameras);
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDeviceCameras);
    };
  }, []);

  useEffect(() => {
    void window.electronAPI?.remoteStatus?.().then(setServerStatus);
    void window.electronAPI?.remoteTunnelStatus?.().then(setTunnel);
    void window.electronAPI?.virtualCameraStatus?.().then(status => { setVirtualCameraAvailable(status.available === true); setVirtualCameraRunning(status.available === true && status.running); }).catch(() => undefined);
    return window.electronAPI?.onRemoteTunnelStatus?.(setTunnel);
  }, []);

  const toggleVirtualCamera = async () => {
    if (!virtualCameraAvailable) return;
    setVirtualCameraBusy(true);
    setVirtualCameraError('');
    try {
      const result = virtualCameraRunning
        ? await window.electronAPI?.virtualCameraStop?.()
        : await window.electronAPI?.virtualCameraStart?.();
      if (!result?.ok) throw new Error(result?.message || 'Could not change the virtual camera.');
      setVirtualCameraRunning(result.running);
    } catch (error) {
      setVirtualCameraError(error instanceof Error ? error.message : 'Could not change the virtual camera.');
    } finally {
      setVirtualCameraBusy(false);
    }
  };

  const baseUrl = mode === 'online'
    ? tunnel.url
    : mode === 'trusted-lan' ? serverStatus?.trustedLanUrl || '' : mode === 'local-https'
      ? serverStatus?.httpsUrls?.[selectedLanInterface]?.url || ''
      : serverStatus?.urls?.[selectedLanInterface]?.url || '';
  const certificateUrl = mode === 'local-https' && serverStatus?.certificateAvailable
    ? serverStatus?.certificateUrls?.[selectedLanInterface]?.url || serverStatus?.certificateUrl || ''
    : '';
  const cameraInviteUrl = baseUrl && serverStatus?.cameraInviteToken
    ? `${baseUrl.replace(/\/$/, '')}/#/remote/cameras?cameraToken=${encodeURIComponent(serverStatus.cameraInviteToken)}`
    : '';
  const offlineSetupUrl = mode === 'local-https' && cameraInviteUrl && certificateUrl ? new URL('/camera-setup.html', certificateUrl).href + '#' + encodeURIComponent(cameraInviteUrl) : '';
  const phoneLink = tunnel.error ? '' : offlineSetupUrl || (mode === 'online' || mode === 'trusted-lan' || mode === 'local-https' ? cameraInviteUrl : '');
  const shareText = phoneLink ? `Connect your phone camera to MediaGuy: ${phoneLink}` : '';
  const whatsappUrl = shareText ? `https://wa.me/?text=${encodeURIComponent(shareText)}` : '';

  useEffect(() => {
    setQrDataUrl('');
    if (!phoneLink) return;
    let active = true;
    void QRCode.toDataURL(phoneLink, { width: 520, margin: 4, errorCorrectionLevel: 'Q' }).then(url => { if (active) setQrDataUrl(url); }).catch(() => undefined);
    return () => { active = false; };
  }, [phoneLink]);

  const chooseMode = async (nextMode: CameraMode, importFiles=false) => {
    if (tunnelBusy) return;
    if (nextMode === 'online' && tunnel.running && tunnel.url) { setMode(nextMode); return; }
    setTunnelBusy(true);
    setMode(nextMode);
    setCopyStatus('');
    setTunnel({ running: false, url: '', error: '', accessPin: '', stage: 'preparing' });
    try {
      if (nextMode !== 'online' && tunnel.running) await window.electronAPI?.remoteTunnelStop?.();
      let currentStatus = await window.electronAPI?.remoteStatus?.();
      if (!currentStatus?.running) currentStatus = await window.electronAPI?.remoteStart?.();
      if (currentStatus) setServerStatus(currentStatus);
      if (nextMode === 'online') {
        await window.electronAPI?.remoteHttpsStop?.();
        const result = await window.electronAPI?.remoteTunnelStart?.();
        if (!result?.ok || !result.url) throw new Error(result?.error || 'Could not start the secure link. Check the internet connection and try again.');
        setTunnel(result);
        if (result.accessPin) setOnlineAccessPin(result.accessPin);
      } else if (nextMode === 'local-https' || nextMode==='trusted-lan') {
        const result = await window.electronAPI?.remoteHttpsStart?.(nextMode==='trusted-lan'?{trusted:true,hostname:trustedHostname,importFiles}:undefined);
        if (!result?.ok) throw new Error(result?.error || 'Could not start offline HTTPS.');
        setServerStatus(result);
        if(nextMode==='trusted-lan')localStorage.setItem('mediaguy.trustedHostname',trustedHostname.trim());
      } else await window.electronAPI?.remoteHttpsStop?.();
      const refreshed = await window.electronAPI?.remoteStatus?.();
      if (refreshed) setServerStatus(refreshed);
    } catch (error) {
      setServerStatus(await window.electronAPI?.remoteStatus?.() || null);
      setTunnel({ running:false,url:'',error:error instanceof Error ? error.message : 'Could not prepare the connection.',accessPin:'',stage:'error' });
    } finally { setTunnelBusy(false); }
  };

  const stopOnline = async () => {
    setTunnelBusy(true);
    const result = await window.electronAPI?.remoteTunnelStop?.();
    if (result) setTunnel(result);
    setTunnelBusy(false);
  };

  const copyInvite = async (link = phoneLink) => {
    if (!link) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(link);
      else throw new Error('Clipboard API unavailable');
      setCopyStatus('Camera link copied');
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = link;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Clipboard unavailable');
        setCopyStatus('Camera link copied');
      } catch {
        setCopyStatus('Could not copy the link. Try again.');
      }
    }
  };

  useEffect(() => {
    if (!inviteOpen && !settingsOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (inviteOpen) setInviteOpen(false);
      else setSettingsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [inviteOpen, settingsOpen]);

  useEffect(() => {
    const peers = peersRef.current;
    const unsubscribe = window.electronAPI?.onRemoteSignal?.(async ({ from, payload }) => {
      if(payload.type==='audio-frame'&&typeof payload.data==='string'){
        if(from===programIdRef.current&&!audioMutedRef.current&&peersRef.current.get(from)?.connectionState!=='connected'&&audioStateRef.current[from]?.enabled&&!audioStateRef.current[from]?.muted)voicePlayer.current?.play(payload.data);
        return;
      }
      if(payload.type==='camera-audio-state'){recordAudioState(from,payload.enabled===true,payload.muted===true);return;}
      if (payload.type === 'register') {
        recordAudioState(from,payload.audioEnabled===true,payload.audioMuted===true);
        if(from===programIdRef.current&&!audioMutedRef.current)window.electronAPI?.remoteSendSignal?.(from,{type:'camera-relay-audio',enabled:true});
        const cameraKey = typeof payload.cameraKey === 'string' && payload.cameraKey ? payload.cameraKey : from;
        const cameraLabel = String(savedLabelsRef.current[cameraKey] || savedLabelsRef.current[from] || payload.label || 'Camera');
        const control = normalizePhoneControl(payload.cameraControl);
        const now = Date.now();
        cameraLastSeenRef.current.set(from, now);
        const currentCamera = camerasRef.current.find(camera => camera.id === from);
        if (currentCamera) {
          if (currentCamera.cameraKey !== cameraKey || currentCamera.label !== cameraLabel ||
            JSON.stringify(currentCamera.control || null) !== JSON.stringify(control)) {
            setCameras(previous => previous.map(camera => camera.id === from
              ? { ...camera, cameraKey, label: cameraLabel, control }
              : camera));
          }
          return;
        }
        const normalizedLabel = cameraLabel.trim().toLocaleLowerCase();
        const replacedCamera = camerasRef.current.find(camera => {
          if (camera.id === from) return false;
          if (camera.cameraKey === cameraKey) return true;
          const lastSeen = cameraLastSeenRef.current.get(camera.id);
          return Boolean(lastSeen && now - lastSeen > REMOTE_CAMERA_OFFLINE_MS && camera.label.trim().toLocaleLowerCase() === normalizedLabel);
        });
        const savedProgramLabel = savedLabelsRef.current[programCameraKeyRef.current];
        const savedPreviewLabel = savedLabelsRef.current[previewCameraKeyRef.current];
        const restoreProgram = cameraKey === programCameraKeyRef.current ||
          Boolean(replacedCamera && (replacedCamera.id === programIdRef.current || replacedCamera.cameraKey === programCameraKeyRef.current)) ||
          Boolean(savedProgramLabel && savedProgramLabel.trim().toLocaleLowerCase() === normalizedLabel);
        const restorePreview = cameraKey === previewCameraKeyRef.current ||
          Boolean(replacedCamera && (replacedCamera.id === previewCameraIdRef.current || replacedCamera.cameraKey === previewCameraKeyRef.current)) ||
          Boolean(savedPreviewLabel && savedPreviewLabel.trim().toLocaleLowerCase() === normalizedLabel);
        const tilePreviewHidden = hiddenTilePreviewKeysRef.current.has(cameraKey) ||
          Boolean(replacedCamera && hiddenTilePreviewKeysRef.current.has(replacedCamera.cameraKey));
        const restoreTilePreview = !tilePreviewHidden && (tilePreviewKeysRef.current.has(cameraKey) ||
          Boolean(replacedCamera && tilePreviewKeysRef.current.has(replacedCamera.cameraKey)));
        const quality=PERFORMANCE_PROFILES[currentPerformanceProfile()];
        window.electronAPI?.remoteSendSignal?.(from,{type:'camera-quality',width:quality.width,height:quality.height,fps:quality.fps});
        if (replacedCamera) removeRemoteCamera(replacedCamera.id, !restoreProgram);
        setCameras(previous => {
          return [...previous.filter(camera => camera.id !== from && camera.id !== replacedCamera?.id && camera.cameraKey !== cameraKey), { id: from, label: cameraLabel, cameraKey, control }];
        });
        if (restoreProgram) {
          setProgramId(from);
          programIdRef.current = from;
          setProgramCameraKey(cameraKey);
          programCameraKeyRef.current = cameraKey;
          setProgramSourceType('remote');
          setLocalProgramDeviceId(null);
          setProgramRevision(revision => revision + 1);
        }
        if (restorePreview) {
          setPreviewCameraId(from);
          setPreviewCameraKey(cameraKey);
          previewCameraKeyRef.current = cameraKey;
          previewCameraIdRef.current = from;
          setPreviewStatus('connecting');
        }
        if (restoreTilePreview) {
          const nextTileKeys = new Set(tilePreviewKeysRef.current);
          if (replacedCamera) nextTileKeys.delete(replacedCamera.cameraKey);
          nextTileKeys.add(cameraKey);
          tilePreviewKeysRef.current = nextTileKeys;
          setTilePreviewKeys(nextTileKeys);
          const nextTileIds = new Set(tilePreviewIdsRef.current).add(from);
          tilePreviewIdsRef.current = nextTileIds;
          setTilePreviewIds(nextTileIds);
        }
        // Auto-enable tile preview for all connected cameras
        if (!tilePreviewHidden && !tilePreviewKeysRef.current.has(cameraKey)) {
          const nextTileKeys = new Set(tilePreviewKeysRef.current).add(cameraKey);
          tilePreviewKeysRef.current = nextTileKeys;
          setTilePreviewKeys(nextTileKeys);
          const nextTileIds = new Set(tilePreviewIdsRef.current).add(from);
          tilePreviewIdsRef.current = nextTileIds;
          setTilePreviewIds(nextTileIds);
          connectCamera({ id: from, cameraKey, label: cameraLabel } as RemoteCamera, 'preview');
        }
        if (!previewCameraIdRef.current && !restorePreview && !restoreProgram) {
          setPreviewCameraId(from);
          setPreviewCameraKey(cameraKey);
          previewCameraIdRef.current = from;
          previewCameraKeyRef.current = cameraKey;
          setPreviewStatus('connecting');
          if (!connectionRequestsRef.current.has(from)) { connectionRequestsRef.current.add(from); window.electronAPI?.remoteSendSignal?.(from, { type: 'connect', role: 'preview' }); }
        } else if ((restoreProgram || restorePreview || restoreTilePreview) && !connectionRequestsRef.current.has(from)) {
          connectionRequestsRef.current.add(from);
          window.electronAPI?.remoteSendSignal?.(from, { type: 'connect', role: restoreProgram ? 'program' : 'preview' });
        }
        return;
      }
      if (payload.type === 'camera-message-ack' && typeof payload.id === 'string') {
        setCameraMessages(previous => previous[from]?.id === payload.id ? { ...previous, [from]: { ...previous[from], status: previous[from].reply ? 'Replied' : 'Acknowledged' } } : previous);
        return;
      }
      if (payload.type === 'camera-message-reply' && typeof payload.id === 'string' && typeof payload.text === 'string') {
        setCameraMessages(previous => previous[from]?.id === payload.id ? { ...previous, [from]: { ...previous[from], status: 'Replied', reply: payload.text as string } } : previous);
        if (messageCameraIdRef.current !== from) setUnreadCameraMessages(previous => ({...previous,[from]:true}));
        return;
      }
      if (payload.type === 'camera-operator-message' && typeof payload.text === 'string') {
        setCameraMessages(previous => ({ ...previous, [from]: { id: String(payload.id || Date.now()), text: payload.text as string, status: 'Message from phone' } }));
        if (messageCameraIdRef.current !== from) setUnreadCameraMessages(previous => ({ ...previous, [from]: true }));
        return;
      }
      if (payload.type === 'video-frame' && typeof payload.frame === 'string') {
        if (peersRef.current.get(from)?.connectionState === 'connected') return;
        const isPipSource = [...pipSourcesRef.current, ...pipDraftRef.current].some(source => source.sourceType === 'remote' && source.cameraId === from);
        if (from !== previewCameraIdRef.current && from !== programIdRef.current && !tilePreviewIdsRef.current.has(from) && !isPipSource) return;
        const src = `data:image/jpeg;base64,${payload.frame}`;
        const next = {...cameraFramesRef.current,[from]:src};
        delete next[`program:${from}`];
        cameraFramesRef.current = next;
        setCameraFrames(next);
        if (cameraStreamsRef.current[from]) setCameraStreams(previous=>{const streams={...previous};delete streams[from];cameraStreamsRef.current=streams;return streams;});
        if (from === previewCameraIdRef.current) setPreviewStatus('connected');
        window.electronAPI?.remotePublish?.({ cameraFrames: next });
        return;
      }
      if (payload.type === 'unregister') {
        removeRemoteCamera(from);
        return;
      }
      if (payload.type === 'offer' && typeof payload.sdp === 'string') {
        connectionRequestsRef.current.delete(from);
        peersRef.current.get(from)?.close();
        const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        const receivedStream = new MediaStream();
        peersRef.current.set(from, peer);
        peer.onconnectionstatechange = () => {
          if (peer.connectionState === 'failed' || peer.connectionState === 'disconnected') {
            connectionRequestsRef.current.delete(from);
            if (peersRef.current.get(from) === peer) peersRef.current.delete(from);
            peer.close();
            if (from === previewCameraIdRef.current) setPreviewStatus('failed');
          }
          else if (peer.connectionState === 'connected') {
          if(from===programIdRef.current)voicePlayer.current?.clear();
          if(receivedStream.getTracks().length) setCameraStreams(previous=>({...previous,[from]:receivedStream}));
          if(from===previewCameraIdRef.current) setPreviewStatus('connected');
        }
        };
        peer.onicecandidate = event => {
          if (event.candidate) window.electronAPI?.remoteSendSignal?.(from, { type: 'candidate', candidate: event.candidate.toJSON() });
        };
        peer.ontrack = event => {
          const stream = event.streams[0] || receivedStream;
          if (!receivedStream.getTracks().includes(event.track)) receivedStream.addTrack(event.track);
          setCameraStreams(previous => ({ ...previous, [from]: stream }));
          if (from === previewCameraIdRef.current) setPreviewStatus('connected');
        };
        await peer.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
        for (const candidate of candidatesRef.current.get(from) || []) await peer.addIceCandidate(candidate).catch(() => undefined);
        candidatesRef.current.delete(from);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        window.electronAPI?.remoteSendSignal?.(from, { type: 'answer', sdp: answer.sdp });
        return;
      }
      const peer = peersRef.current.get(from);
      if (payload.type === 'candidate' && payload.candidate) {
        if (peer?.remoteDescription) await peer.addIceCandidate(payload.candidate as RTCIceCandidateInit).catch(() => undefined);
        else candidatesRef.current.set(from, [...(candidatesRef.current.get(from) || []), payload.candidate as RTCIceCandidateInit]);
      }
    });
    return () => {
      unsubscribe?.();
      peers.forEach(peer => peer.close());
      peers.clear();
      Object.entries(cameraStreamsRef.current).forEach(([sourceId, stream]) => {
        if (sourceId.startsWith('device:')) stream.getTracks().forEach(track => track.stop());
      });
    };
  }, []);

  const connectCamera = (camera: RemoteCamera, role: 'preview' | 'program') => {
    if (peersRef.current.has(camera.id) || connectionRequestsRef.current.has(camera.id)) return;
    connectionRequestsRef.current.add(camera.id);
    const quality=PERFORMANCE_PROFILES[currentPerformanceProfile()];
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-quality', width:quality.width,height:quality.height,fps:quality.fps });
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'connect', role });
  };

  useEffect(() => {
    const quality = PERFORMANCE_PROFILES[profile];
    for (const [id, stream] of Object.entries(cameraStreamsRef.current)) {
      if (id.startsWith('device:')) stream.getVideoTracks().forEach(track=>void track.applyConstraints({width:{ideal:quality.width},height:{ideal:quality.height},frameRate:{ideal:quality.fps,max:quality.fps}}).catch(()=>undefined));
    }
    for (const camera of camerasRef.current) window.electronAPI?.remoteSendSignal?.(camera.id,{type:'camera-quality',width:quality.width,height:quality.height,fps:quality.fps});
  },[profile]);
  const acquireDeviceCamera = useCallback(async (deviceId: string, provided?:MediaStream) => {
    const sourceId = `device:${deviceId}`;
    if (!deviceId || hiddenDeviceIdsRef.current.has(deviceId) || cameraStreamsRef.current[sourceId]?.getVideoTracks().some(t=>t.readyState==='live') || deviceRequestsRef.current.has(deviceId)) {
      provided?.getTracks().forEach(t=>t.stop());
      return;
    }
    deviceRequestsRef.current.add(deviceId);
    try {
      const quality = PERFORMANCE_PROFILES[currentPerformanceProfile()];
      const stream = provided ?? await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId }, width: { ideal: quality.width }, height: { ideal: quality.height }, frameRate: { ideal: quality.fps, max: quality.fps } },
        audio: false,
      }).catch(error=>{
        if(error.name!=='OverconstrainedError')throw error;
        return navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:deviceId}},audio:false});
      });
      stream.getVideoTracks()[0].onended=()=>{
        if(cameraStreamsRef.current[sourceId]!==stream)return;
        const next={...cameraStreamsRef.current};
        delete next[sourceId];
        cameraStreamsRef.current=next;
        setCameraStreams(previous=>{const copy={...previous};delete copy[sourceId];return copy;});
        setDeviceCameraError('Camera disconnected. Reconnect it and select Start webcam or the camera tile.');
        if(previewCameraIdRef.current===sourceId)setPreviewStatus('failed');
      };
      const activeElsewhere = previewCameraIdRef.current === sourceId ||
        programCameraKeyRef.current === sourceId ||
        pipSourcesRef.current.some(source => source.id === sourceId) ||
        pipDraftRef.current.some(source => source.id === sourceId);
      if (hiddenDeviceIdsRef.current.has(deviceId) ||
        (hiddenTilePreviewKeysRef.current.has(sourceId) && !activeElsewhere)) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      cameraStreamsRef.current = { ...cameraStreamsRef.current, [sourceId]: stream };
      setCameraStreams(previous => ({ ...previous, [sourceId]: stream }));
      if (previewCameraIdRef.current === sourceId) setPreviewStatus('connected');
      setDeviceCameraError('');
    } catch (error) {
      setDeviceCameraError(cameraProblem(error));
      if (previewCameraIdRef.current === sourceId) setPreviewStatus('failed');
    } finally {
      deviceRequestsRef.current.delete(deviceId);
    }
  }, []);

  const releaseCamera = (cameraId: string) => {
    if ([...pipSourcesRef.current, ...pipDraftRef.current].some(p => p.id === cameraId) && !hiddenDeviceIdsRef.current.has(cameraId.slice(7))) return;
    if (cameraId.startsWith('device:')) {
      cameraStreamsRef.current[cameraId]?.getTracks().forEach(track => track.stop());
      deviceRequestsRef.current.delete(cameraId.slice('device:'.length));
    } else {
      window.electronAPI?.remoteSendSignal?.(cameraId, { type: 'disconnect' });
    }
    peersRef.current.get(cameraId)?.close();
    peersRef.current.delete(cameraId);
    candidatesRef.current.delete(cameraId);
    connectionRequestsRef.current.delete(cameraId);
    setCameraStreams(previous => {
      const next = { ...previous };
      delete next[cameraId];
      cameraStreamsRef.current = next;
      return next;
    });
    setCameraFrames(previous => {
      const next = { ...previous };
      delete next[cameraId];
      delete next[`program:${cameraId}`];
      cameraFramesRef.current=next;
      window.electronAPI?.remotePublish?.({cameraFrames:next});
      return next;
    });
  };

  const requestPreview = (camera: RemoteCamera) => {
    const previousPreviewId = previewCameraIdRef.current;
    const previousIsLocalProgram = programSourceType === 'device' && previousPreviewId === `device:${localProgramDeviceId}`;
    if (previousPreviewId && previousPreviewId !== camera.id && previousPreviewId !== programIdRef.current && !previousIsLocalProgram && !tilePreviewIdsRef.current.has(previousPreviewId)) {
      releaseCamera(previousPreviewId);
    }
    setPreviewCameraId(camera.id);
    setPreviewCameraKey(camera.cameraKey);
    previewCameraKeyRef.current = camera.cameraKey;
    previewCameraIdRef.current = camera.id;
    setPreviewStatus(cameraStreams[camera.id] || cameraFrames[camera.id] ? 'connected' : 'connecting');
    connectCamera(camera, 'preview');
  };

  const requestDevicePreview = (camera: DeviceCamera) => {
    const sourceId = `device:${camera.deviceId}`;
    const previousPreviewId = previewCameraIdRef.current;
    const isCurrentProgram = programSourceType === 'device' && localProgramDeviceId === camera.deviceId;
    if (previousPreviewId && previousPreviewId !== sourceId && previousPreviewId !== programIdRef.current &&
      !(programSourceType === 'device' && previousPreviewId === `device:${localProgramDeviceId}`) && !tilePreviewIdsRef.current.has(previousPreviewId)) {
      releaseCamera(previousPreviewId);
    }
    setPreviewCameraId(sourceId);
    setPreviewCameraKey(sourceId);
    previewCameraKeyRef.current = sourceId;
    previewCameraIdRef.current = sourceId;
    setPreviewStatus(cameraStreams[sourceId] ? 'connected' : 'connecting');
    if (!isCurrentProgram || !cameraStreams[sourceId]) void acquireDeviceCamera(camera.deviceId);
  };

  const chooseProgram = (camera: RemoteCamera) => {
    setProgramTint(draftTint); setProgramTextOnly(textOnly);
    const previousProgramId = programIdRef.current;
    setProgramId(camera.id);
    setProgramRevision(value => value + 1);
    programIdRef.current = camera.id;
    setProgramCameraKey(camera.cameraKey);
    programCameraKeyRef.current = camera.cameraKey;
    setLiveTransition(transition);
    setProgramSourceType('remote');
    setProgramMediaId(null);
    setLocalProgramDeviceId(null);
    connectCamera(camera, 'program');
    if (previousProgramId && previousProgramId !== camera.id && previousProgramId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousProgramId) && !pipSources.some(source => source.id === previousProgramId)) {
      releaseCamera(previousProgramId);
    }
    if (localProgramDeviceId) {
      const previousLocalId = `device:${localProgramDeviceId}`;
      if (previousLocalId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousLocalId) && !pipSources.some(source => source.id === previousLocalId)) releaseCamera(previousLocalId);
    }
  };

  const chooseDeviceProgram = (camera: DeviceCamera) => {
    setProgramTint(draftTint); setProgramTextOnly(textOnly);
    const previousProgramId = programIdRef.current;
    const previousLocalDeviceId = localProgramDeviceId;
    setProgramId(null);
    setProgramRevision(value => value + 1);
    programIdRef.current = null;
    setProgramSourceType('device');
    setProgramMediaId(null);
    setLocalProgramDeviceId(camera.deviceId);
    setProgramCameraKey(`device:${camera.deviceId}`);
    programCameraKeyRef.current = `device:${camera.deviceId}`;
    setLiveTransition(transition);
    void acquireDeviceCamera(camera.deviceId);
    if (previousProgramId && previousProgramId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousProgramId) && !pipSources.some(source => source.id === previousProgramId)) releaseCamera(previousProgramId);
    if (previousLocalDeviceId && previousLocalDeviceId !== camera.deviceId) {
      const previousLocalId = `device:${previousLocalDeviceId}`;
      if (previousLocalId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousLocalId) && !pipSources.some(source => source.id === previousLocalId)) releaseCamera(previousLocalId);
    }
  };

  const chooseSolidColor = (asProgram: boolean) => {
    setOverlayMode(false);
    const sourceId = 'solid-color';
    const previous=previewCameraIdRef.current;
    if(previous && previous!==sourceId)lastInput.current=previous.startsWith('device:') || previous.startsWith('media:') ? previous : 'remote:'+previous;
    if (asProgram) {
      setProgramTint('transparent'); setProgramTextOnly(textOnly && opacityOf(solidColor)<100);
      setProgramSolidColor(solidColor);
      setProgramId(null);
      setProgramRevision(value => value + 1);
      programIdRef.current = null;
      setProgramSourceType('color');
      setProgramMediaId(null);
      setLocalProgramDeviceId(null);
      setProgramCameraKey(sourceId);
      programCameraKeyRef.current = sourceId;
      setLiveTransition(transition);
      if (previewCameraIdRef.current?.startsWith('device:')) releaseCamera(previewCameraIdRef.current);
      return;
    }
    if (previewCameraIdRef.current && previewCameraIdRef.current !== sourceId &&
      !(programSourceType === 'device' && previewCameraIdRef.current === `device:${localProgramDeviceId}`) && !tilePreviewIdsRef.current.has(previewCameraIdRef.current)) {
      releaseCamera(previewCameraIdRef.current);
    }
    setPreviewCameraId(sourceId);
    setPreviewCameraKey(sourceId);
    previewCameraKeyRef.current = sourceId;
    previewCameraIdRef.current = sourceId;
    setPreviewStatus('connected');
  };

  const previewMediaSource = (source: MediaSource) => {
    if(previewCameraIdRef.current!==`media:${source.id}`){previewYouTubeStatusRef.current=null;previewSeekRef.current=null;setPreviewYouTubeStatus(null);}
    const sourceId = `media:${source.id}`;
    if (previewCameraIdRef.current && previewCameraIdRef.current !== sourceId && previewCameraIdRef.current !== programIdRef.current && !(programSourceType === 'device' && previewCameraIdRef.current === `device:${localProgramDeviceId}`) && !tilePreviewIdsRef.current.has(previewCameraIdRef.current) && !pipSources.some(item => item.id === previewCameraIdRef.current)) releaseCamera(previewCameraIdRef.current);
    setPreviewCameraId(sourceId);
    setPreviewCameraKey(source.id);
    previewCameraKeyRef.current = source.id;
    previewCameraIdRef.current = sourceId;
    setPreviewStatus('connected');
  };

  const chooseMediaProgram = (source: MediaSource) => {
    setProgramTint(draftTint); setProgramTextOnly(textOnly);
    const url=source.items[source.activeIndex]?.src || '';
    if(parseYouTubeSource(url)){
      const selected=previewYouTubeStatusRef.current;
      if(programSourceType==='video'&&programMediaId===source.id&&previewCameraIdRef.current!==`media:${source.id}`)return;
      const status=selected?.sourceId===source.id&&selected.url===url?selected.status:null;
      const pending=previewSeekRef.current;
      const cue=createYouTubeCue(source.id,url,status);
      if(pending?.sourceId===source.id&&pending.url===url&&Date.now()-pending.at<2500)cue.time=pending.time;
      updateYoutubePlayback(cue);
      setProgramYouTubeStatus(null);
      if(status?.ready)previewYouTubeControl.current?.send({action:'pause'});
    }else updateYoutubePlayback(null);

    const previousProgramId = programIdRef.current;
    if (previousProgramId && previousProgramId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousProgramId) && !pipSources.some(item => item.id === previousProgramId)) releaseCamera(previousProgramId);
    if (localProgramDeviceId) {
      const previousLocalId = `device:${localProgramDeviceId}`;
      if (previousLocalId !== previewCameraIdRef.current && !tilePreviewIdsRef.current.has(previousLocalId) && !pipSources.some(item => item.id === previousLocalId)) releaseCamera(previousLocalId);
    }
    setProgramId(null);
    setProgramRevision(value => value + 1);
    programIdRef.current = null;
    setProgramSourceType(source.type);
    setProgramMediaId(source.id);
    setLocalProgramDeviceId(null);
    setProgramCameraKey(source.id);
    programCameraKeyRef.current = source.id;
    setLiveTransition(transition);
  };


  const addMediaSource = async (type: 'image' | 'video') => {
    if(importing)return;
    setImporting(true);
    try {
    const selected = await window.electronAPI?.selectCameraMedia?.(type);
    if (!selected?.length) return;
    const sources: MediaSource[] = type === 'image'
      ? selected.map(item => ({ id: globalThis.crypto.randomUUID(), type, name: item.name, items: [item], activeIndex: 0, fit: 'cover', loopMode: 'none', muted: true, volume: 1 }))
      : [{ id: globalThis.crypto.randomUUID(), type, name: selected.length > 1 ? `Video playlist (${selected.length})` : selected[0].name, items: selected, activeIndex: 0, fit: 'cover', loopMode: 'all', muted: true, volume: 1 }];
    setMediaSources(previous => [...previous, ...sources]);
    setMixerNotice("Media imported.");
    } catch(error) {setMixerNotice(error instanceof Error?error.message:"Media import failed.");} finally {setImporting(false);}
  };

  const addYouTubeSource = () => {
    const parsed = parseYouTubeSource(youtubeUrlDraft);
    if (!parsed) {
      setYoutubeUrlError('Enter a valid YouTube video or playlist URL.');
      return false;
    }
    const name = parsed.playlistId && !parsed.videoId
      ? `YouTube playlist ${parsed.playlistId.slice(-6)}`
      : parsed.playlistId
        ? `YouTube video + playlist ${parsed.playlistId.slice(-6)}`
        : `YouTube video ${parsed.videoId.slice(-6)}`;
    setMediaSources(previous => [...previous, {
      id: globalThis.crypto.randomUUID(),
      type: 'video',
      name,
      items: [{ name, src: youtubeUrlDraft.trim() }],
      activeIndex: 0,
      fit: 'contain',
      loopMode: 'none',
      muted: false,
      volume: 1,
    }]);
    setYoutubeUrlDraft('');
    setYoutubeUrlError('');
    return true;
  };

  const addNetworkCameraSource = () => {
    if (!parseNetworkCameraUrl(networkCameraUrlDraft)) {
      setNetworkCameraError('Enter a valid HTTP or HTTPS camera stream URL.');
      return false;
    }
    const name = networkCameraNameDraft.trim() || 'Network camera';
    setMediaSources(previous => [...previous, {
      id: globalThis.crypto.randomUUID(),
      type: 'network',
      name,
      items: [{ name, src: networkCameraUrlDraft.trim(), streamMode: networkCameraModeDraft }],
      activeIndex: 0,
      fit: 'cover',
      loopMode: 'none',
      muted: true,
      volume: 1,
    }]);
    setNetworkCameraNameDraft('');
    setNetworkCameraUrlDraft('');
    setNetworkCameraModeDraft('auto');
    setNetworkCameraError('');
    return true;
  };

  const updateMediaSource = (sourceId: string, patch: Partial<MediaSource>) => {
    setMediaSources(previous => previous.map(source => source.id === sourceId ? { ...source, ...patch } : source));
  };

  const removeMediaSource = (sourceId: string) => {
    const key = `media:${sourceId}`;
    setMediaSources(previous => previous.filter(source => source.id !== sourceId));
    setSourceOrder(previous => previous.filter(item => item !== key));
    setPipDraft(previous => previous.filter(source => source.id !== key));
    setPipSources(previous => previous.filter(source => source.id !== key));
    if (previewCameraIdRef.current === key) {
      setPreviewCameraId(null);
      previewCameraIdRef.current = null;
      setPreviewCameraKey('');
      previewCameraKeyRef.current = '';
    }
    if (programMediaId === sourceId) {
      setProgramSourceType('color');
      setProgramMediaId(null);
      setProgramCameraKey('solid-color');
      programCameraKeyRef.current = 'solid-color';
      setProgramRevision(value => value + 1);
    }
  };

  const reorderSource = (targetKey: string) => {
    const sourceKey = draggingSourceKeyRef.current;
    if (!sourceKey || sourceKey === targetKey) return;
    setSourceOrder(previous => {
      const current = [...orderedSourceKeys];
      const from = current.indexOf(sourceKey);
      const to = current.indexOf(targetKey);
      if (from < 0 || to < 0) return previous;
      current.splice(from, 1);
      current.splice(to, 0, sourceKey);
      return current;
    });
    draggingSourceKeyRef.current = null;
  };

  const sourceCardProps = (sourceKey: string, previewSource: () => void, takeSourceLive: () => void) => ({
    draggable: true,
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button, input, select, textarea')) return;
      previewSource();
    },
    onDoubleClick: (event: React.MouseEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button, input, select, textarea')) return;
      takeSourceLive();
    },
    onDragStart: (event: React.DragEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest('button, input, select, textarea')) {
        event.preventDefault();
        return;
      }
      draggingSourceKeyRef.current = sourceKey;
      event.dataTransfer.effectAllowed = 'move';
    },
    onDragOver: (event: React.DragEvent<HTMLElement>) => event.preventDefault(),
    onDrop: (event: React.DragEvent<HTMLElement>) => { event.preventDefault(); reorderSource(sourceKey); },
    onDragEnd: () => { draggingSourceKeyRef.current = null; },
    style: { order: orderedSourceKeys.indexOf(sourceKey) < 0 ? orderedSourceKeys.length : orderedSourceKeys.indexOf(sourceKey) },
  });

  const addPipSource = (source: Omit<PipSource, 'x' | 'y' | 'width' | 'height'>) => {
    const existing = pipDraft.find(item => item.id === source.id);
    if (!existing && pipDraft.length >= 4) {setMixerNotice('Use up to four PiP inputs for stable performance.');return;}
    if (!existing && pipTemplate !== 'free' && pipDraft.length >= PIP_LAYOUTS[pipTemplate].length) return;
    setPipDraft(previous => {
      const existing = previous.findIndex(item => item.id === source.id);
      if (existing >= 0) return previous.filter(item => item.id !== source.id);
      if (pipTemplate === 'free') {
        return [...previous, { ...source, x: 5, y: 5 + previous.length * 22, width: 25, height: 25 }];
      }
      const slots = PIP_LAYOUTS[pipTemplate];
      const slot = slots[previous.length % slots.length];
      return [...previous, { ...source, ...slot }];
    });
    if (existing) return;
    if (source.sourceType === 'remote' && source.cameraId) {
      const camera = cameras.find(item => item.id === source.cameraId);
      if (camera) connectCamera(camera, 'preview');
    } else if (source.sourceType === 'device' && source.deviceId) {
      void acquireDeviceCamera(source.deviceId);
    }
  };

  const updatePipTemplate = (template: PipTemplate) => {
    setPipTemplate(template);
    if (template !== 'free') {
      const slots = PIP_LAYOUTS[template];
      setPipDraft(previous => previous.map((source, index) => ({ ...source, ...slots[index % slots.length] })));
    }
  };

  const commitPipDraft = () => {
    const next:Record<string,YouTubeCue>={};
    for(const pip of pipDraft){
      const source=mediaSources.find(item=>item.id===pip.mediaId);
      const url=source?.items[source.activeIndex]?.src;
      if(!source||!url||!parseYouTubeSource(url))continue;
      const current=pipSources.some(item=>item.id===pip.id)?pipYoutubePlayback[pip.id]:null;
      const main=programSourceType==='video'&&programMediaId===source.id?youtubePlaybackRef.current:null;
      const draft=draftYouTubeRef.current[pip.id];
      const preview=previewYouTubeStatusRef.current;
      next[pip.id]=selectPipCue(source.id,url,matchesYouTubeCue(main,source.id,url)?main:current,draft?.url===url?draft.status:preview?.sourceId===source.id&&preview.url===url?preview.status:null);
    }
    setPipYoutubePlayback(next);
    setPipSources(pipDraft.map(source => ({ ...source })));
  };

  const saveScene = () => {
    const name=sceneName.trim();if(!name)return;
    try {
      const branding=JSON.parse(localStorage.getItem('mediaguy.branding.v1')||'{}');
      const timer=localStorage.getItem('mediaguy.timerOverlay');
      const item:SavedScene={id:crypto.randomUUID(),name:name.slice(0,80),sourceType:programSourceType,sourceKey:programSourceType==='device'?(localProgramDeviceId||''):programSourceType==='remote'?programCameraKey:programMediaId||'',color:programSolidColor,tint:programTint,textOnly:programTextOnly,transition:liveTransition,pip:pipSources.map(p=>({...p,transformKey:p.sourceType==='remote'?cameras.find(c=>c.id===p.cameraId)?.cameraKey:p.transformKey})),transforms:cameraTransforms,style:loadProjectionSettings(),timer:timer==='hidden'||timer==='shown'?timer:'auto',ticker:liveTicker,brandingEnabled:branding.enabled!==false};
      const next=[item,...scenes].slice(0,50);saveList(sceneKey,next);setScenes(next);setSceneName('');setSceneStatus('Current program saved as a scene.');
    } catch {setSceneStatus('Scene could not be saved. Storage may be full.');}
  };
  const recallScene=(id:string)=>{
    const scene=scenes.find(item=>item.id===id);if(!scene)throw new Error('Scene no longer exists.');
    const camera=cameras.find(c=>c.cameraKey===scene.sourceKey);
    const device=deviceCameras.find(c=>c.deviceId===scene.sourceKey);
    const media=mediaSources.find(m=>m.id===scene.sourceKey);
    if(scene.sourceType==='remote'&&!camera||scene.sourceType==='device'&&!device||['video','image','network'].includes(scene.sourceType)&&!media)throw new Error('Scene source is unavailable. Reconnect or re-add it first.');
    const nextPip=scene.pip.map(p=>{
      if(p.sourceType==='remote'){const connected=cameras.find(c=>c.cameraKey===p.transformKey);if(!connected)throw new Error('A scene phone camera is offline.');return {...p,id:connected.id,cameraId:connected.id};}
      if(p.sourceType==='device'&&!deviceCameras.some(c=>c.deviceId===p.deviceId))throw new Error('A scene USB camera is unavailable.');
      if(p.mediaId&&!mediaSources.some(m=>m.id===p.mediaId))throw new Error('A scene PiP media input is missing.');
      return {...p};
    });
    if(scene.sourceType==='color'){chooseSolidColor(true);setSolidColor(scene.color);setProgramSolidColor(scene.color);}
    else if(scene.sourceType==='remote'&&camera)chooseProgram(camera);
    else if(scene.sourceType==='device'&&device)chooseDeviceProgram(device);
    else if(media)chooseMediaProgram(media);
    const tint=scene.tint||'transparent';
    setProgramTint(tint);
    setTextOnly(!!scene.textOnly); setProgramTextOnly(!!scene.textOnly);
    setOverlayMode(tint!=='transparent');
    setOverlayColor(rgbOf(tint));
    setOverlayOpacity(tint==='transparent'?25:opacityOf(tint));
    if(scene.sourceType==='color')setBackgroundRgb(rgbOf(scene.color));
    setTransition(scene.transition);setLiveTransition(scene.transition);setCameraTransforms(scene.transforms);
    setPipDraft(nextPip);setPipSources(nextPip);
    const youtube:Record<string,YouTubeCue>={};
    for(const p of nextPip){
      if(p.sourceType==='remote'){const c=cameras.find(c=>c.id===p.cameraId);if(c)connectCamera(c,'preview');}
      if(p.deviceId)void acquireDeviceCamera(p.deviceId);
      const source=mediaSources.find(item=>item.id===p.mediaId),url=source?.items[source.activeIndex]?.src;
      if(source&&url&&parseYouTubeSource(url))youtube[p.id]=createYouTubeCue(source.id,url,null);
    }
    setPipYoutubePlayback(youtube);saveProjectionSettings(scene.style);setTimerOverlay(scene.timer);setLiveTicker(scene.ticker);
    try {const raw=localStorage.getItem('mediaguy.branding.v1');if(raw){const branding=JSON.parse(raw);localStorage.setItem('mediaguy.branding.v1',JSON.stringify({...branding,enabled:scene.brandingEnabled}));window.dispatchEvent(new StorageEvent('storage',{key:'mediaguy.branding.v1'}));}}catch(error){setSceneStatus('Scene recalled, but branding could not be restored: '+String(error));return;}
    setSceneStatus('Scene taken live: '+scene.name);
  };
  useEffect(()=>{
    const handler=(event:Event)=>{const {id,complete}=(event as CustomEvent<{id:string;complete:(error?:string)=>void}>).detail;try{recallScene(id);complete();}catch(error){complete(error instanceof Error?error.message:'Could not recall scene.');}};
    window.addEventListener('mediaguy:apply-scene',handler);
    return ()=>window.removeEventListener('mediaguy:apply-scene',handler);
  });
  const toggleFavorite=(id:string)=>{try{const next=favorites.includes(id)?favorites.filter(item=>item!==id):[...favorites,id];saveList('mediaguy.mediaFavorites',next);setFavorites(next);}catch{setMixerNotice('Could not save favorite.');}};
  const checkMedia=async()=>{try{const list=await window.electronAPI?.checkMediaSources?.(mediaSources.flatMap(source=>source.items.map(item=>item.src)));setMissingMedia(list||[]);setMixerNotice(list?.length?list.length+' missing file(s). Re-add the missing media.':'All local media files found.');}catch{setMixerNotice('Media check failed.');}};

  // Retain camera feeds until neither Preview nor Program needs them.
  const previousPipCameras = useRef(new Set<string>());
  useEffect(() => {
    const active = new Set([...pipDraft, ...pipSources]
      .filter(p => p.sourceType === 'remote' || p.sourceType === 'device').map(p => p.id));
    for (const id of previousPipCameras.current) {
      if (!active.has(id) && id !== previewCameraIdRef.current && id !== programIdRef.current &&
          id !== programCameraKeyRef.current && !tilePreviewIdsRef.current.has(id)) releaseCamera(id);
    }
    previousPipCameras.current = active;
  }, [pipDraft, pipSources]);

  type PipAction = 'move' | 'nw' | 'se';
  const gesture = useRef<{pointer:number; start:PipSource; action:PipAction; x:number; y:number; bounds:DOMRect} | null>(null);
  const startPipDrag = (event:React.PointerEvent, start:PipSource, action:PipAction) => {
    const canvas = previewCanvasRef.current;
    if (!canvas || gesture.current || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    canvas.setPointerCapture(event.pointerId);
    gesture.current = {pointer:event.pointerId, start, action, x:event.clientX, y:event.clientY, bounds:canvas.getBoundingClientRect()};
    setDraggingPipId(start.id);
  };

  const dragPip = (event:React.PointerEvent) => {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointer) return;
    const {start, action, bounds} = drag;
    const dx = (event.clientX - drag.x) * 100 / bounds.width;
    const dy = (event.clientY - drag.y) * 100 / bounds.height;
    let {x,y,width,height} = start;
    if (action === 'move') {
      x = Math.max(0, Math.min(100-width, x+dx));
      y = Math.max(0, Math.min(100-height, y+dy));
    } else {
      const reverse = action === 'nw';
      const maxW = reverse ? x+width : 100-x;
      const maxH = reverse ? y+height : 100-y;
      const minW = Math.min(width, Math.max(8, 4400/bounds.width));
      const minH = Math.min(height, Math.max(8, 4400/bounds.height));
      if (event.shiftKey) {
        const delta = Math.abs(dx/width)>Math.abs(dy/height) ? dx/width : dy/height;
        const scale = Math.min(maxW/width, maxH/height, Math.max(minW/width, minH/height, 1+(reverse?-delta:delta)));
        width *= scale;
        height *= scale;
      } else {
        width = Math.min(maxW, Math.max(minW, width+(reverse?-dx:dx)));
        height = Math.min(maxH, Math.max(minH, height+(reverse?-dy:dy)));
      }
      if (reverse) { x = maxW-width; y = maxH-height; }
    }
    setPipDraft(prev => prev.map(p => p.id === start.id ? {...p,x,y,width,height} : p));
  };

  const finishPipDrag = (event:React.PointerEvent) => {
    if (gesture.current?.pointer !== event.pointerId) return;
    gesture.current = null;
    setDraggingPipId(null);
  };

  const selectShortcutSource = (index: number, live: boolean) => {
    const key = orderedSourceKeys[index];
    if (key === 'solid-color') { chooseSolidColor(live); return; }
    const remoteCamera = cameras.find(camera => key === `remote:${camera.id}`);
    if (remoteCamera) {
      if (live) chooseProgram(remoteCamera);
      else requestPreview(remoteCamera);
      return;
    }
    const deviceCamera = visibleDeviceCameras.find(camera => key === `device:${camera.deviceId}`);
    if (deviceCamera) {
      if (live) chooseDeviceProgram(deviceCamera);
      else requestDevicePreview(deviceCamera);
      return;
    }
    const mediaSource = mediaSources.find(source => key === `media:${source.id}`);
    if (mediaSource) { if (live) chooseMediaProgram(mediaSource); else previewMediaSource(mediaSource); }
  };
  selectShortcutSourceRef.current = selectShortcutSource;

  const toggleDeviceVisibility = (deviceId: string) => {
    if (hiddenDeviceIdsRef.current.has(deviceId)) {
      const next = new Set(hiddenDeviceIdsRef.current);
      next.delete(deviceId);
      hiddenDeviceIdsRef.current = next;
      setHiddenDeviceIds(next);
      return;
    }
    const nextHiddenIds = new Set(hiddenDeviceIdsRef.current).add(deviceId);
    hiddenDeviceIdsRef.current = nextHiddenIds;
    setHiddenDeviceIds(nextHiddenIds);
    const sourceId = `device:${deviceId}`;
    if (previewCameraIdRef.current === sourceId) {
      setPreviewCameraId(null);
      previewCameraIdRef.current = null;
      setPreviewCameraKey('');
      previewCameraKeyRef.current = '';
      setPreviewStatus('idle');
    }
    if (programSourceType === 'device' && localProgramDeviceId === deviceId) {
      setProgramSourceType('color');
      setLocalProgramDeviceId(null);
      setProgramCameraKey('solid-color');
      programCameraKeyRef.current = 'solid-color';
      setProgramRevision(value => value + 1);
    }
    setTilePreviewIds(previous => {
      const next = new Set(previous);
      next.delete(sourceId);
      tilePreviewIdsRef.current = next;
      return next;
    });
    setTilePreviewKeys(previous => {
      const next = new Set(previous);
      next.delete(sourceId);
      tilePreviewKeysRef.current = next;
      return next;
    });
    setPipDraft(previous => previous.filter(source => source.id !== sourceId));
    setPipSources(previous => previous.filter(source => source.id !== sourceId));
    releaseCamera(sourceId);
  };

  const toggleDeviceTilePreview = (camera: DeviceCamera) => {
    const sourceId = `device:${camera.deviceId}`;
    const stableKey = sourceId;
    if (tilePreviewIdsRef.current.has(sourceId)) {
      const nextTileIds = new Set(tilePreviewIdsRef.current);
      nextTileIds.delete(sourceId);
      tilePreviewIdsRef.current = nextTileIds;
      setTilePreviewIds(nextTileIds);
      const nextTileKeys = new Set(tilePreviewKeysRef.current);
      nextTileKeys.delete(stableKey);
      tilePreviewKeysRef.current = nextTileKeys;
      setTilePreviewKeys(nextTileKeys);
      const nextHiddenKeys = new Set(hiddenTilePreviewKeysRef.current).add(stableKey);
      hiddenTilePreviewKeysRef.current = nextHiddenKeys;
      setHiddenTilePreviewKeys(nextHiddenKeys);
      const activeElsewhere = sourceId === previewCameraIdRef.current ||
        (programSourceType === 'device' && localProgramDeviceId === camera.deviceId) ||
        pipSourcesRef.current.some(source => source.id === sourceId) ||
        pipDraftRef.current.some(source => source.id === sourceId);
      if (!activeElsewhere) releaseCamera(sourceId);
      return;
    }
    const nextHiddenKeys = new Set(hiddenTilePreviewKeysRef.current);
    nextHiddenKeys.delete(stableKey);
    hiddenTilePreviewKeysRef.current = nextHiddenKeys;
    setHiddenTilePreviewKeys(nextHiddenKeys);
    const nextTileIds = new Set(tilePreviewIdsRef.current).add(sourceId);
    tilePreviewIdsRef.current = nextTileIds;
    setTilePreviewIds(nextTileIds);
    const nextTileKeys = new Set(tilePreviewKeysRef.current).add(stableKey);
    tilePreviewKeysRef.current = nextTileKeys;
    setTilePreviewKeys(nextTileKeys);
    void acquireDeviceCamera(camera.deviceId);
  };

  const [startingCamera,setStartingCamera]=useState(false);
  const refreshDeviceCamerasWithPermission = async (start=false) => {
    let permissionStream:MediaStream|undefined;
    setStartingCamera(true);
    setDeviceRefreshFeedback('');
    try {
      const quality=PERFORMANCE_PROFILES[currentPerformanceProfile()];
      if(start || needsCameraAccess || !deviceCameras.length){
        const builtIn=visibleDeviceCameras.find(c=>/integrated|built.in|front|webcam|hd camera/i.test(c.label));
        permissionStream=await navigator.mediaDevices.getUserMedia({video:{
          ...(builtIn?{deviceId:{ideal:builtIn.deviceId}}:{facingMode:{ideal:'user'}}),
          width:{ideal:quality.width},height:{ideal:quality.height},frameRate:{ideal:quality.fps}
        },audio:false});
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const refreshedCameras = devices.filter(device => device.kind === 'videoinput' && device.deviceId).map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Device camera ${index + 1}`,
      }));
      if(permissionStream){
        const t=permissionStream.getVideoTracks()[0];
        const id=t.getSettings().deviceId;
        if(id&&!refreshedCameras.some(c=>c.deviceId===id))refreshedCameras.unshift({deviceId:id,label:t.label||'PC webcam'});
      }
      setNeedsCameraAccess(!refreshedCameras.length || devices.some(d=>d.kind==="videoinput"&&!d.deviceId));
      setDeviceCameras(refreshedCameras);
      setDeviceCameraError('');
      if(start && permissionStream){
        let track=permissionStream.getVideoTracks()[0];
        const integrated=refreshedCameras.find(c=>!hiddenDeviceIdsRef.current.has(c.deviceId)&&/integrated|built.in|front|facetime/i.test(c.label));
        if(integrated && integrated.deviceId!==track.getSettings().deviceId){
          permissionStream.getTracks().forEach(t=>t.stop());
          permissionStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{deviceId:{exact:integrated.deviceId},width:{ideal:quality.width},height:{ideal:quality.height},frameRate:{ideal:quality.fps}}});
          track=permissionStream.getVideoTracks()[0];
        }
        const camera=refreshedCameras.find(c=>c.deviceId===track.getSettings().deviceId) ?? refreshedCameras.find(c=>c.label===track.label);
        if(!camera)throw Error('No camera ID returned. Check camera permissions and retry.');
        if(hiddenDeviceIdsRef.current.has(camera.deviceId))toggleDeviceVisibility(camera.deviceId);
        const id='device:'+camera.deviceId;
        hiddenTilePreviewKeysRef.current=new Set(hiddenTilePreviewKeysRef.current);
        hiddenTilePreviewKeysRef.current.delete(id);
        await acquireDeviceCamera(camera.deviceId,permissionStream);
        permissionStream=undefined;
        if(!cameraStreamsRef.current[id]?.active)throw Error("Camera did not start. Select the camera tile to retry.");
        requestDevicePreview(camera);
        if(!tilePreviewIdsRef.current.has(id))toggleDeviceTilePreview(camera);
        setPreviewStatus('connected');
        setDeviceRefreshFeedback(camera.label+' in preview');
        return;
      }
      setDeviceRefreshFeedback(`Refreshed · ${refreshedCameras.length} camera${refreshedCameras.length === 1 ? '' : 's'} found`);
    } catch (error) {
      setDeviceCameraError(cameraProblem(error));
    } finally {
      permissionStream?.getTracks().forEach(t=>t.stop());
      setStartingCamera(false);
    }
  };

  useEffect(() => {
    if (deviceCameras.length === 0) return;
    if (programSourceType === 'device' && localProgramDeviceId && deviceCameras.some(camera => camera.deviceId === localProgramDeviceId)) {
      void acquireDeviceCamera(localProgramDeviceId);
    }
    const previewDeviceId = previewCameraKeyRef.current.startsWith('device:')
      ? previewCameraKeyRef.current.slice('device:'.length)
      : '';
    if (previewDeviceId && deviceCameras.some(camera => camera.deviceId === previewDeviceId)) {
      const sourceId = `device:${previewDeviceId}`;
      setPreviewCameraId(sourceId);
      previewCameraIdRef.current = sourceId;
      setPreviewStatus(cameraStreamsRef.current[sourceId]?.active?'connected':'connecting');
      void acquireDeviceCamera(previewDeviceId);
    }
    const defaultPreviewCameras = deviceCameras.filter(camera =>
      tilePreviewKeysRef.current.has(`device:${camera.deviceId}`) && !hiddenTilePreviewKeysRef.current.has(`device:${camera.deviceId}`),
    );
    if (defaultPreviewCameras.length > 0) {
      const nextTileIds = new Set(tilePreviewIdsRef.current);
      const nextTileKeys = new Set(tilePreviewKeysRef.current);
      defaultPreviewCameras.forEach(camera => {
        nextTileIds.add(`device:${camera.deviceId}`);
        nextTileKeys.add(`device:${camera.deviceId}`);
        void acquireDeviceCamera(camera.deviceId);
      });
      tilePreviewIdsRef.current = nextTileIds;
      tilePreviewKeysRef.current = nextTileKeys;
      setTilePreviewIds(nextTileIds);
      setTilePreviewKeys(nextTileKeys);
    }
  }, [deviceCameras, programSourceType, localProgramDeviceId, hiddenTilePreviewKeys, acquireDeviceCamera]);

  const toggleTilePreview = (camera: RemoteCamera) => {
    if (tilePreviewIdsRef.current.has(camera.id)) {
      setTilePreviewIds(previous => {
        const next = new Set(previous);
        next.delete(camera.id);
        tilePreviewIdsRef.current = next;
        return next;
      });
      setTilePreviewKeys(previous => {
        const next = new Set(previous);
        next.delete(camera.cameraKey);
        tilePreviewKeysRef.current = next;
        return next;
      });
      const nextHiddenKeys = new Set(hiddenTilePreviewKeysRef.current).add(camera.cameraKey);
      hiddenTilePreviewKeysRef.current = nextHiddenKeys;
      setHiddenTilePreviewKeys(nextHiddenKeys);
      const activeElsewhere = camera.id === previewCameraIdRef.current ||
        camera.id === programIdRef.current ||
        pipSourcesRef.current.some(source => source.sourceType === 'remote' && source.cameraId === camera.id) ||
        pipDraftRef.current.some(source => source.sourceType === 'remote' && source.cameraId === camera.id);
      if (!activeElsewhere) {
        releaseCamera(camera.id);
      }
      return;
    }
    const nextHiddenKeys = new Set(hiddenTilePreviewKeysRef.current);
    nextHiddenKeys.delete(camera.cameraKey);
    hiddenTilePreviewKeysRef.current = nextHiddenKeys;
    setHiddenTilePreviewKeys(nextHiddenKeys);

    setTilePreviewIds(previous => {
      const next = new Set(previous).add(camera.id);
      tilePreviewIdsRef.current = next;
      return next;
    });
    setTilePreviewKeys(previous => {
      const next = new Set(previous).add(camera.cameraKey);
      tilePreviewKeysRef.current = next;
      return next;
    });
    connectCamera(camera, 'preview');
  };

  useEffect(() => {
    if (!active) return;
    const handleCameraShortcut = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) return;
      if (!/^[1-9]$/.test(event.key)) return;
      event.preventDefault();
      const previousDigit = pendingShortcutRef.current;
      if (shortcutTimerRef.current !== null) window.clearTimeout(shortcutTimerRef.current);
      if (previousDigit) {
        pendingShortcutRef.current = '';
        shortcutTimerRef.current = null;
        const liveIndex = previousDigit === event.key ? Number(event.key) - 1 : -1;
        if (liveIndex >= 0) selectShortcutSourceRef.current(liveIndex, true);
        else selectShortcutSourceRef.current(Number(event.key) - 1, false);
        return;
      }
      pendingShortcutRef.current = event.key;
      shortcutTimerRef.current = window.setTimeout(() => {
        const digit = pendingShortcutRef.current;
        pendingShortcutRef.current = '';
        shortcutTimerRef.current = null;
        if (digit) selectShortcutSourceRef.current(Number(digit) - 1, false);
      }, 320);
    };
    window.addEventListener('keydown', handleCameraShortcut);
    return () => {
      window.removeEventListener('keydown', handleCameraShortcut);
      if (shortcutTimerRef.current !== null) window.clearTimeout(shortcutTimerRef.current);
      pendingShortcutRef.current = '';
    };
  }, [active]);

  const renameCamera = (camera: RemoteCamera) => {
    const label = labelDraft.trim();
    if (label) {
      savedLabelsRef.current[camera.cameraKey] = label;
      setCameras(previous => previous.map(item => item.id === camera.id ? { ...item, label } : item));
    }
    setRenamingId('');
  };

  const cameraTransform = (sourceKey: string): CameraTransform => cameraTransforms[sourceKey] || { rotation: 0, flipX: false, flipY: false };
  const updateCameraTransform = (sourceKey: string, patch: Partial<CameraTransform>) => {
    setCameraTransforms(previous => ({ ...previous, [sourceKey]: { ...cameraTransform(sourceKey), ...patch } }));
  };
  const rotateCamera = (sourceKey: string, direction: -1 | 1) => {
    const current = cameraTransform(sourceKey);
    updateCameraTransform(sourceKey, { rotation: ((current.rotation + direction * 90 + 360) % 360) as CameraTransform['rotation'] });
  };
  const transformStyle = (sourceKey: string): React.CSSProperties => {
    const transform = cameraTransform(sourceKey);
    return { transform: `scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1}) rotate(${transform.rotation}deg) scale(${cameraDigitalZoom[sourceKey] || 1})` };
  };
  const previewTransitionStyle = transitionNames[transition] ? { animation: `${transitionNames[transition]} 420ms ease both` } : undefined;

  const CameraTransformControls = ({ sourceKey }: { sourceKey: string }) => {
    const transform = cameraTransform(sourceKey);
    return <div className="absolute right-1 top-1 z-10 flex items-center gap-0.5 border border-slate-600 bg-slate-950/90 p-0.5 shadow-lg">
      <button type="button" title="Rotate left" aria-label="Rotate camera left" onClick={event => { event.stopPropagation(); rotateCamera(sourceKey, -1); }} className="grid h-7 w-7 place-items-center text-slate-200 hover:bg-slate-800"><RotateCcw size={13} /></button>
      <button type="button" title="Rotate right" aria-label="Rotate camera right" onClick={event => { event.stopPropagation(); rotateCamera(sourceKey, 1); }} className="grid h-7 w-7 place-items-center text-slate-200 hover:bg-slate-800"><RotateCw size={13} /></button>
      <button type="button" title="Flip left/right" aria-label="Flip camera left and right" onClick={event => { event.stopPropagation(); updateCameraTransform(sourceKey, { flipX: !transform.flipX }); }} className={`grid h-7 w-7 place-items-center ${transform.flipX ? 'bg-cyan-800 text-white' : 'text-slate-200 hover:bg-slate-800'}`}><FlipHorizontal size={13} /></button>
      <button type="button" title="Flip up/down" aria-label="Flip camera up and down" onClick={event => { event.stopPropagation(); updateCameraTransform(sourceKey, { flipY: !transform.flipY }); }} className={`grid h-7 w-7 place-items-center ${transform.flipY ? 'bg-cyan-800 text-white' : 'text-slate-200 hover:bg-slate-800'}`}><FlipVertical size={13} /></button>
    </div>;
  };

  const sendCameraMessage = (camera: RemoteCamera) => {
    const text = messageDraft.trim();
    if (!text) return;
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setCameraMessages(previous => ({ ...previous, [camera.id]: { id, text, status: 'Sent' } }));
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-message', id, text });
    setMessageDraft('');
  };

  const selectPhoneCamera = (camera: RemoteCamera, cameraId: string) => {
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-select', cameraId });
  };
  const setPhoneCameraZoom = (camera: RemoteCamera, zoom: number) => {
    if (Number.isFinite(zoom)) window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-zoom', zoom });
  };

  const chatCamera = cameras.find(camera => camera.id === messageCameraId);

  const previewStream = previewCameraId ? cameraStreams[previewCameraId] : null;
  const previewFrame = previewCameraId ? cameraFrames[previewCameraId] : '';
  const previewMedia = previewCameraId?.startsWith('media:') ? mediaSources.find(source => `media:${source.id}` === previewCameraId) : undefined;
  const previewMediaItem = previewMedia?.items[previewMedia.activeIndex];
  const programStreamId = programSourceType === 'device' && localProgramDeviceId ? `device:${localProgramDeviceId}` : programId;
  const programStream = programStreamId ? cameraStreams[programStreamId] : null;
  const programFrame = programId ? cameraFrames[programId] : '';
  const programMedia = mediaSources.find(source => source.id === programMediaId);
  const programMediaItem = programMedia?.items[programMedia.activeIndex];
  const previewLabel = previewCameraId?.startsWith('device:')
    ? deviceCameras.find(camera => `device:${camera.deviceId}` === previewCameraId)?.label
    : previewCameraId === 'solid-color' ? (solidColor==='transparent'?'Transparent':'Solid color '+opacityOf(solidColor)+'%')
    : previewMedia?.name || cameras.find(camera => camera.id === previewCameraId)?.label;
  const programLabel = programSourceType === 'device'
    ? deviceCameras.find(camera => camera.deviceId === localProgramDeviceId)?.label
    : programSourceType === 'color' ? (programSolidColor==='transparent'?'Transparent':'Solid color '+opacityOf(programSolidColor)+'%')
    : programSourceType === 'image' || programSourceType === 'video' || programSourceType === 'network'
      ? mediaSources.find(source => source.id === programMediaId)?.name
      : cameras.find(camera => camera.id === programId)?.label;
  const previewIsSolidColor = previewCameraId === 'solid-color';
  const previewYoutube=previewMediaItem&&parseYouTubeSource(previewMediaItem.src);
  const programYoutube=programMediaItem&&programSourceType==='video'&&parseYouTubeSource(programMediaItem.src);
  const previewPhone=cameras.find(camera=>camera.id===previewCameraId);
  const programPhone=cameras.find(camera=>camera.id===programId);
  const showOverlayEditor=()=>{
    setOverlayMode(true);
    if(previewCameraId && !previewIsSolidColor)return;
    const current=programSourceType==='device' && localProgramDeviceId ? 'device:'+localProgramDeviceId :
      programId?'remote:'+programId:programMediaId?'media:'+programMediaId:lastInput.current;
    if(previewIsSolidColor) {
      setPreviewCameraId(null);
      previewCameraIdRef.current=null;
      setPreviewStatus('idle');
    }
    if(current)selectShortcutSource(orderedSourceKeys.indexOf(current),false);
  };
  const editBackground=(rgb:string,amount:number)=>{
    setBackgroundRgb(rgb);
    setSolidColor(withOpacity(rgb,amount));
    if(!previewIsSolidColor || overlayMode)chooseSolidColor(false);
  };
  const amount=overlayMode?overlayOpacity:opacityOf(solidColor);
  const swatch=overlayMode?overlayColor:backgroundRgb;
  const colorLive=programSourceType==='color' && programSolidColor===solidColor && (opacityOf(solidColor)===100 || textOnly===programTextOnly);
  const pipPending = JSON.stringify(pipDraft) !== JSON.stringify(pipSources);
  const readyToTake=!previewCameraId ? pipPending : Boolean(previewCameraId&&(previewIsSolidColor||previewMedia||previewStream||previewFrame))&&(!previewYoutube||Boolean(previewYouTubeStatusRef.current?.sourceId===previewMedia?.id&&previewYouTubeStatusRef.current?.url===previewMediaItem?.src&&previewYouTubeStatus?.ready));
  const takePreviewLive=()=>{
    if(!readyToTake)return;
    commitPipDraft();
    if(!previewCameraId)return;
    // A tint-only take must not restart the source or reconnect the camera.
    if(!previewIsSolidColor && (draftTint!==programTint || textOnly!==programTextOnly) && (
      (previewPhone && previewPhone.id===programId) ||
      (programSourceType==='device' && previewCameraId==='device:'+localProgramDeviceId) ||
      (previewMedia && previewMedia.id===programMediaId)
    )){setProgramTint(draftTint); setProgramTextOnly(textOnly);return;}
    if(previewIsSolidColor)chooseSolidColor(true);
    else if(previewMedia)chooseMediaProgram(previewMedia);
    else if(previewPhone)chooseProgram(previewPhone);
    else {const device=deviceCameras.find(c=>`device:${c.deviceId}`===previewCameraId);if(device)chooseDeviceProgram(device);}
  };
  const fade=useManualFade(readyToTake,takePreviewLive);
  const deck:MixerDeck={
    sources:orderedSourceKeys.map(id=>({id,name:id==='solid-color'?'Solid color':
      cameras.find(c=>'remote:'+c.id===id)?.label || visibleDeviceCameras.find(c=>'device:'+c.deviceId===id)?.label ||
      mediaSources.find(m=>'media:'+m.id===id)?.name || 'Input'})),
    preview:previewLabel||'No preview',program:programLabel||'No source',ready:readyToTake,
    transitions:TRANSITIONS,transition,muted:audioMuted,youtube:!!previewYoutube,
    tint:overlayMode?overlayOpacity:0,textOnly,duration:previewYouTubeStatus?.duration||0,
    position:Math.floor(previewYouTubeStatus?.time||0)
  };
  const deckKey=JSON.stringify(deck);
  useEffect(()=>{window.electronAPI?.remotePublish?.({mixerDeck:JSON.parse(deckKey)});},[deckKey]);
  const remoteMix=useRef<(cmd:import('../types').RemoteCommand)=>void>(()=>{});
  remoteMix.current=({action,id,value})=>{
    if(action==='preview' && id && orderedSourceKeys.includes(id))selectShortcutSource(orderedSourceKeys.indexOf(id),false);
    if(action==='take')takePreviewLive();
    if(action==='fade' && typeof value==='number')fade(value);
    if(action==='transition' && id && TRANSITIONS.some(t=>t===id))setTransition(id);
    if(action==='mute'){if(audioMuted)voicePlayer.current?.enable();else voicePlayer.current?.mute();setAudioMuted(!audioMuted);}
    if(action==='visibility')setTextOnly(id==='text');
    if(action==='tint' && typeof value==='number' && value>=0 && value<=100){
      setOverlayMode(true);setOverlayOpacity(value);
    }
    if(!previewYoutube || !previewMedia || !previewMediaItem)return;
    if(action==='seek' && typeof value==='number' && value>=0 && value<=deck.duration){
      previewSeekRef.current={sourceId:previewMedia.id,url:previewMediaItem.src,time:value,at:Date.now()};
      previewYouTubeControl.current?.send({action:'seek',time:value});
    }
    if(action==='play'||action==='pause')previewYouTubeControl.current?.send({action});
  };
  useEffect(()=>window.electronAPI?.onRemoteCommand?.(cmd=>{
    if(cmd.scope==='mixer')remoteMix.current(cmd);
  }),[]);
  const recordProgramYouTube=(status:YouTubeStatus)=>{
    setProgramYouTubeStatus(status);
    if(!programMedia||!programMediaItem||!status.ready||![0,1,2].includes(status.state))return;
    const previous=youtubePlaybackRef.current;
    const now=Date.now();
    const playing=status.state===1;
    if(!matchesYouTubeCue(previous,programMedia.id,programMediaItem.src)||previous?.playing!==playing||previous?.index!==status.index||Math.abs(cueTime(previous,now)-status.time)>1.5||now-(previous?.at||0)>4000){
      const next={sourceId:programMedia.id,url:programMediaItem.src,time:status.time,duration:status.duration,index:status.index,playing,at:now};
      updateYoutubePlayback(next);
      const matching=pipSources.filter(pip=>pip.mediaId===programMedia.id);
      if(matching.length)setPipYoutubePlayback(previous=>({...previous,...Object.fromEntries(matching.map(pip=>[pip.id,next]))}));
    }
  };
  const inlinePhoneControls=(camera:RemoteCamera)=>camera.control?<PhoneLensControls compact control={camera.control} label={camera.label} onFacing={facing=>selectPhoneCamera(camera,facing)} onDevice={id=>selectPhoneCamera(camera,'device:'+id)} onZoom={zoom=>setPhoneCameraZoom(camera,zoom)}/>:null;

  const renderDraftPip = (source: PipSource, live = false) => {
    if (source.sourceType === 'color') return <div className="absolute inset-0" style={{ backgroundColor: source.color || solidColor }} />;
    if (source.sourceType === 'image' || source.sourceType === 'video') {
      const mediaSource = mediaSources.find(item => item.id === source.mediaId);
      const mediaItem = mediaSource?.items[mediaSource.activeIndex];
      if (!mediaSource || !mediaItem) return <div className="absolute inset-0 bg-slate-950" />;
      if (source.sourceType === 'image') return <img src={mediaItem.src} alt={mediaSource.name} className="absolute inset-0 h-full w-full object-cover" />;
      if(parseYouTubeSource(mediaItem.src)){
        const url=mediaItem.src;
        const mainLive=programSourceType==='video'&&programMediaId===mediaSource.id;
        const pipLive=pipSources.some(pip=>pip.id===source.id);
        const follows=mainLive||(!live&&pipLive);
        const mainCue=mainLive&&matchesYouTubeCue(youtubePlayback,mediaSource.id,url)?youtubePlayback:null;
        const pipCue=matchesYouTubeCue(pipYoutubePlayback[source.id],mediaSource.id,url)?pipYoutubePlayback[source.id]:null;
        const preview=previewYouTubeStatusRef.current;
        const initialPreview=(!live&&!follows&&preview?.sourceId===mediaSource.id&&preview.url===url&&preview.status.ready)?createYouTubeCue(mediaSource.id,url,preview.status):null;
        return <YouTubePipPlayer source={mediaSource} url={url} mode={follows?'output':'program'} muted={!live||follows||mediaSource.muted} cue={mainCue||pipCue||initialPreview} onStatus={status=>{
          if(!live){draftYouTubeRef.current[source.id]={url,status};return;}
          if(follows)return;
          setPipYoutubePlayback(previous=>{
            const next=updatePipCue(previous[source.id],mediaSource.id,url,status);
            return !next||next===previous[source.id]?previous:{...previous,[source.id]:next};
          });
        }}/>;
      }
      return <MediaSourceVideo source={mediaSource} mutedOverride className="absolute inset-0 h-full w-full" />;
    }
    const streamId = source.sourceType === 'device' ? `device:${source.deviceId}` : source.cameraId;
    const stream = streamId ? cameraStreams[streamId] : null;
    const frame = streamId ? cameraFrames[streamId] : '';
    if (stream) return <video ref={element => { if (element && element.srcObject !== stream) element.srcObject = stream; }} autoPlay muted playsInline style={transformStyle(source.transformKey || source.id)} className="absolute inset-0 h-full w-full object-cover" />;
    if (frame) return <img src={frame} alt="PiP preview" style={transformStyle(source.transformKey || source.id)} className="absolute inset-0 h-full w-full object-cover" />;
    return <div className="absolute inset-0 grid place-items-center bg-slate-950 text-[10px] text-slate-500"><Camera size={15} /></div>;
  };

  return (
    <>
    <main className="mix-page h-full min-h-0 overflow-y-auto">
      <ScheduledVideoScheduler
        sources={mediaSources.filter((source): source is MediaSource & { type: 'video' } => source.type === 'video')}
        targetLabel={scheduledVideoTargetLabel}
        targetError={scheduledVideoTargetError}
        onStart={onStartScheduledVideo}
        onStop={onStopScheduledVideo}
        isOpen={scheduleDialogOpen}
        initialSelection={scheduleSelection}
        onClose={() => setScheduleDialogOpen(false)}
        onOpen={() => setScheduleDialogOpen(true)}
        onOpenDisplaySettings={() => {
          setScheduleDialogOpen(false);
          onOpenDisplaySettings();
        }}
      />
      <div className="mix-wrap">
        <header className="mix-toolbar"><h2><MonitorUp size={19}/>Video mixer</h2><MixerSpeechControls/>
              <button type="button" onClick={()=>setSceneOpen(true)} className="min-h-9 rounded border border-slate-600 bg-slate-900 px-3 text-xs font-bold text-white"><Layers size={15}/>Scenes ({scenes.length})</button>
          <button type="button" onClick={()=>setTickerOpen(true)} className={'inline-flex min-h-9 items-center justify-center rounded border px-3 text-xs font-bold '+(liveTicker?'border-emerald-400 bg-emerald-950 text-emerald-200':'border-slate-600 bg-slate-900 text-white')}><MessageSquare size={15}/>{liveTicker?'Overlays / ON AIR':'Sermon & ticker'}</button>
              <button type="button" onClick={onOpenDisplaySettings} aria-label="Open display settings" className="inline-flex min-h-9 items-center justify-center gap-2 border border-cyan-700 bg-cyan-950/60 px-3 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-900"><Settings2 size={15} />Display settings</button>
              <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex min-h-9 items-center justify-center gap-2 border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 transition hover:border-cyan-700 hover:bg-slate-800"><Settings2 size={15} />Connection settings</button>
              <div className="flex justify-center"><HelpShortcut section="cameras" label="Display and background help" /></div>
</header>
{Object.values(unreadCameraMessages).some(Boolean) && <div role="status" className="mg-unread-camera rounded border p-2 text-center text-xs font-bold"><button type="button" onClick={()=>{const key=Object.keys(unreadCameraMessages).find(id=>unreadCameraMessages[id]);if(key){setMessageCameraId(key);setMessageDraft("");setUnreadCameraMessages(old=>({...old,[key]:false}))}}}>New camera message / Open chat</button></div>}
        <div className="mix-deck">
          <section className="mix-screen mix-preview"><header><strong>Preview</strong><span className="truncate">{previewLabel || 'Select a source'}</span>{!previewIsSolidColor && previewCameraId && overlayMode && <small>{suppressTint?"Tint standby":"Tint"} {amount}%</small>}{pipPending && <small>PiP pending</small>}</header>
              <div className="mg-monitor relative aspect-video overflow-hidden bg-black">
                {previewIsSolidColor && <ColorPreview color={solidColor}/>}
                {previewMedia?.type === 'image' && previewMediaItem && <img src={previewMediaItem.src} alt={previewMedia.name} className={`absolute inset-0 h-full w-full ${previewMedia.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: previewMedia.fit === 'boxed' ? 'contain' : previewMedia.fit, backgroundColor: previewMedia.fit === 'boxed' ? '#000' : undefined, ...transformStyle(previewMedia.id) }} />}
                {(previewMedia?.type === 'video' || previewMedia?.type === 'network') && <MediaSourceVideo source={previewMedia} youtubeMode="preview" mutedOverride youtubeControl={previewYouTubeControl} onYouTubeStatus={status=>{if(!previewMediaItem)return;const pending=previewSeekRef.current;if(pending?.sourceId===previewMedia.id&&pending.url===previewMediaItem.src){if(Date.now()-pending.at>2500||Math.abs(pending.time-status.time)<1)previewSeekRef.current=null;else status={...status,time:pending.time};}previewYouTubeStatusRef.current={sourceId:previewMedia.id,url:previewMediaItem.src,status};setPreviewYouTubeStatus(status);}} className="absolute inset-0 h-full w-full" style={transformStyle(previewMedia.id)} onAdvance={activeIndex => updateMediaSource(previewMedia.id, { activeIndex })} />}
                {(previewStream || previewFrame) && <div key={`${previewCameraId}:${transition}`} className="absolute inset-0 overflow-hidden" style={previewTransitionStyle}>
                  {previewStream ? <video ref={element => { if (element && element.srcObject !== previewStream) element.srcObject = previewStream; }} autoPlay muted playsInline style={transformStyle(previewCameraKey)} className="absolute inset-0 h-full w-full object-cover" /> : <img src={previewFrame} alt="Preview camera feed" style={transformStyle(previewCameraKey)} className="absolute inset-0 h-full w-full object-cover" />}
                </div>}
                {!previewIsSolidColor && !previewMedia && !previewStream && !previewFrame && pipDraft.length === 0 && <div className="mix-empty absolute inset-0 grid place-items-center text-center text-sm text-slate-500"><div><Camera className="mx-auto mb-2 h-7 w-7" />{previewStatus === 'connecting' ? 'Connecting to camera...' : previewStatus === 'failed' ? 'Connection lost. Click the source to retry.' : 'Choose a source below to preview it'}</div></div>}
                {!previewIsSolidColor && previewCameraId && <InputTint color={draftTint}/>}
                <div ref={previewCanvasRef} className="pointer-events-none absolute inset-0 touch-none" onPointerMove={dragPip} onPointerUp={finishPipDrag} onPointerCancel={finishPipDrag} onLostPointerCapture={finishPipDrag} style={{ touchAction: 'none' }}>
                  {pipDraft.map(source => <div key={source.id} onPointerDown={event => startPipDrag(event, source, 'move')} className={`pointer-events-auto absolute cursor-move touch-none overflow-hidden border-2 ${draggingPipId === source.id ? 'border-amber-300 ring-2 ring-amber-300/50' : 'border-white/80'} bg-black shadow-xl`} style={{ left: `${source.x}%`, top: `${source.y}%`, width: `${source.width}%`, height: `${source.height}%`, touchAction: 'none' }} title="Drag to reposition PiP">
                    <div className="pointer-events-none absolute inset-0 select-none">{renderDraftPip(source)}</div>
                    {(['nw','se'] as const).map(corner => <span key={corner}
                      data-resize-pip={corner} title="Drag to resize. Hold Shift to keep proportions."
                      onPointerDown={event => startPipDrag(event,source,corner)}
                      className={'absolute z-10 grid h-5 w-5 cursor-nwse-resize place-items-center bg-black/70 '+(corner==='nw'?'left-0 top-0':'right-0 bottom-0')}>
                      <span className={'h-3 w-3 border-cyan-300 '+(corner==='nw'?'border-l-[3px] border-t-[3px]':'border-b-[3px] border-r-[3px]')}/>
                    </span>)}
                    <button type="button" aria-label="Remove from PiP draft" title="Remove PiP source" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setPipDraft(previous => previous.filter(item => item.id !== source.id)); }} className="absolute right-0.5 top-0.5 grid h-6 w-6 place-items-center bg-black/80 text-white"><X size={13} /></button></div>)}
                </div>
                <MixerCaptions projecting={projecting} preview/>
              </div>
              {previewYoutube&&<YouTubeTransport key={previewMediaItem?.src} status={previewYouTubeStatusRef.current?.sourceId===previewMedia?.id&&previewYouTubeStatusRef.current?.url===previewMediaItem?.src?previewYouTubeStatus:null} playlist={!!previewYoutube.playlistId} onCommand={command=>{if(command.action==='seek'&&Number.isFinite(command.time)&&previewMedia&&previewMediaItem)previewSeekRef.current={sourceId:previewMedia.id,url:previewMediaItem.src,time:command.time!,at:Date.now()};previewYouTubeControl.current?.send(command);}}/>}
              {previewPhone&&<div className="mt-1.5">{inlinePhoneControls(previewPhone)}</div>}
          </section>
          <div className="mix-switch">
                <label className="flex items-center gap-1 text-[10px] text-slate-400">Transition<select aria-label="Take live transition" value={transition} onChange={event => setTransition(event.target.value)} className="h-7 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white">{TRANSITIONS.map(item => <option key={item} value={item}>{item.replace('-', ' ')}</option>)}</select></label>
              <button type="button" disabled={!readyToTake} onClick={takePreviewLive} title="Send the current Preview to Program" className="mix-take inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-emerald-400 bg-emerald-700 px-4 text-sm font-bold text-white shadow-lg hover:bg-emerald-600 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-800 disabled:text-slate-500"><Radio size={17}/>Take live</button>
                <TakeFader transition={transition} ready={readyToTake} move={fade}/>
                <label className="flex items-center gap-1 text-[10px] text-slate-400">PiP layout<select value={pipTemplate} onChange={event => updatePipTemplate(event.target.value as PipTemplate)} className="h-7 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white"><option value="single">Single</option><option value="duo">Duo</option><option value="trio">Trio</option><option value="quad">Quad</option><option value="free">Free (up to 4)</option></select></label>
            <label title="Choose Lite on slower computers">Camera quality<select aria-label="Camera quality" value={profile} onChange={event=>setProfile(event.target.value as PerformanceProfile)} className="min-w-0 rounded bg-slate-950 p-1 text-xs text-white">{Object.entries(PERFORMANCE_LABELS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
</div>
          <section className="mix-screen mix-program"><header><strong>Program</strong><span className="truncate">{programLabel || 'No source'}</span>{programSourceType!=='color' && programTint!=='transparent' && <small>Tint {opacityOf(programTint)}%</small>}{pipSources.length>0 && <small>{pipSources.length} PiP</small>}              <button type="button" title={audioMuted ? 'Unmute program audio' : 'Mute program audio'} aria-label={audioMuted ? 'Unmute program audio' : 'Mute program audio'} onClick={() => {if(audioMuted)voicePlayer.current?.enable();else voicePlayer.current?.mute();setAudioMuted(value=>!value);}} className="grid h-8 w-8 place-items-center border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-cyan-700 hover:text-white">{audioMuted ? <MicOff size={14} /> : <Mic size={14} />}</button></header>
              <div className="mg-monitor relative aspect-video overflow-hidden bg-black">
                <ReadyTransition manualProgram youtube={!!programYoutube} sourceKey={`${programSourceType}:${programRevision}:${programMediaItem?.src || ''}:${programSourceType === 'color' ? programSolidColor : ''}`} animationName={transitionNames[liveTransition]} pendingLabel="Waiting for input…" available={programSourceType === 'color' || Boolean(programMediaItem || programStream || programFrame)}>
                {programYoutube && programMedia && programMediaItem ? <MediaSourceVideo key={programRevision+':'+programMediaItem.src} source={programMedia} youtubeControl={programYouTubeControl} youtubeCue={matchesYouTubeCue(youtubePlayback,programMedia.id,programMediaItem.src)?youtubePlayback:null} onYouTubeStatus={recordProgramYouTube} className="absolute inset-0 h-full w-full"/> : <>
                {programSourceType === 'color' && <ColorPreview color={suppressTint && opacityOf(programSolidColor)<100?"transparent":programSolidColor}/>}
                {programSourceType === 'image' && programMediaItem && <img src={programMediaItem.src} alt={programMedia?.name || 'Program image'} className={`absolute inset-0 h-full w-full ${programMedia?.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: programMedia?.fit === 'boxed' ? 'contain' : programMedia?.fit, backgroundColor: programMedia?.fit === 'boxed' ? '#000' : undefined, ...(programMedia ? transformStyle(programMedia.id) : {}) }} />}
                {(programSourceType === 'video' || programSourceType === 'network') && programMedia && <MediaSourceVideo source={programMedia} mutedOverride className="absolute inset-0 h-full w-full" style={transformStyle(programMedia.id)} onAdvance={activeIndex => updateMediaSource(programMedia.id, { activeIndex })} />}
                {programStream && <video ref={element => { if (element && element.srcObject !== programStream) element.srcObject = programStream; }} autoPlay muted playsInline style={transformStyle(programCameraKey)} className="h-full w-full object-cover" />}
                {!programStream && programFrame && <img src={programFrame} alt="Program camera feed" style={transformStyle(programCameraKey)} className="h-full w-full object-cover" />}
                {(programSourceType === 'remote' || programSourceType === 'device') && !programStream && !programFrame && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500"><div><Camera className="mx-auto mb-2 h-7 w-7" />Choose Take live to send a camera to your displays.</div></div>}
                {(programSourceType === 'image' || programSourceType === 'video' || programSourceType === 'network') && !programMedia && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500">Selected media is unavailable.</div>}
                </>}
                </ReadyTransition>
                {programSourceType!=='color' && <InputTint color={suppressTint?"transparent":programTint}/>}
                {pipSources.map(source => <div key={source.id} className="absolute overflow-hidden border-2 border-white/80 bg-black shadow-xl" style={{ left: `${source.x}%`, top: `${source.y}%`, width: `${source.width}%`, height: `${source.height}%`, zIndex: 5 }}>{renderDraftPip(source,true)}</div>)}

                <MixerCaptions projecting={projecting} ticker={liveTicker||undefined}/>
                {programStream && <audio ref={element => { if (element && element.srcObject !== programStream) element.srcObject = programStream; }} autoPlay muted={audioMuted} />}
              </div>
              {programYoutube&&programMedia&&<YouTubeTransport key={programRevision+':'+programMediaItem?.src} status={programYouTubeStatus} playlist={!!programYoutube.playlistId} muted={programMedia.muted} volume={programMedia.volume} onMute={()=>updateMediaSource(programMedia.id,{muted:!programMedia.muted})} onVolume={volume=>updateMediaSource(programMedia.id,{volume})} onCommand={command=>{programYouTubeControl.current?.send(command);const previous=youtubePlaybackRef.current;if(previous&&['seek','play','pause'].includes(command.action)){const now=Date.now();updateYoutubePlayback({...previous,at:now,time:command.action==='seek'&&Number.isFinite(command.time)?command.time!:cueTime(previous,now),playing:command.action==='pause'?false:command.action==='play'?true:previous.playing});}}}/>}
              {programPhone&&<div className="mt-1.5">{inlinePhoneControls(programPhone)}</div>}
{programCameraStreamId && <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-300"><span>Input: {programCameraStream?.getVideoTracks()[0]?.getSettings().width || '—'} × {programCameraStream?.getVideoTracks()[0]?.getSettings().height || '—'}</span>{Object.entries(outputQuality).filter(([id,entry])=>id.startsWith(programCameraStreamId+':') && Date.now()-entry.at<6000).map(([id,entry])=><span key={id} className="text-emerald-300">Output: {entry.width} × {entry.height}{entry.fps>0 ? ` · ${Math.round(entry.fps)} fps`:''}</span>)}{!Object.entries(outputQuality).some(([id,entry])=>id.startsWith(programCameraStreamId+':')&&Date.now()-entry.at<6000) && <span className="text-amber-300">{programFrame&&!programStream?'Network fallback · reduced quality':'Waiting for live output quality report'}</span>}</div>}
</section></div>
{pipDraft.length>0 && <div className="mix-pip"><Layers size={15}/>
                {pipDraft.length>0 && <span className="text-xs text-slate-300">Drag corners to resize. Shift locks proportions.</span>}
                {pipDraft.length>0&&<label className="flex items-center gap-1 text-xs">PiP size<select className="rounded bg-slate-900 border border-slate-700 text-white" defaultValue="" onChange={e=>{const size=Number(e.target.value);if(size)setPipDraft(prev=>prev.map(p=>({...p,width:size,height:size,x:Math.min(p.x,100-size),y:Math.min(p.y,100-size)})));e.target.value='';}}><option value="">Resize all</option><option value="20">Small</option><option value="30">Medium</option><option value="45">Large</option></select></label>}
                {pipDraft.length > 0 && <button type="button" onClick={() => setPipDraft([])} className="h-7 border border-red-800 bg-red-950/60 px-2 text-[10px] font-bold text-red-200">Clear PiP preview</button>}
</div>}
        <section className="mix-library"><header className="mix-sources"><h3>Sources <small>{availableSourceKeys.length}</small></h3>
              <button type="button" disabled={startingCamera} onClick={()=>void refreshDeviceCamerasWithPermission(true)} className="inline-flex h-8 items-center gap-1 rounded border border-cyan-600 bg-cyan-950 px-3 text-xs font-bold text-cyan-100 disabled:opacity-50"><Camera size={14}/>{startingCamera?"Connecting...":"Start webcam"}</button>
<button type="button" onClick={() => { setCopyStatus(''); setInviteOpen(true); }} className="inline-flex min-h-9 items-center gap-2 rounded border border-cyan-500 bg-cyan-800 px-3 text-xs font-bold text-white hover:bg-cyan-700"><QrCode size={15}/>Connect phone</button>
              <button type="button" disabled={importing} onClick={() => void addMediaSource('image')} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-white"><Palette size={12} />Add image</button>
              <button type="button" disabled={importing} onClick={() => void addMediaSource('video')} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-white"><Camera size={12} />Add video</button>
              <button type="button" onClick={() => { setNetworkCameraError(''); setNetworkCameraModalOpen(true); }} className="inline-flex h-7 items-center gap-1 border border-cyan-700 bg-cyan-950/60 px-2 text-[10px] text-cyan-100 hover:bg-cyan-900"><Camera size={12} />Add network camera</button>
              <button type="button" onClick={() => { setYoutubeUrlError(''); setYoutubeModalOpen(true); }} className="inline-flex h-7 items-center gap-1 border border-cyan-700 bg-cyan-950/60 px-2 text-[10px] text-cyan-100 hover:bg-cyan-900"><ExternalLink size={12} />Add YouTube</button>
              {virtualCameraAvailable && <button type="button" onClick={() => void toggleVirtualCamera()} disabled={virtualCameraBusy || !window.electronAPI?.virtualCameraStart} className={`inline-flex h-7 items-center gap-1 border px-2 text-[10px] transition disabled:opacity-40 ${virtualCameraRunning ? 'border-emerald-500 bg-emerald-900/50 text-emerald-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-700 hover:text-white'}`}><MonitorUp size={12} />{virtualCameraBusy ? 'Changing…' : virtualCameraRunning ? 'Virtual camera on' : 'Virtual camera off'}</button>}
              <button type="button" disabled={startingCamera} title="Refresh cameras and grant device access" aria-label="Refresh cameras" onClick={() => void refreshDeviceCamerasWithPermission()} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 transition hover:border-cyan-700 hover:text-white"><RefreshCw size={12} />Refresh</button>
</header>
          <div className="mix-feedback">
              {mixerNotice&&<span role="status" className="max-w-64 truncate text-xs text-cyan-200" title={mixerNotice}>{mixerNotice}</span>}{deviceCameraError && <span role="alert" className="max-w-sm text-xs text-amber-300" title={deviceCameraError}>{deviceCameraError}</span>}
              {deviceRefreshFeedback && <span role="status" className="text-[10px] text-emerald-300">{deviceRefreshFeedback}</span>}
            {virtualCameraError && <p role="alert" className="mt-2 text-[10px] text-amber-300">{virtualCameraError}</p>}
</div>
{mediaSources.length>0 && <div className="flex flex-wrap gap-2 items-center"><input aria-label="Search media" placeholder="Search media files" value={mediaSearch} onChange={e=>setMediaSearch(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"/><select aria-label="Filter media" value={mediaFilter} onChange={e=>setMediaFilter(e.target.value)} className="rounded border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"><option value="all">All media</option><option value="favorite">Favorites</option><option value="image">Images</option><option value="video">Videos</option><option value="network">Network feeds</option></select><button className="rounded border border-slate-700 px-3 py-2 text-xs" onClick={()=>void checkMedia()}>Check files</button>{importing&&<span className="text-xs text-cyan-200">Importing media…</span>}</div>}
          <div className="mix-cards">
              <article {...sourceCardProps('solid-color', () => overlayMode?showOverlayEditor():chooseSolidColor(false), () => overlayMode?takePreviewLive():chooseSolidColor(true))}
                draggable={false} className="color-panel border border-slate-700 bg-slate-900">
                <header draggable title="Drag to reorder this source" className="flex cursor-grab items-center gap-2 text-sm font-semibold">
                  <Palette size={15}/> Solid color
                  <small>{overlayMode ? (programTint!=='transparent' && programSourceType!=='color'?'Tint live':'') : colorLive?'Live':''}</small>
                </header>
                <div className="color-tabs">
                  <button type="button" aria-pressed={!overlayMode} onClick={()=>chooseSolidColor(false)}>Background</button>
                  <button type="button" aria-pressed={overlayMode} onClick={showOverlayEditor}>Overlay</button>
                </div>
                <div className="color-tools" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
                  <label className="color-picker">
                    <input type="color" aria-label={overlayMode?'Overlay color':'Solid camera source color'} value={swatch}
                      onChange={e=>overlayMode?setOverlayColor(e.target.value):editBackground(e.target.value,amount||100)}/>
                    {swatch.toUpperCase()}
                  </label>
                  <button type="button" onClick={()=>overlayMode?setOverlayColor('#000000'):editBackground('#000000',amount||100)}>Black</button>
                  <button type="button" aria-pressed={amount===0} onClick={()=>overlayMode?setOverlayOpacity(0):editBackground(backgroundRgb,0)}>
                    {overlayMode?'Clear':'Transparent'}
                  </button>
                </div>
                <label className="color-slider" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>
                  Opacity <output>{amount}%</output>
                  <input type="range" min="0" max="100" step="1" value={amount} aria-label={overlayMode?'Overlay opacity':'Background opacity'}
                    onChange={e=>overlayMode?setOverlayOpacity(+e.target.value):editBackground(backgroundRgb,+e.target.value)}/>
                </label>
                {(overlayMode || amount<100) && <label className="flex items-center justify-between gap-1 text-xs" onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()}>Show<select aria-label="Color visibility" className="rounded border border-slate-600 bg-slate-900 p-1 text-white" value={textOnly?"text":"always"} onChange={e=>setTextOnly(e.target.value==="text")}><option value="always">Always</option><option value="text">Bible &amp; lyrics only</option></select></label>}
                {overlayMode ? <p>{previewIsSolidColor||!previewCameraId?'Choose a camera, image or video in Preview.':'Take live applies this tint below text and PiP.'}</p> :
                  <div className="color-actions">
                    <div className="relative overflow-hidden rounded"><ColorPreview color={solidColor}/></div>
                    <button type="button" onClick={()=>addPipSource({id:'solid-color',transformKey:'solid-color',sourceType:'color',color:solidColor})} title="Add/remove solid color from PiP draft" aria-pressed={pipDraft.some(p=>p.id==='solid-color')}><Layers size={14}/></button>
                    <button type="button" onClick={()=>chooseSolidColor(true)}>{colorLive?'Live':'Take live'}</button>
                  </div>}
                {!overlayMode && amount<100 && <p>The desktop behind the output will be visible.</p>}
              </article>
              {cameras.map(camera => {
                const isPreview = previewCameraId === camera.id;
                const isProgram = programId === camera.id;
                const tilePreviewEnabled = tilePreviewIds.has(camera.id);
                const tileStream = cameraStreams[camera.id];
                const tileFrame = cameraFrames[camera.id];
                return (
                  <article key={camera.id} {...sourceCardProps(`remote:${camera.id}`, () => requestPreview(camera), () => chooseProgram(camera))} className={`min-w-0 cursor-pointer border p-1 transition-colors ${isProgram ? 'border-rose-400/70 bg-rose-500/10' : isPreview ? 'border-amber-300/70 bg-amber-400/10' : 'border-slate-800 bg-slate-900'}`}>
                    <header className="flex min-w-0 items-center gap-1.5">
                      <span title={`Source ${orderedSourceKeys.indexOf(`remote:${camera.id}`) + 1}; click to preview, double-click to take live`} className={`grid h-7 w-7 shrink-0 place-items-center text-[11px] font-bold ${isProgram ? 'bg-rose-500/20 text-rose-100' : isPreview ? 'bg-amber-400/20 text-amber-100' : 'bg-slate-800 text-white'}`}>{orderedSourceKeys.indexOf(`remote:${camera.id}`) + 1}</span>
                      {renamingId === camera.id ? (
                        <form onSubmit={event => { event.preventDefault(); renameCamera(camera); }} className="flex min-w-0 flex-1 gap-1">
                          <input autoFocus value={labelDraft} onChange={event => setLabelDraft(event.target.value)} maxLength={40} aria-label="Camera name" className="min-h-9 min-w-0 flex-1 border border-slate-700 bg-slate-950 px-2 text-sm" />
                          <button type="submit" className="min-h-9 bg-cyan-800 px-2 text-xs font-bold">Save</button>
                        </form>
                      ) : <span className="min-w-0 flex-1 truncate text-sm" title={camera.label}>{camera.label}</span>}
                      <span title={cameraAudioState[camera.id]?.enabled?(cameraAudioState[camera.id]?.muted?'Phone mic muted':'Microphone available'):'Video only'} className="shrink-0 text-slate-400">{cameraAudioState[camera.id]?.enabled&&!cameraAudioState[camera.id]?.muted?<Mic size={13}/>:<MicOff size={13}/>}</span>{isProgram && <span className="shrink-0 bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}
                      {!isProgram && isPreview && <span className="shrink-0 bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}
                    </header>
                    <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800 bg-[#071426]" title={`Click to preview ${camera.label}; double-click to take live`}>
                      {tilePreviewEnabled && tileStream && <video ref={element => { if (element && element.srcObject !== tileStream) element.srcObject = tileStream; }} autoPlay muted playsInline style={transformStyle(camera.cameraKey)} className="h-full w-full object-cover" />}
                      {tilePreviewEnabled && !tileStream && tileFrame && <img src={tileFrame} alt={`${camera.label} thumbnail`} style={transformStyle(camera.cameraKey)} className="h-full w-full object-cover" />}
                      {tilePreviewEnabled && !tileStream && tileFrame && <span className="absolute bottom-1 left-1 rounded bg-amber-950/90 px-2 py-1 text-[10px] text-amber-200">Internet relay{cameraAudioState[camera.id]?.enabled?' · voice available':' · video only'}</span>}{(!tilePreviewEnabled || (!tileStream && !tileFrame)) && <div className="absolute inset-0 grid place-items-center text-slate-400"><div className="text-center"><Camera size={20} className="mx-auto"/><span className="text-xs">{tilePreviewEnabled?'Waiting for picture…':'Preview off'}</span></div></div>}
                      {tilePreviewEnabled && <button type="button" title="Close tile preview" aria-label={`Close ${camera.label} tile preview`} onClick={() => toggleTilePreview(camera)} className="absolute right-1 top-1 grid h-7 w-7 place-items-center bg-black/75 text-white hover:bg-black"><X size={14} /></button>}
                      <CameraTransformControls sourceKey={camera.cameraKey} />
                    </div>
                    <div className="mt-1.5 grid grid-cols-6 gap-1">
                      <button type="button" title={`Rename ${camera.label}`} aria-label={`Rename ${camera.label}`} onClick={() => { setLabelDraft(camera.label); setRenamingId(camera.id); }} className="grid h-9 w-full place-items-center border border-slate-700 bg-slate-950/60 text-slate-300 transition hover:border-slate-500 hover:text-white"><Pencil size={14} /></button>
                      <button type="button" onClick={() => { const opening = messageCameraId !== camera.id; setMessageCameraId(opening ? camera.id : ''); setMessageDraft(''); if (opening) setUnreadCameraMessages(previous => ({ ...previous, [camera.id]: false })); }} className={`grid h-9 w-full place-items-center border transition ${unreadCameraMessages[camera.id] ? 'mg-unread-camera' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500 hover:text-white'}`} aria-label={unreadCameraMessages[camera.id] ? `New message from ${camera.label}; open chat` : `Chat with ${camera.label}`} title={unreadCameraMessages[camera.id] ? 'New message' : 'Chat'}><span className="relative"><MessageSquare size={14} />{unreadCameraMessages[camera.id] && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-white"/>}</span></button>
                      <button type="button" onClick={() => toggleTilePreview(camera)} aria-label={tilePreviewEnabled ? `Hide ${camera.label} tile preview` : `Show ${camera.label} tile preview`} title={tilePreviewEnabled ? 'Hide tile preview' : 'Show tile preview'} className={`grid h-9 w-full place-items-center border transition ${tilePreviewEnabled ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}>{tilePreviewEnabled ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                      <button type="button" onClick={() => addPipSource({ id: camera.id, transformKey: camera.cameraKey, sourceType: 'remote', cameraId: camera.id })} aria-label={`${pipDraft.some(source => source.id === camera.id) ? 'Remove from' : 'Add to'} PiP draft: ${camera.label}`} title={`${pipDraft.some(source => source.id === camera.id) ? 'Remove from' : 'Add to'} PiP draft`} className={`grid h-9 w-full place-items-center border transition ${pipDraft.some(source => source.id === camera.id) ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}><Layers size={14} /></button>

                      <button type="button" onClick={event => { event.stopPropagation(); chooseProgram(camera); }} title="Take source live" aria-label={`Take ${camera.label} live`} className={`col-span-2 inline-flex h-9 min-w-0 items-center justify-center gap-1 border px-2 text-xs font-bold transition ${isProgram ? 'border-rose-400/70 bg-rose-600/80 text-white' : 'border-cyan-700/70 bg-cyan-900/60 text-cyan-100 hover:border-cyan-400 hover:bg-cyan-800'}`}>{isProgram ? <Check size={14} /> : <Radio size={14} />}<span className="truncate">{isProgram ? 'Live' : 'Take live'}</span></button>
                    </div>
                    {camera.control&&<div className="mt-1.5">{inlinePhoneControls(camera)}</div>}
                  </article>
                );
              })}
              {needsCameraAccess && <article className="rounded border border-dashed border-cyan-700 bg-slate-900 p-3 text-slate-100">
                <h4 className="flex items-center gap-2 font-semibold"><Camera size={16}/>Built-in / PC webcam</h4>
                <p className="my-3 text-xs text-slate-300">Allow camera access to show available devices. This opens Preview only.</p>
                <button type="button" className="w-full rounded bg-cyan-800 p-2 text-sm font-semibold text-white" disabled={startingCamera} onClick={()=>void refreshDeviceCamerasWithPermission(true)}>Enable PC camera</button>
              </article>}
              {deviceCameras.filter(cam=>hiddenDeviceIds.has(cam.deviceId)).map(cam=><button key={cam.deviceId} className="rounded border border-dashed border-slate-600 p-3 text-xs text-slate-300" onClick={()=>toggleDeviceVisibility(cam.deviceId)}>Show hidden camera: {cam.label}</button>)}
              {visibleDeviceCameras.map(camera => {
                const sourceId = `device:${camera.deviceId}`;
                const isPreview = previewCameraId === sourceId;
                const isProgram = programSourceType === 'device' && localProgramDeviceId === camera.deviceId;
                const tilePreviewEnabled = tilePreviewIds.has(sourceId);
                const tileStream = cameraStreams[sourceId];
                return (
                  <article key={camera.deviceId} {...sourceCardProps(sourceId, () => requestDevicePreview(camera), () => chooseDeviceProgram(camera))} className={`min-w-0 cursor-pointer border p-1 transition-colors ${isProgram ? 'border-rose-400/70 bg-rose-500/10' : isPreview ? 'border-amber-300/70 bg-amber-400/10' : 'border-slate-800 bg-slate-900'}`}>
                    <header className="flex min-w-0 items-center gap-1.5">
                      <span title={`Source ${orderedSourceKeys.indexOf(sourceId) + 1}; click to preview, double-click to take live`} className={`grid h-7 w-7 shrink-0 place-items-center text-[11px] font-bold ${isProgram ? 'bg-rose-500/20 text-rose-100' : isPreview ? 'bg-amber-400/20 text-amber-100' : 'bg-slate-800 text-white'}`}>{orderedSourceKeys.indexOf(sourceId) + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm" title={camera.label}>{camera.label}</span>
                      {isProgram && <span className="shrink-0 bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}
                      {!isProgram && isPreview && <span className="shrink-0 bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}
                    </header>
                    <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800 bg-[#071426]" title={`Click to preview ${camera.label}; double-click to take live`}>
                      {tilePreviewEnabled && tileStream && <video ref={element => { if (element && element.srcObject !== tileStream) element.srcObject = tileStream; }} autoPlay muted playsInline style={transformStyle(sourceId)} className="h-full w-full object-cover" />}
                      {(!tilePreviewEnabled || !tileStream) && <div className="absolute inset-0 grid place-items-center text-slate-600"><Camera size={20} /><span className="sr-only">Tile preview off</span></div>}
                      {tilePreviewEnabled && <button type="button" title="Close tile preview" aria-label={`Close ${camera.label} tile preview`} onClick={() => toggleDeviceTilePreview(camera)} className="absolute right-1 top-1 grid h-7 w-7 place-items-center bg-black/75 text-white hover:bg-black"><X size={14} /></button>}
                      <CameraTransformControls sourceKey={sourceId} />
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1">
                      <button type="button" onClick={() => toggleDeviceTilePreview(camera)} aria-label={tilePreviewEnabled ? `Hide ${camera.label} tile preview` : `Show ${camera.label} tile preview`} title={tilePreviewEnabled ? 'Hide tile preview' : 'Show tile preview'} className={`grid h-9 w-full place-items-center border transition ${tilePreviewEnabled ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}>{tilePreviewEnabled ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                      <button type="button" onClick={() => addPipSource({ id: sourceId, transformKey: sourceId, sourceType: 'device', deviceId: camera.deviceId })} aria-label={`${pipDraft.some(source => source.id === sourceId) ? 'Remove from' : 'Add to'} PiP draft: ${camera.label}`} title={`${pipDraft.some(source => source.id === sourceId) ? 'Remove from' : 'Add to'} PiP draft`} className={`grid h-9 w-full place-items-center border transition ${pipDraft.some(source => source.id === sourceId) ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}><Layers size={14} /></button>
                      <button type="button" onClick={event => { event.stopPropagation(); chooseDeviceProgram(camera); }} title="Take source live" aria-label={`Take ${camera.label} live`} className="col-span-2 inline-flex h-9 min-w-0 items-center justify-center gap-1 border border-cyan-700/70 bg-cyan-900/60 px-2 text-xs font-bold text-cyan-100 transition hover:border-cyan-400 hover:bg-cyan-800">{isProgram ? <Check size={14} /> : <Radio size={14} />}{isProgram ? 'Live' : 'Take live'}</button>
                    </div>
                  </article>
                );
              })}
              {mediaSources.filter(source=>(!mediaSearch||[source.name,...source.items.map(i=>i.name)].join(" ").toLowerCase().includes(mediaSearch.toLowerCase()))&&(mediaFilter==="all"||mediaFilter==="favorite"&&favorites.includes(source.id)||mediaFilter===source.type)).map(source => {
                const sourceKey = `media:${source.id}`;
                const isPreview = previewCameraId === sourceKey;
                const isProgram = programMediaId === source.id;
                const isPipLive=pipSources.some(pip=>pip.mediaId===source.id);
                const currentItem = source.items[source.activeIndex];
                return <article key={source.id} {...sourceCardProps(sourceKey, () => previewMediaSource(source), () => chooseMediaProgram(source))} className={`min-w-0 cursor-pointer border p-1 transition-colors ${isProgram || isPipLive ? 'border-rose-400/70 bg-rose-500/10' : isPreview ? 'border-amber-300/70 bg-amber-400/10' : 'border-slate-800 bg-slate-900'}`}>
                  <header className="flex min-w-0 items-center gap-1.5"><span className="grid h-7 w-7 shrink-0 place-items-center bg-slate-800 text-[11px] font-bold text-white">{orderedSourceKeys.indexOf(sourceKey) + 1}</span><span className="min-w-0 flex-1 truncate text-sm" title={source.name}>{source.name}</span>{source.items.some(item=>missingMedia.includes(item.src))&&<span title="Missing file" className="text-amber-300 text-xs">!</span>}<button aria-label={favorites.includes(source.id)?"Remove favorite":"Favorite media"} className="px-1 text-amber-300" onClick={event=>{event.stopPropagation();toggleFavorite(source.id);}}>{favorites.includes(source.id)?"★":"☆"}</button>{isProgram && <span className="bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}{isPipLive&&!isProgram&&<span className="shrink-0 bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">PiP live</span>}{isPreview && <span className="bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}<button type="button" title={`Remove ${source.name}`} aria-label={`Remove ${source.name}`} onClick={() => removeMediaSource(source.id)} className="grid h-7 w-7 place-items-center text-slate-400 hover:bg-red-950 hover:text-white"><X size={14} /></button></header>
                  <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800 bg-black" title="Click to preview; double-click to take live">
                    {source.type === 'image' && currentItem && <img src={currentItem.src} alt={source.name} className={`h-full w-full ${source.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: source.fit === 'boxed' ? 'contain' : source.fit, backgroundColor: source.fit === 'boxed' ? '#000' : undefined }} />}
                    {(source.type === 'video' || source.type === 'network') && <MediaSourceVideo source={source} youtubeMode="thumbnail" mutedOverride className="h-full w-full" onAdvance={activeIndex => updateMediaSource(source.id, { activeIndex })} />}
                    <span className="absolute bottom-1 left-1 max-w-[85%] truncate bg-black/75 px-1.5 py-0.5 text-[9px] text-white">{currentItem?.name}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {source.type === 'video' && <><button type="button" title="Previous video" aria-label="Previous video" disabled={source.items.length < 2} onClick={() => updateMediaSource(source.id, { activeIndex: (source.activeIndex - 1 + source.items.length) % source.items.length })} className="grid h-7 w-7 place-items-center border border-slate-700 bg-slate-950 text-xs disabled:opacity-40">&lt;</button><span className="min-w-9 text-center text-[10px] text-slate-400">{source.activeIndex + 1}/{source.items.length}</span><button type="button" title="Next video" aria-label="Next video" disabled={source.items.length < 2} onClick={() => updateMediaSource(source.id, { activeIndex: (source.activeIndex + 1) % source.items.length })} className="grid h-7 w-7 place-items-center border border-slate-700 bg-slate-950 text-xs disabled:opacity-40">&gt;</button><button type="button" title={source.muted ? 'Unmute video' : 'Mute video'} aria-label={source.muted ? 'Unmute video' : 'Mute video'} onClick={() => updateMediaSource(source.id, { muted: !source.muted })} className="grid h-7 w-7 place-items-center border border-slate-700 bg-slate-950 text-slate-200">{source.muted ? <MicOff size={13} /> : <Mic size={13} />}</button><input type="range" min="0" max="1" step="0.05" value={source.volume} aria-label="Video volume" onChange={event => updateMediaSource(source.id, { volume: Number(event.target.value) })} className="h-7 min-w-12 flex-1 accent-cyan-500" /><select aria-label="Video repeat mode" value={source.loopMode} onChange={event => updateMediaSource(source.id, { loopMode: event.target.value as MediaSource['loopMode'] })} className="h-7 min-w-0 flex-1 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white"><option value="none">No repeat</option><option value="one">Repeat one</option><option value="all">Repeat all</option></select></>}
                    {source.type === 'network' && <select aria-label="Network camera stream mode" value={source.items[0]?.streamMode || 'auto'} onChange={event => updateMediaSource(source.id, { items: source.items.map((item, index) => index === 0 ? { ...item, streamMode: event.target.value as MediaItem['streamMode'] } : item) })} className="h-7 min-w-0 flex-1 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white"><option value="auto">Auto detect</option><option value="video">Direct video</option><option value="mjpeg">MJPEG stream</option><option value="iframe">Browser page</option></select>}
                    <select aria-label="Media fit mode" value={source.fit} onChange={event => updateMediaSource(source.id, { fit: event.target.value as MediaSource['fit'] })} className="h-7 min-w-0 flex-1 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white"><option value="cover">Fill screen</option><option value="contain">Fit screen</option><option value="boxed">Boxed</option><option value="fill">Stretch</option></select>
                    {source.type !== 'network' && <button type="button" onClick={() => addPipSource({ id: sourceKey, transformKey: source.id, sourceType: source.type === 'image' ? 'image' : 'video', mediaId: source.id })} aria-pressed={pipDraft.some(item => item.id === sourceKey)} title="Add/remove PiP draft" className={`grid h-7 w-7 place-items-center border ${pipDraft.some(item => item.id === sourceKey) ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950 text-slate-300'}`}><Layers size={13} /></button>}
                    {source.type === 'video' && <button type="button" disabled={!currentItem} onClick={event => {
                      event.stopPropagation();
                      if (!currentItem) return;
                      setScheduleSelection(JSON.stringify([source.id, source.activeIndex]));
                      setScheduleDialogOpen(true);
                    }} onDoubleClick={event => event.stopPropagation()} aria-label={`Schedule ${currentItem?.name || source.name}`} title={`Schedule ${currentItem?.name || source.name}`} className="grid h-7 w-7 place-items-center border border-amber-700 bg-amber-950/60 text-amber-200 transition hover:bg-amber-900 disabled:opacity-40"><CalendarClock size={13} /></button>}
                    <button type="button" onClick={event => { event.stopPropagation(); chooseMediaProgram(source); }} className="inline-flex h-7 flex-1 items-center justify-center gap-1 border border-cyan-800 bg-cyan-950/50 text-[10px] font-bold text-cyan-100"><Radio size={12} />Take live</button>
                  </div>
                </article>;
              })}
              {visibleDeviceCameras.length === 0 && deviceCameras.length > 0 && <p className="self-center px-2 text-[11px] text-slate-500">All device cameras are hidden in settings.</p>}
              {!needsCameraAccess && visibleDeviceCameras.length === 0 && deviceCameras.length === 0 && <p className="self-center px-2 text-[11px] text-slate-500">No device cameras detected.</p>}
            </div>
</section></div>
      {settingsOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="camera-settings-title" className="my-auto w-full max-w-2xl border border-slate-700 bg-slate-950 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><Settings2 className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="camera-settings-title" className="text-base font-bold">Connection settings</h2><p className="text-xs text-slate-400">Manage phone connections and choose which computer cameras to show.</p></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close connection settings" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
          <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 sm:col-span-2"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-white">Add a phone camera</h3><p className="mt-1 text-xs text-slate-400">Use a phone at church or a camera from another location.</p></div><button type="button" onClick={()=>{setSettingsOpen(false);setInviteOpen(true);setCopyStatus('');}} className="inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-bold text-white"><QrCode size={16}/>Connect phone</button></div><div className="mt-3 rounded-lg bg-slate-950 p-3 text-xs text-slate-300">Current connection: <strong className="text-cyan-200">{mode==='online'?'Online camera':mode==='local-https'||mode==='trusted-lan'?'Same Wi-Fi':'Not connected'}</strong></div><details className="mt-3 text-xs text-slate-400"><summary className="cursor-pointer font-semibold">Advanced network options</summary><div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={tunnelBusy} onClick={()=>void chooseMode('local')} className="rounded border border-slate-600 px-3 py-2 text-white">Local controls only</button><button type="button" disabled={tunnelBusy} onClick={()=>void chooseMode('local-https')} className="rounded border border-slate-600 px-3 py-2 text-white">Same Wi-Fi</button><button type="button" disabled={tunnelBusy} onClick={()=>void chooseMode('online')} className="rounded border border-slate-600 px-3 py-2 text-white">Online camera</button></div>{mode!=='online' && <label className="mt-3 block">Wi-Fi network<select value={selectedLanInterface} onChange={event=>setSelectedLanInterface(+event.target.value)} className="mt-1 block w-full rounded border border-slate-700 bg-slate-950 p-2 text-white">{serverStatus?.urls?.map((item,index)=><option key={item.url} value={index}>{item.interface} · {item.address}</option>)}</select></label>}<div className="mt-3 border-t border-slate-700 pt-3"><label className="block">Venue hostname<input value={trustedHostname} onChange={e => setTrustedHostname(e.target.value)} placeholder="camera.yourchurch.org" className="mt-1 block w-full rounded border border-slate-600 bg-slate-950 p-2 text-white"/></label><div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={tunnelBusy || !trustedHostname.trim()} onClick={() => void chooseMode('trusted-lan')} className="rounded border border-slate-600 px-3 py-2 text-white disabled:opacity-50">Use venue connection</button><button type="button" disabled={tunnelBusy || !trustedHostname.trim()} onClick={() => void chooseMode('trusted-lan', true)} className="rounded border border-slate-600 px-3 py-2 text-white disabled:opacity-50">Import venue certificate</button></div></div></details></section>
            {mode === 'online' && <section className="border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2"><div className="flex flex-wrap items-center gap-2 text-xs font-semibold">{tunnelBusy && <Loader2 className="h-4 w-4 animate-spin" />}{tunnel.running ? 'Internet link ready' : tunnelBusy ? tunnel.stage || 'Preparing link…' : 'Internet link stopped'}{onlineAccessPin && <span className="text-amber-200">PIN: <strong className="font-mono tracking-widest">{onlineAccessPin}</strong></span>}</div>{tunnel.error && <p role="alert" className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-xs text-red-300">{tunnel.error}</p>}{tunnel.running && <button type="button" onClick={() => void stopOnline()} className="mt-2 min-h-8 border border-red-800 px-3 text-xs font-bold text-red-200 transition hover:bg-red-900/50">Stop internet link</button>}</section>}

            <section className="border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Computer cameras</h3>
              <button className="mb-2 rounded bg-cyan-800 px-3 py-2 text-xs" disabled={startingCamera} onClick={()=>void refreshDeviceCamerasWithPermission()}>Enable PC camera / refresh list</button>
              <p className="mb-2 text-[10px] text-slate-400">Number keys preview sources; press 1 then 1 for the first source live, or double-click its number.</p>
              {deviceCameras.length === 0 ? <p className="text-xs text-slate-400">Choose Enable PC camera to list your webcam and USB cameras.</p> : <div className="grid gap-1 sm:grid-cols-2">{deviceCameras.map(camera => <label key={camera.deviceId} className="flex min-h-9 items-center gap-2 border border-slate-700 bg-slate-950/60 px-2 text-xs text-slate-200"><input type="checkbox" checked={!hiddenDeviceIds.has(camera.deviceId)} onChange={() => toggleDeviceVisibility(camera.deviceId)} className="h-4 w-4 accent-cyan-500" /><span className="truncate">{camera.label}</span></label>)}</div>}
            </section>
          </div>
        </section>
      </div>}
      {chatCamera && <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/80 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setMessageCameraId(''); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="camera-chat-title" className="my-auto w-full max-w-xl border border-slate-700 bg-slate-950 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><MessageSquare className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="camera-chat-title" className="text-base font-bold">Chat with {chatCamera.label}</h2><p className="text-xs text-slate-400">Send a message to this phone camera.</p></div><button type="button" onClick={() => setMessageCameraId('')} aria-label="Close camera chat" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
          <div className="p-4 sm:p-5">
            {cameraMessages[chatCamera.id] ? <div role="status" className="mb-4 border-l-2 border-cyan-700 bg-slate-900 px-4 py-3 text-sm"><p className="text-[10px] font-bold uppercase tracking-wide text-cyan-300">{cameraMessages[chatCamera.id].status}</p><p className="mt-1 whitespace-pre-wrap break-words text-slate-200">{cameraMessages[chatCamera.id].text}</p>{cameraMessages[chatCamera.id].reply && <p className="mt-3 border-t border-slate-800 pt-3 text-emerald-300">Reply: {cameraMessages[chatCamera.id].reply}</p>}</div> : <p className="mb-4 border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm text-slate-400">No messages yet.</p>}
            <form onSubmit={event => { event.preventDefault(); sendCameraMessage(chatCamera); }} className="flex flex-col gap-2">
              <label htmlFor="camera-chat-message" className="text-xs font-semibold text-slate-400">Message</label>
              <textarea id="camera-chat-message" autoFocus value={messageDraft} onChange={event => setMessageDraft(event.target.value)} maxLength={500} rows={4} placeholder={`Message ${chatCamera.label}`} className="w-full resize-none border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500" />
              <div className="flex items-center justify-between gap-3"><span className="text-[10px] text-slate-500">{messageDraft.length}/500</span><button type="submit" disabled={!messageDraft.trim()} className="inline-flex min-h-10 items-center gap-2 bg-cyan-800 px-4 text-sm font-bold hover:bg-cyan-700 disabled:opacity-40"><Send size={15} />Send</button></div>
            </form>
          </div>
        </section>
      </div>}
      {youtubeModalOpen && <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/80 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setYoutubeModalOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="youtube-source-title" className="my-auto w-full max-w-xl border border-slate-700 bg-slate-950 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><ExternalLink className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="youtube-source-title" className="text-base font-bold">Add YouTube source</h2><p className="text-xs text-slate-400">Paste a YouTube video or playlist link. Internet is required.</p></div><button type="button" onClick={() => setYoutubeModalOpen(false)} aria-label="Close YouTube source" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
          <form onSubmit={event => { event.preventDefault(); if (addYouTubeSource()) setYoutubeModalOpen(false); }} className="p-4 sm:p-5">
            <label htmlFor="youtube-url" className="text-xs font-semibold text-slate-400">YouTube URL</label>
            <input id="youtube-url" autoFocus value={youtubeUrlDraft} onChange={event => { setYoutubeUrlDraft(event.target.value); setYoutubeUrlError(''); }} placeholder="https://youtube.com/watch?v=..." className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-500" />
            {youtubeUrlError && <p role="alert" className="mt-2 text-xs text-amber-300">{youtubeUrlError}</p>}
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setYoutubeModalOpen(false)} className="min-h-10 border border-slate-700 px-4 text-sm font-semibold text-slate-300 hover:bg-slate-800">Cancel</button><button type="submit" disabled={!youtubeUrlDraft.trim()} className="inline-flex min-h-10 items-center gap-2 bg-cyan-800 px-4 text-sm font-bold hover:bg-cyan-700 disabled:opacity-40"><ExternalLink size={15} />Add YouTube</button></div>
          </form>
        </section>
      </div>}
      {networkCameraModalOpen && <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/80 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setNetworkCameraModalOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="network-camera-title" className="my-auto w-full max-w-xl border border-slate-700 bg-slate-950 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><Camera className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="network-camera-title" className="text-base font-bold">Add network camera</h2><p className="text-xs text-slate-400">Add a browser, MJPEG, or direct HTTP video stream.</p></div><button type="button" onClick={() => setNetworkCameraModalOpen(false)} aria-label="Close network camera" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
          <form onSubmit={event => { event.preventDefault(); if (addNetworkCameraSource()) setNetworkCameraModalOpen(false); }} className="p-4 sm:p-5">
            <label htmlFor="network-camera-name" className="text-xs font-semibold text-slate-400">Camera name</label>
            <input id="network-camera-name" autoFocus value={networkCameraNameDraft} onChange={event => setNetworkCameraNameDraft(event.target.value)} placeholder="Tenveo PTZ" className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-500" />
            <label htmlFor="network-camera-url" className="mt-4 block text-xs font-semibold text-slate-400">Camera stream URL</label>
            <input id="network-camera-url" value={networkCameraUrlDraft} onChange={event => { setNetworkCameraUrlDraft(event.target.value); setNetworkCameraError(''); }} placeholder="http://192.168.1.50/video.mjpg" className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white placeholder:text-slate-500" />
            <label htmlFor="network-camera-mode" className="mt-4 block text-xs font-semibold text-slate-400">Stream mode</label>
            <select id="network-camera-mode" value={networkCameraModeDraft} onChange={event => setNetworkCameraModeDraft(event.target.value as typeof networkCameraModeDraft)} className="mt-1 min-h-11 w-full border border-slate-700 bg-slate-900 px-3 text-sm text-white"><option value="auto">Auto detect</option><option value="video">Direct video stream</option><option value="mjpeg">MJPEG stream</option><option value="iframe">Browser camera page</option></select>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">RTSP URLs cannot be opened directly by browsers. Use the camera's HTTP/MJPEG/HLS or browser page URL. Browser page mode is useful for PTZ web interfaces.</p>
            {networkCameraError && <p role="alert" className="mt-2 text-xs text-amber-300">{networkCameraError}</p>}
            <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setNetworkCameraModalOpen(false)} className="min-h-10 border border-slate-700 px-4 text-sm font-semibold text-slate-300 hover:bg-slate-800">Cancel</button><button type="submit" disabled={!networkCameraUrlDraft.trim()} className="inline-flex min-h-10 items-center gap-2 bg-cyan-800 px-4 text-sm font-bold hover:bg-cyan-700 disabled:opacity-40"><Camera size={15} />Add camera</button></div>
          </form>
        </section>
      </div>}
      {sceneOpen&&<div className="fixed inset-0 z-[130] grid place-items-center bg-black/75 p-4"><section role="dialog" aria-label="Scene studio" className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-5 text-white"><header className="flex justify-between items-center"><h2 className="text-lg font-bold">Scene studio</h2><button onClick={()=>setSceneOpen(false)} aria-label="Close scenes"><X size={20}/></button></header><p className="my-3 text-sm text-slate-400">Save the current Program input, layout, text style, ticker and timer visibility for quick recall. Audio is not changed.</p><div className="flex gap-2"><input className="min-w-0 flex-1 rounded border border-slate-600 bg-slate-900 p-2" placeholder="Scene name" value={sceneName} onChange={e=>setSceneName(e.target.value)}/><button disabled={!sceneName.trim()} className="rounded bg-blue-700 px-3 text-sm font-semibold disabled:opacity-40" onClick={saveScene}>Save current</button></div><div className="my-4 space-y-2">{scenes.map(scene=><div key={scene.id} className="flex gap-2 items-center rounded border border-slate-700 p-3"><div className="flex-1 min-w-0"><p className="truncate font-semibold">{scene.name}</p><p className="text-xs text-slate-400">{scene.sourceType} · {scene.pip.length} PiP</p></div><button className="rounded bg-emerald-700 px-3 py-2 text-xs font-bold" onClick={()=>{try{recallScene(scene.id);}catch(error){setSceneStatus(String(error));}}}>Take live</button><button className="rounded border border-slate-600 px-3 py-2 text-xs" onClick={()=>{try{const next=scenes.filter(item=>item.id!==scene.id);saveList(sceneKey,next);setScenes(next);}catch{setSceneStatus('Could not remove scene.');}}}>Delete</button></div>)}</div><p role="status" className="text-sm text-cyan-200">{sceneStatus}</p></section></div>}
      <OverlayEditor live={liveTicker} open={tickerOpen} onClose={()=>setTickerOpen(false)} onLiveChange={setLiveTicker}/>
    </main>
    {inviteOpen && (
      <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setInviteOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="camera-invite-title" className="my-auto w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 p-4">
            <Camera className="text-cyan-300"/>
            <div className="flex-1"><h2 id="camera-invite-title" className="font-bold">Connect phone camera</h2><p className="text-xs text-slate-400">Works with iPhone and Android</p></div>
            <button type="button" aria-label="Close" onClick={() => setInviteOpen(false)} className="rounded p-2 hover:bg-slate-800"><X size={20}/></button>
          </header>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-2" aria-label="Connection type">
              <button type="button" aria-pressed={mode !== 'online'} disabled={tunnelBusy} onClick={() => void chooseMode('local-https')} className={`rounded-lg border p-3 text-left disabled:opacity-60 ${mode !== 'online' ? 'border-cyan-500 bg-cyan-950/70' : 'border-slate-700 bg-slate-900 hover:bg-slate-800'}`}>
                <span className="block text-sm font-bold text-cyan-100">Same Wi-Fi</span>
                <span className="mt-1 block text-xs text-slate-300">Phone and computer on the same network.</span>
              </button>
              <button type="button" aria-pressed={mode === 'online'} disabled={tunnelBusy} onClick={() => void chooseMode('online')} className={`rounded-lg border p-3 text-left disabled:opacity-60 ${mode === 'online' ? 'border-cyan-500 bg-cyan-950/70' : 'border-slate-700 bg-slate-900 hover:bg-slate-800'}`}>
                <span className="block text-sm font-bold text-cyan-100">Online camera</span>
                <span className="mt-1 block text-xs text-slate-300">Connect from anywhere using the internet.</span>
              </button>
            </div>
            {mode === 'local-https' && (serverStatus?.httpsUrls?.length || 0) > 1 && <label className="block text-xs text-slate-300">Choose Wi-Fi<select value={selectedLanInterface} onChange={e => setSelectedLanInterface(+e.target.value)} className="mt-1 block w-full rounded border border-slate-600 bg-slate-900 p-2 text-white">{serverStatus?.httpsUrls?.map((item, index) => <option key={item.url} value={index}>{item.interface} · {item.address}</option>)}</select></label>}
            {tunnelBusy ? <div role="status" className="flex items-center justify-center gap-2 rounded-lg border border-slate-800 p-6 text-sm text-cyan-200"><Loader2 className="animate-spin" size={18}/>Getting your camera link ready…</div> :
            phoneLink ? <div className="grid items-start gap-4 sm:grid-cols-[190px_1fr]">
              <div className="aspect-square rounded-lg bg-white p-2">{qrDataUrl && <img src={qrDataUrl} alt="Scan to connect your phone camera" className="w-full"/>}</div>
              <div className="space-y-3">
                <h3 className="font-bold">{mode === 'online' ? 'Scan or share the link' : 'Scan with your phone'}</h3>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
                  <li>{mode === 'online' ? 'Make sure both devices have internet.' : 'Connect both devices to the same Wi-Fi.'}</li>
                  <li>Scan the code with your phone camera.</li>
                  <li>Open the link, allow camera access and start streaming.</li>
                </ol>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void copyInvite()} className="rounded bg-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-600">Copy link</button>
                  <button type="button" onClick={() => window.electronAPI?.openExternalUrl?.(whatsappUrl)} className="rounded bg-emerald-700 px-3 py-2 text-xs font-bold hover:bg-emerald-600">Share on WhatsApp</button>
                  {mode === 'online' && tunnel.running && <button type="button" onClick={() => void stopOnline()} className="rounded border border-red-800 px-3 py-2 text-xs text-red-200">Stop online link</button>}
                </div>
                {mode === 'local-https' && cameraInviteUrl && <button type="button" onClick={() => void copyInvite(cameraInviteUrl)} className="text-xs text-cyan-300 underline underline-offset-2">Already set up? Copy camera link</button>}
                {copyStatus && <p role="status" className="text-xs text-emerald-300">{copyStatus}</p>}
              </div>
            </div> : <div className="rounded-lg border border-slate-800 p-4 text-center">
              {tunnel.error ? <p role="alert" className="mb-3 text-sm text-amber-200">{mode === 'online' ? 'Could not connect. Check your internet and try again.' : 'Could not connect. Check your Wi-Fi and try again.'}</p> : <p className="mb-3 text-sm text-slate-300">Get a code to connect your phone.</p>}
              <button type="button" onClick={() => void chooseMode(mode === 'online' ? 'online' : 'local-https')} className="rounded-lg bg-cyan-700 px-5 py-2 text-sm font-bold text-white hover:bg-cyan-600">{tunnel.error ? 'Try again' : 'Show connection code'}</button>
            </div>}
          </div>
        </section>
      </div>
    )}
    </>
  );
}
