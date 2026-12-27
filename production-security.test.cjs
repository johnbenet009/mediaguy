const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const net=require('node:net');
const WebSocket=require('ws');
const remote=require('./remote-server');
async function port(){
  const probe=net.createServer();
  probe.listen(0,'127.0.0.1');
  await once(probe,'listening');
  const value=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  return value;
}
async function client(url){
  const socket=new WebSocket(url);
  const queue=[],waiters=[];
  socket.on('message',raw=>{const msg=JSON.parse(raw);const resolve=waiters.shift();if(resolve)resolve(msg);else queue.push(msg);});
  await once(socket,'open');
  return {socket,next:()=>queue.length?Promise.resolve(queue.shift()):new Promise(resolve=>waiters.push(resolve))};
}
test('invalid JSON primitives are ignored; camera invitations may be renewed and active clients disconnected',{timeout:10000},async t=>{
  const number=await port();
  const status=await remote.start({directory:path.join(__dirname,'public'),port:number});
  t.after(()=>remote.stop());
  const url='ws://127.0.0.1:'+number+'/ws';
  const phone=await client(url);
  await phone.next();
  for(const input of ['null','[]','1','"hello"','{','{"type":"command","command":[]}'])phone.socket.send(input);
  phone.socket.send(JSON.stringify({type:'hello',role:'camera',cameraToken:status.cameraInviteToken}));
  const auth=await phone.next();
  assert.equal(auth.ok,true);
  assert.equal(auth.role,'camera');
  await phone.next();
  const renewed=remote.rotateCameraInvite();
  assert.notEqual(renewed.cameraInviteToken,status.cameraInviteToken);
  assert.ok(renewed.devices.some(device=>device.id===auth.clientId));
  const second=await client(url);
  await second.next();
  second.socket.send(JSON.stringify({type:'hello',role:'camera',cameraToken:status.cameraInviteToken}));
  assert.equal((await second.next()).ok,false);
  const closed=once(phone.socket,'close');
  remote.disconnectClient(auth.clientId);
  await closed;
  assert.ok(!remote.status().devices.some(device=>device.id===auth.clientId));
  second.socket.terminate();
});
