function captureTimerDisplayReplacement(displayId, timerWasOpen) {
    return timerWasOpen ? { displayId } : null;
}

function consumeTimerDisplayReplacement(replacement, displayId) {
    return replacement && replacement.displayId === displayId ? replacement : null;
}

function shouldRestoreAssignedTimer(displayId, timerDisplayId, timer) {
    return displayId !== null && displayId !== undefined && displayId === timerDisplayId;
}
module.exports = {
    shouldRestoreAssignedTimer,
    captureTimerDisplayReplacement,
    consumeTimerDisplayReplacement,
};
