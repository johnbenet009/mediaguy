const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    onOperatorDialog: callback => {
        const listener = (_event, request) => callback(request);
        ipcRenderer.on('operator-dialog-request', listener);
        return () => ipcRenderer.removeListener('operator-dialog-request', listener);
    },
    respondOperatorDialog: (id, accepted) => ipcRenderer.send('operator-dialog-response', { id, accepted }),
    clearCache: () => ipcRenderer.invoke('clear-cache'),
    getYouTubePlayerUrl: () => ipcRenderer.invoke('youtube-player-url'),
    getAppVersion: () => ipcRenderer.invoke('app-version'),
    getAppUpdateStatus: () => ipcRenderer.invoke('app-update-current'),
    checkForAppUpdates: () => ipcRenderer.invoke('app-update-check'),
    downloadAppUpdate: () => ipcRenderer.invoke('app-update-download'),
    installAppUpdate: () => ipcRenderer.invoke('app-update-install'),
    openAppUpdateRelease: () => ipcRenderer.invoke('app-update-open-release'),
    onAppUpdateStatus: (callback) => {
        const listener = (event, status) => callback(status);
        ipcRenderer.on('app-update-status', listener);
        return () => ipcRenderer.removeListener('app-update-status', listener);
    },
    openAdvancedMultiScreen: () => ipcRenderer.send('open-advanced-multiscreen'),
    getDisplays: () => ipcRenderer.invoke('get-displays'),
    requestStartupDisplay: () => ipcRenderer.invoke('startup-display-request'),
    onDisplaysChanged: (callback) => {
        const listener = (event, displays) => callback(displays);
        ipcRenderer.on('displays-changed', listener);
        return () => ipcRenderer.removeListener('displays-changed', listener);
    },
    checkInternetConnection: () => ipcRenderer.invoke('check-internet-connection'),
    getRhemaResourcePage: (request) => ipcRenderer.invoke('getrhema-resource-page', request),
    translateLiveCaption: request => ipcRenderer.invoke('translate-live-caption', request),
    prepareChromeSpeech: () => ipcRenderer.invoke('prepare-chrome-speech'),
    startChromeSpeechRecognition: (request) => ipcRenderer.invoke('start-chrome-speech-recognition', request),
    stopChromeSpeechRecognition: () => ipcRenderer.invoke('stop-chrome-speech-recognition'),
    openCopilotTokenPage: () => ipcRenderer.invoke('open-copilot-token-page'),
    onSpeechRecognitionEvent: (callback) => {
        const listener = (event, data) => callback(data);
        ipcRenderer.on('speech-recognition-event', listener);
        return () => ipcRenderer.removeListener('speech-recognition-event', listener);
    },
    openBibleProjection: (displayId, options) => ipcRenderer.invoke('open-bible-projection', displayId, options),
    openScheduledVideoProjection: (displayId, playbackId) => ipcRenderer.invoke('open-scheduled-video-projection', displayId, playbackId),
    stopScheduledVideoProjection: (playbackId) => ipcRenderer.invoke('stop-scheduled-video-projection', playbackId),
    closeBibleProjection: () => ipcRenderer.invoke('close-bible-projection'),
    virtualCameraStart: () => ipcRenderer.invoke('virtual-camera-start'),
    virtualCameraStop: () => ipcRenderer.invoke('virtual-camera-stop'),
    virtualCameraStatus: () => ipcRenderer.invoke('virtual-camera-status'),
    onBibleProjectionDisplayUnavailable: (callback) => {
        const listener = (event, message) => callback(message);
        ipcRenderer.on('bible-projection-display-unavailable', listener);
        return () => ipcRenderer.removeListener('bible-projection-display-unavailable', listener);
    },
    navigateBibleProjection: (direction) => ipcRenderer.send('navigate-bible-projection', direction),
    onBibleProjectionNavigate: (callback) => {
        const listener = (event, direction) => callback(direction);
        ipcRenderer.on('bible-projection-navigate', listener);
        return () => ipcRenderer.removeListener('bible-projection-navigate', listener);
    },
    typeBibleProjectionKey: (key) => ipcRenderer.send('type-bible-projection-key', key),
    onBibleProjectionKey: (callback) => {
        const listener = (event, key) => callback(key);
        ipcRenderer.on('bible-projection-key', listener);
        return () => ipcRenderer.removeListener('bible-projection-key', listener);
    },
    onBibleProjectionClosed: (callback) => {
        const listener = () => callback();
        ipcRenderer.on('bible-projection-closed', listener);
        return () => ipcRenderer.removeListener('bible-projection-closed', listener);
    },
    onDisplayHandoff: (callback) => {
        const listener = (event, route) => callback(route);
        ipcRenderer.on('display-handoff', listener);
        return () => ipcRenderer.removeListener('display-handoff', listener);
    },
    onDisplayOutputState: (callback) => {
        const listener = (event, state) => callback(state);
        ipcRenderer.on('display-output-state', listener);
        return () => ipcRenderer.removeListener('display-output-state', listener);
    },
    openConfidenceMonitor: displayId => ipcRenderer.invoke('open-confidence-monitor', displayId),
    closeConfidenceMonitor: () => ipcRenderer.invoke('close-confidence-monitor'),
    getOutputContext: () => ipcRenderer.invoke('get-output-context'),
    publishProjectionScene: scene => ipcRenderer.send('projection-scene', scene),
    getProjectionScene: () => ipcRenderer.invoke('get-projection-scene'),
    onProjectionScene: callback => {
        const listener = (_event, scene) => callback(scene);
        ipcRenderer.on('projection-scene', listener);
        return () => ipcRenderer.removeListener('projection-scene', listener);
    },
    getDisplayOutputState: () => ipcRenderer.invoke('display-output-state'),
    windowMinimize: () => ipcRenderer.send('window:minimize'),
    windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    windowClose: () => ipcRenderer.send('window:close'),
    windowIsMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    closeAllDisplays: () => ipcRenderer.invoke('close-all-displays'),
    openTimerDisplay: (displayId, startupSplash = false, options) => ipcRenderer.invoke('open-timer-display', displayId, startupSplash, options),
    closeTimerDisplay: () => ipcRenderer.invoke('close-timer-display'),
    onTimerDisplayUnavailable: (callback) => {
        const listener = (event, message) => callback(message);
        ipcRenderer.on('timer-display-unavailable', listener);
        return () => ipcRenderer.removeListener('timer-display-unavailable', listener);
    },
    onTimerDisplayClosed: (callback) => {
        const listener = () => callback();
        ipcRenderer.on('timer-display-closed', listener);
        return () => ipcRenderer.removeListener('timer-display-closed', listener);
    },
    testDisplay: (displayId, displayType) => ipcRenderer.invoke('test-display', displayId, displayType),
    getCopilotTokenStatus: () => ipcRenderer.invoke('copilot-token-status'),
    saveCopilotToken: (token) => ipcRenderer.invoke('save-copilot-token', token),
    clearCopilotToken: () => ipcRenderer.invoke('clear-copilot-token'),
    analyzeChurchTranscript: (request) => ipcRenderer.invoke('analyze-church-transcript', request),
    saveGeminiKey: (key) => ipcRenderer.invoke('save-gemini-key', key),
    saveOpenAIKey: (key) => ipcRenderer.invoke('save-openai-key', key),
    saveOpenRouterKey: (key) => ipcRenderer.invoke('save-openrouter-key', key),
    getAiProviderModels: (provider) => ipcRenderer.invoke('ai-provider-models', provider),
    getOpenRouterModels: () => ipcRenderer.invoke('openrouter-models'),
    getAiProviderStatus: () => ipcRenderer.invoke('ai-provider-status'),
    savePromptTemplate: (template) => ipcRenderer.invoke('save-prompt-template', template),
    getPromptTemplates: () => ipcRenderer.invoke('get-prompt-templates'),
    deletePromptTemplate: (id) => ipcRenderer.invoke('delete-prompt-template', id),
    exportSettings: () => ipcRenderer.invoke('export-settings'),
    importSettings: (data) => ipcRenderer.invoke('import-settings', data),
    saveSelectedDisplay: (displayId) => ipcRenderer.invoke('save-selected-display', displayId),
    socialMetaStatus: () => ipcRenderer.invoke('social-meta-status'),
    socialMetaConnect: token => ipcRenderer.invoke('social-meta-connect', token),
    socialMetaSelect: id => ipcRenderer.invoke('social-meta-select', id),
    socialMetaDisconnect: () => ipcRenderer.invoke('social-meta-disconnect'),
    socialMetaPublish: request => ipcRenderer.invoke('social-meta-publish', request),
    bibleStoreList: () => ipcRenderer.invoke('bible-store-list'),
    bibleStoreRead: id => ipcRenderer.invoke('bible-store-read', id),
    bibleStoreSave: (translation, bundled) => ipcRenderer.invoke('bible-store-save', translation, bundled),
    portableWorkspaceExport: payload => ipcRenderer.invoke('portable-workspace-export', payload),
    portableWorkspaceRead: () => ipcRenderer.invoke('portable-workspace-read'),
    dbGet: (key) => ipcRenderer.invoke('db-get', key),
    dbSet: (key, value) => ipcRenderer.invoke('db-set', key, value),
    dbGetAll: () => ipcRenderer.invoke('db-get-all'),
    selectCameraMedia: (mediaType) => ipcRenderer.invoke('camera-media-select', mediaType),
    checkMediaSources: sources => ipcRenderer.invoke('check-media-sources',sources),
    remoteRotateCameraInvite: () => ipcRenderer.invoke('remote-rotate-camera-invite'),
    remoteDisconnectClient: id => ipcRenderer.invoke('remote-disconnect-client', id),
    remoteStart: () => ipcRenderer.invoke('remote-server-start'),
    remoteHttpsStart: (options) => ipcRenderer.invoke('remote-https-start', options),
    remoteHttpsStop: () => ipcRenderer.invoke('remote-https-stop'),
    remoteCertificateDownload: (url) => ipcRenderer.invoke('remote-certificate-download', url),
    remoteStop: () => ipcRenderer.invoke('remote-server-stop'),
    remoteStatus: () => ipcRenderer.invoke('remote-server-status'),
    remoteSetPin: (pin) => ipcRenderer.invoke('remote-server-set-pin', pin),
    remoteTunnelStart: () => ipcRenderer.invoke('remote-tunnel-start'),
    remoteTunnelStop: () => ipcRenderer.invoke('remote-tunnel-stop'),
    remoteTunnelStatus: () => ipcRenderer.invoke('remote-tunnel-status'),
    onRemoteTunnelStatus: (callback) => {
        const listener = (event, status) => callback(status);
        ipcRenderer.on('remote-tunnel-status', listener);
        ipcRenderer.send('remote-tunnel-status-subscribe');
        return () => ipcRenderer.removeListener('remote-tunnel-status', listener);
    },
    writeLocalCameraFrame: (sourceId, frame) => ipcRenderer.send('local-camera-frame-write', sourceId, frame),
    readLocalCameraFrame: (sourceId, since) => ipcRenderer.invoke('local-camera-frame-read', sourceId, since),
    onLocalCameraFrameDemand: callback => {
        const listener = (_event, sourceId) => callback(sourceId);
        ipcRenderer.on('local-camera-frame-demand', listener);
        return () => ipcRenderer.removeListener('local-camera-frame-demand', listener);
    },
    mediaRelay: (message) => ipcRenderer.send('media-relay', message),
    onMediaRelay: (callback) => {
        const listener = (_event, message) => callback(message);
        ipcRenderer.on('media-relay', listener);
        return () => ipcRenderer.removeListener('media-relay', listener);
    },
    remotePublish: (state) => ipcRenderer.send('remote-publish-state', state),
    remoteSendSignal: (target, payload) => ipcRenderer.send('remote-send-signal', target, payload),
    onRemoteSignal: (callback) => {
        const listener = (event, signal) => callback(signal);
        ipcRenderer.on('remote-signal', listener);
        return () => ipcRenderer.removeListener('remote-signal', listener);
    },
    getLocalDisplayState: () => ipcRenderer.invoke('local-display-state'),
    onLocalDisplayState: (callback) => {
        const listener = (event, state) => callback(state);
        ipcRenderer.on('local-display-state', listener);
        return () => ipcRenderer.removeListener('local-display-state', listener);
    },
    localSendSignal: (target, payload) => ipcRenderer.send('local-send-signal', target, payload),
    onLocalSignal: (callback) => {
        const listener = (event, signal) => callback(signal);
        ipcRenderer.on('local-signal', listener);
        return () => ipcRenderer.removeListener('local-signal', listener);
    },
    onRemoteCommand: (callback) => {
        const listener = (event, command) => callback(command);
        ipcRenderer.on('remote-command', listener);
        return () => ipcRenderer.removeListener('remote-command', listener);
    },
    onRemoteClientsChanged: (callback) => {
        const listener = (event, count) => callback(count);
        ipcRenderer.on('remote-clients-changed', listener);
        return () => ipcRenderer.removeListener('remote-clients-changed', listener);
    },
    openExternalUrl: (url) => ipcRenderer.send('open-external-url', url),
});
