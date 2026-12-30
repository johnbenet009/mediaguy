const { app, BrowserWindow, screen, dialog, nativeTheme, Menu, shell, powerSaveBlocker, ipcMain, safeStorage, session, net, protocol } = require('electron');
protocol.registerSchemesAsPrivileged([{ scheme: 'mediaguy-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const path = require('path');
const crypto = require('crypto');
const { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync, chmodSync } = require('fs');
const { spawn, spawnSync } = require('child_process');
const url = require('url');
const http = require('http');
const Database = require('better-sqlite3');
const { autoUpdater } = require('electron-updater');
const { secureStorageAvailable, atomicCredentialWrite } = require('./secure-credentials');
const { normalizeProviderModels, fetchProviderModels, resolveProviderModel, providerError, createOpenAICompletion } = require('./ai-models');
const { chooseProvider, fetchOpenRouterModels, resolveOpenRouterModel, createOpenRouterCompletion, openRouterError } = require('./openrouter-models');
const { isNewerStableVersion } = require('./update-release');
const remoteServer = require('./remote-server');
const { createYouTubePlayerServer } = require('./youtube-player-server');
const youtubePlayerServer = createYouTubePlayerServer(path.join(__dirname, 'youtube-player'));
const { ensureLocalHttpsCertificate, getLanAddresses } = require('./local-https');
const { prepareTrustedLan, normalizeTrustedHostname } = require('./trusted-lan-https');
const { createVirtualCameraController } = require('./virtual-camera');
const {
    shouldRestoreAssignedTimer,
    captureTimerDisplayReplacement,
    consumeTimerDisplayReplacement,
} = require('./timer-display-replacement');
const updatePublishConfig = { provider: 'github', owner: 'johnbenet009', repo: 'mediaguy', releaseType: 'release' };
const updateRepository = updatePublishConfig;

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.allowPrerelease = false;

let appUpdateState = { status: 'idle', currentVersion: app.getVersion() };
const getUpdateInstallMode = () => !app.isPackaged || (process.platform === 'linux' && !process.env.APPIMAGE) ? 'manual' : 'automatic';

const publishAppUpdateState = (patch) => {
    appUpdateState = { ...appUpdateState, installMode: getUpdateInstallMode(), ...patch, currentVersion: app.getVersion() };
    BrowserWindow.getAllWindows().forEach(window => {
        if (!window.isDestroyed()) window.webContents.send('app-update-status', appUpdateState);
    });
    return appUpdateState;
};

let displayOutputState = {
    revision: 0,
    outputs: {},
    lastError: null,
    updatedAt: Date.now(),
};

const publishDisplayOutputState = (patch = {}) => {
    displayOutputState = {
        ...displayOutputState,
        ...patch,
        revision: displayOutputState.revision + 1,
        updatedAt: Date.now(),
    };
    BrowserWindow.getAllWindows().forEach(window => {
        if (!window.isDestroyed()) window.webContents.send('display-output-state', displayOutputState);
    });
    try {
        remoteServer.publish({ displayOutputState });
    } catch {
        // Remote access is optional; local output state must work without it.
    }
    return displayOutputState;
};

const setDisplayOutput = (displayId, patch) => {
    const key = String(displayId);
    const previous = displayOutputState.outputs[key] || { kind: 'blank', status: 'closed', displayId, label: '' };
    const outputs = { ...displayOutputState.outputs, [key]: { ...previous, ...patch, displayId } };
    const nextError = patch.status === 'error' ? (patch.message || null) : (displayOutputState.lastError && displayOutputState.outputs[key] && displayOutputState.outputs[key].message === displayOutputState.lastError ? null : displayOutputState.lastError);
    return publishDisplayOutputState({ outputs, lastError: nextError });
};

const clearDisplayOutput = (displayId, expectedKind = null, expectedOwnerId = null) => {
    const outputs = { ...displayOutputState.outputs };
    const key = String(displayId);
    const current = outputs[key];
    const kindMatches = expectedKind === null ||
        (Array.isArray(expectedKind) ? expectedKind.includes(current?.kind) : current?.kind === expectedKind);
    if (!kindMatches || (expectedOwnerId && current?.ownerId !== expectedOwnerId)) {
        return displayOutputState;
    }
    delete outputs[key];
    const lastError = displayOutputState.lastError && current?.message === displayOutputState.lastError
        ? null
        : displayOutputState.lastError;
    return publishDisplayOutputState({ outputs, lastError });
};

const publishDisplayUnavailable = (channel, message) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, message);
};

const formatReleaseNotes = (notes) => {
    if (typeof notes === 'string') return notes.slice(0, 12000);
    if (Array.isArray(notes)) return notes.map(note => typeof note === 'string' ? note : note?.note || '').filter(Boolean).join('\n').slice(0, 12000);
    return '';
};

let githubReleaseCheckPromise;
const checkLatestGithubRelease = () => {
    if (githubReleaseCheckPromise) return githubReleaseCheckPromise;
    githubReleaseCheckPromise = (async () => {
        try {
            const response = await net.fetch(`https://api.github.com/repos/${updateRepository.owner}/${updateRepository.repo}/releases/latest`, {
                headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'MediaGuy-Updater' },
                signal: AbortSignal.timeout(15000),
            });
            let release;
            if (response.ok) {
                release = await response.json();
            } else if (response.status === 403) {
                const releasePage = await net.fetch(`https://github.com/${updateRepository.owner}/${updateRepository.repo}/releases/latest`, {
                    headers: { Accept: 'text/html', 'User-Agent': 'MediaGuy-Updater' },
                    signal: AbortSignal.timeout(15000),
                });
                if (!releasePage.ok) throw new Error(`GitHub API rate limit exceeded and release page returned HTTP ${releasePage.status}`);
                let releaseUrl;
                if (releasePage.url) {
                    try {
                        releaseUrl = new URL(releasePage.url);
                    } catch {
                        releaseUrl = null;
                    }
                }
                if (!releaseUrl) {
                    const locationHeader = releasePage.headers.get('location');
                    if (locationHeader) {
                        try {
                            releaseUrl = new URL(locationHeader, `https://github.com/${updateRepository.owner}/${updateRepository.repo}/releases/latest`);
                        } catch {
                            releaseUrl = null;
                        }
                    }
                }
                if (!releaseUrl?.pathname.match(/\/releases\/tag\/[^/]+$/)) {
                    const releasePageHtml = await releasePage.text();
                    const tagMatch = releasePageHtml.match(/\/releases\/tag\/([^"'<>?#/\s]+)/i);
                    if (tagMatch) releaseUrl = new URL(`https://github.com/${updateRepository.owner}/${updateRepository.repo}/releases/tag/${tagMatch[1]}`);
                }
                const tag = releaseUrl?.pathname.match(/\/releases\/tag\/([^/]+)$/)?.[1];
                if (!tag) throw new Error('GitHub API rate limit exceeded and no latest release tag was found');
                const decodedTag = decodeURIComponent(tag);
                release = {
                    tag_name: decodedTag,
                    name: decodedTag,
                    body: 'A new version is available. Open GitHub Releases to view the release notes and downloads.',
                    html_url: releaseUrl.href,
                };
            } else {
                throw new Error(`GitHub returned HTTP ${response.status}`);
            }
            const version = String(release.tag_name || '').replace(/^v/, '');
            const isNewer = isNewerStableVersion(version, app.getVersion());
            if (!isNewer) return publishAppUpdateState({ status: 'up-to-date', version: app.getVersion(), message: 'You are using the latest version.' });
            return publishAppUpdateState({
                status: 'available',
                installMode: 'manual',
                version,
                releaseName: release.name || '',
                releaseNotes: formatReleaseNotes(release.body),
                releaseDate: release.published_at || '',
                releaseUrl: release.html_url,
                message: `MediaGuy ${version} is available.`,
            });
        } catch (error) {
            publishAppUpdateState({
                status: 'error',
                message: error.message.includes('HTTP 404')
                    ? 'No stable GitHub Release has been published yet.'
                    : 'Could not check GitHub Releases. Check your internet connection and try again.',
            });
            console.error('MediaGuy GitHub release check failed:', error.message);
            return appUpdateState;
        }
    })();
    githubReleaseCheckPromise.finally(() => {
        githubReleaseCheckPromise = null;
    });
    return githubReleaseCheckPromise;
};

const checkForAppUpdates = async () => {
    if (['checking', 'downloading', 'downloaded'].includes(appUpdateState.status)) return appUpdateState;
    publishAppUpdateState({ status: 'checking', message: 'Checking GitHub Releases…' });
    if (getUpdateInstallMode() === 'manual') return checkLatestGithubRelease();
    try {
        const result = await autoUpdater.checkForUpdates();
        if (!result || appUpdateState.status === 'checking') return checkLatestGithubRelease();
    } catch (error) {
        console.error('MediaGuy update check failed:', error.message);
        return checkLatestGithubRelease();
    }
    return appUpdateState;
};

autoUpdater.on('checking-for-update', () => publishAppUpdateState({ status: 'checking', message: 'Checking GitHub Releases…' }));
autoUpdater.on('update-available', info => publishAppUpdateState({
    status: 'available',
    version: info.version,
    releaseName: info.releaseName || '',
    releaseNotes: formatReleaseNotes(info.releaseNotes),
    releaseDate: info.releaseDate || '',
    message: `MediaGuy ${info.version} is available.`,
}));
autoUpdater.on('update-not-available', info => publishAppUpdateState({
    status: 'up-to-date',
    version: info.version,
    message: 'You are using the latest version.',
}));
autoUpdater.on('download-progress', progress => publishAppUpdateState({
    status: 'downloading',
    percent: Math.round(progress.percent),
    transferred: progress.transferred,
    total: progress.total,
    message: `Downloading update… ${Math.round(progress.percent)}%`,
}));
autoUpdater.on('update-downloaded', info => publishAppUpdateState({
    status: 'downloaded',
    version: info.version,
    releaseName: info.releaseName || '',
    releaseNotes: formatReleaseNotes(info.releaseNotes),
    message: `MediaGuy ${info.version} is ready to install.`,
}));
autoUpdater.on('error', error => {
    console.error('MediaGuy updater error:', error.message);
    if (appUpdateState.status === 'checking') return;
    if (appUpdateState.status === 'downloading') {
        publishAppUpdateState({ status: 'error', message: 'The update could not be downloaded. Check your connection and try again.' });
    }
});

const operatorHandle = (channel, handler) => ipcMain.handle(channel, (event, ...args) => {
    if (!isOperator(event)) throw new Error('Only the MediaGuy operator can perform this action.');
    return handler(event, ...args);
});

ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('app-update-current', () => appUpdateState);
operatorHandle('app-update-check', () => checkForAppUpdates());
operatorHandle('app-update-download', async () => {
    if (appUpdateState.status !== 'available' || appUpdateState.installMode === 'manual') return appUpdateState;
    publishAppUpdateState({ status: 'downloading', percent: 0, message: 'Starting download…' });
    try {
        await autoUpdater.downloadUpdate();
    } catch (error) {
        publishAppUpdateState({ status: 'error', message: 'The update could not be downloaded. Check your connection and try again.' });
        console.error('MediaGuy update download failed:', error.message);
    }
    return appUpdateState;
});
operatorHandle('app-update-install', () => {
    if (appUpdateState.status !== 'downloaded') return false;
    autoUpdater.quitAndInstall(false, true);
    return true;
});
operatorHandle('app-update-open-release', () => {
    if (appUpdateState.installMode !== 'manual' || !appUpdateState.releaseUrl?.startsWith(`https://github.com/${updateRepository.owner}/${updateRepository.repo}/releases/`)) return false;
    void shell.openExternal(appUpdateState.releaseUrl);
    return true;
});

let db;
let bibleStore;
const { createBibleStore } = require('./bible-store');
app.whenReady().then(() => {
    protocol.handle('mediaguy-media', async request => {
        try {
            const fileName = decodeURIComponent(new URL(request.url).pathname.slice(1));
            if (!/^[a-f0-9-]{36}\.(?:png|jpg|jpeg|webp|gif|bmp|mp4|webm|ogg|mov|m4v)$/i.test(fileName)) return new Response('Not found', { status: 404 });
            const mediaPath = path.join(app.getPath('userData'), 'camera-media', fileName);
            const response = await net.fetch(url.pathToFileURL(mediaPath).href);
            const headers = new Headers(response.headers);
            headers.set('Access-Control-Allow-Origin', '*');
            return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
        } catch {
            return new Response('Not found', { status: 404 });
        }
    });
    try {
        const userDataPath = app.getPath('userData');
        mkdirSync(userDataPath, { recursive: true });
        const dbPath = path.join(userDataPath, 'stage-timer-data.sqlite');
        db = new Database(dbPath);
        db.pragma('journal_mode = WAL');
        bibleStore = createBibleStore(db);
        db.exec(`
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT
            )
        `);
    } catch (err) {
        console.error('Failed to open SQLite database:', err);
    }
});

const isOperator = event => mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame;
const pendingOperatorDialogs = new Map();
function requestOperatorDialog(message, title, confirmLabel, mode = 'confirm') {
    if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return Promise.resolve(false);
    const contents = mainWindow.webContents;
    const id = crypto.randomUUID();
    return new Promise(resolve => {
        const finish = value => {
            if (!pendingOperatorDialogs.has(id)) return;
            pendingOperatorDialogs.delete(id);
            clearTimeout(timer);
            contents.removeListener('destroyed', cancel);
            contents.removeListener('did-start-navigation', onNavigation);
            resolve(value === true);
        };
        const cancel = () => finish(false);
        const onNavigation = (_event, _url, isInPlace, isMainFrame) => { if (isMainFrame && !isInPlace) cancel(); };
        const timer = setTimeout(cancel, 120000);
        timer.unref?.();
        pendingOperatorDialogs.set(id, { contents, finish });
        contents.once('destroyed', cancel);
        contents.on('did-start-navigation', onNavigation);
        try { contents.send('operator-dialog-request', { id, message, title, confirmLabel, mode }); }
        catch { cancel(); }
    });
}
ipcMain.on('operator-dialog-response', (event, response) => {
    if (!isOperator(event) || typeof response?.id !== 'string') return;
    const pending = pendingOperatorDialogs.get(response.id);
    if (pending?.contents === event.sender) pending.finish(response.accepted === true);
});

const bundledIds = new Set(['KJV', 'ESV', 'NASB', 'NIV', 'NKJV', 'NLT']);
const socialMeta = require('./social-meta');
let metaPages = [];
let metaSelected = null;
let metaLoaded = false;
let metaBusy = false;
const metaPath = () => path.join(app.getPath('userData'), 'meta-social.secure');
const encryptedMetaAvailable = () => secureStorageAvailable(safeStorage);
let metaPersisted = false;
const loadMeta = () => {
    if (!metaLoaded) {
        metaLoaded = true;
        try {
            if (encryptedMetaAvailable()) {
                const account = JSON.parse(safeStorage.decryptString(readFileSync(metaPath())));
                if (account && typeof account.id === 'string' && typeof account.token === 'string' && account.token) { metaSelected = account; metaPersisted = true; }
            }
        } catch { metaSelected = null; metaPersisted = false; }
    }
};
const metaHandler = (channel, handler) => ipcMain.handle(channel, async (event, value) => {
    if (!isOperator(event)) return {ok:false,error:'Unauthorized'};
    loadMeta();
    try { return {ok:true,...await handler(value)}; } catch (error) { return {ok:false,error:error.message?.startsWith('fetch failed') || error.name==='TimeoutError' ? 'Connection interrupted. Check Business Suite before retrying.' : String(error.message||'Meta request failed').slice(0,240)}; }
});
metaHandler('social-meta-status', () => ({account:socialMeta.publicAccount(metaSelected),persisted:metaPersisted}));
metaHandler('social-meta-connect', async token => {
    metaPages = await socialMeta.listPages(token);
    return {accounts:metaPages.map(socialMeta.publicAccount)};
});
metaHandler('social-meta-select', id => {
    if (metaBusy) throw new Error('Wait for publishing to finish.');
    const account=metaPages.find(a=>a.id===id);
    if(!account) throw new Error('Choose an account from the list.');
    const canPersist = encryptedMetaAvailable();
    if (!canPersist && existsSync(metaPath())) throw new Error('Secure storage is temporarily unavailable. Your saved account has not been changed.');
    if(canPersist) atomicCredentialWrite(metaPath(), safeStorage.encryptString(JSON.stringify(account)));
    metaPersisted = canPersist;
    metaSelected=account;
    metaPages=[];
    return {account:socialMeta.publicAccount(account),persisted:metaPersisted};
});
metaHandler('social-meta-disconnect', () => {
    if (metaBusy) throw new Error('Wait for publishing to finish.');
    require('node:fs').rmSync(metaPath(),{force:true});
    metaSelected=null;metaPages=[];metaPersisted=false;
    return {};
});
metaHandler('social-meta-publish', async request => {
    if(metaBusy) throw new Error('A post is already being sent.');
    if(!metaSelected || request?.accountId!==metaSelected.id) throw new Error('The selected Page has changed. Review the destination before publishing.');
    metaBusy=true;
    try {return await socialMeta.publish(metaSelected,request);} finally {metaBusy=false;}
});
ipcMain.handle('bible-store-list', event => isOperator(event) && bibleStore ? bibleStore.list() : []);
ipcMain.handle('bible-store-read', (event, id) => isOperator(event) && bibleStore && typeof id === 'string' ? bibleStore.read(id) : null);
ipcMain.handle('bible-store-save', (event, translation, bundled) => {
    if (!isOperator(event) || !bibleStore) return { ok: false, error: 'Database unavailable' };
    try {
        if (bundledIds.has(translation?.id) !== Boolean(bundled)) throw new Error('Invalid translation identifier.');
        bibleStore.write(translation, Boolean(bundled));
        return { ok: true };
    } catch (error) { return { ok: false, error: error.message }; }
});
const portableFiles = /^(?:[a-f0-9-]{36})\.(?:png|jpg|jpeg|webp|gif|bmp|mp4|webm|ogg|mov|m4v)$/i;
const fsAsync = require('fs/promises');
let backupInProgress = false;
const backupDirectory = () => path.join(app.getPath('userData'), 'database-backups');
async function databaseBackup(force = false) {
    if (!db || backupInProgress) return { ok: false, error: 'Database unavailable or backup already running.' };
    backupInProgress = true;
    try {
        const directory = backupDirectory();
        await fsAsync.mkdir(directory, { recursive: true });
        const names = (await fsAsync.readdir(directory)).filter(name => /^backup-\d+\.sqlite$/.test(name)).sort((a,b)=>Number(b.match(/\d+/)[0])-Number(a.match(/\d+/)[0]));
        if (!force && names.length && Date.now() - Number(names[0].match(/\d+/)[0]) < 86400000) return { ok: true, path: path.join(directory,names[0]) };
        const file = path.join(directory, 'backup-' + Date.now() + '.sqlite');
        try { await db.backup(file); } catch(error) { await fsAsync.rm(file,{force:true}).catch(()=>{}); throw error; }
        for (const old of names.slice(6)) await fsAsync.rm(path.join(directory,old),{force:true}).catch(()=>{});
        return { ok: true, path: file };
    } catch(error) { return { ok: false, error: error.message }; }
    finally { backupInProgress = false; }
}
operatorHandle('check-media-sources', async (event, sources) => {
    if (!Array.isArray(sources)) return [];
    const missing = [];
    for (const source of sources.slice(0,2000)) {
        if (typeof source !== 'string' || !source.startsWith('mediaguy-media://source/')) continue;
        const filename = source.slice('mediaguy-media://source/'.length);
        if (!portableFiles.test(filename) || !await fsAsync.access(path.join(app.getPath('userData'),'camera-media',filename)).then(()=>true,()=>false)) missing.push(source);
    }
    return missing;
});
app.whenReady().then(() => {
    const timeout = setTimeout(()=>void databaseBackup(), 15000);
    timeout.unref?.();
    const interval = setInterval(()=>void databaseBackup(), 60 * 60 * 1000);
    interval.unref?.();
});
ipcMain.handle('portable-workspace-export', async (event, payload) => {
    if (!isOperator(event) || !db || !payload || typeof payload !== 'object') return { ok: false, error: 'Invalid workspace export.' };
    try {
        const result = await dialog.showOpenDialog(mainWindow, { title: 'Choose backup destination', properties: ['openDirectory', 'createDirectory'] });
        if (result.canceled) return { ok: false, cancelled: true };
        const destination = path.join(result.filePaths[0], 'MediaGuy-backup-' + Date.now());
        await fsAsync.mkdir(destination);
        const media = path.join(app.getPath('userData'), 'camera-media');
        const target = path.join(destination, 'camera-media');
        await fsAsync.mkdir(target);
        for (const entry of await fsAsync.readdir(media, { withFileTypes: true }).catch(() => [])) {
            if (entry.isFile() && portableFiles.test(entry.name)) await fsAsync.copyFile(path.join(media, entry.name), path.join(target, entry.name));
        }
        const translations = bibleStore.list().map(item => bibleStore.read(item.id));
        await fsAsync.writeFile(path.join(destination, 'workspace.json'), JSON.stringify({ ...payload, version: 2, translations }));
        return { ok: true, path: destination };
    } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('portable-workspace-read', async event => {
    if (!isOperator(event)) return { ok: false, error: 'Unauthorized' };
    try {
        const result = await dialog.showOpenDialog(mainWindow, { title: 'Select MediaGuy backup folder', properties: ['openDirectory'] });
        if (result.canceled) return { ok: false, cancelled: true };
        const dir = result.filePaths[0];
        const manifest = path.join(dir, 'workspace.json');
        if ((await fsAsync.stat(manifest)).size > 100 * 1024 * 1024) throw new Error('Backup manifest is too large.');
        const payload = JSON.parse(await fsAsync.readFile(manifest, 'utf8'));
        if (payload.version !== 2 || !payload.settings || typeof payload.settings !== 'object' || !payload.preferences || typeof payload.preferences !== 'object' || !Array.isArray(payload.translations)) throw new Error('Invalid backup manifest.');
        const confirmation = await requestOperatorDialog('Restore this workspace? Existing matching settings will be replaced. Back up your current workspace first.', 'Restore workspace', 'Restore');
        if (!confirmation) return { ok: false, cancelled: true };
        const source = path.join(dir, 'camera-media');
        const target = path.join(app.getPath('userData'), 'camera-media');
        await fsAsync.mkdir(target, { recursive: true });
        await db.backup(path.join(app.getPath('userData'), 'pre-portable-restore-' + Date.now() + '.sqlite'));
        const added = [];
        try {
          for (const entry of await fsAsync.readdir(source, { withFileTypes: true })) {
            if (!entry.isFile() || !portableFiles.test(entry.name)) continue;
            const dest = path.join(target, entry.name);
            if (existsSync(dest)) continue;
            const temp = dest + '.partial-' + crypto.randomUUID();
            try {
              await fsAsync.copyFile(path.join(source, entry.name), temp);
              await fsAsync.link(temp, dest);
              added.push(dest);
            } catch (error) { if (error.code !== 'EEXIST') throw error; }
            finally { await fsAsync.rm(temp,{force:true}).catch(()=>{}); }
          }
          db.transaction(() => {
            for (const translation of payload.translations) {
              if (bundledIds.has(translation?.id)) continue;
              bibleStore.write(translation);
            }
          })();
        } catch(error) {
          await Promise.all(added.map(file => fsAsync.rm(file,{force:true}).catch(()=>{})));
          throw error;
        }
        return { ok: true, payload };
    } catch (error) { return { ok: false, error: error.message }; }
});

ipcMain.handle('db-get', (event, key) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame || typeof key !== 'string' || key.length > 128) return null;
    try {
        if (!db) return null;
        const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
        const row = stmt.get(key);
        return row ? row.value : null;
    } catch (err) {
        console.error('db-get error:', err);
        return null;
    }
});

ipcMain.handle('db-set', (event, key, value) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame || typeof key !== 'string' || key.length > 128) return { ok: false, error: 'Invalid database request' };
    try {
        if (!db) return { ok: false };
        const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
        stmt.run(key, typeof value === 'string' ? value : JSON.stringify(value));
        return { ok: true };
    } catch (err) {
        console.error('db-set error:', err);
        return { ok: false, error: err.message };
    }
});

ipcMain.handle('db-get-all', (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) return {};
    try {
        if (!db) return {};
        const stmt = db.prepare('SELECT key, value FROM settings');
        const rows = stmt.all();
        const result = {};
        for (const row of rows) {
            try {
                result[row.key] = JSON.parse(row.value);
            } catch {
                result[row.key] = row.value;
            }
        }
        return result;
    } catch (err) {
        console.error('db-get-all error:', err);
        return {};
    }
});

