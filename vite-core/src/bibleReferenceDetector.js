const BOOK_ALIASES = {
  Genesis: ['Gen', 'Ge', 'Gn'],
  Exodus: ['Exod', 'Exo', 'Ex'],
  Leviticus: ['Lev', 'Lv'],
  Numbers: ['Num', 'Nm'],
  Deuteronomy: ['Deut', 'Deu', 'Dt'],
  Joshua: ['Josh', 'Jos'],
  Judges: ['Judg', 'Jdg', 'Jg'],
  Ruth: ['Ru'],
  '1 Samuel': ['Sam', 'Sa'],
  '2 Samuel': ['Sam', 'Sa'],
  '1 Kings': ['Kgs', 'Ki'],
  '2 Kings': ['Kgs', 'Ki'],
  '1 Chronicles': ['Chronicles', 'Chron', 'Chr', 'Ch'],
  '2 Chronicles': ['Chronicles', 'Chron', 'Chr', 'Ch'],
  Ezra: ['Ezr'],
  Nehemiah: ['Neh', 'Ne'],
  Esther: ['Esth', 'Est'],
  Job: ['Jb'],
  Psalms: ['Psalm', 'Psa', 'Ps'],
  Proverbs: ['Prov', 'Pro', 'Pr'],
  Ecclesiastes: ['Eccles', 'Eccl', 'Ecc', 'Ec'],
  'Song of Solomon': ['Song of Songs', 'Song', 'Canticles', 'SOS'],
  Isaiah: ['Isa', 'Is'],
  Jeremiah: ['Jer', 'Jr'],
  Lamentations: ['Lam', 'La'],
  Ezekiel: ['Ezek', 'Eze'],
  Daniel: ['Dan', 'Dn'],
  Hosea: ['Hos', 'Ho'],
  Joel: ['Jl'],
  Amos: ['Am'],
  Obadiah: ['Obad', 'Ob'],
  Jonah: ['Jon'],
  Micah: ['Mic'],
  Nahum: ['Nah', 'Na'],
  Habakkuk: ['Hab'],
  Zephaniah: ['Zeph', 'Zep', 'Zp'],
  Haggai: ['Hag', 'Hg'],
  Zechariah: ['Zech', 'Zec', 'Zc'],
  Malachi: ['Mal', 'Ml'],
  Matthew: ['Matt', 'Mat', 'Mt'],
  Mark: ['Mrk', 'Mk'],
  Luke: ['Luk', 'Lk'],
  John: ['Jhn', 'Jn'],
  Acts: ['Act', 'Ac'],
  Romans: ['Rom', 'Rm'],
  '1 Corinthians': ['Corinthians', 'Cor', 'Co'],
  '2 Corinthians': ['Corinthians', 'Cor', 'Co'],
  Galatians: ['Gal', 'Ga'],
  Ephesians: ['Eph'],
  Philippians: ['Phil', 'Php'],
  Colossians: ['Col'],
  '1 Thessalonians': ['Thessalonians', 'Thess', 'Thes', 'Th'],
  '2 Thessalonians': ['Thessalonians', 'Thess', 'Thes', 'Th'],
  '1 Timothy': ['Timothy', 'Tim', 'Ti'],
  '2 Timothy': ['Timothy', 'Tim', 'Ti'],
  Titus: ['Tit'],
  Philemon: ['Philem', 'Phm'],
  Hebrews: ['Heb'],
  James: ['Jas', 'Jm'],
  '1 Peter': ['Peter', 'Pet', 'Pe'],
  '2 Peter': ['Peter', 'Pet', 'Pe'],
  '1 John': ['John', 'Jn', 'Jo'],
  '2 John': ['John', 'Jn', 'Jo'],
  '3 John': ['John', 'Jn', 'Jo'],
  Jude: ['Jud'],
  Revelation: ['Revelations', 'Rev', 'Re'],
};

const NUMBER_WORDS = {
  1: ['1', '1st', 'first'],
  2: ['2', '2nd', 'second'],
  3: ['3', '3rd', 'third'],
};

const normalizeBook = value => value.toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');

const ENGLISH_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const ENGLISH_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const englishNumberWord = value => {
  if (value < 20) return ENGLISH_ONES[value];
  if (value < 100) {
    const tens = ENGLISH_TENS[Math.floor(value / 10)];
    const ones = ENGLISH_ONES[value % 10];
    return ones ? `${tens} ${ones}` : tens;
  }
  const hundreds = ENGLISH_ONES[Math.floor(value / 100)];
  const remainder = value % 100;
  return remainder ? `${hundreds} hundred and ${englishNumberWord(remainder)}` : `${hundreds} hundred`;
};

