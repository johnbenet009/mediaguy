const assert = require('node:assert/strict');
const { test } = require('node:test');

test('song search ranks title matches before lyric matches and retains matching lyric context', async () => {
  const { searchSongs } = await import('./vite-core/src/components/songSearch.js');
  const songs = [
    { id: 'lyrics', title: 'A hymn', lyrics: 'A long opening stanza before come to the river and sing.', updatedAt: 30 },
    { id: 'title', title: 'Come to the River', lyrics: 'A different opening.', updatedAt: 10 },
    { id: 'missing', title: 'Another hymn', lyrics: 'Nothing relevant here.', updatedAt: 100 },
  ];

  const results = searchSongs(songs, 'come to');

  assert.deepEqual(results.map(result => result.song.id), ['title', 'lyrics']);
  assert.equal(results[0].matchField, 'title');
  assert.equal(results[1].matchField, 'lyrics');
  assert.match(results[1].excerpt, /come to the river/i);
});

test('song search is case-insensitive, matches all query words across title and lyrics, and orders recent ties first', async () => {
  const { searchSongs } = await import('./vite-core/src/components/songSearch.js');
  const results = searchSongs([
    { id: 'older', title: 'Come to Sing', lyrics: 'A song of hope.', updatedAt: 1 },
    { id: 'newer', title: 'Come to Sing', lyrics: 'A song of hope.', updatedAt: 2 },
    { id: 'split', title: 'Come Again', lyrics: 'To the river.', updatedAt: 9 },
    { id: 'partial', title: 'Come Again', lyrics: 'No river here.', updatedAt: 20 },
  ], 'COME to');

  assert.deepEqual(results.map(result => result.song.id), ['newer', 'older', 'split']);
  assert.equal(results[2].matchField, 'both');
});
