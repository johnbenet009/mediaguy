export type SongPresentationIndex = number | 'end';
export type SongPresenterCue = 'last-slide-next' | 'song-ends-next' | 'finished';

export function getNextSongPresentationIndex(
  slideIndices: number[],
  currentIndex: SongPresentationIndex,
  direction: -1 | 1,
): SongPresentationIndex | null;
export function getSongPresenterCue(
  slideIndices: number[],
  currentIndex: SongPresentationIndex,
): SongPresenterCue | null;