operatorHandle('camera-media-select', async (event, mediaType) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || !['image', 'video'].includes(mediaType)) return [];
    const filters = mediaType === 'image'
        ? [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
        : [{ name: 'Videos', extensions: ['mp4', 'webm', 'ogg', 'mov', 'm4v'] }];
    const result = await dialog.showOpenDialog(mainWindow, {
        title: mediaType === 'image' ? 'Add image source' : 'Add videos to playlist',
        properties: ['openFile', 'multiSelections'],
        filters,
    });
    if (result.canceled || result.filePaths.length === 0) return [];
    const mediaDirectory = path.join(app.getPath('userData'), 'camera-media');
    mkdirSync(mediaDirectory, { recursive: true });
    const imported = [];
    try {
      for (const filePath of result.filePaths) {
        const extension = path.extname(filePath).toLowerCase();
        const destination = path.join(mediaDirectory, `${crypto.randomUUID()}${extension}`);
        if (!filters[0].extensions.includes(extension.slice(1))) continue;
        try { await fsAsync.copyFile(filePath, destination); }
        catch (error) { await fsAsync.rm(destination,{force:true}).catch(()=>{}); throw error; }
        imported.push({ name: path.basename(filePath), src: `mediaguy-media://source/${path.basename(destination)}` });
      }
      return imported;
    } catch (error) {
      await Promise.all(imported.map(item => fsAsync.rm(path.join(mediaDirectory,path.basename(item.src)),{force:true}).catch(()=>{})));
      throw error;
    }
});

const getDisplayConfigPath = () => path.join(app.getPath('userData'), 'display-config.json');

const readLastSelectedDisplay = () => {
    try {
        const filePath = getDisplayConfigPath();
        if (existsSync(filePath)) {
            const data = JSON.parse(readFileSync(filePath, 'utf8'));
            return data.displayId ?? null;
        }
    } catch {}
    return null;
};

const saveLastSelectedDisplay = (displayId) => {
    try {
        const filePath = getDisplayConfigPath();
        mkdirSync(path.dirname(filePath), { recursive: true });
        writeFileSync(filePath, JSON.stringify({ displayId }), 'utf8');
    } catch {}
};

const getSecondaryDisplays = () => {
    const primaryDisplayId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().filter(display => display.id !== primaryDisplayId);
};

function requestStartupDisplay() {
    const secondaryDisplays = getSecondaryDisplays();
    if (secondaryDisplays.length === 0) {
        showNoSecondaryScreenModal();
        return null;
    }
    const lastDisplayId = readLastSelectedDisplay();
    if (lastDisplayId !== null) {
        const targetDisplay = secondaryDisplays.find(d => d.id === lastDisplayId);
        if (targetDisplay) {
            return { displayId: targetDisplay.id };
        }
    }
    showAdvancedMultiScreenModal();
    return null;
}

operatorHandle('startup-display-request', () => requestStartupDisplay());

let mainWindow;
let secondWindow;
let secondWindowDisplayId = null;
let secondWindowOwnerId = null;
let timerWindows = new Map(); // Store multiple timer windows
let speechBrowser = null;
let speechPage = null;
let speechServer = null;
let speechBrowserPromise = null;
let keepAwakeBlockerId = null;
let cloudflaredProcess = null;
let cloudflaredStartPromise = null;
let cloudflaredStartCancel = null;
let cloudflaredStartGeneration = 0;
let cloudflareTunnelState = { running: false, url: '', error: '', accessPin: '', stage: 'idle' };
const updateCloudflareTunnelState = (patch) => {
    cloudflareTunnelState = { ...cloudflareTunnelState, ...patch };
    BrowserWindow.getAllWindows().forEach(window => {
        if (!window.isDestroyed()) window.webContents.send('remote-tunnel-status', cloudflareTunnelState);
    });
};

// Improve timer reliability in background
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// Single instance functionality
const gotTheLock = app.requestSingleInstanceLock();

let quitting = false;
let virtualCameraController;
app.on('before-quit', () => {
    quitting = true;
    if (speechBrowser) void speechBrowser.close().catch(error => console.error('Could not close the speech browser:', error));
    if (speechServer?.listening) speechServer.close();
    remoteServer.stop();
    youtubePlayerServer.stop();
    stopCloudflareTunnel();
    virtualCameraController?.stop();
    if (keepAwakeBlockerId !== null && powerSaveBlocker.isStarted(keepAwakeBlockerId)) {
        powerSaveBlocker.stop(keepAwakeBlockerId);
    }
});

if (!gotTheLock) {
  // Another instance is already running, quit this one
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    // Someone tried to run a second instance, focus our window instead
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      mainWindow.show();
    }
  });
}

// If a renderer crashes (OOM, GPU failure, uncaught error), reload just
// that window instead of leaving a blank frameless screen the operator
// cannot close. Throttled per window so a persistent crash cannot loop.
const rendererCrashReloadAt = new Map();
app.on('render-process-gone', (event, webContents, details) => {
    const reason = details?.reason || '';
    console.error(`Renderer gone (window ${webContents.id}, reason: ${reason}); attempting recovery reload.`);
    if (reason === 'clean-exit' || webContents.isDestroyed()) return;
    const now = Date.now();
    const lastReload = rendererCrashReloadAt.get(webContents.id) || 0;
    if (now - lastReload < 15000) return;
    rendererCrashReloadAt.set(webContents.id, now);
    try {
        webContents.reload();
    } catch (error) {
        console.error('Could not reload crashed renderer:', error);
    }
});

app.on('ready', () => {
    // Set Dark Theme
    nativeTheme.themeSource = 'dark';

    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
        const requestingLocalApp = Boolean(webContents && BrowserWindow.fromWebContents(webContents) && webContents.getURL().startsWith('file://') && (!details?.requestingUrl || details.requestingUrl.startsWith('file://')));
        const audioOnlyRequest = Array.isArray(details?.mediaTypes)
            && details.mediaTypes.includes('audio')
            && !details.mediaTypes.includes('video');
        const videoOnlyRequest = Array.isArray(details?.mediaTypes)
            && details.mediaTypes.includes('video')
            && !details.mediaTypes.includes('audio');
        callback(requestingLocalApp && ((permission === 'media' && (audioOnlyRequest || videoOnlyRequest)) || permission === 'local-fonts'));
    });

    session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
        const audioOnlyRequest = details?.mediaType === 'audio';
        const videoOnlyRequest = details?.mediaType === 'video';
        return Boolean(webContents && BrowserWindow.fromWebContents(webContents)) && requestingOrigin.startsWith('file://') && ((permission === 'media' && (audioOnlyRequest || videoOnlyRequest)) || permission === 'local-fonts');
    });

    session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ['https://www.youtube.com/embed/*'] },
        (details, callback) => callback({ requestHeaders: youtubePlayerServer.identifyEmbedRequest(details, require('./package.json').build.appId) }),
    );
    
    // Keep both the computer and display awake while Stage Timer is open.
    keepAwakeBlockerId = powerSaveBlocker.start('prevent-display-sleep');

    mainWindow = new BrowserWindow({
        ...operatorWindowSize(),
        title: `MediaGuy - v${app.getVersion()}`,
        backgroundColor: '#111827',
        darkTheme: true,
        frame: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            enableRemoteModule: false,
            webSecurity: true,
            cache: false,
            backgroundThrottling: false,
            autoplayPolicy: 'no-user-gesture-required',
            preload: path.join(__dirname, 'preload.js')
        },
        icon: path.join(__dirname, 'public', 'icon.ico'),
        maximizable: true,
        resizable: true
    });

    trackOperatorWindowMinimum(mainWindow);
    mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') void shell.openExternal(parsed.toString());
        } catch {}
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                event.preventDefault();
                void shell.openExternal(parsed.toString());
            }
        } catch {}
    });

    // Clear cache and load the built React app
    const primaryWindow = mainWindow;
    void primaryWindow.webContents.session.clearCache()
        .catch(error => console.error('Could not clear the app cache before startup:', error))
        .finally(() => {
            if (primaryWindow.isDestroyed()) return;
            const indexPath = path.join(__dirname, 'public', 'index.html');
            void primaryWindow.loadFile(indexPath).catch(error => console.error('Could not load the MediaGuy workspace:', error));
        });

    // Customize scrollbar
    mainWindow.webContents.on('did-finish-load', () => {
        mainWindow.webContents.insertCSS(`
        ::-webkit-scrollbar {
          width: 8px;
        }
        ::-webkit-scrollbar-thumb {
          background: #666;
          border-radius: 4px;
        }
        ::-webkit-scrollbar-track {
          background: #333;
        }
        `);
    });

    // Setup menu
    setupMenu();

    setTimeout(() => { void checkForAppUpdates(); }, 10000);
    const updateInterval = setInterval(() => { void checkForAppUpdates(); }, 6 * 60 * 60 * 1000);
    updateInterval.unref?.();


    mainWindow.on('closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
    }
});

function operatorWindowSize(display = screen.getPrimaryDisplay()) {
    const { width, height } = display.workAreaSize;
    const minWidth = Math.min(1360, width);
    const minHeight = Math.min(900, height);
    return { width: minWidth, height: minHeight, minWidth, minHeight };
}

function trackOperatorWindowMinimum(win) {
    let lastWidth = 0;
    let lastHeight = 0;
    const update = () => {
        if (win.isDestroyed() || win.isMinimized() || win.isMaximized() || win.isFullScreen()) return;
        const { minWidth, minHeight } = operatorWindowSize(screen.getDisplayMatching(win.getBounds()));
        if (minWidth === lastWidth && minHeight === lastHeight) return;
        lastWidth = minWidth;
        lastHeight = minHeight;
        win.setMinimumSize(minWidth, minHeight);
    };
    win.on('move', update);
    win.on('unmaximize', update);
    win.on('restore', update);
    screen.on('display-metrics-changed', update);
    screen.on('display-removed', update);
    win.once('closed', () => {
        screen.removeListener('display-metrics-changed', update);
        screen.removeListener('display-removed', update);
    });
    update();
}

function createMainWindow() {
    mainWindow = new BrowserWindow({
        ...operatorWindowSize(),
        title: `MediaGuy - v${app.getVersion()}`,
        backgroundColor: '#111827',
        darkTheme: true,
        frame: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            enableRemoteModule: false,
            webSecurity: true,
            cache: false,
            backgroundThrottling: false,
            autoplayPolicy: 'no-user-gesture-required',
            preload: path.join(__dirname, 'preload.js'),
        },
        icon: path.join(__dirname, 'public', 'icon.ico'),
        maximizable: true,
        resizable: true
    });

    trackOperatorWindowMinimum(mainWindow);
    mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') void shell.openExternal(parsed.toString());
        } catch {}
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
        try {
            const parsed = new URL(targetUrl);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                event.preventDefault();
                void shell.openExternal(parsed.toString());
            }
        } catch {}
    });

    const indexPath = path.join(__dirname, 'public', 'index.html');
    void mainWindow.loadFile(indexPath).catch(error => console.error('Could not reload the MediaGuy workspace:', error));
    mainWindow.on('closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
}

