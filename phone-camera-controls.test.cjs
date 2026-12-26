const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DEFAULT_PHONE_CONTROL, clampZoom, normalizePhoneControl, describePhoneTrack, applyPhoneZoom, cropForZoom } = require('./vite-core/src/remote/phoneCameraControls.js');

test('digital zoom is bounded and crops the center without re-encoding video', async () => {
    assert.equal(clampZoom(100), 3);
    assert.equal(clampZoom(-1), 1);
    assert.equal(clampZoom(1.26), 1.3);
    const control = describePhoneTrack({getSettings: () => ({facingMode: 'user'})}, 'environment');
    assert.equal(control.facing, 'user');
    assert.equal(control.mode, 'digital');
    const zoomed = await applyPhoneZoom({}, control, 2);
    assert.equal(zoomed.digitalZoom, 2);
    assert.deepEqual(cropForZoom(1920, 1080, 2), {x: 480, y: 270, width: 960, height: 540});
    assert.deepEqual(cropForZoom(1920, 1080, 1), {x: 0, y: 0, width: 1920, height: 1080});
});

test('supported native zoom keeps existing track constraints and avoids double zoom', async () => {
    let zoom = 1, constraints;
    const track = {
        getCapabilities: () => ({zoom:{min: 1, max: 5, step: 0.1}}),
        getSettings: () => ({zoom, facingMode: 'environment'}),
        getConstraints: () => ({width:{ideal:1920}, advanced:[{torch:true}]}),
        applyConstraints: async value => {constraints=value;zoom=value.advanced.at(-1).zoom;},
    };
    const control = describePhoneTrack(track, 'environment');
    const result = await applyPhoneZoom(track, control, 2.5);
    assert.equal(result.mode, 'native');
    assert.equal(result.zoom, 2.5);
    assert.equal(result.digitalZoom, 1);
    assert.deepEqual(constraints, {width:{ideal:1920}, advanced:[{torch:true},{zoom:2.5}]});
});

test('native zoom rejection or silently ignored zoom uses digital fallback', async () => {
    const control = {...DEFAULT_PHONE_CONTROL, mode: 'native', max: 5};
    for (const applyConstraints of [async () => {throw Error('not available');}, async () => {}]) {
        const result = await applyPhoneZoom({applyConstraints,getSettings:()=>({zoom:1})}, control, 2);
        assert.equal(result.mode,'digital');
        assert.equal(result.digitalZoom,2);
    }
});

test('untrusted or invalid control reports are normalized', () => {
    assert.equal(normalizePhoneControl({facing:'wrong',mode:'native'}), null);
    const report = normalizePhoneControl({...DEFAULT_PHONE_CONTROL, zoom: 100, digitalZoom: 100});
    assert.equal(report.zoom, 3);
    assert.equal(report.digitalZoom, 3);
});

test('lens selection survives normalization and digital zoom fallback', async () => {
    const control = normalizePhoneControl({...DEFAULT_PHONE_CONTROL, mode:'native', max:5, deviceId:'wide', devices:[{id:'wide',label:'Ultra wide'},{id:'rear',label:'Rear'},{id:null,label:'Invalid'}]});
    assert.deepEqual(control.devices,[{id:'wide',label:'Ultra wide'},{id:'rear',label:'Rear'}]);
    const result=await applyPhoneZoom({applyConstraints:async()=>{throw Error('unavailable');},getSettings:()=>({zoom:1})},control,2);
    assert.equal(result.deviceId,'wide');
    assert.deepEqual(result.devices,control.devices);
});
