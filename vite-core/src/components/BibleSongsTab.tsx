import { confirmAction, notifyAction } from './actionDialog';
import { readList, saveList } from './workspaceLists';
import { TimerVisibilityButtons } from './TimerVisibilityButtons';
import { escapeSongHtml, sanitizeSongHtml } from './songHtml';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Search, Plus, Save, Trash2, Play, BookOpen, Music, Check, ChevronRight, History, Keyboard, RefreshCw, Settings2, X, Globe, ExternalLink, Loader2, Wifi, WifiOff, Mic, Radio, Monitor, Volume2 } from 'lucide-react';
import type { ProjectionSettings } from './projectionSettings';
import { ProjectionSurface } from './ProjectionSurface';
import {
  BUNDLED_BIBLE_TRANSLATIONS,
  isBundledBibleTranslation,
  loadBibleTranslation,
  loadBibleTranslationCatalog,
  loadBundledBibleTranslation,
  type BibleTranslationInfo,
  type BibleVerseRecord,
} from './bibleTranslationStorage';
import { TranscribeTab } from './TranscribeTab';
import { HelpShortcut } from './HowToGuide';
import { searchSongs } from './songSearch';
import { getNextSongPresentationIndex, getSongPresenterCue, type SongPresentationIndex } from './songPresentation';
import { PROJECTION_CLEAR_SIGNAL_KEY } from './projectionState.js';
import type { SongSlide } from '../types';
import { persistStoredSongsDurable, readSongLibrary, readStoredSongsDurable, safeSetItem, type SavedSong } from '../songLibrary';

export type Verse = BibleVerseRecord;
type BibleBook = { id: number; name: string };
type BibleMobilePane = 'books' | 'chapters' | 'verses';
export type { SongSlide } from '../types';
type OnlineResourceType = 'hymns' | 'manuals';
type OnlineResource = { id: string; title: string; path: string; detail: string; number?: number; isLesson?: boolean };
type ResourceNetworkStatus = 'checking' | 'online' | 'offline' | 'unavailable';
type BibleTool = 'browse' | 'search' | 'history';
type BibleReference = { id: string; label: string; verses: Verse[]; addedAt: number };
type AutoDetectedBibleReference = { id: number; key: string; book: string; chapter: number; verse: number; label: string; translationName: string; detectedAt: number; occurrences: number };
type RemoteBibleCommand = { scope?: string; action?: string; bookId?: number; chapter?: number; verse?: number };
type RemoteSongLibraryDetail = { library: SavedSong[]; updatedSong?: SavedSong; deletedSongId?: string };

const songTextTheme = (theme?: Partial<ProjectionSettings> | null): Partial<ProjectionSettings> | null =>
  typeof theme?.textColor === 'string' ? { textColor: theme.textColor } : null;

const highlightSongText = (text: string, match: string) => {
  if (!match) return text;
  const index = text.toLocaleLowerCase().indexOf(match.toLocaleLowerCase());
  if (index < 0) return text;
  return <>{text.slice(0, index)}<mark className="rounded-sm bg-cyan-400/25 text-cyan-100">{text.slice(index, index + match.length)}</mark>{text.slice(index + match.length)}</>;
};

const readBibleReferences = (key: string): BibleReference[] => {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(saved) ? saved.filter((item): item is BibleReference => Boolean(item && typeof item.id === 'string' && Array.isArray(item.verses))) : [];
  } catch {
    return [];
  }
};

const BIBLE_SECTIONS: Array<{ name: string; color: string; books: string[] }> = [
  { name: 'Law', color: 'bg-sky-700', books: ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy'] },
  { name: 'History', color: 'bg-emerald-700', books: ['Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther'] },
  { name: 'Poetry', color: 'bg-amber-700', books: ['Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon'] },
  { name: 'Major Prophets', color: 'bg-rose-700', books: ['Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel'] },
  { name: 'Minor Prophets', color: 'bg-orange-700', books: ['Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi'] },
  { name: 'Gospels', color: 'bg-teal-700', books: ['Matthew', 'Mark', 'Luke', 'John'] },
  { name: 'Church History', color: 'bg-cyan-700', books: ['Acts'] },
  { name: 'Letters', color: 'bg-indigo-700', books: ['Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude'] },
  { name: 'Revelation', color: 'bg-slate-700', books: ['Revelation'] },
];

const CANONICAL_BIBLE_BOOKS: BibleBook[] = BIBLE_SECTIONS.flatMap(section => section.books).map((name, index) => ({ id: index + 1, name }));
const bookSectionColor = new Map(BIBLE_SECTIONS.flatMap(section => section.books.map(book => [book, section.color] as const)));
const numberGridColumns = (count: number) => Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));


const DEFAULT_SONG_SLIDE: SongSlide = { html: '', fontFamily: 'Arial', fontSize: 44, color: '#ffffff', bold: true, italic: false, useGlobalStyle: false };
const SONG_FONTS = ['Arial', 'Arial Black', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];

const songHtmlToText = (html: string) => {
  const parsed = new DOMParser().parseFromString(sanitizeSongHtml(html).replace(/<br>/g, '<br>'), 'text/html');
  return parsed.body.innerHTML.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<\/(div|p)>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
};

const splitSongDocument = (html: string, textFallback: string, previousSlides: SongSlide[]) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const groups: string[] = [];
  let current: string[] = [];
  let trailingSeparator = false;
  const finishGroup = (separator = false) => {
    const content = current.join('').replace(/(?:<br>)+$/, '');
    if (songHtmlToText(content).trim()) {
      groups.push(content);
      trailingSeparator = false;
    } else if (separator) trailingSeparator = true;
    current = [];
  };
  const appendText = (value: string) => {
    const lines = value.replace(/\r\n?/g, '\n').split('\n');
    lines.forEach((line, index) => {
      if (line.trim()) current.push(escapeSongHtml(line));
      else if (current.length) finishGroup(true);
      if (index < lines.length - 1 && line.trim()) current.push('<br>');
    });
  };

  const processNode = (node: Node, depth = 0) => {
    if (depth > 60) {
      appendText(node.textContent || '');
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      appendText(node.textContent || '');
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') {
      if (current.length && current[current.length - 1] !== '<br>') current.push('<br>');
      else if (current.length) finishGroup(true);
      return;
    }
    if (['DIV', 'P'].includes(node.tagName)) {
      if (node.hasAttribute('data-song-stanza')) {
        if (!node.textContent?.trim()) {
          finishGroup(true);
          return;
        }
        if (current.length && current[current.length - 1] !== '<br>') current.push('<br>');
        Array.from(node.childNodes).forEach(child => processNode(child, depth + 1));
        return;
      }
      if (!node.textContent?.trim()) {
        finishGroup(true);
        return;
      }
      if (Array.from(node.children).some(child => ['DIV', 'P'].includes(child.tagName))) {
        Array.from(node.childNodes).forEach(child => processNode(child, depth + 1));
        return;
      }
      const blockHtml = sanitizeSongHtml(node.innerHTML);
      if (blockHtml) {
        if (current.length && current[current.length - 1] !== '<br>') current.push('<br>');
        current.push(blockHtml);
      }
      return;
    }
    const nodeHtml = sanitizeSongHtml(node.outerHTML);
    if (nodeHtml) current.push(nodeHtml);
  };
  Array.from(parsed.body.childNodes).forEach(child => processNode(child, 0));
  finishGroup();
  if (trailingSeparator) groups.push('');

  if (!groups.length && textFallback.trim()) {
    return textFallback.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(part => part.trim()).filter(Boolean).map((part, index) => ({
      ...(previousSlides[index] || DEFAULT_SONG_SLIDE),
      html: escapeSongHtml(part),
    }));
  }
  return groups.map((group, index) => ({
    ...(previousSlides[index] || previousSlides[previousSlides.length - 1] || DEFAULT_SONG_SLIDE),
    html: group,
  }));
};

const legacySlides = (lyrics: string): SongSlide[] => lyrics.split(/\n\s*\n/).map(text => text.trim()).filter(Boolean).map(text => ({ ...DEFAULT_SONG_SLIDE, html: escapeSongHtml(text) }));

const savedSongSlides = (song: SavedSong): SongSlide[] => Array.isArray(song.slides) && song.slides.length
  ? song.slides.map(slide => ({ ...DEFAULT_SONG_SLIDE, ...slide, html: sanitizeSongHtml(slide.html || '') }))
  : legacySlides(song.lyrics);

const getRhemaResourceHtml = async (type: OnlineResourceType, query = '', detailPath = '') => {
  if (window.electronAPI?.getRhemaResourcePage) {
    const result = await window.electronAPI.getRhemaResourcePage({ type, query, detailPath });
    if (!result.ok || !result.html) throw new Error(result.error || 'Could not load online resources.');
    return result.html;
  }
  const searchParams = new URLSearchParams({ q: query });
  if (type === 'hymns') {
    searchParams.set('org', 'rccg');
    searchParams.set('artifactId', 'rccg-the-redeemed-hymnal-4');
  }
  const path = detailPath || (query ? `/${type}/search?${searchParams.toString()}` : type === 'hymns' ? '/hymns/rccg-the-redeemed-hymnal-4' : '/manuals');
  const response = await fetch(`/__rhema${path}`);
  if (!response.ok) throw new Error(`getRhema returned HTTP ${response.status}.`);
  return response.text();
};

const parseGetRhemaResources = (html: string, type: OnlineResourceType): OnlineResource[] => {
  const document = new DOMParser().parseFromString(html, 'text/html');
  if (type === 'hymns') {
    const resources = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
      .map(anchor => {
        const path = new URL(anchor.getAttribute('href') || '', 'https://getrhema.net').pathname;
        const match = path.match(/^\/hymns\/rccg-the-redeemed-hymnal-4\/(\d+)$/);
        if (!match) return null;
        const row = anchor.closest('tr');
        const number = Number(match[1]);
        const detail = row?.innerText.replace(anchor.innerText, '').replace(/^\s*\d+\s*/, '').trim() || `Hymn ${number}`;
        return { id: path, title: anchor.innerText.trim(), path, detail, number };
      })
      .filter((resource): resource is NonNullable<typeof resource> => Boolean(resource?.title));
    return Array.from(new Map(resources.map(resource => [resource.path, resource])).values()).sort((left, right) => (left.number || 0) - (right.number || 0));
  }

  const resources: OnlineResource[] = [];
  for (const anchor of Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href^="/manuals/"]'))) {
    const path = new URL(anchor.getAttribute('href') || '', 'https://getrhema.net').pathname;
    const lessonMatch = path.match(/^\/manuals\/([a-z0-9-]+)\/lesson-(\d+)$/);
    if (lessonMatch) {
      const title = anchor.innerText.trim();
      const rowText = anchor.closest('tr')?.innerText || '';
      const detail = rowText.replace(title, '').trim() || `Lesson ${lessonMatch[2]}`;
      if (title) resources.push({ id: path, title, path, detail, number: Number(lessonMatch[2]), isLesson: true });
      continue;
    }
    if (!/^\/manuals\/[a-z0-9-]+$/.test(path)) continue;
    let parent: HTMLElement | null = anchor.parentElement;
    let heading: HTMLHeadingElement | null = null;
    while (parent && parent !== document.body && !heading) {
      heading = parent.querySelector('h2');
      if (parent.innerText.length > 1200) break;
      parent = parent.parentElement;
    }
    const title = heading?.textContent?.trim() || '';
    if (!title) continue;
    const card = heading?.parentElement?.parentElement;
    const detail = card?.innerText.replace(title, '').replace(/VIEW ALL \d+ LESSONS/ig, '').trim() || 'Sunday School manual';
    resources.push({ id: path, title, path, detail });
  }
  return Array.from(new Map(resources.map(resource => [resource.path, resource])).values());
};

const parseGetRhemaHymnLyrics = (html: string) => {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const title = document.querySelector('main h1')?.textContent?.trim() || '';
  const sections = Array.from(document.querySelectorAll('main h2, main h3'))
    .filter(heading => /^(?:VERSE\s+\d+|CHORUS(?:\s+\d+)?|REFRAIN(?:\s+\d+)?)\s*:?\s*$/i.test(heading.textContent?.trim() || ''))
    .map(heading => {
      let next = heading.nextElementSibling;
      while (next && next.tagName !== 'P' && next.tagName !== 'DIV') next = next.nextElementSibling;
      const sectionText = next instanceof HTMLElement ? next.innerText : next?.textContent || '';
      return sectionText.replace(/\s*\n\s*/g, '\n').trim();
    })
    .filter(Boolean);
  return { title, lyrics: sections.join('\n\n') };
};

interface BibleSongsTabProps {
  availableDisplays: Array<{ id: number; label: string; isPrimary: boolean }>;
  selectedDisplay: number | null;
  sharedTimerDisplay?: boolean;
  onTimerVisibilityChange?: () => void;
  onRefreshDisplays: () => void;
  onOpenDisplaySettings: () => void;
  projectionSettings: ProjectionSettings;
  projectBible: (verses: Verse[], options?: { referenceOnly?: boolean; description?: string; translationName?: string }) => void;
  projectSong: (title: string, slide: SongSlide, settings?: Partial<ProjectionSettings>) => void;
  clearProjection: () => void;
  isProjecting: boolean;
  onCloseProjection: () => void;
  isTranscribing?: boolean;
  autoProjectBible: boolean;
  onAutoProjectBibleChange: (enabled: boolean) => void;
}

const bookColors = [
  'bg-rose-600', 'bg-fuchsia-600', 'bg-indigo-600', 'bg-emerald-600',
  'bg-sky-600', 'bg-amber-600', 'bg-lime-600', 'bg-teal-600',
  'bg-violet-600', 'bg-pink-600', 'bg-cyan-600', 'bg-orange-600',
];

const getBookColor = (bookId: number) => bookColors[bookId % bookColors.length];

const bookAbbreviation: Record<string, string> = {
  Genesis: 'Gn', Exodus: 'Ex', Leviticus: 'Lv', Numbers: 'Nm', Deuteronomy: 'Dt',
  Joshua: 'Jos', Judges: 'Jg', Ruth: 'Ru', '1 Samuel': '1Sm', '2 Samuel': '2Sm',
  '1 Kings': '1Ki', '2 Kings': '2Ki', '1 Chronicles': '1Ch', '2 Chronicles': '2Ch',
  Ezra: 'Ezr', Nehemiah: 'Ne', Esther: 'Es', Job: 'Jb', Psalms: 'Ps',
  Proverbs: 'Pr', Ecclesiastes: 'Ec', 'Song of Solomon': 'So', Isaiah: 'Is',
  Jeremiah: 'Jr', Lamentations: 'La', Ezekiel: 'Eze', Daniel: 'Dn',
  Hosea: 'Ho', Joel: 'Jl', Amos: 'Am', Obadiah: 'Ob', Jonah: 'Jon',
  Micah: 'Mic', Nahum: 'Na', Habakkuk: 'Hab', Zephaniah: 'Zp',
  Haggai: 'Hg', Zechariah: 'Zc', Malachi: 'Ml', Matthew: 'Mt',
  Mark: 'Mk', Luke: 'Lk', John: 'Jn', Acts: 'Ac', Romans: 'Rm',
  '1 Corinthians': '1Co', '2 Corinthians': '2Co', Galatians: 'Ga',
  Ephesians: 'Eph', Philippians: 'Php', Colossians: 'Col', '1 Thessalonians': '1Th',
  '2 Thessalonians': '2Th', '1 Timothy': '1Ti', '2 Timothy': '2Ti',
  Titus: 'Tit', Philemon: 'Phm', Hebrews: 'Heb', James: 'Jm',
  '1 Peter': '1Pe', '2 Peter': '2Pe', '1 John': '1Jo', '2 John': '2Jo',
  '3 John': '3Jo', Jude: 'Jud', Revelation: 'Rev'
};

const bookAliases: Record<string, string[]> = {
  Genesis: ['gen', 'ge', 'gn'], Exodus: ['ex', 'exo'], Leviticus: ['lev', 'lv'],
  Numbers: ['num', 'nm'], Deuteronomy: ['deut', 'deu', 'dt'], Psalms: ['psalm', 'ps', 'psa', 'sl'],
  Proverbs: ['prov', 'pr', 'pv'], 'Song of Solomon': ['song', 'song of songs', 'canticles', 'sos'],
  Matthew: ['matt', 'mt'], Mark: ['mk', 'mrk'], Luke: ['lk', 'luk'], John: ['jn', 'jhn'],
  Acts: ['act'], Romans: ['rom', 'rm'], Revelation: ['rev', 're', 'apoc'],
};

const normalizeBookQuery = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]/gi, '')
  .toLowerCase();

const bibleSearchWords = (value: string) => value.toLocaleLowerCase().match(/[a-z0-9]+/g) || [];

