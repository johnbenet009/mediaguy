export function getVideoEndAction(loopMode, itemCount, activeIndex) {
    if (loopMode === 'one') return { type: 'restart' };
    if (loopMode === 'all' && itemCount > 1) {
        return { type: 'advance', nextIndex: (activeIndex + 1) % itemCount };
    }
    if (loopMode === 'all') return { type: 'restart' };
    return { type: 'stop' };
}