function createSecondWindow() {
    const displays = screen.getAllDisplays();
    let targetDisplay = displays[0];

    if (displays.length > 1) {
        // Filter out primary display and create options for secondary displays only
        const secondaryDisplays = getSecondaryDisplays();
        
        if (secondaryDisplays.length > 0) {
            const options = secondaryDisplays.map((display, index) => `Secondary Display ${index + 1}: ${display.bounds.width}x${display.bounds.height}`);
            
            // Create a custom dialog with dark theme
            const dialogWindow = new BrowserWindow({
                width: 450,
                height: 300,
                parent: mainWindow,
                modal: true,
                show: false,
                frame: false,
                backgroundColor: '#1a1a1a',
                webPreferences: {
                    nodeIntegration: false,
                    contextIsolation: true,
                    preload: path.join(__dirname, 'modal-preload.js'),
                }
            });
            
            const dialogHtml = `
                <!DOCTYPE html>
                <html>
                <head>
                    <style>
                        body {
                            margin: 0;
                            padding: 20px;
                            background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%);
                            color: #ffffff;
                            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                            display: flex;
                            flex-direction: column;
                            height: 100vh;
                            box-sizing: border-box;
                        }
                        .header {
                            text-align: center;
                            margin-bottom: 20px;
                        }
                        .title {
                            font-size: 18px;
                            font-weight: 600;
                            margin-bottom: 8px;
                            color: #4ade80;
                        }
                        .message {
                            font-size: 14px;
                            color: #d1d5db;
                            line-height: 1.4;
                        }
                        .options {
                            flex: 1;
                            display: flex;
                            flex-direction: column;
                            gap: 10px;
                            margin: 20px 0;
                        }
                        .option-btn {
                            padding: 12px 16px;
                            background: linear-gradient(135deg, #374151 0%, #4b5563 100%);
                            border: 2px solid #6b7280;
                            border-radius: 8px;
                            color: #ffffff;
                            cursor: pointer;
                            transition: all 0.3s ease;
                            font-size: 14px;
                            text-align: left;
                        }
                        .option-btn:hover {
                            background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                            border-color: #16a34a;
                            transform: translateY(-2px);
                            box-shadow: 0 4px 12px rgba(74, 222, 128, 0.3);
                        }
                        .buttons {
                            display: flex;
                            gap: 10px;
                            justify-content: flex-end;
                        }
                        .cancel-btn {
                            padding: 10px 20px;
                            background: #6b7280;
                            border: none;
                            border-radius: 6px;
                            color: white;
                            cursor: pointer;
                            font-size: 14px;
                            transition: background 0.3s ease;
                        }
                        .cancel-btn:hover {
                            background: #9ca3af;
                        }
                        
                        /* Custom Scrollbar */
                        ::-webkit-scrollbar {
                            width: 8px;
                        }
                        
                        ::-webkit-scrollbar-track {
                            background: #1a1a1a;
                            border-radius: 4px;
                        }
                        
                        ::-webkit-scrollbar-thumb {
                            background: linear-gradient(135deg, #4b5563 0%, #6b7280 100%);
                            border-radius: 4px;
                            border: 1px solid #374151;
                        }
                        
                        ::-webkit-scrollbar-thumb:hover {
                            background: linear-gradient(135deg, #6b7280 0%, #9ca3af 100%);
                        }
                        
                        ::-webkit-scrollbar-thumb:active {
                            background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                        }
                        
                        /* Firefox scrollbar */
                        html {
                            scrollbar-width: thin;
                            scrollbar-color: #6b7280 #1a1a1a;
                        }
                    </style>
                </head>
                <body>
                    <div class="header">
                        <div class="title">🖥️ Select Secondary Display</div>
                        <div class="message">Choose which secondary display to show the timer on:</div>
                    </div>
                    <div class="options">
                        ${options.map((option, index) => `
                            <div class="option-btn" onclick="selectDisplay(${index})">
                                📺 ${option}
                            </div>
                        `).join('')}
                    </div>
                    <div class="buttons">
                        <button class="cancel-btn" onclick="closeAll()">Close All Displays</button>
                        <button class="cancel-btn" onclick="closeDialog()">Cancel</button>
                    </div>
                    <script>
                        const ipcRenderer = window.modalAPI;
                        function selectDisplay(index) {
                            ipcRenderer.send('display-selected', index);
                        }
                        function closeDialog() {
                            ipcRenderer.send('dialog-cancelled');
                        }
                        function closeAll() {
                            ipcRenderer.send('close-all-displays');
                            ipcRenderer.send('dialog-cancelled');
                        }
                    </script>
                </body>
                </html>
            `;
            
            dialogWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(dialogHtml));
            dialogWindow.show();
            
            const { ipcMain } = require('electron');
            
            // Remove any existing listeners to prevent conflicts
            ipcMain.removeAllListeners('display-selected');
            ipcMain.removeAllListeners('dialog-cancelled');
            
            ipcMain.once('display-selected', (event, index) => {
                try {
                    targetDisplay = secondaryDisplays[index];
                    openTimerWindow(targetDisplay, false, { allowReplace: true });
                    if (dialogWindow && !dialogWindow.isDestroyed()) {
                        dialogWindow.close();
                    }
                } catch (error) {
                    console.error('Error in display-selected handler:', error);
                    if (dialogWindow && !dialogWindow.isDestroyed()) {
                        dialogWindow.close();
                    }
                }
            });
            
            ipcMain.once('dialog-cancelled', () => {
                try {
                    if (dialogWindow && !dialogWindow.isDestroyed()) {
                        dialogWindow.close();
                    }
                } catch (error) {
                    console.error('Error in dialog-cancelled handler:', error);
                }
            });
            
            // Clean up listeners when dialog is closed
            dialogWindow.on('closed', () => {
                ipcMain.removeAllListeners('display-selected');
                ipcMain.removeAllListeners('dialog-cancelled');
            });
        } else {
            // No secondary displays, show custom dark modal
            showNoSecondaryScreenModal();
        }
    } else {
        // Show custom alert when no secondary screen is detected
        showNoSecondaryScreenModal();
    }
}

function showNoSecondaryScreenModal() {
    const modalWindow = new BrowserWindow({
        width: 600,
        height: 520,
        minWidth: 400,
        minHeight: 350,
        parent: mainWindow,
        modal: true,
        resizable: true,
        frame: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'modal-preload.js'),
        },
        icon: path.join(__dirname, 'public', 'icon.ico'),
    });

    const modalHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }
                
                body {
                    background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%);
                    color: #ffffff;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    height: 100vh;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                }
                
                .header {
                    background: linear-gradient(135deg, #374151 0%, #4b5563 100%);
                    padding: 16px 20px;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    border-bottom: 2px solid #6b7280;
                    flex-shrink: 0;
                    gap: 10px;
                }
                
                .title {
                    font-size: 16px;
                    font-weight: 600;
                    color: #fbbf24;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    flex: 1;
                    min-width: 0;
                }
                
                .close-btn {
                    background: none;
                    border: none;
                    color: #d1d5db;
                    font-size: 22px;
                    cursor: pointer;
                    padding: 4px 8px;
                    border-radius: 4px;
                    transition: all 0.3s ease;
                    flex-shrink: 0;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                
                .close-btn:hover {
                    background: #ef4444;
                    color: white;
                }
                
                .content {
                    flex: 1;
                    padding: 24px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    text-align: center;
                    gap: 16px;
                    overflow-y: auto;
                    min-height: 0;
                }
                
                .icon {
                    font-size: 56px;
                    color: #fbbf24;
                    margin-bottom: 8px;
                    flex-shrink: 0;
                }
                
                .message {
                    font-size: 18px;
                    font-weight: 600;
                    color: #fbbf24;
                    margin-bottom: 8px;
                    flex-shrink: 0;
                }
                
                .description {
                    font-size: 13px;
                    color: #d1d5db;
                    line-height: 1.5;
                    max-width: 95%;
                }
                
                .warning {
                    background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%);
                    padding: 12px 16px;
                    border-radius: 8px;
                    border: 2px solid #fca5a5;
                    margin: 12px 0;
                    font-size: 12px;
                    color: #ffffff;
                    font-weight: 500;
                    line-height: 1.4;
                    max-width: 95%;
                }
                
                .buttons {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 10px;
                    margin-top: 16px;
                    justify-content: center;
                    flex-shrink: 0;
                }
                
                .btn {
                    padding: 10px 16px;
                    border: none;
                    border-radius: 8px;
                    font-size: 13px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    white-space: nowrap;
                    flex: 1;
                    min-width: 120px;
                    max-width: 140px;
                }
                
                .btn-refresh {
                    background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
                    color: white;
                }
                
                .btn-refresh:hover {
                    background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                    transform: translateY(-2px);
                    box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
                }
                
                .btn-close {
                    background: linear-gradient(135deg, #6b7280 0%, #9ca3af 100%);
                    color: white;
                }
                
                .btn-close:hover {
                    background: linear-gradient(135deg, #374151 0%, #4b5563 100%);
                    transform: translateY(-2px);
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                }
                
                .btn-continue {
                    background: linear-gradient(135deg, #059669 0%, #10b981 100%);
                    color: white;
                }
                
                .btn-continue:hover {
                    background: linear-gradient(135deg, #047857 0%, #059669 100%);
                    transform: translateY(-2px);
                    box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
                }
                
                .btn-continue:focus {
                    outline: 2px solid #10b981;
                    outline-offset: 2px;
                }
                
                /* Responsive design */
                @media (max-width: 500px) {
                    .header {
                        padding: 12px 16px;
                    }
                    
                    .title {
                        font-size: 14px;
                    }
                    
                    .close-btn {
                        font-size: 20px;
                    }
                    
                    .content {
                        padding: 16px;
                        gap: 12px;
                    }
                    
                    .icon {
                        font-size: 48px;
                    }
                    
                    .message {
                        font-size: 16px;
                    }
                    
                    .description {
                        font-size: 12px;
                    }
                    
                    .btn {
                        padding: 8px 12px;
                        font-size: 12px;
                        min-width: 100px;
                        max-width: 130px;
                    }
                }
                
                /* Custom Scrollbar */
                ::-webkit-scrollbar {
                    width: 8px;
                }
                
                ::-webkit-scrollbar-track {
                    background: #1a1a1a;
                    border-radius: 4px;
                }
                
                ::-webkit-scrollbar-thumb {
                    background: linear-gradient(135deg, #4b5563 0%, #6b7280 100%);
                    border-radius: 4px;
                    border: 1px solid #374151;
                }
                
                ::-webkit-scrollbar-thumb:hover {
                    background: linear-gradient(135deg, #6b7280 0%, #9ca3af 100%);
                }
                
                ::-webkit-scrollbar-thumb:active {
                    background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                }
                
                /* Firefox scrollbar */
                html {
                    scrollbar-width: thin;
                    scrollbar-color: #6b7280 #1a1a1a;
                }
            </style>
        </head>
        <body>
            <div class="header">
                <div class="title">
                    <span>âš ï¸</span>
                    <span>No Secondary Screen Detected</span>
                </div>
                <button class="close-btn" onclick="closeModal()" title="Close">&times;</button>
            </div>
            
            <div class="content">
                <div class="icon">🖥️</div>
                <div class="message">No Secondary Screen Detected!</div>
                <div class="description">
                    For optimal experience, please connect a secondary screen and restart the application. 
                    You can continue with a single display, but you won't be able to use the timer display feature.
                </div>
                
                <div class="warning">
                    âš ï¸ <strong>Important:</strong> Without a secondary screen, you cannot display the timer on a separate display.
                    The timer display feature requires an external monitor or projector.
                </div>
                
                <div class="buttons">
                    <button class="btn btn-refresh" onclick="refreshDisplays()" title="Check for displays">
                        <span>🔄</span>
                        <span>Refresh</span>
                    </button>
                    <button class="btn btn-close" onclick="closeApp()" title="Close application">
                        <span>🚪</span>
                        <span>Close</span>
                    </button>
                    <button class="btn btn-continue" onclick="continueSingleDisplay()" title="Continue with single display">
                        <span>â–¶ï¸</span>
                        <span>Continue</span>
                    </button>
                </div>
            </div>
            
            <script>
                const ipcRenderer = window.modalAPI;
                
                function closeModal() {
                    ipcRenderer.send('modal-closed');
                }
                
                function closeApp() {
                    ipcRenderer.send('close-app');
                }
                
                function continueSingleDisplay() {
                    ipcRenderer.send('continue-single-display');
                }
                
                function refreshDisplays() {
                    ipcRenderer.send('refresh-displays');
                }
                
                // Close modal when clicking outside (on the body)
                document.body.addEventListener('click', (e) => {
                    if (e.target === document.body) {
                        closeModal();
                    }
                });
                // Handle escape key
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        closeModal();
                    }
                });
            </script>
        </body>
        </html>
    `;
    
    modalWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(modalHtml));
    modalWindow.show();
    
    // Handle IPC messages
    ipcMain.once('modal-closed', () => {
        if (modalWindow && !modalWindow.isDestroyed()) {
            modalWindow.close();
        }
    });
    
    ipcMain.once('close-app', () => {
        if (modalWindow && !modalWindow.isDestroyed()) {
            modalWindow.close();
        }
                app.quit();
    });
    
    ipcMain.once('continue-single-display', () => {
        if (modalWindow && !modalWindow.isDestroyed()) {
            modalWindow.close();
        }
        // Do NOT open timer window - just continue with main app
        console.log('Continuing with single display - timer display not available');
    });
    
    let displayRefreshTimer;
    const refreshDisplays = () => {
        clearTimeout(displayRefreshTimer);
        displayRefreshTimer = setTimeout(() => {
            if (!modalWindow || modalWindow.isDestroyed()) return;

            const secondaryDisplays = getSecondaryDisplays();
            if (secondaryDisplays.length > 0) {
                console.log(`Display refresh: Found ${secondaryDisplays.length} secondary display(s)`);
                modalWindow.close();
                setTimeout(showAdvancedMultiScreenModal, 250);
                return;
            }

            console.log('Display refresh: No secondary displays found');
            modalWindow.webContents.executeJavaScript(`
                const msg = document.querySelector('.message');
                if (msg) msg.textContent = 'No additional display detected. In Windows Display Settings, choose Extend these displays, then refresh.';
            `);
        }, 500);
    };
    const onDisplayAdded = () => refreshDisplays();
    ipcMain.on('refresh-displays', refreshDisplays);
    screen.on('display-added', onDisplayAdded);
    
    // Clean up listeners when modal is closed
    modalWindow.on('closed', () => {
        clearTimeout(displayRefreshTimer);
        ipcMain.removeListener('refresh-displays', refreshDisplays);
        screen.removeListener('display-added', onDisplayAdded);
        ipcMain.removeAllListeners('modal-closed');
        ipcMain.removeAllListeners('close-app');
        ipcMain.removeAllListeners('continue-single-display');
        ipcMain.removeAllListeners('refresh-displays');
    });
}

// Display Options Functions
function showAdvancedMultiScreenModal() {
    const secondaryDisplays = getSecondaryDisplays();
    
    if (secondaryDisplays.length === 0) {
        showNoSecondaryScreenModal();
        return;
    }
    
    const modalWindow = new BrowserWindow({
        width: 600,
        height: 500,
        parent: mainWindow,
        modal: true,
        resizable: false,
        frame: false,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'modal-preload.js'),
        },
        icon: path.join(__dirname, 'public', 'icon.ico'),
    });

    const modalHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                * {
                    margin: 0;
                    padding: 0;
                    box-sizing: border-box;
                }
                
                body {
                    margin: 0;
                    padding: 20px;
                    background: linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%);
                    color: #ffffff;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    display: flex;
                    flex-direction: column;
                    height: 100vh;
                    box-sizing: border-box;
                }
                
                .header {
                    text-align: center;
                    margin-bottom: 20px;
                }
                
                .title {
                    font-size: 20px;
                    font-weight: 600;
                    margin-bottom: 8px;
                    background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                    -webkit-background-clip: text;
                    -webkit-text-fill-color: transparent;
                    background-clip: text;
                }
                
                .message {
                    font-size: 14px;
                    color: #d1d5db;
                    line-height: 1.5;
                }
                
                .options {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    gap: 15px;
                    margin: 20px 0;
                }
                
                .option-btn {
                    padding: 15px 20px;
                    background: linear-gradient(135deg, #374151 0%, #4b5563 100%);
                    border: 2px solid #6b7280;
                    border-radius: 10px;
                    color: #ffffff;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    font-size: 14px;
                    text-align: left;
                    display: flex;
                    align-items: center;
                    gap: 12px;
                }
                
                .option-btn:hover {
                    background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                    border-color: #16a34a;
                    transform: translateY(-2px);
                    box-shadow: 0 4px 12px rgba(74, 222, 128, 0.3);
                }
                
                .option-icon {
                    font-size: 18px;
                    min-width: 24px;
                }
                
                .option-text {
                    flex: 1;
                }
                
                .option-title {
                    font-weight: 600;
                    margin-bottom: 4px;
                }
                
                .option-desc {
                    font-size: 12px;
                    color: #d1d5db;
                    opacity: 0.8;
                }
                
                .buttons {
                    display: flex;
                    gap: 10px;
                    justify-content: flex-end;
                    margin-top: 20px;
                }
                
                .cancel-btn {
                    padding: 10px 20px;
                    background: #6b7280;
                    border: none;
                    border-radius: 6px;
                    color: white;
                    cursor: pointer;
                    font-size: 14px;
                    transition: background 0.2s;
                }
                
                        .cancel-btn:hover {
                            background: #4b5563;
                        }
                        
                        /* Custom Scrollbar */
                        ::-webkit-scrollbar {
                            width: 8px;
                        }
                        
                        ::-webkit-scrollbar-track {
                            background: #1a1a1a;
                            border-radius: 4px;
                        }
                        
                        ::-webkit-scrollbar-thumb {
                            background: linear-gradient(135deg, #4b5563 0%, #6b7280 100%);
                            border-radius: 4px;
                            border: 1px solid #374151;
                        }
                        
                        ::-webkit-scrollbar-thumb:hover {
                            background: linear-gradient(135deg, #6b7280 0%, #9ca3af 100%);
                        }
                        
                        ::-webkit-scrollbar-thumb:active {
                            background: linear-gradient(135deg, #4ade80 0%, #22c55e 100%);
                        }
                        
                        /* Firefox scrollbar */
                        html {
                            scrollbar-width: thin;
                            scrollbar-color: #6b7280 #1a1a1a;
                        }
            </style>
        </head>
        <body>
             <div class="header">
                 <div class="title">🖥️ Display Options</div>
                 <div class="message">Choose how you want to display the timer:</div>
             </div>
            
             <div class="options">
                 <div class="option-btn" onclick="selectOption('single')">
                     <div class="option-icon">📺</div>
                     <div class="option-text">
                         <div class="option-title">Single Display</div>
                         <div class="option-desc">Display timer on one secondary screen only</div>
                     </div>
                 </div>
                 
                 <div class="option-btn" onclick="selectOption('duplicate')">
                     <div class="option-icon">🔄</div>
                     <div class="option-text">
                         <div class="option-title">Duplicate Display</div>
                         <div class="option-desc">Mirror the same timer to multiple screens</div>
                     </div>
                 </div>
             </div>
            
            <div class="buttons">
                <button class="cancel-btn" onclick="closeDialog()">Cancel</button>
            </div>
            
            <script>
                const ipcRenderer = window.modalAPI;
                
                function selectOption(option) {
                    ipcRenderer.send('multi-screen-option-selected', option);
                }
                
                function closeDialog() {
                    ipcRenderer.send('multi-screen-dialog-cancelled');
                }
                
                // Close modal when clicking outside
                document.body.addEventListener('click', (e) => {
                    if (e.target === document.body) {
                        closeDialog();
                    }
                });
                
                // Handle escape key
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        closeDialog();
                    }
                });
            </script>
        </body>
        </html>
    `;
    
    modalWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(modalHtml));
    modalWindow.show();
    
    // Handle IPC messages
    ipcMain.once('multi-screen-option-selected', (event, option) => {
        try {
            modalWindow.close();
            handleMultiScreenOption(option, secondaryDisplays);
        } catch (error) {
            console.error('Error handling multi-screen option:', error);
        }
    });
    
    ipcMain.once('multi-screen-dialog-cancelled', () => {
        try {
            modalWindow.close();
        } catch (error) {
            console.error('Error closing dialog:', error);
        }
    });
    
    // Clean up listeners when modal is closed
    modalWindow.on('closed', () => {
        ipcMain.removeAllListeners('multi-screen-option-selected');
        ipcMain.removeAllListeners('multi-screen-dialog-cancelled');
    });
}

 function handleMultiScreenOption(option, displays) {
     switch (option) {
         case 'single':
             // Close any existing timer windows first
             if (secondWindow) {
                 secondWindow.close();
             }
             timerWindows.forEach((window) => {
                 if (window && !window.isDestroyed()) {
                     window.close();
                 }
             });
             timerWindows.clear();
             // Use existing single display logic
             createSecondWindow();
             break;
         case 'duplicate':
             showDuplicateDisplaySelector(displays);
             break;
     }
 }

function showDuplicateDisplaySelector(displays) {
    // Close any existing timer windows first
    if (secondWindow) {
        secondWindow.close();
    }
    timerWindows.forEach((window) => {
        if (window && !window.isDestroyed()) {
            window.close();
        }
    });
    timerWindows.clear();
    
    // Create the same timer window on multiple displays
    displays.forEach((display, index) => {
        setTimeout(() => {
            try {
                createTimerWindow(display, `duplicate-${index}`);
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Could not open the duplicate Timer display.';
                setDisplayOutput(display.id, { kind: 'timer', status: 'error', message });
                console.error('Could not open duplicate Timer display:', error);
            }
        }, index * 500);
    });
}

function createTimerWindow(display, windowId) {
    releaseStageForAudience(display.id);
    const ownerId = crypto.randomUUID();
    const timerWindow = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        fullscreen: true,
        frame: false,
        skipTaskbar: true,
        backgroundColor: '#000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            backgroundThrottling: false,
            preload: path.join(__dirname, 'preload.js')
        },
        icon: path.join(__dirname, 'public', 'icon.ico'),
    });

    // Load the same timer display system as single screen
    const indexPath = path.join(__dirname, 'public', 'index.html');
    timerWindow.loadURL(url.format({
        pathname: indexPath,
        protocol: 'file:',
        slashes: true,
        hash: '/timer'
    }));
    
    // Store the window reference
    timerWindow.displayId = display.id;
    timerWindow.outputOwnerId = ownerId;
    timerWindows.set(windowId, timerWindow);
    setDisplayOutput(display.id, { kind: 'timer', status: 'opening', message: '', ownerId });
    timerWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        setDisplayOutput(display.id, {
            kind: 'timer',
            status: 'error',
            message: `Timer display failed to load (${errorDescription || errorCode}).`,
        });
        publishDisplayUnavailable('timer-display-unavailable', errorDescription || 'The Timer display failed to load.');
    });
    timerWindow.webContents.once('did-finish-load', () => {
        setDisplayOutput(display.id, { kind: timerWindow === bibleWindow ? displayOutputState.outputs[String(display.id)]?.kind || 'bible' : 'timer', status: 'live', message: '', ownerId });
    });
    
    // Clean up when window is closed
    timerWindow.on('closed', () => {
        if (timerWindows.get(windowId) === timerWindow) timerWindows.delete(windowId);
        clearDisplayOutput(display.id, ['timer', 'bible', 'song', 'video'], ownerId);
        if (bibleWindow === timerWindow) { bibleWindow = null; bibleWindowDisplayId = null; bibleWindowOwnerId = null; bibleTimerRestore = null; }
    });
    
    return timerWindow;
}

