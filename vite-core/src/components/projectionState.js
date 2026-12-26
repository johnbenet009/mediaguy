export const PROJECTION_CLEAR_SIGNAL_KEY = 'bibleProjectionClearSignal';

export const hasProjectionContent = projection => Boolean(projection && (
  (Array.isArray(projection.verses) && projection.verses.length > 0) ||
  projection.referenceOnly === true ||
  (typeof projection.songTitle === 'string' && projection.songTitle.trim()) ||
  (typeof projection.songText === 'string' && projection.songText.trim()) ||
  (typeof projection.description === 'string' && projection.description.trim())
));

export const clearProjectionContent = projection => ({
  ...projection,
  verses: [],
  songTitle: '',
  songText: '',
  referenceOnly: false,
  description: '',
});
