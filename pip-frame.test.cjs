const assert = require('node:assert/strict');
const { test } = require('node:test');

test('PiP camera frame lookup accepts the published remote key and prefers the namespaced key', async () => {
  const { getPipCameraFrame } = await import('./vite-core/src/remote/pipFrame.js');

  assert.equal(getPipCameraFrame({ cameraA: 'published-frame' }, 'remote', 'cameraA'), 'published-frame');
  assert.equal(getPipCameraFrame({ cameraA: 'published-frame', 'remote:cameraA': 'namespaced-frame' }, 'remote', 'cameraA'), 'namespaced-frame');
});

test('PiP camera frame lookup reads the device namespace and ignores non-camera sources', async () => {
  const { getPipCameraFrame } = await import('./vite-core/src/remote/pipFrame.js');

  assert.equal(getPipCameraFrame({ 'device:deviceA': 'device-frame' }, 'device', undefined, 'deviceA'), 'device-frame');
  assert.equal(getPipCameraFrame({ 'device:deviceA': 'device-frame' }, 'color', undefined, 'deviceA'), '');
});

test('small PiP monitor uses a full-size aspect-preserving player viewport', async () => {
  const { pipPlayerViewport } = await import('./vite-core/src/components/pipYouTubePlayback.js');
  for (const [width,height] of [[145,82],[145,240],[240,145],[520,292],[200,200]]) {
    const viewport=pipPlayerViewport(width,height);
    assert.ok(viewport.width>=200&&viewport.height>=200);
    assert.ok(Math.abs(viewport.width*viewport.scale-width)<0.001);
    assert.ok(Math.abs(viewport.height*viewport.scale-height)<0.001);
    assert.ok(viewport.scale<=1);
  }
  assert.equal(pipPlayerViewport(0,82),null);
  assert.equal(pipPlayerViewport(145,0),null);
});

test('taking a YouTube PiP live transfers the draft cue and preserves a running cue during layout changes', async () => {
  const { selectPipCue, updatePipCue } = await import('./vite-core/src/components/pipYouTubePlayback.js');
  const url='https://www.youtube.com/watch?v=AbCd_123-Xy';
  const status={ready:true,time:36.5,duration:120,index:2,state:1,muted:true};
  const cue=selectPipCue('media1',url,null,status,10000);
  assert.deepEqual(cue,{sourceId:'media1',url,time:36.5,duration:120,index:2,playing:true,at:10000});
  assert.equal(selectPipCue('media1',url,cue,{...status,time:0},11000),cue);
  assert.equal(selectPipCue('media2',url,cue,null,11000).time,0);
  assert.equal(updatePipCue(cue,'media1',url,{...status,time:37.5},11000),cue);
  const paused=updatePipCue(cue,'media1',url,{...status,state:2,time:37.5},11000);
  assert.equal(paused.playing,false);
  assert.equal(paused.time,37.5);
  const next=updatePipCue(paused,'media1',url,{...status,time:12,index:3},12000);
  assert.equal(next.index,3);
  assert.equal(next.playing,true);
  assert.equal(updatePipCue(next,'media1',url,{...status,ready:false},13000),next);
  assert.equal(updatePipCue(next,'media1',url,{...status,state:3},13000),next);
});

test('YouTube PiP draft, live mixer and remote output mount a playback component rather than a thumbnail', () => {
  const fs=require('node:fs');
  const path=require('node:path');
  const mixer=fs.readFileSync(path.join(__dirname,'vite-core/src/components/RemoteCameraMixer.tsx'),'utf8');
  const output=fs.readFileSync(path.join(__dirname,'vite-core/src/remote/RemoteCameraVideo.tsx'),'utf8');
  const draftRenderer=mixer.slice(mixer.indexOf('const renderDraftPip ='),mixer.indexOf('  return (',mixer.indexOf('const renderDraftPip =')));
  const outputRenderer=output.slice(output.indexOf('const renderPipFeed ='),output.indexOf('if (!enabled) return null;'));
  assert.match(draftRenderer,/<YouTubePipPlayer/);
  assert.doesNotMatch(draftRenderer,/youtubeMode="thumbnail"/);
  assert.match(mixer,/renderDraftPip\(source,true\)/);
  assert.match(outputRenderer,/<YouTubePipPlayer[^>]*mode="output" muted/);
  assert.doesNotMatch(outputRenderer,/youtubeMode="thumbnail"/);
});