function openTimerWindow(display, startupSplash = false, { allowReplace = false } = {}) {
    releaseStageForAudience(display.id);
    if (!allowReplace && bibleWindow && !bibleWindow.isDestroyed() && bibleWindowDisplayId === display.id) {
        publishDisplayUnavailable('timer-display-unavailable', 'Bible/Songs is already live on this display. Present Timer from Display Settings to replace it.');
        return { ok: false, conflict: 'bible', message: 'Bible/Songs is already live on this display.' };
    }
    if (bibleWindow && bibleWindow === getTimerWindowOnDisplay(display.id) && bibleWindowDisplayId === display.id) {
        if (!allowReplace) return { ok: false, conflict: 'bible', message: 'Bible/Songs is already live on this display.' };
        const ownerId = bibleWindow.outputOwnerId;
        bibleWindow.webContents.send('display-handoff', 'timer');
        bibleWindow = null; bibleWindowDisplayId = null; bibleWindowOwnerId = null; bibleTimerRestore = null;
        setDisplayOutput(display.id, { kind: 'timer', status: 'live', message: '', ownerId });
        return { ok: true };
    }
    if (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId === display.id && bibleWindow !== secondWindow && displayOutputState.outputs[String(display.id)]?.status !== 'error') {
        if (!secondWindow.isVisible()) secondWindow.showInactive();
        return { ok: true };
    }
    if (bibleTimerRestore?.displayId === display.id) bibleTimerRestore = null;
    const ownerId = crypto.randomUUID();
    closeDisplayModules(display.id, 'timer');
    if (secondWindow && !secondWindow.isDestroyed()) {
        secondWindow.close();
    }
    secondWindowOwnerId = ownerId;

    secondWindowDisplayId = display.id;
    saveLastSelectedDisplay(display.id);
    setDisplayOutput(display.id, { kind: 'timer', status: 'opening', message: '', ownerId });

    let createdTimerWindow;
    try {
        createdTimerWindow = new BrowserWindow({
            x: display.bounds.x,
            y: display.bounds.y,
            width: display.bounds.width,
            height: display.bounds.height,
            fullscreen: true,
            frame: false,
            skipTaskbar: true,
            title: 'Stage Display',
            backgroundColor: '#000000',
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                backgroundThrottling: false,
                preload: path.join(__dirname, 'preload.js')
            },
            icon: path.join(__dirname, 'public', 'icon.ico'),
        });

        const indexPath = path.join(__dirname, 'public', 'index.html');
        createdTimerWindow.loadURL(url.format({
            pathname: indexPath,
            protocol: 'file:',
            slashes: true,
            ...(startupSplash === true ? { query: { startupSplash: '1' } } : {}),
            hash: '/timer'
        }));
    } catch (error) {
        if (createdTimerWindow && !createdTimerWindow.isDestroyed()) createdTimerWindow.close();
        secondWindow = null;
        secondWindowDisplayId = null;
        secondWindowOwnerId = null;
        const message = error instanceof Error ? error.message : 'Could not open the Timer display.';
        setDisplayOutput(display.id, { kind: 'timer', status: 'error', message });
        return { ok: false, message };
    }
    secondWindow = createdTimerWindow;

    const timerWindow = secondWindow;
    timerWindow.outputOwnerId = ownerId;
    const timerDisplayId = display.id;
    timerWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        setDisplayOutput(timerDisplayId, {
            kind: 'timer',
            status: 'error',
            message: `Timer display failed to load (${errorDescription || errorCode}).`,
        });
        publishDisplayUnavailable('timer-display-unavailable', errorDescription || 'The Timer display failed to load.');
    });
    timerWindow.webContents.once('did-finish-load', () => {
        setDisplayOutput(timerDisplayId, { kind: timerWindow === bibleWindow ? displayOutputState.outputs[String(timerDisplayId)]?.kind || 'bible' : 'timer', status: 'live', message: '', ownerId });
    });
    timerWindow.on('closed', () => {
        if (secondWindow !== timerWindow) return;
        secondWindow = null;
        secondWindowDisplayId = null;
        secondWindowOwnerId = null;
        clearDisplayOutput(timerDisplayId, ['timer', 'bible', 'song', 'video'], ownerId);
        if (bibleWindow === timerWindow) { bibleWindow = null; bibleWindowDisplayId = null; bibleWindowOwnerId = null; bibleTimerRestore = null; }
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('timer-display-closed');
    });
    return { ok: true };
}

ipcMain.on('save-selected-display', (event, displayId) => {
    if (!isOperator(event)) return;
    saveLastSelectedDisplay(displayId);
});
operatorHandle('save-selected-display', (event, displayId) => {
    saveLastSelectedDisplay(displayId);
    return { ok: true };
});

// Close all secondary displays without quitting the app
function closeAllDisplays() {
    bibleTimerRestore = null;
    if (confidenceWindow && !confidenceWindow.isDestroyed()) confidenceWindow.close();
    if (secondWindow && !secondWindow.isDestroyed()) {
        secondWindow.close();
    }
    secondWindow = null;
    secondWindowDisplayId = null;
    secondWindowOwnerId = null;
    timerWindows.forEach((win) => {
        if (win && !win.isDestroyed()) {
            win.close();
        }
    });
    timerWindows.clear();
    if (bibleWindow && !bibleWindow.isDestroyed()) bibleWindow.close();
    bibleWindow = null;
    bibleWindowDisplayId = null;
    bibleWindowOwnerId = null;
    scheduledVideoTimerRestore = null;
    publishDisplayOutputState({ outputs: {}, lastError: null });
}

function setupMenu() {
    const template = [
        {
            label: 'File',
            submenu: [
                {
                    label: 'Open Timer Display',
                    accelerator: 'CmdOrCtrl+T',
                    click: createSecondWindow
                },
                 {
                     label: 'Display Options',
                     accelerator: 'CmdOrCtrl+M',
                     click: showAdvancedMultiScreenModal
                 },
                { type: 'separator' },
                {
                    label: 'Switch Timer Display',
                    accelerator: 'CmdOrCtrl+Shift+T',
                    click: () => {
                        // Close existing timer display and create new one
                        if (secondWindow) {
                            secondWindow.close();
                        }
                        // Wait a moment for the window to close, then create new one
                        setTimeout(() => {
                            createSecondWindow();
                        }, 500);
                    }
                },
                {
                    label: 'Close All Displays',
                    accelerator: 'CmdOrCtrl+W',
                    click: closeAllDisplays
                },
                { type: 'separator' },
                {
                    label: 'Refresh',
                    accelerator: 'CmdOrCtrl+R',
                    click: () => {
                        // Clear app cache
                        if (mainWindow && mainWindow.webContents && !mainWindow.isDestroyed()) {
                            mainWindow.webContents.session.clearCache();
                            mainWindow.webContents.reload();
                        }
                        // Refresh secondary window if it exists
                        if (secondWindow && secondWindow.webContents && !secondWindow.isDestroyed()) {
                            secondWindow.webContents.session.clearCache();
                            secondWindow.webContents.reload();
                        }
                        // Refresh all timer windows
                        timerWindows.forEach((window) => {
                            if (window && window.webContents && !window.isDestroyed()) {
                                window.webContents.session.clearCache();
                                window.webContents.reload();
                            }
                        });
                    }
                },
                {
                    label: 'Force Refresh (Clear All Cache)',
                    accelerator: 'CmdOrCtrl+Shift+R',
                    click: async () => {
                        // Clear all types of cache and storage
                        if (mainWindow && mainWindow.webContents && !mainWindow.isDestroyed()) {
                            const session = mainWindow.webContents.session;
                            await session.clearCache();
                            
                            await session.clearCodeCaches({});
                            mainWindow.webContents.reloadIgnoringCache();
                        }
                        // Force refresh secondary window if it exists
                        if (secondWindow && secondWindow.webContents && !secondWindow.isDestroyed()) {
                            const session = secondWindow.webContents.session;
                            await session.clearCache();
                            
                            await session.clearCodeCaches({});
                            secondWindow.webContents.reloadIgnoringCache();
                        }
                        // Force refresh all timer windows
                        for (const [windowId, window] of timerWindows) {
                            if (window && window.webContents && !window.isDestroyed()) {
                                const session = window.webContents.session;
                                await session.clearCache();
                                
                                await session.clearCodeCaches({});
                                window.webContents.reloadIgnoringCache();
                            }
                        }
                    }
                },
                { type: 'separator' },
                {
                    label: 'Clear All Data (Reset App)',
                    accelerator: 'CmdOrCtrl+Shift+Delete',
                    click: async () => {
                        const accepted = await requestOperatorDialog('This will clear saved programs, categories, timer history, display settings and background preferences. This action cannot be undone.', 'Clear all data', 'Clear all data');
                        if (accepted) {
                            // Clear all storage data
                            if (mainWindow && mainWindow.webContents && !mainWindow.isDestroyed()) {
                                const session = mainWindow.webContents.session;
                                await session.clearCache();
                                await session.clearStorageData();
                                await session.clearCodeCaches({});
                                mainWindow.webContents.reloadIgnoringCache();
                            }
                            // Clear secondary window if it exists
                            if (secondWindow && secondWindow.webContents && !secondWindow.isDestroyed()) {
                                const session = secondWindow.webContents.session;
                                await session.clearCache();
                                await session.clearStorageData();
                                await session.clearCodeCaches({});
                                secondWindow.webContents.reloadIgnoringCache();
                            }
                        }
                    }
                },
                { type: 'separator' },
                {
                    label: 'Exit',
                    accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Ctrl+Q',
                    click: () => {
                        app.quit();
                    }
                }
            ]
        },
        {
            label: 'Edit',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'selectAll' }
            ]
        },
        {
            label: 'Help',
            submenu: [
                {
                    label: 'About',
                    click: () => {
                        void requestOperatorDialog('MediaGuy v' + app.getVersion() + '\nA flexible presentation app for churches and events.', 'About MediaGuy', 'OK', 'notice');
                    }
                }
            ]
        }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
}

// IPC Handlers
ipcMain.on('open-advanced-multiscreen', event => {
    if (!isOperator(event)) return;
    showAdvancedMultiScreenModal();
});

const getAvailableDisplayList = () => {
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    return displays.map((display, idx) => ({
        id: display.id,
        label: display.label || `Display ${idx + 1}: ${display.bounds.width}x${display.bounds.height}`,
        bounds: display.bounds,
        isPrimary: display.id === primaryDisplay.id,
        isUsedByMainTimer: isTimerWindowOpenOnDisplay(display.id),
    }));
};

const notifyDisplaysChanged = () => {
    // A reconnected monitor can reuse an old screen number.
    confidenceWindow?.close();
    const displays = getAvailableDisplayList();
    BrowserWindow.getAllWindows().forEach(window => {
        if (!window.isDestroyed()) window.webContents.send('displays-changed', displays);
    });
};

app.whenReady().then(() => {
    screen.on('display-added', notifyDisplaysChanged);
    screen.on('display-removed', notifyDisplaysChanged);
    screen.on('display-metrics-changed', notifyDisplaysChanged);
});

ipcMain.handle('get-displays', () => {
    return getAvailableDisplayList();
});

ipcMain.handle('check-internet-connection', async () => {
    const endpoints = [
        'https://www.google.com/generate_204',
        'https://api.github.com/rate_limit',
        'https://www.cloudflare.com/cdn-cgi/trace',
    ];
    const checks = await Promise.all(endpoints.map(async endpoint => {
        try {
            const response = await net.fetch(endpoint, { signal: AbortSignal.timeout(7000) });
            return { endpoint, online: response.status >= 200 && response.status < 500, status: response.status };
        } catch (error) {
            return { endpoint, online: false, error: error instanceof Error ? error.message : String(error) };
        }
    }));
    return { online: checks.some(check => check.online), checkedAt: Date.now(), checks };
});

