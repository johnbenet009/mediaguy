const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
    captureTimerDisplayReplacement,
    consumeTimerDisplayReplacement,
} = require('./timer-display-replacement');

test('captures a Timer handoff only when Timer is already live', () => {
    assert.deepEqual(captureTimerDisplayReplacement(7, true), { displayId: 7 });
    assert.equal(captureTimerDisplayReplacement(7, false), null);
});

test('consumes a Timer handoff only for the display that was replaced', () => {
    const replacement = { displayId: 7 };

    assert.equal(consumeTimerDisplayReplacement(replacement, 7), replacement);
    assert.equal(consumeTimerDisplayReplacement(replacement, 8), null);
    assert.equal(consumeTimerDisplayReplacement(null, 7), null);
});
