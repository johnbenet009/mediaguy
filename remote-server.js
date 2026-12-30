const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.sqlite': 'application/octet-stream',
};

let server = null;
let wss = null;
let httpsServer = null;
let httpsWss = null;
let activePort = null;
let activeHttpsPort = null;
let publicDir = '';
let accessPin = '';
let snapshot = {};
let pendingPatch = {};
let broadcastTimer = null;
let heartbeatTimer = null;
let onCommand = () => {};
let onClientsChanged = () => {};
let onSignal = () => {};
let cameraInviteToken = '';
let cameraInviteExpires = 0;
const INVITE_LIFETIME = 12 * 60 * 60 * 1000;
const rotateCameraInvite = () => { cameraInviteToken = crypto.randomBytes(24).toString('base64url'); cameraInviteExpires = Date.now() + INVITE_LIFETIME; return status(); };
const disconnectClient = id => { const client = findClient(id); if (client?.authed) { client.authed = false; client.close(4004, "Disconnected by operator"); } return status(); };
let cameraCaDer = null;
let trustedHostname = '';
let certificateDetails = null;
const failedPinAttempts = new Map();
const PIN_FAILURE_LIMIT = 5;
const PIN_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const PIN_LOCKOUT_MS = 60 * 1000;

const normalizeAddress = (address) => String(address || '').replace(/^::ffff:/, '').split('%')[0];

const getPinLockout = (address, now = Date.now()) => {
    const attempt = failedPinAttempts.get(address);
    if (!attempt) return 0;
    if (attempt.blockedUntil > now) return attempt.blockedUntil - now;
    if (attempt.blockedUntil > 0) {
        failedPinAttempts.delete(address);
        return 0;
    }
    if (attempt.windowStartedAt + PIN_FAILURE_WINDOW_MS <= now) failedPinAttempts.delete(address);
    return 0;
};

const recordPinFailure = (address, now = Date.now()) => {
    const previous = failedPinAttempts.get(address);
    const attempt = !previous || previous.windowStartedAt + PIN_FAILURE_WINDOW_MS <= now
        ? { windowStartedAt: now, failures: 0, blockedUntil: 0 }
        : previous;
    attempt.failures += 1;
    if (attempt.failures >= PIN_FAILURE_LIMIT) attempt.blockedUntil = now + PIN_LOCKOUT_MS;
    failedPinAttempts.set(address, attempt);
    return Math.max(0, attempt.blockedUntil - now);
};

const webSocketServers = () => [wss, httpsWss].filter(Boolean);

const findClient = (clientId) => {
    for (const socketServer of webSocketServers()) {
        const target = [...socketServer.clients].find(client => client.clientId === clientId);
        if (target) return target;
    }
    return null;
};

const sendSignal = (to, payload) => {
    if (typeof to !== 'string' || !payload || typeof payload !== 'object') return false;
    const target = findClient(to);
    if (!target || !target.authed || target.readyState !== 1) return false;
    if (!target) return false;
    if (target.cameraOnly && payload.type === 'connect') target.cameraAllowedPeers.add('host');
    if (target.cameraOnly && payload.type === 'disconnect') {target.cameraAllowedPeers.delete('host');target.voiceRequested=false;}
    if (target.cameraOnly && payload.type === 'camera-relay-audio') target.voiceRequested=payload.enabled===true;
    sendJson(target, { type: 'signal', from: 'host', payload });
    return true;
};

const getLanUrls = (port, protocol = 'http') => {
    let interfaces;
    try { interfaces = os.networkInterfaces(); } catch { return []; }
    const urls = [];
    for (const [name, addresses] of Object.entries(interfaces)) {
        for (const address of addresses || []) {
            if (address.family === 'IPv4' && !address.internal) {
                urls.push({ interface: name, address: address.address, url: `${protocol}://${address.address}:${port}` });
            }
        }
    }
    return urls;
};

const authenticatedClients = () => {
    let count = 0;
    for (const socketServer of webSocketServers()) {
        for (const client of socketServer.clients) if (client.authed && client.readyState === 1) count += 1;
    }
    return count;
};

const sendJson = (client, payload) => {
    if (client.readyState === 1 && client.bufferedAmount < 1024 * 1024) {
        try { client.send(JSON.stringify(payload)); } catch {}
    }
};