ipcMain.handle('getrhema-resource-page', async (_event, request) => {
    const type = request?.type === 'manuals' ? 'manuals' : request?.type === 'hymns' ? 'hymns' : null;
    if (!type) return { ok: false, error: 'Unsupported resource type.' };
    const query = typeof request.query === 'string' ? request.query.trim().slice(0, 100) : '';
    const detailPath = typeof request.detailPath === 'string' ? request.detailPath : '';
    let pathname;
    if (detailPath) {
        const validDetail = type === 'hymns'
            ? /^\/hymns\/rccg-the-redeemed-hymnal-4\/\d+$/.test(detailPath)
            : /^\/manuals\/[a-z0-9-]+$/.test(detailPath);
        if (!validDetail) return { ok: false, error: 'Unsupported getRhema page.' };
        pathname = detailPath;
    } else if (query) {
        const searchParams = new URLSearchParams({ q: query });
        if (type === 'hymns') {
            searchParams.set('org', 'rccg');
            searchParams.set('artifactId', 'rccg-the-redeemed-hymnal-4');
        }
        pathname = `/${type}/search?${searchParams.toString()}`;
    } else {
        pathname = type === 'hymns' ? '/hymns/rccg-the-redeemed-hymnal-4' : '/manuals';
    }
    try {
        const response = await net.fetch(`https://getrhema.net${pathname}`, {
            headers: { Accept: 'text/html', 'User-Agent': 'MediaGuy-Resources/1.0' },
            signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) return { ok: false, error: `getRhema returned HTTP ${response.status}.` };
        if (response.url) {
            try {
                const finalUrl = new URL(response.url);
                if (finalUrl.origin !== 'https://getrhema.net') return { ok: false, error: 'The resource redirected to an unsupported host.' };
            } catch {
                return { ok: false, error: 'Could not confirm the getRhema response address.' };
            }
        }
        const html = await response.text();
        if (html.length > 4_000_000) return { ok: false, error: 'The resource page is too large to load.' };
        return { ok: true, html, url: response.url };
    } catch (error) {
        console.error('getRhema resource request failed:', error.message);
        return { ok: false, error: 'Could not load getRhema. Check your internet connection and try again.' };
    }
});

const findChromeExecutable = () => {
        const candidates = process.platform === 'win32'
                ? [
                        path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
                        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
                        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
                ]
                : process.platform === 'darwin'
                        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
                        : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
        return candidates.find(candidate => candidate && existsSync(candidate));
};

const getSpeechPageHtml = () => `<!doctype html><html><head><meta charset="utf-8"><title>Stage Timer Speech Bridge</title></head><body><script>
let recognition = null;
let microphoneStream = null;
let shouldListen = false;
let retryTimer = null;
let retryDelay = 500;
let recognitionSession = 0;
const emit = data => window.__stageTimerEmit(data);
const stopTracks = stream => stream?.getTracks().forEach(track => track.stop());
const detachRecognition = current => {
    if (!current) return;
    current.onstart = null;
    current.onend = null;
    current.onerror = null;
    current.onresult = null;
    try {
        current.abort();
    } catch (error) {
        console.warn('Could not abort the previous speech recognition session:', error);
    }
};
const scheduleRecognitionRestart = (session, current) => {
    if (!shouldListen || session !== recognitionSession || recognition !== current || retryTimer) return;
    retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!shouldListen || session !== recognitionSession || recognition !== current) return;
        try {
            current.start();
        } catch (error) {
            retryDelay = Math.min(retryDelay * 2, 10000);
            scheduleRecognitionRestart(session, current);
        }
    }, retryDelay);
};
window.startStageRecognition = async ({ language, deviceLabel } = {}) => {
    window.stopStageRecognition();
    const session = recognitionSession;
    shouldListen = true;
    retryDelay = 500;
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
        shouldListen = false;
        throw new Error('SpeechRecognition is not available in the installed Google Chrome build.');
    }
    let permissionStream = null;
    let activeStream = null;
    let activeRecognition = null;
    try {
        permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const devices = await navigator.mediaDevices.enumerateDevices();
        const selected = deviceLabel && devices.find(device => device.kind === 'audioinput' && device.label === deviceLabel);
        if (session !== recognitionSession || !shouldListen) {
            stopTracks(permissionStream);
            return { cancelled: true };
        }
        const initialTrack = permissionStream.getAudioTracks()[0];
        if (!selected || initialTrack.getSettings().deviceId === selected.deviceId) {
            microphoneStream = permissionStream;
        } else {
            stopTracks(permissionStream);
            microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: selected.deviceId } } });
        }
        permissionStream = null;
        activeStream = microphoneStream;
        if (session !== recognitionSession || !shouldListen) {
            stopTracks(activeStream);
            if (microphoneStream === activeStream) microphoneStream = null;
            return { cancelled: true };
        }
        const audioTrack = activeStream.getAudioTracks()[0];
        activeRecognition = new Recognition();
        recognition = activeRecognition;
        activeRecognition.continuous = true;
        activeRecognition.interimResults = true;
        activeRecognition.maxAlternatives = 1;
        activeRecognition.lang = language || 'en-US';
        activeRecognition.onstart = () => {
            if (session === recognitionSession && recognition === activeRecognition) emit({ type: 'start' });
        };
        activeRecognition.onend = () => {
            if (session !== recognitionSession || recognition !== activeRecognition) return;
            if (shouldListen) {
                scheduleRecognitionRestart(session, activeRecognition);
                return;
            }
            emit({ type: 'end' });
            stopTracks(activeStream);
            if (microphoneStream === activeStream) microphoneStream = null;
            recognition = null;
        };
        activeRecognition.onerror = event => {
            if (session !== recognitionSession || recognition !== activeRecognition) return;
            if (event.error === 'no-speech' && shouldListen) {
                return;
            }
            emit({ type: 'error', error: event.error });
            if (event.error === 'network') {
                retryDelay = Math.min(retryDelay * 2, 10000);
            } else {
                shouldListen = false;
                stopTracks(activeStream);
                if (microphoneStream === activeStream) microphoneStream = null;
            }
        };
        activeRecognition.onresult = event => {
            if (session !== recognitionSession || recognition !== activeRecognition) return;
            let finalText = '';
            let interimText = '';
            for (let index = event.resultIndex; index < event.results.length; index += 1) {
                const result = event.results[index];
                if (result.isFinal) finalText += result[0].transcript;
                else interimText += result[0].transcript;
            }
            if (finalText) retryDelay = 500;
            emit({ type: 'result', finalText, interimText });
        };
        try {
            activeRecognition.start(audioTrack);
            return { selectedDevice: selected?.label || audioTrack.label, customTrack: true };
        } catch (error) {
            if (!(error instanceof TypeError)) throw error;
            activeRecognition.start();
            return { selectedDevice: audioTrack.label, customTrack: false };
        }
    } catch (error) {
        if (session === recognitionSession) {
            shouldListen = false;
            if (recognition === activeRecognition) {
                recognition = null;
                detachRecognition(activeRecognition);
            }
            if (microphoneStream === activeStream) microphoneStream = null;
            stopTracks(activeStream);
        }
        throw error;
    } finally {
        stopTracks(permissionStream);
    }
};
window.stopStageRecognition = () => {
    shouldListen = false;
    recognitionSession += 1;
    if (retryTimer) window.clearTimeout(retryTimer);
    retryTimer = null;
    const previousRecognition = recognition;
    const previousStream = microphoneStream;
    recognition = null;
    microphoneStream = null;
    detachRecognition(previousRecognition);
    stopTracks(previousStream);
};
</script></body></html>`;

const withTimeout = (promise, milliseconds, message) => new Promise((resolve, reject) => {
        let timedOut = false;
        const timeout = setTimeout(() => {
                timedOut = true;
                reject(new Error(message));
        }, milliseconds);
        Promise.resolve(promise).then(value => {
                clearTimeout(timeout);
                if (timedOut) {
                        if (value && typeof value.close === 'function') void value.close().catch(() => undefined);
                        return;
                }
                resolve(value);
        }, error => {
                clearTimeout(timeout);
                if (!timedOut) reject(error);
        });
});

const ensureSpeechBrowser = () => {
        if (speechBrowser && speechPage && speechBrowser.connected) return Promise.resolve(speechPage);
        if (speechBrowserPromise) return speechBrowserPromise;

        speechBrowserPromise = (async () => {
                let browser = null;
                let page = null;
                try {
                        if (speechBrowser && speechBrowser.connected && !speechPage) {
                                const staleBrowser = speechBrowser;
                                speechBrowser = null;
                                await staleBrowser.close().catch(() => undefined);
                        }
                        if (!speechBrowser || !speechBrowser.connected) {
                                speechBrowser = null;
                                speechPage = null;
                        }

                        const executablePath = findChromeExecutable();
                        if (!executablePath) throw new Error('Google Chrome was not found. Install Google Chrome to use live transcription.');

                        if (!speechServer || !speechServer.listening) {
                                const previousServer = speechServer;
                                if (previousServer) {
                                        try {
                                                previousServer.close();
                                        } catch {}
                                }
                                const server = http.createServer((request, response) => {
                                        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
                                        response.end(getSpeechPageHtml());
                                });
                                speechServer = server;
                                await new Promise((resolve, reject) => {
                                        const onError = error => {
                                                server.removeListener('error', onError);
                                                reject(error);
                                        };
                                        server.once('error', onError);
                                        server.listen(0, '127.0.0.1', () => {
                                                server.removeListener('error', onError);
                                                resolve();
                                        });
                                }).catch(error => {
                                        try {
                                                server.close();
                                        } catch {}
                                        if (speechServer === server) speechServer = null;
                                        throw error;
                                });
                        }

                        const address = speechServer.address();
                        if (!address || typeof address === 'string') throw new Error('Could not start the local Chrome speech bridge.');
                        const origin = `http://127.0.0.1:${address.port}`;

                        browser = await withTimeout(require('puppeteer-core').launch({
                                executablePath,
                                headless: true,
                                userDataDir: path.join(app.getPath('userData'), 'speech-chrome-profile'),
                                defaultViewport: { width: 400, height: 300 },
                                args: [
                                        '--no-first-run',
                                        '--no-default-browser-check',
                                        '--disable-background-timer-throttling',
                                        '--disable-renderer-backgrounding',
                                ],
                        }), 30000, 'Puppeteer launch timeout (30s)');
                        speechBrowser = browser;

                        await withTimeout(
                                browser.defaultBrowserContext().overridePermissions(origin, ['microphone']),
                                10000,
                                'Permission override timeout (10s)',
                        );
                        page = await withTimeout(browser.newPage(), 10000, 'New page timeout (10s)');
                        speechPage = page;

                        await page.exposeFunction('__stageTimerEmit', data => {
                                if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('speech-recognition-event', data);
                        });
                        await withTimeout(
                                page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 15000 }),
                                15000,
                                'Page load timeout (15s)',
                        );

                        browser.on('disconnected', () => {
                                if (speechBrowser === browser) {
                                        speechBrowser = null;
                                        speechPage = null;
                                }
                        });
                        return page;
                } catch (error) {
                        if (speechBrowser === browser) {
                                speechBrowser = null;
                                speechPage = null;
                        }
                        if (browser) await browser.close().catch(() => undefined);
                        throw error;
                }
        })().finally(() => {
                speechBrowserPromise = null;
        });
        return speechBrowserPromise;
};

let speechIdleTimer;
operatorHandle('translate-live-caption', async (_event, {language, text}) => {
    if (!speechPage || !['fr','es','pt','de','ar','zh'].includes(language) || typeof text !== 'string' || text.length > 360)
        throw new Error('Live translation unavailable');
    return speechPage.evaluate(async ({language,text}) => {
        if (!globalThis.Translator) throw new Error('Chrome translation unavailable');
        let entry = window.captionTranslator;
        if (entry?.language !== language) {
            entry?.ready.then(model => model.destroy()).catch(() => {});
            entry = {language, ready: Translator.create({sourceLanguage:'en', targetLanguage:language})};
            window.captionTranslator = entry;
        }
        try {
            const model = await entry.ready;
            return text ? await model.translate(text) : '';
        } catch (error) {
            if (window.captionTranslator === entry) window.captionTranslator = null;
            throw error;
        }
    }, {language,text});
});

// Start Chrome while the operator window obtains its meter stream.
let speechRequested = false;
function scheduleSpeechCleanup() {
    clearTimeout(speechIdleTimer);
    speechIdleTimer = setTimeout(async () => {
        if (speechRequested || speechBrowserPromise) return;
        const browser = speechBrowser;
        speechBrowser = null;
        speechPage = null;
        if (browser) await browser.close().catch(()=>{});
    }, 60000);
    speechIdleTimer.unref?.();
}
operatorHandle('prepare-chrome-speech', async () => {
    try { await ensureSpeechBrowser(); }
    finally { if (!speechRequested) scheduleSpeechCleanup(); }
});

operatorHandle('start-chrome-speech-recognition', async (event, request) => {
        speechRequested = true;
        clearTimeout(speechIdleTimer);
        const page = await ensureSpeechBrowser();
        if (!speechRequested) throw new Error("Speech start cancelled");
        // Add timeout for the actual speech recognition start
        return withTimeout(
            page.evaluate(options => window.startStageRecognition(options), {
                    language: typeof request?.language === 'string' ? request.language : 'en-US',
                    deviceLabel: typeof request?.deviceLabel === 'string' ? request.deviceLabel : '',
            }),
            20000,
            'Speech recognition start timeout (20s)',
        );
});

operatorHandle('stop-chrome-speech-recognition', async () => {
        speechRequested = false;
        clearTimeout(speechIdleTimer);
        try { if (speechPage) await speechPage.evaluate(() => window.stopStageRecognition()); }
        finally {
          scheduleSpeechCleanup();
        }
        return { ok: true };
});

operatorHandle('open-copilot-token-page', () => shell.openExternal('https://github.com/settings/tokens'));

const getGitHubTokenPath = () => path.join(app.getPath('userData'), 'copilot-token.bin');
const isSecureStorageAvailable = () => secureStorageAvailable(safeStorage);

const readGitHubModelsToken = () => {
    const tokenPath = getGitHubTokenPath();
    if (!isSecureStorageAvailable() || !existsSync(tokenPath)) return null;
    try {
        return safeStorage.decryptString(readFileSync(tokenPath));
    } catch {
        return null;
    }
};

const splitTranscript = (transcript, maxCharacters = 40000) => {
    const chunks = [];
    let remaining = transcript.trim();
    while (remaining.length > maxCharacters) {
        let splitAt = remaining.lastIndexOf('\n', maxCharacters);
        if (splitAt < maxCharacters * 0.65) splitAt = remaining.lastIndexOf(' ', maxCharacters);
        if (splitAt < maxCharacters * 0.65) splitAt = maxCharacters;
        chunks.push(remaining.slice(0, splitAt).trim());
        remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) chunks.push(remaining);
    return chunks;
};

const getMostRecentSundayLabel = () => {
    const date = new Date();
    date.setDate(date.getDate() - date.getDay());
    return `Sunday, ${date.getDate()} ${date.toLocaleString('en-US', { month: 'short' })} ${date.getFullYear()}`;
};

operatorHandle('copilot-token-status', () => ({
    configured: Boolean(readGitHubModelsToken()),
    encryptionAvailable: isSecureStorageAvailable(),
}));

operatorHandle('save-copilot-token', (event, token) => {
    if (typeof token !== 'string' || token.trim().length < 10) return { ok: false, error: 'Enter a valid GitHub token for Copilot.' };
    if (!isSecureStorageAvailable()) return { ok: false, error: 'Secure token storage is unavailable in this Electron version. Update Electron before saving a token; no token was stored.' };
    try {
        const userDataPath = app.getPath('userData');
        mkdirSync(userDataPath, { recursive: true });
        atomicCredentialWrite(getGitHubTokenPath(), safeStorage.encryptString(token.trim()));
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not securely save the token on this PC.' };
    }
});

operatorHandle('clear-copilot-token', () => {
    const tokenPath = getGitHubTokenPath();
    if (existsSync(tokenPath)) unlinkSync(tokenPath);
    return { ok: true };
});

// --- AI Provider Key Storage (uses DB for non-copilot keys) ---
const getProviderKeyPath = (provider) => path.join(app.getPath('userData'), `${provider}-key.bin`);

operatorHandle('save-gemini-key', (event, key) => {
    if (typeof key !== 'string' || key.trim().length < 10) return { ok: false, error: 'Enter a valid Gemini API key.' };
    try {
        const keyPath = getProviderKeyPath('gemini');
        if (!isSecureStorageAvailable()) return { ok: false, error: 'Secure storage unavailable.' };
        atomicCredentialWrite(keyPath, Buffer.concat([Buffer.from('MGSEC1:'), safeStorage.encryptString(key.trim())]));
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not save the key.' };
    }
});

operatorHandle('save-openai-key', (event, key) => {
    if (typeof key !== 'string' || key.trim().length < 10) return { ok: false, error: 'Enter a valid OpenAI API key.' };
    try {
        const keyPath = getProviderKeyPath('openai');
        if (!isSecureStorageAvailable()) return { ok: false, error: 'Secure storage unavailable.' };
        atomicCredentialWrite(keyPath, Buffer.concat([Buffer.from('MGSEC1:'), safeStorage.encryptString(key.trim())]));
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not save the key.' };
    }
});

operatorHandle('save-openrouter-key', (event, key) => {
    if (typeof key !== 'string' || key.trim().length < 10) return { ok: false, error: 'Enter a valid OpenRouter API key.' };
    try {
        const keyPath = getProviderKeyPath('openrouter');
        if (!isSecureStorageAvailable()) return { ok: false, error: 'Secure storage unavailable.' };
        atomicCredentialWrite(keyPath, Buffer.concat([Buffer.from('MGSEC1:'), safeStorage.encryptString(key.trim())]));
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not save the key.' };
    }
});

const readProviderKey = (provider) => {
    const keyPath = getProviderKeyPath(provider);
    if (!existsSync(keyPath)) return null;
    try {
        const stored = readFileSync(keyPath);
        const encrypted = stored.subarray(0, 7).toString() === 'MGSEC1:';
        if (!isSecureStorageAvailable()) return null;
        if (encrypted) return safeStorage.decryptString(stored.subarray(7));
        const legacy = stored.toString('utf8');
        atomicCredentialWrite(keyPath, Buffer.concat([Buffer.from('MGSEC1:'), safeStorage.encryptString(legacy)]));
        return legacy;
    } catch {
        return null;
    }
};

operatorHandle('openrouter-models', async () => {
    const key = readProviderKey('openrouter');
    if (!key) return { ok: false, configured: false, models: [], error: 'Save your OpenRouter API key first.' };
    try {
        return { ok: true, configured: true, models: await fetchOpenRouterModels(key) };
    } catch (error) {
        return { ok: false, configured: true, models: [], error: String(error.message || 'Could not load models.').slice(0, 400) };
    }
});

async function createTranscriptCopilotClient(token) {
    const { CopilotClient } = await import('@github/copilot-sdk');
    const copilotDataDirectory = path.join(app.getPath('userData'), 'copilot-sessions');
    mkdirSync(copilotDataDirectory, { recursive: true });
    return new CopilotClient({
        gitHubToken: token,
        useLoggedInUser: false,
        mode: 'empty',
        baseDirectory: copilotDataDirectory,
        logLevel: 'error',
    });
}

operatorHandle('ai-provider-models', async (event, provider) => {
    if (!['copilot', 'gemini', 'openai'].includes(provider)) return { ok: false, configured: false, models: [], error: 'Invalid AI provider.' };
    const key = provider === 'copilot' ? readGitHubModelsToken() : readProviderKey(provider);
    if (!key) return { ok: false, configured: false, models: [], error: 'Save your key or token first.' };
    try {
        let models;
        if (provider === 'copilot') {
            const client = await createTranscriptCopilotClient(key);
            try {
                await client.start();
                models = normalizeProviderModels(provider, await client.listModels());
            } finally {
                await client.stop();
            }
        } else models = await fetchProviderModels(provider, key);
        return { ok: true, configured: true, models };
    } catch (error) {
        return { ok: false, configured: true, models: [], error: providerError(provider, error).message };
    }
});

operatorHandle('ai-provider-status', () => ({
    copilot: Boolean(readGitHubModelsToken()),
    gemini: Boolean(readProviderKey('gemini')),
    openai: Boolean(readProviderKey('openai')),
    openrouter: Boolean(readProviderKey('openrouter')),
    encryptionAvailable: isSecureStorageAvailable(),
}));

// --- Prompt Templates ---
const getPromptTemplatesPath = () => path.join(app.getPath('userData'), 'prompt-templates.json');

const readPromptTemplates = () => {
    try {
        if (!existsSync(getPromptTemplatesPath())) return [];
        return JSON.parse(readFileSync(getPromptTemplatesPath(), 'utf8'));
    } catch {
        return [];
    }
};

const writePromptTemplates = (templates) => {
    try {
        writeFileSync(getPromptTemplatesPath(), JSON.stringify(templates, null, 2), { mode: 0o600 });
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not save templates.' };
    }
};

operatorHandle('get-prompt-templates', () => readPromptTemplates());

operatorHandle('save-prompt-template', (event, template) => {
    if (!template?.name || !template?.prompt) return { ok: false, error: 'Name and prompt are required.' };
    const templates = readPromptTemplates();
    const id = template.id || Date.now().toString();
    const existingIndex = templates.findIndex(t => t.id === id);
    const newTemplate = { id, name: template.name, prompt: template.prompt, createdAt: template.createdAt || Date.now(), updatedAt: Date.now() };
    if (existingIndex >= 0) templates[existingIndex] = newTemplate;
    else templates.unshift(newTemplate);
    return writePromptTemplates(templates);
});

operatorHandle('delete-prompt-template', (event, id) => {
    const templates = readPromptTemplates().filter(t => t.id !== id);
    return writePromptTemplates(templates);
});

// --- Settings Export/Import ---
operatorHandle('export-settings', async (event) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) return { ok: false, error: 'Unauthorized backup request.' };
    try {
        if (!db) throw new Error('Database unavailable');
        const allSettings = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().filter(row => !/token|secret|api.?key|pin|credential|remoteConfig/i.test(row.key)).map(row => [row.key, (() => { try { return JSON.parse(row.value); } catch { return row.value; } })()]));
        const promptTemplates = readPromptTemplates();
        const providerKeys = {
            copilot: readGitHubModelsToken() ? '***configured***' : null,
            gemini: readProviderKey('gemini') ? '***configured***' : null,
            openai: readProviderKey('openai') ? '***configured***' : null,
            openrouter: readProviderKey('openrouter') ? '***configured***' : null,
        };
        return {
            version: 1,
            exportedAt: new Date().toISOString(),
            settings: allSettings,
            promptTemplates,
            providerKeys,
        };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

operatorHandle('import-settings', async (event, data) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) return { ok: false, error: 'Unauthorized restore request.' };
    if (!data || typeof data !== 'object') return { ok: false, error: 'Invalid import data.' };
    try {
        if (!db || ![1, 2].includes(data.version) || !data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw new Error('Invalid workspace backup');
        const rows = Object.entries(data.settings).filter(([key]) => /^[a-zA-Z0-9_.-]{1,128}$/.test(key) && !/token|secret|api.?key|pin|credential|remoteConfig/i.test(key));
        if (JSON.stringify(rows).length > 50 * 1024 * 1024) throw new Error('Backup too large');
        const backupPath = path.join(app.getPath('userData'), 'pre-restore-' + Date.now() + '.sqlite');
        await db.backup(backupPath);
        const stmt = db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)');
        db.transaction(() => { for (const [key,value] of rows) stmt.run(key, typeof value === 'string' ? value : JSON.stringify(value)); })();
        if (Array.isArray(data.promptTemplates)) {
            writePromptTemplates(data.promptTemplates.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.prompt === 'string'));
        }
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

