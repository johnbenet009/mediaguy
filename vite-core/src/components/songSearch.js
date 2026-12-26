const normalize = value => String(value || '').toLocaleLowerCase();

const makeSnippet = (lyrics, terms) => {
  const text = String(lyrics || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';

  const normalized = normalize(text);
  const term = terms.find(item => normalized.includes(item));
  if (!term) return text.length > 110 ? `${text.slice(0, 107)}...` : text;

  const matchIndex = normalized.indexOf(term);
  let start = Math.max(0, matchIndex - 42);
  if (start > 0) {
    const wordBoundary = text.indexOf(' ', start);
    if (wordBoundary >= 0 && wordBoundary < matchIndex) start = wordBoundary + 1;
  }
  let end = Math.min(text.length, matchIndex + term.length + 55);
  if (end < text.length) {
    const wordBoundary = text.lastIndexOf(' ', end);
    if (wordBoundary > matchIndex + term.length) end = wordBoundary;
  }
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
};

export const searchSongs = (songs, query) => {
  const normalizedQuery = normalize(query).trim();
  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  if (!terms.length) {
    return [...songs]
      .sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0))
      .map(song => ({ song, matchField: 'none', highlight: '', excerpt: makeSnippet(song.lyrics, []) }));
  }

  return songs.flatMap(song => {
    const title = normalize(song.title);
    const lyrics = normalize(song.lyrics);
    const titlePhrase = title.includes(normalizedQuery);
    const lyricsPhrase = lyrics.includes(normalizedQuery);
    const titleTerms = terms.every(term => title.includes(term));
    const lyricsTerms = terms.every(term => lyrics.includes(term));
    const combinedTerms = terms.every(term => title.includes(term) || lyrics.includes(term));
    if (!titlePhrase && !lyricsPhrase && !titleTerms && !lyricsTerms && !combinedTerms) return [];

    const matchField = titlePhrase || titleTerms
      ? 'title'
      : lyricsPhrase || lyricsTerms
        ? 'lyrics'
        : 'both';
    const rank = titlePhrase ? 0 : titleTerms ? 1 : lyricsPhrase ? 2 : lyricsTerms ? 3 : 4;
    const highlight = titlePhrase || lyricsPhrase
      ? normalizedQuery
      : terms.find(term => (matchField === 'title' ? title : lyrics).includes(term)) || terms[0];

    return [{
      song,
      matchField,
      highlight,
      excerpt: makeSnippet(song.lyrics, terms),
      rank,
    }];
  }).sort((left, right) =>
    left.rank - right.rank ||
    (right.song.updatedAt || 0) - (left.song.updatedAt || 0),
  );
};
