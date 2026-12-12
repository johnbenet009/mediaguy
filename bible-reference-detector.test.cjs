const assert = require('node:assert/strict');
const test = require('node:test');

const referenceIndex = {
  John: [51, 25, 36, 54, 47],
  '1 Corinthians': [...Array(12).fill(31), 13],
  '2 Timothy': [26, 26, 25, 22],
};

test('finds full names, spoken ordinals, aliases, and ranges including at offset zero', async () => {
  const { findAllBibleReferences } = await import('./vite-core/src/bibleReferenceDetector.js');
  const found = findAllBibleReferences('First Corinthians 13:4-7; Jn 3 verse 16; 2nd Tim 3:16', referenceIndex);

  assert.deepEqual(found.map(({ book, chapter, verse, label }) => ({ book, chapter, verse, label })), [
    { book: '1 Corinthians', chapter: 13, verse: 4, label: '1 Corinthians 13:4-7' },
    { book: 'John', chapter: 3, verse: 16, label: 'John 3:16' },
    { book: '2 Timothy', chapter: 3, verse: 16, label: '2 Timothy 3:16' },
  ]);
  assert.equal(found[0].startIndex, 0);
});

test('rejects references outside the KJV chapter and verse bounds', async () => {
  const { findAllBibleReferences } = await import('./vite-core/src/bibleReferenceDetector.js');
  const found = findAllBibleReferences('John 5:1; John 4:55; 1 Corinthians 14:1; 2 Timothy 99:1', referenceIndex);

  assert.deepEqual(found.map(reference => reference.label), ['John 5:1']);
});

test('returns every valid reference in transcript order', async () => {
  const { findAllBibleReferences } = await import('./vite-core/src/bibleReferenceDetector.js');
  const found = findAllBibleReferences('Read John 3:16, then John chapter 4 verse 2.', referenceIndex);

  assert.deepEqual(found.map(reference => reference.label), ['John 3:16', 'John 4:2']);
});

test('handles spoken numbers, range connectors, chapter-of-book, and contextual references', async () => {
  const { findAllBibleReferences } = await import('./vite-core/src/bibleReferenceDetector.js');
  const found = findAllBibleReferences(
    'John chapter three verse sixteen through eighteen; verse nineteen; chapter four; 3 chapters of John; John 3.16',
    referenceIndex,
    { book: 'John', chapter: 3 },
  );

  assert.deepEqual(found.map(reference => reference.label), [
    'John 3:16-18',
    'John 3:19',
    'John 4:1',
    'John 3:1',
    'John 3:16',
  ]);
});

test('does not emit a chapter-only reference when verse context follows', async () => {
  const { findAllBibleReferences } = await import('./vite-core/src/bibleReferenceDetector.js');
  const found = findAllBibleReferences(
    'Chapter four verse sixteen',
    referenceIndex,
    { book: 'John', chapter: 3 },
  );

  assert.deepEqual(found.map(reference => reference.label), ['John 4:16']);
});