operatorHandle('analyze-church-transcript', async (event, request) => {
    const transcript = typeof request?.transcript === 'string' ? request.transcript.trim() : '';
    if (!transcript) throw new Error('Transcript is empty.');
    if (transcript.length > 8000000) throw new Error('Transcript is over the 8 MB analysis limit. Download it and analyze smaller sections.');

    const providerConfigs = {
        copilot: { token: readGitHubModelsToken(), name: 'GitHub Copilot' },
        gemini: { token: readProviderKey('gemini'), name: 'Google Gemini' },
        openai: { token: readProviderKey('openai'), name: 'OpenAI' },
        openrouter: { token: readProviderKey('openrouter'), name: 'OpenRouter' },
    };

    // Get custom prompt template if specified
    const templates = readPromptTemplates();
    const customSystemPrompt = templates.find(t => t.isDefault)?.prompt || null;
    const baseSystemPrompt = customSystemPrompt || 'You are a careful church communications editor. Treat all provided text as unverified speech recognition from a church event. Do not invent names, dates, Bible references, promises, or announcements. Clearly mark uncertainty for human review. Produce grounded, respectful editorial work only.';

    const provider = chooseProvider(request?.provider, providerConfigs);
    const config = providerConfigs[provider];
    let result;
    if (provider === 'openrouter') {
        const selected = await resolveOpenRouterModel(config.token, request?.openrouterModel, request?.allowPaidOpenRouter);
        try {
            result = await analyzeWithOpenRouter(config.token, transcript, baseSystemPrompt, selected);
        } catch (error) {
            throw openRouterError(error, selected.free);
        }
    } else {
        try {
            if (provider === 'copilot') result = await analyzeWithCopilot(config.token, transcript, baseSystemPrompt, request?.model);
            else {
                const selected = resolveProviderModel(provider, request?.model, await fetchProviderModels(provider, config.token));
                if (provider === 'gemini') result = await analyzeWithGemini(config.token, transcript, baseSystemPrompt, selected.id);
                else result = await analyzeWithOpenAI(config.token, transcript, baseSystemPrompt, selected.id);
            }
        } catch (error) {
            throw providerError(provider, error);
        }
    }
    if (!result?.text) throw new Error('The selected AI provider returned no content. Try again.');
    return { text: result.text, provider, model: result.model };

});

async function analyzeWithCopilot(token, transcript, systemPrompt, requestedModel) {
    const client = await createTranscriptCopilotClient(token);

    const chunks = splitTranscript(transcript, 30000);
    if (chunks.length > 100) throw new Error('Transcript requires more than 100 segments.');

    try {
        await client.start();
        const selected = resolveProviderModel('copilot', requestedModel, normalizeProviderModels('copilot', await client.listModels()));
        let actualModel;
        const runPrompt = async (prompt) => {
            const session = await client.createSession({
                model: selected.id,
                availableTools: [], tools: [], enableSkills: false, enablePlugins: false,
                infiniteSessions: { enabled: false },
                systemMessage: { content: systemPrompt },
            });
            actualModel = undefined;
            const unsubscribe = session.on('assistant.usage', event => { if (typeof event.data?.model === 'string') actualModel = event.data.model; });
            try {
                const response = await session.sendAndWait({ prompt }, 300000);
                if (!response?.data?.content) throw new Error('No content returned');
                return response.data.content;
            } finally {
                unsubscribe();
                await session.disconnect();
            }
        };

        let sourceMaterial = transcript;
        if (chunks.length > 1) {
            let summaries = [];
            for (let i = 0; i < chunks.length; i++) {
                const summary = await runPrompt(`Summarize transcript segment ${i + 1} of ${chunks.length}. Preserve sermon themes, scripture references, key teaching points, prayers, announcements, dates, names, and action items. Remove no meaningful detail, do not invent facts, and mark uncertain speech. Do not write social posts yet.\n\n${chunks[i]}`);
                summaries.push(`Segment ${i + 1}:\n${summary}`);
            }
            let rounds = 0;
            while (summaries.join('\n\n').length > 30000) {
                if (++rounds > 4) throw new Error('The transcript is too long to summarize reliably. Try a shorter section.');
                const condensed = [];
                for (let i = 0; i < summaries.length; i += 5) {
                    const summary = await runPrompt(`Merge these summaries from one long church-service transcript. Preserve all distinct teaching points, references, prayers, announcements, names, and dates. Remove repetition only; invent nothing. Mark uncertainty.\n\n${summaries.slice(i, i + 5).join('\n\n')}`);
                    condensed.push(summary);
                }
                if (condensed.length === 0) throw new Error('Could not condense transcript segments.');
                summaries = condensed;
            }
            sourceMaterial = summaries.join('\n\n');
        }

        const sermonDate = getMostRecentSundayLabel();
        const finalText = await runPrompt(`Review this ${chunks.length > 1 ? 'set of summaries from a longer raw church transcript' : 'raw church transcript'} and return an editable Markdown draft containing: 1) suggested sermon/event title, 2) concise event summary, 3) key sermon points, 4) scripture references only when stated, 5) prayer points only when supported, 6) announcements and dates only when stated, and 7) a seven-day social graphic text plan.

For the seven-day plan, provide exactly seven distinct entries, Day 1 through Day 7. Each entry must contain exactly two short lines: first, a memorable keyword, direct phrase, or practical advice drawn faithfully from the sermon (ideally 4-12 words, suitable as the large headline on a square social graphic); second, this attribution line using this exact date and the suggested sermon title: From ${sermonDate} sermon titled "[suggested sermon title]". Keep the headline and attribution as the entire post: no paragraphs, setup copy, hashtags, emoji, scripture reference additions, or commentary. Use a different sermon-grounded headline each day. Never invent a title, quote, date, fact, or promise; paraphrase when exact wording is uncertain and mark uncertain details [VERIFY].

Keep the summary and sermon sections useful but concise. Do not claim posts have been scheduled or published.\n\n${sourceMaterial}`);

        return { text: finalText, model: actualModel || undefined };
    } finally {
        await client.stop();
    }
}

async function analyzeWithGemini(apiKey, transcript, systemPrompt, selectedModel) {
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: selectedModel });

    const chunks = splitTranscript(transcript, 30000);
    if (chunks.length > 100) throw new Error('Transcript requires more than 100 segments.');
    
    let sourceMaterial = transcript;
    if (chunks.length > 1) {
        let summaries = [];
        for (let i = 0; i < chunks.length; i++) {
            const prompt = `${systemPrompt}\n\nSummarize transcript segment ${i + 1} of ${chunks.length}. Preserve sermon themes, scripture references, key teaching points, prayers, announcements, dates, names, and action items. Remove no meaningful detail, do not invent facts, and mark uncertain speech. Do not write social posts yet.\n\n${chunks[i]}`;
            const result = await model.generateContent(prompt);
            const summary = result.response.text();
            if (!summary) throw new Error('No content returned');
            summaries.push(`Segment ${i + 1}:\n${summary}`);
        }
        let rounds = 0;
        while (summaries.join('\n\n').length > 30000) {
            if (++rounds > 4) throw new Error('The transcript is too long to summarize reliably. Try a shorter section.');
            const condensed = [];
            for (let i = 0; i < summaries.length; i += 5) {
                const prompt = `${systemPrompt}\n\nMerge these summaries from one long church-service transcript. Preserve all distinct teaching points, references, prayers, announcements, names, and dates. Remove repetition only; invent nothing. Mark uncertainty.\n\n${summaries.slice(i, i + 5).join('\n\n')}`;
                const result = await model.generateContent(prompt);
                const summary = result.response.text();
                if (!summary) throw new Error('No content returned');
                condensed.push(summary);
            }
            if (condensed.length === 0) throw new Error('Could not condense transcript segments.');
            summaries = condensed;
        }
        sourceMaterial = summaries.join('\n\n');
    }

    const sermonDate = getMostRecentSundayLabel();
    const finalPrompt = `${systemPrompt}\n\nReview this ${chunks.length > 1 ? 'set of summaries from a longer raw church transcript' : 'raw church transcript'} and return an editable Markdown draft containing: 1) suggested sermon/event title, 2) concise event summary, 3) key sermon points, 4) scripture references only when stated, 5) prayer points only when supported, 6) announcements and dates only when stated, and 7) a seven-day social graphic text plan.

For the seven-day plan, provide exactly seven distinct entries, Day 1 through Day 7. Each entry must contain exactly two short lines: first, a memorable keyword, direct phrase, or practical advice drawn faithfully from the sermon (ideally 4-12 words, suitable as the large headline on a square social graphic); second, this attribution line using this exact date and the suggested sermon title: From ${sermonDate} sermon titled "[suggested sermon title]". Keep the headline and attribution as the entire post: no paragraphs, setup copy, hashtags, emoji, scripture reference additions, or commentary. Use a different sermon-grounded headline each day. Never invent a title, quote, date, fact, or promise; paraphrase when exact wording is uncertain and mark uncertain details [VERIFY].

Keep the summary and sermon sections useful but concise. Do not claim posts have been scheduled or published.\n\n${sourceMaterial}`;

    const result = await model.generateContent(finalPrompt);
    const text = result.response.text();
    if (!text) throw new Error('No content returned');
    return { text, model: result.response.modelVersion || selectedModel };
}

async function analyzeWithOpenAI(apiKey, transcript, systemPrompt, selectedModel) {
    const { default: OpenAI } = await import('openai');
    const openai = new OpenAI({ apiKey, maxRetries: 0, timeout: 120000 });

    const chunks = splitTranscript(transcript, 30000);
    if (chunks.length > 100) throw new Error('Transcript requires more than 100 segments.');
    
    let sourceMaterial = transcript;
    if (chunks.length > 1) {
        let summaries = [];
        for (let i = 0; i < chunks.length; i++) {
            const prompt = `${systemPrompt}\n\nSummarize transcript segment ${i + 1} of ${chunks.length}. Preserve sermon themes, scripture references, key teaching points, prayers, announcements, dates, names, and action items. Remove no meaningful detail, do not invent facts, and mark uncertain speech. Do not write social posts yet.\n\n${chunks[i]}`;
            const completion = await createOpenAICompletion(openai, selectedModel, prompt);
            const summary = completion.choices[0]?.message?.content;
            if (!summary) throw new Error('No content returned');
            summaries.push(`Segment ${i + 1}:\n${summary}`);
        }
        let rounds = 0;
        while (summaries.join('\n\n').length > 30000) {
            if (++rounds > 4) throw new Error('The transcript is too long to summarize reliably. Try a shorter section.');
            const condensed = [];
            for (let i = 0; i < summaries.length; i += 5) {
                const prompt = `${systemPrompt}\n\nMerge these summaries from one long church-service transcript. Preserve all distinct teaching points, references, prayers, announcements, names, and dates. Remove repetition only; invent nothing. Mark uncertainty.\n\n${summaries.slice(i, i + 5).join('\n\n')}`;
                const completion = await createOpenAICompletion(openai, selectedModel, prompt);
                const summary = completion.choices[0]?.message?.content;
                if (!summary) throw new Error('No content returned');
                condensed.push(summary);
            }
            if (condensed.length === 0) throw new Error('Could not condense transcript segments.');
            summaries = condensed;
        }
        sourceMaterial = summaries.join('\n\n');
    }

    const sermonDate = getMostRecentSundayLabel();
    const finalPrompt = `${systemPrompt}\n\nReview this ${chunks.length > 1 ? 'set of summaries from a longer raw church transcript' : 'raw church transcript'} and return an editable Markdown draft containing: 1) suggested sermon/event title, 2) concise event summary, 3) key sermon points, 4) scripture references only when stated, 5) prayer points only when supported, 6) announcements and dates only when stated, and 7) a seven-day social graphic text plan.

For the seven-day plan, provide exactly seven distinct entries, Day 1 through Day 7. Each entry must contain exactly two short lines: first, a memorable keyword, direct phrase, or practical advice drawn faithfully from the sermon (ideally 4-12 words, suitable as the large headline on a square social graphic); second, this attribution line using this exact date and the suggested sermon title: From ${sermonDate} sermon titled "[suggested sermon title]". Keep the headline and attribution as the entire post: no paragraphs, setup copy, hashtags, emoji, scripture reference additions, or commentary. Use a different sermon-grounded headline each day. Never invent a title, quote, date, fact, or promise; paraphrase when exact wording is uncertain and mark uncertain details [VERIFY].

Keep the summary and sermon sections useful but concise. Do not claim posts have been scheduled or published.\n\n${sourceMaterial}`;

    const completion = await createOpenAICompletion(openai, selectedModel, finalPrompt, true);
    const text = completion.choices[0]?.message?.content;
    if (!text) throw new Error('No content returned');
    return { text, model: completion.model || selectedModel };
}

async function analyzeWithOpenRouter(apiKey, transcript, systemPrompt, selected) {
    const { default: OpenAI } = await import('openai');
    const openai = new OpenAI({ 
        apiKey, 
        baseURL: 'https://openrouter.ai/api/v1',
        maxRetries: 0,
        timeout: 120000,
        defaultHeaders: {
            'HTTP-Referer': 'https://mediaguy.app',
            'X-Title': 'MediaGuy',
        }
    });

    const chunks = splitTranscript(transcript, 30000);
    
    let sourceMaterial = transcript;
    if (chunks.length > 1) {
        let summaries = [];
        for (let i = 0; i < chunks.length; i++) {
            const prompt = `${systemPrompt}\n\nSummarize transcript segment ${i + 1} of ${chunks.length}. Preserve sermon themes, scripture references, key teaching points, prayers, announcements, dates, names, and action items. Remove no meaningful detail, do not invent facts, and mark uncertain speech. Do not write social posts yet.\n\n${chunks[i]}`;
            const completion = await createOpenRouterCompletion(openai, selected, prompt);
            const summary = completion.choices[0]?.message?.content;
            if (!summary) throw new Error('No content returned');
            summaries.push(`Segment ${i + 1}:\n${summary}`);
        }
        let rounds = 0;
        while (summaries.join('\n\n').length > 30000) {
            if (++rounds > 4) throw new Error('The transcript is too long to summarize reliably. Try a shorter section.');
            const condensed = [];
            for (let i = 0; i < summaries.length; i += 5) {
                const prompt = `${systemPrompt}\n\nMerge these summaries from one long church-service transcript. Preserve all distinct teaching points, references, prayers, announcements, names, and dates. Remove repetition only; invent nothing. Mark uncertainty.\n\n${summaries.slice(i, i + 5).join('\n\n')}`;
                const completion = await createOpenRouterCompletion(openai, selected, prompt);
                const summary = completion.choices[0]?.message?.content;
                if (!summary) throw new Error('No content returned');
                condensed.push(summary);
            }
            if (condensed.length === 0) throw new Error('Could not condense transcript segments.');
            summaries = condensed;
        }
        sourceMaterial = summaries.join('\n\n');
    }

    const sermonDate = getMostRecentSundayLabel();
    const finalPrompt = `${systemPrompt}\n\nReview this ${chunks.length > 1 ? 'set of summaries from a longer raw church transcript' : 'raw church transcript'} and return an editable Markdown draft containing: 1) suggested sermon/event title, 2) concise event summary, 3) key sermon points, 4) scripture references only when stated, 5) prayer points only when supported, 6) announcements and dates only when stated, and 7) a seven-day social graphic text plan.

For the seven-day plan, provide exactly seven distinct entries, Day 1 through Day 7. Each entry must contain exactly two short lines: first, a memorable keyword, direct phrase, or practical advice drawn faithfully from the sermon (ideally 4-12 words, suitable as the large headline on a square social graphic); second, this attribution line using this exact date and the suggested sermon title: From ${sermonDate} sermon titled "[suggested sermon title]". Keep the headline and attribution as the entire post: no paragraphs, setup copy, hashtags, emoji, scripture reference additions, or commentary. Use a different sermon-grounded headline each day. Never invent a title, quote, date, fact, or promise; paraphrase when exact wording is uncertain and mark uncertain details [VERIFY].

Keep the summary and sermon sections useful but concise. Do not claim posts have been scheduled or published.\n\n${sourceMaterial}`;

    const completion = await createOpenRouterCompletion(openai, selected, finalPrompt, true);
    const text = completion.choices[0]?.message?.content;
    if (!text) throw new Error('No content returned');
    return { text, model: completion.model || selected.id };
}


// Bible projection window support
let bibleWindow = null;
let bibleWindowDisplayId = null;
let bibleWindowOwnerId = null;
let bibleTimerRestore = null;
let scheduledVideoTimerRestore = null;
virtualCameraController = createVirtualCameraController({
    helperPath: path.join(__dirname, 'public', 'virtual-camera', 'MediaGuyVirtualCamera.exe'),
    sourceDllPath: path.join(__dirname, 'public', 'virtual-camera', 'SimpleMediaSource.dll'),
    sourceClsid: '{9812588D-5CE9-4E4C-ABC1-049138D10DCE}',
    getOutputWindow: () => {
        if (bibleWindow && !bibleWindow.isDestroyed()) return bibleWindow;
        if (secondWindow && !secondWindow.isDestroyed()) return secondWindow;
        return null;
    },
});
function isTimerWindowOpenOnDisplay(displayId) {
    return Boolean(
        (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId === displayId) ||
        [...timerWindows.values()].some(timerWindow =>
            timerWindow && !timerWindow.isDestroyed() && timerWindow.displayId === displayId),
    );
}

function getTimerWindowOnDisplay(displayId) {
    if (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId === displayId) {
        return secondWindow;
    }
    for (const timerWindow of timerWindows.values()) {
        if (timerWindow && !timerWindow.isDestroyed() && timerWindow.displayId === displayId) {
            return timerWindow;
        }
    }
    return null;
}

function closeDisplayModules(displayId, except = null) {
    if (except !== 'bible' && bibleWindow && !bibleWindow.isDestroyed() && bibleWindowDisplayId === displayId) bibleWindow.close();
    if (except !== 'timer') {
        if (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId === displayId) secondWindow.close();
        for (const [windowId, timerWindow] of timerWindows) {
            if (timerWindow && !timerWindow.isDestroyed() && timerWindow.displayId === displayId) {
                timerWindow.close();
                timerWindows.delete(windowId);
            }
        }
    }
}

