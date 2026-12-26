import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CalendarClock, Camera, Check, CheckCircle2, Copy, ExternalLink, Eye, EyeOff, FlipHorizontal, FlipVertical, Layers, Link2, Loader2, MessageSquare, Mic, MicOff, MonitorUp, Palette, Pencil, QrCode, Radio, RefreshCw, RotateCcw, RotateCw, Send, Settings2, ShieldCheck, X } from 'lucide-react';
import { MediaSourceVideo } from './MediaSourceVideo';
import { ScheduledVideoScheduler } from './ScheduledVideoScheduler';
import type { ScheduledVideoPlayback, ScheduledVideoStartResult } from './scheduledVideo';
import { HelpShortcut } from './HowToGuide';
import { DEFAULT_DISPLAY_BACKGROUND_COLOR } from './projectionSettings';
import { parseYouTubeSource } from './youtubeSource.js';
import { parseNetworkCameraUrl } from './networkCameraSource.js';

type CameraOption = { id: string; label: string };
type RemoteCamera = { id: string; label: string; cameraKey: string; cameraOptions?: CameraOption[] };
type DeviceCamera = { deviceId: string; label: string };
type MediaItem = { name: string; src: string; streamMode?: 'auto' | 'video' | 'mjpeg' | 'iframe' };
type MediaSource = { id: string; type: 'image' | 'video' | 'network'; name: string; items: MediaItem[]; activeIndex: number; fit: 'cover' | 'contain' | 'fill' | 'boxed'; loopMode: 'none' | 'one' | 'all'; muted: boolean; volume: number };
type PipSource = { id: string; transformKey?: string; sourceType: 'remote' | 'device' | 'color' | 'image' | 'video'; cameraId?: string; deviceId?: string; mediaId?: string; color?: string; x: number; y: number; width: number; height: number };
type CameraTransform = { rotation: 0 | 90 | 180 | 270; flipX: boolean; flipY: boolean };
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
type CameraMode = 'local' | 'local-https' | 'online';
type TunnelStatus = { running: boolean; url: string; error: string; accessPin: string; stage?: string };

