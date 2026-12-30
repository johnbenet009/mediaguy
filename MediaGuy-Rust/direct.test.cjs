const {test} = require('node:test');
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(__dirname+'/direct.js','utf8').replaceAll('export function','function');
function fixture() {
  const state = {ready:0,failed:0,stopped:0};
  const track = {readyState:'live',stop(){state.stopped++}};
  const stream = {getVideoTracks:()=>[track],getTracks:()=>[track]};
  const navigator = {mediaDevices:{getUserMedia(opts){
    state.opts=opts;
    return new Promise((resolve,reject)=>{state.open=()=>resolve(stream);state.reject=reject});
  }}};
  const open = require('node:vm').runInNewContext(source+';openDirect',{navigator,setTimeout,clearTimeout});
  state.close=open('usb',{width:1280,height:720,fps:24},()=>state.ready++,()=>state.failed++);
  state.track=track;
  return state;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('exact camera, no audio, fallback on disconnect',async()=>{
  const s=fixture();
  s.open();await tick();
  assert.equal(s.opts.video.deviceId.exact,'usb');
  assert.equal(s.opts.audio,false);
  assert.equal(s.ready,1);
  s.track.onended();
  assert.equal(s.failed,1);
  assert.equal(s.stopped,1);
});
test('exclusive device falls back',async()=>{
  const s=fixture();s.reject();await tick();
  assert.equal(s.failed,1);
});
test('late camera after source change is released',async()=>{
  const s=fixture();s.close();s.open();await tick();
  assert.equal(s.stopped,1);
  assert.equal(s.ready+s.failed,0);
});
test('timeout falls back and discards late capture',async()=>{
  const s=fixture();await new Promise(resolve=>setTimeout(resolve,2600));
  s.open();await tick();
  assert.equal(s.failed,1);
  assert.equal(s.stopped,1);
  assert.equal(s.ready,0);
});

test('only continuous stalls on the same visible video trigger fallback',()=>{
  let failures=0;
  const observe=require('node:vm').runInNewContext(source+';stallCounter')(()=>failures++);
  const video={};
  for(const n of [1,1,2,2,3]) observe(video,n);
  observe(null,0);
  observe(video,3);
  observe(video,3);
  assert.equal(failures,0);
  observe(video,3);
  assert.equal(failures,1);
});
test('built speech bridge selects microphone, relays interim and final results and releases audio',async()=>{
  const fs=require('node:fs');
  const bridge=file=>fs.readFileSync(file,'utf8').split('const getSpeechPageHtml = ')[1].split('</script>')[0].split('<script>')[1];
  const code=bridge(__dirname+'/app/services.cjs');
  assert.equal(code,bridge(__dirname+'/../main.js'));
  let recognition,stopped=0,opened=0,defaultId="other";
  const events=[];
  const window={__stageTimerEmit:e=>events.push(e),SpeechRecognition:class {
    start(t){recognition=this;this.onstart();assert.equal(t.label,'ATEM')}
    abort(){}
  }};
  const navigator={mediaDevices:{
    enumerateDevices:async()=>[{kind:'audioinput',label:'ATEM',deviceId:'mic'}],
    async getUserMedia({audio}){
      if(audio!==true) assert.equal(audio.deviceId.exact,'mic');
      opened++;
      const deviceId=audio===true?defaultId:audio.deviceId.exact;
      const track={label:deviceId==='mic'?'ATEM':'Laptop',getSettings:()=>({deviceId}),stop(){stopped++}};
      return {getTracks:()=>[track],getAudioTracks:()=>[track]};
    }
  }};
  require('node:vm').runInNewContext(code,{window,navigator,console,setTimeout,clearTimeout});
  await window.startStageRecognition({deviceLabel:'ATEM'});
  const final=Object.assign([{transcript:'First'}],{isFinal:true});
  recognition.onresult({resultIndex:0,results:[final,[{transcript:' next'}]]});
  assert.equal(events[1].finalText,'First');
  assert.equal(events[1].interimText,' next');
  window.stopStageRecognition();
  assert.equal(stopped,2);
  assert.equal(recognition.onresult,null);
  assert.equal(opened,2);
  defaultId='mic';
  await window.startStageRecognition({deviceLabel:'ATEM'});
  assert.equal(opened,3,'already selected microphone must open only once');
  window.stopStageRecognition();
  assert.equal(stopped,3);
});


test('Windows YouTube output accepts the desktop cue, rejects other origins and honors the preview seek',()=>{
  const code=require('node:fs').readFileSync(__dirname+'/app/youtube-player/player.js','utf8');
  const parent={postMessage(){}};
  const calls=[];
  let receive, events;
  const iframe={clientWidth:1280,clientHeight:720,setAttribute(){}};
  const player={getIframe:()=>iframe,setVolume(){},mute(){},seekTo:t=>calls.push(t),playVideo:()=>calls.push('play'),getPlayerState:()=>-1};
  const window={addEventListener:(type,fn)=>{if(type==='message')receive=fn}};
  const document={getElementById:()=>({}),createElement:()=>({}),head:{append(){}},addEventListener(){}};
  require('node:vm').runInNewContext(code,{
    parent,window,document,URLSearchParams,location:{search:'?video=abcdefghijk&mode=output&cue=1',origin:'http://127.0.0.1:1234'},
    setTimeout(){},clearTimeout(){},YT:{Player:function(_,options){events=options.events;return player}},
    IntersectionObserver:class{constructor(fn){this.fn=fn}observe(){this.fn([{intersectionRatio:1}])}}
  });
  window.onYouTubeIframeAPIReady();
  const send=origin=>receive({source:parent,origin,data:{type:'mediaguy-youtube-cue',time:123.5,playing:true,index:0}});
  send('https://untrusted.invalid');
  events.onReady({target:player});
  assert.deepEqual(calls,[]);
  send('https://mg.localhost');
  assert.deepEqual(calls,[123.5,'play']);
  events.onAutoplayBlocked();
  events.onAutoplayBlocked();
  assert.deepEqual(calls,[123.5,'play',123.5,'play']);
});
