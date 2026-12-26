const assert = require('node:assert/strict');
const { test } = require('node:test');

test('detects explicit spoken next and previous verse or chapter commands', async () => {
  const { findBibleNavigationIntents } = await import('./vite-core/src/bibleNavigationIntent.js');
  const intents = findBibleNavigationIntents('Next verse. Go to the previous verse. Move on to the next chapter, then previous chapter.');

  assert.deepEqual(intents.map(({ direction, unit }) => ({ direction, unit })), [
    { direction: 1, unit: 'verse' },
    { direction: -1, unit: 'verse' },
    { direction: 1, unit: 'chapter' },
    { direction: -1, unit: 'chapter' },
  ]);
});

test('does not treat unrelated uses of next or chapter as navigation commands', async () => {
  const { findBibleNavigationIntents } = await import('./vite-core/src/bibleNavigationIntent.js');

  assert.deepEqual(findBibleNavigationIntents('Next time we will study the chapter.'), []);
});
