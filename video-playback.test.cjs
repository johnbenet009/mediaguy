const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getVideoEndAction } = require('./vite-core/src/components/videoPlayback.js');

test('video playback restarts a single clip for repeat-one', () => {
    assert.deepEqual(getVideoEndAction('one', 1, 0), { type: 'restart' });
});

test('video playback advances playlists and restarts a single clip for repeat-all', () => {
    assert.deepEqual(getVideoEndAction('all', 3, 2), { type: 'advance', nextIndex: 0 });
    assert.deepEqual(getVideoEndAction('all', 1, 0), { type: 'restart' });
});

test('video playback stops when repeat is disabled', () => {
    assert.deepEqual(getVideoEndAction('none', 3, 0), { type: 'stop' });
});
