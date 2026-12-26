export type BibleVerseRecord = { book: number; book_name: string; chapter: number; verse: number; text: string };
export type BibleTranslationInfo = { id: string; name: string };
export type StoredBibleTranslation = BibleTranslationInfo & { verses: BibleVerseRecord[] };

export type BibleBookInfo = { id: number; name: string };
type BibleTranslationMetadata = BibleTranslationInfo;

export const CANONICAL_BIBLE_BOOKS: BibleBookInfo[] = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
  'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings',
  '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther', 'Job',
  'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah',
  'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
  'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai',
  'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans',
  '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians',
  'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
  '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
  '1 John', '2 John', '3 John', 'Jude', 'Revelation',
].map((name, index) => ({ id: index + 1, name }));

export const BUNDLED_BIBLE_TRANSLATIONS: BibleTranslationInfo[] = [
  { id: 'KJV', name: 'KJV' },
  { id: 'ESV', name: 'ESV' },
  { id: 'NASB', name: 'NASB' },
  { id: 'NIV', name: 'NIV' },
  { id: 'NKJV', name: 'NKJV' },
  { id: 'NLT', name: 'NLT' },
];

export const isBundledBibleTranslation = (id: string) => BUNDLED_BIBLE_TRANSLATIONS.some(translation => translation.id === id);

const DATABASE_NAME = 'mediaguy-bible-translations';
const DATABASE_VERSION = 1;
const METADATA_STORE = 'metadata';
const VERSES_STORE = 'translations';

const openDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains(METADATA_STORE)) database.createObjectStore(METADATA_STORE, { keyPath: 'id' });
    if (!database.objectStoreNames.contains(VERSES_STORE)) database.createObjectStore(VERSES_STORE, { keyPath: 'id' });
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Could not open the Bible translation library.'));
  request.onblocked = () => reject(new Error('The Bible translation library is busy in another window.'));
});

const normalizeBookName = (name: string) => {
  const normalized = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  if (normalized === 'psalm') return 'psalms';
  if (normalized === 'songofsongs' || normalized === 'canticles') return 'songofsolomon';
  return normalized;
};

export const parseBibleTranslationJson = (value: unknown, books: BibleBookInfo[]): BibleVerseRecord[] => {
  const booksByName = new Map(books.map(book => [normalizeBookName(book.name), book]));
  const booksById = new Map(books.map(book => [book.id, book]));
  const verses: BibleVerseRecord[] = [];
  const seen = new Set<string>();

  const addVerse = (book: BibleBookInfo | undefined, chapter: unknown, verse: unknown, text: unknown) => {
    const chapterNumber = Number(chapter);
    const verseNumber = Number(verse);
    if (!book || !Number.isInteger(chapterNumber) || chapterNumber < 1 || !Number.isInteger(verseNumber) || verseNumber < 1 || typeof text !== 'string') {
      throw new Error('The JSON contains an invalid book, chapter, verse, or verse text.');
    }
    const key = `${book.id}:${chapterNumber}:${verseNumber}`;
    if (seen.has(key)) throw new Error(`The JSON contains a duplicate verse in ${book.name} ${chapterNumber}:${verseNumber}.`);
    seen.add(key);
    verses.push({ book: book.id, book_name: book.name, chapter: chapterNumber, verse: verseNumber, text });
  };

  const records = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { verses?: unknown }).verses)
      ? (value as { verses: unknown[] }).verses
      : null;

  if (records) {
    for (const record of records) {
      if (!record || typeof record !== 'object') throw new Error('The JSON contains an invalid verse record.');
      const item = record as { book?: unknown; book_name?: unknown; chapter?: unknown; verse?: unknown; text?: unknown };
      const book = typeof item.book_name === 'string'
        ? booksByName.get(normalizeBookName(item.book_name))
        : booksById.get(Number(item.book));
      addVerse(book, item.chapter, item.verse, item.text);
    }
  } else if (value && typeof value === 'object') {
    let recognizedBookCount = 0;
    for (const [sourceBookName, chapters] of Object.entries(value)) {
      const book = booksByName.get(normalizeBookName(sourceBookName));
      if (!book) continue;
      recognizedBookCount += 1;
      if (!chapters || typeof chapters !== 'object' || Array.isArray(chapters)) {
        throw new Error(`The JSON data for ${book.name} is not organized by chapter.`);
      }
      for (const [chapter, chapterVerses] of Object.entries(chapters)) {
        if (!chapterVerses || typeof chapterVerses !== 'object' || Array.isArray(chapterVerses)) {
          throw new Error(`The JSON data for ${book.name} ${chapter} is not organized by verse.`);
        }
        for (const [verse, text] of Object.entries(chapterVerses)) addVerse(book, chapter, verse, text);
      }
    }
    if (recognizedBookCount === 0) throw new Error('No recognized Bible books were found in this JSON file.');
  } else {
    throw new Error('Choose a Bible JSON file containing verse records or book/chapter/verse data.');
  }

  if (verses.length === 0) throw new Error('No verse records were found in this JSON file.');
  return verses.sort((left, right) => left.book - right.book || left.chapter - right.chapter || left.verse - right.verse);
};

