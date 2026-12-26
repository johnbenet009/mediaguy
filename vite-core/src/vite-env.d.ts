/// <reference types="vite/client" />

interface Window {
	electronAPI?: {
		clearCache?: () => Promise<{ success: boolean; error?: string }>;
		getAppVersion?: () => Promise<string>;
		getAppUpdateStatus?: () => Promise<AppUpdateStatus>;
		checkForAppUpdates?: () => Promise<AppUpdateStatus>;
		downloadAppUpdate?: () => Promise<AppUpdateStatus>;
		installAppUpdate?: () => Promise<boolean>;
		openAppUpdateRelease?: () => Promise<boolean>;
		onAppUpdateStatus?: (callback: (status: AppUpdateStatus) => void) => () => void;
		openAdvancedMultiScreen?: () => void;
		getDisplays?: () => Promise<Array<{ id: number; label: string; isPrimary: boolean; isUsedByMainTimer: boolean }>>;
		requestStartupDisplay?: () => Promise<{ displayId: number } | null>;
		onDisplaysChanged?: (callback: (displays: Array<{ id: number; label: string; isPrimary: boolean; isUsedByMainTimer: boolean }>) => void) => () => void;
		checkInternetConnection?: () => Promise<{ online: boolean; checkedAt: number; checks?: Array<{ endpoint: string; online: boolean; status?: number; error?: string }> }>;
		getRhemaResourcePage?: (request: { type: 'hymns' | 'manuals'; query?: string; detailPath?: string }) => Promise<{ ok: boolean; html?: string; url?: string; error?: string }>;
		startChromeSpeechRecognition?: (request: { language: string; deviceLabel: string }) => Promise<{ selectedDevice: string; customTrack: boolean }>;
		stopChromeSpeechRecognition?: () => Promise<{ ok: boolean }>;
		openCopilotTokenPage?: () => Promise<void>;
		onSpeechRecognitionEvent?: (callback: (event: { type: 'start' | 'end' | 'error' | 'result'; error?: string; finalText?: string; interimText?: string }) => void) => () => void;
		openBibleProjection?: (displayId: number, options?: { allowReplace?: boolean; kind?: 'bible' | 'song' | 'video' }) => Promise<{ ok: boolean; conflict?: string; message?: string }>;
		openScheduledVideoProjection?: (displayId: number, playbackId: string) => Promise<{ ok: boolean; message?: string }>;
		stopScheduledVideoProjection?: (playbackId: string) => Promise<{ ok: boolean; restored?: boolean; message?: string }>;
		closeBibleProjection?: () => Promise<{ ok: boolean; message?: string }>;
		virtualCameraStart?: () => Promise<{ ok: boolean; running: boolean; message?: string }>;
		virtualCameraStop?: () => Promise<{ ok: boolean; running: boolean; message?: string }>;
		virtualCameraStatus?: () => Promise<{ ok: boolean; running: boolean }>;
		onBibleProjectionDisplayUnavailable?: (callback: (message?: string) => void) => () => void;
		navigateBibleProjection?: (direction: -1 | 1) => void;
		onBibleProjectionNavigate?: (callback: (direction: -1 | 1) => void) => () => void;
		typeBibleProjectionKey?: (key: string) => void;
		onBibleProjectionKey?: (callback: (key: string) => void) => () => void;
		onBibleProjectionClosed?: (callback: () => void) => () => void;
		onDisplayHandoff?: (callback: (route: 'timer' | 'bible') => void) => () => void;
		onDisplayOutputState?: (callback: (state: DisplayOutputState) => void) => () => void;
        openConfidenceMonitor?: () => Promise<{ ok: boolean }>;
        getOutputContext?: () => Promise<{ displayId: number | null; route: 'timer' | 'bible' }>;
        publishProjectionScene?: (scene: Record<string, unknown> | null) => void;
        getProjectionScene?: () => Promise<Record<string, unknown> | null>;
        onProjectionScene?: (callback: (scene: Record<string, unknown> | null) => void) => () => void;
		getDisplayOutputState?: () => Promise<DisplayOutputState>;
		windowMinimize?: () => void;
		windowToggleMaximize?: () => void;
		windowClose?: () => void;
		windowIsMaximized?: () => Promise<boolean>;
		closeAllDisplays?: () => Promise<{ ok: boolean; message?: string }>;
		openTimerDisplay?: (displayId: number, startupSplash?: boolean, options?: { allowReplace?: boolean }) => Promise<{ ok: boolean; conflict?: string; message?: string }>;
		closeTimerDisplay?: () => Promise<{ ok: boolean; message?: string }>;
		onTimerDisplayUnavailable?: (callback: (message?: string) => void) => () => void;
		onTimerDisplayClosed?: (callback: () => void) => () => void;
		testDisplay?: (displayId: number, displayType?: 'timer' | 'bible') => Promise<{ ok: boolean; message?: string }>;
		getCopilotTokenStatus?: () => Promise<{ configured: boolean; encryptionAvailable: boolean }>;
		saveCopilotToken?: (token: string) => Promise<{ ok: boolean; error?: string }>;
		clearCopilotToken?: () => Promise<{ ok: boolean }>;
		analyzeChurchTranscript?: (request: { transcript: string }) => Promise<{ text: string; provider?: string }>;
		saveGeminiKey?: (key: string) => Promise<{ ok: boolean; error?: string }>;
		saveOpenAIKey?: (key: string) => Promise<{ ok: boolean; error?: string }>;
		saveOpenRouterKey?: (key: string) => Promise<{ ok: boolean; error?: string }>;
		getAiProviderStatus?: () => Promise<{ copilot: boolean; gemini: boolean; openai: boolean; openrouter: boolean; encryptionAvailable: boolean }>;
		savePromptTemplate?: (template: { id?: string; name: string; prompt: string; isDefault?: boolean }) => Promise<{ ok: boolean; error?: string }>;
		getPromptTemplates?: () => Promise<Array<{ id: string; name: string; prompt: string; isDefault?: boolean }>>;
		deletePromptTemplate?: (id: string) => Promise<{ ok: boolean; error?: string }>;
		exportSettings?: () => Promise<{ version: number; exportedAt: string; settings: Record<string, unknown>; promptTemplates: Array<{ id: string; name: string; prompt: string; isDefault?: boolean }>; providerKeys: Record<string, string | null> }>;
		importSettings?: (data: { version: number; settings?: Record<string, unknown>; promptTemplates?: Array<{ id: string; name: string; prompt: string; isDefault?: boolean }> }) => Promise<{ ok: boolean; error?: string }>;
		saveSelectedDisplay?: (displayId: number | null) => Promise<{ ok: boolean; message?: string }>;
        socialMetaStatus?: () => Promise<import('./components/SocialPlanner').MetaResponse>;
        socialMetaConnect?: (token:string) => Promise<import('./components/SocialPlanner').MetaResponse>;
        socialMetaSelect?: (id:string) => Promise<import('./components/SocialPlanner').MetaResponse>;
        socialMetaDisconnect?: () => Promise<import('./components/SocialPlanner').MetaResponse>;
        socialMetaPublish?: (request:{accountId:string;platform:string;caption:string;image?:string;imageUrl?:string;when?:string}) => Promise<import('./components/SocialPlanner').MetaResponse>;
        bibleStoreList?: () => Promise<Array<{ id: string; name: string }>>;
        bibleStoreRead?: (id: string) => Promise<import('./components/bibleTranslationStorage').StoredBibleTranslation | null>;
        bibleStoreSave?: (translation: import('./components/bibleTranslationStorage').StoredBibleTranslation, bundled?: boolean) => Promise<{ ok: boolean; error?: string }>;
        portableWorkspaceExport?: (payload: Record<string, unknown>) => Promise<{ ok: boolean; cancelled?: boolean; error?: string; path?: string }>;
        portableWorkspaceRead?: () => Promise<{ ok: boolean; cancelled?: boolean; error?: string; payload?: { version: number; settings: Record<string, unknown>; preferences: Record<string, string> } }>;
		dbGet?: (key: string) => Promise<string | null>;
		dbSet?: (key: string, value: unknown) => Promise<{ ok: boolean; error?: string }>;
		dbGetAll?: () => Promise<Record<string, unknown>>;
		saveCameraCapture?: (data:string,label:string)=>Promise<{id:string;name:string;src:string;createdAt:number}>;
		selectCameraMedia?: (mediaType: 'image' | 'video') => Promise<Array<{ name: string; src: string }>>;
		remoteStart?: () => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		getYouTubePlayerUrl?: () => Promise<string>;
		remoteHttpsStart?: (options?: {trusted?: boolean; hostname?: string; importFiles?: boolean}) => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteHttpsStop?: () => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteCertificateDownload?: (url?: string) => Promise<{ ok: boolean; error?: string }>;
		remoteStop?: () => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteStatus?: () => Promise<RemoteServerStatus>;
		remoteSetPin?: (pin: string) => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteTunnelStart?: () => Promise<{ ok: boolean; running: boolean; url: string; error: string; accessPin: string }>;
		remoteTunnelStop?: () => Promise<{ ok: boolean; running: boolean; url: string; error: string; accessPin: string }>;
		remoteTunnelStatus?: () => Promise<{ running: boolean; url: string; error: string; accessPin: string }>;
		onRemoteTunnelStatus?: (callback: (status: { running: boolean; url: string; error: string; accessPin: string; stage: string }) => void) => () => void;
        mediaRelay?: (message: { requestId: string; sourceId: string; type: 'offer' | 'answer' | 'close' | 'unavailable' | 'quality' | 'candidate'; candidate?: RTCIceCandidateInit; quality?: {width:number;height:number;fps:number}; description?: RTCSessionDescriptionInit; target?: number }) => void;
        onMediaRelay?: (callback: (message: { requestId: string; sourceId: string; type: 'offer' | 'answer' | 'close' | 'unavailable' | 'quality' | 'candidate'; candidate?: RTCIceCandidateInit; quality?: {width:number;height:number;fps:number}; description?: RTCSessionDescriptionInit; from?: number; target?: number }) => void) => () => void;
		remotePublish?: (state: Record<string, unknown>) => void;
		remoteSendSignal?: (target: string, payload: Record<string, unknown>) => void;
		onRemoteSignal?: (callback: (signal: { from: string; payload: Record<string, unknown> }) => void) => () => void;
		getLocalDisplayState?: () => Promise<Record<string, unknown>>;
		onLocalDisplayState?: (callback: (state: Record<string, unknown>) => void) => () => void;
		localSendSignal?: (target: string, payload: Record<string, unknown>) => void;
		onLocalSignal?: (callback: (signal: { from: string; payload: Record<string, unknown> }) => void) => () => void;
		onRemoteCommand?: (callback: (command: import('./types').RemoteCommand) => void) => () => void;
		onRemoteClientsChanged?: (callback: (count: number) => void) => () => void;
		openExternalUrl?: (url: string) => void;
	};
}

