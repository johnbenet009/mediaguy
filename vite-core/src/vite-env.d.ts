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
		openBibleProjection?: (displayId: number) => void;
		closeBibleProjection?: () => void;
		navigateBibleProjection?: (direction: -1 | 1) => void;
		onBibleProjectionNavigate?: (callback: (direction: -1 | 1) => void) => () => void;
		typeBibleProjectionKey?: (key: string) => void;
		onBibleProjectionKey?: (callback: (key: string) => void) => () => void;
		onBibleProjectionClosed?: (callback: () => void) => () => void;
		windowMinimize?: () => void;
		windowToggleMaximize?: () => void;
		windowClose?: () => void;
		windowIsMaximized?: () => Promise<boolean>;
		closeAllDisplays?: () => void;
		openTimerDisplay?: (displayId: number, startupSplash?: boolean) => void;
		closeTimerDisplay?: () => void;
		testDisplay?: (displayId: number, displayType?: 'timer' | 'bible') => void;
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
		saveSelectedDisplay?: (displayId: number) => void;
		dbGet?: (key: string) => Promise<string | null>;
		dbSet?: (key: string, value: unknown) => Promise<{ ok: boolean; error?: string }>;
		dbGetAll?: () => Promise<Record<string, unknown>>;
		selectCameraMedia?: (mediaType: 'image' | 'video') => Promise<Array<{ name: string; src: string }>>;
		remoteStart?: () => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteStop?: () => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteStatus?: () => Promise<RemoteServerStatus>;
		remoteSetPin?: (pin: string) => Promise<RemoteServerStatus & { ok: boolean; error?: string }>;
		remoteTunnelStart?: () => Promise<{ ok: boolean; running: boolean; url: string; error: string; accessPin: string }>;
		remoteTunnelStop?: () => Promise<{ ok: boolean; running: boolean; url: string; error: string; accessPin: string }>;
		remoteTunnelStatus?: () => Promise<{ running: boolean; url: string; error: string; accessPin: string }>;
		onRemoteTunnelStatus?: (callback: (status: { running: boolean; url: string; error: string; accessPin: string; stage: string }) => void) => () => void;
		remotePublish?: (state: Record<string, unknown>) => void;
		remoteSendSignal?: (target: string, payload: Record<string, unknown>) => void;
		onRemoteSignal?: (callback: (signal: { from: string; payload: Record<string, unknown> }) => void) => () => void;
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

interface RemoteServerStatus {
	running: boolean;
	port: number | null;
	urls: Array<{ interface: string; address: string; url: string }>;
	clients: number;
	pinEnabled: boolean;
	accessPin?: string;
	cameraInviteToken?: string;
}
