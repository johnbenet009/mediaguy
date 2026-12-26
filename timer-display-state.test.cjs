const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    parseTimerDisplayValue,
    timerDisplayStateChanged,
} = require('./vite-core/src/components/timerDisplayState.js');

test('parses timer display state without throwing on malformed storage', () => {
    assert.deepEqual(parseTimerDisplayValue('{"minutes":4,"seconds":41}', null), {
        minutes: 4,
        seconds: 41,
    });
    assert.equal(parseTimerDisplayValue('{bad', null), null);
});

test('detects timer display changes from serialized state', () => {
    assert.equal(timerDisplayStateChanged({ minutes: 4, seconds: 41 }, '{"minutes":4,"seconds":41}'), false);
    assert.equal(timerDisplayStateChanged({ minutes: 4, seconds: 41 }, '{"minutes":4,"seconds":40}'), true);
    assert.equal(timerDisplayStateChanged({ minutes: 4, seconds: 41 }, null), false);
});
