const { test }=require('node:test');
const assert=require('node:assert/strict');
test('profile relay preserves source dimensions and increases bitrate with resolution',async()=>{
    const {cameraEncoding,fitCameraFrame}=await import('./vite-core/src/components/cameraQuality.js');
    assert.equal(cameraEncoding(1920,1080,30).scaleResolutionDownBy,1);
    assert.ok(cameraEncoding(1920,1080,30).maxBitrate>=9000000);
    assert.ok(cameraEncoding(3840,2160,30).maxBitrate>cameraEncoding(1920,1080,30).maxBitrate);
    assert.deepEqual(fitCameraFrame(1920,1080,1920),{width:1920,height:1080});
    assert.deepEqual(fitCameraFrame(1080,1920,1280),{width:720,height:1280});
    assert.deepEqual(fitCameraFrame(640,480,1920),{width:640,height:480});
});
test('sender quality preserves source and requests resolution-first degradation',async()=>{
    const { tuneVideoSender }=await import('./vite-core/src/components/cameraQuality.js');
    let actual;
    await tuneVideoSender({track:{kind:'video',getSettings:()=>({width:1920,height:1080,frameRate:30})},getParameters:()=>({encodings:[{active:true}]}),setParameters:async parameters=>{actual=parameters;}},{width:1920,height:1080,fps:30});
    assert.equal(actual.degradationPreference,'maintain-resolution');
    assert.equal(actual.encodings[0].scaleResolutionDownBy,1);
    assert.equal(actual.encodings[0].active,true);
});
