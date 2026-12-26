const assert = require('node:assert/strict');
const { test } = require('node:test');

test('song presentation advances from the last lyric to a virtual end slide and back', async () => {
  const { getNextSongPresentationIndex } = await import('./vite-core/src/components/songPresentation.js');
  const lyricSlides = [0, 2, 4];

  assert.equal(getNextSongPresentationIndex(lyricSlides, 2, 1), 4);
  assert.equal(getNextSongPresentationIndex(lyricSlides, 4, 1), 'end');
  assert.equal(getNextSongPresentationIndex(lyricSlides, 'end', -1), 4);
  assert.equal(getNextSongPresentationIndex(lyricSlides, 'end', 1), null);
  assert.equal(getNextSongPresentationIndex(lyricSlides, 0, -1), null);
});

test('song presenter cues identify the last lyric and the terminal blank slide', async () => {
  const { getSongPresenterCue } = await import('./vite-core/src/components/songPresentation.js');

  assert.equal(getSongPresenterCue([0, 2, 4], 2), 'last-slide-next');
  assert.equal(getSongPresenterCue([0, 2, 4], 4), 'song-ends-next');
  assert.equal(getSongPresenterCue([0, 2, 4], 'end'), 'finished');
  assert.equal(getSongPresenterCue([3], 3), 'song-ends-next');
  assert.equal(getSongPresenterCue([0, 2, 4], 1), null);
});