export function RemoteCameraMixer({
  active,
  onOpenDisplaySettings,
  scheduledVideoTargetLabel,
  scheduledVideoTargetError,
  onStartScheduledVideo,
  onStopScheduledVideo,
}: {
  active: boolean;
  onOpenDisplaySettings: () => void;
  scheduledVideoTargetLabel: string;
  scheduledVideoTargetError: string;
  onStartScheduledVideo: (playback: ScheduledVideoPlayback) => ScheduledVideoStartResult | Promise<ScheduledVideoStartResult>;
  onStopScheduledVideo: (playbackId: string) => void | Promise<void>;
}) {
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
  const [virtualCameraRunning, setVirtualCameraRunning] = useState(false);
  const [virtualCameraBusy, setVirtualCameraBusy] = useState(false);
  const [virtualCameraError, setVirtualCameraError] = useState('');
  const [sourceOrder, setSourceOrder] = useState<string[]>(() => Array.isArray(savedMixer.sourceOrder) ? savedMixer.sourceOrder : []);
  const draggingSourceKeyRef = useRef<string | null>(null);
  const [deviceCameras, setDeviceCameras] = useState<DeviceCamera[]>([]);
  const [hiddenDeviceIds, setHiddenDeviceIds] = useState<Set<string>>(() => new Set(Array.isArray(savedMixer.hiddenDeviceIds) ? savedMixer.hiddenDeviceIds.filter((id: unknown): id is string => typeof id === 'string') : []));
  const hiddenDeviceIdsRef = useRef(hiddenDeviceIds);
  const [deviceCameraError, setDeviceCameraError] = useState('');
  const [deviceRefreshFeedback, setDeviceRefreshFeedback] = useState('');
  const [programId, setProgramId] = useState<string | null>(() =>
    savedMixer.programSourceType !== 'device' && typeof savedMixer.programId === 'string' ? savedMixer.programId : null
  );
  const [programRevision, setProgramRevision] = useState(0);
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
  const [cameraTransforms, setCameraTransforms] = useState<Record<string, CameraTransform>>(() => savedMixer.cameraTransforms || {});
  const [transition, setTransition] = useState<string>(() => typeof savedMixer.transition === 'string' ? savedMixer.transition : 'fade');
  const [liveTransition, setLiveTransition] = useState<string>(() => typeof savedMixer.liveTransition === 'string' ? savedMixer.liveTransition : typeof savedMixer.transition === 'string' ? savedMixer.transition : 'fade');
  const [pipTemplate, setPipTemplate] = useState<PipTemplate>('single');
  const [pipDraft, setPipDraft] = useState<PipSource[]>(() => Array.isArray(savedMixer.pipSources) ? savedMixer.pipSources : []);
  const [pipSources, setPipSources] = useState<PipSource[]>(() => Array.isArray(savedMixer.pipSources) ? savedMixer.pipSources : []);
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
  const [serverStatus, setServerStatus] = useState<(RemoteServerStatus & { cameraInviteToken?: string }) | null>(null);
  const [tunnel, setTunnel] = useState<TunnelStatus>({ running: false, url: '', error: '', accessPin: '', stage: 'idle' });
  const [onlineAccessPin, setOnlineAccessPin] = useState('');
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [certificateQrDataUrl, setCertificateQrDataUrl] = useState('');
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
  const [cameraSelections, setCameraSelections] = useState<Record<string, string>>({});
  const [cameraZoomLevels, setCameraZoomLevels] = useState<Record<string, number>>({});
  const [cameraMessages, setCameraMessages] = useState<Record<string, { id: string; text: string; status: string; reply?: string }>>({});
  const [unreadCameraMessages, setUnreadCameraMessages] = useState<Record<string, boolean>>({});
  const [audioMuted, setAudioMuted] = useState<boolean>(() => typeof savedMixer.audioMuted === 'boolean' ? savedMixer.audioMuted : true);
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
    const mixer = { cameras, cameraLabels, programId, programRevision, programSourceType, programMediaId, mediaSources, sourceOrder: normalizedOrder, localDeviceId: localProgramDeviceId, solidColor, programSolidColor, cameraTransforms, transition: liveTransition, liveTransition, previewTransition: transition, pipSources, programCameraKey, previewCameraKey, tilePreviewKeys: [...tilePreviewKeys], hiddenTilePreviewKeys: [...hiddenTilePreviewKeys], hiddenDeviceIds: [...hiddenDeviceIds], audioMuted };
    window.electronAPI?.remotePublish?.({ cameraMixer: mixer });
    window.dispatchEvent(new CustomEvent('camera-mixer-change', { detail: mixer }));
    localStorage.setItem('remoteCameraMixer', JSON.stringify(mixer));
  }, [cameras, deviceCameras, mediaSources, sourceOrder, programId, programRevision, programSourceType, programMediaId, localProgramDeviceId, solidColor, programSolidColor, cameraTransforms, transition, liveTransition, pipSources, programCameraKey, previewCameraKey, tilePreviewKeys, hiddenTilePreviewKeys, hiddenDeviceIds, audioMuted]);

  useEffect(() => {
    if (!programCameraStream || !programCameraStreamId) return;
    const video = document.createElement('video');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const frameKey = `program:${programCameraStreamId}`;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = programCameraStream;
    void video.play().catch(error => console.error('Could not start the Program camera relay:', error));
    const publishFrame = () => {
      if (!context || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) return;
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frames = { ...cameraFramesRef.current, [frameKey]: canvas.toDataURL('image/jpeg', 0.55) };
        window.electronAPI?.remotePublish?.({ cameraFrames: frames });
      } catch (error) {
        console.error('Could not relay a Program camera frame:', error);
      }
    };
    const interval = window.setInterval(publishFrame, 1000);
    return () => {
      window.clearInterval(interval);
      video.pause();
      video.srcObject = null;
      const frames = { ...cameraFramesRef.current };
      delete frames[frameKey];
      window.electronAPI?.remotePublish?.({ cameraFrames: frames });
    };
  }, [programCameraStream, programCameraStreamId]);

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
        setDeviceCameras(devices.filter(device => device.kind === 'videoinput').map((device, index) => ({
          deviceId: device.deviceId,
          label: device.label || `Device camera ${index + 1}`,
        })));
        setDeviceCameraError('');
      } catch {
        if (active) setDeviceCameraError('Could not list device cameras. Check camera permission.');
      }
    };
    void refreshDeviceCameras();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDeviceCameras);
    return () => {
      active = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDeviceCameras);
    };
  }, []);

  useEffect(() => {
    void window.electronAPI?.remoteStatus?.().then(setServerStatus);
    void window.electronAPI?.remoteTunnelStatus?.().then(setTunnel);
    void window.electronAPI?.virtualCameraStatus?.().then(status => setVirtualCameraRunning(status.running)).catch(() => undefined);
    return window.electronAPI?.onRemoteTunnelStatus?.(setTunnel);
  }, []);

  const toggleVirtualCamera = async () => {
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
    : mode === 'local-https'
      ? serverStatus?.httpsUrls?.[selectedLanInterface]?.url || ''
      : serverStatus?.urls?.[selectedLanInterface]?.url || '';
  const certificateUrl = mode === 'local-https'
    ? serverStatus?.certificateUrls?.[selectedLanInterface]?.url || serverStatus?.certificateUrl || ''
    : '';
  const cameraInviteUrl = baseUrl && serverStatus?.cameraInviteToken
    ? `${baseUrl.replace(/\/$/, '')}/#/remote/cameras?cameraToken=${encodeURIComponent(serverStatus.cameraInviteToken)}`
    : '';
  const shareText = cameraInviteUrl ? `Join the Stage Timer camera feed as a video source. Open this link on the phone that will provide the camera: ${cameraInviteUrl}` : '';
  const whatsappUrl = shareText ? `https://wa.me/?text=${encodeURIComponent(shareText)}` : '';

  useEffect(() => {
    if (!cameraInviteUrl) { setQrDataUrl(''); return; }
    void QRCode.toDataURL(cameraInviteUrl, { width: 520, margin: 4, errorCorrectionLevel: 'Q' }).then(setQrDataUrl).catch(() => setQrDataUrl(''));
  }, [cameraInviteUrl]);

  useEffect(() => {
    if (!certificateUrl) { setCertificateQrDataUrl(''); return; }
    void QRCode.toDataURL(certificateUrl, { width: 280, margin: 2, errorCorrectionLevel: 'M' })
      .then(setCertificateQrDataUrl)
      .catch(() => setCertificateQrDataUrl(''));
  }, [certificateUrl]);

  const chooseMode = async (nextMode: CameraMode) => {
    setMode(nextMode);
    setTunnel({ running: false, url: '', error: '', accessPin: '', stage: 'preparing' });
    let currentStatus = await window.electronAPI?.remoteStatus?.();
    if (!currentStatus?.running) {
      const started = await window.electronAPI?.remoteStart?.();
      if (started) currentStatus = started;
    }
    if (currentStatus) setServerStatus(currentStatus);
    if (nextMode === 'online') {
      await window.electronAPI?.remoteHttpsStop?.();
      setTunnelBusy(true);
      try {
        const result = await window.electronAPI?.remoteTunnelStart?.();
        if (result) {
          setTunnel(result);
          if (result.accessPin) setOnlineAccessPin(result.accessPin);
        }
      } catch (error) {
        setTunnel({
          running: false,
          url: '',
          error: error instanceof Error ? error.message : 'Could not start the online camera tunnel.',
          accessPin: '',
          stage: 'error',
        });
      } finally {
        const refreshedStatus = await window.electronAPI?.remoteStatus?.();
        if (refreshedStatus) setServerStatus(refreshedStatus);
        setTunnelBusy(false);
      }
    } else if (nextMode === 'local-https') {
      setTunnelBusy(true);
      try {
        const result = await window.electronAPI?.remoteHttpsStart?.();
        if (result) setServerStatus(result);
      } catch (error) {
        setTunnel({
          running: false,
          url: '',
          error: error instanceof Error ? error.message : 'Could not start local HTTPS.',
          accessPin: '',
          stage: 'error',
        });
      } finally {
        setTunnelBusy(false);
      }
    } else {
      await window.electronAPI?.remoteHttpsStop?.();
      const status = await window.electronAPI?.remoteStatus?.();
      if (status) setServerStatus(status);
    }
  };

  const stopOnline = async () => {
    setTunnelBusy(true);
    const result = await window.electronAPI?.remoteTunnelStop?.();
    if (result) setTunnel(result);
    setTunnelBusy(false);
  };

  const copyInvite = async () => {
    if (!cameraInviteUrl) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(cameraInviteUrl);
      else throw new Error('Clipboard API unavailable');
      setCopyStatus('Camera link copied');
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = cameraInviteUrl;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Clipboard unavailable');
        setCopyStatus('Camera link copied');
      } catch {
        setCopyStatus('Could not copy. Select the link below to copy it.');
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
      if (payload.type === 'register') {
        const cameraKey = typeof payload.cameraKey === 'string' && payload.cameraKey ? payload.cameraKey : from;
        const cameraLabel = String(savedLabelsRef.current[cameraKey] || savedLabelsRef.current[from] || payload.label || 'Camera');
        const cameraOptions = Array.isArray(payload.cameraOptions)
          ? payload.cameraOptions.flatMap((option: unknown) => {
              if (!option || typeof option !== 'object') return [];
              const candidate = option as Record<string, unknown>;
              return typeof candidate.id === 'string' && typeof candidate.label === 'string'
                ? [{ id: candidate.id, label: candidate.label }]
                : [];
            })
          : [];
        const now = Date.now();
        cameraLastSeenRef.current.set(from, now);
        const currentCamera = camerasRef.current.find(camera => camera.id === from);
        if (currentCamera) {
          if (currentCamera.cameraKey !== cameraKey || currentCamera.label !== cameraLabel ||
            JSON.stringify(currentCamera.cameraOptions || []) !== JSON.stringify(cameraOptions)) {
            setCameras(previous => previous.map(camera => camera.id === from
              ? { ...camera, cameraKey, label: cameraLabel, cameraOptions }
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
        if (replacedCamera) removeRemoteCamera(replacedCamera.id, !restoreProgram);
        setCameras(previous => {
          return [...previous.filter(camera => camera.id !== from && camera.id !== replacedCamera?.id && camera.cameraKey !== cameraKey), { id: from, label: cameraLabel, cameraKey, cameraOptions }];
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
          window.electronAPI?.remoteSendSignal?.(from, { type: 'connect', role: 'preview' });
        } else if ((restoreProgram || restorePreview || restoreTilePreview) && !connectionRequestsRef.current.has(from)) {
          connectionRequestsRef.current.add(from);
          window.electronAPI?.remoteSendSignal?.(from, { type: 'connect', role: restoreProgram ? 'program' : 'preview' });
        }
        return;
      }
      if (payload.type === 'camera-message-ack' && typeof payload.id === 'string') {
        setCameraMessages(previous => previous[from]?.id === payload.id ? { ...previous, [from]: { ...previous[from], status: 'Acknowledged' } } : previous);
        return;
      }
      if (payload.type === 'camera-message-reply' && typeof payload.id === 'string' && typeof payload.text === 'string') {
        setCameraMessages(previous => previous[from]?.id === payload.id ? { ...previous, [from]: { ...previous[from], status: 'Replied', reply: payload.text as string } } : previous);
        return;
      }
      if (payload.type === 'camera-operator-message' && typeof payload.text === 'string') {
        setCameraMessages(previous => ({ ...previous, [from]: { id: String(payload.id || Date.now()), text: payload.text as string, status: 'Message from phone' } }));
        setUnreadCameraMessages(previous => ({ ...previous, [from]: true }));
        return;
      }
      if (payload.type === 'video-frame' && typeof payload.frame === 'string') {
        if (from === previewCameraIdRef.current || from === programIdRef.current || tilePreviewIdsRef.current.has(from)) {
          setCameraFrames(previous => ({ ...previous, [from]: `data:image/jpeg;base64,${payload.frame}` }));
        }
        if (from === previewCameraIdRef.current) setPreviewStatus('connected');
        const isPipSource = pipSourcesRef.current.some(source => 
          (source.sourceType === 'remote' && source.cameraId === from) ||
          (source.sourceType === 'device' && source.deviceId === from.replace('device:', ''))
        );
        if (from === programIdRef.current || isPipSource || tilePreviewIdsRef.current.has(from)) {
          window.electronAPI?.remotePublish?.({ cameraFrames: { ...cameraFramesRef.current, [from]: `data:image/jpeg;base64,${payload.frame}` } });
        }
        return;
      }
      if (payload.type === 'unregister') {
        removeRemoteCamera(from);
        return;
      }
      if (payload.type === 'offer' && typeof payload.sdp === 'string') {
        connectionRequestsRef.current.delete(from);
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
          else if (peer.connectionState === 'connected' && from === previewCameraIdRef.current) setPreviewStatus('connected');
        };
        peer.onicecandidate = event => {
          if (event.candidate) window.electronAPI?.remoteSendSignal?.(from, { type: 'candidate', candidate: event.candidate.toJSON() });
        };
        peer.ontrack = event => {
          const stream = event.streams[0] || receivedStream;
          if (!event.streams[0] && !stream.getTracks().includes(event.track)) stream.addTrack(event.track);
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
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'connect', role });
  };

  const acquireDeviceCamera = useCallback(async (deviceId: string) => {
    const sourceId = `device:${deviceId}`;
    if (hiddenDeviceIdsRef.current.has(deviceId) || cameraStreamsRef.current[sourceId] || deviceRequestsRef.current.has(deviceId)) return;
    deviceRequestsRef.current.add(deviceId);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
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
      setDeviceCameraError(error instanceof Error ? error.message : 'Could not open this device camera. Check camera permission.');
      if (previewCameraIdRef.current === sourceId) setPreviewStatus('failed');
    } finally {
      deviceRequestsRef.current.delete(deviceId);
    }
  }, []);

  const releaseCamera = (cameraId: string) => {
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
    if (!isCurrentProgram) void acquireDeviceCamera(camera.deviceId);
  };

  const chooseProgram = (camera: RemoteCamera) => {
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
    const sourceId = 'solid-color';
    if (asProgram) {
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
    const sourceId = `media:${source.id}`;
    if (previewCameraIdRef.current && previewCameraIdRef.current !== sourceId && previewCameraIdRef.current !== programIdRef.current && !(programSourceType === 'device' && previewCameraIdRef.current === `device:${localProgramDeviceId}`) && !tilePreviewIdsRef.current.has(previewCameraIdRef.current) && !pipSources.some(item => item.id === previewCameraIdRef.current)) releaseCamera(previewCameraIdRef.current);
    setPreviewCameraId(sourceId);
    setPreviewCameraKey(source.id);
    previewCameraKeyRef.current = source.id;
    previewCameraIdRef.current = sourceId;
    setPreviewStatus('connected');
  };

  const chooseMediaProgram = (source: MediaSource) => {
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
    const selected = await window.electronAPI?.selectCameraMedia?.(type);
    if (!selected?.length) return;
    const sources: MediaSource[] = type === 'image'
      ? selected.map(item => ({ id: globalThis.crypto.randomUUID(), type, name: item.name, items: [item], activeIndex: 0, fit: 'cover', loopMode: 'none', muted: true, volume: 1 }))
      : [{ id: globalThis.crypto.randomUUID(), type, name: selected.length > 1 ? `Video playlist (${selected.length})` : selected[0].name, items: selected, activeIndex: 0, fit: 'cover', loopMode: 'all', muted: true, volume: 1 }];
    setMediaSources(previous => [...previous, ...sources]);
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
      fit: 'cover',
      loopMode: 'all',
      muted: true,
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
    if (!existing && pipTemplate !== 'free' && pipDraft.length >= PIP_LAYOUTS[pipTemplate].length) return;
    setPipDraft(previous => {
      const existing = previous.findIndex(item => item.id === source.id);
      if (existing >= 0) return previous.filter(item => item.id !== source.id);
      if (pipTemplate === 'free') {
        return [...previous, { ...source, x: 5, y: 5 + previous.length * 30, width: 25, height: 25 }];
      }
      const slots = PIP_LAYOUTS[pipTemplate];
      const slot = slots[previous.length % slots.length];
      return [...previous, { ...source, ...slot }];
    });
    if (existing) {
      const activeElsewhere = source.id === previewCameraIdRef.current || source.id === programIdRef.current ||
        (programSourceType === 'device' && source.id === `device:${localProgramDeviceId}`) || tilePreviewIdsRef.current.has(source.id) || pipSources.some(item => item.id === source.id);
      if (!activeElsewhere) releaseCamera(source.id);
      return;
    }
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

  const takePipLive = () => {
    setPipSources(pipDraft.map(source => ({ ...source })));
  };

  const clearLivePip = () => {
    setPipDraft([]);
    setPipSources([]);
  };

  const dragPip = (event: React.PointerEvent<HTMLDivElement>, sourceId: string) => {
    const bounds = previewCanvasRef.current?.getBoundingClientRect();
    if (!bounds) return;
    setDraggingPipId(sourceId);
    event.currentTarget.setPointerCapture(event.pointerId);
    const x = Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100));
    setPipDraft(previous => previous.map(source => source.id === sourceId ? { ...source, x: Math.max(0, Math.min(100 - source.width, x - source.width / 2)), y: Math.max(0, Math.min(100 - source.height, y - source.height / 2)) } : source));
  };

  const finishPipDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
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

  const refreshDeviceCamerasWithPermission = async () => {
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      permissionStream.getTracks().forEach(track => track.stop());
      const devices = await navigator.mediaDevices.enumerateDevices();
      const refreshedCameras = devices.filter(device => device.kind === 'videoinput').map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Device camera ${index + 1}`,
      }));
      setDeviceCameras(refreshedCameras);
      setDeviceCameraError('');
      setDeviceRefreshFeedback(`Refreshed · ${refreshedCameras.length} camera${refreshedCameras.length === 1 ? '' : 's'} found`);
    } catch (error) {
      setDeviceCameraError(error instanceof Error ? error.message : 'Camera permission is needed to list device cameras.');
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
      setPreviewStatus('connecting');
      void acquireDeviceCamera(previewDeviceId);
    }
    const defaultPreviewCameras = deviceCameras.filter(camera =>
      !hiddenTilePreviewKeysRef.current.has(`device:${camera.deviceId}`),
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
    return { transform: `scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1}) rotate(${transform.rotation}deg)` };
  };
  const previewTransitionNames: Record<string, string> = {
    fade: 'cameraFadeIn', dissolve: 'cameraDissolveIn',
    'wipe-left': 'cameraWipeLeft', 'wipe-right': 'cameraWipeRight', 'wipe-up': 'cameraWipeUp', 'wipe-down': 'cameraWipeDown',
    'slide-left': 'cameraSlideLeft', 'slide-right': 'cameraSlideRight', 'zoom-in': 'cameraZoomIn', 'zoom-out': 'cameraZoomOut', flip: 'cameraFlipIn',
  };
  const previewTransitionStyle = previewTransitionNames[transition] ? { animation: `${previewTransitionNames[transition]} 420ms ease both` } : undefined;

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
    setMessageCameraId('');
  };

  const selectPhoneCamera = (camera: RemoteCamera, cameraId: string) => {
    setCameraSelections(previous => ({ ...previous, [camera.id]: cameraId }));
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-select', cameraId });
  };

  const setPhoneCameraZoom = (camera: RemoteCamera, zoom: number) => {
    const normalized = Math.max(0, Math.min(1, zoom));
    setCameraZoomLevels(previous => ({ ...previous, [camera.id]: normalized }));
    window.electronAPI?.remoteSendSignal?.(camera.id, { type: 'camera-zoom', zoom: normalized });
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
    : previewCameraId === 'solid-color' ? 'Solid color'
    : previewMedia?.name || cameras.find(camera => camera.id === previewCameraId)?.label;
  const programLabel = programSourceType === 'device'
    ? deviceCameras.find(camera => camera.deviceId === localProgramDeviceId)?.label
    : programSourceType === 'color' ? 'Solid color'
    : programSourceType === 'image' || programSourceType === 'video' || programSourceType === 'network'
      ? mediaSources.find(source => source.id === programMediaId)?.name
      : cameras.find(camera => camera.id === programId)?.label;
  const previewIsSolidColor = previewCameraId === 'solid-color';
  const renderDraftPip = (source: PipSource) => {
    if (source.sourceType === 'color') return <div className="absolute inset-0" style={{ backgroundColor: source.color || solidColor }} />;
    if (source.sourceType === 'image' || source.sourceType === 'video') {
      const mediaSource = mediaSources.find(item => item.id === source.mediaId);
      const mediaItem = mediaSource?.items[mediaSource.activeIndex];
      if (!mediaSource || !mediaItem) return <div className="absolute inset-0 bg-slate-950" />;
      if (source.sourceType === 'image') return <img src={mediaItem.src} alt={mediaSource.name} className="absolute inset-0 h-full w-full object-cover" />;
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
    <main className="flex h-full min-h-0 flex-col overflow-y-auto bg-slate-950 p-3 text-white sm:p-5">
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
      <div className="flex shrink-0 flex-col gap-3">
        <section className="min-w-0 space-y-3">
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <section className="min-w-0 border border-slate-800 bg-slate-900/50 p-1.5">
              <div className="relative aspect-video overflow-hidden bg-black">
                {previewIsSolidColor && <div className="absolute inset-0" style={{ backgroundColor: solidColor }} />}
                {previewMedia?.type === 'image' && previewMediaItem && <img src={previewMediaItem.src} alt={previewMedia.name} className={`absolute inset-0 h-full w-full ${previewMedia.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: previewMedia.fit === 'boxed' ? 'contain' : previewMedia.fit, backgroundColor: previewMedia.fit === 'boxed' ? '#000' : undefined, ...transformStyle(previewMedia.id) }} />}
                {(previewMedia?.type === 'video' || previewMedia?.type === 'network') && <MediaSourceVideo source={previewMedia} mutedOverride className="absolute inset-0 h-full w-full" style={transformStyle(previewMedia.id)} onAdvance={activeIndex => updateMediaSource(previewMedia.id, { activeIndex })} />}
                {previewStream && <video key={`${previewCameraId}:${transition}`} ref={element => { if (element && element.srcObject !== previewStream) element.srcObject = previewStream; }} autoPlay muted playsInline style={{ ...transformStyle(previewCameraKey), ...previewTransitionStyle }} className="absolute inset-0 h-full w-full object-cover" />}
                {!previewStream && previewFrame && <img key={`${previewCameraId}:${transition}`} src={previewFrame} alt="Preview camera feed" style={{ ...transformStyle(previewCameraKey), ...previewTransitionStyle }} className="absolute inset-0 h-full w-full object-cover" />}
                {!previewIsSolidColor && !previewMedia && !previewStream && !previewFrame && pipDraft.length === 0 && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500"><div><Camera className="mx-auto mb-2 h-7 w-7" />{previewStatus === 'connecting' ? 'Connecting to camera...' : previewStatus === 'failed' ? 'Connection lost. Click the source to retry.' : 'Click a display input below to preview it.'}</div></div>}
                <div ref={previewCanvasRef} className="absolute inset-0 touch-none" onPointerUp={finishPipDrag} style={{ touchAction: 'none' }}>
                  {pipDraft.map(source => <div key={source.id} onPointerDown={event => dragPip(event, source.id)} onPointerMove={event => { if (draggingPipId === source.id && event.buttons === 1) dragPip(event, source.id); }} className={`absolute cursor-move touch-none overflow-hidden border-2 ${draggingPipId === source.id ? 'border-amber-300 ring-2 ring-amber-300/50' : 'border-white/80'} bg-black shadow-xl`} style={{ left: `${source.x}%`, top: `${source.y}%`, width: `${source.width}%`, height: `${source.height}%`, touchAction: 'none' }} title="Drag to reposition PiP">{renderDraftPip(source)}<span className="absolute bottom-1 left-1 bg-black/70 px-1 text-[9px] text-white">DRAG</span><button type="button" aria-label="Remove from PiP draft" title="Remove PiP source" onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); setPipDraft(previous => previous.filter(item => item.id !== source.id)); }} className="absolute right-0.5 top-0.5 grid h-6 w-6 place-items-center bg-black/80 text-white"><X size={13} /></button></div>)}
                </div>
                <span className="absolute left-2 top-2 bg-black/70 px-2 py-1 text-[10px] font-bold uppercase text-white">Preview</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-300">{previewLabel || 'No preview source selected'}</p>
                <label className="flex items-center gap-1 text-[10px] text-slate-400">Transition<select value={transition} onChange={event => setTransition(event.target.value)} className="h-7 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white">{TRANSITIONS.map(item => <option key={item} value={item}>{item.replace('-', ' ')}</option>)}</select></label>
                <label className="flex items-center gap-1 text-[10px] text-slate-400">PiP layout<select value={pipTemplate} onChange={event => updatePipTemplate(event.target.value as PipTemplate)} className="h-7 border border-slate-700 bg-slate-950 px-1 text-[10px] text-white"><option value="single">Single</option><option value="duo">Duo</option><option value="trio">Trio</option><option value="quad">Quad</option><option value="free">Free (unlimited)</option></select></label>
                <button type="button" disabled={pipDraft.length === 0} onClick={takePipLive} className="h-7 border border-cyan-700 bg-cyan-900/60 px-2 text-[10px] font-bold text-cyan-100 disabled:opacity-40">Take PiP live</button>
                {(pipSources.length > 0 || pipDraft.length > 0) && <button type="button" onClick={clearLivePip} className="h-7 border border-red-800 bg-red-950/60 px-2 text-[10px] font-bold text-red-200">Clear PiP</button>}
              </div>
            </section>
            <div className="flex flex-wrap items-center justify-center gap-2 md:w-40 md:flex-col md:items-stretch md:justify-center">
              <button type="button" onClick={onOpenDisplaySettings} aria-label="Open display settings" className="inline-flex min-h-9 items-center justify-center gap-2 border border-cyan-700 bg-cyan-950/60 px-3 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-900"><Settings2 size={15} />Display settings</button>
              <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex min-h-9 items-center justify-center gap-2 border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 transition hover:border-cyan-700 hover:bg-slate-800"><Settings2 size={15} />Connection settings</button>
              <div className="flex justify-center"><HelpShortcut section="cameras" label="Display and background help" /></div>
            </div>
            <section className="min-w-0 border border-emerald-800/70 bg-emerald-950/20 p-1.5">
              <div className="relative aspect-video overflow-hidden bg-black">
                {programSourceType === 'color' && <div className="h-full w-full" style={{ backgroundColor: programSolidColor }} />}
                {programSourceType === 'image' && programMediaItem && <img src={programMediaItem.src} alt={programMedia?.name || 'Program image'} className={`absolute inset-0 h-full w-full ${programMedia?.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: programMedia?.fit === 'boxed' ? 'contain' : programMedia?.fit, backgroundColor: programMedia?.fit === 'boxed' ? '#000' : undefined, ...(programMedia ? transformStyle(programMedia.id) : {}) }} />}
                {(programSourceType === 'video' || programSourceType === 'network') && programMedia && <MediaSourceVideo source={programMedia} mutedOverride className="absolute inset-0 h-full w-full" style={transformStyle(programMedia.id)} onAdvance={activeIndex => updateMediaSource(programMedia.id, { activeIndex })} />}
                {programStream && <video ref={element => { if (element && element.srcObject !== programStream) element.srcObject = programStream; }} autoPlay muted playsInline style={transformStyle(programCameraKey)} className="h-full w-full object-cover" />}
                {!programStream && programFrame && <img src={programFrame} alt="Program camera feed" style={transformStyle(programCameraKey)} className="h-full w-full object-cover" />}
                {(programSourceType === 'remote' || programSourceType === 'device') && !programStream && !programFrame && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500"><div><Camera className="mx-auto mb-2 h-7 w-7" />Choose Take live to send a camera to your displays.</div></div>}
                {(programSourceType === 'image' || programSourceType === 'video' || programSourceType === 'network') && !programMedia && <div className="absolute inset-0 grid place-items-center text-center text-sm text-slate-500">Selected media is unavailable.</div>}
                {pipSources.map(source => <div key={source.id} className="absolute overflow-hidden border-2 border-white/80 bg-black shadow-xl" style={{ left: `${source.x}%`, top: `${source.y}%`, width: `${source.width}%`, height: `${source.height}%`, zIndex: 5 }}>{renderDraftPip(source)}</div>)}
                <span className="absolute left-2 top-2 bg-emerald-800/90 px-2 py-1 text-[10px] font-bold uppercase text-white">Program</span>
                {programStream && <audio ref={element => { if (element && element.srcObject !== programStream) element.srcObject = programStream; }} autoPlay muted={audioMuted} />}
              </div>
              <div className="mt-1.5 flex items-center gap-2"><p className="min-w-0 flex-1 truncate text-xs font-semibold text-emerald-100">{programLabel || 'No program source selected'}{pipSources.length > 0 && ` · ${pipSources.length} PiP`}</p></div>
            </section>
          </div>
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Display inputs <span className="ml-1 font-normal normal-case">· {availableSourceKeys.length} · {cameras.length} phones · {visibleDeviceCameras.length} devices</span></h2>
            <div className="flex items-center gap-2">
              {deviceCameraError && <span role="alert" className="max-w-64 truncate text-[10px] text-amber-300" title={deviceCameraError}>{deviceCameraError}</span>}
              {deviceRefreshFeedback && <span role="status" className="text-[10px] text-emerald-300">{deviceRefreshFeedback}</span>}
              <button type="button" onClick={() => void addMediaSource('image')} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-white"><Palette size={12} />Add image</button>
              <button type="button" onClick={() => void addMediaSource('video')} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-white"><Camera size={12} />Add video</button>
              <button type="button" onClick={() => { setNetworkCameraError(''); setNetworkCameraModalOpen(true); }} className="inline-flex h-7 items-center gap-1 border border-cyan-700 bg-cyan-950/60 px-2 text-[10px] text-cyan-100 hover:bg-cyan-900"><Camera size={12} />Add network camera</button>
              <button type="button" onClick={() => { setYoutubeUrlError(''); setYoutubeModalOpen(true); }} className="inline-flex h-7 items-center gap-1 border border-cyan-700 bg-cyan-950/60 px-2 text-[10px] text-cyan-100 hover:bg-cyan-900"><ExternalLink size={12} />Add YouTube</button>
              <button type="button" onClick={() => void toggleVirtualCamera()} disabled={virtualCameraBusy || !window.electronAPI?.virtualCameraStart} className={`inline-flex h-7 items-center gap-1 border px-2 text-[10px] transition disabled:opacity-40 ${virtualCameraRunning ? 'border-emerald-500 bg-emerald-900/50 text-emerald-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-700 hover:text-white'}`}><MonitorUp size={12} />{virtualCameraBusy ? 'Changing…' : virtualCameraRunning ? 'Virtual camera on' : 'Virtual camera off'}</button>
              <button type="button" title="Refresh cameras and grant device access" aria-label="Refresh cameras" onClick={() => void refreshDeviceCamerasWithPermission()} className="inline-flex h-7 items-center gap-1 border border-slate-700 bg-slate-900 px-2 text-[10px] text-slate-300 transition hover:border-cyan-700 hover:text-white"><RefreshCw size={12} />Refresh</button>
              <button type="button" title={audioMuted ? 'Unmute program audio' : 'Mute program audio'} aria-label={audioMuted ? 'Unmute program audio' : 'Mute program audio'} onClick={() => setAudioMuted(value => !value)} className="grid h-8 w-8 place-items-center border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-cyan-700 hover:text-white">{audioMuted ? <MicOff size={14} /> : <Mic size={14} />}</button>
            </div>
            {virtualCameraError && <p role="alert" className="mt-2 text-[10px] text-amber-300">{virtualCameraError}</p>}
          </div>
          <section>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-2">
              <article {...sourceCardProps('solid-color', () => chooseSolidColor(false), () => chooseSolidColor(true))} className={`min-w-0 cursor-pointer border p-1 transition-colors ${programSourceType === 'color' ? 'border-rose-400/70 bg-rose-500/10' : previewIsSolidColor ? 'border-amber-300/70 bg-amber-400/10' : 'border-slate-800 bg-slate-900'}`}>
                <header className="flex min-w-0 items-center gap-1.5">
                  <span className={`grid h-7 w-7 shrink-0 place-items-center text-[10px] font-bold ${programSourceType === 'color' ? 'bg-rose-500/20 text-rose-100' : previewIsSolidColor ? 'bg-amber-400/20 text-amber-100' : 'bg-slate-800 text-white'}`}>{orderedSourceKeys.indexOf('solid-color') + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">Solid color</span>
                  {programSourceType === 'color' && <span className="bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}
                  {previewIsSolidColor && programSourceType !== 'color' && <span className="bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}
                </header>
                <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800" style={{ backgroundColor: solidColor }}>
                  <label className="absolute bottom-1.5 right-1.5 flex h-8 items-center gap-1.5 border border-white/20 bg-black/50 px-2 text-[10px] font-semibold text-white">Color<input type="color" aria-label="Solid camera source color" value={solidColor} onClick={() => chooseSolidColor(false)} onChange={event => { setSolidColor(event.target.value); chooseSolidColor(false); }} className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0" /></label>
                </div>
                <div className="mt-1.5 flex items-center gap-1">
                  <span className="grid h-8 w-8 shrink-0 place-items-center border border-slate-700 bg-slate-950/60 text-slate-400"><span className="h-3 w-3 border border-white/30" style={{ backgroundColor: solidColor }} /></span>
                  <button type="button" onClick={() => addPipSource({ id: 'solid-color', transformKey: 'solid-color', sourceType: 'color', color: solidColor })} title="Add/remove solid color from PiP draft" aria-pressed={pipDraft.some(source => source.id === 'solid-color')} className={`grid h-8 w-8 shrink-0 place-items-center border ${pipDraft.some(source => source.id === 'solid-color') ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300'}`}><Layers size={13} /></button>
                  <button type="button" onClick={event => { event.stopPropagation(); chooseSolidColor(true); }} className={`inline-flex h-8 flex-1 items-center justify-center gap-1 border px-1 text-[11px] font-bold ${programSourceType === 'color' ? 'border-rose-400/70 bg-rose-600/80 text-white' : 'border-cyan-700/70 bg-cyan-900/60 text-cyan-100 hover:border-cyan-400'}`}>{programSourceType === 'color' ? <Check size={12} /> : <Radio size={12} />}{programSourceType === 'color' ? 'Live' : 'Take live'}</button>
                </div>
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
                      {isProgram && <span className="shrink-0 bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}
                      {!isProgram && isPreview && <span className="shrink-0 bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}
                    </header>
                    <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800 bg-[#071426]" title={`Click to preview ${camera.label}; double-click to take live`}>
                      {tilePreviewEnabled && tileStream && <video ref={element => { if (element && element.srcObject !== tileStream) element.srcObject = tileStream; }} autoPlay muted playsInline style={transformStyle(camera.cameraKey)} className="h-full w-full object-cover" />}
                      {tilePreviewEnabled && !tileStream && tileFrame && <img src={tileFrame} alt={`${camera.label} thumbnail`} style={transformStyle(camera.cameraKey)} className="h-full w-full object-cover" />}
                      {(!tilePreviewEnabled || (!tileStream && !tileFrame)) && <div className="absolute inset-0 grid place-items-center text-slate-600"><Camera size={20} /><span className="sr-only">Tile preview off</span></div>}
                      {tilePreviewEnabled && <button type="button" title="Close tile preview" aria-label={`Close ${camera.label} tile preview`} onClick={() => toggleTilePreview(camera)} className="absolute right-1 top-1 grid h-7 w-7 place-items-center bg-black/75 text-white hover:bg-black"><X size={14} /></button>}
                      <CameraTransformControls sourceKey={camera.cameraKey} />
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1">
                      <button type="button" title={`Rename ${camera.label}`} aria-label={`Rename ${camera.label}`} onClick={() => { setLabelDraft(camera.label); setRenamingId(camera.id); }} className="grid h-9 w-full place-items-center border border-slate-700 bg-slate-950/60 text-slate-300 transition hover:border-slate-500 hover:text-white"><Pencil size={14} /></button>
                      <button type="button" onClick={() => { const opening = messageCameraId !== camera.id; setMessageCameraId(opening ? camera.id : ''); setMessageDraft(''); if (opening) setUnreadCameraMessages(previous => ({ ...previous, [camera.id]: false })); }} className={`grid h-9 w-full place-items-center border transition ${unreadCameraMessages[camera.id] ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500 hover:text-white'}`} aria-label={unreadCameraMessages[camera.id] ? `New message from ${camera.label}; open chat` : `Chat with ${camera.label}`} title={unreadCameraMessages[camera.id] ? 'New message' : 'Chat'}><MessageSquare size={14} /></button>
                      <button type="button" onClick={() => toggleTilePreview(camera)} aria-label={tilePreviewEnabled ? `Hide ${camera.label} tile preview` : `Show ${camera.label} tile preview`} title={tilePreviewEnabled ? 'Hide tile preview' : 'Show tile preview'} className={`grid h-9 w-full place-items-center border transition ${tilePreviewEnabled ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}>{tilePreviewEnabled ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                      <button type="button" onClick={() => addPipSource({ id: camera.id, transformKey: camera.cameraKey, sourceType: 'remote', cameraId: camera.id })} aria-label={`${pipDraft.some(source => source.id === camera.id) ? 'Remove from' : 'Add to'} PiP draft: ${camera.label}`} title={`${pipDraft.some(source => source.id === camera.id) ? 'Remove from' : 'Add to'} PiP draft`} className={`grid h-9 w-full place-items-center border transition ${pipDraft.some(source => source.id === camera.id) ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-950/60 text-slate-300 hover:border-cyan-700 hover:text-white'}`}><Layers size={14} /></button>
                      <button type="button" onClick={event => { event.stopPropagation(); chooseProgram(camera); }} title="Take source live" aria-label={`Take ${camera.label} live`} className={`col-span-4 inline-flex h-9 min-w-0 items-center justify-center gap-1 border px-2 text-xs font-bold transition ${isProgram ? 'border-rose-400/70 bg-rose-600/80 text-white' : 'border-cyan-700/70 bg-cyan-900/60 text-cyan-100 hover:border-cyan-400 hover:bg-cyan-800'}`}>{isProgram ? <Check size={14} /> : <Radio size={14} />}{isProgram ? 'Live' : 'Take live'}</button>
                    </div>
                    {(camera.cameraOptions?.length ?? 0) > 0 && <div className="mt-2 grid gap-2 border-t border-slate-800 pt-2">
                      <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Phone camera
                        <select value={cameraSelections[camera.id] || camera.cameraOptions?.[0]?.id || ''} onChange={event => selectPhoneCamera(camera, event.target.value)} onPointerDown={event => event.stopPropagation()} className="mt-1 min-h-9 w-full border border-slate-700 bg-slate-950 px-2 text-xs text-white">
                          {camera.cameraOptions?.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                        </select>
                      </label>
                      <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Zoom · {Math.round((cameraZoomLevels[camera.id] || 0) * 100)}%
                        <input type="range" min="0" max="1" step="0.01" value={cameraZoomLevels[camera.id] || 0} onChange={event => setPhoneCameraZoom(camera, Number(event.target.value))} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} aria-label={`Zoom ${camera.label}`} className="mt-1 w-full accent-cyan-500" />
                      </label>
                    </div>}
                  </article>
                );
              })}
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
              {mediaSources.map(source => {
                const sourceKey = `media:${source.id}`;
                const isPreview = previewCameraId === sourceKey;
                const isProgram = programMediaId === source.id;
                const currentItem = source.items[source.activeIndex];
                return <article key={source.id} {...sourceCardProps(sourceKey, () => previewMediaSource(source), () => chooseMediaProgram(source))} className={`min-w-0 cursor-pointer border p-1 transition-colors ${isProgram ? 'border-rose-400/70 bg-rose-500/10' : isPreview ? 'border-amber-300/70 bg-amber-400/10' : 'border-slate-800 bg-slate-900'}`}>
                  <header className="flex min-w-0 items-center gap-1.5"><span className="grid h-7 w-7 shrink-0 place-items-center bg-slate-800 text-[11px] font-bold text-white">{orderedSourceKeys.indexOf(sourceKey) + 1}</span><span className="min-w-0 flex-1 truncate text-sm" title={source.name}>{source.name}</span>{isProgram && <span className="bg-rose-800/80 px-2 py-1 text-[10px] font-bold uppercase text-rose-100">Live</span>}{isPreview && <span className="bg-amber-700/80 px-2 py-1 text-[10px] font-bold uppercase text-amber-100">Preview</span>}<button type="button" title={`Remove ${source.name}`} aria-label={`Remove ${source.name}`} onClick={() => removeMediaSource(source.id)} className="grid h-7 w-7 place-items-center text-slate-400 hover:bg-red-950 hover:text-white"><X size={14} /></button></header>
                  <div className="relative mt-1.5 aspect-[16/9] overflow-hidden border border-slate-800 bg-black" title="Click to preview; double-click to take live">
                    {source.type === 'image' && currentItem && <img src={currentItem.src} alt={source.name} className={`h-full w-full ${source.fit === 'boxed' ? 'p-[8%]' : ''}`} style={{ objectFit: source.fit === 'boxed' ? 'contain' : source.fit, backgroundColor: source.fit === 'boxed' ? '#000' : undefined }} />}
                    {(source.type === 'video' || source.type === 'network') && <MediaSourceVideo source={source} mutedOverride className="h-full w-full" onAdvance={activeIndex => updateMediaSource(source.id, { activeIndex })} />}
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
              {visibleDeviceCameras.length === 0 && deviceCameras.length === 0 && <p className="self-center px-2 text-[11px] text-slate-500">No device cameras detected.</p>}
            </div>
          </section>
        </section>
      </div>
      {settingsOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="camera-settings-title" className="my-auto w-full max-w-2xl border border-slate-700 bg-slate-950 shadow-2xl">
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><Settings2 className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="camera-settings-title" className="text-base font-bold">Connection settings</h2><p className="text-xs text-slate-400">Camera network, phone invitations, and display backgrounds</p></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close connection settings" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
          <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
            <section className="border border-slate-800 bg-slate-900/60 p-3">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Connection mode</h3>
              <div className="grid grid-cols-3 gap-2"><button type="button" onClick={() => void chooseMode('local')} className={`inline-flex min-h-9 items-center justify-center gap-2 border text-xs font-bold transition ${mode === 'local' ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'}`}><Radio size={14} />Local Wi-Fi</button><button type="button" onClick={() => void chooseMode('local-https')} className={`inline-flex min-h-9 items-center justify-center gap-2 border text-xs font-bold transition ${mode === 'local-https' ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'}`}><ShieldCheck size={14} />Local HTTPS</button><button type="button" onClick={() => void chooseMode('online')} className={`inline-flex min-h-9 items-center justify-center gap-2 border text-xs font-bold transition ${mode === 'online' ? 'border-cyan-500 bg-cyan-900/40 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'}`}><Link2 size={14} />Online</button></div>
              {(mode === 'local' || mode === 'local-https') && <label className="mt-3 block text-[11px] font-semibold text-slate-400">Wi-Fi network<select value={selectedLanInterface} onChange={event => setSelectedLanInterface(Number(event.target.value))} className="mt-1 min-h-9 w-full border border-slate-700 bg-slate-950 px-2 text-xs text-white">{(mode === 'local-https' ? serverStatus?.httpsUrls : serverStatus?.urls)?.map((item, index) => <option key={`${item.interface}-${item.address}`} value={index}>{item.interface} · {item.address}</option>)}</select></label>}
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Local Wi-Fi is fast but HTTP. Local HTTPS works on iPhone Safari without internet after one certificate install. Online uses Cloudflare and needs internet.</p>
            </section>
            <section className="border border-slate-800 bg-slate-900/60 p-3"><h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Phone camera</h3><p className="text-xs leading-relaxed text-slate-400">Connect a phone as a camera-only source using its invitation QR code.</p><button type="button" onClick={async () => { if (!cameraInviteUrl) await chooseMode(mode); setCopyStatus(''); setSettingsOpen(false); setInviteOpen(true); }} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 bg-cyan-800 px-3 text-xs font-bold transition hover:bg-cyan-700"><QrCode size={16} />Show connection details</button></section>
            {mode === 'online' && <section className="border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2"><div className="flex flex-wrap items-center gap-2 text-xs font-semibold">{tunnelBusy && <Loader2 className="h-4 w-4 animate-spin" />}{tunnel.running ? 'Online tunnel active' : tunnelBusy ? tunnel.stage || 'Starting secure tunnel...' : 'Online tunnel stopped'}{onlineAccessPin && <span className="text-amber-200">PIN: <strong className="font-mono tracking-widest">{onlineAccessPin}</strong></span>}</div>{tunnel.error && <p role="alert" className="mt-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-xs text-red-300">{tunnel.error}</p>}{tunnel.running && <button type="button" onClick={() => void stopOnline()} className="mt-2 min-h-8 border border-red-800 px-3 text-xs font-bold text-red-200 transition hover:bg-red-900/50">Stop and release tunnel</button>}</section>}
            {mode === 'local-https' && <section className="border border-cyan-800/60 bg-cyan-950/30 p-3 sm:col-span-2"><h3 className="flex items-center gap-2 text-xs font-bold text-cyan-100"><ShieldCheck size={15} />iPhone certificate setup</h3><p className="mt-2 text-[11px] leading-relaxed text-slate-300">Install MediaGuy's local root certificate once on the iPhone. It allows Safari to open the camera page securely on your LAN.</p><ol className="mt-2 list-decimal space-y-1 pl-5 text-[11px] leading-relaxed text-slate-400"><li>Tap Download certificate below.</li><li>Allow the profile download, then Settings → Profile Downloaded → Install.</li><li>Settings → General → About → Certificate Trust Settings → enable MediaGuy LAN Root.</li></ol><button type="button" disabled={!certificateUrl || !serverStatus?.certificateAvailable} onClick={() => void window.electronAPI?.remoteCertificateDownload?.(certificateUrl)} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 bg-cyan-800 px-3 text-xs font-bold transition hover:bg-cyan-700 disabled:opacity-40"><ShieldCheck size={15} />Download certificate</button></section>}
            <section className="border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">Visible device cameras</h3>
              <p className="mb-2 text-[10px] text-slate-400">Number keys preview sources; press 1 then 1 for the first source live, or double-click its number.</p>
              {deviceCameras.length === 0 ? <p className="text-xs text-slate-400">Refresh cameras to discover attached webcams and USB cameras.</p> : <div className="grid gap-1 sm:grid-cols-2">{deviceCameras.map(camera => <label key={camera.deviceId} className="flex min-h-9 items-center gap-2 border border-slate-700 bg-slate-950/60 px-2 text-xs text-slate-200"><input type="checkbox" checked={!hiddenDeviceIds.has(camera.deviceId)} onChange={() => toggleDeviceVisibility(camera.deviceId)} className="h-4 w-4 accent-cyan-500" /><span className="truncate">{camera.label}</span></label>)}</div>}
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
          <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><ExternalLink className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="youtube-source-title" className="text-base font-bold">Add YouTube source</h2><p className="text-xs text-slate-400">Paste a YouTube video or playlist URL.</p></div><button type="button" onClick={() => setYoutubeModalOpen(false)} aria-label="Close YouTube source" className="grid h-9 w-9 place-items-center text-slate-300 hover:bg-slate-800"><X size={17} /></button></header>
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
    </main>
    {inviteOpen && <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setInviteOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="camera-invite-title" className="my-auto w-full max-w-3xl border border-slate-700 bg-slate-950 shadow-2xl"><header className="flex items-center gap-3 border-b border-slate-800 px-4 py-3 sm:px-5"><Camera className="h-5 w-5 text-cyan-300" /><div className="min-w-0 flex-1"><h2 id="camera-invite-title" className="text-base font-bold">Connect a phone camera</h2><p className="text-xs text-slate-400">Scan the code with the phone that will provide video.</p></div><button type="button" onClick={() => setInviteOpen(false)} aria-label="Close connection details" className="grid h-10 w-10 place-items-center text-slate-300 hover:bg-slate-800"><X size={18} /></button></header><div className="grid gap-5 p-4 sm:grid-cols-[minmax(260px,1fr)_minmax(0,1.1fr)] sm:p-5">{qrDataUrl ? <div className="grid place-items-center bg-white p-3 sm:p-5"><img src={qrDataUrl} alt="Camera-only connection QR code" className="block h-auto w-full" /></div> : <div className="grid min-h-64 place-items-center border border-slate-800 text-center text-sm text-slate-400">{tunnelBusy ? 'Preparing secure connection...' : 'Connection link is not ready yet.'}</div>}<div className="flex min-w-0 flex-col"><h3 className="font-bold text-cyan-100">Send the camera invitation</h3><p className="mt-2 text-sm leading-relaxed text-slate-300">The QR opens the camera-only page directly. Local HTTPS is the offline, same-network option for iPhone Safari; Online uses Cloudflare and needs internet.</p><label className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Camera link</label><textarea readOnly value={cameraInviteUrl} rows={3} onFocus={event => event.currentTarget.select()} className="mt-1 w-full resize-none break-all border border-slate-700 bg-slate-900 p-2 font-mono text-xs leading-relaxed text-slate-300" /><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void copyInvite()} disabled={!cameraInviteUrl} className="inline-flex min-h-10 items-center gap-2 bg-slate-800 px-3 text-xs font-bold hover:bg-slate-700 disabled:opacity-40"><Copy size={14} />Copy link</button><button type="button" onClick={() => window.electronAPI?.openExternalUrl?.(whatsappUrl)} disabled={!whatsappUrl} className="inline-flex min-h-10 items-center gap-2 bg-emerald-700 px-3 text-xs font-bold hover:bg-emerald-600 disabled:opacity-40"><ExternalLink size={14} />Share with WhatsApp</button></div>{copyStatus && <p role="status" className="mt-2 flex items-center gap-1.5 text-xs text-emerald-300"><CheckCircle2 size={14} />{copyStatus}</p>}<p className="mt-4 border-t border-slate-800 pt-3 text-xs leading-relaxed text-slate-500">Local Wi-Fi: HTTP, same network. Local HTTPS: install the local root certificate once, then use the HTTPS QR without internet. Online: leave the tunnel running while a camera is connected.</p>{mode === 'local-https' && certificateUrl && serverStatus?.certificateAvailable && <section className="mt-4 border border-cyan-800/60 bg-cyan-950/30 p-3"><h4 className="flex items-center gap-2 text-xs font-bold text-cyan-100"><ShieldCheck size={14} />iPhone certificate setup</h4><div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr]"><div className="grid place-items-center bg-white p-2">{certificateQrDataUrl ? <img src={certificateQrDataUrl} alt="Certificate download QR" className="h-auto w-full" /> : <span className="text-[10px] text-slate-600">Preparing QR...</span>}</div><div><p className="text-[11px] leading-relaxed text-slate-300">Scan this QR on the iPhone, allow the certificate profile, and install it.</p><ol className="mt-2 list-decimal space-y-1 pl-4 text-[10px] leading-relaxed text-slate-400"><li>Settings → Profile Downloaded → Install</li><li>Settings → General → About → Certificate Trust Settings</li><li>Enable MediaGuy LAN Root</li></ol></div></div><button type="button" onClick={() => void window.electronAPI?.remoteCertificateDownload?.(certificateUrl)} className="mt-3 inline-flex min-h-9 w-full items-center justify-center gap-2 bg-cyan-800 px-3 text-xs font-bold hover:bg-cyan-700"><ShieldCheck size={14} />Download certificate on this PC</button></section>}</div></div></section></div>}
    </>
  );
}
