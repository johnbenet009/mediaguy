const assert = require('node:assert/strict');
const { test } = require('node:test');

test('distinguishes recent speech, active-mic stalls, and quiet microphones', async () => {
  const { getSpeechHealth } = await import('./vite-core/src/speechRecognitionHealth.js');

  assert.equal(getSpeechHealth(-20, 9000, 10000), 'receiving');
  assert.equal(getSpeechHealth(-20, 0, 16000), 'stalled');
  assert.equal(getSpeechHealth(-55, 0, 16000), 'waiting');
});

test('automatically restarts stalled recognition no more than once per cooldown', async () => {
  const { getSpeechHealth, shouldAutoRestartSpeech } = await import('./vite-core/src/speechRecognitionHealth.js');
  const health = getSpeechHealth(-20, 0, 20000);

  assert.equal(shouldAutoRestartSpeech(health, 0, 20000), true);
  assert.equal(shouldAutoRestartSpeech(health, 20000, 79999), false);
  assert.equal(shouldAutoRestartSpeech(health, 20000, 80000), true);
  assert.equal(shouldAutoRestartSpeech('waiting', 0, 20000), false);
});
