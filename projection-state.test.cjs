const assert = require('node:assert/strict');
const { test } = require('node:test');

test('clearing a live projection removes both Bible and song content but preserves its settings', async () => {
  const { clearProjectionContent } = await import('./vite-core/src/components/projectionState.js');
  const cleared = clearProjectionContent({
    verses: [{ book_name: 'John', chapter: 3, verse: 16, text: 'Example verse' }],
    songTitle: 'Example song',
    songText: '<p>Example lyric</p>',
    songStyle: { fontSize: 44 },
    theme: 'dark',
    referenceOnly: true,
    description: 'Example',
  });

  assert.deepEqual(cleared.verses, []);
  assert.equal(cleared.songTitle, '');
  assert.equal(cleared.songText, '');
  assert.equal(cleared.referenceOnly, false);
  assert.equal(cleared.description, '');
  assert.deepEqual(cleared.songStyle, { fontSize: 44 });
  assert.equal(cleared.theme, 'dark');
});

test('a cleared projection stops navigation while a blank song end cue remains active', async () => {
  const { clearProjectionContent, hasProjectionContent } = await import('./vite-core/src/components/projectionState.js');
  const songEndCue = { verses: [], songTitle: 'Example song', songText: '' };

  assert.equal(hasProjectionContent(songEndCue), true);
  assert.equal(hasProjectionContent(clearProjectionContent(songEndCue)), false);
  assert.equal(hasProjectionContent(null), false);
});
