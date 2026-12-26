const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');

const createLocalStorageStub = (overrides = {}) => {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
    _store: store,
    ...overrides,
  };
};

let originalLocalStorage;

beforeEach(() => {
  originalLocalStorage = globalThis.localStorage;
});

afterEach(() => {
  if (originalLocalStorage === undefined) {
    delete globalThis.localStorage;
  } else {
    globalThis.localStorage = originalLocalStorage;
  }
});

test('parseStoredValue returns parsed JSON for valid values', async () => {
  globalThis.localStorage = createLocalStorageStub();
  const { parseStoredValue } = await import('./vite-core/src/components/storageRecovery.js');

  assert.deepEqual(parseStoredValue('settings', '{"a":1,"b":[2]}', { a: 0 }), { a: 1, b: [2] });
  assert.equal(parseStoredValue('count', '42', 0), 42);
  assert.equal(parseStoredValue('flag', 'true', false), true);
  assert.equal(parseStoredValue('name', '"hello"', ''), 'hello');
  assert.equal(parseStoredValue('nil', 'null', 'fallback'), null);
});

test('parseStoredValue backs up malformed JSON and returns fallback', async () => {
  const stub = createLocalStorageStub();
  globalThis.localStorage = stub;
  const { parseStoredValue } = await import('./vite-core/src/components/storageRecovery.js');

  const raw = '{not valid json';
  const result = parseStoredValue('projection', raw, { empty: true }, 1700000000000);

  assert.deepEqual(result, { empty: true });
  assert.equal(stub.getItem('mediaguy.corrupt.projection.1700000000000'), raw);
});

test('parseStoredValue returns fallback when raw is missing or non-string', async () => {
  const stub = createLocalStorageStub();
  globalThis.localStorage = stub;
  const { parseStoredValue } = await import('./vite-core/src/components/storageRecovery.js');

  assert.deepEqual(parseStoredValue('missing', null, { d: 1 }), { d: 1 });
  assert.deepEqual(parseStoredValue('missing2', undefined, [1]), [1]);

  // non-string raw is treated as corrupt: backed up and fallback returned
  const obj = { bad: true };
  const result = parseStoredValue('obj', obj, 'fallback', 123);
  assert.equal(result, 'fallback');
  assert.equal(stub.getItem('mediaguy.corrupt.obj.123'), String(obj));
});

test('parseStoredValue still returns fallback when storage backup hits quota/failure', async () => {
  const throwing = createLocalStorageStub({
    setItem() {
      throw new Error('QuotaExceededError');
    },
  });
  globalThis.localStorage = throwing;
  const { parseStoredValue, backUpCorruptValue } = await import('./vite-core/src/components/storageRecovery.js');

  // backup itself reports failure but must not throw
  assert.equal(backUpCorruptValue('k', '{bad', 999), false);

  const result = parseStoredValue('broken', '{bad json', { safe: true }, 999);
  assert.deepEqual(result, { safe: true });
});

test('backUpCorruptValue is a no-op when localStorage is unavailable', async () => {
  delete globalThis.localStorage;
  const { backUpCorruptValue } = await import('./vite-core/src/components/storageRecovery.js');

  assert.doesNotThrow(() => backUpCorruptValue('k', 'raw', 1));
  assert.equal(backUpCorruptValue('k', 'raw', 1), false);
});
