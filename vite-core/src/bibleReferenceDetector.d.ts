export type BibleReferenceIndex = Record<string, number[]>;

export type BibleReferenceContext = {
  book: string;
  chapter: number;
};

export type BibleReferenceMatch = {
  book: string;
  chapter: number;
  verse: number;
  label: string;
  startIndex: number;
  endIndex: number;
};

export type BibleVerseRecord = {
  book: number;
  book_name: string;
  chapter: number;
  verse: number;
  text: string;
};

export function findAllBibleReferences(
  text: string,
  referenceIndex: BibleReferenceIndex,
  context?: BibleReferenceContext,
): BibleReferenceMatch[];

export function buildBibleReferenceIndex(verses: BibleVerseRecord[]): BibleReferenceIndex;
