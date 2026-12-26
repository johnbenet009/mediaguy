const {test}=require('node:test');
const assert=require('node:assert/strict');
test('news ticker clamps settings, accepts managed capture and rejects unsafe image URLs',async()=>{
    const {normalizeTicker,hasTickerContent}=await import('./vite-core/src/components/newsTickerState.js');
    const value=normalizeTicker({enabled:true,title:'Sunday Service',speed:9999,opacity:-1,foreground:'javascript:bad',image:'https://example.test/image',position:'side'});
    assert.equal(value.speed,240);assert.equal(value.opacity,0);assert.equal(value.foreground,'#ffffff');assert.equal(value.position,'bottom');assert.equal(value.image,'');assert.ok(hasTickerContent(value));
    assert.equal(normalizeTicker({image:'mediaguy-media://source/12345678-1234-1234-1234-123456789abc.jpg'}).image,'mediaguy-media://source/12345678-1234-1234-1234-123456789abc.jpg');
    assert.equal(hasTickerContent(normalizeTicker(null)),false);
});
test('voice fallback encodes 48kHz to 16kHz bounded packets and decodes intelligible samples',async()=>{
    const {createVoiceEncoder,decodeVoicePacket,encodeVoiceSample,decodeVoiceSample}=await import('./vite-core/src/remote/voiceRelay.js');
    const packets=[];
    const encoder=createVoiceEncoder(48000,packet=>packets.push(packet));
    encoder(new Float32Array(4800).fill(.25));
    assert.equal(packets.length,1);assert.equal(packets[0].length,2136);
    const samples=decodeVoicePacket(packets[0]);assert.equal(samples.length,1600);
    assert.ok(Math.abs(samples[0]-.25)<.02);
    assert.ok(Math.abs(decodeVoiceSample(encodeVoiceSample(-.5))+.5)<.03);
    assert.throws(()=>decodeVoicePacket('YQ=='));
});