interface AppUpdateStatus {
	status: 'idle' | 'unsupported' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'up-to-date' | 'error';
	installMode?: 'automatic' | 'manual';
	currentVersion?: string;
	version?: string;
	releaseName?: string;
	releaseNotes?: string;
	releaseDate?: string;
	percent?: number;
	message?: string;
	releaseUrl?: string;
}

interface DisplayOutputState {
	revision: number;
	outputs: Record<string, {
		kind: 'timer' | 'bible' | 'song' | 'video' | 'blank';
		status: 'opening' | 'live' | 'error' | 'closed';
		displayId: number;
		label?: string;
		message?: string | null;
		ownerId?: string;
	}>;
	lastError: string | null;
	updatedAt: number;
}

interface RemoteServerStatus {
	running: boolean;
	port: number | null;
	urls: Array<{ interface: string; address: string; url: string }>;
	clients: number;
	pinEnabled: boolean;
	accessPin?: string;
	cameraInviteToken?: string;
	httpsRunning?: boolean;
	httpsPort?: number | null;
	httpsUrls?: Array<{ interface: string; address: string; url: string }>;
	certificateAvailable?: boolean;
	certificateUrls?: Array<{ interface: string; address: string; url: string }>;
	certificateUrl?: string;
	trustedLanUrl?: string;
	certificateDetails?: { expiry: string; fingerprint: string } | null;
}