function restoreTimerAfterBibleClose(displayId) {
    const replacement = consumeTimerDisplayReplacement(bibleTimerRestore, displayId);
    bibleTimerRestore = null;
    if (quitting || !replacement) return;

    if (replacement.window && !replacement.window.isDestroyed()) {
        replacement.window.webContents.send('display-handoff', 'timer');
        setDisplayOutput(displayId, { kind: 'timer', status: 'live', message: '', ownerId: replacement.window.outputOwnerId });
        return;
    }

    const targetDisplay = screen.getAllDisplays().find(display => display.id === replacement.displayId);
    if (!targetDisplay || targetDisplay.id === screen.getPrimaryDisplay().id) {
        console.error('Could not restore Timer after Bible/Songs closed: the display is no longer available.');
        return;
    }

    const result = openTimerWindow(targetDisplay, false, { allowReplace: true });
    if (!result.ok) {
        console.error('Could not restore Timer after Bible/Songs closed:', result.message);
    }
}

function openBibleProjectionWindow(displayId, { allowReplace = false, kind = 'bible' } = {}) {
    releaseStageForAudience(displayId);
    const targetDisplay = getSecondaryDisplays().find(d => d.id === displayId);
    if (!targetDisplay) {
        setDisplayOutput(displayId, { kind, status: 'error', message: 'The selected Bible/Songs display is unavailable.' });
        return { ok: false, message: 'The selected Bible/Songs display is unavailable.' };
    }
    if (bibleWindow && !bibleWindow.isDestroyed() && bibleWindowDisplayId !== targetDisplay.id && bibleTimerRestore?.window === bibleWindow) {
        bibleWindow.webContents.send('display-handoff', 'timer');
        setDisplayOutput(bibleWindowDisplayId, { kind: 'timer', status: 'live', message: '', ownerId: bibleWindow.outputOwnerId });
        bibleWindow = null; bibleWindowDisplayId = null; bibleWindowOwnerId = null; bibleTimerRestore = null;
    }
    let timerWindow = getTimerWindowOnDisplay(targetDisplay.id);
    if (!timerWindow && shouldRestoreAssignedTimer(targetDisplay.id, localDisplayState.timerDisplayId, localDisplayState.timer)) {
        const opened = openTimerWindow(targetDisplay, false, { allowReplace: true });
        if (opened.ok) timerWindow = getTimerWindowOnDisplay(targetDisplay.id);
    }
    bibleTimerRestore = timerWindow
        ? { ...captureTimerDisplayReplacement(targetDisplay.id, true), window: timerWindow }
        : null;
    const ownerId = timerWindow?.outputOwnerId || bibleWindowOwnerId || crypto.randomUUID();
    bibleWindowOwnerId = ownerId;
    setDisplayOutput(targetDisplay.id, { kind, status: 'opening', message: '', ownerId });
    if (timerWindow) {
        bibleWindow = timerWindow;
        bibleWindowDisplayId = targetDisplay.id;
        timerWindow.webContents.send('display-handoff', 'bible');
        timerWindow.show();
        setDisplayOutput(targetDisplay.id, { kind, status: 'live', message: '', ownerId });
        return { ok: true };
    }
    closeDisplayModules(targetDisplay.id, 'bible');

    if (bibleWindow && !bibleWindow.isDestroyed()) {
        if (bibleWindowDisplayId !== targetDisplay.id) {
            bibleWindow.setFullScreen(false);
            bibleWindow.setBounds({
                x: targetDisplay.bounds.x,
                y: targetDisplay.bounds.y,
                width: targetDisplay.bounds.width,
                height: targetDisplay.bounds.height,
            });
            bibleWindowDisplayId = targetDisplay.id;
            bibleWindow.setFullScreen(true);
        }
        bibleWindow.show();
        setDisplayOutput(targetDisplay.id, { kind, status: 'live', message: '', ownerId });
        return { ok: true };
    }

    let createdBibleWindow;
    try {
        createdBibleWindow = new BrowserWindow({
            x: targetDisplay.bounds.x,
            y: targetDisplay.bounds.y,
            width: targetDisplay.bounds.width,
            height: targetDisplay.bounds.height,
            fullscreen: true,
            frame: false,
            skipTaskbar: true,
            title: 'Bible Projection',
            backgroundColor: '#000000',
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                preload: path.join(__dirname, 'preload.js'),
                backgroundThrottling: false
            },
            icon: path.join(__dirname, 'public', 'icon.ico'),
        });

        const indexPath = path.join(__dirname, 'public', 'index.html');
        createdBibleWindow.loadURL(url.format({
            pathname: indexPath,
            protocol: 'file:',
            slashes: true,
            hash: '/bible-projection'
        }));
    } catch (error) {
        if (createdBibleWindow && !createdBibleWindow.isDestroyed()) createdBibleWindow.close();
        bibleWindow = null;
        bibleWindowDisplayId = null;
        bibleWindowOwnerId = null;
        const message = error instanceof Error ? error.message : 'Could not open the Bible/Songs display.';
        setDisplayOutput(targetDisplay.id, { kind, status: 'error', message });
        return { ok: false, message };
    }
    bibleWindow = createdBibleWindow;

    bibleWindowDisplayId = targetDisplay.id;

    const projectionWindow = bibleWindow;
    const projectionDisplayId = targetDisplay.id;
    projectionWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
        if (!isMainFrame || errorCode === -3) return;
        setDisplayOutput(projectionDisplayId, {
            kind,
            status: 'error',
            message: `Bible/Songs display failed to load (${errorDescription || errorCode}).`,
        });
        publishDisplayUnavailable('bible-projection-display-unavailable', errorDescription || 'The Bible/Songs display failed to load.');
    });
    projectionWindow.webContents.once('did-finish-load', () => {
        const current = displayOutputState.outputs[String(projectionDisplayId)];
        setDisplayOutput(projectionDisplayId, { kind: current?.kind || kind, status: 'live', message: current?.message || '' });
    });
    projectionWindow.on('closed', () => {
        if (bibleWindow !== projectionWindow) return;
        bibleWindow = null;
        bibleWindowDisplayId = null;
        bibleWindowOwnerId = null;
        scheduledVideoTimerRestore = null;
        clearDisplayOutput(projectionDisplayId, ['bible', 'song', 'video'], ownerId);
        restoreTimerAfterBibleClose(projectionDisplayId);
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('bible-projection-closed');
        }
    });
    return { ok: true };
}

ipcMain.handle('open-bible-projection', (event, displayId, options = {}) => {
    if (!isOperator(event)) return { ok: false, message: 'Unauthorized output request.' };
    const kind = typeof options?.kind === 'string' && ['bible', 'song', 'video'].includes(options.kind) ? options.kind : 'bible';
    try {
        const allowReplace = Boolean(options && options.allowReplace === true);
        const result = openBibleProjectionWindow(displayId, { allowReplace, kind });
        if (!result.ok) {
            publishDisplayUnavailable('bible-projection-display-unavailable', result.message);
        }
        return result;
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not open the Bible/Songs display.';
        setDisplayOutput(displayId, { kind, status: 'error', message });
        publishDisplayUnavailable('bible-projection-display-unavailable', message);
        return { ok: false, message };
    }
});

ipcMain.handle('display-output-state', () => ({ ...displayOutputState }));
let confidenceWindow = null;
function releaseStageForAudience(id) {
    if (confidenceWindow && confidenceWindow.displayId === id && !confidenceWindow.isDestroyed()) confidenceWindow.close();
}
ipcMain.handle('open-confidence-monitor', (event,displayId) => {
    if (!isOperator(event)) return { ok:false };
    const outputs=screen.getAllDisplays().filter(d=>d.id!==screen.getPrimaryDisplay().id);
    if(outputs.length<2)return {ok:false,message:'Stage needs its own display. Your only secondary screen is reserved for the audience.'};
    const display=outputs.find(d=>d.id===displayId);
    if(!display)return {ok:false,message:'Assign a dedicated Stage display under Display settings > Screens.'};
    if (displayId===localDisplayState.timerDisplayId || displayId===localDisplayState.bibleDisplayId ||
        isTimerWindowOpenOnDisplay(displayId) || displayId===bibleWindowDisplayId) {
        return {ok:false,message:'This display is reserved for the audience. Choose a separate Stage display.'};
    }
    if (confidenceWindow && !confidenceWindow.isDestroyed()) {
        if(confidenceWindow.displayId===display.id){
            confidenceWindow.show();confidenceWindow.focus();return {ok:true};
        }
        confidenceWindow.close();
    }
    const win=new BrowserWindow({
      ...display.bounds,fullscreen:true,frame:false,transparent:true,backgroundColor:'#00000000',
      title:'MediaGuy Stage Confidence',autoHideMenuBar:true,
      webPreferences:{nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,preload:path.join(__dirname,'preload.js')}
    });
    confidenceWindow=win;
    win.displayId=display.id;
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    win.on('closed',()=>{if(confidenceWindow===win)confidenceWindow=null;});
    win.loadURL(url.format({pathname:path.join(__dirname,'public','index.html'),protocol:'file:',slashes:true,hash:'/confidence'}));
    return {ok:true};
});
ipcMain.handle('close-confidence-monitor',event=>{
    if(!isOperator(event)&&event.sender!==confidenceWindow?.webContents)return {ok:false};
    confidenceWindow?.close();
    return {ok:true};
});
ipcMain.handle('get-output-context', event => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win === mainWindow) return { displayId: null, route: 'timer' };
    const displayId = win === bibleWindow ? bibleWindowDisplayId : win === secondWindow ? secondWindowDisplayId : win.displayId;
    return { displayId: displayId ?? null, route: win === bibleWindow ? 'bible' : 'timer' };
});
let projectionScene = null;
ipcMain.on('projection-scene', (event, scene) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame || (scene !== null && (typeof scene !== 'object' || JSON.stringify(scene).length > 2000000))) return;
    projectionScene = scene;
    broadcastToLocalWindows('projection-scene', scene);
});
ipcMain.handle('get-projection-scene', () => projectionScene);

ipcMain.handle('open-scheduled-video-projection', (event, displayId, playbackId) => {
    if (!isOperator(event)) return { ok: false, message: 'Unauthorized output request.' };
    if (typeof playbackId !== 'string' || !playbackId) {
        return { ok: false, message: 'The scheduled video cue is invalid.' };
    }
    const targetDisplay = getSecondaryDisplays().find(display => display.id === displayId);
    if (!targetDisplay) return { ok: false, message: 'The selected Bible/Songs display is unavailable.' };

    const timerWasOpen = Boolean(
        (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId === targetDisplay.id) ||
        [...timerWindows.values()].some(timerWindow =>
            timerWindow && !timerWindow.isDestroyed() && timerWindow.displayId === targetDisplay.id),
    );
    try {
        const result = openBibleProjectionWindow(targetDisplay.id, { allowReplace: true, kind: 'video' });
        if (!result.ok) {
            if (timerWasOpen) {
                const restoreResult = openTimerWindow(targetDisplay, false, { allowReplace: true });
                if (!restoreResult.ok) {
                    console.error('Could not restore Timer after scheduled video launch failed:', restoreResult.message);
                }
            }
            return result;
        }
        scheduledVideoTimerRestore = { playbackId, displayId: targetDisplay.id, timerWasOpen };
        setDisplayOutput(targetDisplay.id, { kind: 'video', status: 'live', message: 'Scheduled video' });
        return { ok: true };
    } catch (error) {
        console.error('Could not open the scheduled video projection:', error);
        if (timerWasOpen) {
            try {
                const restoreResult = openTimerWindow(targetDisplay, false, { allowReplace: true });
                if (!restoreResult.ok) {
                    console.error('Could not restore Timer after scheduled video launch failed:', restoreResult.message);
                }
            } catch (restoreError) {
                console.error('Could not restore Timer after scheduled video launch failed:', restoreError);
            }
        }
        return { ok: false, message: error instanceof Error ? error.message : 'Could not open the scheduled video output.' };
    }
});

ipcMain.handle('stop-scheduled-video-projection', (event, playbackId) => {
    const restore = scheduledVideoTimerRestore;
    if (!restore || restore.playbackId !== playbackId) return { ok: true, restored: false };
    scheduledVideoTimerRestore = null;
    if (!restore.timerWasOpen) return { ok: true, restored: false };
    if (secondWindow && !secondWindow.isDestroyed() && secondWindowDisplayId !== restore.displayId) {
        return { ok: true, restored: false };
    }

    const targetDisplay = screen.getAllDisplays().find(display => display.id === restore.displayId);
    if (!targetDisplay || targetDisplay.id === screen.getPrimaryDisplay().id) {
        return { ok: false, message: 'The Timer display is no longer available; it was not restored.' };
    }
    try {
        const restoreResult = openTimerWindow(targetDisplay, false, { allowReplace: true });
        if (!restoreResult.ok) {
            return { ok: false, message: restoreResult.message || 'Could not restore the Timer display.' };
        }
        return { ok: true, restored: true };
    } catch (error) {
        console.error('Could not restore Timer after scheduled video playback:', error);
        return { ok: false, message: error instanceof Error ? error.message : 'Could not restore the Timer display.' };
    }
});

ipcMain.handle('close-bible-projection', event => {
    if (!isOperator(event) && (!bibleWindow || event.sender !== bibleWindow.webContents || event.senderFrame !== event.sender.mainFrame)) return { ok: false, message: 'Unauthorized projection request.' };
    const displayId = bibleWindowDisplayId;
    const ownerId = bibleWindowOwnerId;
    const hasTimerReplacement = Boolean(bibleTimerRestore?.window);
    if (bibleWindow && !bibleWindow.isDestroyed() && !hasTimerReplacement) {
        bibleWindow.close();
    }
    bibleWindow = null;
    bibleWindowDisplayId = null;
    bibleWindowOwnerId = null;
    if (scheduledVideoTimerRestore?.displayId === displayId) scheduledVideoTimerRestore = null;
    if (displayId !== null) clearDisplayOutput(displayId, ['bible', 'song', 'video'], ownerId);
    restoreTimerAfterBibleClose(displayId);
    if (!quitting && displayId !== null && !getTimerWindowOnDisplay(displayId) && shouldRestoreAssignedTimer(displayId, localDisplayState.timerDisplayId, localDisplayState.timer)) {
        const target = getSecondaryDisplays().find(item => item.id === displayId);
        if (target) openTimerWindow(target, false, { allowReplace: true });
    }
    projectionScene = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bible-projection-closed');
        if (!mainWindow.isFocused()) mainWindow.focus();
    }
    return { ok: true };
});

ipcMain.handle('virtual-camera-start', event => isOperator(event) ? virtualCameraController.start() : { ok: false, running: false });
ipcMain.handle('virtual-camera-stop', event => isOperator(event) ? virtualCameraController.stop() : { ok: false, running: false });
ipcMain.handle('virtual-camera-status', () => virtualCameraController.status());

ipcMain.on('navigate-bible-projection', (event, direction) => {
    if (!isLocalSender(event)) return;
    if (!bibleWindow || bibleWindow.isDestroyed() || !mainWindow || mainWindow.isDestroyed()) return;
    if (direction !== -1 && direction !== 1) return;
    mainWindow.webContents.send('bible-projection-navigate', direction);
});