const broadcastState = () => {
    broadcastTimer = null;
    if (webSocketServers().length === 0) return;
    const patch = pendingPatch;
    pendingPatch = {};
    let message;
    let fullSnapshot;
    const cameraMessage = JSON.stringify({ type: 'state', state: { serverTime: snapshot.serverTime } });
    for (const socketServer of webSocketServers()) {
        for (const client of socketServer.clients) {
            if (client.authed && client.readyState === 1) {
                if (client.bufferedAmount >= 1024 * 1024) { client.needsSnapshot = true; continue; }
                try {
                    client.send(client.cameraOnly ? cameraMessage : client.needsSnapshot
                        ? (fullSnapshot ??= JSON.stringify({ type: 'state', state: snapshot }))
                        : (message ??= JSON.stringify({ type: 'state-patch', state: patch })));
                    client.needsSnapshot = false;
                } catch {}
            }
        }
    }
};

const publish = (partial) => {
    if (!partial || typeof partial !== 'object') return;
    snapshot = { ...snapshot, ...partial, serverTime: Date.now() };
    pendingPatch = { ...pendingPatch, ...partial, serverTime: snapshot.serverTime };
    if (!broadcastTimer) broadcastTimer = setTimeout(broadcastState, 120);
};

const handleRequest = (request, response) => {
    const deny = (statusCode, message) => {
        response.writeHead(statusCode, { 'Cache-Control': 'no-store' });
        response.end(message);
    };
    try {
        const requestUrl = new URL(request.url, 'http://localhost');
        let pathname = decodeURIComponent(requestUrl.pathname);
        if (request.method === 'GET' && pathname === '/camera-setup.mobileconfig') {
            if (!cameraCaDer) { deny(503, 'Phone setup is unavailable'); return; }
            const profile = require('./phone-profile').createPhoneProfile(cameraCaDer);
            response.writeHead(200, { 'Content-Type': 'application/x-apple-aspen-config', 'Cache-Control': 'no-store', 'Content-Disposition': 'inline; filename="MediaGuy.mobileconfig"' });
            response.end(profile);
            return;
        }
        if (request.method === 'GET' && pathname === '/camera-ca.cer') {
            if (!cameraCaDer) {
                deny(503, 'Camera certificate is unavailable');
                return;
            }
            response.writeHead(200, {
                'Content-Type': 'application/x-x509-ca-cert',
                'Content-Disposition': 'attachment; filename="MediaGuy-LAN-Root.cer"',
                'Cache-Control': 'no-store',
            });
            response.end(cameraCaDer);
            return;
        }
        if (request.method === 'GET' && pathname === '/camera-invite.json') {
            deny(403, 'Scan a new camera invitation from MediaGuy.');
            return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            deny(405, 'Method not allowed');
            return;
        }
        if (pathname === '/youtube-player.html' || pathname === '/youtube-player.js') {
            const file = pathname.endsWith('.html') ? 'player.html' : 'player.js';
            const body = fs.readFileSync(path.join(__dirname, 'youtube-player', file));
            response.writeHead(200, {
                'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
                'Cache-Control': 'no-store',
                'Referrer-Policy': 'strict-origin-when-cross-origin',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com; style-src 'unsafe-inline'; img-src https://i.ytimg.com; connect-src https://www.youtube.com",
            });
            response.end(request.method === 'HEAD' ? undefined : body);
            return;
        }
        if (pathname === '/') pathname = '/index.html';
        const publicRoot = path.resolve(publicDir);
        const filePath = path.resolve(publicRoot, `.${pathname}`);
        if (filePath !== publicRoot && !filePath.startsWith(publicRoot + path.sep)) {
            deny(403, 'Forbidden');
            return;
        }
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            deny(404, 'Not found');
            return;
        }
        const ext = path.extname(filePath).toLowerCase();
        response.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
        });
        if (request.method === 'HEAD') {
            response.end();
            return;
        }
        fs.createReadStream(filePath).pipe(response);
    } catch {
        deny(500, 'Server error');
    }
};

const listenOnPort = (targetServer, preferredPort) => new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (port) => {
        targetServer.once('error', (error) => {
            if (error.code === 'EADDRINUSE' && attempt < 20) {
                attempt += 1;
                targetServer.removeAllListeners('error');
                tryListen(port + 1);
            } else {
                reject(error);
            }
        });
        targetServer.listen(port, '0.0.0.0', () => {
            targetServer.removeAllListeners('error');
            targetServer.on('error', (error) => console.error('Remote server error:', error));
            resolve(port);
        });
    };
    tryListen(preferredPort);
});

