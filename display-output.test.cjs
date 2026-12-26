const assert = require('node:assert/strict');
const { test } = require('node:test');

test('applyDisplayOutput adds an output and bumps revision/updatedAt without mutating input', async () => {
  const { applyDisplayOutput } = await import('./vite-core/src/components/displayOutput.js');
  const original = {
    revision: 2,
    outputs: {
      '1': { kind: 'timer', status: 'live', displayId: 1, label: 'Main' },
    },
    lastError: null,
    updatedAt: 100,
  };
  const originalSnapshot = structuredClone(original);

  const next = applyDisplayOutput(original, 2, { kind: 'bible', status: 'opening', label: 'Stage' }, 200);

  assert.deepEqual(original, originalSnapshot);
  assert.notEqual(next, original);
  assert.notEqual(next.outputs, original.outputs);
  assert.notEqual(next.outputs['1'], original.outputs['1']);
  assert.deepEqual(next.outputs['1'], { kind: 'timer', status: 'live', displayId: 1, label: 'Main' });
  assert.deepEqual(next.outputs['2'], { kind: 'bible', status: 'opening', displayId: 2, label: 'Stage' });
  assert.equal(next.revision, 3);
  assert.equal(next.updatedAt, 200);
  assert.equal(next.lastError, null);
});

test('applyDisplayOutput updates an existing output and preserves other outputs', async () => {
  const { applyDisplayOutput } = await import('./vite-core/src/components/displayOutput.js');
  const original = {
    revision: 0,
    outputs: {
      '7': { kind: 'timer', status: 'opening', displayId: 7, label: 'Timer' },
      '9': { kind: 'bible', status: 'live', displayId: 9, label: 'Bible' },
    },
    lastError: 'old',
    updatedAt: 0,
  };

  const next = applyDisplayOutput(original, 7, { status: 'live', message: null }, 555);

  assert.equal(next.revision, 1);
  assert.equal(next.updatedAt, 555);
  assert.deepEqual(next.outputs['7'], { kind: 'timer', status: 'live', displayId: 7, label: 'Timer', message: null });
  assert.deepEqual(next.outputs['9'], { kind: 'bible', status: 'live', displayId: 9, label: 'Bible' });
  // original untouched
  assert.equal(original.outputs['7'].status, 'opening');
  assert.equal(original.lastError, 'old');
});

test('removeDisplayOutput removes an output without mutating input', async () => {
  const { removeDisplayOutput } = await import('./vite-core/src/components/displayOutput.js');
  const original = {
    revision: 5,
    outputs: {
      '1': { kind: 'timer', status: 'live', displayId: 1 },
      '2': { kind: 'bible', status: 'live', displayId: 2 },
    },
    lastError: null,
    updatedAt: 10,
  };
  const snapshot = structuredClone(original);

  const next = removeDisplayOutput(original, 1, 999);

  assert.deepEqual(original, snapshot);
  assert.deepEqual(Object.keys(next.outputs).sort(), ['2']);
  assert.deepEqual(next.outputs['2'], { kind: 'bible', status: 'live', displayId: 2 });
  assert.equal(next.revision, 6);
  assert.equal(next.updatedAt, 999);
});

test('removeDisplayOutput still bumps revision when key missing and handles null state', async () => {
  const { removeDisplayOutput } = await import('./vite-core/src/components/displayOutput.js');

  const next = removeDisplayOutput(null, 42, 77);
  assert.deepEqual(next, { revision: 1, outputs: {}, lastError: null, updatedAt: 77 });

  const state = { revision: 1, outputs: {}, lastError: 'err', updatedAt: 1 };
  const next2 = removeDisplayOutput(state, 'missing', 88);
  assert.equal(next2.revision, 2);
  assert.equal(next2.updatedAt, 88);
  assert.deepEqual(next2.outputs, {});
  assert.equal(next2.lastError, 'err');
  // did not mutate
  assert.deepEqual(state.outputs, {});
});

test('applyDisplayOutput handles null/undefined state as a fresh base', async () => {
  const { applyDisplayOutput } = await import('./vite-core/src/components/displayOutput.js');

  const next = applyDisplayOutput(undefined, 3, { kind: 'song', status: 'opening' }, 1234);
  assert.equal(next.revision, 1);
  assert.equal(next.updatedAt, 1234);
  assert.equal(next.lastError, null);
  assert.deepEqual(next.outputs['3'], { kind: 'song', status: 'opening', displayId: 3 });
});
