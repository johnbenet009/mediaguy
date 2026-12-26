const assert = require('node:assert/strict');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const https = require('node:https');
const { once } = require('node:events');
const test = require('node:test');
const WebSocket = require('ws');
const remoteServer = require('./remote-server');
const { ensureLocalHttpsCertificate } = require('./local-https');

const findAvailablePort = async () => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
    return port;
};

const getRemoteTestHost = () => {
    try {
        return Object.values(os.networkInterfaces()).flatMap(addresses => addresses || []).find(address => address.family === 'IPv4' && !address.internal)?.address;
    } catch { return undefined; }
};

const connect = async url => {
    const socket = new WebSocket(url);
    const messages = [];
    const waiters = [];
    socket.on('message', raw => {
        const message = JSON.parse(raw.toString());
        const waiter = waiters.shift();
        if (waiter) waiter(message);
        else messages.push(message);
    });
    await once(socket, 'open');
    return {
        socket,
        nextMessage: () => messages.length
            ? Promise.resolve(messages.shift())
            : new Promise(resolve => waiters.push(resolve)),
    };

};

const getHttpsJson = (hostname, port, requestPath) => new Promise((resolve, reject) => {
    https.get({ hostname, port, path: requestPath, rejectUnauthorized: false }, response => {
        let body = '';
        response.on('data', chunk => { body += chunk.toString(); });
        response.on('end', () => {
            if (response.statusCode !== 200) return reject(new Error(`HTTPS request failed (${response.statusCode})`));
            resolve(JSON.parse(body));
        });
    }).on('error', reject);
});

const remoteTestHost = getRemoteTestHost();

test('remote server generates a default PIN and enforces remote and camera roles', { skip: !remoteTestHost && 'requires a non-loopback IPv4 interface' }, async t => {
    const port = await findAvailablePort();
    const commands = [];
    const cameraSignals = [];
    let resolveCommand;
    let resolveFrame;
    let resolveOperatorMessage;
    let resolveCameraRegistration;
    const commandReceived = new Promise(resolve => { resolveCommand = resolve; });
    const frameReceived = new Promise(resolve => { resolveFrame = resolve; });
    const operatorMessageReceived = new Promise(resolve => { resolveOperatorMessage = resolve; });
    const cameraRegistrationReceived = new Promise(resolve => { resolveCameraRegistration = resolve; });
    remoteServer.setHandlers({
        onCommand: command => {
            commands.push(command);
            resolveCommand(command);
        },
        onSignal: signal => {
            cameraSignals.push(signal);
            if (signal.payload.type === 'video-frame') resolveFrame(signal);
            if (signal.payload.type === 'camera-operator-message') resolveOperatorMessage(signal);
            if (signal.payload.type === 'register') resolveCameraRegistration(signal);
        },
    });
    const status = await remoteServer.start({
        directory: path.join(__dirname, 'public'),
        port,
    });
    t.after(() => {
        remoteServer.stop();
        remoteServer.setHandlers({ onCommand: () => {} });
    });

    assert.match(status.accessPin, /^\d{8}$/);
    assert.equal(status.pinEnabled, true);
    assert.equal(remoteServer.setPin('').accessPin, status.accessPin);

    const inviteResponse = await fetch(`http://${remoteTestHost}:${port}/camera-invite.json`);
    assert.equal(inviteResponse.status, 403);
    assert.equal((await inviteResponse.text()).includes(status.cameraInviteToken), false);

    const loopback = await connect(`ws://127.0.0.1:${port}/ws`);
    t.after(() => loopback.socket.close());
    assert.equal((await loopback.nextMessage()).ok, false);
    loopback.socket.send(JSON.stringify({type: 'command', command: {scope: 'timer', action: 'stop'}}));
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(commands.length, 0);
    loopback.socket.close();

    const invalidCamera = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => invalidCamera.socket.close());
    await invalidCamera.nextMessage();
    invalidCamera.socket.send(JSON.stringify({ type: 'hello', role: 'camera', cameraToken: 'stale-camera-token' }));
    const invalidCameraAuth = await invalidCamera.nextMessage();
    assert.equal(invalidCameraAuth.ok, false);
    assert.equal(invalidCameraAuth.reason, 'invalid-camera-token');
    assert.equal(invalidCameraAuth.pinRejected, undefined);

    const remote = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => remote.socket.close());
    const initialAuth = await remote.nextMessage();
    assert.equal(initialAuth.type, 'auth');
    assert.equal(initialAuth.ok, false);
    assert.equal(initialAuth.pinRejected, undefined);

    remote.socket.send(JSON.stringify({ type: 'hello', pin: '00000000' }));
    const rejectedAuth = await remote.nextMessage();
    assert.equal(rejectedAuth.type, 'auth');
    assert.equal(rejectedAuth.ok, false);
    assert.equal(rejectedAuth.pinRejected, true);
    remote.socket.send(JSON.stringify({ type: 'command', command: { scope: 'timer', action: 'start' } }));
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.deepEqual(commands, []);

    remote.socket.send(JSON.stringify({ type: 'hello', pin: status.accessPin }));
    const acceptedAuth = await remote.nextMessage();
    assert.equal(acceptedAuth.type, 'auth');
    assert.equal(acceptedAuth.ok, true);
    remote.socket.send(JSON.stringify({ type: 'command', command: { scope: 'timer', action: 'start' } }));
    assert.deepEqual(await commandReceived, { scope: 'timer', action: 'start' });

    const attacker = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => attacker.socket.close());
    await attacker.nextMessage();
    for (let attempt = 0; attempt < 5; attempt += 1) {
        attacker.socket.send(JSON.stringify({ type: 'hello', pin: 'wrong-pin' }));
        const rejected = await attacker.nextMessage();
        assert.equal(rejected.type, 'auth');
        assert.equal(rejected.ok, false);
        assert.equal(rejected.pinRejected, true);
        if (attempt === 4) assert.ok(rejected.retryAfterMs > 0);
    }
    await once(attacker.socket, 'close');

    const blockedRemote = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => blockedRemote.socket.close());
    await blockedRemote.nextMessage();
    const lockoutClosed = once(blockedRemote.socket, 'close');
    blockedRemote.socket.send(JSON.stringify({ type: 'hello', pin: status.accessPin }));
    const lockoutAuth = await blockedRemote.nextMessage();
    assert.equal(lockoutAuth.ok, false);
    assert.ok(lockoutAuth.retryAfterMs > 0);
    await lockoutClosed;

    const replacementPin = 'replacement-access-pin';
    assert.equal(remoteServer.setPin(replacementPin).accessPin, replacementPin);
    const recoveredRemote = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => recoveredRemote.socket.close());
    await recoveredRemote.nextMessage();
    recoveredRemote.socket.send(JSON.stringify({ type: 'hello', pin: replacementPin }));
    const recoveredAuth = await recoveredRemote.nextMessage();
    assert.equal(recoveredAuth.ok, true);

    const camera = await connect(`ws://${remoteTestHost}:${port}/ws`);
    t.after(() => camera.socket.close());
    await camera.nextMessage();
    camera.socket.send(JSON.stringify({ type: 'hello', cameraToken: status.cameraInviteToken }));
    const cameraAuth = await camera.nextMessage();
    assert.equal(cameraAuth.type, 'auth');
    assert.equal(cameraAuth.ok, true);
    assert.equal(cameraAuth.role, 'camera');
    camera.socket.send(JSON.stringify({ type: 'signal', to: 'host', payload: { type: 'register', label: 'Camera one', cameraKey: 'stable-phone-camera-key' } }));
    const registration = await cameraRegistrationReceived;
    assert.equal(registration.payload.cameraKey, 'stable-phone-camera-key');
    remoteServer.sendSignal(registration.from, { type: 'connect', role: 'preview' });
    camera.socket.send(JSON.stringify({ type: 'signal', to: 'host', payload: { type: 'video-frame', frame: 'c2FtcGxl' } }));
    const frameSignal = await frameReceived;
    assert.equal(frameSignal.payload.frame, 'c2FtcGxl');
    camera.socket.send(JSON.stringify({ type: 'signal', to: 'host', payload: { type: 'camera-operator-message', id: 'phone-message-1', text: 'Ready to go live' } }));
    const operatorMessage = await operatorMessageReceived;
    assert.equal(operatorMessage.payload.text, 'Ready to go live');
    assert.equal(cameraSignals.length, 3);
    camera.socket.send(JSON.stringify({ type: 'command', command: { scope: 'timer', action: 'stop' } }));
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(commands.length, 1);
});

