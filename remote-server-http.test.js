const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');
const remoteServer = require('./remote-server');

const findAvailablePort = async () => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const { port } = probe.address();
    await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
    return port;
};

test('remote server rejects traversal, unsupported methods, and serves HEAD without a body', async t => {
    const port = await findAvailablePort();
    t.after(() => remoteServer.stop());
    await remoteServer.start({ directory: path.join(__dirname, 'public'), port });

    const traversal = await fetch(`http://127.0.0.1:${port}/..%2f..%2fpackage.json`, {
        redirect: 'manual',
    });
    assert.equal(traversal.status, 403);

    const post = await fetch(`http://127.0.0.1:${port}/index.html`, { method: 'POST' });
    assert.equal(post.status, 405);

    const head = await fetch(`http://127.0.0.1:${port}/index.html`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal((await head.text()).length, 0);
});

test('loopback requires PIN and camera invite endpoint does not expose credentials', { timeout: 5000 }, async t => {
    const port = await findAvailablePort();
    t.after(() => remoteServer.stop());
    const status = await remoteServer.start({ directory: path.join(__dirname, 'public'), port });
    const response = await fetch(`http://127.0.0.1:${port}/camera-invite.json`);
    assert.equal(response.status, 403);
    assert.equal((await response.text()).includes(status.cameraInviteToken), false);
    const WebSocket = require('ws');
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    t.after(() => socket.terminate());
    const [message] = await once(socket, 'message');
    assert.equal(JSON.parse(message.toString()).ok, false);
    const accepted = once(socket, 'message');
    socket.send(JSON.stringify({ type: 'hello', pin: status.accessPin }));
    assert.equal(JSON.parse((await accepted)[0].toString()).ok, true);
});

test('invited phone relay is limited to requested valid bounded frames', {timeout:5000}, async t=>{
    const port=await findAvailablePort();
    t.after(()=>remoteServer.stop());
    const signals=[];
    remoteServer.setHandlers({onSignal:signal=>signals.push(signal)});
    const status=await remoteServer.start({directory:path.join(__dirname,'public'),port});
    const WebSocket=require('ws');
    const socket=new WebSocket(`ws://127.0.0.1:${port}/ws`);
    t.after(()=>socket.terminate());
    await once(socket,'message');
    const authenticated=once(socket,'message');
    socket.send(JSON.stringify({type:'hello',cameraToken:status.cameraInviteToken}));
    const auth=JSON.parse((await authenticated)[0].toString());
    assert.equal(auth.role,'camera');
    const send=frame=>socket.send(JSON.stringify({type:'signal',to:'host',payload:{type:'video-frame',frame}}));
    send('c2FtcGxl');
    await new Promise(resolve=>setTimeout(resolve,140));
    assert.equal(signals.length,0);
    remoteServer.sendSignal(auth.clientId,{type:'connect',role:'preview'});
    send('not-valid-!');
    send('A'.repeat(100001));
    send('c2FtcGxl');
    send('c2FtcGxl');
    await new Promise(resolve=>setTimeout(resolve,200));
    assert.equal(signals.filter(s=>s.payload.type==='video-frame').length,1);
    remoteServer.sendSignal(auth.clientId,{type:'disconnect'});
    send('c2FtcGxl');
    await new Promise(resolve=>setTimeout(resolve,150));
    assert.equal(signals.filter(s=>s.payload.type==='video-frame').length,1);
});

test('phone setup configuration profile is served with correct MIME and valid TLS leaf', {timeout:10000}, async t=>{
    const fs=require('node:fs'),os=require('node:os'),https=require('node:https');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mediaguy-profile-http-'));
    t.after(()=>{remoteServer.stop();fs.rmSync(directory,{recursive:true,force:true});});
    const port=await findAvailablePort(),securePort=await findAvailablePort();
    await remoteServer.start({directory:path.join(__dirname,'public'),port});
    const cert=await require('./local-https').ensureLocalHttpsCertificate(directory,['127.0.0.1']);
    const status=await remoteServer.startHttps({directory:path.join(__dirname,'public'),port:securePort,key:cert.serverKey,cert:cert.serverCert,caCertDer:cert.caDer});
    const profile=await fetch(`http://127.0.0.1:${port}/camera-setup.mobileconfig`);
    assert.equal(profile.status,200);
    assert.equal(profile.headers.get('content-type'),'application/x-apple-aspen-config');
    assert.ok((await profile.text()).includes(cert.caDer.toString('base64')));
    const response=await new Promise((resolve,reject)=>https.get({hostname:'127.0.0.1',port:status.httpsPort,path:'/camera-setup.html',ca:cert.caCert},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));
    assert.equal(response,200);
});

test('voice fallback requires invited camera, requested audio and bounded packets', {timeout:5000}, async t=>{
    const port=await findAvailablePort();
    t.after(()=>remoteServer.stop());
    const signals=[];
    remoteServer.setHandlers({onSignal:signal=>signals.push(signal)});
    const status=await remoteServer.start({directory:path.join(__dirname,'public'),port});
    const WebSocket=require('ws');
    const socket=new WebSocket('ws://127.0.0.1:'+port+'/ws');
    t.after(()=>socket.terminate());
    await once(socket,'message');
    const authenticated=once(socket,'message');
    socket.send(JSON.stringify({type:'hello',cameraToken:status.cameraInviteToken}));
    const auth=JSON.parse((await authenticated)[0].toString());
    assert.equal(auth.role,'camera');
    const packet=Buffer.alloc(1600,128).toString('base64');
    const send=data=>socket.send(JSON.stringify({type:'signal',to:'host',payload:{type:'audio-frame',data}}));
    const wait=()=>new Promise(resolve=>setTimeout(resolve,80));
    remoteServer.sendSignal(auth.clientId,{type:'connect',role:'program'});
    send(packet);await wait();
    assert.equal(signals.filter(s=>s.payload.type==='audio-frame').length,0);
    remoteServer.sendSignal(auth.clientId,{type:'camera-relay-audio',enabled:true});
    send('bad');send(Buffer.alloc(1601).toString('base64'));send(packet);await wait();
    assert.equal(signals.filter(s=>s.payload.type==='audio-frame').length,1);
    remoteServer.sendSignal(auth.clientId,{type:'camera-relay-audio',enabled:false});send(packet);await wait();
    assert.equal(signals.filter(s=>s.payload.type==='audio-frame').length,1);
    remoteServer.sendSignal(auth.clientId,{type:'camera-relay-audio',enabled:true});
    remoteServer.sendSignal(auth.clientId,{type:'disconnect'});send(packet);await wait();
    assert.equal(signals.filter(s=>s.payload.type==='audio-frame').length,1);
});

test('desktop sends camera lens commands to the invited phone and receives its actual state', {timeout:5000}, async t => {
    const port=await findAvailablePort();
    t.after(()=>remoteServer.stop());
    let received;
    const reported=new Promise(resolve=>{received=resolve;});
    remoteServer.setHandlers({onSignal: signal=> {if(signal.payload.type==='register')received(signal);}});
    const status=await remoteServer.start({directory:path.join(__dirname,'public'),port});
    const WebSocket=require('ws');
    const socket=new WebSocket('ws://127.0.0.1:'+port+'/ws');
    t.after(()=>socket.terminate());
    await once(socket,'message');
    const authenticated=once(socket,'message');
    socket.send(JSON.stringify({type:'hello',cameraToken:status.cameraInviteToken}));
    const auth=JSON.parse((await authenticated)[0].toString());
    const selected=once(socket,'message');
    assert.equal(remoteServer.sendSignal(auth.clientId,{type:'camera-select',cameraId:'user'}),true);
    const command=JSON.parse((await selected)[0].toString());
    assert.equal(command.from,'host');
    assert.equal(command.payload.cameraId,'user');
    const zoomed=once(socket,'message');
    assert.equal(remoteServer.sendSignal(auth.clientId,{type:'camera-zoom',zoom:2}),true);
    assert.equal(JSON.parse((await zoomed)[0].toString()).payload.zoom,2);
    socket.send(JSON.stringify({type:'signal',to:'host',payload:{type:'register',label:'Tripod',cameraControl:{facing:'user',zoom:2,mode:'digital',digitalZoom:2}}}));
    const update=await reported;
    assert.equal(update.from,auth.clientId);
    assert.equal(update.payload.cameraControl.digitalZoom,2);
});

test('remote projection serves the isolated YouTube player without exposing other files', async t => {
    const port = await findAvailablePort();
    t.after(() => remoteServer.stop());
    await remoteServer.start({directory:path.join(__dirname,'public'),port});
    const base='http://127.0.0.1:'+port;
    const response=await fetch(base+'/youtube-player.html');
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-security-policy'),/default-src 'none'/);
    assert.match(await response.text(),/overflow:hidden/);
    const script=await fetch(base+'/youtube-player.js');
    assert.equal(script.status,200);
    assert.match(await script.text(),/mediaguy-youtube-cue/);
});
