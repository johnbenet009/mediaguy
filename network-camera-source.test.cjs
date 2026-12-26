const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    parseNetworkCameraUrl,
    getNetworkCameraMode,
} = require('./vite-core/src/components/networkCameraSource.js');

test('accepts HTTP and HTTPS network camera URLs only', () => {
    assert.equal(parseNetworkCameraUrl('http://192.168.1.20/video.mjpg')?.hostname, '192.168.1.20');
    assert.equal(parseNetworkCameraUrl('https://camera.local/live')?.protocol, 'https:');
    assert.equal(parseNetworkCameraUrl('rtsp://camera.local/live'), null);
});

test('detects MJPEG, browser-page, and direct-video stream modes', () => {
    assert.equal(getNetworkCameraMode('http://camera.local/action=stream'), 'mjpeg');
    assert.equal(getNetworkCameraMode('http://camera.local/viewer.html'), 'iframe');
    assert.equal(getNetworkCameraMode('http://camera.local/live'), 'video');
    assert.equal(getNetworkCameraMode('http://camera.local/live', 'iframe'), 'iframe');
});