test('remote server preserves a supplied camera invitation token across restart', { skip: !remoteTestHost && 'requires a non-loopback IPv4 interface' }, async t => {
    const port = await findAvailablePort();
    const cameraInviteToken = 'camera-invite-token-stable-123456';
    const options = { directory: path.join(__dirname, 'public'), port, cameraInviteToken };

    const firstStart = await remoteServer.start(options);
    assert.equal(firstStart.cameraInviteToken, cameraInviteToken);
    remoteServer.stop();

    const restarted = await remoteServer.start(options);
    assert.equal(restarted.cameraInviteToken, cameraInviteToken);
    t.after(() => remoteServer.stop());

    const inviteResponse = await fetch(`http://${remoteTestHost}:${port}/camera-invite.json`);
    assert.equal(inviteResponse.status, 403);
});

test('remote server serves camera HTTPS and a downloadable local CA certificate', { skip: !remoteTestHost && 'requires a non-loopback IPv4 interface' }, async t => {
    const httpPort = await findAvailablePort();
    const httpsPort = await findAvailablePort();
    const certificateDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mediaguy-remote-https-'));
    t.after(() => {
        remoteServer.stop();
        fs.rmSync(certificateDirectory, { recursive: true, force: true });
    });

    const certificate = await ensureLocalHttpsCertificate(certificateDirectory, [remoteTestHost]);
    const httpStatus = await remoteServer.start({
        directory: path.join(__dirname, 'public'),
        port: httpPort,
    });
    const httpsStatus = await remoteServer.startHttps({
        directory: path.join(__dirname, 'public'),
        port: httpsPort,
        key: certificate.serverKey,
        cert: certificate.serverCert,
        caCertDer: certificate.caDer,
    });

    assert.equal(httpsStatus.httpsRunning, true);
    assert.equal(httpsStatus.certificateAvailable, true);
    assert.equal(httpsStatus.httpsUrls.some(item => item.address === remoteTestHost), true);
    assert.equal(httpsStatus.certificateUrls.some(item => item.address === remoteTestHost), true);

    await assert.rejects(getHttpsJson(remoteTestHost, httpsStatus.httpsPort, '/camera-invite.json'), /403/);
    assert.equal(httpsStatus.cameraInviteToken, httpStatus.cameraInviteToken);

    const certificateResponse = await fetch(httpsStatus.certificateUrl);
    assert.equal(certificateResponse.status, 200);
    assert.equal(certificateResponse.headers.get('content-type'), 'application/x-x509-ca-cert');
});