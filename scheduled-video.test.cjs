const assert = require('node:assert/strict');
const { test } = require('node:test');

test('scheduled video plays once and stops at its configured stop time', async () => {
  const { getScheduledVideoPosition } = await import('./vite-core/src/components/scheduledVideoLogic.js');
  const schedule = { startedAt: 1000, stopAt: null, repeatMode: 'once', segmentStartSeconds: 0, segmentEndSeconds: null };

  assert.equal(getScheduledVideoPosition(schedule, 4000, 20), 3);
  assert.equal(getScheduledVideoPosition(schedule, 21000, 20), null);
  assert.equal(getScheduledVideoPosition({ ...schedule, stopAt: 5000 }, 5000, 20), null);
});

test('scheduled video repeats the full duration or loops the configured segment after the first play', async () => {
  const { getScheduledVideoPosition } = await import('./vite-core/src/components/scheduledVideoLogic.js');

  assert.equal(getScheduledVideoPosition({ startedAt: 0, stopAt: null, repeatMode: 'repeat' }, 72000, 60), 12);
  assert.equal(getScheduledVideoPosition({
    startedAt: 0,
    stopAt: null,
    repeatMode: 'segment',
    segmentStartSeconds: 35,
    segmentEndSeconds: 50,
  }, 72000, 60), 47);
  assert.equal(getScheduledVideoPosition({
    startedAt: 0,
    stopAt: null,
    repeatMode: 'segment',
    segmentStartSeconds: 35,
    segmentEndSeconds: null,
  }, 72000, 60), 47);
});

test('scheduled segment validation rejects ranges outside the video duration', async () => {
  const { getScheduledVideoPosition } = await import('./vite-core/src/components/scheduledVideoLogic.js');

  assert.equal(getScheduledVideoPosition({
    startedAt: 0,
    stopAt: null,
    repeatMode: 'segment',
    segmentStartSeconds: 60,
    segmentEndSeconds: null,
  }, 70000, 60), null);
});
