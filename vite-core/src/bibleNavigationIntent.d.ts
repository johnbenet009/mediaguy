export interface BibleNavigationIntent {
  direction: -1 | 1;
  unit: 'verse' | 'chapter';
  startIndex: number;
  endIndex: number;
}

export function findBibleNavigationIntents(text: string): BibleNavigationIntent[];
