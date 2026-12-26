export type VideoEndAction =
    | { type: 'restart' }
    | { type: 'advance'; nextIndex: number }
    | { type: 'stop' };

export function getVideoEndAction(
    loopMode: 'none' | 'one' | 'all',
    itemCount: number,
    activeIndex: number,
): VideoEndAction;