export const BibleSongsTab: React.FC<BibleSongsTabProps> = ({
  availableDisplays,
  selectedDisplay,
  sharedTimerDisplay = false,
  onTimerVisibilityChange,
  onRefreshDisplays,
  onOpenDisplaySettings,
  projectionSettings,
  projectBible,
  projectSong,
  clearProjection,
  isProjecting,
  onCloseProjection,
  isTranscribing = false,
  autoProjectBible,
  onAutoProjectBibleChange,
}) => {
  const [innerTab, setInnerTab] = useState<'bible' | 'songs'>('bible');
  const [mobileBiblePane, setMobileBiblePane] = useState<BibleMobilePane>('books');
  const [bibleFavorites,setBibleFavorites]=useState(()=>readList<BibleReference>('mediaguy.bibleFavorites'));
  const [favoritesOnly,setFavoritesOnly]=useState(false);
  const [songFavorites,setSongFavorites]=useState(()=>readList<string>('mediaguy.songFavorites'));
  const [favoriteSongsOnly,setFavoriteSongsOnly]=useState(false);
  const [bibleTool, setBibleTool] = useState<BibleTool>('browse');
  const [displayNoticeDismissed, setDisplayNoticeDismissed] = useState(() => sessionStorage.getItem('bibleDisplayNoticeDismissed') === 'true');
  const [showInternetInfo, setShowInternetInfo] = useState(false);
  const [showAutoDetectHistory, setShowAutoDetectHistory] = useState(false);
  const [autoDetectHistory, setAutoDetectHistory] = useState<AutoDetectedBibleReference[]>([]);
  const [autoDetectHistorySearch, setAutoDetectHistorySearch] = useState('');
  const autoDetectHistoryIdRef = useRef(0);
  const [practiceMode, setPracticeMode] = useState(false);

  // Bible State
  const [allVerses, setAllVerses] = useState<Verse[]>([]);
  const [books, setBooks] = useState<BibleBook[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [selectedBookName, setSelectedBookName] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(null);
  const [selectedVerseNumbers, setSelectedVerseNumbers] = useState<number[]>([]);
  const [quickLookupOpen, setQuickLookupOpen] = useState(false);
  const [quickLookupStage, setQuickLookupStage] = useState<'book' | 'chapter' | 'verse'>('book');
  const [quickLookupQuery, setQuickLookupQuery] = useState('');
  const [quickLookupBook, setQuickLookupBook] = useState<BibleBook | null>(null);
  const [bookFilter, setBookFilter] = useState('');
  const searchTextRef = useRef<HTMLInputElement>(null);
  const verseReaderRef = useRef<HTMLDivElement>(null);
  const [presentedVerses, setPresentedVerses] = useState<Verse[]>([]);
  const [bibleHistory, setBibleHistory] = useState<BibleReference[]>(() => readBibleReferences('bibleHistory'));
  const [searchText, setSearchText] = useState('');
  const [searchMode, setSearchMode] = useState<'exact' | 'all' | 'any'>('all');
  const [searchTestament, setSearchTestament] = useState<'all' | 'old' | 'new'>('all');
  const [searchBookId, setSearchBookId] = useState('all');
  const [searchResults, setSearchResults] = useState<Verse[]>([]);
  const [searchMessage, setSearchMessage] = useState('');
  const pendingReferenceRef = useRef<{ bookId: number; chapter: number; verseNumbers: number[] } | null>(null);
  const presentDetectedReferenceRef = useRef<(verse: Verse) => void>(() => undefined);
  const [availableBibleTranslations, setAvailableBibleTranslations] = useState<BibleTranslationInfo[]>(() => [...BUNDLED_BIBLE_TRANSLATIONS]);
  const [selectedBibleTranslationId, setSelectedBibleTranslationId] = useState(() => localStorage.getItem('stageTimerBibleTranslation') || 'KJV');
  const selectedBibleTranslationName = availableBibleTranslations.find(translation => translation.id === selectedBibleTranslationId)?.name || selectedBibleTranslationId;
  const filteredAutoDetectHistory = useMemo(() => {
    const query = autoDetectHistorySearch.trim().toLocaleLowerCase();
    return [...autoDetectHistory].reverse().filter(reference => !query
      || `${reference.label} ${reference.book} ${reference.translationName}`.toLocaleLowerCase().includes(query));
  }, [autoDetectHistory, autoDetectHistorySearch]);
  const [bibleLoadError, setBibleLoadError] = useState('');
  const [showAutoDetectDrawer, setShowAutoDetectDrawer] = useState(false);
  const [bibleAutoDetectEnabled, setBibleAutoDetectEnabled] = useState(() => localStorage.getItem('stageTimerBibleAutoDetect') !== 'false');
  const [detectLiveStatus, setDetectLiveStatus] = useState<{ isListening: boolean; inputLevel: number; internetStatus: 'unchecked' | 'checking' | 'online' | 'offline'; status: string }>({
    isListening: false,
    inputLevel: 0,
    internetStatus: 'unchecked',
    status: 'Ready',
  });
  const [peakSensitivity, setPeakSensitivity] = useState(() => {
    const saved = Number(localStorage.getItem('stageTimerAutoDetectPeakSensitivity'));
    return Number.isFinite(saved) && saved >= 0.5 && saved <= 3 ? saved : 1;
  });
  const updatePeakSensitivity = (value: number) => {
    const next = Math.min(3, Math.max(0.5, value));
    setPeakSensitivity(next);
    localStorage.setItem('stageTimerAutoDetectPeakSensitivity', String(next));
  };
  const selectionRef = useRef<{ bookName: string | null; chapter: number | null; verseNumbers: number[] }>({ bookName: null, chapter: null, verseNumbers: [] });
  selectionRef.current = { bookName: selectedBookName, chapter: selectedChapter, verseNumbers: selectedVerseNumbers };

  const externalDisplays = availableDisplays.filter(display => !display.isPrimary);
  const hasValidDisplay = selectedDisplay !== null && externalDisplays.some(display => display.id === selectedDisplay);
  const selectedDisplayLabel = externalDisplays.find(display => display.id === selectedDisplay)?.label;
  const projectionActive = isProjecting || (practiceMode && presentedVerses.length > 0);
  const presentedVersesRef = useRef(presentedVerses);
  presentedVersesRef.current = presentedVerses;
  const projectionActiveRef = useRef(projectionActive);
  projectionActiveRef.current = projectionActive;
  const practiceModeRef = useRef(practiceMode);
  practiceModeRef.current = practiceMode;
  const isProjectingRef = useRef(isProjecting);
  isProjectingRef.current = isProjecting;
  const projectBibleRef = useRef(projectBible);
  projectBibleRef.current = projectBible;

  const dismissDisplayNotice = () => {
    setDisplayNoticeDismissed(true);
    sessionStorage.setItem('bibleDisplayNoticeDismissed', 'true');
  };

  useEffect(() => {
    if (!showAutoDetectDrawer) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowAutoDetectDrawer(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [showAutoDetectDrawer]);

  useEffect(() => {
    if (!showInternetInfo) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowInternetInfo(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [showInternetInfo]);

  useEffect(() => {
    const handleBibleSuggestion = (event: Event) => {
      const reference = (event as CustomEvent<unknown>).detail;
      if (!reference || typeof reference !== 'object') return;
      const detected = reference as { book?: unknown; chapter?: unknown; verse?: unknown; label?: unknown };
      if (typeof detected.book !== 'string' || typeof detected.chapter !== 'number' || !Number.isInteger(detected.chapter)
        || typeof detected.verse !== 'number' || !Number.isInteger(detected.verse)) return;
      const chapter = detected.chapter;
      const verse = detected.verse;
      const key = `${normalizeBookQuery(detected.book)}:${chapter}:${verse}`;
      const entry: AutoDetectedBibleReference = {
        id: ++autoDetectHistoryIdRef.current,
        key,
        book: detected.book,
        chapter,
        verse,
        label: typeof detected.label === 'string' ? detected.label : `${detected.book} ${chapter}:${verse}`,
        translationName: selectedBibleTranslationName,
        detectedAt: Date.now(),
        occurrences: 1,
      };
      setAutoDetectHistory(previous => {
        const existing = previous.find(reference => reference.key === key);
        if (!existing) return [...previous, entry];
        return [
          ...previous.filter(reference => reference.key !== key),
          { ...existing, translationName: entry.translationName, detectedAt: entry.detectedAt, occurrences: existing.occurrences + 1 },
        ];
      });
    };
    window.addEventListener('stage-timer-bible-suggestion', handleBibleSuggestion);
    return () => window.removeEventListener('stage-timer-bible-suggestion', handleBibleSuggestion);
  }, [selectedBibleTranslationName]);

  useEffect(() => {
    if (!showAutoDetectHistory) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowAutoDetectHistory(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [showAutoDetectHistory]);

  // Songs State
  const [savedSongs, setSavedSongs] = useState<SavedSong[]>(readSongLibrary);
  const [songsLoaded, setSongsLoaded] = useState(false);
  const initialSongId = localStorage.getItem('songEditorSelectedId');
  const initialSavedSong = savedSongs.find(song => song.id === initialSongId);
  const [songTitle, setSongTitle] = useState(() => initialSavedSong?.title || localStorage.getItem('songEditorTitle') || '');
  const [songSlides, setSongSlides] = useState<SongSlide[]>(() => {
    if (initialSavedSong) return savedSongSlides(initialSavedSong);
    const slides = legacySlides(localStorage.getItem('songEditorSlides') || '');
    return slides.length ? slides : [{ ...DEFAULT_SONG_SLIDE }];
  });
  const [songThemeOverride, setSongThemeOverride] = useState<Partial<ProjectionSettings> | null>(() => songTextTheme(initialSavedSong?.themeOverride));
  const [songEditorCollapsed, setSongEditorCollapsed] = useState(false);
  const [songSlideView,setSongSlideView] = useState<'list'|'grid'>('grid');
  const [showSongThemePanel, setShowSongThemePanel] = useState(false);
  const [songContextMenu, setSongContextMenu] = useState<{ song: SavedSong; x: number; y: number } | null>(null);
  const [previewedSongSlideIndex, setPreviewedSongSlideIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!songContextMenu) return;
    const closeMenu = () => setSongContextMenu(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('mousedown', closeMenu);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [songContextMenu]);
  const slideEditorRef = useRef<HTMLDivElement>(null);
  const songSelectionRef = useRef<Range | null>(null);
  const [songSearch, setSongSearch] = useState('');
  const [selectedSongId, setSelectedSongId] = useState<string | null>(() => {
    if (initialSavedSong) return initialSavedSong.id;
    const title = localStorage.getItem('songEditorTitle') || '';
    const lyrics = songSlides.map(slide => songHtmlToText(slide.html).trim()).join('\n\n');
    return savedSongs.find(song => song.title === title && (song.slides ? song.slides.map(slide => songHtmlToText(slide.html)).join('\n\n') : song.lyrics) === lyrics)?.id ?? null;
  });
  const [songSaveMessage, setSongSaveMessage] = useState('');
  const [songSourceUrl, setSongSourceUrl] = useState(() => initialSavedSong?.sourceUrl || localStorage.getItem('songEditorSourceUrl') || '');
  const [activeSlide, setActiveSlide] = useState(0);
  const [showOnlineResources, setShowOnlineResources] = useState(false);
  const [onlineResourceType, setOnlineResourceType] = useState<OnlineResourceType>('hymns');
  const [onlineResourceSearch, setOnlineResourceSearch] = useState('');
  const [onlineResources, setOnlineResources] = useState<OnlineResource[]>([]);
  const [onlineResourcesLoading, setOnlineResourcesLoading] = useState(false);
  const [onlineResourcesError, setOnlineResourcesError] = useState('');
  const [onlineResourceNetworkStatus, setOnlineResourceNetworkStatus] = useState<ResourceNetworkStatus>('checking');
  const [onlineResourceLoadingPath, setOnlineResourceLoadingPath] = useState('');
  const [selectedManualResource, setSelectedManualResource] = useState<OnlineResource | null>(null);
  const onlineResourceRequest = useRef(0);
  const [liveSong, setLiveSong] = useState<{ title: string; slide: number; songId: string | null; isEnd: boolean } | null>(null);
  useEffect(() => {
    const resetProjectionState = () => {
      setPresentedVerses([]);
      setPracticeMode(false);
      setLiveSong(null);
    };
    const handleProjectionClear = (event: StorageEvent) => {
      if (event.key !== PROJECTION_CLEAR_SIGNAL_KEY || !event.newValue) return;
      resetProjectionState();
    };
    window.addEventListener('storage', handleProjectionClear);
    window.addEventListener('stage-timer-projection-content-cleared', resetProjectionState);
    return () => {
      window.removeEventListener('storage', handleProjectionClear);
      window.removeEventListener('stage-timer-projection-content-cleared', resetProjectionState);
    };
  }, []);

  const effectiveProjectionSettings = useMemo(
    () => ({
      ...projectionSettings,
      ...(songThemeOverride || {}),

    }),
    [projectionSettings, songThemeOverride],
  );
  const [editorSyncKey, setEditorSyncKey] = useState(0);
  const currentSongSlide = songSlides[activeSlide] || DEFAULT_SONG_SLIDE;
  const presentationSlideIndices = songSlides.flatMap((slide, index) => songHtmlToText(slide.html).trim() ? [index] : []);
  const lastPresentationSlideIndex = presentationSlideIndices[presentationSlideIndices.length - 1];
  const songDocumentHtml = songSlides.map((slide, index) => `<div data-song-stanza="${index}">${slide.html || '<br>'}</div>${index < songSlides.length - 1 ? '<div><br></div>' : ''}`).join('');
  const songDocumentHtmlRef = useRef(songDocumentHtml);
  songDocumentHtmlRef.current = songDocumentHtml;

  useLayoutEffect(() => {
    if (!slideEditorRef.current) return;
    if (slideEditorRef.current.innerHTML !== songDocumentHtmlRef.current) slideEditorRef.current.innerHTML = songDocumentHtmlRef.current;
  }, [innerTab, selectedSongId, editorSyncKey]);

  useEffect(() => {
    if (!showOnlineResources) return;
    const requestId = ++onlineResourceRequest.current;
    setOnlineResourceNetworkStatus('checking');
    setOnlineResourcesLoading(true);
    setOnlineResourcesError('');
    if (!navigator.onLine) {
      setOnlineResources([]);
      setOnlineResourceNetworkStatus('offline');
      setOnlineResourcesLoading(false);
      return;
    }
    const timeout = window.setTimeout(() => {
      void getRhemaResourceHtml(onlineResourceType, onlineResourceSearch.trim()).then(html => {
        if (onlineResourceRequest.current !== requestId) return;
        setOnlineResources(parseGetRhemaResources(html, onlineResourceType));
        setOnlineResourceNetworkStatus('online');
      }).catch(error => {
        if (onlineResourceRequest.current !== requestId) return;
        setOnlineResources([]);
        void window.electronAPI?.checkInternetConnection?.().then(connection => {
          if (onlineResourceRequest.current !== requestId) return;
          const offline = !connection.online;
          setOnlineResourceNetworkStatus(offline ? 'offline' : 'unavailable');
          setOnlineResourcesError(offline ? '' : error instanceof Error ? error.message : 'getRhema is temporarily unavailable.');
        }).catch(() => {
          if (onlineResourceRequest.current !== requestId) return;
          const offline = !navigator.onLine;
          setOnlineResourceNetworkStatus(offline ? 'offline' : 'unavailable');
          setOnlineResourcesError(offline ? '' : error instanceof Error ? error.message : 'getRhema is temporarily unavailable.');
        });
        if (!window.electronAPI?.checkInternetConnection) {
          const offline = !navigator.onLine;
          setOnlineResourceNetworkStatus(offline ? 'offline' : 'unavailable');
          setOnlineResourcesError(offline ? '' : error instanceof Error ? error.message : 'getRhema is temporarily unavailable.');
        }
      }).finally(() => {
        if (onlineResourceRequest.current === requestId) setOnlineResourcesLoading(false);
      });
    }, onlineResourceSearch.trim() ? 260 : 0);
    return () => window.clearTimeout(timeout);
  }, [showOnlineResources, onlineResourceType, onlineResourceSearch]);

  useEffect(() => {
    let active = true;
    void loadBibleTranslationCatalog().then(catalog => {
      if (active) setAvailableBibleTranslations([
        ...BUNDLED_BIBLE_TRANSLATIONS,
        ...catalog.filter(item => !isBundledBibleTranslation(item.id)),
      ]);
    }).catch(error => {
      if (active) setBibleLoadError(error instanceof Error ? error.message : 'Could not load imported Bible translations.');
    });
    return () => { active = false; };
  }, []);

  // Load the selected Bible translation
  useEffect(() => {
    let active = true;
    const loadBible = async () => {
      try {
        let list: Verse[];
        if (isBundledBibleTranslation(selectedBibleTranslationId)) {
          const stored = await loadBundledBibleTranslation(selectedBibleTranslationId, CANONICAL_BIBLE_BOOKS);
          list = stored.verses;
        } else {
          const stored = await loadBibleTranslation(selectedBibleTranslationId);
          if (!stored) throw new Error('The selected Bible translation is unavailable in this browser.');
          list = stored.verses;
        }
        if (list.length === 0) throw new Error('The selected Bible translation contains no verses.');
        const bookMap = new Map<number, string>();
        list.forEach(verse => { if (!bookMap.has(verse.book)) bookMap.set(verse.book, verse.book_name); });
        const sortedBooks = Array.from(bookMap.entries()).sort((left, right) => left[0] - right[0]).map(([id, name]) => ({ id, name }));
        const previousSelection = selectionRef.current;
        const selectedBook = sortedBooks.find(book => book.name === previousSelection.bookName) || sortedBooks[0];
        if (!selectedBook) throw new Error('The selected Bible translation contains no recognized books.');
        const bookVerses = list.filter(verse => verse.book === selectedBook.id);
        const chapters = [...new Set(bookVerses.map(verse => verse.chapter))].sort((left, right) => left - right);
        const chapter = previousSelection.chapter && chapters.includes(previousSelection.chapter) ? previousSelection.chapter : chapters[0];
        const chapterVerses = bookVerses.filter(verse => verse.chapter === chapter);
        const selectedVerses = previousSelection.verseNumbers.filter(number => chapterVerses.some(verse => verse.verse === number));
        const verseNumbers = selectedVerses.length ? selectedVerses : chapterVerses.slice(0, 1).map(verse => verse.verse);

        if (!active) return;
        pendingReferenceRef.current = { bookId: selectedBook.id, chapter, verseNumbers };
        setAllVerses(list);
        setBooks(sortedBooks);
        setSelectedBookId(selectedBook.id);
        setSelectedBookName(selectedBook.name);
        setSelectedChapter(chapter);
        setSelectedVerseNumbers(verseNumbers);
        const activeVerses = presentedVersesRef.current;
        if (projectionActiveRef.current && activeVerses.length > 0) {
          const translatedVerses = activeVerses
            .map(verse => list.find(item => item.book === verse.book && item.chapter === verse.chapter && item.verse === verse.verse))
            .filter((verse): verse is Verse => Boolean(verse));
          if (translatedVerses.length > 0) {
            setPresentedVerses(translatedVerses);
            const translationName = availableBibleTranslations.find(item => item.id === selectedBibleTranslationId)?.name || selectedBibleTranslationId;
            if (!practiceModeRef.current && isProjectingRef.current) {
              projectBibleRef.current(translatedVerses, { translationName });
            }
          }
        }
        setBibleLoadError('');
      } catch (error) {
        if (active) setBibleLoadError(error instanceof Error ? error.message : 'Could not load the selected Bible translation.');
      }
    };
    void loadBible();
    return () => { active = false; };
  }, [availableBibleTranslations, selectedBibleTranslationId]);

  const chapters = useMemo(() => {
    if (selectedBookId === null) return [];
    return [...new Set(allVerses.filter(verse => verse.book === selectedBookId).map(verse => verse.chapter))].sort((a, b) => a - b);
  }, [allVerses, selectedBookId]);

  const chapterVerses = useMemo(() => {
    if (selectedBookId === null || selectedChapter === null) return [];
    return allVerses.filter(verse => verse.book === selectedBookId && verse.chapter === selectedChapter);
  }, [allVerses, selectedBookId, selectedChapter]);

  const quickBookMatches = useMemo(() => {
    const query = normalizeBookQuery(quickLookupQuery);
    if (!query) return [];
    return books.filter(book => [book.name, bookAbbreviation[book.name] || '', ...(bookAliases[book.name] || [])]
      .some(name => normalizeBookQuery(name).startsWith(query))).slice(0, 8);
  }, [books, quickLookupQuery]);

  const quickLookupChapterCandidates = useMemo(() => {
    const query = quickLookupQuery.trim();
    return chapters.filter(chapter => query === '' || String(chapter).startsWith(query));
  }, [chapters, quickLookupQuery]);

  const quickLookupVerseCandidates = useMemo(() => {
    const query = quickLookupQuery.trim();
    return chapterVerses.filter(verse => query === '' || String(verse.verse).startsWith(query));
  }, [chapterVerses, quickLookupQuery]);

  useEffect(() => {
    if (chapters.length === 0) {
      if (selectedChapter !== null) setSelectedChapter(null);
    } else if (!chapters.includes(selectedChapter ?? -1)) {
      const pending = pendingReferenceRef.current;
      setSelectedChapter(pending?.bookId === selectedBookId && chapters.includes(pending.chapter) ? pending.chapter : chapters[0]);
    }
  }, [chapters, selectedBookId, selectedChapter]);

  useEffect(() => {
    const pending = pendingReferenceRef.current;
    if (pending?.bookId === selectedBookId && pending.chapter === selectedChapter) {
      setSelectedVerseNumbers(pending.verseNumbers);
      pendingReferenceRef.current = null;
      return;
    }
    setSelectedVerseNumbers(chapterVerses.length > 0 ? [chapterVerses[0].verse] : []);
  }, [chapterVerses, selectedBookId, selectedChapter]);

  const chooseQuickBook = (book: BibleBook) => {
    setQuickLookupBook(book);
    setSelectedBookId(book.id);
    setSelectedBookName(book.name);
    setSelectedChapter(null);
    setSelectedVerseNumbers([]);
    setQuickLookupStage('chapter');
    setQuickLookupQuery('');
  };

  const chooseQuickChapter = (chapter: number) => {
    setSelectedChapter(chapter);
    setQuickLookupStage('verse');
    setQuickLookupQuery('');
    setMobileBiblePane('verses');
  };

  const chooseQuickVerse = (verseNumber: number, closeLookup = false, projectVerse = false) => {
    if (!chapterVerses.some(verse => verse.verse === verseNumber)) return;
    setSelectedVerseNumbers([verseNumber]);
    setMobileBiblePane('verses');
    if (closeLookup && projectVerse) {
      const verse = chapterVerses.find(item => item.verse === verseNumber);
      if (verse) presentVerses([verse]);
    }
    if (closeLookup) {
      setQuickLookupOpen(false);
      setQuickLookupStage('book');
      setQuickLookupQuery('');
    }
  };

  const currentSelectedVerses = React.useMemo(() => {
    return chapterVerses.filter(v => selectedVerseNumbers.includes(v.verse));
  }, [chapterVerses, selectedVerseNumbers]);

  useEffect(() => {
    if (!isProjecting || presentedVerses.length === 0) return;
    const reader = verseReaderRef.current;
    const activeVerse = reader?.querySelector<HTMLElement>('[data-projected-verse="true"]');
    if (!reader || !activeVerse) return;
    const readerRect = reader.getBoundingClientRect();
    const activeRect = activeVerse.getBoundingClientRect();
    const top = reader.scrollTop + activeRect.top - readerRect.top - (reader.clientHeight - activeRect.height) / 2;
    reader.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [isProjecting, presentedVerses, selectedBookId, selectedChapter]);

  useEffect(() => {
    sessionStorage.setItem('bibleHistory', JSON.stringify(bibleHistory));
  }, [bibleHistory]);

  useEffect(() => {
    window.electronAPI?.remotePublish?.({
      bible: {
        books,
        bookId: selectedBookId,
        chapter: selectedChapter,
        verse: selectedVerseNumbers[0] ?? null,
        presented: presentedVerses[0] ? `${presentedVerses[0].book_name} ${presentedVerses[0].chapter}:${presentedVerses[0].verse}` : '',
        isShowing: presentedVerses.length > 0,
      },
    });
  }, [books, selectedBookId, selectedChapter, selectedVerseNumbers, presentedVerses]);

  const remoteBibleCommandRef = useRef<(command: RemoteBibleCommand) => void>(() => undefined);
  useEffect(() => window.electronAPI?.onRemoteCommand?.(command => remoteBibleCommandRef.current(command)), []);

  const navigateToVerses = (verses: Verse[]) => {
    if (verses.length === 0) return;
    const first = verses[0];
    pendingReferenceRef.current = { bookId: first.book, chapter: first.chapter, verseNumbers: verses.map(verse => verse.verse) };
    setSelectedBookId(first.book);
    setSelectedBookName(first.book_name);
    setSelectedChapter(first.chapter);
    setSelectedVerseNumbers(verses.map(verse => verse.verse));
    setMobileBiblePane('verses');
    setBibleTool('browse');
  };

  useEffect(() => {
    const selectReference = (value: unknown) => {
      if (allVerses.length === 0 || books.length === 0 || !value || typeof value !== 'object') return;
      const reference = value as { book?: unknown; chapter?: unknown; verse?: unknown; autoProject?: unknown };
      if (typeof reference.book !== 'string' || typeof reference.chapter !== 'number' || typeof reference.verse !== 'number') return;
      const bookName = reference.book.toLowerCase();
      const book = books.find(item => item.name.toLowerCase() === bookName);
      const verse = allVerses.find(item => item.book === book?.id && item.chapter === reference.chapter && item.verse === reference.verse);
      if (!book || !verse) return;
      pendingReferenceRef.current = { bookId: book.id, chapter: verse.chapter, verseNumbers: [verse.verse] };
      setSelectedBookId(book.id);
      setSelectedBookName(book.name);
      setSelectedChapter(verse.chapter);
      setSelectedVerseNumbers([verse.verse]);
      setMobileBiblePane('verses');
      setBibleTool('browse');
      setQuickLookupOpen(false);
      setQuickLookupStage('book');
      setQuickLookupQuery('');
      if (reference.autoProject === true) presentDetectedReferenceRef.current(verse);
    };
    const handleReferenceRequest = (event: Event) => selectReference((event as CustomEvent<unknown>).detail);
    window.addEventListener('stage-timer-bible-reference-request', handleReferenceRequest);
    const savedReference = localStorage.getItem('pendingTranscribeBibleReference');
    if (savedReference) {
      localStorage.removeItem('pendingTranscribeBibleReference');
      try { selectReference(JSON.parse(savedReference)); } catch { /* discard invalid saved reference */ }
    }
    return () => window.removeEventListener('stage-timer-bible-reference-request', handleReferenceRequest);
  }, [allVerses, books]);

  const referenceLabel = (verses: Verse[]) => {
    if (verses.length === 0) return 'No passage selected';
    const first = verses[0];
    const last = verses[verses.length - 1];
    const range = verses.length > 1 ? `:${first.verse}-${last.verse}` : `:${first.verse}`;
    return `${first.book_name} ${first.chapter}${range}`;
  };

  const toggleBibleFavorite=(verses:Verse[])=>{
    if(!verses.length)return;
    const label=referenceLabel(verses);
    const next=bibleFavorites.some(item=>item.label===label)?bibleFavorites.filter(item=>item.label!==label):[{id:crypto.randomUUID(),label,verses,addedAt:Date.now()},...bibleFavorites].slice(0,150);
    try{saveList('mediaguy.bibleFavorites',next);setBibleFavorites(next);}catch{void notifyAction('Could not save favorite. Storage may be full.');}
  };
  const toggleSongFavorite=(id:string)=>{try{const next=songFavorites.includes(id)?songFavorites.filter(item=>item!==id):[...songFavorites,id];saveList('mediaguy.songFavorites',next);setSongFavorites(next);}catch{void notifyAction('Could not save favorite.');}};
  const rememberPresentation = (verses: Verse[]) => {
    if (verses.length === 0) return;
    const entry: BibleReference = { id: `${Date.now()}-${verses[0].book}-${verses[0].chapter}-${verses[0].verse}`, label: referenceLabel(verses), verses, addedAt: Date.now() };
    setBibleHistory(previous => [entry, ...previous.filter(item => item.label !== entry.label)].slice(0, 100));
  };

  const presentVerses = (verses = currentSelectedVerses, forceLive = false) => {
    if (verses.length === 0) return;
    // Auto-detect (forceLive) must never hijack this screen when no
    // presentation screen is assigned. A manual Present press falls back
    // to the practice preview instead of silently doing nothing.
    if (forceLive && !hasValidDisplay) return;
    if (!hasValidDisplay) setPracticeMode(true);
    if (forceLive) setPracticeMode(false);
    const first = verses[0];
    const firstIndex = allVerses.findIndex(verse => verse.book === first.book && verse.chapter === first.chapter && verse.verse === first.verse);
    const sequence = firstIndex >= 0 ? [allVerses[firstIndex]] : [first];
    pendingReferenceRef.current = { bookId: first.book, chapter: first.chapter, verseNumbers: [first.verse] };
    setSelectedBookId(first.book);
    setSelectedBookName(first.book_name);
    setSelectedChapter(first.chapter);
    setSelectedVerseNumbers([first.verse]);
    setMobileBiblePane('verses');
    setPresentedVerses(sequence);
    setLiveSong(null);
    rememberPresentation(sequence);
    if (hasValidDisplay && (forceLive || !practiceMode)) projectBible(sequence, { translationName: selectedBibleTranslationName });
  };
  presentDetectedReferenceRef.current = verse => presentVerses([verse], true);

  const closePracticePreview = () => {
    setPresentedVerses([]);
    setPracticeMode(false);
  };

  const sendPracticePreviewToDisplay = () => {
    if (!hasValidDisplay || presentedVerses.length === 0) return;
    setPracticeMode(false);
    projectBible(presentedVerses, { translationName: selectedBibleTranslationName });
  };

  const jumpToDetectedReference = (reference: AutoDetectedBibleReference) => {
    setShowAutoDetectHistory(false);
    setShowAutoDetectDrawer(false);
    setInnerTab('bible');
    setBibleTool('browse');
    setBookFilter('');
    setPresentedVerses([]);
    setPracticeMode(false);
    window.dispatchEvent(new CustomEvent('stage-timer-bible-reference-request', {
      detail: { book: reference.book, chapter: reference.chapter, verse: reference.verse },
    }));
  };

  const stepPresentedVerse = (direction: -1 | 1) => {
    if (presentedVerses.length === 0) return;
    const firstVerse = presentedVerses[0];
    const firstIndex = allVerses.findIndex(verse => verse.book === firstVerse.book && verse.chapter === firstVerse.chapter && verse.verse === firstVerse.verse);
    const nextIndex = firstIndex + direction;
    if (nextIndex < 0 || nextIndex >= allVerses.length) return;
    const nextVerse = allVerses[nextIndex];
    const nextVerses = [nextVerse];
    pendingReferenceRef.current = { bookId: nextVerse.book, chapter: nextVerse.chapter, verseNumbers: [nextVerse.verse] };
    setSelectedBookId(nextVerse.book);
    setSelectedBookName(nextVerse.book_name);
    setSelectedChapter(nextVerse.chapter);
    setSelectedVerseNumbers([nextVerse.verse]);
    setMobileBiblePane('verses');
    setPresentedVerses(nextVerses);
    setLiveSong(null);
    if (hasValidDisplay && !practiceMode) projectBible(nextVerses, { translationName: selectedBibleTranslationName });
    rememberPresentation(nextVerses);
  };

  const stepPresentedChapter = (direction: -1 | 1) => {
    if (presentedVerses.length === 0) return;
    const currentVerse = presentedVerses[0];
    const currentIndex = allVerses.findIndex(verse => verse.book === currentVerse.book && verse.chapter === currentVerse.chapter && verse.verse === currentVerse.verse);
    if (currentIndex < 0) return;

    const adjacentVerse = direction > 0
      ? allVerses.slice(currentIndex + 1).find(verse => verse.book !== currentVerse.book || verse.chapter !== currentVerse.chapter)
      : allVerses[currentIndex - 1];
    if (!adjacentVerse) return;

    const firstChapterVerse = direction > 0
      ? adjacentVerse
      : allVerses.find(verse => verse.book === adjacentVerse.book && verse.chapter === adjacentVerse.chapter);
    if (!firstChapterVerse) return;
    presentVerses([firstChapterVerse], true);
  };

  remoteBibleCommandRef.current = command => {
    if (command?.scope !== 'bible') return;
    if (command.action === 'select') {
      const bookId = Number(command.bookId);
      const chapter = Number(command.chapter);
      const verse = Number(command.verse);
      const book = books.find(item => item.id === bookId);
      if (!book || !allVerses.some(item => item.book === bookId && item.chapter === chapter && item.verse === verse)) return;
      pendingReferenceRef.current = { bookId, chapter, verseNumbers: [verse] };
      setSelectedBookId(bookId);
      setSelectedBookName(book.name);
      setSelectedChapter(chapter);
      setSelectedVerseNumbers([verse]);
      setMobileBiblePane('verses');
      return;
    }
    if (command.action === 'show') {
      const bookId = Number(command.bookId);
      const chapter = Number(command.chapter);
      const verse = Number(command.verse);
      const selected = allVerses.find(item => item.book === bookId && item.chapter === chapter && item.verse === verse);
      if (!selected) return;
      const sequence = [selected];
      setPresentedVerses(sequence);
      setPracticeMode(false);
      setLiveSong(null);
      rememberPresentation(sequence);
      projectBible(sequence, { translationName: selectedBibleTranslationName });
      return;
    }
    if (command.action === 'hide') {
      setPresentedVerses([]);
      setLiveSong(null);
      const current = localStorage.getItem('bibleProjectionData');
      if (current) {
        try {
          const projection = JSON.parse(current);
          localStorage.setItem('bibleProjectionData', JSON.stringify({ ...projection, verses: [], referenceOnly: false, description: '' }));
        } catch { /* ignore invalid projection data */ }
      }
      return;
    }
    if (command.action === 'next') bibleKeyboardActionsRef.current.stepPresentedVerse(1);
    if (command.action === 'previous') bibleKeyboardActionsRef.current.stepPresentedVerse(-1);
  };

  const searchBible = (event: React.FormEvent) => {
    event.preventDefault();
    const terms = [...new Set(bibleSearchWords(searchText.trim()))];
    if (terms.length === 0) {
      setSearchResults([]);
      setSearchMessage('Enter a word or phrase to search the Bible.');
      return;
    }
    const phrase = terms.join(' ');
    const result = allVerses.filter(verse => {
      if (searchTestament === 'old' && verse.book > 39) return false;
      if (searchTestament === 'new' && verse.book <= 39) return false;
      if (searchBookId !== 'all' && verse.book !== Number(searchBookId)) return false;
      const words = bibleSearchWords(verse.text);
      if (searchMode === 'exact') return words.join(' ').includes(phrase);
      const wordSet = new Set(words);
      return searchMode === 'all' ? terms.every(term => wordSet.has(term)) : terms.some(term => wordSet.has(term));
    });
    setSearchResults(result.slice(0, 200));
    setSearchMessage(result.length > 200 ? `${result.length} matches found. Showing the first 200; narrow your search to see fewer results.` : `${result.length} ${result.length === 1 ? 'verse' : 'verses'} found.`);
  };

  const bibleKeyboardActionsRef = useRef({ presentVerses, stepPresentedVerse, stepPresentedChapter });
  bibleKeyboardActionsRef.current = { presentVerses, stepPresentedVerse, stepPresentedChapter };
  const quickLookupActionsRef = useRef({ chooseQuickBook, chooseQuickChapter, chooseQuickVerse });
  quickLookupActionsRef.current = { chooseQuickBook, chooseQuickChapter, chooseQuickVerse };

  useEffect(() => {
    const handleVoiceNavigation = (event: Event) => {
      if (!autoProjectBible || !isProjecting || practiceMode || presentedVerses.length === 0 || liveSong) return;
      const intent = (event as CustomEvent<{ direction?: unknown; unit?: unknown }>).detail;
      if (intent?.direction !== -1 && intent?.direction !== 1) return;
      if (intent.unit === 'verse') bibleKeyboardActionsRef.current.stepPresentedVerse(intent.direction);
      if (intent.unit === 'chapter') bibleKeyboardActionsRef.current.stepPresentedChapter(intent.direction);
    };
    window.addEventListener('stage-timer-bible-navigation-request', handleVoiceNavigation);
    return () => window.removeEventListener('stage-timer-bible-navigation-request', handleVoiceNavigation);
  }, [autoProjectBible, isProjecting, liveSong, practiceMode, presentedVerses.length]);

  useEffect(() => {
    if (innerTab !== 'bible') return;
    return window.electronAPI?.onBibleProjectionNavigate?.(direction => {
      if (projectionActive) bibleKeyboardActionsRef.current.stepPresentedVerse(direction);
    });
  }, [innerTab, projectionActive]);

  useEffect(() => {
    if (innerTab !== 'songs') return;
    return window.electronAPI?.onBibleProjectionNavigate?.(direction => {
      songKeyboardActionsRef.current(direction);
    });
  }, [innerTab]);

  // When the projection window is focused, it intercepts all keyboard input.
  // This listener receives forwarded keypresses from the projection window and
  // re-dispatches them on this window so the quick-lookup handler picks them up.
  useEffect(() => {
    if (innerTab !== 'bible') return;
    return window.electronAPI?.onBibleProjectionKey?.(key => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    });
  }, [innerTab]);

  useEffect(() => {
    if (innerTab !== 'bible') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const editing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setBibleTool('search');
        window.setTimeout(() => searchTextRef.current?.focus(), 0);
        return;
      }
      if (quickLookupOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setQuickLookupOpen(false);
          setQuickLookupStage('book');
          setQuickLookupQuery('');
          return;
        }
        if (event.key === 'Backspace') {
          event.preventDefault();
          if (quickLookupQuery) setQuickLookupQuery(query => query.slice(0, -1));
          else if (quickLookupStage === 'verse') setQuickLookupStage('chapter');
          else if (quickLookupStage === 'chapter') {
            setQuickLookupStage('book');
            setQuickLookupBook(null);
          }
          return;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          if (quickLookupStage === 'chapter') {
            const chapter = Number(quickLookupQuery);
            if (chapters.includes(chapter)) quickLookupActionsRef.current.chooseQuickChapter(chapter);
          } else if (quickLookupStage === 'verse' && event.key === 'Enter') {
            const verse = Number(quickLookupQuery);
            if (chapterVerses.some(item => item.verse === verse)) quickLookupActionsRef.current.chooseQuickVerse(verse, true, true);
          } else if (quickLookupStage === 'book') {
            const query = normalizeBookQuery(quickLookupQuery);
            const exact = books.find(book => [book.name, bookAbbreviation[book.name] || '', ...(bookAliases[book.name] || [])].some(name => normalizeBookQuery(name) === query));
            if (exact) quickLookupActionsRef.current.chooseQuickBook(exact);
          }
          return;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const candidates = quickLookupStage === 'book'
            ? quickBookMatches
            : quickLookupStage === 'chapter'
              ? quickLookupChapterCandidates
              : quickLookupVerseCandidates.map(verse => verse.verse);
          if (candidates.length > 0) {
            const current = quickLookupStage === 'book'
              ? quickBookMatches.findIndex(book => book.id === quickLookupBook?.id)
              : quickLookupStage === 'chapter'
                ? quickLookupChapterCandidates.indexOf(selectedChapter ?? -1)
                : quickLookupVerseCandidates.findIndex(verse => selectedVerseNumbers.includes(verse.verse));
            const next = (Math.max(0, current) + (event.key === 'ArrowDown' ? 1 : -1) + candidates.length) % candidates.length;
            if (quickLookupStage === 'book') quickLookupActionsRef.current.chooseQuickBook(quickBookMatches[next]);
            else if (quickLookupStage === 'chapter') {
              setSelectedChapter(quickLookupChapterCandidates[next]);
              setQuickLookupQuery(String(quickLookupChapterCandidates[next]));
            }
            else quickLookupActionsRef.current.chooseQuickVerse(quickLookupVerseCandidates[next].verse);
          }
          return;
        }
        if (event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) {
          event.preventDefault();
          if (quickLookupStage === 'book') {
            const query = quickLookupQuery + event.key;
            setQuickLookupQuery(query);
            const normalized = normalizeBookQuery(query);
            const exact = books.find(book => [book.name, bookAbbreviation[book.name] || '', ...(bookAliases[book.name] || [])].some(name => normalizeBookQuery(name) === normalized));
            if (exact) quickLookupActionsRef.current.chooseQuickBook(exact);
          } else if (/^\d$/.test(event.key)) {
            const query = quickLookupQuery + event.key;
            setQuickLookupQuery(query);
            if (quickLookupStage === 'chapter') {
              const normalizedQuery = query.replace(/^0+(?=\d)/, '');
              const exactChapter = chapters.find(chapter => chapter === Number(query));
              const hasLongerMatch = !query.startsWith('0') && chapters.some(chapter => {
                const chapterText = String(chapter);
                return chapterText.startsWith(normalizedQuery) && chapterText.length > normalizedQuery.length;
              });
              if (exactChapter !== undefined) {
                setSelectedChapter(exactChapter);
                if (query.startsWith('0') || !hasLongerMatch) quickLookupActionsRef.current.chooseQuickChapter(exactChapter);
              }
            } else {
              const normalizedQuery = query.replace(/^0+(?=\d)/, '');
              const exactVerse = chapterVerses.find(verse => verse.verse === Number(query));
              const hasLongerMatch = !query.startsWith('0') && chapterVerses.some(verse => {
                const verseText = String(verse.verse);
                return verseText.startsWith(normalizedQuery) && verseText.length > normalizedQuery.length;
              });
              if (exactVerse) {
                quickLookupActionsRef.current.chooseQuickVerse(exactVerse.verse, query.startsWith('0') || !hasLongerMatch);
              } else {
                const paddedVerse = query.startsWith('0')
                  ? chapterVerses.find(verse => verse.verse === Number(normalizedQuery))
                  : undefined;
                if (paddedVerse) quickLookupActionsRef.current.chooseQuickVerse(paddedVerse.verse);
                else if (!hasLongerMatch) {
                  const normalizedVerse = chapterVerses.find(verse => String(verse.verse) === normalizedQuery);
                  if (normalizedVerse) quickLookupActionsRef.current.chooseQuickVerse(normalizedVerse.verse);
                }
              }
            }
          }
        }
        return;
      }
      // Alphanumeric keys always open the quick lookup modal, even when focus is on a UI element.
      // This ensures navigation with arrow keys (which may move focus to buttons) doesn't break typing.
      if (editing) return;
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) {
        event.preventDefault();
        setBibleTool('browse');
        setQuickLookupOpen(true);
        setQuickLookupStage('book');
        setQuickLookupBook(null);
        setQuickLookupQuery(event.key);
        const normalized = normalizeBookQuery(event.key);
        const exact = books.find(book => [book.name, bookAbbreviation[book.name] || '', ...(bookAliases[book.name] || [])].some(name => normalizeBookQuery(name) === normalized));
        if (exact) chooseQuickBook(exact);
        return;
      }
      if (event.key === 'Escape' && practiceMode && presentedVerses.length > 0) {
        setPresentedVerses([]);
        setPracticeMode(false);
        return;
      }
      if (event.key === 'Escape' && isProjecting) {
        setPresentedVerses([]);
        setLiveSong(null);
        onCloseProjection();
        return;
      }
      if (event.key === 'Enter' || event.key === 'F5') {
        if (currentSelectedVerses.length > 0) {
          event.preventDefault();
          bibleKeyboardActionsRef.current.presentVerses();
        }
        return;
      }
      if ((isProjecting || (practiceMode && presentedVerses.length > 0)) && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        bibleKeyboardActionsRef.current.stepPresentedVerse(event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1);
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [books, chapterVerses, chapters, currentSelectedVerses, innerTab, isProjecting, onCloseProjection, practiceMode, presentedVerses, quickBookMatches, quickLookupBook?.id, quickLookupChapterCandidates, quickLookupOpen, quickLookupQuery, quickLookupStage, quickLookupVerseCandidates, selectedChapter, selectedVerseNumbers]);

  useEffect(() => {
    let active = true;
    void readStoredSongsDurable().then(songs => {
      if (!active) return;
      setSavedSongs(songs);
    }).catch(error => {
      console.error('Failed to load song library:', error);
    }).finally(() => {
      if (active) setSongsLoaded(true);
    });
    return () => { active = false; };
  }, []);

  // Song effects
  useEffect(() => {
    if (!songsLoaded) return;
    safeSetItem('bibleSongsLibrary', JSON.stringify(savedSongs));
    window.electronAPI?.remotePublish?.({
      songs: savedSongs.map(song => ({
        id: song.id,
        title: song.title,
        lyrics: song.lyrics,
        slides: song.slides?.map(slide => ({ ...slide, html: sanitizeSongHtml(slide.html) })),
        sourceUrl: song.sourceUrl,
        updatedAt: song.updatedAt,
      })),
    });
  }, [savedSongs, songsLoaded]);

  useEffect(() => {
    if (selectedSongId) safeSetItem('songEditorSelectedId', selectedSongId);
    else localStorage.removeItem('songEditorSelectedId');
  }, [selectedSongId]);

  useEffect(() => {
    safeSetItem('songEditorTitle', songTitle);
    safeSetItem('songEditorSlides', songSlides.map(slide => songHtmlToText(slide.html).trim()).join('\n\n'));
  }, [songTitle, songSlides]);

  useEffect(() => {
    if (songSourceUrl) safeSetItem('songEditorSourceUrl', songSourceUrl);
    else localStorage.removeItem('songEditorSourceUrl');
  }, [songSourceUrl]);

  useEffect(() => {
    setActiveSlide(idx => Math.min(idx, Math.max(0, songSlides.length - 1)));
  }, [songSlides.length]);

  useEffect(() => {
    if (previewedSongSlideIndex !== null && previewedSongSlideIndex >= songSlides.length) {
      setPreviewedSongSlideIndex(Math.max(0, songSlides.length - 1));
    }
  }, [previewedSongSlideIndex, songSlides.length]);

  const toggleVerseSelection = (verseNum: number) => {
    setSelectedVerseNumbers(prev =>
      prev.includes(verseNum)
        ? prev.filter(n => n !== verseNum)
        : [...prev, verseNum].sort((a, b) => a - b)
    );
  };

  const selectBibleTranslation = (id: string) => {
    setSelectedBibleTranslationId(id);
    localStorage.setItem('stageTimerBibleTranslation', id);
    window.dispatchEvent(new CustomEvent('stage-timer-bible-translation-changed', { detail: { id } }));
  };

  const filteredBooks = books.filter(b => b.name.toLowerCase().includes(bookFilter.toLowerCase()));
  const filteredSongs = useMemo(() => searchSongs(savedSongs, songSearch).filter(item=>!favoriteSongsOnly||songFavorites.includes(item.song.id)), [savedSongs, songSearch,favoriteSongsOnly,songFavorites]);

  const saveSong = () => {
    const title = songTitle.trim();
    if (!title) {
      setSongSaveMessage('Add a song title before saving.');
      return;
    }
    if (!songSlides.some(slide => songHtmlToText(slide.html).trim())) {
      setSongSaveMessage('Add lyrics before saving.');
      return;
    }
    const id = selectedSongId || `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const song = {
      id,
      title,
      lyrics: songSlides.map(slide => songHtmlToText(slide.html).trim()).join('\n\n'),
      slides: songSlides,
      sourceUrl: songSourceUrl || undefined,
      themeOverride: songTextTheme(songThemeOverride) || undefined,
      updatedAt: Date.now(),
    };
    const nextLibrary = savedSongs.some(item => item.id === id)
      ? savedSongs.map(item => item.id === id ? song : item)
      : [song, ...savedSongs];
    void persistStoredSongsDurable(nextLibrary).then(() => {
      setSavedSongs(nextLibrary);
      setSelectedSongId(id);
      setSongSaveMessage(`Saved "${title}".`);
    }).catch(error => {
      console.error('Failed to save song library:', error);
      setSongSaveMessage('Could not save this song. Check app storage and try again.');
    });
  };

  const hasUnsavedSong = () => {
    const saved = savedSongs.find(song=>song.id===selectedSongId);
    if(!saved) return Boolean(songTitle.trim()||songSlides.some(slide=>songHtmlToText(slide.html).trim()));
    return saved.title !== songTitle.trim() || JSON.stringify(savedSongSlides(saved)) !== JSON.stringify(songSlides) || JSON.stringify(songTextTheme(saved.themeOverride)) !== JSON.stringify(songThemeOverride);
  };
  const songConfirmation = useRef<Promise<boolean> | null>(null);
  const confirmSongChange = async () => {
    if (!hasUnsavedSong()) return true;
    if (!songConfirmation.current) {
      const pending = confirmAction('You have unsaved lyrics or slide edits. Discard these changes?', { title: 'Unsaved song', confirmLabel: 'Discard changes' });
      songConfirmation.current = pending;
      void pending.finally(() => { if (songConfirmation.current === pending) songConfirmation.current = null; });
    }
    return songConfirmation.current;
  };
  const startNewSong = async (force = false) => {
    if (!force && !(await confirmSongChange())) return;
    setSelectedSongId(null);
    setSongTitle('');
    setSongSourceUrl('');
    setSongSlides([{ ...DEFAULT_SONG_SLIDE }]);
    setSongThemeOverride(null);
    setSongEditorCollapsed(false);
    setActiveSlide(0);
    setPreviewedSongSlideIndex(null);
    setEditorSyncKey(key => key + 1);
    setSongSaveMessage('');
  };

  const openSong = async (song: SavedSong) => {
    if (song.id===selectedSongId) return true;
    if(!(await confirmSongChange())) return false;
    setSelectedSongId(song.id);
    setSongTitle(song.title);
    setSongSourceUrl(song.sourceUrl || '');
    setSongSlides(savedSongSlides(song));
    setSongThemeOverride(songTextTheme(song.themeOverride));
    setSongEditorCollapsed(true);
    setActiveSlide(0);
    setPreviewedSongSlideIndex(null);
    setEditorSyncKey(key => key + 1);
    setSongSaveMessage('');
    return true;
  };

  const presentSavedSongFromFirstSlide = async (song: SavedSong) => {
    const slides = savedSongSlides(song);
    const firstSlideIndex = slides.findIndex(slide => songHtmlToText(slide.html).trim());
    const title = song.title.trim();
    if (song.id===selectedSongId) {const first=songSlides.findIndex(slide=>songHtmlToText(slide.html).trim());if(first>=0)presentSongSlide(first);return;}
    if(!(await openSong(song))) return;
    if (!title) {
      setSongSaveMessage('Add a title before presenting this song.');
      return;
    }
    if (firstSlideIndex < 0) {
      setSongSaveMessage('This song has no lyrics to present.');
      return;
    }
    if (!hasValidDisplay) {
      setSongSaveMessage('Connect a projection display before presenting a song.');
      return;
    }
    projectSong(title, slides[firstSlideIndex], songTextTheme(song.themeOverride) || undefined);
    setActiveSlide(firstSlideIndex);
    setLiveSong({ title, slide: firstSlideIndex, songId: song.id, isEnd: false });
  };

  const deleteSong = async (song: SavedSong) => {
    if (!await confirmAction(`Delete "${song.title}" from the song library?`)) return;
    setSavedSongs(previous => previous.filter(item => item.id !== song.id));
    if (selectedSongId === song.id) startNewSong(true);
    setSongSaveMessage(`Deleted "${song.title}".`);
  };

  useEffect(() => {
    const handleRemoteSongLibraryUpdate = (event: Event) => {
      const detail = (event as CustomEvent<RemoteSongLibraryDetail>).detail;
      if (!Array.isArray(detail?.library)) return;
      const library = detail.library.filter(song =>
        song && typeof song.id === 'string' && typeof song.title === 'string' && typeof song.lyrics === 'string');
      setSavedSongs(library);
      if (detail.updatedSong?.id === selectedSongId) {
        setSongTitle(detail.updatedSong.title);
        setSongSourceUrl(detail.updatedSong.sourceUrl || '');
        setSongSlides(savedSongSlides(detail.updatedSong));
        setSongThemeOverride(songTextTheme(detail.updatedSong.themeOverride));
        setEditorSyncKey(key => key + 1);
        setSongSaveMessage(`Updated "${detail.updatedSong.title}" from the remote device.`);
      } else if (detail.deletedSongId && detail.deletedSongId === selectedSongId) {
        setSelectedSongId(null);
        setSongTitle('');
        setSongSourceUrl('');
        setSongSlides([{ ...DEFAULT_SONG_SLIDE }]);
        setSongThemeOverride(null);
        setSongEditorCollapsed(false);
        setActiveSlide(0);
        setEditorSyncKey(key => key + 1);
        setSongSaveMessage('');
      }
    };
    window.addEventListener('mediaguy:remote-song-library-updated', handleRemoteSongLibraryUpdate);
    return () => window.removeEventListener('mediaguy:remote-song-library-updated', handleRemoteSongLibraryUpdate);
  }, [selectedSongId]);

  const updateSongSlide = (index: number, patch: Partial<SongSlide>) => {
    setSongSlides(previous => previous.map((slide, slideIndex) => slideIndex === index ? { ...slide, ...patch } : slide));
    setSongSaveMessage('');
  };

  const handleSlideInput = (rawHtml: string, rawText: string, editor: HTMLDivElement) => {
    try {
      // Very large documents (e.g. pasted web pages) skip DOM parsing and
      // use the plain-text path so the editor can never freeze or crash.
      const parsedSlides = rawHtml.length > 500000
        ? splitSongDocument('', rawText, songSlides)
        : splitSongDocument(rawHtml, rawText, songSlides);
      setSongSlides(parsedSlides.length ? parsedSlides : [{ ...DEFAULT_SONG_SLIDE }]);
      setActiveSlide(index => Math.min(index, Math.max(0, parsedSlides.length - 1)));
      let stanzaIndex = 0;
      for (const block of Array.from(editor.querySelectorAll<HTMLElement>('div, p'))) {
        if (!block.textContent?.trim()) {
          block.removeAttribute('data-song-stanza');
          stanzaIndex += 1;
        } else {
          block.dataset.songStanza = String(stanzaIndex);
        }
      }
      setSongSaveMessage('');
    } catch {
      // Last-resort plain-text fallback: keep the typed/pasted words, drop
      // formatting, and never let an editor error blank the whole app.
      const fallbackText = (editor.innerText || rawText || '').slice(0, 500000);
      const fallbackSlides = fallbackText.split(/\n\s*\n/).map(part => ({ ...DEFAULT_SONG_SLIDE, html: escapeSongHtml(part) }));
      setSongSlides(fallbackSlides.length ? fallbackSlides : [{ ...DEFAULT_SONG_SLIDE }]);
      setSongSaveMessage('');
    }
  };

  const applyRichFormat = (command: 'bold' | 'italic' | 'underline' | 'foreColor', value?: string) => {
    const editor = slideEditorRef.current;
    if (!editor) return;
    const selection = window.getSelection();
    if (songSelectionRef.current && selection) {
      selection.removeAllRanges();
      selection.addRange(songSelectionRef.current);
    }
    editor.focus();
    if (command === 'foreColor') document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(command, false, value);
    handleSlideInput(editor.innerHTML, editor.innerText, editor);
    songSelectionRef.current = null;
  };

  const rememberSongSelection = () => {
    try {
      const editor = slideEditorRef.current;
      const selection = window.getSelection();
      if (!editor || !selection?.rangeCount || !selection.anchorNode || !editor.contains(selection.anchorNode)) return;
      const range = selection.getRangeAt(0);
      songSelectionRef.current = range.cloneRange();
      const prefix = document.createElement('div');
      const prefixRange = document.createRange();
      prefixRange.selectNodeContents(editor);
      prefixRange.setEnd(range.startContainer, range.startOffset);
      prefix.appendChild(prefixRange.cloneContents());
      const stanzaIndex = Array.from(prefix.querySelectorAll('div, p')).filter(block => !block.textContent?.trim()).length;
      const selectedIndex = Math.min(stanzaIndex, Math.max(0, songSlides.length - 1));
      setActiveSlide(selectedIndex);
      if (previewedSongSlideIndex !== null) setPreviewedSongSlideIndex(selectedIndex);
    } catch { /* selection tracking is best-effort only */ }
  };

  const jumpToStanza = (index: number) => {
    setActiveSlide(index);
    const editor = slideEditorRef.current;
    const stanza = editor?.querySelector<HTMLElement>(`[data-song-stanza="${index}"]`);
    if (!editor || !stanza) return;
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(stanza);
    range.collapse(true);
    editor.focus();
    selection?.removeAllRanges();
    selection?.addRange(range);
    songSelectionRef.current = range.cloneRange();
    stanza.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  const addSongSlide = () => {
    setSongSlides(previous => [...previous, { ...DEFAULT_SONG_SLIDE }]);
    setActiveSlide(songSlides.length);
    setEditorSyncKey(key=>key+1);
    setSongSaveMessage('');
  };

  const modifySlide = async (action: 'up'|'down'|'duplicate'|'remove') => {
    if (isProjecting && liveSong?.songId===selectedSongId && liveSong?.title===songTitle) return;
    const next = [...songSlides];
    const index = Math.max(0,Math.min(activeSlide,next.length-1));
    let selected=index;
    if(action==='up' && index>0){[next[index-1],next[index]]=[next[index],next[index-1]];selected=index-1;}
    if(action==='down'&&index<next.length-1){[next[index+1],next[index]]=[next[index],next[index+1]];selected=index+1;}
    if(action==='duplicate'){next.splice(index+1,0,{...next[index]});selected=index+1;}
    if(action==='remove'){if(!await confirmAction('Remove the selected slide?'))return;next.splice(index,1);selected=Math.max(0,Math.min(index,next.length-1));}
    setSongSlides(next.length?next:[{...DEFAULT_SONG_SLIDE}]);setActiveSlide(selected);setPreviewedSongSlideIndex(null);setEditorSyncKey(key=>key+1);setSongSaveMessage('');
  };
  const loadOnlineHymn = async (resource: OnlineResource) => {
    if (!(await confirmSongChange())) return;
    setOnlineResourceLoadingPath(resource.path);
    setOnlineResourcesError('');
    try {
      const html = await getRhemaResourceHtml('hymns', '', resource.path);
      const hymn = parseGetRhemaHymnLyrics(html);
      if (!hymn.lyrics) throw new Error('No verse, chorus, or refrain text was found on the hymn page. Open the source page to review it.');
      setSongTitle(hymn.title || resource.title);
      setSongSourceUrl(`https://getrhema.net${resource.path}`);
      setSongSlides(legacySlides(hymn.lyrics));
      setSongThemeOverride(null);
      setSongEditorCollapsed(false);
      setSelectedSongId(null);
      setActiveSlide(0);
      setEditorSyncKey(key => key + 1);
      setSongSaveMessage('Hymn imported. Cross-check the lyrics and slides, then save.');
      setShowOnlineResources(false);
      setInnerTab('songs');
    } catch (error) {
      setOnlineResourcesError(error instanceof Error ? error.message : 'Could not load this hymn.');
    } finally {
      setOnlineResourceLoadingPath('');
    }
  };

  const openManualResource = (resource: OnlineResource) => {
    const url = `https://getrhema.net${resource.path}`;
    if (window.electronAPI?.openExternalUrl) window.electronAPI.openExternalUrl(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  const presentSongSlide = (index: number) => {
    const title = songTitle.trim();
    const isEndCue = index === songSlides.length;
    const sourceSlideIndex = isEndCue ? lastPresentationSlideIndex : index;
    const sourceSlide = sourceSlideIndex === undefined ? undefined : songSlides[sourceSlideIndex];
    const slide = isEndCue && sourceSlide ? { ...sourceSlide, html: '' } : sourceSlide;
    if (!title || !slide || (!isEndCue && !songHtmlToText(slide.html).trim())) return;
    if (!hasValidDisplay) {
      setSongSaveMessage('Connect a projection display before presenting a slide.');
      return;
    }
    projectSong(title, slide, songThemeOverride || undefined);
    if (!isEndCue) setActiveSlide(index);
    setLiveSong({ title, slide: index, songId: selectedSongId, isEnd: isEndCue });
  };

  const presentActiveSongSlide = () => presentSongSlide(activeSlide);

  const previewSongSlide = (index: number) => {
    const slide = songSlides[index];
    if (!slide || !songHtmlToText(slide.html).trim()) return;
    setPreviewedSongSlideIndex(index);
    setActiveSlide(index);
  };

  const previewActiveSongSlide = () => previewSongSlide(activeSlide);
  const setSongPreviewSlide = (index: number) => {
    const nextIndex = Math.max(0, Math.min(songSlides.length - 1, index));
    setPreviewedSongSlideIndex(nextIndex);
    setActiveSlide(nextIndex);
  };

  const stepLiveSong = (direction: -1 | 1) => {
    if (!liveSong || liveSong.title !== songTitle.trim() || liveSong.songId !== selectedSongId) return;
    const currentIndex: SongPresentationIndex = liveSong.isEnd ? 'end' : liveSong.slide;
    const nextIndex = getNextSongPresentationIndex(presentationSlideIndices, currentIndex, direction);
    if (nextIndex === null) return;
    const isEndCue = nextIndex === 'end';
    const slideIndex = isEndCue ? songSlides.length : nextIndex;
    const sourceSlideIndex = isEndCue ? lastPresentationSlideIndex : nextIndex;
    const sourceSlide = sourceSlideIndex === undefined ? undefined : songSlides[sourceSlideIndex];
    const slide = isEndCue && sourceSlide ? { ...sourceSlide, html: '' } : sourceSlide;
    if (!slide) return;
    projectSong(liveSong.title, slide, songThemeOverride || undefined);
    if (!isEndCue) setActiveSlide(slideIndex);
    setLiveSong({ title: liveSong.title, slide: slideIndex, songId: liveSong.songId, isEnd: isEndCue });
  };

  const songKeyboardActionsRef = useRef<(direction: -1 | 1) => void>(() => undefined);
  songKeyboardActionsRef.current = stepLiveSong;

  const clearSongOutput = () => {
    clearProjection();
    setLiveSong(null);
  };

  const isSelectedSongLive = Boolean(isProjecting && liveSong && liveSong.title === songTitle.trim() && liveSong.songId === selectedSongId);
  const livePresentationIndex: SongPresentationIndex | null = isSelectedSongLive && liveSong ? (liveSong.isEnd ? 'end' : liveSong.slide) : null;
  const presenterCue = livePresentationIndex === null ? null : getSongPresenterCue(presentationSlideIndices, livePresentationIndex);
  const liveSlidePosition = liveSong ? presentationSlideIndices.indexOf(liveSong.slide) : -1;
  const liveSongStatus = isSelectedSongLive && liveSong
    ? liveSong.isEnd
      ? `LIVE · ${liveSong.title} · END`
      : liveSlidePosition >= 0
        ? `LIVE · ${liveSong.title} · ${liveSlidePosition + 1} / ${presentationSlideIndices.length}`
        : `LIVE · ${liveSong.title}`
    : hasValidDisplay ? 'Output ready' : 'Connect a display';

  useEffect(() => {
    if (innerTab !== 'songs') return;
    const handleSongKeys = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))) return;
      if (event.key === 'ArrowLeft' && songSlides.length > 0) {
        event.preventDefault();
        if (liveSong) songKeyboardActionsRef.current(-1);
        else setActiveSlide(index => Math.max(0, index - 1));
      } else if (event.key === 'ArrowRight' && songSlides.length > 0) {
        event.preventDefault();
        if (liveSong) songKeyboardActionsRef.current(1);
        else setActiveSlide(index => Math.min(songSlides.length - 1, index + 1));
      } else if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
        event.preventDefault();
        const title = songTitle.trim();
        const slide = songSlides[activeSlide];
        if (title && slide && songHtmlToText(slide.html).trim()) {
          if (hasValidDisplay) {
            projectSong(title, slide, songThemeOverride || undefined);
            setLiveSong({ title, slide: activeSlide, songId: selectedSongId, isEnd: false });
          } else {
            setPreviewedSongSlideIndex(activeSlide);
          }
        }
      } else if (event.key === 'Escape' && isProjecting) {
        event.preventDefault();
        clearProjection();
        setLiveSong(null);
      }
    };
    window.addEventListener('keydown', handleSongKeys);
    return () => window.removeEventListener('keydown', handleSongKeys);
  }, [innerTab, songSlides, activeSlide, songTitle, hasValidDisplay, isProjecting, projectSong, clearProjection, liveSong, selectedSongId, songThemeOverride]);

  return (
    <div className="flex flex-col h-full min-h-0 bg-gray-900 text-white">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-700 bg-[#111827] px-2 py-2" aria-label="Bible and songs workspace">
        <div className="flex shrink-0 rounded border border-gray-700 bg-gray-950 p-0.5">
          <button type="button" onClick={() => setInnerTab('bible')} aria-label="Bible workspace tab" aria-pressed={innerTab === 'bible'} className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-xs font-bold ${innerTab === 'bible' ? 'bg-cyan-700 text-white' : 'text-gray-400 hover:text-white'}`}><BookOpen size={14} /> Bible</button>
          <button type="button" onClick={() => setInnerTab('songs')} aria-label="Songs workspace tab" aria-pressed={innerTab === 'songs'} className={`inline-flex h-8 items-center gap-1.5 rounded px-3 text-xs font-bold ${innerTab === 'songs' ? 'bg-cyan-700 text-white' : 'text-gray-400 hover:text-white'}`}><Music size={14} /> Songs</button>
        </div>

        <button
          type="button"
          onClick={() => setShowAutoDetectDrawer(true)}
          aria-label="Open Auto Detect and transcription panel"
          aria-expanded={showAutoDetectDrawer}
          aria-pressed={bibleAutoDetectEnabled}
          className={`group inline-flex h-9 items-center gap-2 rounded px-3 text-xs font-bold transition-colors ${isTranscribing || detectLiveStatus.isListening ? 'bg-emerald-700 text-white shadow-[0_0_0_1px_rgba(52,211,153,.35)]' : bibleAutoDetectEnabled ? 'bg-slate-800 text-slate-200 hover:bg-slate-700' : 'bg-slate-900 text-slate-500 hover:text-slate-300'}`}
        >
          {isTranscribing || detectLiveStatus.isListening ? <Radio size={14} className="animate-pulse" /> : <Mic size={14} />}
          <span>{isTranscribing || detectLiveStatus.isListening ? 'Auto detect live' : bibleAutoDetectEnabled ? 'Auto detect' : 'Auto detect off'}</span>
          <span className="flex h-4 w-10 items-end gap-px overflow-hidden rounded-sm bg-black/30 px-1 py-0.5" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => <span key={index} className={`flex-1 rounded-sm transition-all ${index < Math.round(detectLiveStatus.inputLevel * 8) ? 'bg-emerald-300' : 'bg-slate-600'}`} style={{ height: `${35 + index * 7}%` }} />)}
          </span>
        </button>

        {(isTranscribing || detectLiveStatus.isListening) && (
          <label className="inline-flex h-8 items-center gap-1.5 rounded border border-emerald-800/70 bg-emerald-950/50 px-2 text-[10px] font-semibold text-emerald-100" title="Adjust the peak input sensitivity shown by the microphone meter">
            <Volume2 size={12} /> Peak
            <input type="range" min="0.5" max="3" step="0.1" value={peakSensitivity} onChange={event => updatePeakSensitivity(Number(event.target.value))} className="w-16 accent-emerald-400" aria-label="Peak microphone sensitivity" />
            <span className="w-7 text-right font-mono">{peakSensitivity.toFixed(1)}x</span>
          </label>
        )}

        <button type="button" onClick={() => setShowInternetInfo(true)} aria-haspopup="dialog" aria-label="Internet connection information" className={`inline-flex h-8 items-center gap-1.5 rounded px-2 text-[10px] font-semibold ${detectLiveStatus.internetStatus === 'offline' ? 'bg-rose-950/60 text-rose-200' : detectLiveStatus.internetStatus === 'online' ? 'bg-emerald-950/60 text-emerald-200' : 'bg-slate-800 text-slate-400'} hover:ring-1 hover:ring-white/20`} title="Click for internet connection information">
          {detectLiveStatus.internetStatus === 'offline' ? <WifiOff size={12} /> : <Wifi size={12} />}
          {detectLiveStatus.internetStatus === 'offline' ? 'Offline' : detectLiveStatus.internetStatus === 'online' ? 'Internet' : detectLiveStatus.internetStatus === 'checking' ? 'Checking' : 'Not checked'}
        </button>

        <button
          type="button"
          onClick={() => setShowAutoDetectHistory(true)}
          aria-haspopup="dialog"
          aria-label={`Auto detect history, ${autoDetectHistory.length} detected references this session`}
          className="inline-flex h-8 items-center gap-1.5 rounded bg-slate-800 px-2 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
          title="Review Bible references detected during this session"
        >
          <History size={12} /> Auto detect history
          <span className="rounded-full bg-slate-950/70 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">{autoDetectHistory.length}</span>
        </button>

        {bibleAutoDetectEnabled && (isTranscribing || detectLiveStatus.isListening) && (
          <button
            type="button"
            aria-pressed={autoProjectBible}
            aria-label={autoProjectBible ? 'Disable Auto Project' : 'Enable Auto Project'}
            title={autoProjectBible ? 'Auto Project is on; click to turn it off' : 'Auto Project is off; click to turn it on'}
            onClick={() => onAutoProjectBibleChange(!autoProjectBible)}
            className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 text-[10px] font-bold transition-colors ${autoProjectBible ? 'border-emerald-500/70 bg-emerald-950 text-emerald-100 shadow-[0_0_10px_rgba(16,185,129,.25)]' : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500 hover:bg-slate-700'}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${autoProjectBible ? 'animate-pulse bg-emerald-300' : 'bg-slate-500'}`} />
            <span>Auto Project</span>
            <span className={`rounded px-1 py-0.5 text-[8px] uppercase tracking-wide ${autoProjectBible ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-700 text-slate-400'}`}>
              {autoProjectBible ? 'On' : 'Off'}
            </span>
          </button>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {sharedTimerDisplay && <TimerVisibilityButtons compact onChange={onTimerVisibilityChange}/>}
          <button type="button" onClick={onOpenDisplaySettings} title="Open shared display and background settings" aria-label="Display and background settings" className="inline-flex h-8 max-w-44 items-center gap-1.5 truncate rounded bg-gray-800 px-2.5 text-[10px] font-semibold text-gray-200 hover:bg-gray-700"><Monitor size={13} className="shrink-0" />{selectedDisplayLabel || 'Assign presentation screen'}</button>
          {innerTab === 'songs' && (
            <button type="button" onClick={() => setShowSongThemePanel(open => !open)} aria-expanded={showSongThemePanel} className={`inline-flex h-8 items-center gap-1.5 rounded px-2.5 text-[10px] font-semibold ${songThemeOverride ? 'bg-violet-800 text-violet-100' : 'bg-gray-800 text-gray-200 hover:bg-gray-700'}`}>
                <Settings2 size={13} /> {songThemeOverride ? 'Custom song text' : 'General text style'}
            </button>
          )}
          <button type="button" onClick={onOpenDisplaySettings} title="Shared display and background settings" aria-label="Display and background settings" className="inline-flex h-8 items-center gap-1.5 rounded bg-cyan-900/70 px-2.5 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-800"><Settings2 size={13} /> Display settings</button>
          <HelpShortcut section={innerTab === 'songs' ? 'songs' : 'bible'} label={innerTab === 'songs' ? 'Songs help' : 'Bible help'} />
        </div>
      </header>
      {!hasValidDisplay && externalDisplays.length > 0 && !displayNoticeDismissed && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-800/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-100" role="status">
          <Monitor size={14} className="shrink-0 text-amber-300" />
          <span className="min-w-0 flex-1">No presentation screen is assigned for Bible and Songs - verses and lyrics will preview on this screen until you assign one.</span>
          <button type="button" onClick={onOpenDisplaySettings} className="inline-flex h-7 items-center gap-1.5 rounded bg-amber-600 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-amber-500">Assign presentation screen</button>
          <button type="button" onClick={onRefreshDisplays} className="inline-flex h-7 items-center gap-1.5 rounded border border-amber-800 px-2.5 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-950">Detect screens</button>
          <button type="button" onClick={dismissDisplayNotice} aria-label="Dismiss presentation screen notice" className="grid h-7 w-7 place-items-center rounded text-amber-300 transition-colors hover:bg-amber-900/60 hover:text-white"><X size={14} /></button>
        </div>
      )}
      {innerTab === 'songs' && showSongThemePanel && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-violet-900/60 bg-violet-950/30 px-3 py-2">
          <span className="text-[10px] font-bold uppercase text-violet-200">Song text style</span>
          <button type="button" onClick={() => setSongThemeOverride(null)} aria-pressed={!songThemeOverride} className={`h-8 rounded px-3 text-[10px] font-bold ${!songThemeOverride ? 'bg-violet-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Use general theme</button>
          <button type="button" onClick={() => setSongThemeOverride(previous => songTextTheme(previous) || { textColor: projectionSettings.textColor })} aria-pressed={Boolean(songThemeOverride)} className={`h-8 rounded px-3 text-[10px] font-bold ${songThemeOverride ? 'bg-violet-700 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>Custom text color</button>
          {songThemeOverride && (
            <label className="flex h-8 items-center gap-1.5 rounded border border-violet-800/60 bg-slate-950 px-2 text-[10px] text-violet-100">Text color <input type="color" value={songThemeOverride.textColor || '#ffffff'} onChange={event => setSongThemeOverride({ textColor: event.target.value })} className="h-5 w-5 border-0 bg-transparent p-0" /></label>
          )}
        </div>
      )}
      {bibleLoadError && <p role="alert" className="shrink-0 border-b border-rose-700/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">{bibleLoadError}</p>}

      {showInternetInfo && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setShowInternetInfo(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="internet-info-title" className="w-full max-w-md border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2"><Wifi size={17} className="text-cyan-300" /><h2 id="internet-info-title" className="text-sm font-bold">Internet connection</h2></div>
              <button type="button" onClick={() => setShowInternetInfo(false)} aria-label="Close internet information" className="grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white"><X size={15} /></button>
            </header>
            <div className="space-y-3 p-4 text-xs leading-relaxed text-slate-300">
              <p><strong className="text-slate-100">Why it matters:</strong> live speech recognition uses Google’s speech service and needs an internet connection. Browsing online hymns and manuals also needs internet.</p>
              <p>Your downloaded Bible translations and saved songs remain available offline.</p>
              <p role="status" aria-live="polite" className={`rounded border px-3 py-2 ${detectLiveStatus.internetStatus === 'online' ? 'border-emerald-800 bg-emerald-950/40 text-emerald-200' : detectLiveStatus.internetStatus === 'offline' ? 'border-rose-800 bg-rose-950/40 text-rose-200' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
                {detectLiveStatus.internetStatus === 'checking'
                  ? 'Internet: Checking…'
                  : detectLiveStatus.internetStatus === 'unchecked'
                    ? 'Internet: Not checked yet'
                    : detectLiveStatus.internetStatus === 'online' ? 'Internet: Available' : 'Internet: Unavailable'}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowInternetInfo(false)} className="h-9 rounded border border-slate-700 px-3 text-xs font-semibold text-slate-300 hover:bg-slate-800">Close</button>
                <button type="button" disabled={detectLiveStatus.internetStatus === 'checking'} onClick={() => {
                  setDetectLiveStatus(previous => ({ ...previous, internetStatus: 'checking', status: 'Checking internet connection…' }));
                  window.dispatchEvent(new Event('stage-timer-check-internet'));
                }} className="inline-flex h-9 items-center gap-1.5 rounded bg-cyan-700 px-3 text-xs font-bold text-white hover:bg-cyan-600 disabled:cursor-wait disabled:opacity-50">
                  {detectLiveStatus.internetStatus === 'checking' ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {detectLiveStatus.internetStatus === 'checking' ? 'Checking…' : 'Check again'}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {showAutoDetectHistory && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowAutoDetectHistory(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="auto-detect-history-title" className="flex max-h-[85vh] w-full max-w-xl flex-col border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div>
                <h2 id="auto-detect-history-title" className="text-sm font-bold">Auto detect history</h2>
                <p className="mt-0.5 text-[10px] text-slate-400">{autoDetectHistory.length} unique reference{autoDetectHistory.length === 1 ? '' : 's'} detected this session</p>
              </div>
              <button type="button" onClick={() => setShowAutoDetectHistory(false)} aria-label="Close auto detect history" className="grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white"><X size={15} /></button>
            </header>
            {autoDetectHistory.length === 0 ? (
              <p className="p-5 text-sm text-slate-400">Detected Bible references will appear here, whether or not you choose to display them.</p>
            ) : (
              <>
                <label className="mx-3 mt-3 flex h-9 shrink-0 items-center gap-2 border border-slate-700 bg-slate-900 px-2.5 text-slate-400">
                  <Search size={14} className="shrink-0" />
                  <input value={autoDetectHistorySearch} onChange={event => setAutoDetectHistorySearch(event.target.value)} aria-label="Search auto detect history" placeholder="Search detected passages…" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-slate-500" />
                  {autoDetectHistorySearch && <button type="button" onClick={() => setAutoDetectHistorySearch('')} aria-label="Clear history search" className="text-slate-400 hover:text-white"><X size={13} /></button>}
                </label>
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {filteredAutoDetectHistory.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">No detected references match that search.</p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                      {filteredAutoDetectHistory.map(reference => (
                        <li key={reference.id}>
                          <button type="button" onClick={() => jumpToDetectedReference(reference)} className="w-full min-w-0 rounded border border-slate-800 bg-slate-900/70 p-2.5 text-left hover:border-cyan-700 hover:bg-slate-900">
                            <span className="flex items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-xs font-semibold text-white">{reference.label}</span>
                              {reference.occurrences > 1 && <span className="shrink-0 rounded bg-cyan-950 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">x{reference.occurrences}</span>}
                            </span>
                            <span className="mt-1 flex items-center justify-between gap-2 text-[9px] text-slate-500">
                              <span className="truncate">{reference.translationName}</span>
                              <time className="shrink-0">{new Date(reference.detectedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Bible Tab Content */}
      {innerTab === 'bible' && (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <nav className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-gray-700 bg-gray-900 px-2 py-1" aria-label="Bible tools">
            {([
              ['browse', BookOpen, 'Bible'],
              ['search', Search, 'Search'],
              ['history', History, `History${bibleHistory.length ? ` · ${bibleHistory.length}` : ''}`],
            ] as const).map(([tool, Icon, label]) => (
              <button key={tool} type="button" onClick={() => {setFavoritesOnly(false);setBibleTool(tool);}} aria-pressed={bibleTool === tool} className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded px-2.5 text-xs font-bold transition-colors ${bibleTool === tool ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-800 hover:text-white'}`}>
                <Icon size={14} /> {label}
              </button>
            ))}
            <button className="rounded px-2 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800" disabled={!currentSelectedVerses.length} onClick={()=>toggleBibleFavorite(currentSelectedVerses)}>☆ Save passage</button><button className="rounded px-2 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800" onClick={()=>{setFavoritesOnly(true);setBibleTool('history');}}>Favorites ({bibleFavorites.length})</button>
            <span className="ml-auto hidden items-center gap-1 whitespace-nowrap px-2 text-[10px] text-gray-500 xl:inline-flex"><Keyboard size={12} /> Type to jump</span>
            <select aria-label="Bible version" value={selectedBibleTranslationId} onChange={event => selectBibleTranslation(event.target.value)} className="ml-auto h-8 max-w-40 shrink-0 rounded border border-gray-700 bg-gray-950 px-2 text-[10px] font-bold text-gray-200">
              {availableBibleTranslations.map(translation => <option key={translation.id} value={translation.id}>{translation.name}</option>)}
            </select>
          </nav>

          {quickLookupOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) { setQuickLookupOpen(false); setQuickLookupStage('book'); setQuickLookupQuery(''); } }}>
              <section role="dialog" aria-modal="true" aria-label="Quick Bible passage lookup" className="relative w-full max-w-2xl overflow-hidden border border-slate-600 bg-slate-950 text-center text-slate-100 shadow-2xl shadow-black/60">
                <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-5 py-3">
                  <div className="flex items-center gap-2 text-left">
                    <BookOpen size={16} className="text-cyan-300" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Quick Bible lookup</span>
                  </div>
                  <button type="button" onClick={() => { setQuickLookupOpen(false); setQuickLookupStage('book'); setQuickLookupQuery(''); }} className="text-xs text-slate-400 hover:text-white">Esc to cancel</button>
                </header>
                <div className="grid grid-cols-3 divide-x divide-slate-800">
                  <section aria-label="Book selection" className={`min-w-0 px-3 py-5 sm:px-5 ${quickLookupStage === 'book' ? 'bg-slate-800/70' : ''}`}>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Book</p>
                    <h2 className={`min-h-8 break-words text-xl font-semibold sm:text-2xl ${quickLookupStage === 'book' ? 'text-cyan-200' : 'text-white'}`}>{quickLookupBook?.name || (quickLookupStage === 'book' ? quickLookupQuery : '')}</h2>
                    {quickLookupStage === 'book' && (
                      quickBookMatches.length > 0
                        ? <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                            {quickBookMatches.map(book => <button key={book.id} type="button" onClick={() => chooseQuickBook(book)} className={`rounded border px-2 py-1 text-[11px] transition-colors ${quickLookupBook?.id === book.id ? 'border-cyan-400 bg-cyan-400/15 text-cyan-100' : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:bg-slate-800'}`}>{book.name}{bookAbbreviation[book.name] ? ` (${bookAbbreviation[book.name]})` : ''}</button>)}
                          </div>
                        : quickLookupQuery && <p className="mt-3 text-xs text-rose-300">No books found</p>
                    )}
                  </section>
                  <section aria-label="Chapter selection" className={`min-w-0 px-3 py-5 sm:px-5 ${quickLookupStage === 'chapter' ? 'bg-slate-800/70' : ''}`}>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Chapter</p>
                    <h2 className={`min-h-8 text-xl font-semibold sm:text-2xl ${quickLookupStage === 'chapter' ? 'text-cyan-200' : 'text-white'}`}>{quickLookupStage === 'chapter' ? quickLookupQuery : selectedChapter || ''}</h2>
                    {quickLookupBook && <p className="mt-1 text-xs text-slate-400">Chapters: {chapters.length}</p>}
                    {quickLookupStage === 'chapter' && quickLookupQuery && quickLookupChapterCandidates.length > 0 && <div className="mt-3 flex flex-wrap justify-center gap-1">{quickLookupChapterCandidates.slice(0, 20).map(chapter => <button key={chapter} type="button" onClick={() => chooseQuickChapter(chapter)} className={`min-w-7 rounded px-1.5 py-1 text-xs ${selectedChapter === chapter ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-700'}`}>{chapter}</button>)}</div>}
                    {quickLookupStage === 'chapter' && quickLookupQuery && quickLookupChapterCandidates.length === 0 && <p className="mt-3 text-xs text-rose-300">No chapters found</p>}
                  </section>
                  <section aria-label="Verse selection" className={`min-w-0 px-3 py-5 sm:px-5 ${quickLookupStage === 'verse' ? 'bg-slate-800/70' : ''}`}>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500">Verse</p>
                    <h2 className={`min-h-8 text-xl font-semibold sm:text-2xl ${quickLookupStage === 'verse' ? 'text-cyan-200' : 'text-white'}`}>{quickLookupStage === 'verse' ? quickLookupQuery : ''}</h2>
                    {selectedChapter && <p className="mt-1 text-xs text-slate-400">Verses: {chapterVerses.length}</p>}
                    {quickLookupStage === 'verse' && quickLookupQuery && quickLookupVerseCandidates.length > 0 && <div className="mt-3 flex flex-wrap justify-center gap-1">{quickLookupVerseCandidates.slice(0, 20).map(verse => <button key={verse.verse} type="button" onClick={() => quickLookupActionsRef.current.chooseQuickVerse(verse.verse)} className={`min-w-7 rounded px-1.5 py-1 text-xs ${selectedVerseNumbers.includes(verse.verse) ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:bg-slate-700'}`}>{verse.verse}</button>)}</div>}
                    {quickLookupStage === 'verse' && quickLookupQuery && quickLookupVerseCandidates.length === 0 && !quickLookupQuery.startsWith('0') && <p className="mt-3 text-xs text-rose-300">No verses found</p>}
                  </section>
                </div>
                <footer className="flex items-center justify-between border-t border-slate-800 bg-slate-900/80 px-5 py-3 text-[10px] text-slate-500">
                  <span>{quickLookupStage === 'book' ? 'Type book name or abbreviation' : quickLookupStage === 'chapter' ? 'Enter or Tab to choose chapter' : 'Enter to show selected verse'}</span>
                  <span className="font-mono text-slate-400">↑ ↓ Select · Enter Continue</span>
                </footer>
              </section>
            </div>
          )}

          {bibleTool === 'search' ? (
            <section className="flex min-h-0 flex-1 flex-col overflow-hidden" aria-label="Search Bible text">
              <form onSubmit={searchBible} className="grid shrink-0 gap-2 border-b border-gray-700 bg-gray-800/50 p-3 sm:grid-cols-[minmax(12rem,1fr)_auto_auto_auto]">
                <input ref={searchTextRef} type="search" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="Search words or an exact phrase" aria-label="Search Bible text" className="min-h-11 rounded-lg border border-gray-700 bg-gray-900 px-3 text-sm text-white outline-none focus:border-blue-500" />
                <select value={searchMode} onChange={event => setSearchMode(event.target.value as 'exact' | 'all' | 'any')} aria-label="Search matching mode" className="min-h-11 rounded-lg border border-gray-700 bg-gray-900 px-3 text-xs font-semibold text-white">
                  <option value="exact">Exact phrase</option><option value="all">All words</option><option value="any">Any word</option>
                </select>
                <select value={searchTestament} onChange={event => setSearchTestament(event.target.value as 'all' | 'old' | 'new')} aria-label="Filter testament" className="min-h-11 rounded-lg border border-gray-700 bg-gray-900 px-3 text-xs font-semibold text-white">
                  <option value="all">Whole Bible</option><option value="old">Old Testament</option><option value="new">New Testament</option>
                </select>
                <select value={searchBookId} onChange={event => setSearchBookId(event.target.value)} aria-label="Filter book" className="min-h-11 rounded-lg border border-gray-700 bg-gray-900 px-3 text-xs font-semibold text-white">
                  <option value="all">All books</option>{books.map(book => <option key={book.id} value={book.id}>{book.name}</option>)}
                </select>
                <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-500 sm:col-span-4 sm:justify-self-end"><Search size={15} /> Search verses</button>
              </form>
              {searchMessage && <p role="status" className="shrink-0 border-b border-gray-700 px-3 py-2 text-xs text-gray-400">{searchMessage}</p>}
              <div className="min-h-0 flex-1 divide-y divide-gray-800 overflow-y-auto">
                {searchResults.map(verse => (
                  <button key={`${verse.book}-${verse.chapter}-${verse.verse}`} type="button" onClick={() => navigateToVerses([verse])} onDoubleClick={() => { navigateToVerses([verse]); presentVerses([verse]); }} className="w-full px-4 py-3 text-left hover:bg-gray-800/70">
                    <span className="mr-2 text-xs font-black text-blue-400">{verse.book_name} {verse.chapter}:{verse.verse}</span><span className="font-serif text-sm leading-relaxed text-gray-200">{verse.text}</span>
                  </button>
                ))}
                {searchResults.length === 0 && <p className="p-6 text-center text-sm text-gray-500">Search across the KJV Bible. Double-click a result to show it.</p>}
              </div>
            </section>
          ) : bibleTool === 'history' ? (
            <section className="min-h-0 flex-1 overflow-y-auto p-3" aria-label="Bible presentation history">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-white">{favoritesOnly?"Saved passages":"Presented this session"}</h2>
                {!favoritesOnly&&bibleHistory.length > 0 && <button type="button" onClick={() => setBibleHistory([])} className="rounded px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-gray-800">Clear all</button>}
              </div>
              <div className="space-y-1.5">
                {(favoritesOnly?bibleFavorites:bibleHistory).map(reference => (
                  <div key={reference.id} className="flex items-center gap-2 rounded-lg border border-gray-700 bg-gray-800/60 p-2">
                    <button type="button" onClick={() => navigateToVerses(reference.verses)} onDoubleClick={() => { navigateToVerses(reference.verses); presentVerses(reference.verses); }} className="min-h-11 min-w-0 flex-1 px-2 text-left">
                      <span className="block text-sm font-bold text-white">{reference.label}</span>
                      <span className="mt-0.5 block truncate text-xs text-gray-400">{reference.verses.map(verse => verse.text).join(' ')}</span>
                    </button>
                    <button className="rounded p-2 text-amber-300" onClick={()=>toggleBibleFavorite(reference.verses)} aria-label="Toggle favorite">{bibleFavorites.some(item=>item.label===reference.label)?"★":"☆"}</button><button type="button" onClick={() => presentVerses(reference.verses)} title={`Show ${reference.label}`} aria-label={`Show ${reference.label}`} className="rounded-lg bg-green-700 p-2.5 text-white hover:bg-green-600"><Play size={15} /></button>
                  </div>
                ))}
              </div>
              {(favoritesOnly?bibleFavorites:bibleHistory).length === 0 && <p className="rounded-lg border border-dashed border-gray-700 px-4 py-8 text-center text-sm text-gray-500">{favoritesOnly?"No saved passages yet.":"Presented Bible passages will appear here for this session."}</p>}
            </section>
          ) : (
          <>
              <div className={`hidden min-h-0 flex-1 grid-cols-[minmax(190px,0.22fr)_minmax(0,0.78fr)] grid-rows-[minmax(0,1.2fr)_minmax(0,0.8fr)] overflow-hidden ${bibleTool === 'browse' ? 'md:grid' : 'md:hidden'}`}>
                <section className="col-start-1 row-span-2 flex min-h-0 flex-col border-r border-gray-700 bg-gray-900/80" aria-label="Selected chapter verses">
                  <div className="flex items-center justify-between gap-2 border-b border-gray-800 px-2 py-2">
                    <h3 className="truncate text-sm font-bold text-white">{selectedBookName} {selectedChapter}</h3>
                    <span className="shrink-0 text-xs text-gray-400">{chapterVerses.length}</span>
                  </div>
                  <div ref={verseReaderRef} className="min-h-0 flex-1 overflow-y-auto divide-y divide-gray-800 custom-scrollbar">
                    {chapterVerses.map(verse => {
                      const selected = selectedVerseNumbers.includes(verse.verse);
                      const onScreen = projectionActive && presentedVerses.some(item => item.book === verse.book && item.chapter === verse.chapter && item.verse === verse.verse);
                      return <button key={verse.verse} type="button" data-projected-verse={onScreen ? 'true' : undefined} onClick={() => toggleVerseSelection(verse.verse)} onDoubleClick={() => presentVerses([verse])} aria-pressed={selected} className={`w-full px-3 py-2.5 text-left text-sm leading-relaxed ${onScreen ? 'bg-emerald-800/70 text-white ring-1 ring-inset ring-emerald-400' : selected ? 'bg-blue-950/60 text-white' : 'text-gray-300 hover:bg-gray-800'}`}><span className={`mr-1.5 font-black ${onScreen ? 'text-emerald-200' : 'text-blue-400'}`}>{verse.verse}</span>{verse.text}</button>;
                    })}
                  </div>
                </section>

                <section className="col-start-2 row-start-1 flex min-h-0 flex-col overflow-hidden border-b border-gray-700 bg-gray-900/70" aria-label="Bible books">
                  <div className="flex min-h-8 items-center gap-2 border-b border-gray-800 px-2">
                    <h3 className="shrink-0 text-xs font-black uppercase tracking-widest text-gray-300">Books</h3>
                    <input type="search" value={bookFilter} onChange={event => setBookFilter(event.target.value)} aria-label="Filter Bible books" placeholder="Filter books" className="min-h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm text-white outline-none placeholder:text-gray-400 focus:ring-0" />
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden p-1.5">
                    <div className="grid h-full grid-cols-11 grid-rows-6 gap-px">
                      {books.filter(book => book.name.toLowerCase().includes(bookFilter.trim().toLowerCase())).map(book => {
                        const selected = selectedBookId === book.id;
                        const color = bookSectionColor.get(book.name) || 'bg-gray-700';
                        return (
                          <button key={book.id} type="button" onClick={() => { setSelectedBookId(book.id); setSelectedBookName(book.name); }} aria-pressed={selected} title={book.name} className={`flex h-full min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden border border-white/10 px-0.5 text-center text-white transition-colors ${color} ${selected ? 'z-10 ring-2 ring-white' : 'opacity-85 hover:opacity-100'}`}>
                            <span className="text-base font-semibold leading-none">{bookAbbreviation[book.name] || book.name.slice(0, 3)}</span>
                            <span className="mt-1 w-full truncate text-[10px] leading-none">{book.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {books.filter(book => book.name.toLowerCase().includes(bookFilter.trim().toLowerCase())).length === 0 && <p className="p-4 text-center text-xs text-gray-500">No books match that filter.</p>}
                  </div>
                </section>

                <div className="col-start-2 row-start-2 grid min-h-0 grid-cols-2 overflow-hidden">
                <section className="flex min-h-0 flex-col overflow-hidden border-r border-gray-700 bg-gray-900/60" aria-label="Bible chapters">
                  <h3 className="border-b border-gray-800 px-2 py-2 text-xs font-black uppercase tracking-widest text-gray-300">Chapters · {chapters.length}</h3>
                  <div className="min-h-0 flex-1 overflow-hidden p-2">
                    <div className="grid h-full gap-1" style={{ gridTemplateColumns: `repeat(${numberGridColumns(chapters.length)}, minmax(0, 1fr))`, gridAutoRows: 'minmax(0, 1fr)' }}>
                      {chapters.map(chapter => <button key={chapter} type="button" onClick={() => setSelectedChapter(chapter)} aria-pressed={selectedChapter === chapter} className={`h-full min-h-0 rounded text-sm font-bold ${selectedChapter === chapter ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-200 hover:bg-gray-700'}`}>{chapter}</button>)}
                    </div>
                  </div>
                </section>

                <section className="flex min-h-0 flex-col overflow-hidden bg-gray-900" aria-label="Bible verse numbers">
                  <div className="flex items-center justify-between gap-2 border-b border-gray-800 px-2 py-2">
                    <h3 className="truncate text-xs font-black uppercase tracking-widest text-gray-300">Verses · {chapterVerses.length}</h3>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden p-2">
                    <div className="grid h-full gap-1" style={{ gridTemplateColumns: `repeat(${numberGridColumns(chapterVerses.length)}, minmax(0, 1fr))`, gridAutoRows: 'minmax(0, 1fr)' }}>
                      {chapterVerses.map(verse => {
                        const selected = selectedVerseNumbers.includes(verse.verse);
                        const onScreen = projectionActive && presentedVerses.some(item => item.book === verse.book && item.chapter === verse.chapter && item.verse === verse.verse);
                        return <button key={verse.verse} type="button" data-projected-verse={onScreen ? 'true' : undefined} onClick={() => toggleVerseSelection(verse.verse)} onDoubleClick={() => presentVerses([verse])} aria-pressed={selected} aria-label={`Verse ${verse.verse}`} className={`h-full min-h-0 rounded text-sm font-bold ${onScreen ? 'bg-emerald-700 text-white ring-1 ring-emerald-300' : selected ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-200 hover:bg-gray-700'}`}>{verse.verse}</button>;
                      })}
                    </div>
                  </div>
                </section>
                </div>
              </div>

          <nav className={`grid grid-cols-3 gap-1 border-b border-gray-700 bg-gray-900 p-2 md:hidden ${bibleTool === 'browse' ? '' : 'hidden'}`} aria-label="Bible navigation">
            {([
              ['books', 'Books', selectedBookName || 'Browse'],
              ['chapters', 'Chapters', selectedChapter ? `${chapters.length} available` : 'Choose a book'],
              ['verses', 'Verses', `${selectedVerseNumbers.length} selected`],
            ] as const).map(([pane, label, detail]) => (
              <button
                key={pane}
                type="button"
                onClick={() => setMobileBiblePane(pane)}
                disabled={pane !== 'books' && selectedBookId === null || pane === 'verses' && selectedChapter === null}
                aria-current={mobileBiblePane === pane ? 'step' : undefined}
                className={`min-h-14 rounded-lg px-2 py-1 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${mobileBiblePane === pane ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800'}`}
              >
                <span className="block text-xs font-bold">{label}</span>
                <span className={`mt-0.5 block truncate text-[10px] ${mobileBiblePane === pane ? 'text-blue-100' : 'text-gray-500'}`}>{detail}</span>
              </button>
            ))}
          </nav>

          {/* Mobile Bible browser */}
          <div className="grid grid-cols-1 md:hidden flex-1 min-h-0 overflow-hidden">
            {/* Column 1: Books (3 cols) */}
            <div className={`${mobileBiblePane === 'books' ? 'flex' : 'hidden'} md:col-span-3 md:flex flex-col border-r border-gray-700 bg-gray-900/90 min-h-0`}>
              <div className="p-3 border-b border-gray-800">
                <input
                  type="text"
                  value={bookFilter}
                  onChange={e => setBookFilter(e.target.value)}
                  placeholder="Filter books..."
                  aria-label="Filter Bible books"
                  className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-3 text-sm font-semibold text-white outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                {filteredBooks.map(b => (
                  <button
                    key={b.id}
                    onClick={() => {
                      setSelectedBookId(b.id);
                      setSelectedBookName(b.name);
                      setMobileBiblePane('chapters');
                    }}
                    className={`w-full min-h-11 flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-bold transition-all ${
                      selectedBookId === b.id ? 'bg-blue-600 text-white shadow-md' : 'text-gray-300 hover:bg-gray-800'
                    }`}
                  >
                    <span className="truncate">{b.name}</span>
                    <span className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${getBookColor(b.id)}`} />
                      <ChevronRight className="h-4 w-4 text-gray-500 md:hidden" />
                    </span>
                  </button>
                ))}
                {filteredBooks.length === 0 && <p className="px-3 py-6 text-center text-sm text-gray-500">No books match that search.</p>}
              </div>
            </div>

            {/* Column 2: Chapters (2 cols) */}
            <div className={`${mobileBiblePane === 'chapters' ? 'flex' : 'hidden'} md:col-span-2 md:flex flex-col border-r border-gray-700 bg-gray-900/60 min-h-0`}>
              <div className="flex items-center justify-between gap-2 border-b border-gray-800 p-3 text-xs font-black uppercase tracking-widest text-gray-400">
                Chapters ({chapters.length})
                <button type="button" onClick={() => setMobileBiblePane('books')} className="rounded px-2 py-1 text-[10px] font-bold text-blue-300 hover:bg-gray-800 md:hidden">Change book</button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 grid grid-cols-4 md:grid-cols-3 content-start gap-1.5 custom-scrollbar">
                {chapters.map(ch => (
                  <button
                    key={ch}
                    onClick={() => { setSelectedChapter(ch); setMobileBiblePane('verses'); }}
                    className={`h-11 rounded-lg text-sm font-bold transition-all flex items-center justify-center ${
                      selectedChapter === ch ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>

            {/* Column 3: Verses & Live Preview (7 cols) */}
            <div className={`${mobileBiblePane === 'verses' ? 'flex' : 'hidden'} md:col-span-7 md:flex flex-col min-h-0 bg-gray-900`}>
              <div className="flex items-center justify-between gap-2 border-b border-gray-800 p-3">
                <div className="text-xs font-bold text-white">
                  {selectedBookName} {selectedChapter} <span className="text-gray-400 font-normal">({chapterVerses.length} verses)</span>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    onClick={() => setSelectedVerseNumbers([])}
                    className="min-h-9 rounded bg-gray-800 px-2.5 py-1 text-[11px] font-bold text-gray-400 hover:bg-gray-700"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
                {chapterVerses.map(v => {
                  const isSelected = selectedVerseNumbers.includes(v.verse);
                  return (
                    <button
                      key={v.verse}
                      onClick={() => toggleVerseSelection(v.verse)}
                      type="button"
                      aria-pressed={isSelected}
                      className={`w-full p-3 rounded-xl border text-left transition-all flex items-start gap-3 ${
                        isSelected ? 'bg-blue-900/40 border-blue-500 shadow-md' : 'bg-gray-800/60 border-gray-700/60 hover:bg-gray-800'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded flex items-center justify-center border mt-0.5 shrink-0 ${
                        isSelected ? 'bg-blue-600 border-blue-400 text-white' : 'border-gray-600 bg-gray-900'
                      }`}>
                        {isSelected && <Check size={12} />}
                      </div>
                      <div>
                        <span className="text-xs font-black text-blue-400 mr-2">{v.verse}</span>
                        <span className="text-sm text-gray-200 leading-relaxed font-serif">{v.text}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          </>
          )}

        </div>
      )}

      {/* Songs Tab Content */}
      {innerTab === 'songs' && (
        <div className="flex-1 min-h-0 overflow-hidden bg-gray-950">
          <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)] lg:grid-rows-1">
            <aside className="flex min-h-0 flex-col border-b border-gray-700 bg-gray-900 p-3 lg:border-b-0 lg:border-r" aria-label="Song library">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Song library</h2>
                  <p className="mt-0.5 text-[11px] text-gray-500">{songSearch.trim() ? `${filteredSongs.length} of ${savedSongs.length} matches` : `${savedSongs.length} songs`}</p>
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => { setOnlineResourceType('hymns'); setOnlineResourceSearch(''); setOnlineResourcesError(''); setSelectedManualResource(null); setShowOnlineResources(true); }} title="Browse online hymns and manuals" aria-label="Online resources" className="inline-flex h-9 items-center gap-1.5 rounded border border-gray-700 px-2 text-[10px] font-semibold text-gray-200 hover:bg-gray-800"><Globe size={14} /> Online</button>
                  <button type="button" onClick={()=>startNewSong()} title="New song" aria-label="New song" className="inline-flex h-9 w-9 items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-500"><Plus size={16} /></button>
                </div>
              </div>
              <div className="relative mb-2 shrink-0">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" size={14} />
                <input type="search" value={songSearch} onChange={event => setSongSearch(event.target.value)} placeholder="Search titles and lyrics" aria-label="Search songs" className="h-9 w-full rounded border border-gray-700 bg-gray-950 pl-8 pr-8 text-xs text-white outline-none focus:border-cyan-500" />
                {songSearch && <button type="button" onClick={() => setSongSearch('')} aria-label="Clear song search" title="Clear search" className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded text-gray-400 hover:bg-gray-800 hover:text-white"><X size={14} /></button>}
              </div>
              <label className="mb-2 flex gap-2 text-xs text-amber-300"><input type="checkbox" checked={favoriteSongsOnly} onChange={e=>setFavoriteSongsOnly(e.target.checked)}/> Favorites only</label>
              <div className="flex min-h-0 gap-1 overflow-x-auto lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto">
                {filteredSongs.map(({ song, matchField, highlight, excerpt }) => {
                  const slideCount = song.lyrics.split(/\n\s*\n/).map(slide => slide.trim()).filter(Boolean).length;
                  return (
                    <div key={song.id} onContextMenu={event => { event.preventDefault(); setSongContextMenu({ song, x: event.clientX, y: event.clientY }); }} className={`group flex min-w-44 shrink-0 items-center border-l-2 ${selectedSongId === song.id ? 'border-cyan-400 bg-gray-800' : 'border-transparent hover:bg-gray-800/70'}`}>
                      <button type="button" onClick={() => openSong(song)} onDoubleClick={() => presentSavedSongFromFirstSlide(song)} title="Click to select and edit; double-click to project the first lyric slide" aria-label={`${song.title}; click to select and edit, double-click to project the first lyric slide`} aria-pressed={selectedSongId === song.id} className="min-h-14 min-w-0 flex-1 px-3 py-2 text-left">
                        <span className="block truncate text-xs font-semibold text-gray-100">{highlightSongText(song.title, matchField === 'title' ? highlight : '')}</span>
                        <span className="mt-1 block text-[9px] font-semibold uppercase tracking-wide text-cyan-500">{matchField === 'title' ? 'Title match' : matchField === 'both' ? 'Title + lyrics' : matchField === 'lyrics' ? 'Lyrics match' : `${slideCount} slides`}</span>
                        <span className="mt-0.5 block text-[10px] leading-relaxed text-gray-400">{highlightSongText(excerpt || 'No lyrics', matchField === 'lyrics' || matchField === 'both' ? highlight : '')}</span>
                      </button><button className="shrink-0 px-2 text-amber-300" aria-label="Toggle song favorite" onClick={()=>toggleSongFavorite(song.id)}>{songFavorites.includes(song.id)?"★":"☆"}</button>
                    </div>
                  );
                })}
                {filteredSongs.length === 0 && <div className="px-2 py-5 text-xs text-gray-500">{savedSongs.length ? 'No songs match this search.' : 'Your library is empty.'}</div>}
              </div>
            </aside>

            <main className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
              <header className="flex min-h-12 flex-wrap items-center gap-2 border-b border-gray-800 bg-gray-900 px-3 py-2">
                <input value={songTitle} onChange={event => { setSongTitle(event.target.value); setSongSaveMessage(''); }} placeholder="Untitled song" aria-label="Song title" className="h-9 min-w-36 flex-1 border-b border-gray-700 bg-transparent px-1 text-sm font-bold text-white outline-none placeholder:text-gray-500 focus:border-cyan-400 sm:max-w-sm" />
                <span className="hidden text-[11px] text-gray-500 sm:inline">{songSlides.length} slides</span>{hasUnsavedSong() && <span className="rounded-full bg-amber-950 px-2 py-1 text-[10px] font-semibold text-amber-200">Unsaved edits</span>}
                <button type="button" onClick={() => setSongEditorCollapsed(value=>!value)} className="inline-flex h-9 items-center gap-1.5 rounded border border-gray-700 px-3 text-xs font-semibold text-gray-200 hover:bg-gray-800"><Settings2 size={13} /> {songEditorCollapsed ? 'Edit lyrics' : 'Hide editor'}</button>
                {songSourceUrl && <button type="button" onClick={() => { if (window.electronAPI?.openExternalUrl) window.electronAPI.openExternalUrl(songSourceUrl); else window.open(songSourceUrl, '_blank', 'noopener,noreferrer'); }} title="Open song source" aria-label="Open song source" className="inline-flex h-8 w-8 items-center justify-center rounded text-gray-400 hover:bg-gray-800 hover:text-white"><ExternalLink size={14} /></button>}
                <button type="button" onClick={saveSong} aria-label="Save song" className="inline-flex h-9 items-center gap-1.5 rounded bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"><Save size={14} /> Save</button>
                {songSaveMessage && <span role="status" className="basis-full text-[11px] text-emerald-300 sm:basis-auto">{songSaveMessage}</span>}
              </header>

              <div className={`grid min-h-0 overflow-hidden ${songEditorCollapsed ? 'grid-cols-[minmax(0,1fr)]' : 'grid-cols-[minmax(13rem,0.85fr)_minmax(0,1.15fr)]'}`}>
                {!songEditorCollapsed && <section className="flex min-h-0 flex-col border-r border-gray-800" aria-label="Full song lyrics editor">
                  <div className="flex shrink-0 items-center justify-between border-b border-gray-800 px-3 py-2"><div><h3 className="text-xs font-bold text-white">Lyrics</h3><p className="mt-0.5 text-[10px] text-gray-500">Separate verses with a blank line · {songSlides.length} slides</p></div><div className="flex items-center gap-1"><button type="button" onMouseDown={event => event.preventDefault()} onClick={() => applyRichFormat('bold')} title="Bold selected text" aria-label="Bold selected text" className="h-7 w-8 rounded bg-gray-800 text-sm font-black text-white hover:bg-gray-700">B</button><button type="button" onMouseDown={event => event.preventDefault()} onClick={() => applyRichFormat('italic')} title="Italic selected text" aria-label="Italic selected text" className="h-7 w-8 rounded bg-gray-800 text-sm italic text-white hover:bg-gray-700">I</button><button type="button" onMouseDown={event => event.preventDefault()} onClick={() => applyRichFormat('underline')} title="Underline selected text" aria-label="Underline selected text" className="h-7 w-8 rounded bg-gray-800 text-sm text-white underline hover:bg-gray-700">U</button><label className="flex h-7 items-center gap-1 rounded bg-gray-800 px-1.5 text-[10px] text-gray-300"><span>A</span><input type="color" defaultValue="#ffffff" onChange={event => applyRichFormat('foreColor', event.target.value)} aria-label="Color selected text" className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0" /></label></div></div>
                  <ProjectionSurface settings={effectiveProjectionSettings} songText={songDocumentHtml} songStyle={currentSongSlide} editableSong songEditorRef={slideEditorRef} songEditorSyncKey={`${selectedSongId || 'draft'}:${editorSyncKey}`} songPlaceholder="Type or paste the whole song here. Leave a blank line between stanzas to create slides." onSongHtmlChange={handleSlideInput} onSongSelectionChange={rememberSongSelection} className="song-document-surface online-resource-scrollbar h-full w-full min-h-0 flex-1" />
                </section>}

                <section className="flex min-h-0 flex-col bg-gray-950" aria-label={previewedSongSlideIndex === null ? 'All song slide previews' : 'On-page song preview'}>
                  <div className="flex shrink-0 items-center justify-between border-b border-gray-800 px-3 py-2"><div><h3 className="text-xs font-bold text-white">{previewedSongSlideIndex === null ? 'Slide previews' : 'On-page preview'}</h3><p className="mt-0.5 text-[10px] text-gray-500">{previewedSongSlideIndex === null ? 'Select a slide, then click Go live. Double-click is a shortcut.' : 'Preview only · not live · updates as you edit'}</p></div><div className="flex items-center gap-2"><span className="text-[10px] text-gray-500">{songSlides.length + (presentationSlideIndices.length ? 1 : 0)} total</span><div role="group" aria-label="Slide view" className="flex rounded border border-slate-700 p-0.5">{(['list','grid'] as const).map(view=><button key={view} type="button" aria-pressed={songSlideView===view} onClick={()=>{setSongSlideView(view);setPreviewedSongSlideIndex(null);}} className={`rounded px-2 py-1 text-[10px] font-bold ${songSlideView===view?'bg-cyan-800 text-white':'text-slate-400'}`}>{view==='list'?'List':'Thumbnails'}</button>)}</div><button type="button" onClick={addSongSlide} title="Add empty slide" aria-label="Add empty slide" className="inline-flex h-7 w-7 items-center justify-center rounded bg-gray-800 text-gray-200 hover:bg-gray-700"><Plus size={14} /></button></div></div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-3 py-2"><span className={`mr-auto rounded px-2 py-1 text-xs font-bold ${isSelectedSongLive?'bg-emerald-950 text-emerald-300':'text-slate-400'}`}>{liveSongStatus}</span><button type="button" onClick={()=>setActiveSlide(i=>Math.max(0,i-1))} disabled={activeSlide===0} className="rounded bg-slate-800 px-2 py-2 text-xs disabled:opacity-40">Previous</button><button type="button" onClick={()=>setActiveSlide(i=>Math.min(songSlides.length-1,i+1))} disabled={activeSlide>=songSlides.length-1} className="rounded bg-slate-800 px-2 py-2 text-xs disabled:opacity-40">Next</button><button type="button" onClick={previewActiveSongSlide} disabled={!songHtmlToText(currentSongSlide.html).trim()} className="rounded border border-slate-600 px-3 py-2 text-xs font-bold disabled:opacity-40">Preview</button><button type="button" onClick={presentActiveSongSlide} disabled={!hasValidDisplay||!songTitle.trim()||!songHtmlToText(currentSongSlide.html).trim()} className="rounded bg-emerald-700 px-3 py-2 text-xs font-bold disabled:opacity-40">Go live</button><button type="button" onClick={clearSongOutput} disabled={!isProjecting} className="rounded bg-slate-700 px-3 py-2 text-xs font-bold disabled:opacity-40">Clear output</button></div>
                  {previewedSongSlideIndex !== null && songSlides[previewedSongSlideIndex] ? (
                    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-3 sm:p-5">
                      <div className="relative aspect-video w-full max-w-5xl overflow-hidden border border-slate-700 bg-black shadow-xl">
                        <ProjectionSurface settings={effectiveProjectionSettings} songText={songSlides[previewedSongSlideIndex].html} songStyle={songSlides[previewedSongSlideIndex]} className="h-full w-full" />
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="mr-2 text-[10px] font-bold uppercase tracking-wide text-amber-300">Preview · not sent live</span>
                        <button type="button" onClick={() => setSongPreviewSlide(previewedSongSlideIndex - 1)} disabled={previewedSongSlideIndex === 0} className="h-9 rounded border border-white/20 px-3 text-xs font-bold hover:bg-white/10 disabled:opacity-30">Previous</button>
                        <span className="min-w-24 text-center text-xs font-semibold text-slate-200">Slide {previewedSongSlideIndex + 1} of {songSlides.length}</span>
                        <button type="button" onClick={() => setSongPreviewSlide(previewedSongSlideIndex + 1)} disabled={previewedSongSlideIndex >= songSlides.length - 1} className="h-9 rounded border border-white/20 px-3 text-xs font-bold hover:bg-white/10 disabled:opacity-30">Next</button>
                        <button type="button" onClick={() => presentSongSlide(previewedSongSlideIndex)} disabled={!hasValidDisplay || !songTitle.trim() || !songHtmlToText(songSlides[previewedSongSlideIndex].html).trim()} className="h-9 rounded bg-emerald-700 px-3 text-xs font-bold hover:bg-emerald-600 disabled:opacity-40">Present previewed slide</button>
                        <button type="button" onClick={() => setPreviewedSongSlideIndex(null)} className="h-9 rounded border border-white/20 px-3 text-xs font-bold hover:bg-white/10">Back to slides</button>
                      </div>
                    </div>
                  ) : (
                  <div className={`online-resource-scrollbar min-h-0 flex-1 content-start gap-2 overflow-y-auto p-3 ${songSlideView==='grid'?'grid auto-rows-max items-start grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))]':'flex flex-col items-stretch'}`} role="list" aria-label="Slides">
                    {songSlides.map((slide, index) => <div key={index} className={`group relative min-w-0 w-full shrink-0 self-start flex flex-col overflow-hidden border ${activeSlide === index ? 'border-cyan-400 ring-1 ring-cyan-400/50' : 'border-gray-700 hover:border-gray-500'}`}>
                      <button type="button" onClick={() => jumpToStanza(index)} onDoubleClick={() => presentSongSlide(index)} aria-label={`Select slide ${index + 1}; double-click to present`} title="Click to select and edit; double-click to present this slide" aria-pressed={activeSlide === index} className="block w-full text-left">{songSlideView==='grid' ? <div className="aspect-video w-full overflow-hidden"><ProjectionSurface settings={effectiveProjectionSettings} songText={slide.html || 'Empty slide'} songStyle={slide} className="h-full w-full" /></div> : <div className="min-h-20 whitespace-pre-wrap break-words bg-slate-900 px-4 py-3 text-sm leading-relaxed text-slate-100">{songHtmlToText(slide.html).trim() || 'Empty slide'}</div>}<span className="flex h-6 items-center justify-between bg-gray-900 px-2 text-[10px] text-gray-300"><span>Slide {String(index + 1).padStart(2, '0')}</span>{liveSong?.title === songTitle && liveSong.songId === selectedSongId && !liveSong.isEnd && liveSong.slide === index && isProjecting && <span className="font-bold text-emerald-300">LIVE</span>}</span></button>
                      <button type="button" onClick={() => presentSongSlide(index)} disabled={!songTitle.trim() || !songHtmlToText(slide.html).trim()} title={`Present slide ${index + 1}`} aria-label={`Present slide ${index + 1}`} className="mx-2 mb-2 mt-1 self-end inline-flex h-7 items-center justify-center gap-1 rounded bg-emerald-700 px-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40"><Play size={13} /> Live</button>
                    </div>)}
                    {presentationSlideIndices.length > 0 && lastPresentationSlideIndex !== undefined && <div className={`group relative min-w-0 w-full shrink-0 self-start flex flex-col overflow-hidden border ${liveSong?.title === songTitle && liveSong.songId === selectedSongId && liveSong.isEnd && isProjecting ? 'border-emerald-500 ring-1 ring-emerald-500/50' : 'border-gray-700 hover:border-gray-500'}`}>
                      <button type="button" onClick={() => setActiveSlide(lastPresentationSlideIndex)} onDoubleClick={() => presentSongSlide(songSlides.length)} aria-label="End of song; double-click to present a blank end slide" title="Double-click to project the blank end-of-song slide" aria-pressed={Boolean(liveSong?.isEnd && liveSong.title === songTitle && liveSong.songId === selectedSongId)} className="block w-full text-left">{songSlideView==='grid' ? <div className="aspect-video w-full overflow-hidden"><ProjectionSurface settings={effectiveProjectionSettings} songStyle={songSlides[lastPresentationSlideIndex]} className="h-full w-full" /></div> : <div className="min-h-16 bg-slate-900 p-3 text-sm text-slate-400">End song · clear lyrics, keep background</div>}<span className="flex h-6 items-center justify-between bg-gray-900 px-2 text-[10px] text-gray-300"><span>END · blank output</span>{liveSong?.title === songTitle && liveSong.songId === selectedSongId && liveSong.isEnd && isProjecting && <span className="font-bold text-emerald-300">LIVE</span>}</span></button>
                      <button type="button" onClick={() => presentSongSlide(songSlides.length)} disabled={!hasValidDisplay || !songTitle.trim()} title="Present blank end-of-song slide" aria-label="Present blank end-of-song slide" className="mx-2 mb-2 mt-1 self-end inline-flex h-7 items-center justify-center gap-1 rounded bg-emerald-700 px-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40"><Play size={13} /> Live</button>
                    </div>}
                  </div>
                  )}
                  <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-gray-800 bg-gray-900 px-3 py-2">
                    <div role="group" aria-label="Arrange selected slide" className="flex flex-wrap gap-1">{([ ['up','Move up'],['down','Move down'],['duplicate','Duplicate'],['remove','Delete']] as const).map(([action,label])=><button key={action} type="button" onClick={()=>modifySlide(action)} disabled={isSelectedSongLive||(action==='up'&&activeSlide===0)||(action==='down'&&activeSlide===songSlides.length-1)} className="rounded bg-slate-800 px-2 py-1.5 text-xs font-semibold text-slate-200 disabled:opacity-30">{label}</button>)}</div>
                    {presenterCue && <span role="status" aria-live="polite" className={`rounded px-2 py-1 text-[10px] font-bold ${presenterCue === 'finished' ? 'bg-gray-800 text-gray-300' : 'bg-amber-950/60 text-amber-200'}`}>{presenterCue === 'last-slide-next' ? 'NEXT IS THE LAST LYRIC SLIDE' : presenterCue === 'song-ends-next' ? 'NEXT: END OF SONG' : 'SONG FINISHED · BLANK END SLIDE'}</span>}
                    <span className="text-[10px] text-gray-500">Slide {activeSlide + 1} style</span><button type="button" onClick={() => updateSongSlide(activeSlide,{bold:!currentSongSlide.bold})} aria-label="Toggle slide bold" aria-pressed={currentSongSlide.bold} className={`h-8 w-8 rounded text-sm font-black ${currentSongSlide.bold?'bg-cyan-800 text-white':'bg-gray-800 text-gray-300'}`}>B</button><button type="button" onClick={() => updateSongSlide(activeSlide,{italic:!currentSongSlide.italic})} aria-label="Toggle slide italic" aria-pressed={currentSongSlide.italic} className={`h-8 w-8 rounded text-sm italic ${currentSongSlide.italic?'bg-cyan-800 text-white':'bg-gray-800 text-gray-300'}`}>I</button><label className="flex h-8 items-center gap-1 text-[10px] text-gray-400"><span>Color</span><input type="color" value={currentSongSlide.color} onChange={event=>updateSongSlide(activeSlide,{color:event.target.value})} aria-label="Slide text color" className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0" /></label><select value={currentSongSlide.fontFamily} onChange={event => updateSongSlide(activeSlide, { fontFamily: event.target.value })} aria-label="Slide font" className="h-8 max-w-36 rounded border border-gray-700 bg-gray-950 px-2 text-[10px] text-gray-200">{SONG_FONTS.map(font => <option key={font} value={font}>{font}</option>)}</select><select value={currentSongSlide.fontSize} onChange={event => updateSongSlide(activeSlide, { fontSize: Number(event.target.value) })} aria-label="Slide font size" className="h-8 w-16 rounded border border-gray-700 bg-gray-950 px-1 text-[10px] text-gray-200">{[24,28,32,36,40,44,48,52,56,60,64].map(size => <option key={size} value={size}>{size}px</option>)}</select><label className="flex h-8 items-center gap-1 text-[10px] text-gray-400"><input type="checkbox" checked={currentSongSlide.useGlobalStyle} onChange={event=>updateSongSlide(activeSlide,{useGlobalStyle:event.target.checked})} className="accent-cyan-500" /> Global output</label>
                  </div>
                </section>
              </div>
            </main>
          </div>

          {showOnlineResources && <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="online-resources-title">
            <section className="grid max-h-[92vh] w-full max-w-5xl grid-rows-[auto_minmax(0,1fr)] overflow-hidden border border-gray-700 bg-gray-950 shadow-2xl">
              <header className="flex items-center justify-between border-b border-gray-700 bg-gray-900 px-4 py-3">
                <div className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded bg-cyan-950 text-cyan-300"><Globe size={18} /></span><div><h2 id="online-resources-title" className="text-sm font-bold text-white">Online resources</h2><p className="mt-0.5 text-[10px] text-gray-500">getRhema catalog · internet required</p></div></div>
                <button type="button" onClick={() => setShowOnlineResources(false)} title="Close online resources" aria-label="Close online resources" className="inline-flex h-9 w-9 items-center justify-center rounded text-gray-400 hover:bg-gray-800 hover:text-white"><X size={17} /></button>
              </header>
              <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)] md:grid-rows-1">
                <aside className="flex flex-col gap-3 border-b border-gray-800 bg-gray-900 p-3 md:border-b-0 md:border-r" aria-label="Resource types">
                  <div className="flex gap-2 overflow-x-auto md:flex-col">
                    <button type="button" onClick={() => { setOnlineResourceType('hymns'); setOnlineResourceSearch(''); setSelectedManualResource(null); }} aria-pressed={onlineResourceType === 'hymns'} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded px-3 text-left text-xs font-bold ${onlineResourceType === 'hymns' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800'}`}><Music size={15} /> RCCG Hymn</button>
                    <button type="button" onClick={() => { setOnlineResourceType('manuals'); setOnlineResourceSearch(''); setSelectedManualResource(null); }} aria-pressed={onlineResourceType === 'manuals'} className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded px-3 text-left text-xs font-bold ${onlineResourceType === 'manuals' ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-800'}`}><BookOpen size={15} /> Sunday School Manual</button>
                  </div>
                  <div className="hidden flex-1 md:block" />
                  {onlineResourceType === 'hymns' ? <p className="border-t border-gray-800 pt-3 text-[10px] leading-relaxed text-gray-500">Imported lyrics open in the preview for review before saving.</p> : <p className="border-t border-gray-800 pt-3 text-[10px] leading-relaxed text-gray-500">Manuals and lesson materials open on getRhema for review.</p>}
                </aside>

                <div className="flex min-h-0 flex-col p-3 sm:p-4">
                  <label className="relative block shrink-0">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={15} />
                    <input type="search" value={onlineResourceSearch} onChange={event => setOnlineResourceSearch(event.target.value)} placeholder={onlineResourceType === 'hymns' ? 'Search hymn number or title' : 'Search manual or lesson'} aria-label={onlineResourceType === 'hymns' ? 'Search RCCG hymns' : 'Search Sunday School manuals'} className="h-10 w-full rounded border border-gray-700 bg-gray-900 pl-9 pr-3 text-sm text-white outline-none placeholder:text-gray-500 focus:border-cyan-500" />
                  </label>
                  <div className={`mt-2 flex shrink-0 items-center gap-2 border px-3 py-2 text-[10px] ${onlineResourceNetworkStatus === 'offline' ? 'border-rose-900/70 bg-rose-950/30 text-rose-200' : onlineResourceNetworkStatus === 'unavailable' ? 'border-amber-900/70 bg-amber-950/30 text-amber-200' : 'border-gray-800 bg-gray-900 text-gray-400'}`} role="status" aria-live="polite">
                    {onlineResourceNetworkStatus === 'offline' ? <WifiOff size={13} /> : onlineResourceNetworkStatus === 'checking' ? <Loader2 size={13} className="animate-spin" /> : <Wifi size={13} />}
                    <span>{onlineResourceNetworkStatus === 'checking' ? 'Checking internet access…' : onlineResourceNetworkStatus === 'offline' ? 'No internet connection. Connect to the internet to browse resources.' : onlineResourceNetworkStatus === 'unavailable' ? 'Internet access is available, but getRhema could not be reached.' : 'Connected to getRhema.'}</span>
                  </div>
                  {selectedManualResource && onlineResourceType === 'manuals' && <div className="mt-3 flex shrink-0 items-center justify-between gap-3 border border-gray-700 bg-gray-900 px-3 py-2.5">
                    <div className="min-w-0"><p className="truncate text-xs font-bold text-white">{selectedManualResource.title}</p><p className="mt-0.5 line-clamp-2 text-[10px] text-gray-400">{selectedManualResource.detail}</p></div>
                    <button type="button" onClick={() => openManualResource(selectedManualResource)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"><ExternalLink size={14} /> {selectedManualResource.isLesson ? 'Open lesson' : 'Open manual'}</button>
                  </div>}
                  {onlineResourcesError && <p role="alert" className="mt-3 shrink-0 border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">{onlineResourcesError}</p>}
                  <div className="online-resource-scrollbar mt-3 min-h-0 flex-1 overflow-y-auto border-y border-gray-800" aria-live="polite">
                    {onlineResourcesLoading ? <div className="space-y-2 p-2" aria-label="Loading resources">
                      {Array.from({ length: 7 }, (_, index) => <div key={index} className="flex min-h-14 animate-pulse items-center gap-3 border-b border-gray-800 px-3 py-2"><span className="h-7 w-7 rounded-full bg-gray-800" /><span className="flex-1"><span className="block h-3 w-2/5 rounded bg-gray-800" /><span className="mt-2 block h-2.5 w-3/4 rounded bg-gray-800" /></span></div>)}
                    </div> : onlineResources.map(resource => <div key={resource.id} className="flex min-h-14 items-center border-b border-gray-800 px-2 py-1.5 hover:bg-gray-900">
                      {onlineResourceType === 'hymns' ? <button type="button" onClick={() => void loadOnlineHymn(resource)} disabled={Boolean(onlineResourceLoadingPath)} title={`Import ${resource.title}`} className="flex min-w-0 flex-1 items-center gap-3 px-1 py-1 text-left disabled:cursor-not-allowed disabled:opacity-45">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gray-800 text-[10px] font-bold text-gray-300">{resource.number}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-gray-100">{resource.title}</span><span className="mt-1 block truncate text-[10px] text-gray-500">{resource.detail}</span></span>
                        {onlineResourceLoadingPath === resource.path ? <Loader2 size={15} className="animate-spin text-cyan-300" /> : <span className="shrink-0 text-[10px] font-semibold text-cyan-300">Import</span>}
                      </button> : <button type="button" onClick={() => setSelectedManualResource(resource)} aria-pressed={selectedManualResource?.id === resource.id} className="flex min-w-0 flex-1 items-center gap-3 px-1 py-1 text-left">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-gray-800 text-gray-400"><BookOpen size={15} /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-gray-100">{resource.title}</span><span className="mt-1 block truncate text-[10px] text-gray-500">{resource.detail}</span></span>
                        <span className="shrink-0 text-[10px] font-semibold text-cyan-300">View</span>
                      </button>}
                    </div>)}
                    {!onlineResourcesLoading && onlineResourceNetworkStatus === 'online' && !onlineResourcesError && onlineResources.length === 0 && <p className="px-4 py-8 text-center text-xs text-gray-500">No matching resources. Try another title.</p>}
                  </div>
                  <footer className="flex shrink-0 items-center justify-between gap-3 pt-3 text-[10px] text-gray-500"><span>{onlineResourceType === 'hymns' ? 'Select an item to load its verses into the editor for review.' : 'Select a manual or lesson to open its source page.'}</span><a href={onlineResourceType === 'hymns' ? 'https://getrhema.net/hymns/rccg-the-redeemed-hymnal-4' : 'https://getrhema.net/manuals'} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-cyan-300 hover:text-cyan-200">getRhema <ExternalLink size={11} /></a></footer>
                </div>
              </div>
            </section>
          </div>}

        </div>
      )}
      <div className={showAutoDetectDrawer ? 'fixed inset-0 z-[120] bg-black/65' : 'hidden'} role={showAutoDetectDrawer ? 'presentation' : undefined} aria-hidden={!showAutoDetectDrawer} onMouseDown={event => { if (event.target === event.currentTarget) setShowAutoDetectDrawer(false); }}>
        <aside className="auto-detect-drawer-panel absolute inset-y-0 right-0 flex w-[min(56rem,calc(100vw-1rem))] flex-col border-l border-slate-700 bg-[#090d13] shadow-2xl shadow-black" role={showAutoDetectDrawer ? 'dialog' : undefined} aria-modal={showAutoDetectDrawer ? true : undefined} aria-label="Auto detect and transcription panel">
          <TranscribeTab
            embedded
            visible={showAutoDetectDrawer}
            meterGain={peakSensitivity}
            onMeterGainChange={updatePeakSensitivity}
            onClose={() => setShowAutoDetectDrawer(false)}
            bibleAutoDetectEnabled={bibleAutoDetectEnabled}
            onBibleAutoDetectChange={enabled => {
              setBibleAutoDetectEnabled(enabled);
              localStorage.setItem('stageTimerBibleAutoDetect', String(enabled));
            }}
            onLiveStatusChange={setDetectLiveStatus}
          />
        </aside>
      </div>

      {songContextMenu && (
        <div
          className="fixed z-[150] min-w-36 overflow-hidden rounded border border-slate-700 bg-slate-950 py-1 shadow-2xl"
          style={{ left: Math.min(songContextMenu.x, window.innerWidth - 170), top: Math.min(songContextMenu.y, window.innerHeight - 90) }}
          onMouseDown={event => event.stopPropagation()}
          role="menu"
        >
          <button type="button" role="menuitem" onClick={() => {
            openSong(songContextMenu.song);
            setSongEditorCollapsed(false);
            setSongContextMenu(null);
          }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800"><Settings2 size={13} /> Edit lyrics</button>
          <button type="button" role="menuitem" onClick={() => {
            const song = songContextMenu.song;
            setSongContextMenu(null);
            deleteSong(song);
          }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-red-300 hover:bg-red-950"><Trash2 size={13} /> Delete song</button>
        </div>
      )}

      {practiceMode && presentedVerses.length > 0 && <div className="fixed inset-0 z-[100] bg-black" role="dialog" aria-modal="true" aria-label="Bible projection practice preview"><ProjectionSurface settings={projectionSettings} verses={presentedVerses} className="h-full w-full" /><div className="absolute right-4 top-4 flex items-center gap-3 bg-black/75 px-3 py-2 text-white"><span className="text-xs font-semibold text-emerald-200">Practice preview · not sent to a display</span>{hasValidDisplay && <button type="button" onClick={sendPracticePreviewToDisplay} className="min-h-9 border border-emerald-500/60 bg-emerald-800 px-3 text-xs font-bold hover:bg-emerald-700">Send to display</button>}<button type="button" onClick={closePracticePreview} className="min-h-9 border border-white/30 px-3 text-xs font-bold hover:bg-white/10">Close preview</button></div></div>}
    </div>
  );
};
