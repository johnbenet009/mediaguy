function captureTimerDisplayReplacement(displayId, timerWasOpen) {
    return timerWasOpen ? { displayId } : null;
}

function consumeTimerDisplayReplacement(replacement, displayId) {
    return replacement && replacement.displayId === displayId ? replacement : null;
}

module.exports = {
    captureTimerDisplayReplacement,
    consumeTimerDisplayReplacement,
};