const configureWebSocketServer = (socketServer) => {
    socketServer.on('connection', (client) => {
        client.clientId = require('crypto').randomUUID();
        const address = normalizeAddress(client._socket?.remoteAddress);
        client.remoteAddressKey = address;
        client.localClient = address === '127.0.0.1' || address === '::1';
        client.cameraOnly = false;
        client.cameraAllowedPeers = new Set();
        client.authed = !accessPin;
        client.alive = true;
        client.on('pong', () => { client.alive = true; });
        const retryAfterMs = getPinLockout(client.remoteAddressKey);
        sendJson(client, { type: 'auth', required: Boolean(accessPin), ok: client.authed, retryAfterMs, clientId: client.clientId });
        if (client.authed) {
            sendJson(client, { type: 'state', state: client.cameraOnly ? { serverTime: snapshot.serverTime } : snapshot });
            onClientsChanged(authenticatedClients());
        }
        client.on('message', (raw) => {
            if(raw.length>512*1024)return;
            let message;
            try { message = JSON.parse(raw.toString()); } catch { return; }
            if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.type !== 'string') return;
            const now = Date.now();
            if (!client.messageWindow || now - client.messageWindow.start >= 1000) client.messageWindow = { start: now, count: 0 };
            if (++client.messageWindow.count > 160) return;
            if (message.type === 'hello') {
                client.cameraOnly = Boolean(cameraInviteToken && Date.now() < cameraInviteExpires && message.cameraToken === cameraInviteToken);
                const requestedCamera = message.role === 'camera' || (typeof message.cameraToken === 'string' && message.cameraToken.length > 0);
                if (requestedCamera && !client.cameraOnly) {
                    client.authed = false;
                    sendJson(client, { type: 'auth', required: true, ok: false, reason: 'invalid-camera-token', clientId: client.clientId });
                    onClientsChanged(authenticatedClients());
                    return;
                }
                const now = Date.now();
                const lockoutMs = !client.cameraOnly ? getPinLockout(client.remoteAddressKey, now) : 0;
                if (lockoutMs > 0) {
                    sendJson(client, { type: 'auth', required: true, ok: false, pinRejected: true, retryAfterMs: lockoutMs, clientId: client.clientId });
                    client.close(4003, 'Too many PIN attempts');
                    return;
                }
                client.authed = !accessPin || message.pin === accessPin || client.cameraOnly;
                if (!client.authed && !client.cameraOnly) {
                    const retryAfterMs = recordPinFailure(client.remoteAddressKey, now);
                    sendJson(client, { type: 'auth', required: true, ok: false, pinRejected: true, retryAfterMs, clientId: client.clientId });
                    if (retryAfterMs > 0) client.close(4003, 'Too many PIN attempts');
                    onClientsChanged(authenticatedClients());
                    return;
                }
                if (!client.cameraOnly) failedPinAttempts.delete(client.remoteAddressKey);
                sendJson(client, { type: 'auth', required: Boolean(accessPin) && !client.cameraOnly, ok: client.authed, role: client.cameraOnly ? 'camera' : 'remote', clientId: client.clientId });
                sendJson(client, { type: 'state', state: client.cameraOnly ? { serverTime: snapshot.serverTime } : snapshot });
                onClientsChanged(authenticatedClients());
                return;
            }
            if (message.type === 'command' && client.authed && !client.cameraOnly && message.command && typeof message.command === 'object' && !Array.isArray(message.command) && typeof message.command.action === 'string' && message.command.action.length <= 80 && raw.length <= 256 * 1024) {
                const command=message.command;
                const allowed={timer:['start','startDuration','pause','resume','stop','clearScreen','restart','attention','addMinutes','addSeconds','nextProgram','startProgram','autoStart','autoStop','setCooldown','alert','clock','extraStart','extraStop'],bible:['select','show','hide'],songs:['list','save','delete','project','hide'],mixer:['preview','take','fade','transition','mute','seek','play','pause','tint','visibility'],transcribe:['start','stop','clear','set']};
                if(!Object.hasOwn(allowed,command.scope)||!allowed[command.scope].includes(command.action))return;
                if (['addMinutes','addSeconds','setCooldown'].includes(command.action) && (!Number.isFinite(Number(command.value)) || Math.abs(Number(command.value))>3600)) return;
                if (command.action==='alert' && typeof command.message==='string' && command.message.length>500) return;
                onCommand(command);
            }
            if (message.type === 'signal' && client.authed && typeof message.to === 'string' && message.payload && typeof message.payload === 'object' && !Array.isArray(message.payload) && typeof message.payload.type === 'string' && message.to.length <= 128 && raw.length <= 512 * 1024) {
                if (message.payload.type === 'audio-frame') {
                    const data=message.payload.data;
                    if (!client.cameraOnly || message.to!=='host' || !client.voiceRequested || !client.cameraAllowedPeers.has('host') || typeof data!=='string' || data.length!==2136 || !/^[A-Za-z0-9+/]+={2}$/.test(data) || Buffer.from(data,'base64').length!==1600) return;
                    const now=Date.now();
                    if(!client.voiceWindow || now-client.voiceWindow.start>=1000)client.voiceWindow={start:now,count:0};
                    if(++client.voiceWindow.count>16)return;
                }
                if (message.payload.type === 'video-frame') {
                    if (!client.cameraOnly || typeof message.payload.frame !== 'string' || message.payload.frame.length > 100000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(message.payload.frame)) return;
                    const now = Date.now();
                    client.relayTimes ||= new Map();
                    if (now - (client.relayTimes.get(message.to) || 0) < 110) return;
                    if (client.relayTimes.size > 16 && !client.relayTimes.has(message.to)) return;
                    client.relayTimes.set(message.to, now);
                    if (message.to === 'host' && !client.cameraAllowedPeers.has('host')) return;
                }
                if (client.cameraOnly && message.to === 'host') {
                    if (['register', 'unregister', 'offer', 'candidate', 'video-frame', 'audio-frame', 'camera-audio-state', 'camera-message-ack', 'camera-message-reply', 'camera-operator-message'].includes(message.payload.type)) onSignal({ from: client.clientId, payload: message.payload });
                }
                else {
                    const target = findClient(message.to);
                    if (client.cameraOnly && !client.cameraAllowedPeers.has(message.to)) return;
                    if (target && target.authed) {
                        if (target.cameraOnly && message.payload.type === 'connect') target.cameraAllowedPeers.add(client.clientId);
                        sendJson(target, { type: 'signal', from: client.clientId, payload: message.payload });
                    }
                }
            }
        });
        client.on('close', () => {
            if (client.cameraOnly) onSignal({ from: client.clientId, payload: { type: 'unregister' } });
            onClientsChanged(authenticatedClients());
        });
        client.on('error', () => {});
    });
};

