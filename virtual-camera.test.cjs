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