const numberWordValueByText = new Map();
const numberWordAlternatives = [];
for (let value = 1; value <= 150; value += 1) {
  const word = englishNumberWord(value);
  numberWordValueByText.set(word, value);
  numberWordValueByText.set(word.replace(/ /g, '-'), value);
  numberWordAlternatives.push(word.replace(/ /g, '[- ]+'));
}
numberWordAlternatives.sort((left, right) => right.length - left.length);

const numberPattern = `(?:\\d{1,3}|${numberWordAlternatives.join('|')})`;
const numberTokenPattern = new RegExp(numberPattern, 'gi');
const parseNumber = value => {
  const normalized = value.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(normalized)) return Number(normalized);
  return numberWordValueByText.get(normalized) ?? null;
};
const parseNumbers = value => (value.match(numberTokenPattern) || []).map(parseNumber).filter(Number.isInteger);

const verseRangePattern = `${numberPattern}(?:\\s*(?:-|,|(?:and|to|through|until|thru|till)\\s+(?:verses?|v(?:s)?|vs)?\\s*)${numberPattern})*`;
const formatVerseLabel = value => value
  .replace(numberTokenPattern, token => String(parseNumber(token)))
  .replace(/\s*(?:and|to|through|until|thru|till)\s+(?:verses?|v(?:s)?|vs)?\s*/gi, '-')
  .replace(/\s+/g, '');

const aliasesByName = new Map();
const bookAlternatives = [];

for (const [book, aliases] of Object.entries(BOOK_ALIASES)) {
  const numberedBook = book.match(/^([123]) (.+)$/);
  const names = numberedBook
    ? NUMBER_WORDS[numberedBook[1]].flatMap(prefix => [numberedBook[2], ...aliases].map(name => `${prefix} ${name}`))
    : [book, ...aliases];

  for (const name of names) {
    const normalized = normalizeBook(name);
    if (!aliasesByName.has(normalized)) {
      aliasesByName.set(normalized, book);
      bookAlternatives.push(name);
    }
  }
}

bookAlternatives.sort((left, right) => right.length - left.length);

const referencePattern = new RegExp(
  `\\b(${bookAlternatives.map(escapeRegex).join('|')})\\s+(?:chapter\\s+)?(${numberPattern})(?:\\s*:\\s*|\\s*,\\s*(?:verses?\\s*)?|\\s+(?:verses?\\s+|v\\.?(?:\\s+))|\\s*\\.\\s*|\\s+)(${verseRangePattern})\\b`,
  'gi',
);

const chapterOfBookPattern = new RegExp(
  `\\b(?:chapter\\s+)?(${numberPattern})\\s+(?:chapters?\\s+)?of\\s+(?:the\\s+)?(${bookAlternatives.map(escapeRegex).join('|')})\\b`,
  'gi',
);

const verseOnlyPattern = new RegExp(
  `\\b(?:verse|verses|v|vs|versiculo|versiculos|verset|versets|vers|versen|mstari|mistari|aya)\\s+(?:(?:number|num|no|wa|ya)\\s+)?(${verseRangePattern})\\b`,
  'gi',
);

const chapterOnlyPattern = new RegExp(
  `\\b(?:chapter|chap|chapters|capitulo|capitulos|chapitre|chapitres|kapitel|sura)\\s+(?:(?:ya|wa)\\s+)?(${numberPattern})\\b(?!\\s+(?:verse|verses|v|vs|versiculo|versiculos|verset|versets|vers|versen|mstari|mistari|aya)\\b)`,
  'gi',
);

const chapterVersePattern = new RegExp(
  `\\b(?:chapter|chap|chapters|capitulo|capitulos|chapitre|chapitres|kapitel|sura)\\s+(?:(?:ya|wa)\\s+)?(${numberPattern})\\s+(?:verse|verses|v|vs|versiculo|versiculos|verset|versets|vers|versen|mstari|mistari|aya)\\s+(?:(?:number|num|no|wa|ya)\\s+)?(${verseRangePattern})\\b`,
  'gi',
);

const isValidReference = (book, chapter, verseNumbers, referenceIndex) => {
  const chapterVerseCounts = referenceIndex?.[book];
  const maxVerse = chapterVerseCounts?.[chapter - 1];
  if (!book || verseNumbers.length === 0 || !Number.isInteger(maxVerse) || maxVerse < 1) return false;
  if (verseNumbers.some(verse => verse < 1 || verse > maxVerse)) return false;
  return !verseNumbers.some((verse, index) => index > 0 && verse < verseNumbers[index - 1]);
};