export const loadBundledBibleTranslation = async (
  id: string,
  books: BibleBookInfo[],
): Promise<StoredBibleTranslation> => {
  const cached = await window.electronAPI?.bibleStoreRead?.(id).catch(() => null);
  if (cached?.verses.length) return cached;
  if (!isBundledBibleTranslation(id)) throw new Error(`${id} is not a bundled Bible translation.`);

  const paths = id === 'KJV'
    ? ['kjv.json', 'vite-core/public/kjv.json']
    : [`bible-translations/${id}.json`, `vite-core/public/bible-translations/${id}.json`];
  let lastError: unknown = null;

  for (const path of paths) {
    try {
      const response = await fetch(path);
      if (!response.ok) {
        lastError = new Error(`Could not load ${id} data from ${path} (HTTP ${response.status}).`);
        continue;
      }
      const verses = parseBibleTranslationJson(await response.json(), books);
      if (verses.length > 0) {
        const translation = { id, name: id, verses };
        void window.electronAPI?.bibleStoreSave?.(translation, true).catch(() => undefined);
        return translation;
      }
      lastError = new Error(`No ${id} verses were found in ${path}.`);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Could not load the bundled ${id} Bible.`);
};

const loadLegacyCatalog = async (): Promise<BibleTranslationMetadata[]> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(METADATA_STORE, 'readonly').objectStore(METADATA_STORE).getAll();
      request.onsuccess = () => resolve(request.result as BibleTranslationMetadata[]);
      request.onerror = () => reject(request.error || new Error('Could not read the Bible translation list.'));
    });
  } finally {
    database.close();
  }
};

const loadLegacyTranslation = async (id: string): Promise<StoredBibleTranslation | null> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(VERSES_STORE, 'readonly').objectStore(VERSES_STORE).get(id);
      request.onsuccess = () => resolve((request.result as StoredBibleTranslation | undefined) || null);
      request.onerror = () => reject(request.error || new Error('Could not load the selected Bible translation.'));
    });
  } finally {
    database.close();
  }
};

const saveLegacyTranslation = async (translation: StoredBibleTranslation): Promise<void> => {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([METADATA_STORE, VERSES_STORE], 'readwrite');
      transaction.objectStore(METADATA_STORE).put({ id: translation.id, name: translation.name });
      transaction.objectStore(VERSES_STORE).put(translation);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('Could not save this Bible translation.'));
      transaction.onabort = () => reject(transaction.error || new Error('Saving this Bible translation was cancelled.'));
    });
  } finally {
    database.close();
  }
};

export const loadBibleTranslationCatalog = async (): Promise<BibleTranslationMetadata[]> => {
  const legacy = await loadLegacyCatalog().catch(() => []);
  if (!window.electronAPI?.bibleStoreList) return legacy;
  const saved = await window.electronAPI.bibleStoreList().catch(() => []);
  for (const item of legacy.filter(item => !saved.some(entry => entry.id === item.id))) {
    const translation = await loadLegacyTranslation(item.id).catch(() => null);
    if (translation) await window.electronAPI.bibleStoreSave?.(translation, false).catch(() => undefined);
  }
  return [...new Map([...legacy, ...saved].map(item => [item.id, item])).values()];
};
export const loadBibleTranslation = async (id: string): Promise<StoredBibleTranslation | null> => {
  const saved = await window.electronAPI?.bibleStoreRead?.(id).catch(() => null);
  if (saved) return saved;
  const legacy = await loadLegacyTranslation(id);
  if (legacy) void window.electronAPI?.bibleStoreSave?.(legacy, false).catch(() => undefined);
  return legacy;
};
export const saveBibleTranslation = async (translation: StoredBibleTranslation): Promise<void> => {
  if (window.electronAPI?.bibleStoreSave) {
    const result = await window.electronAPI.bibleStoreSave(translation, false);
    if (!result.ok) throw new Error(result.error || 'Could not save Bible translation.');
    return;
  }
  await saveLegacyTranslation(translation);
};
