const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildFramePacket } = require('./virtual-camera');

test('buildFramePacket writes the native frame header and BGRA payload', () => {
    const frame = Buffer.alloc(2 * 2 * 4);
    const [header, payload] = buildFramePacket(frame, 2, 2);

    assert.equal(header.readUInt32LE(0), 0x4D474659);
    assert.equal(header.readUInt32LE(4), 2);
    assert.equal(header.readUInt32LE(8), 2);
    assert.equal(header.readUInt32LE(12), 16);
    assert.equal(payload, frame);
});

test('buildFramePacket rejects invalid frame sizes', () => {
    assert.throws(() => buildFramePacket(Buffer.alloc(3), 2, 2), /Invalid virtual camera frame size/);
});

test('standard release excludes the unverified native virtual-camera helper and cannot launch it', async () => {
    const fs = require('node:fs');
    const { createVirtualCameraController } = require('./virtual-camera');
    const controller = createVirtualCameraController({ helperPath: 'must-not-execute' });
    assert.deepEqual(controller.status(), { ok: true, running: false, available: false });
    assert.equal((await controller.start()).ok, false);
    assert.equal(controller.stop().running, false);
    const files = require('./package.json').build.files;
    assert.ok(files.includes('!public/virtual-camera/**'));
    const nsis = fs.readFileSync('virtual-camera.nsh', 'utf8');
    assert.doesNotMatch(nsis, /WriteReg(?:Str|ExpandStr)/);
    assert.match(nsis, /DeleteRegKey HKLM/);
});
