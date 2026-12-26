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