const startHeartbeat = () => {
    if (heartbeatTimer) return;
    heartbeatTimer = setInterval(() => {
        for (const socketServer of webSocketServers()) {
            for (const client of socketServer.clients) {
                if (!client.alive) { try { client.terminate(); } catch {} continue; }
                client.alive = false;
                try { client.ping(); } catch {}
            }
        }
    }, 30000);
};

const start = async ({ directory, port = 9174, pin = '', cameraInviteToken: savedCameraInviteToken = '' } = {}) => {
    if (server) return status();
    publicDir = directory;
    accessPin = typeof pin === 'string' && pin.trim() ? pin.trim() : String(crypto.randomInt(10000000, 100000000));
    cameraInviteToken = typeof savedCameraInviteToken === 'string' && /^[A-Za-z0-9_-]{32,}$/.test(savedCameraInviteToken)
        ? savedCameraInviteToken
        : crypto.randomBytes(24).toString('base64url');
    cameraInviteExpires = Date.now() + INVITE_LIFETIME;
    failedPinAttempts.clear();
    server = http.createServer(handleRequest);
    try {
        activePort = await listenOnPort(server, Number(port) || 9174);
    } catch (error) {
        server.removeAllListeners();
        server = null;
        activePort = null;
        throw error;
    }

    wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 * 1024 });
    configureWebSocketServer(wss);

    startHeartbeat();

    return status();
};

const startHttps = async ({ directory, port = 9175, key, cert, caCertDer, hostname = '' } = {}) => {
    if (httpsServer) return status();
    if (!key || !cert) throw new Error('Local HTTPS certificate files are unavailable.');
    publicDir = directory || publicDir;
    cameraCaDer = Buffer.isBuffer(caCertDer) ? caCertDer : null;
    trustedHostname = hostname;
    const leaf = new crypto.X509Certificate(cert);
    certificateDetails = { expiry: leaf.validTo, leafFingerprint:leaf.fingerprint256, fingerprint: cameraCaDer ? new crypto.X509Certificate(cameraCaDer).fingerprint256 : leaf.fingerprint256 };
    httpsServer = https.createServer({ key, cert, minVersion: 'TLSv1.2' }, handleRequest);
    try {
        activeHttpsPort = await listenOnPort(httpsServer, Number(port) || 9175);
    } catch (error) {
        httpsServer.removeAllListeners();
        httpsServer = null;
        activeHttpsPort = null;
        trustedHostname = ''; cameraCaDer = null; certificateDetails = null;
        throw error;
    }
    httpsWss = new WebSocketServer({ server: httpsServer, path: '/ws', maxPayload: 512 * 1024 });
    configureWebSocketServer(httpsWss);
    startHeartbeat();
    return status();
};

