export function parseTimerDisplayValue(raw, fallback) {
    if (typeof raw !== 'string' || !raw) return fallback;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

export function timerDisplayStateChanged(previous, raw) {
    if (typeof raw !== 'string' || !raw) return false;
    try {
        return JSON.stringify(previous) !== raw;
    } catch {
        return false;
    }
}
