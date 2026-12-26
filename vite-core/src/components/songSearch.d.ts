export type SongSearchMatchField = 'none' | 'title' | 'lyrics' | 'both';

export interface SongSearchResult<T> {
  song: T;
  matchField: SongSearchMatchField;
  highlight: string;
  excerpt: string;
}

export function searchSongs<T extends { title: string; lyrics: string; updatedAt?: number }>(
  songs: T[],
  query: string,
): Array<SongSearchResult<T>>;
