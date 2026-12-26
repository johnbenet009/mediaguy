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

test('restores the assigned output even when the timer is idle', () => {
    const { shouldRestoreAssignedTimer } = require('./timer-display-replacement');
    assert.equal(shouldRestoreAssignedTimer(7, 7, {isRunning:true}), true);
    assert.equal(shouldRestoreAssignedTimer(7, 7, {isPaused:true}), true);
    assert.equal(shouldRestoreAssignedTimer(7, 8, {isRunning:true}), false);
    assert.equal(shouldRestoreAssignedTimer(7, 7, {isRunning:false,isPaused:false}), true);
    assert.equal(shouldRestoreAssignedTimer(null, null, {isRunning:true}), false);
});
