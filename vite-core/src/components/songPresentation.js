export const getNextSongPresentationIndex = (slideIndices, currentIndex, direction) => {
  const sequence = [...slideIndices, 'end'];
  const currentPosition = sequence.indexOf(currentIndex);
  const nextPosition = currentPosition + direction;
  if (currentPosition < 0 || nextPosition < 0 || nextPosition >= sequence.length) return null;
  return sequence[nextPosition];
};

export const getSongPresenterCue = (slideIndices, currentIndex) => {
  if (currentIndex === 'end') return 'finished';
  const position = slideIndices.indexOf(currentIndex);
  if (position < 0) return null;
  if (slideIndices.length > 1 && position === slideIndices.length - 2) return 'last-slide-next';
  if (position === slideIndices.length - 1) return 'song-ends-next';
  return null;
};