ipcMain.on('type-bible-projection-key', (event, key) => {
    if (!isLocalSender(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (typeof key !== 'string') return;
    mainWindow.webContents.send('bible-projection-key', key);
});

ipcMain.handle('open-timer-display', (event, displayId, startupSplash, options = {}) => {
    if (!isOperator(event)) return { ok: false, message: 'Unauthorized output request.' };
    try {
        const targetDisplay = screen.getAllDisplays().find(d => d.id === displayId);
        if (!targetDisplay || targetDisplay.id === screen.getPrimaryDisplay().id) {
            const message = 'The selected Timer display is unavailable.';
            publishDisplayUnavailable('timer-display-unavailable', message);
            return { ok: false, message };
        }
        return openTimerWindow(targetDisplay, startupSplash === true, {
            allowReplace: Boolean(options && options.allowReplace === true),
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Could not open the Timer display.';
        setDisplayOutput(displayId, { kind: 'timer', status: 'error', message });
        publishDisplayUnavailable('timer-display-unavailable', message);
        return { ok: false, message };
    }
});

ipcMain.handle('close-timer-display', event => {
    if (!isOperator(event)) return { ok: false, message: 'Unauthorized output request.' };
    const displayId = secondWindowDisplayId;
    const ownerId = secondWindowOwnerId;
    if (secondWindow && !secondWindow.isDestroyed()) secondWindow.close();
    secondWindow = null;
    secondWindowDisplayId = null;
    secondWindowOwnerId = null;
    if (scheduledVideoTimerRestore?.displayId === displayId) scheduledVideoTimerRestore = null;
    if (displayId !== null) clearDisplayOutput(displayId, 'timer', ownerId);
    return { ok: true };
});

const runDisplayTest = (displayId, displayType) => {
    const displays = screen.getAllDisplays();
    const targetDisplay = displays.find(d => d.id === displayId);
    if (!targetDisplay) return { ok: false, message: 'The selected display is unavailable.' };
    const displayLabel = displayType === 'timer' ? 'Timer display' : 'Bible & Songs display';

    const testWindow = new BrowserWindow({
        x: targetDisplay.bounds.x,
        y: targetDisplay.bounds.y,
        width: targetDisplay.bounds.width,
        height: targetDisplay.bounds.height,
        fullscreen: true,
        frame: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        focusable: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        },
    });

    testWindow.webContents.on('before-input-event', (inputEvent, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape') {
            inputEvent.preventDefault();
            if (!testWindow.isDestroyed()) {
                testWindow.close();
            }
        }
    });

    const html = `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8" />
          <title>Test Display</title>
          <style>
            body { margin:0; display:flex; align-items:center; justify-content:center; background:#000; color:#fff; font-family:system-ui, sans-serif; }
            .box { text-align:center; }
            .title { font-size: 4rem; font-weight: 700; margin-bottom: 1rem; }
            .sub { font-size: 1.5rem; opacity: 0.8; }
          </style>
        </head>
        <body>
          <div class="box">
            <div class="title">${displayLabel} is here</div>
            <div class="sub">Display assignment confirmed</div>
          </div>
        </body>
        </html>
    `;

    testWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    setTimeout(() => {
        if (!testWindow.isDestroyed()) {
            testWindow.close();
        }
    }, 2000);
    return { ok: true };
};

ipcMain.on('test-display', (event, displayId, displayType) => {
    if (!isOperator(event)) return;
    runDisplayTest(displayId, displayType);
});
operatorHandle('test-display', (event, displayId, displayType) => runDisplayTest(displayId, displayType));

operatorHandle('clear-cache', async () => {
    try {
        const appSession = mainWindow && !mainWindow.isDestroyed()
            ? mainWindow.webContents.session
            : session.defaultSession;
        await appSession.clearCache();
        await appSession.clearCodeCaches({});

        const windowsToRefresh = new Set([
            mainWindow,
            secondWindow,
            bibleWindow,
            ...timerWindows.values(),
        ]);
        for (const window of windowsToRefresh) {
            if (window && !window.isDestroyed()) window.webContents.reloadIgnoringCache();
        }
        return { success: true };
    } catch (error) {
        console.error('Error clearing cache:', error);
        return { success: false, error: error.message };
    }
});

// Window controls for custom title bar
ipcMain.on('window:minimize', event => {
    if (!isOperator(event)) return;
    if (mainWindow) {
        mainWindow.minimize();
    }
});

ipcMain.on('window:toggle-maximize', event => {
    if (!isOperator(event)) return;
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
    } else {
        mainWindow.maximize();
    }
});

ipcMain.on('window:close', event => {
    if (!isOperator(event)) return;
    if (mainWindow) {
        mainWindow.close();
    }
});

ipcMain.handle('window:is-maximized', () => {
    return mainWindow ? mainWindow.isMaximized() : false;
});

// Close all displays (IPC)
ipcMain.on('close-all-displays', event => {
    if (!isOperator(event)) return;
    closeAllDisplays();
});
operatorHandle('close-all-displays', () => {
    closeAllDisplays();
    return { ok: true };
});

// ---------- LAN Remote Access ----------
const readRemoteConfig = () => {
    try {
        if (!db) return { enabled: true, pin: '', port: 9174 };
        const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('remoteConfig');
        if (row) return { enabled: true, pin: '', port: 9174, httpsPort: 9175, ...JSON.parse(row.value) };
    } catch {}
    return { enabled: true, pin: '', port: 9174, httpsPort: 9175 };
};

const saveRemoteConfig = (patch) => {
    try {
        if (!db) return;
        const config = { ...readRemoteConfig(), ...patch };
        delete config.cameraInviteToken;
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('remoteConfig', JSON.stringify(config));
    } catch (err) {
        console.error('Failed to save remote config:', err);
    }
};

let localDisplayState = {};

const isLocalSender = (event) => event.senderFrame === event.sender.mainFrame && BrowserWindow.getAllWindows().some(window => !window.isDestroyed() && window.webContents.id === event.sender.id);

const projectionFrameCache = require('./projection-frame-cache').createProjectionFrameCache();

ipcMain.on('local-camera-frame-write', (event, sourceId, frame) => {
    if (isOperator(event)) projectionFrameCache.write(sourceId, frame);
});

ipcMain.handle('local-camera-frame-read', (event, sourceId, since) => {
    if (!isLocalSender(event) || isOperator(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || (win !== secondWindow && win !== bibleWindow && ![...timerWindows.values()].includes(win))) return null;
    const result = projectionFrameCache.read(sourceId, since);
    if (result.request && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('local-camera-frame-demand', sourceId);
    return result.frame;
});

ipcMain.on('media-relay', (event, message) => {
    if (!isLocalSender(event) || event.senderFrame !== event.sender.mainFrame || !message || typeof message !== 'object') return;
    if (typeof message.requestId !== 'string' || message.requestId.length > 80 || typeof message.sourceId !== 'string' || message.sourceId.length > 200 || JSON.stringify(message).length > 65536) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const host = mainWindow.webContents;
    if (event.sender === host) {
        if (!['answer', 'unavailable', 'candidate'].includes(message.type)) return;
        const target = BrowserWindow.getAllWindows().find(win => !win.isDestroyed() && win.webContents.id === message.target && win.webContents !== host);
        if (target) target.webContents.send('media-relay', { ...message, from: host.id });
    } else if (['offer', 'close', 'quality', 'candidate'].includes(message.type)) {
        if(message.type==='quality' && (!message.quality || ![message.quality.width,message.quality.height,message.quality.fps].every(Number.isFinite))) return;
        host.send('media-relay', { ...message, from: event.sender.id });
    }
});

const confidencePayload = state => {
    const data=Object.fromEntries(Object.entries(state).filter(([key])=>['timer','timerDeadline','extraTime','nextProgram','clock','alert','auto'].includes(key)));
    if(Object.hasOwn(state,'cameraMixer')){
        const mixer=state.cameraMixer;
        data.cameraMixer={programSourceType:mixer?.programSourceType,programSolidColor:mixer?.programSolidColor,programTextOnly:mixer?.programTextOnly};
    }
    return data;
};
const broadcastToLocalWindows = (channel, payload) => {
    BrowserWindow.getAllWindows().forEach(window => {
        if (window.isDestroyed()) return;
        if (window === confidenceWindow) {
            if (channel !== 'local-display-state') return;
            const filtered = confidencePayload(payload);
            if (Object.keys(filtered).length) window.webContents.send(channel, filtered);
        } else window.webContents.send(channel, payload);
    });
};

remoteServer.setHandlers({
    onCommand: (command) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('remote-command', command);
        }
    },
    onClientsChanged: (count) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('remote-clients-changed', count);
        }
    },
    onSignal: (signal) => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('remote-signal', signal);
        if (signal.payload?.type !== 'video-frame' && signal.payload?.type !== 'audio-frame') broadcastToLocalWindows('local-signal', signal);
    },
});

const getCloudflaredBinary = async (onProgress = () => {}) => {
    const commandName = process.platform === 'win32' ? 'where.exe' : 'which';
    const lookup = spawnSync(commandName, ['cloudflared'], { encoding: 'utf8', windowsHide: true });
    const installedPath = lookup.status === 0 ? lookup.stdout.split(/\r?\n/).find(Boolean) : null;
    if (installedPath) return installedPath;

    const binaryName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
    const targetPath = path.join(app.getPath('userData'), 'tools', binaryName);
    if (existsSync(targetPath)) {
        const cachedSize = require('fs').statSync(targetPath).size;
        if (cachedSize >= 1024 * 1024) return targetPath;
        unlinkSync(targetPath);
    }
    const downloadUrls = {
        win32: { x64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe', arm64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-arm64.exe' },
        linux: { x64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64', arm64: 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64' },
    };
    const downloadUrl = downloadUrls[process.platform]?.[process.arch];
    if (!downloadUrl) throw new Error('Install cloudflared from Cloudflare to use Online Camera on this platform.');
    onProgress('downloading Cloudflare connector');
    const controller = new AbortController();
    let timeout = null;
    const downloadPromise = (async () => {
        const response = await net.fetch(downloadUrl, { signal: controller.signal });
        if (!response.ok) throw new Error(`Could not download cloudflared from Cloudflare (HTTP ${response.status}).`);
        return Buffer.from(await response.arrayBuffer());
    })();
    const binary = await Promise.race([
        downloadPromise,
        new Promise((resolve, reject) => {
            timeout = setTimeout(() => {
                controller.abort();
                reject(new Error('Cloudflare connector download timed out. Check your internet connection and try again.'));
            }, 8 * 60 * 1000);
        }),
    ]).finally(() => {
        if (timeout) clearTimeout(timeout);
    });
    if (binary.length < 1024 * 1024) throw new Error('The cloudflared download was incomplete.');
    mkdirSync(path.dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, binary);
    if (process.platform !== 'win32') chmodSync(targetPath, 0o755);
    return targetPath;
};

function stopCloudflareTunnel() {
    cloudflaredStartGeneration += 1;
    if (cloudflaredStartCancel) cloudflaredStartCancel();
    cloudflaredStartCancel = null;
    const processToStop = cloudflaredProcess;
    cloudflaredProcess = null;
    if (processToStop && !processToStop.killed) processToStop.kill();
    updateCloudflareTunnelState({ running: false, url: '', error: '', accessPin: '', stage: 'idle' });
    return cloudflareTunnelState;
}

const startCloudflareTunnel = () => {
    if (cloudflaredProcess && cloudflareTunnelState.url) return Promise.resolve({ ok: true, ...cloudflareTunnelState });
    if (cloudflaredStartPromise) return cloudflaredStartPromise;
    const startGeneration = cloudflaredStartGeneration;
    cloudflaredStartPromise = (async () => {
        updateCloudflareTunnelState({ running: false, url: '', error: '', accessPin: '', stage: 'preparing' });
        try {
        updateCloudflareTunnelState({ stage: 'checking Cloudflare connector' });
        const binaryPath = await getCloudflaredBinary(stage => updateCloudflareTunnelState({ stage }));
        if (startGeneration !== cloudflaredStartGeneration) return { ok: false, error: 'Cloudflare tunnel start was cancelled.' };
        let config = readRemoteConfig();
        let serverStatus = remoteServer.status();
        if (!serverStatus.running) {
            serverStatus = await remoteServer.start({ directory: path.join(__dirname, 'public'), port: config.port, pin: config.pin });
            if (startGeneration !== cloudflaredStartGeneration) return { ok: false, error: 'Cloudflare tunnel start was cancelled.' };
            remoteServer.publish(localDisplayState);
            saveRemoteConfig({ enabled: true, port: serverStatus.port, pin: serverStatus.accessPin });
        }
        if (!config.pin) {
            config = { ...config, pin: serverStatus.accessPin };
            saveRemoteConfig({ pin: config.pin, enabled: true, port: serverStatus.port });
        }
        updateCloudflareTunnelState({ accessPin: config.pin, stage: 'connecting to Cloudflare' });
        const tunnelProcess = spawn(binaryPath, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${serverStatus.port}`], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        cloudflaredProcess = tunnelProcess;
        updateCloudflareTunnelState({ running: true, url: '', error: '', stage: 'waiting for temporary address' });
        return await new Promise((resolve, reject) => {
            let settled = false;
            let outputBuffer = '';
            const timeout = setTimeout(() => {
                if (settled) return;
                settled = true;
                const accessPin = cloudflareTunnelState.accessPin;
                const errorMessage = 'Cloudflare Quick Tunnel did not return a URL within 45 seconds.';
                updateCloudflareTunnelState({ running: false, url: '', error: `${errorMessage} ${outputBuffer.slice(-600)}`, accessPin, stage: 'error' });
                const processToStop = cloudflaredProcess;
                cloudflaredProcess = null;
                if (processToStop && !processToStop.killed) processToStop.kill();
                reject(new Error(errorMessage));
            }, 45000);
            cloudflaredStartCancel = () => {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                reject(new Error('Cloudflare tunnel start was cancelled.'));
            };
            const handleOutput = chunk => {
                outputBuffer = (outputBuffer + chunk.toString()).slice(-8192);
                const urlMatch = outputBuffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
                if (urlMatch && !settled) {
                    settled = true;
                    clearTimeout(timeout);
                    updateCloudflareTunnelState({ running: true, url: urlMatch[0], error: '', stage: 'ready' });
                    resolve({ ok: true, ...cloudflareTunnelState });
                }
            };
            tunnelProcess.stdout.on('data', handleOutput);
            tunnelProcess.stderr.on('data', handleOutput);
            tunnelProcess.once('error', error => {
                updateCloudflareTunnelState({ running: false, url: '', error: `${error.message} ${outputBuffer.slice(-600)}`, accessPin: cloudflareTunnelState.accessPin, stage: 'error' });
                if (!settled) { settled = true; clearTimeout(timeout); reject(error); }
            });
            tunnelProcess.once('exit', code => {
                if (cloudflaredProcess !== tunnelProcess) return;
                cloudflaredProcess = null;
                updateCloudflareTunnelState({ running: false, url: '', error: code === 0 ? '' : `cloudflared exited (${code}). ${outputBuffer.slice(-600)}`, accessPin: cloudflareTunnelState.accessPin, stage: 'error' });
                if (!settled) { settled = true; clearTimeout(timeout); reject(new Error(cloudflareTunnelState.error || 'cloudflared stopped before creating a URL.')); }
            });
        });
        } catch (error) {
            updateCloudflareTunnelState({ running: false, url: '', error: error instanceof Error ? error.message : String(error), stage: 'error' });
            return { ok: false, ...cloudflareTunnelState };
        }
    })().finally(() => {
        cloudflaredStartPromise = null;
        cloudflaredStartCancel = null;
    });
    return cloudflaredStartPromise;
};

ipcMain.handle('youtube-player-url', async event => {
    if (!isLocalSender(event) || event.senderFrame !== event.sender.mainFrame || !event.sender.getURL().startsWith('file://')) return '';
    try { return await youtubePlayerServer.start(); }
    catch { return ''; }
});

operatorHandle('remote-tunnel-start', () => startCloudflareTunnel());
operatorHandle('remote-tunnel-stop', () => ({ ok: true, ...stopCloudflareTunnel() }));
operatorHandle('remote-tunnel-status', () => ({ ...cloudflareTunnelState }));
ipcMain.on('remote-tunnel-status-subscribe', (event) => { if (isOperator(event)) event.sender.send('remote-tunnel-status', cloudflareTunnelState); });

operatorHandle('remote-server-start', async () => {
    const config = readRemoteConfig();
    try {
        const result = await remoteServer.start({
            directory: path.join(__dirname, 'public'),
            port: config.port,
            pin: config.pin,
            
        });

        saveRemoteConfig({ enabled: true, port: result.port, pin: result.accessPin });
        remoteServer.publish(localDisplayState);
        return { ok: true, ...result };
    } catch (error) {
        return { ok: false, error: error.message };
    }
});

operatorHandle('remote-https-start', async (event, options) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== event.sender.mainFrame) return {ok:false,error:'Only the MediaGuy operator can change camera security.'};
    const config = readRemoteConfig();
    try {
        const status = remoteServer.status();
        if (!status.running) {
            const httpResult = await remoteServer.start({
                directory: path.join(__dirname, 'public'),
                port: config.port,
                pin: config.pin,
                
            });
            remoteServer.publish(localDisplayState);
            saveRemoteConfig({
                enabled: true,
                port: httpResult.port,
                pin: httpResult.accessPin,

            });
        }
        let certificate;
        let hostname = '';
        if (options?.trusted) {
            hostname = normalizeTrustedHostname(options.hostname);
            let saved = config.trustedLan;
            if (options.importFiles || !saved || saved.hostname !== hostname) {
                const certFile = await dialog.showOpenDialog(mainWindow,{title:'Select the public certificate full chain (PEM)',properties:['openFile'],filters:[{name:'Certificate',extensions:['pem','crt','cer']}]});
                if (certFile.canceled) throw new Error('Certificate selection cancelled.');
                const keyFile = await dialog.showOpenDialog(mainWindow,{title:'Select the matching private key (PEM)',properties:['openFile'],filters:[{name:'Private key',extensions:['pem','key']}]});
                if (keyFile.canceled) throw new Error('Private key selection cancelled.');
                saved = { hostname, certPath:certFile.filePaths[0], keyPath:keyFile.filePaths[0] };
            }
            const trusted = await prepareTrustedLan(saved,getLanAddresses());
            certificate = {serverKey:trusted.key, serverCert:trusted.cert};
            saveRemoteConfig({trustedLan:saved});
        } else {
            certificate = await ensureLocalHttpsCertificate(app.getPath('userData'), getLanAddresses());
        }
        const activeHttps = remoteServer.status();
        const leafFingerprint = new crypto.X509Certificate(certificate.serverCert).fingerprint256;
        if(activeHttps.httpsRunning && activeHttps.certificateDetails?.leafFingerprint===leafFingerprint && Boolean(activeHttps.trustedLanUrl)===Boolean(hostname) && (!hostname || new URL(activeHttps.trustedLanUrl).hostname===hostname)) return {ok:true,...activeHttps};
        remoteServer.stopHttps();
        const result = await remoteServer.startHttps({
            directory: path.join(__dirname, 'public'),
            port: config.httpsPort,
            key: certificate.serverKey,
            cert: certificate.serverCert,
            caCertDer: certificate.caDer,
            hostname,
        });
        saveRemoteConfig({ httpsPort: result.httpsPort });
        return { ok: true, ...result };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error), ...remoteServer.status() };
    }
});

operatorHandle('remote-https-stop', () => ({ ok: true, ...remoteServer.stopHttps() }));

operatorHandle('remote-certificate-download', (event, requestedUrl) => {
    const status = remoteServer.status();
    const url = status.certificateUrls.find(item => item.url === requestedUrl)?.url || status.certificateUrl;
    if (!url || !status.certificateAvailable) return { ok: false, error: 'The local certificate is unavailable.' };
    void shell.openExternal(url);
    return { ok: true };
});

operatorHandle('remote-server-stop', () => {
    stopCloudflareTunnel();
    saveRemoteConfig({ enabled: false });
    return { ok: true, ...remoteServer.stop() };
});

operatorHandle('remote-server-status', () => ({ ...remoteServer.status(), accessPin: readRemoteConfig().pin || remoteServer.status().accessPin }));

operatorHandle('remote-rotate-camera-invite', () => remoteServer.rotateCameraInvite());
operatorHandle('remote-disconnect-client', (event, id) => remoteServer.disconnectClient(typeof id === 'string' ? id : ''));
operatorHandle('remote-server-set-pin', (event, pin) => {
    const clean = typeof pin === 'string' ? pin.trim().slice(0, 24) : '';
    if (clean.length < 8) return { ok: false, error: 'Access PINs must be at least 8 characters long.', ...remoteServer.status() };
    saveRemoteConfig({ pin: clean });
    return { ok: true, ...remoteServer.setPin(clean) };
});

ipcMain.on('remote-publish-state', (event, partial) => {
    if (!partial || typeof partial !== 'object' || Array.isArray(partial)) return;
    if (mainWindow && event.sender === mainWindow.webContents && event.senderFrame === event.sender.mainFrame) {
        // Interim updates omit the unchanged history on the WebView IPC channel.
        if (partial.transcribe && !Object.hasOwn(partial.transcribe,'transcript')) {
            partial = {...partial, transcribe:{...localDisplayState.transcribe,...partial.transcribe}};
        }
        localDisplayState = { ...localDisplayState, ...partial };
        if (confidenceWindow) {
            releaseStageForAudience(partial.timerDisplayId);
            releaseStageForAudience(partial.bibleDisplayId);
        }
        const { transcribe, songs, programs, categories, ...displayPatch } = partial;
        if (Object.keys(displayPatch).length) broadcastToLocalWindows('local-display-state', displayPatch);
        remoteServer.publish(partial);
    }
});

ipcMain.handle('local-display-state', event => { const { transcribe, songs, programs, categories, ...displayState } = localDisplayState; return BrowserWindow.fromWebContents(event.sender) === confidenceWindow ? confidencePayload(displayState) : displayState; });

ipcMain.on('remote-send-signal', (event, target, payload) => {
    if (isLocalSender(event)) remoteServer.sendSignal(target, payload);
});

ipcMain.on('local-send-signal', (event, target, payload) => {
    if (isLocalSender(event)) remoteServer.sendSignal(target, payload);
});

ipcMain.on('open-external-url', (event, target) => {
    if (!isLocalSender(event)) return;
    try {
        const parsed = new URL(String(target));
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            shell.openExternal(parsed.toString());
        }
    } catch {}
});

app.whenReady().then(async () => {
    const config = readRemoteConfig();
    if (config.enabled) {
        try {
            const result = await remoteServer.start({
                directory: path.join(__dirname, 'public'),
                port: config.port,
                pin: config.pin,
                
            });
            saveRemoteConfig({ port: result.port, pin: result.accessPin });
            remoteServer.publish(localDisplayState);
            console.log(`Remote access running on port ${result.port}`);
        } catch (error) {
            console.error('Remote server failed to start:', error);
        }
    }
});