export function findAllBibleReferences(text, referenceIndex, context) {
  const references = [];
  const candidates = [];

  const makeReference = (book, chapter, verseNumbers, label, match) => {
    if (!isValidReference(book, chapter, verseNumbers, referenceIndex)) return null;
    return {
      book,
      chapter,
      verse: verseNumbers[0],
      label,
      startIndex: match.index,
      endIndex: match.index + match[0].length,
    };
  };

  referencePattern.lastIndex = 0;
  for (const match of text.matchAll(referencePattern)) {
    const book = aliasesByName.get(normalizeBook(match[1]));
    const chapter = parseNumber(match[2]);
    const verseNumbers = parseNumbers(match[3]);
    const reference = makeReference(book, chapter, verseNumbers, `${book} ${chapter}:${formatVerseLabel(match[3])}`, match);
    if (reference) candidates.push({ kind: 'reference', reference });
  }

  chapterOfBookPattern.lastIndex = 0;
  for (const match of text.matchAll(chapterOfBookPattern)) {
    const chapter = parseNumber(match[1]);
    const book = aliasesByName.get(normalizeBook(match[2]));
    const reference = makeReference(book, chapter, [1], `${book} ${chapter}:1`, match);
    if (reference) candidates.push({ kind: 'reference', reference });
  }

  verseOnlyPattern.lastIndex = 0;
  for (const match of text.matchAll(verseOnlyPattern)) {
    candidates.push({ kind: 'verse', match });
  }

  chapterOnlyPattern.lastIndex = 0;
  for (const match of text.matchAll(chapterOnlyPattern)) {
    candidates.push({ kind: 'chapter', match });
  }

  chapterVersePattern.lastIndex = 0;
  for (const match of text.matchAll(chapterVersePattern)) {
    candidates.push({ kind: 'chapterVerse', match });
  }

  candidates.sort((left, right) => {
    const leftIndex = left.reference?.startIndex ?? left.match.index;
    const rightIndex = right.reference?.startIndex ?? right.match.index;
    return leftIndex - rightIndex;
  });

  let activeContext = context?.book && context.chapter ? { book: context.book, chapter: context.chapter } : null;
  for (const candidate of candidates) {
    if (candidate.kind === 'reference') {
      const overlaps = references.some(reference =>
        reference.startIndex < candidate.reference.endIndex && reference.endIndex > candidate.reference.startIndex,
      );
      if (overlaps) continue;
      references.push(candidate.reference);
      activeContext = { book: candidate.reference.book, chapter: candidate.reference.chapter };
      continue;
    }

    const match = candidate.match;
    const overlaps = references.some(reference =>
      reference.startIndex < match.index + match[0].length && reference.endIndex > match.index,
    );
    if (overlaps || !activeContext) continue;

    if (candidate.kind === 'chapterVerse') {
      const chapter = parseNumber(match[1]);
      const verseNumbers = parseNumbers(match[2]);
      const reference = makeReference(
        activeContext.book,
        chapter,
        verseNumbers,
        `${activeContext.book} ${chapter}:${formatVerseLabel(match[2])}`,
        match,
      );
      if (reference) {
        references.push(reference);
        activeContext = { book: reference.book, chapter: reference.chapter };
      }
    } else if (candidate.kind === 'verse') {
      const verseNumbers = parseNumbers(match[1]);
      const reference = makeReference(
        activeContext.book,
        activeContext.chapter,
        verseNumbers,
        `${activeContext.book} ${activeContext.chapter}:${formatVerseLabel(match[1])}`,
        match,
      );
      if (reference) {
        references.push(reference);
        activeContext = { book: reference.book, chapter: reference.chapter };
      }
    } else {
      const chapter = parseNumber(match[1]);
      const reference = makeReference(activeContext.book, chapter, [1], `${activeContext.book} ${chapter}:1`, match);
      if (reference) {
        references.push(reference);
        activeContext = { book: reference.book, chapter: reference.chapter };
      }
    }
  }

  return references;
}

export function buildBibleReferenceIndex(verses) {
  const referenceIndex = {};
  for (const verse of verses) {
    if (!referenceIndex[verse.book_name]) referenceIndex[verse.book_name] = [];
    const chapterIndex = verse.chapter - 1;
    referenceIndex[verse.book_name][chapterIndex] = Math.max(referenceIndex[verse.book_name][chapterIndex] || 0, verse.verse);
  }
  return referenceIndex;
}
