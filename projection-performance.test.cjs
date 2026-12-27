const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createProjectionFrameCache } = require('./projection-frame-cache');

test('latest-frame cache coalesces reads, drops superseded frames, expires old frames', () => {
    let time = 1000;
    const cache = createProjectionFrameCache(() => time);
    assert.deepEqual(cache.read('cam', 0), { request: true, frame: null });
    assert.equal(cache.read('cam',0).request,false);
    assert.equal(cache.write('cam','data:image/jpeg;base64,AAAA'),true);
    assert.equal(cache.write('cam','data:image/jpeg;base64,BBBB'),true);
    const frame = cache.read('cam',0).frame;
    assert.equal(frame.src,'data:image/jpeg;base64,BBBB');
    assert.equal(cache.read('cam',frame.revision).frame,null);
    time += 501;
    assert.equal(cache.read('cam',frame.revision).request,true);
    time += 3001;
    assert.equal(cache.read('cam',0).frame,null);
    assert.equal(cache.write('cam','not an image'),false);
    assert.equal(cache.write('cam',null),true);
});

test('local relay prefers motion and respects capture and configured output limits', async () => {
    const {localRelayEncoding,tuneLocalVideoSender,nextRelayAdaptation}=await import('./vite-core/src/components/cameraQuality.js');
    const quality={width:1920,height:1080,fps:30};
    assert.equal(localRelayEncoding({width:1920,height:1080,frameRate:30},quality).scaleResolutionDownBy,1);
    assert.equal(localRelayEncoding({width:3840,height:2160,frameRate:60},quality).scaleResolutionDownBy,2);
    assert.equal(localRelayEncoding({width:3840,height:2160,frameRate:60},quality).maxFramerate,30);
    const capture={width:1920,height:1080,frameRate:30};
    let actual;
    await tuneLocalVideoSender({track:{kind:'video',getSettings:()=>capture},getParameters:()=>({encodings:[{}]}),setParameters:async value=>{actual=value;}},quality,1.25);
    assert.equal(actual.degradationPreference,'maintain-framerate');
    assert.equal(actual.encodings[0].scaleResolutionDownBy,1.25);
    let adaptive={scale:1,low:0,high:0};
    adaptive=nextRelayAdaptation(adaptive,8,30);
    assert.equal(adaptive.scale,1);
    adaptive=nextRelayAdaptation(adaptive,8,30);
    assert.equal(adaptive.scale,1.25);
    for(let i=0;i<8;i++) adaptive=nextRelayAdaptation(adaptive,29,30);
    assert.equal(adaptive.scale,1);
});

test('local receiver prefers an available H264 codec without removing alternative codecs', async () => {
    const {preferLocalVideoCodec}=await import('./vite-core/src/components/cameraQuality.js');
    const vp8={mimeType:'video/VP8'};
    const h264={mimeType:'video/H264',sdpFmtpLine:'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f'};
    let actual;
    preferLocalVideoCodec({setCodecPreferences:codecs=>{actual=codecs;}},{codecs:[vp8,h264]});
    assert.deepEqual(actual,[h264,vp8]);
});

test('Timer startup and every start path open the assigned output without replacing live Bible/Songs', () => {
    const app=fs.readFileSync('vite-core/src/App.tsx','utf8');
    assert.match(app,/useEffect\(\(\) => \{\s*void ensureTimerOutput\(true\)/);
    assert.doesNotMatch(app,/activeTabRef\.current === 'main'/);
    for(const name of ['startLiveTimer','startRemoteDuration','resumeLiveTimer','restartLiveTimer','startExtraTime','startProgram']){
        const start=app.indexOf('const '+name+' =');
        assert.ok(start>0);
        assert.match(app.slice(start,app.indexOf('\n  };',start)),/ensureTimerOutput\(\)/);
    }
    assert.match(app,/if \(output && \(output.status === 'live' \|\| output.status === 'opening'\)\) return/);
});

test('local fallback is demand-driven, asynchronously encoded and independent of remote state polling', () => {
    const mixer=fs.readFileSync('vite-core/src/components/RemoteCameraMixer.tsx','utf8');
    const output=fs.readFileSync('vite-core/src/remote/RemoteCameraVideo.tsx','utf8');
    const main=fs.readFileSync('main.js','utf8');
    assert.match(mixer,/canvas\.toBlob\(/);
    assert.match(mixer,/localFrameDemand\.current\.get\(programCameraStreamId\)/);
    assert.match(mixer,/if \(localNeeded\) window\.electronAPI\?\.writeLocalCameraFrame/);
    assert.match(output,/useLocalCameraFrame\(localSourceId, localCameraEnabled && !localStream\)/);
    assert.match(main,/if \(isOperator\(event\)\) projectionFrameCache\.write/);
    assert.ok(require('./package.json').build.files.includes('projection-frame-cache.js'));
});