const stopHttps = () => {
    if (httpsWss) {
        for (const client of httpsWss.clients) { try { client.terminate(); } catch {} }
        try { httpsWss.close(); } catch {}
        httpsWss = null;
    }
    if (httpsServer) {
        try { httpsServer.close(); } catch {}
        httpsServer = null;
    }
    activeHttpsPort = null;
    cameraCaDer = null;
    trustedHostname = ''; certificateDetails = null;
    return status();
};

const stop = () => {
    if (broadcastTimer) { clearTimeout(broadcastTimer); broadcastTimer = null; }
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    for (const socketServer of webSocketServers()) {
        for (const client of socketServer.clients) { try { client.terminate(); } catch {} }
        try { socketServer.close(); } catch {}
    }
    wss = null;
    httpsWss = null;
    if (server) {
        try { server.close(); } catch {}
        server = null;
    }
    if (httpsServer) {
        try { httpsServer.close(); } catch {}
        httpsServer = null;
    }
    activePort = null;
    activeHttpsPort = null;
    cameraCaDer = null;
    trustedHostname = ''; certificateDetails = null;
    cameraInviteToken = '';
    cameraInviteExpires = 0;
    failedPinAttempts.clear();
    snapshot = {};
    pendingPatch = {};
    onClientsChanged(0);
    return status();
};

const setPin = (pin) => {
    const cleanPin = typeof pin === 'string' ? pin.trim() : '';
    if (!cleanPin) return status();
    accessPin = cleanPin;
    failedPinAttempts.clear();
    for (const socketServer of webSocketServers()) {
        for (const client of socketServer.clients) {
            if (!accessPin || client.cameraOnly) {
                client.authed = true;
                sendJson(client, { type: 'auth', required: Boolean(accessPin) && !client.cameraOnly, ok: true, role: client.cameraOnly ? 'camera' : 'remote', clientId: client.clientId });
                sendJson(client, { type: 'state', state: client.cameraOnly ? { serverTime: snapshot.serverTime } : snapshot });
            } else if (client.authed) {
                client.authed = false;
                sendJson(client, { type: 'auth', required: true, ok: false });
            }
        }
    }
    onClientsChanged(authenticatedClients());
    return status();
};

const status = () => {
    if (server && Date.now() >= cameraInviteExpires) return rotateCameraInvite();
    const certificateUrls = activePort ? getLanUrls(activePort).map(item => ({
        ...item,
        url: `${item.url}/camera-ca.cer`,
    })) : [];
    return {
        running: Boolean(server),
        port: activePort,
        urls: activePort ? getLanUrls(activePort) : [],
        clients: authenticatedClients(),
        pinEnabled: Boolean(accessPin),
        accessPin,
        lanUrls: activePort ? getLanUrls(activePort) : [],
        authenticatedClients: authenticatedClients(),
        hasPin: Boolean(accessPin),
        cameraInviteToken,
        cameraInviteExpires,
        devices: webSocketServers().flatMap(ws => [...ws.clients].filter(client => client.authed).map(client => ({ id: client.clientId, role: client.cameraOnly ? "camera" : "remote" }))),
        httpsRunning: Boolean(httpsServer),
        httpsPort: activeHttpsPort,
        httpsUrls: activeHttpsPort ? getLanUrls(activeHttpsPort, 'https') : [],
        trustedLanUrl: activeHttpsPort && trustedHostname ? `https://${trustedHostname}:${activeHttpsPort}` : '',
        certificateDetails,
        certificateAvailable: Boolean(cameraCaDer),
        certificateUrls,
        certificateUrl: certificateUrls[0]?.url || '',
    };
};

module.exports = {
    start,
    startHttps,
    stop,
    stopHttps,
    status,
    publish,
    sendSignal,
    setPin,
    rotateCameraInvite,
    disconnectClient,
    setHandlers: (handlers) => {
        if (handlers.onCommand) onCommand = handlers.onCommand;
        if (handlers.onClientsChanged) onClientsChanged = handlers.onClientsChanged;
        if (handlers.onSignal) onSignal = handlers.onSignal;
    },
    onCommand: (cb) => { onCommand = cb; },
    onClientsChanged: (cb) => { onClientsChanged = cb; },
    onSignal: (cb) => { onSignal = cb; },
};
