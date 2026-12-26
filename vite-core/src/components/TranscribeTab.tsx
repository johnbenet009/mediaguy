import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, AlertTriangle, Check, Copy, Download, Loader2, Mic, MicOff, Settings2, Sparkles, Square, Volume2, X, Wifi, WifiOff, ImagePlus, Archive, Eye, ChevronLeft, ChevronRight, Search, ArrowDown, ArrowUp, Cable, ShieldCheck, Facebook, Clock, Keyboard, FileJson, FileText, RefreshCw } from 'lucide-react';
import JSZip from 'jszip';
import defaultBibleReferenceIndex from '../data/bible-reference-index.json';
import { buildBibleReferenceIndex, findAllBibleReferences, type BibleReferenceIndex } from '../bibleReferenceDetector.js';
import { findBibleNavigationIntents } from '../bibleNavigationIntent.js';
import { getSpeechHealth, shouldAutoRestartSpeech, type SpeechHealth } from '../speechRecognitionHealth.js';
import { HelpShortcut } from './HowToGuide';
import {
  CANONICAL_BIBLE_BOOKS,
  isBundledBibleTranslation,
  loadBibleTranslation,
  loadBundledBibleTranslation,
} from './bibleTranslationStorage';

type SocialGraphic = { day: number; headline: string; attribution: string; dataUrl: string };
type GraphicTheme = { background: string; paper: string; accent: string; ink: string; muted: string };
type DetectedBibleReference = { book: string; chapter: number; verse: number; label: string };
type LiveStatus = { isListening: boolean; inputLevel: number; internetStatus: 'unchecked' | 'checking' | 'online' | 'offline'; status: string };
interface TranscribeTabProps {
  embedded?: boolean;
  onClose?: () => void;
  bibleAutoDetectEnabled?: boolean;
  onBibleAutoDetectChange?: (enabled: boolean) => void;
  onLiveStatusChange?: (status: LiveStatus) => void;
  meterGain?: number;
  onMeterGainChange?: (gain: number) => void;
}
const TRANSCRIPT_STORAGE_KEY = 'stageTimerTranscript';
const TRANSCRIPT_UPDATED_AT_KEY = 'stageTimerTranscriptUpdatedAt';

const ModalPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => createPortal(children, document.body);

const loadSelectedBibleReferenceIndex = async (id: string): Promise<BibleReferenceIndex> => {
  const stored = isBundledBibleTranslation(id)
    ? await loadBundledBibleTranslation(id, CANONICAL_BIBLE_BOOKS)
    : await loadBibleTranslation(id);
  if (!stored) throw new Error(`The selected Bible translation "${id}" is unavailable.`);
  return buildBibleReferenceIndex(stored.verses);
};

const readSavedTranscript = () => {
  try {
    return localStorage.getItem(TRANSCRIPT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

const applyCustomVocabulary = (text: string, vocab: string): string => {
  if (!vocab.trim()) return text;
  const replacements = vocab.split('\n').map(line => line.trim()).filter(Boolean);
  let result = text;
  for (const replacement of replacements) {
    const [spoken, written] = replacement.split('->').map(s => s.trim());
    if (spoken && written) {
      const regex = new RegExp(`\\b${spoken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      result = result.replace(regex, written);
    }
  }
  return result;
};

const autoPunctuate = (text: string): string => {
  let result = text.trim();
  if (!result) return result;
  
  // Capitalize first letter
  result = result.charAt(0).toUpperCase() + result.slice(1);
  
  // Replace common pause patterns with punctuation
  result = result
    // Long pauses -> period
    .replace(/\s{2,}/g, '. ')
    // Question patterns
    .replace(/\b(who|what|where|when|why|how|is|are|am|do|does|did|can|could|will|would|should|shall|may|might|must)\b\s+/gi, (match) => match.charAt(0).toUpperCase() + match.slice(1))
    .replace(/\b(who|what|where|when|why|how|is|are|am|do|does|did|can|could|will|would|should|shall|may|might|must)\s+[^?]*\b/gi, (match) => {
      if (!match.endsWith('?') && !match.endsWith('.') && !match.endsWith('!')) return match + '?';
      return match;
    })
    // Conjunctions after long content -> comma
    .replace(/\s+(and|but|or|so|yet|for|nor)\s+/gi, (match, conj) => {
      const before = result.slice(0, result.indexOf(match));
      if (before.length > 40 && !before.trim().endsWith(',') && !before.trim().endsWith('.') && !before.trim().endsWith('?') && !before.trim().endsWith('!')) {
        return `, ${conj} `;
      }
      return ` ${conj} `;
    })
    // Transition words -> period
    .replace(/\b(therefore|however|furthermore|moreover|consequently|thus|hence|accordingly|nevertheless|nonetheless)\b/gi, (match) => {
      return `. ${match.charAt(0).toUpperCase() + match.slice(1)}`;
    })
    // Clean up multiple spaces
    .replace(/\s+/g, ' ')
    // Fix spacing around punctuation
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/([.,!?;:])([^\s])/g, '$1 $2');
  
  // Ensure ends with punctuation
  if (!/[.!?]$/.test(result.trim())) {
    result = result.trim() + '.';
  }
  
  return result;
};

const detectSpeaker = (text: string, previousSpeaker: string, chunkIndex: number): string => {
  const lower = text.toLowerCase();
  const wordCount = text.trim().split(/\s+/).length;
  
  // Music/singing detection
  if (lower.includes('♫') || lower.includes('♪') || 
      lower.match(/\b(sing|song|hymn|chorus|worship|praise|hallelujah|amen)\b/)) {
    return 'Music';
  }
  
  // Congregation responses
  if (lower.match(/\b(amen|and all god's people said|let the church say|say amen|agree|yes lord)\b/)) {
    return 'Congregation';
  }
  
  // Preacher patterns (first person, imperative, scripture references)
  if (chunkIndex === 0 || 
      lower.match(/\b(i believe|i want|i declare|i proclaim|thus says the lord|the bible says|scripture says|god says|jesus said)\b/) ||
      lower.match(/\b(turn to|open your bibles|let us read|chapter|verse)\b/)) {
    return 'Preacher';
  }
  
  // Alternate between Preacher and Congregation for longer segments
  if (wordCount > 30 && previousSpeaker === 'Preacher') {
    return 'Congregation';
  }
  
  return previousSpeaker || 'Preacher';
};

const formatTranscriptWithTimestamps = (text: string, segments: Array<{ speaker: string; text: string; startTime: number; endTime: number }>, showTs: boolean): string => {
  if (!showTs || segments.length === 0) return text;
  
  let result = '';
  let currentPos = 0;
  
  for (const segment of segments) {
    const segmentText = segment.text;
    const index = text.indexOf(segmentText, currentPos);
    if (index >= 0) {
      // Add any text before this segment
      if (index > currentPos) {
        result += text.slice(currentPos, index);
      }
      // Add timestamp and speaker
      const timestamp = formatTimestamp(segment.startTime);
      result += `[${timestamp}] ${segment.speaker}: ${segmentText}`;
      currentPos = index + segmentText.length;
    }
  }
  
  // Add remaining text
  if (currentPos < text.length) {
    result += text.slice(currentPos);
  }
  
  return result || text;
};

const highlightSearchMatches = (text: string, query: string): React.ReactNode => {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return parts.map((part, index) => 
    part.toLowerCase() === query.toLowerCase() 
      ? <mark key={index} className="bg-amber-500/30 text-amber-100 px-0.5 rounded">{part}</mark>
      : part
  );
};

const formatTimestamp = (ms: number) => {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const mostRecentSunday = () => {
  const date = new Date();
  date.setDate(date.getDate() - date.getDay());
  return toDateInputValue(date);
};

const GRAPHIC_THEMES: GraphicTheme[] = [
  { background: '#17191d', paper: '#f5f1e9', accent: '#e56b52', ink: '#202226', muted: '#555b62' },
  { background: '#102a43', paper: '#f0f4f8', accent: '#f0b429', ink: '#102a43', muted: '#486581' },
  { background: '#382f2b', paper: '#f4e9dc', accent: '#bc6c25', ink: '#30221b', muted: '#6f5e53' },
  { background: '#202c39', paper: '#e8f1f2', accent: '#36b3a8', ink: '#1b3035', muted: '#587579' },
  { background: '#3d1f31', paper: '#faedf2', accent: '#ed7a9b', ink: '#3b2030', muted: '#755669' },
  { background: '#223127', paper: '#edf1e5', accent: '#a7bd68', ink: '#243526', muted: '#65715d' },
  { background: '#292746', paper: '#f0effa', accent: '#a998e8', ink: '#2d2a4b', muted: '#696585' },
  { background: '#3a2820', paper: '#f8eee5', accent: '#e68a45', ink: '#3b281e', muted: '#766255' },
  { background: '#17343a', paper: '#edf5f1', accent: '#5ac1b4', ink: '#17363a', muted: '#5d7774' },
  { background: '#393521', paper: '#f5f0da', accent: '#d4b84d', ink: '#3c351f', muted: '#756d4e' },
  { background: '#202b34', paper: '#eff0ed', accent: '#ec795d', ink: '#21282c', muted: '#646e70' },
  { background: '#412c2b', paper: '#f7ece4', accent: '#c9846f', ink: '#392625', muted: '#795f5c' },
  { background: '#1b3030', paper: '#eaf1ec', accent: '#76aa91', ink: '#203730', muted: '#62766c' },
  { background: '#352539', paper: '#f3eaf2', accent: '#cf8fc5', ink: '#36263a', muted: '#725d74' },
  { background: '#263340', paper: '#f1eee6', accent: '#d98d60', ink: '#27333b', muted: '#6c7373' },
  { background: '#3b3020', paper: '#f5efdf', accent: '#d18e40', ink: '#372918', muted: '#766649' },
  { background: '#18323f', paper: '#eaf2f6', accent: '#6db4d2', ink: '#1c3441', muted: '#5b7582' },
  { background: '#382d3d', paper: '#f1edf4', accent: '#be9bd2', ink: '#352a3a', muted: '#716579' },
  { background: '#25362e', paper: '#f0f0e6', accent: '#cfaa61', ink: '#25332a', muted: '#657064' },
  { background: '#242c37', paper: '#f2eee9', accent: '#d7776c', ink: '#252a31', muted: '#6b6d70' },
];

const wrapCanvasText = (context: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
};

const parseSocialPlanEntries = (analysis: string) => {
  const lines = analysis.replace(/\r/g, '').split('\n');
  const dayEntries: { day: number; headline: string; attribution: string }[] = [];
  let current: { day: number; headline: string; attribution: string } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim().replace(/^#{1,6}\s*/, '').replace(/^[-*+]\s*/, '').replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^_(.*?)_$/, '$1').trim();
    const dayMatch = line.match(/^(?:\*\*)?Day\s*(\d+)(?:\*\*)?\s*(?::|[.)]|[-–—])?\s*(.*?)\s*$/i);
    if (dayMatch) {
      if (current?.headline) dayEntries.push(current);
      current = { day: Number(dayMatch[1]), headline: dayMatch[2].replace(/^\*\*(.*?)\*\*$/, '$1').trim(), attribution: '' };
      continue;
    }
    if (!current || !line) continue;
    if (/^from\s+.+\s+sermon\s+titled\b/i.test(line)) {
      current.attribution = line;
    } else if (!current.headline && !/^seven[- ]day|^social media/i.test(line)) {
      current.headline = line.replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^_(.*?)_$/, '$1').trim();
    }
  }
  if (current?.headline) dayEntries.push(current);

  const uniqueDays = [...new Map(dayEntries.map(entry => [entry.day, entry])).values()]
    .filter(entry => entry.day >= 1 && entry.day <= 7)
    .sort((left, right) => left.day - right.day);
  if (uniqueDays.length === 7) return uniqueDays;

  const sectionMatch = analysis.match(/(?:^|\n)\s*#{1,6}\s*(?:\*\*)?(?:seven[- ]day|7[- ]day)\s+(?:social\s+)?(?:graphic\s+)?(?:text\s+)?plan(?:\*\*)?\s*\n([\s\S]*?)(?=\n\s*#{1,5}\s+(?!Day\s*\d)|$)/im);
  if (!sectionMatch) return uniqueDays;

  const sectionLines = sectionMatch[1].split('\n').map(line => line.trim()).filter(Boolean);
  const posts = sectionLines.filter(line => !/^from\s+.+\s+sermon\s+titled\b/i.test(line))
    .map(line => line.replace(/^\s*(?:[-*+]\s*|\d+[.)]\s*)/, '').replace(/^(?:\*\*)?Day\s*\d+(?:\*\*)?\s*(?::|[.)]|[-–—])\s*/i, '').replace(/^\*\*(.*?)\*\*$/, '$1').replace(/^_(.*?)_$/, '$1').trim())
    .filter(Boolean);
  if (posts.length >= 7) return posts.slice(0, 7).map((headline, index) => ({ day: index + 1, headline, attribution: '' }));
  return uniqueDays;
};

const makeSocialGraphic = (day: number, headline: string, attribution: string, designIndex: number, churchName: string, socialMedia: string, logoDataUrl: string | null): SocialGraphic => {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the graphic canvas.');

  const theme = GRAPHIC_THEMES[designIndex % GRAPHIC_THEMES.length];
  const layout = designIndex % 5;
  context.fillStyle = theme.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = theme.paper;
  if (layout === 0) context.fillRect(74, 170, 932, 1580);
  else if (layout === 1) context.fillRect(110, 190, 860, 1540);
  else if (layout === 2) context.fillRect(70, 250, 940, 1420);
  else if (layout === 3) context.fillRect(125, 160, 830, 1600);
  else context.fillRect(88, 210, 904, 1500);
  context.fillStyle = theme.accent;
  if (layout === 0) context.fillRect(74, 170, 932, 18);
  else if (layout === 1) context.fillRect(110, 190, 16, 1540);
  else if (layout === 2) context.fillRect(70, 250, 940, 12);
  else if (layout === 3) context.fillRect(125, 160, 830, 18);
  else context.fillRect(88, 210, 12, 1500);

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = theme.accent;
  context.font = `${layout === 2 ? '800 28px Arial, sans-serif' : '700 30px Arial, sans-serif'}`;
  context.fillText(`SERMON NOTES     /     ${String(day).padStart(2, '0')}`, 540, layout === 2 ? 385 : 338, 790);

  if (layout === 2) {
    context.strokeStyle = theme.accent;
    context.lineWidth = 8;
    context.beginPath();
    context.arc(540, 930, 365, 0, Math.PI * 2);
    context.stroke();
  } else if (layout === 4) {
    context.fillStyle = theme.accent;
    context.globalAlpha = 0.12;
    context.beginPath();
    context.arc(830, 450, 250, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.fillStyle = theme.ink;
  let fontSize = layout === 3 ? 76 : 84;
  let lines: string[] = [];
  do {
    context.font = `${layout === 1 ? '700' : '800'} ${fontSize}px ${layout === 4 ? 'Georgia, serif' : 'Arial, sans-serif'}`;
    lines = wrapCanvasText(context, headline, layout === 1 ? 680 : 738);
    if (lines.length <= 6 && Math.max(...lines.map(line => context.measureText(line).width)) <= (layout === 1 ? 680 : 738)) break;
    fontSize -= 4;
  } while (fontSize > 48);

  const lineHeight = Math.round(fontSize * 1.22);
  const startY = 930 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, index) => context.fillText(line, layout === 1 ? 570 : 540, startY + index * lineHeight, 740));

  context.fillStyle = theme.accent;
  context.fillRect(layout === 3 ? 474 : 170, 1420, layout === 3 ? 132 : 210, 8);
  context.fillStyle = theme.muted;
  context.font = '500 31px Arial, sans-serif';
  const attributionLines = wrapCanvasText(context, attribution, 740);
  attributionLines.slice(0, 3).forEach((line, index) => context.fillText(line, 540, 1510 + index * 48, 740));

  const footerY = 1760;
  if (logoDataUrl) {
    const logoImg = new Image();
    logoImg.src = logoDataUrl;
    const logoSize = 80;
    const logoX = 540 - logoSize / 2;
    context.drawImage(logoImg, logoX, footerY - logoSize - 10, logoSize, logoSize);
  }
  
  context.fillStyle = theme.muted;
  context.font = '600 24px Arial, sans-serif';
  if (churchName) {
    context.fillText(churchName, 540, footerY + (logoDataUrl ? 10 : 0), 900);
  }
  if (socialMedia) {
    context.font = '400 20px Arial, sans-serif';
    context.fillText(socialMedia, 540, footerY + (churchName ? 40 : (logoDataUrl ? 10 : 0)) + 10, 900);
  }

  return { day, headline, attribution, dataUrl: canvas.toDataURL('image/png') };
};

const AiSetupNotice: React.FC<{ message: string; onOpenSettings: () => void }> = ({ message, onOpenSettings }) => {
  const lower = message.toLocaleLowerCase();
  const needsSetup = /provider|configured|token|api key|key/i.test(lower);

  return (
    <section role="alert" className="w-full min-w-0 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-left">
      <div className="flex items-start gap-2">
        <Sparkles size={15} className="mt-0.5 shrink-0 text-amber-300" />
        <div className="min-w-0">
          <h3 className="text-xs font-bold text-amber-100">{needsSetup ? 'Connect AI to create post drafts' : 'AI could not finish'}</h3>
          <p className="mt-1 text-[10px] leading-relaxed text-amber-100/80">
            {needsSetup
              ? 'This optional feature needs an AI provider. Choose one in AI settings, then add its token or API key. Open Help for simple setup instructions.'
              : 'Check your internet connection and AI provider settings, then try again.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onOpenSettings} className="inline-flex h-8 items-center gap-1.5 rounded bg-amber-300 px-2.5 text-[10px] font-bold text-slate-950 hover:bg-amber-200">
              <Settings2 size={12} /> Open AI settings
            </button>
            <HelpShortcut section="auto-detect" label="AI setup help" />
          </div>
        </div>
      </div>
    </section>
  );
};

export const TranscribeTab: React.FC<TranscribeTabProps> = ({
  embedded = false,
  onClose,
  bibleAutoDetectEnabled: controlledBibleAutoDetectEnabled,
  onBibleAutoDetectChange,
  onLiveStatusChange,
  meterGain: controlledMeterGain,
  onMeterGainChange,
}) => {
  const [transcript, setTranscript] = useState(readSavedTranscript);
  const [detectedBibleReference, setDetectedBibleReference] = useState<DetectedBibleReference | null>(null);
  const [bibleReferenceIndex, setBibleReferenceIndex] = useState<BibleReferenceIndex>(() => defaultBibleReferenceIndex as BibleReferenceIndex);
  const [transcriptSaveError, setTranscriptSaveError] = useState(false);
  const [interim, setInterim] = useState('');
  const [status, setStatus] = useState('Ready');
  const [error, setError] = useState('');
  const [localMeterGain, setLocalMeterGain] = useState(1);
  const meterGain = controlledMeterGain ?? localMeterGain;
  const setMeterGain = (gain: number) => {
    if (controlledMeterGain === undefined) setLocalMeterGain(gain);
    onMeterGainChange?.(gain);
  };
  const [inputLevel, setInputLevel] = useState(0);
  const [inputDb, setInputDb] = useState(-60);
  const [inputLabel, setInputLabel] = useState('Microphone not connected');
  const [speechHealth, setSpeechHealth] = useState<SpeechHealth>('waiting');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [localBibleAutoDetectEnabled, setLocalBibleAutoDetectEnabled] = useState(() => localStorage.getItem('stageTimerBibleAutoDetect') !== 'false');
  const bibleAutoDetectEnabled = controlledBibleAutoDetectEnabled ?? localBibleAutoDetectEnabled;
  const [showSetup, setShowSetup] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [internetStatus, setInternetStatus] = useState<'unchecked' | 'checking' | 'online' | 'offline'>('unchecked');
  const [token, setToken] = useState('');
  const [tokenConfigured, setTokenConfigured] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [serviceDate, setServiceDate] = useState(mostRecentSunday);
  const [sermonTitle, setSermonTitle] = useState('');
  const [designIndex, setDesignIndex] = useState(0);
  const [churchName, setChurchName] = useState('');
  const [socialMedia, setSocialMedia] = useState('');
  const [churchLogo, setChurchLogo] = useState<string | null>(null);
  const [socialGraphics, setSocialGraphics] = useState<SocialGraphic[]>([]);
  const [selectedGraphicDay, setSelectedGraphicDay] = useState<number | null>(null);
  const [previewGraphic, setPreviewGraphic] = useState<SocialGraphic | null>(null);
  const [graphicError, setGraphicError] = useState('');
  const [isGeneratingGraphics, setIsGeneratingGraphics] = useState(false);
  const [graphicsProgress, setGraphicsProgress] = useState(0);
  const [isDraftCollapsed, setIsDraftCollapsed] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [secureStorageAvailable, setSecureStorageAvailable] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [transcriptCopyStatus, setTranscriptCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIndex, setSearchMatchIndex] = useState(-1);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const [transcriptChunks, setTranscriptChunks] = useState<string[]>([]);
  const [metaAppId, setMetaAppId] = useState(() => localStorage.getItem('metaAppId') || '');
  const [metaAppSecret, setMetaAppSecret] = useState(() => localStorage.getItem('metaAppSecret') || '');
  const [metaPageId, setMetaPageId] = useState(() => localStorage.getItem('metaPageId') || '');
  const [metaPageToken, setMetaPageToken] = useState(() => localStorage.getItem('metaPageToken') || '');
  const [metaIgUserId, setMetaIgUserId] = useState(() => localStorage.getItem('metaIgUserId') || '');
  const [metaAccounts, setMetaAccounts] = useState<Array<{id: string; name: string; access_token: string; instagram_business_account?: {id: string}}>>([]);
  const [metaConnected, setMetaConnected] = useState(false);
  const [metaConnecting, setMetaConnecting] = useState(false);
  const [metaError, setMetaError] = useState('');
  const [metaScheduling, setMetaScheduling] = useState<Record<number, boolean>>({});
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'ai' | 'meta' | 'branding' | 'general' | 'shortcuts'>('ai');
  const [aiProvider, setAiProvider] = useState<'copilot' | 'gemini' | 'openai' | 'openrouter'>('copilot');
  const [geminiApiKey, setGeminiApiKey] = useState(() => localStorage.getItem('geminiApiKey') || '');
  const [openaiApiKey, setOpenaiApiKey] = useState(() => localStorage.getItem('openaiApiKey') || '');
  const [openrouterApiKey, setOpenrouterApiKey] = useState(() => localStorage.getItem('openrouterApiKey') || '');
  const [geminiModel, setGeminiModel] = useState(() => localStorage.getItem('geminiModel') || 'gemini-1.5-flash');
  const [openaiModel, setOpenaiModel] = useState(() => localStorage.getItem('openaiModel') || 'gpt-4o-mini');
  const [openrouterModel, setOpenrouterModel] = useState(() => localStorage.getItem('openrouterModel') || 'anthropic/claude-3.5-sonnet');
  const [customVocabulary, setCustomVocabulary] = useState(() => localStorage.getItem('customVocabulary') || '');
  const [speakerSegments, setSpeakerSegments] = useState<Array<{ speaker: string; text: string; startTime: number; endTime: number }>>([]);
  const [showTimestamps, setShowTimestamps] = useState(() => localStorage.getItem('showTimestamps') === 'true');
  const [promptTemplates, setPromptTemplates] = useState<Array<{ id: string; name: string; prompt: string; isDefault?: boolean }>>([]);
  const [highContrast, setHighContrast] = useState(() => localStorage.getItem('highContrast') === 'true');
  const [fontScale, setFontScale] = useState(() => Number(localStorage.getItem('fontScale')) || 100);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const transcriptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptRef = useRef(transcript);
  const bibleAutoDetectEnabledRef = useRef(bibleAutoDetectEnabled);
  bibleAutoDetectEnabledRef.current = bibleAutoDetectEnabled;
  const initialTranscriptRef = useRef(transcript);
  const lastScannedTranscriptRef = useRef(transcript);
  const bibleReferenceContextRef = useRef<{ book: string; chapter: number } | null>(null);
  const socialGraphicsRef = useRef<HTMLElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number | null>(null);
  const meterGainRef = useRef(meterGain);
  const inputDbRef = useRef(inputDb);
  inputDbRef.current = inputDb;
  const isPreparingRef = useRef(isPreparing);
  isPreparingRef.current = isPreparing;
  const lastSpeechResultAtRef = useRef(Date.now());
  const lastAutomaticRestartAtRef = useRef(0);
  const restartSpeechRef = useRef<(reason: string) => Promise<void>>(async () => undefined);
  const networkCheckIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const restartTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isRestartingRef = useRef(false);
  const transcriptionAttemptRef = useRef(0);
  const liveStatusCallbackRef = useRef(onLiveStatusChange);
  liveStatusCallbackRef.current = onLiveStatusChange;
  const metaOAuthCallbackRef = useRef<(code: string) => void>(() => undefined);
  const checkInternetRef = useRef<() => void>(() => undefined);
  const customVocabularyRef = useRef(customVocabulary);
  customVocabularyRef.current = customVocabulary;
  const speakerSegmentsRef = useRef(speakerSegments);
  speakerSegmentsRef.current = speakerSegments;
  const transcriptChunksLengthRef = useRef(transcriptChunks.length);
  transcriptChunksLengthRef.current = transcriptChunks.length;
  const setBibleAutoDetectEnabledRef = useRef<(enabled: boolean) => void>(() => undefined);

  const setBibleAutoDetectEnabled = (enabled: boolean) => {
    localStorage.setItem('stageTimerBibleAutoDetect', String(enabled));
    if (onBibleAutoDetectChange) onBibleAutoDetectChange(enabled);
    else setLocalBibleAutoDetectEnabled(enabled);
  };
  setBibleAutoDetectEnabledRef.current = setBibleAutoDetectEnabled;

  useEffect(() => {
    let active = true;
    const loadTranslation = (id: string) => {
      bibleReferenceContextRef.current = null;
      void loadSelectedBibleReferenceIndex(id).then(index => {
        if (active) setBibleReferenceIndex(index);
      }).catch(error => {
        console.error(`Could not load Bible reference bounds for ${id}.`, error);
        if (active) setBibleReferenceIndex(defaultBibleReferenceIndex as BibleReferenceIndex);
      });
    };
    const handleTranslationChange = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) loadTranslation(id);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'stageTimerBibleTranslation' && event.newValue) loadTranslation(event.newValue);
    };

    loadTranslation(localStorage.getItem('stageTimerBibleTranslation') || 'KJV');
    window.addEventListener('stage-timer-bible-translation-changed', handleTranslationChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.removeEventListener('stage-timer-bible-translation-changed', handleTranslationChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateTranscript = (nextTranscript: string) => {
    const updatedAt = Date.now();
    transcriptRef.current = nextTranscript;
    if (!nextTranscript) bibleReferenceContextRef.current = null;
    setTranscript(nextTranscript);
    let localSaved = false;
    try {
      localStorage.setItem(TRANSCRIPT_STORAGE_KEY, nextTranscript);
      localStorage.setItem(TRANSCRIPT_UPDATED_AT_KEY, String(updatedAt));
      localSaved = true;
    } catch {
      localSaved = false;
    }
    const databaseWrite = window.electronAPI?.dbSet?.(TRANSCRIPT_STORAGE_KEY, { text: nextTranscript, updatedAt });
    if (databaseWrite) {
      void databaseWrite.then(result => setTranscriptSaveError(!localSaved && !result.ok)).catch(() => setTranscriptSaveError(!localSaved));
    } else {
      setTranscriptSaveError(!localSaved);
    }
  };

  useEffect(() => {
    void window.electronAPI?.dbGet?.(TRANSCRIPT_STORAGE_KEY).then(saved => {
      if (!saved || transcriptRef.current !== initialTranscriptRef.current) return;
      try {
        const checkpoint = JSON.parse(saved) as { text?: unknown; updatedAt?: unknown };
        if (typeof checkpoint.text !== 'string' || typeof checkpoint.updatedAt !== 'number') return;
        let localUpdatedAt = 0;
        try {
          localUpdatedAt = Number(localStorage.getItem(TRANSCRIPT_UPDATED_AT_KEY)) || 0;
        } catch {
          localUpdatedAt = 0;
        }
        if (checkpoint.updatedAt > localUpdatedAt) {
          lastScannedTranscriptRef.current = checkpoint.text;
          bibleReferenceContextRef.current = null;
          updateTranscript(checkpoint.text);
        }
      } catch {
        return;
      }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!userScrolledUp) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [transcript, interim, userScrolledUp]);

  useEffect(() => {
    if (!bibleAutoDetectEnabled) {
      lastScannedTranscriptRef.current = transcript;
      return;
    }

    const previousScannedTranscript = lastScannedTranscriptRef.current;
    const transcriptWasReplaced = !transcript.startsWith(previousScannedTranscript);
    const previousLength = transcriptWasReplaced ? 0 : previousScannedTranscript.length;
    const references = findAllBibleReferences(transcript, bibleReferenceIndex, bibleReferenceContextRef.current ?? undefined);
    lastScannedTranscriptRef.current = transcript;

    for (const reference of references) {
      if (reference.endIndex > previousLength) {
        bibleReferenceContextRef.current = { book: reference.book, chapter: reference.chapter };
        setDetectedBibleReference({ book: reference.book, chapter: reference.chapter, verse: reference.verse, label: reference.label });
        window.dispatchEvent(new CustomEvent('stage-timer-bible-suggestion', { detail: reference }));
      }
    }
  }, [bibleAutoDetectEnabled, bibleReferenceIndex, transcript]);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('stage-timer-transcription-state', { detail: { isListening } }));
  }, [isListening]);

  useEffect(() => {
    liveStatusCallbackRef.current?.({ isListening, inputLevel, internetStatus, status });
  }, [inputLevel, internetStatus, isListening, status]);

  useEffect(() => {
    if (socialGraphics.length > 0) {
      requestAnimationFrame(() => socialGraphicsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, [socialGraphics]);

  useEffect(() => {
    if (!previewGraphic) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewGraphic(null);
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const currentIndex = socialGraphics.findIndex(graphic => graphic.day === previewGraphic.day);
        const direction = event.key === 'ArrowRight' ? 1 : -1;
        const nextIndex = (currentIndex + direction + socialGraphics.length) % socialGraphics.length;
        const nextGraphic = socialGraphics[nextIndex];
        if (nextGraphic) {
          setPreviewGraphic(nextGraphic);
          setSelectedGraphicDay(nextGraphic.day);
        }
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [previewGraphic, socialGraphics]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data.type === 'META_OAUTH_CODE') {
        void metaOAuthCallbackRef.current(event.data.code);
      } else if (event.data.type === 'META_OAUTH_ERROR') {
        setMetaError(event.data.error || 'Meta connection failed');
        setMetaConnecting(false);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  useEffect(() => {
    meterGainRef.current = meterGain;
  }, [meterGain]);

  useEffect(() => {
    checkInternetRef.current();
  }, []);

  useEffect(() => {
    // Load AI provider status and prompt templates
    void window.electronAPI?.getAiProviderStatus?.()
      .then(result => {
        if (result) {
          setTokenConfigured(result.copilot);
          setSecureStorageAvailable(result.encryptionAvailable);
        }
      })
      .catch(() => undefined);
    void window.electronAPI?.getPromptTemplates?.()
      .then(templates => {
        if (templates) setPromptTemplates(templates);
      })
      .catch(() => undefined);
    void navigator.mediaDevices?.enumerateDevices().then(list => setDevices(list.filter(device => device.kind === 'audioinput'))).catch(() => undefined);
    
    const handleSpeechEvent = (event: { type: string; finalText?: string; interimText?: string; error?: string }) => {
      if (event.type === 'start') {
        setIsListening(true);
        setStatus('Listening in Google Chrome');
        setError('');
        lastSpeechResultAtRef.current = Date.now();
        setSpeechHealth('receiving');
        isRestartingRef.current = false;
      } else if (event.type === 'end') {
        if (!isRestartingRef.current) {
          setIsListening(false);
          setBibleAutoDetectEnabledRef.current(false);
          setInterim('');
          setStatus('Stopped');
          setSpeechHealth('waiting');
          stopMeter();
        }
      } else if (event.type === 'error') {
        const transientErrors = ['network', 'no-speech', 'audio-capture', 'aborted'];
        const isTransient = transientErrors.includes(event.error || '');
        if (isTransient) {
          setError(`Speech service interrupted (${event.error}). Reconnecting…`);
          setStatus('Reconnecting speech service');
          if (!isRestartingRef.current && !restartTimeoutRef.current) {
            restartTimeoutRef.current = setTimeout(() => {
              restartTimeoutRef.current = null;
              void restartSpeechRef.current(`Speech service interrupted (${event.error}). Reconnecting…`);
            }, 2000);
          }
        } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError('Google Chrome microphone permission was denied. Allow microphone access and try again.');
          setIsListening(false);
          setBibleAutoDetectEnabledRef.current(false);
          setInterim('');
          setStatus('Permission denied');
          setSpeechHealth('waiting');
          stopMeter();
        } else {
          setError(`Google Chrome speech recognition error: ${event.error || 'unknown error'}`);
          setIsListening(false);
          setBibleAutoDetectEnabledRef.current(false);
          setInterim('');
          setStatus('Chrome recognition error');
          setSpeechHealth('waiting');
          stopMeter();
        }
      } else if (event.type === 'result') {
        const finalText = event.finalText?.trim() || '';
        const interimText = event.interimText?.trim() || '';
        if (finalText || interimText) {
          lastSpeechResultAtRef.current = Date.now();
          setSpeechHealth('receiving');
        }
        
        if (finalText) {
          setInterim('');
          // Apply custom vocabulary
          const vocabText = applyCustomVocabulary(finalText, customVocabularyRef.current);
          // Auto-punctuate
          const punctuatedText = autoPunctuate(vocabText);
          if (bibleAutoDetectEnabledRef.current) {
            const intents = findBibleNavigationIntents(punctuatedText);
            const latestIntent = intents[intents.length - 1];
            if (latestIntent) window.dispatchEvent(new CustomEvent('stage-timer-bible-navigation-request', { detail: latestIntent }));
          }
          
          // Detect speaker
          const chunkIndex = transcriptChunksLengthRef.current;
          const currentSpeakerSegments = speakerSegmentsRef.current;
          const previousSpeaker = currentSpeakerSegments.length > 0 ? currentSpeakerSegments[currentSpeakerSegments.length - 1].speaker : 'Preacher';
          const speaker = detectSpeaker(punctuatedText, previousSpeaker, chunkIndex);
          
          // Add segment with timestamp
          const now = Date.now();
          const segment = { speaker, text: punctuatedText, startTime: now, endTime: now };
          setSpeakerSegments(prev => [...prev, segment]);
          setTranscriptChunks(prev => [...prev, punctuatedText]);
          
          const current = transcriptRef.current;
          const separator = current && !/\s$/.test(current) && !/^[.,?!;:]/.test(punctuatedText) ? ' ' : '';
          const nextTranscript = `${current}${separator}${punctuatedText}`;
          updateTranscript(nextTranscript);
          
        } else {
          setInterim(interimText);
        }
      }
    };
    
    const unsubscribe = window.electronAPI?.onSpeechRecognitionEvent?.(handleSpeechEvent);
    
    // Periodic network check and auto-restart
    networkCheckIntervalRef.current = setInterval(() => {
      if (isListening && internetStatus === 'offline') {
        checkInternetRef.current();
      }
    }, 10000);
    
    return () => {
      unsubscribe?.();
      if (networkCheckIntervalRef.current) clearInterval(networkCheckIntervalRef.current);
      networkCheckIntervalRef.current = null;
    };
  }, [bibleReferenceIndex, isListening, internetStatus]);

  useEffect(() => () => {
    void window.electronAPI?.stopChromeSpeechRecognition?.().catch(error => console.error('Could not stop speech recognition during cleanup:', error));
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    if (networkCheckIntervalRef.current) clearInterval(networkCheckIntervalRef.current);
    if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    void audioContextRef.current?.close().catch(() => undefined);
  }, []);

  const startMeter = async () => {
    if (streamRef.current) return;
    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : {}),
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      setInputLabel(stream.getAudioTracks()[0]?.label || 'Default microphone');
      void navigator.mediaDevices.enumerateDevices().then(list => setDevices(list.filter(device => device.kind === 'audioinput'))).catch(() => undefined);
      audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const sample = () => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const value of samples) {
          const normalized = (value - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / samples.length) * meterGainRef.current;
        setInputLevel(Math.min(1, rms * 3.4));
        const rawRms = Math.sqrt(sum / samples.length);
        const decibels = rawRms > 0 ? Math.max(-60, Math.round(20 * Math.log10(rawRms))) : -60;
        inputDbRef.current = decibels;
        setInputDb(decibels);
        animationRef.current = requestAnimationFrame(sample);
      };
      sample();
    } catch (error) {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
      stream?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (audioContext && audioContext !== audioContextRef.current) {
        void audioContext.close().catch(() => undefined);
      }
      if (audioContextRef.current) {
        void audioContextRef.current.close().catch(() => undefined);
      }
      audioContextRef.current = null;
      throw error;
    }
  };

  const stopMeter = () => {
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    setInputLevel(0);
    inputDbRef.current = -60;
    setInputDb(-60);
    setInputLabel('Microphone not connected');
  };

  const startTranscription = async () => {
    const attemptId = ++transcriptionAttemptRef.current;
    const wasCancelled = () => transcriptionAttemptRef.current !== attemptId;
    if (!isListening) lastAutomaticRestartAtRef.current = 0;
    lastSpeechResultAtRef.current = Date.now();
    setSpeechHealth('waiting');
    setBibleAutoDetectEnabled(true);
    setError('');
    setIsPreparing(true);
    setStatus('Connecting to Google Chrome');
    
    const maxRetries = 3;
    let lastError: Error | null = null;
    
    try {
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        if (wasCancelled()) return;
        try {
          setStatus(attempt === 1 ? 'Connecting to Google Chrome' : `Retrying... (${attempt}/${maxRetries})`);
          await startMeter();
          if (wasCancelled()) {
            stopMeter();
            return;
          }
          const result = await window.electronAPI?.startChromeSpeechRecognition?.({
            language: 'en-US',
            deviceLabel: streamRef.current?.getAudioTracks()[0]?.label || inputLabel,
          });
          if (wasCancelled()) {
            await window.electronAPI?.stopChromeSpeechRecognition?.();
            stopMeter();
            return;
          }
          if (!result) throw new Error('The Google Chrome speech bridge is unavailable. Restart the updated desktop app and try again.');
          setStatus(result.customTrack
            ? `Listening in Google Chrome · ${result.selectedDevice}`
            : `Listening in Google Chrome · ${result.selectedDevice} (Chrome input)`);
          setIsListening(true);
          return; // Success - exit the retry loop
        } catch (cause) {
          if (wasCancelled()) {
            stopMeter();
            return;
          }
          lastError = cause instanceof Error ? cause : new Error(String(cause));
          console.error(`Transcription start attempt ${attempt} failed:`, lastError.message);
          
          // If this isn't the last attempt, wait before retrying
          if (attempt < maxRetries) {
            stopMeter();
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt)); // Exponential backoff: 1s, 2s
            if (wasCancelled()) return;
          }
        }
      }
      
      // All retries failed
      stopMeter();
      setStatus('Transcription unavailable');
      setError(lastError?.message || 'Could not start Google Chrome speech recognition after multiple attempts. Check Chrome installation and microphone permission.');
      setIsListening(false);
      setBibleAutoDetectEnabled(false);
      setInterim('');
      setSpeechHealth('waiting');
    } finally {
      if (!wasCancelled()) setIsPreparing(false);
    }
  };

  const restartSpeechRecognition = async (reason: string) => {
    if (!isListening || isPreparing || isRestartingRef.current) return;
    isRestartingRef.current = true;
    setStatus('Refreshing speech recognition');
    setError(reason);
    lastSpeechResultAtRef.current = Date.now();
    const attemptId = transcriptionAttemptRef.current;
    try {
      await window.electronAPI?.stopChromeSpeechRecognition?.();
      if (attemptId !== transcriptionAttemptRef.current) return;
      await startTranscription();
    } catch (cause) {
      setIsListening(false);
      setBibleAutoDetectEnabled(false);
      setStatus('Speech recognition unavailable');
      setError(cause instanceof Error ? cause.message : 'Could not restart speech recognition.');
      setSpeechHealth('waiting');
      stopMeter();
    } finally {
      isRestartingRef.current = false;
    }
  };
  restartSpeechRef.current = restartSpeechRecognition;

  useEffect(() => {
    if (!isListening) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      const health = getSpeechHealth(inputDbRef.current, lastSpeechResultAtRef.current, now);
      setSpeechHealth(previous => previous === health ? previous : health);
      if (shouldAutoRestartSpeech(health, lastAutomaticRestartAtRef.current, now) &&
        !isPreparingRef.current && !isRestartingRef.current && !restartTimeoutRef.current) {
        lastAutomaticRestartAtRef.current = now;
        void restartSpeechRef.current('Microphone input is active, but speech recognition has returned no text. Reconnecting; check the selected microphone, internet connection, and Windows audio enhancements if this continues.');
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isListening]);

  const toggleMicrophoneTest = async () => {
    if (streamRef.current) {
      stopMeter();
      setStatus('Ready');
      return;
    }
    try {
      await startMeter();
      setStatus('Microphone test');
    } catch (cause) {
      setStatus('Microphone unavailable');
      setError(cause instanceof Error ? cause.message : 'Could not access the microphone. Check Windows microphone permissions.');
    }
  };

  const stopTranscription = () => {
    transcriptionAttemptRef.current += 1;
    if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
    restartTimeoutRef.current = null;
    isRestartingRef.current = false;
    void window.electronAPI?.stopChromeSpeechRecognition?.().catch(error => console.error('Could not stop speech recognition:', error));
    stopMeter();
    setIsPreparing(false);
    setIsListening(false);
    setBibleAutoDetectEnabled(false);
    setInterim('');
    setStatus('Stopped');
    setSpeechHealth('waiting');
  };

  const clearTranscript = () => {
    updateTranscript('');
    lastScannedTranscriptRef.current = '';
    bibleReferenceContextRef.current = null;
    setDetectedBibleReference(null);
    setTranscriptChunks([]);
    setSpeakerSegments([]);
    setInterim('');
    setSearchQuery('');
    setSearchMatchIndex(-1);
    setUserScrolledUp(false);
    setTranscriptCopyStatus('idle');
    setAnalysis('');
    setAnalysisError('');
    setSocialGraphics([]);
    setSelectedGraphicDay(null);
    setPreviewGraphic(null);
    setGraphicError('');
    window.dispatchEvent(new CustomEvent('stage-timer-bible-suggestion-cancel'));
  };

  const remoteTranscribeHandlerRef = useRef<(command: { action?: string; text?: string }) => void>(() => undefined);
  remoteTranscribeHandlerRef.current = (command) => {
    switch (command.action) {
      case 'start':
        if (!isListening && !isPreparing) void startTranscription();
        break;
      case 'stop':
        if (isListening || isPreparing) stopTranscription();
        break;
      case 'clear':
        clearTranscript();
        break;
      case 'set':
        if (!isListening && typeof command.text === 'string') updateTranscript(command.text);
        break;
    }
  };

  useEffect(() => {
    window.electronAPI?.remotePublish?.({ transcribe: { transcript, interim, isListening, status, bibleReference: detectedBibleReference } });
  }, [transcript, interim, isListening, status, detectedBibleReference]);

  useEffect(() => {
    const off = window.electronAPI?.onRemoteCommand?.((command: { scope?: string; action?: string; text?: string }) => {
      if (command?.scope === 'transcribe') remoteTranscribeHandlerRef.current(command);
    });
    return () => { off?.(); };
  }, []);

  const checkInternet = async () => {
    setInternetStatus('checking');
    try {
      const result = await window.electronAPI?.checkInternetConnection?.();
      if (!result) throw new Error('The desktop network checker is unavailable. Restart the updated app and try again.');
      if (result.online) {
        setInternetStatus('online');
        setError('');
        // Auto-restart transcription if it was listening and network recovered
        if (isListening && !isPreparing && !isRestartingRef.current) {
            if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
          setStatus('Network restored, restarting transcription…');
          restartTimeoutRef.current = setTimeout(() => {
              restartTimeoutRef.current = null;
              void restartSpeechRef.current('Internet access has returned. Reconnecting speech recognition…');
          }, 1000);
        }
      } else {
        setInternetStatus('offline');
        const failures = result.checks?.filter(check => !check.online).map(check => {
          const host = new URL(check.endpoint).hostname;
          return `${host}: ${check.error || `HTTP ${check.status}`}`;
        });
        setError(failures?.length ? `The desktop app could not reach its internet checks. ${failures.join('; ')}` : 'The desktop app could not reach the internet checks.');
      }
    } catch (cause) {
      setInternetStatus('offline');
      setError(cause instanceof Error ? cause.message : 'Could not check internet access from the desktop app.');
    }
  };

  checkInternetRef.current = () => { void checkInternet(); };
  useEffect(() => {
    const requestCheck = () => checkInternetRef.current();
    window.addEventListener('stage-timer-check-internet', requestCheck);
    return () => window.removeEventListener('stage-timer-check-internet', requestCheck);
  }, []);

  const saveToken = async () => {
    if (!token.trim()) return;
    try {
      const result = await window.electronAPI?.saveCopilotToken?.(token.trim());
      if (!result?.ok) throw new Error(result?.error || 'Could not securely save the token.');
      setToken('');
      setTokenConfigured(true);
      setShowSettings(false);
      setAnalysisError('');
    } catch (cause) {
      setAnalysisError(cause instanceof Error ? cause.message : 'Could not save GitHub Copilot token.');
    }
  };

  const clearToken = async () => {
    await window.electronAPI?.clearCopilotToken?.();
    setTokenConfigured(false);
    setToken('');
  };

  const analyzeTranscript = async () => {
    if (!transcript.trim()) return;
    setIsAnalyzing(true);
    setAnalysisError('');
    setAnalysis('');
    setSocialGraphics([]);
    setSelectedGraphicDay(null);
    try {
      const result: { text: string; provider?: string } | undefined = await window.electronAPI?.analyzeChurchTranscript?.({ transcript });
      if (!result?.text) throw new Error('The analysis did not return any content.');
      setAnalysis(result.text);
      if (result.provider) {
        console.log(`[AI] Analysis completed using ${result.provider}`);
      }
    } catch (cause) {
      setAnalysisError(cause instanceof Error ? cause.message : 'Analysis failed. Check your AI provider settings and internet connection.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const downloadTranscript = () => {
    const blob = new Blob([transcript], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `church-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const copyTranscript = async () => {
    try {
      await navigator.clipboard.writeText(transcript);
      setTranscriptCopyStatus('copied');
    } catch {
      setTranscriptCopyStatus('failed');
    }
    window.setTimeout(() => setTranscriptCopyStatus('idle'), 2500);
  };

  const copyAnalysis = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(analysis);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopyStatus('copied');
    } catch {
      try {
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = analysis;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        const succeeded = document.execCommand('copy');
        temporaryInput.remove();
        setCopyStatus(succeeded ? 'copied' : 'failed');
      } catch {
        setCopyStatus('failed');
      }
    }
    window.setTimeout(() => setCopyStatus('idle'), 2500);
  };

  const makeSocialPosts = async () => {
    setGraphicError('');
    setIsGeneratingGraphics(true);
    setGraphicsProgress(0);
    try {
      const source = parseSocialPlanEntries(analysis);
      if (source.length !== 7) throw new Error('Could not find all seven daily graphic entries. Use Day 1: headline through Day 7: headline, with one attribution line under each, then try again.');

      const parsedTitle = analysis.match(/^\s*#{1,3}\s*Suggested sermon title\s*\n+\s*\*{0,2}([^\n*]+?)\*{0,2}\s*$/im)?.[1]?.replace(/^['"]|['"]$/g, '').trim();
      const title = sermonTitle.trim() || parsedTitle || source[0].attribution.match(/sermon titled\s+["“](.+?)["”]/i)?.[1] || source[0].headline;
      const dateValue = new Date(`${serviceDate}T12:00:00`);
      if (Number.isNaN(dateValue.getTime())) throw new Error('Choose a valid service date before creating graphics.');
      const dateLabel = dateValue.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
      const attribution = `From ${dateLabel} sermon titled "${title}"`;

      const graphics: SocialGraphic[] = [];
      for (const [index, item] of source.entries()) {
        graphics.push(makeSocialGraphic(item.day, item.headline, attribution, designIndex, churchName, socialMedia, churchLogo));
        setGraphicsProgress(index + 1);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      setSocialGraphics(graphics);
      setSelectedGraphicDay(graphics[0]?.day ?? null);
      setDesignIndex(current => (current + 1) % GRAPHIC_THEMES.length);
      setIsDraftCollapsed(true);
    } catch (cause) {
      setGraphicError(cause instanceof Error ? cause.message : 'Could not create the social graphics.');
    } finally {
      setIsGeneratingGraphics(false);
    }
  };

  const downloadGraphic = (graphic: SocialGraphic) => {
    const anchor = document.createElement('a');
    anchor.href = graphic.dataUrl;
    anchor.download = `sermon-social-day-${graphic.day}.png`;
    anchor.click();
  };

  const navigatePreview = (direction: -1 | 1) => {
    if (!previewGraphic || socialGraphics.length === 0) return;
    const currentIndex = socialGraphics.findIndex(graphic => graphic.day === previewGraphic.day);
    const nextIndex = (currentIndex + direction + socialGraphics.length) % socialGraphics.length;
    const nextGraphic = socialGraphics[nextIndex];
    if (nextGraphic) {
      setPreviewGraphic(nextGraphic);
      setSelectedGraphicDay(nextGraphic.day);
    }
  };

  const downloadSelectedGraphics = async () => {
    const selected = socialGraphics;
    if (!selected.length) return;
    setIsZipping(true);
    try {
      const zip = new JSZip();
      selected.forEach(graphic => zip.file(`sermon-social-day-${graphic.day}.png`, graphic.dataUrl.split(',')[1], { base64: true }));
      const archive = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(archive);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'sermon-social-graphics.zip';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setGraphicError('Could not package the selected images. Try downloading them individually.');
    } finally {
      setIsZipping(false);
    }
  };

  const saveMetaConfig = (key: string, value: string) => {
    localStorage.setItem(key, value);
  };

  const saveAiConfig = async (key: string, value: string) => {
    localStorage.setItem(key, value);
    if (key === 'geminiApiKey') await saveGeminiKey(value);
    else if (key === 'openaiApiKey') await saveOpenAIKey(value);
    else if (key === 'openrouterApiKey') await saveOpenRouterKey(value);
  };

  const exchangeForLongLivedToken = async (shortLivedToken: string): Promise<string> => {
    const response = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${metaAppId}&client_secret=${metaAppSecret}&fb_exchange_token=${shortLivedToken}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'Failed to exchange token');
    return data.access_token;
  };

  const fetchUserPages = async (userToken: string) => {
    const response = await fetch(`https://graph.facebook.com/v19.0/me/accounts?access_token=${userToken}&fields=id,name,access_token,instagram_business_account{id}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || 'Failed to fetch pages');
    return data.data || [];
  };

  const handleMetaOAuthCallback = async (code: string) => {
    setMetaConnecting(true);
    setMetaError('');
    try {
      const redirectUri = `${window.location.origin}/#/meta-callback`;
      const response = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?client_id=${metaAppId}&client_secret=${metaAppSecret}&redirect_uri=${encodeURIComponent(redirectUri)}&code=${code}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || 'Failed to get access token');
      
      const shortLivedToken = data.access_token;
      const longLivedToken = await exchangeForLongLivedToken(shortLivedToken);
      saveMetaConfig('metaUserToken', longLivedToken);
      
      const pages = await fetchUserPages(longLivedToken);
      setMetaAccounts(pages);
      if (pages.length > 0) {
        const firstPage = pages[0];
        saveMetaConfig('metaPageId', firstPage.id);
        saveMetaConfig('metaPageToken', firstPage.access_token);
        setMetaPageId(firstPage.id);
        setMetaPageToken(firstPage.access_token);
        if (firstPage.instagram_business_account) {
          saveMetaConfig('metaIgUserId', firstPage.instagram_business_account.id);
          saveMetaConfig('metaIgToken', firstPage.access_token);
          setMetaIgUserId(firstPage.instagram_business_account.id);
        }
      }
      setMetaConnected(true);
    } catch (cause) {
      setMetaError(cause instanceof Error ? cause.message : 'Meta connection failed');
    } finally {
      setMetaConnecting(false);
    }
  };
  metaOAuthCallbackRef.current = (code) => { void handleMetaOAuthCallback(code); };

  const initiateMetaOAuth = () => {
    if (!metaAppId || !metaAppSecret) {
      setMetaError('Please configure Meta App ID and App Secret first');
      return;
    }
    const scope = 'pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish,business_management';
    const redirectUri = `${window.location.origin}/#/meta-callback`;
    const authUrl = `https://www.facebook.com/v19.0/dialog/oauth?client_id=${metaAppId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&response_type=code`;
    window.open(authUrl, 'meta-oauth', 'width=600,height=700');
  };

  const selectMetaAccount = (account: {id: string; name: string; access_token: string; instagram_business_account?: {id: string}}) => {
    saveMetaConfig('metaPageId', account.id);
    saveMetaConfig('metaPageToken', account.access_token);
    setMetaPageId(account.id);
    setMetaPageToken(account.access_token);
    if (account.instagram_business_account) {
      saveMetaConfig('metaIgUserId', account.instagram_business_account.id);
      setMetaIgUserId(account.instagram_business_account.id);
    }
  };

  // --- AI Provider Key Handlers ---
  const saveGeminiKey = async (key: string) => {
    setGeminiApiKey(key);
    localStorage.setItem('geminiApiKey', key);
    try {
      await window.electronAPI?.saveGeminiKey?.(key);
    } catch (e) {
      console.error('Failed to save Gemini key:', e);
    }
  };

  const saveOpenAIKey = async (key: string) => {
    setOpenaiApiKey(key);
    localStorage.setItem('openaiApiKey', key);
    try {
      await window.electronAPI?.saveOpenAIKey?.(key);
    } catch (e) {
      console.error('Failed to save OpenAI key:', e);
    }
  };

  const saveOpenRouterKey = async (key: string) => {
    setOpenrouterApiKey(key);
    localStorage.setItem('openrouterApiKey', key);
    try {
      await window.electronAPI?.saveOpenRouterKey?.(key);
    } catch (e) {
      console.error('Failed to save OpenRouter key:', e);
    }
  };

  // --- Prompt Template Handlers ---
  const savePromptTemplate = async (template: { name: string; prompt: string; isDefault?: boolean; id?: string }) => {
    try {
      await window.electronAPI?.savePromptTemplate?.(template);
      const templates = await window.electronAPI?.getPromptTemplates?.();
      if (templates) setPromptTemplates(templates);
    } catch (e) {
      console.error('Failed to save prompt template:', e);
    }
  };

  const deletePromptTemplate = async (id: string) => {
    try {
      await window.electronAPI?.deletePromptTemplate?.(id);
      const templates = await window.electronAPI?.getPromptTemplates?.();
      if (templates) setPromptTemplates(templates);
    } catch (e) {
      console.error('Failed to delete prompt template:', e);
    }
  };

  // --- Settings Export/Import ---
  const exportSettings = async () => {
    try {
      const data = await window.electronAPI?.exportSettings?.();
      if (data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `mediaguy-settings-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      console.error('Failed to export settings:', e);
    }
  };

  const importSettings = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await window.electronAPI?.importSettings?.(data);
      // Reload provider status
      const status = await window.electronAPI?.getAiProviderStatus?.();
      if (status) {
        setTokenConfigured(status.copilot);
        setSecureStorageAvailable(status.encryptionAvailable);
      }
      const templates = await window.electronAPI?.getPromptTemplates?.();
      if (templates) setPromptTemplates(templates);
    } catch (e) {
      console.error('Failed to import settings:', e);
    }
  };

  // --- Keyboard Shortcuts ---
  const shortcuts = [
    { keys: ['Space'], action: 'Play/Pause Timer' },
    { keys: ['R'], action: 'Reset Timer' },
    { keys: ['+', '='], action: 'Add 1 Minute' },
    { keys: ['-', '_'], action: 'Subtract 1 Minute' },
    { keys: ['F'], action: 'Fullscreen Timer Display' },
    { keys: ['S'], action: 'Start/Stop Detection & Transcription' },
    { keys: ['Ctrl', 'S'], action: 'Save Transcript' },
    { keys: ['Ctrl', 'Shift', 'S'], action: 'Download Transcript' },
    { keys: ['Ctrl', 'K'], action: 'Open Command Palette' },
    { keys: ['Ctrl', ','], action: 'Open Settings' },
    { keys: ['Ctrl', 'H'], action: 'Toggle High Contrast' },
    { keys: ['Ctrl', '+'], action: 'Increase Font Size' },
    { keys: ['Ctrl', '-'], action: 'Decrease Font Size' },
    { keys: ['Escape'], action: 'Close Modals/Overlays' },
  ];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'k') {
        e.preventDefault();
        setActiveSettingsTab('shortcuts');
        setShowSettingsModal(true);
      }
      if (e.ctrlKey && e.key === 'h') {
        e.preventDefault();
        setHighContrast(v => { const n = !v; localStorage.setItem('highContrast', String(n)); return n; });
      }
      if (e.ctrlKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setFontScale(v => { const n = Math.min(150, v + 10); localStorage.setItem('fontScale', String(n)); return n; });
      }
      if (e.ctrlKey && e.key === '-') {
        e.preventDefault();
        setFontScale(v => { const n = Math.max(50, v - 10); localStorage.setItem('fontScale', String(n)); return n; });
      }
      if (e.key === 'Escape') {
        setPreviewGraphic(null);
        setShowSettingsModal(false);
        setShowSetup(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Apply high contrast and font scale
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', `${fontScale / 100}`);
    if (highContrast) document.documentElement.classList.add('high-contrast');
    else document.documentElement.classList.remove('high-contrast');
  }, [highContrast, fontScale]);

  const scheduleToMeta = async (graphic: SocialGraphic, publishNow: boolean = false) => {
    if (!metaPageToken || (!metaPageId && !metaIgUserId)) {
      setMetaError('Please connect a Facebook Page or Instagram account first');
      return;
    }
    
    setMetaScheduling(prev => ({ ...prev, [graphic.day]: true }));
    setMetaError('');
    
    try {
      const base64Data = graphic.dataUrl.split(',')[1];
      const blob = await (await fetch(`data:image/png;base64,${base64Data}`)).blob();
      const formData = new FormData();
      formData.append('source', blob, `sermon-day-${graphic.day}.png`);
      formData.append('caption', `${graphic.headline}\n\n${graphic.attribution}\n\n#SermonNotes #ChurchMedia`);
      formData.append('access_token', metaPageToken);
      
      if (publishNow) {
        formData.append('published', 'true');
      } else {
        const scheduleTime = Math.floor(Date.now() / 1000) + 3600; // 1 hour from now
        formData.append('published', 'false');
        formData.append('scheduled_publish_time', String(scheduleTime));
      }

      let endpoint = `https://graph.facebook.com/v19.0/${metaPageId}/photos`;
      const igToken = localStorage.getItem('metaIgToken');
      if (metaIgUserId && igToken) {
        endpoint = `https://graph.facebook.com/v19.0/${metaIgUserId}/media`;
        formData.append('media_type', 'IMAGE');
        formData.append('access_token', igToken);
      }

      const response = await fetch(endpoint, { method: 'POST', body: formData });
      const data = await response.json();
      
      if (!response.ok) throw new Error(data.error?.message || 'Failed to schedule post');
      
      alert(`Successfully ${publishNow ? 'posted' : 'scheduled'} Day ${graphic.day} graphic!`);
    } catch (cause) {
      setMetaError(cause instanceof Error ? cause.message : 'Failed to schedule post');
    } finally {
      setMetaScheduling(prev => ({ ...prev, [graphic.day]: false }));
    }
  };

  const db = inputDb;
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const transcriptMatches: number[] = [];
  if (normalizedSearch) {
    const normalizedTranscript = transcript.toLocaleLowerCase();
    let position = 0;
    while ((position = normalizedTranscript.indexOf(normalizedSearch, position)) !== -1) {
      transcriptMatches.push(position);
      position += normalizedSearch.length;
    }
  }

  const navigateTranscriptMatch = (direction: -1 | 1) => {
    if (transcriptMatches.length === 0) return;
    const currentIndex = searchMatchIndex < 0 ? (direction === 1 ? -1 : 0) : searchMatchIndex;
    const nextIndex = (currentIndex + direction + transcriptMatches.length) % transcriptMatches.length;
    const start = transcriptMatches[nextIndex];
    transcriptTextareaRef.current?.focus();
    transcriptTextareaRef.current?.setSelectionRange(start, start + normalizedSearch.length);
    setSearchMatchIndex(nextIndex);
  };

  return (
    <div className={embedded ? 'flex h-full min-h-0 flex-col bg-[#090d13]' : 'mx-auto grid w-full max-w-[1580px] gap-4 lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:items-stretch'}>
      {!embedded && <aside className="flex flex-col border border-slate-700 bg-[#121b27] lg:min-h-[calc(100vh-7rem)]">
        <header className="flex items-center justify-between border-b border-slate-700 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center bg-red-500/10 text-red-300"><Activity size={17} /></span>
            <div><h2 className="text-sm font-bold text-white">Transcribe / Bible Detect</h2><p className="text-[10px] text-slate-400">Live speech or pasted text</p></div>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setShowSetup(true)} className="grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white" title="Audio setup details" aria-label="Audio setup details"><Cable size={15} /></button>
            <HelpShortcut section="auto-detect" label="Auto Detect and transcription help" />
          </div>
        </header>

        <div className="space-y-4 p-3.5">
          <section className="space-y-2.5" aria-label="Capture setup">
            <div className="flex items-center justify-between gap-2">
              <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${internetStatus === 'online' ? 'text-emerald-300' : internetStatus === 'offline' ? 'text-red-300' : 'text-slate-300'}`}>
                {internetStatus === 'online' ? <Wifi size={13} /> : <WifiOff size={13} />}
                {internetStatus === 'online' ? 'Internet connected' : internetStatus === 'offline' ? 'Internet unavailable' : 'Internet not checked'}
              </span>
              <button type="button" onClick={() => void checkInternet()} disabled={internetStatus === 'checking'} className="text-[10px] font-semibold text-cyan-300 hover:text-cyan-200 disabled:opacity-40">
                {internetStatus === 'checking' ? 'Checking…' : 'Check'}
              </button>
            </div>
            <label className="block space-y-1.5 text-[11px] font-semibold text-slate-300">
              Microphone source
              <select value={selectedDeviceId} onChange={event => setSelectedDeviceId(event.target.value)} disabled={isListening} className="h-9 w-full border border-slate-700 bg-slate-950 px-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none disabled:opacity-50">
                <option className="bg-slate-950 text-white" value="">System default microphone</option>
                {devices.map((device, index) => <option className="bg-slate-950 text-white" key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
              </select>
            </label>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="flex min-w-0 items-center gap-1.5 text-slate-300"><Mic size={12} className={isListening ? 'text-red-400' : 'text-slate-500'} /><span className="truncate">{inputLabel}</span></span>
                <span className={`shrink-0 font-mono ${isListening ? 'text-red-300' : 'text-slate-500'}`}>{isListening ? 'LIVE' : status.toUpperCase()}</span>
              </div>
              <div className="flex h-2 gap-0.5" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(inputLevel * 100)}>
                {Array.from({ length: 24 }, (_, index) => {
                  const active = index < Math.round(inputLevel * 24);
                  const color = index > 20 ? 'bg-red-500' : index > 16 ? 'bg-amber-400' : 'bg-emerald-500';
                  return <span key={index} className={`flex-1 transition-colors duration-75 ${active ? color : 'bg-slate-800'}`} />;
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500"><span>Input level</span><span className="font-mono">{db} dB</span></div>
            </div>
            <button type="button" onClick={() => void toggleMicrophoneTest()} disabled={isListening || isPreparing} className="inline-flex h-8 w-full items-center justify-center gap-1.5 border border-slate-700 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40">
              <Volume2 size={13} />{streamRef.current ? 'Stop microphone test' : 'Test microphone'}
            </button>
            <label className="block space-y-1 text-[10px] text-slate-400">
              <span className="flex items-center justify-between"><span className="flex items-center gap-1.5"><Volume2 size={12} /> Meter sensitivity</span><span>{meterGain.toFixed(1)}x</span></span>
              <input type="range" min="0.5" max="3" step="0.1" value={meterGain} onChange={event => setMeterGain(Number(event.target.value))} className="w-full accent-cyan-400" />
            </label>
          </section>

          <section className="border-t border-slate-700 pt-3" aria-label="Audio quality guidance">
            <h3 className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200"><Cable size={13} className="text-cyan-300" />Best audio setup</h3>
            <ul className="mt-2 space-y-2 text-[10px] leading-relaxed text-slate-400">
              <li className="flex gap-2"><ShieldCheck size={12} className="mt-0.5 shrink-0 text-emerald-400" /><span>Install <strong className="text-slate-200">Google Chrome</strong>. It powers speech recognition.</span></li>
              <li className="flex gap-2"><Wifi size={12} className="mt-0.5 shrink-0 text-cyan-300" /><span>Keep the PC online; recognition sends audio to Google’s speech service.</span></li>
              <li className="flex gap-2"><Cable size={12} className="mt-0.5 shrink-0 text-amber-300" /><span>Best: connect a clean mixer output focused on the preacher directly to the PC.</span></li>
            </ul>
            <p className="mt-2 border-l-2 border-amber-500/60 pl-2 text-[10px] leading-relaxed text-amber-100/80">Crowd noise, music, room echo, and clipping can reduce accuracy. This tool does not remove background noise; adjust the mixer and mic gain at the source.</p>
            <p className="mt-2 text-[9px] leading-relaxed text-slate-500">Meter sensitivity affects the display only, not microphone gain.</p>
          </section>

          {error && <p role="alert" className="border-l-2 border-red-500 bg-red-500/5 px-2 py-1.5 text-[10px] leading-relaxed text-red-200">{error}</p>}

          <section className="border-t border-slate-700 pt-3" aria-label="Social content tools">
            <h3 className="text-[11px] font-bold text-slate-200">Social content</h3>
            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">Optional AI analysis. Review edits; nothing publishes automatically.</p>
            <button type="button" onClick={analyzeTranscript} disabled={!transcript.trim() || isAnalyzing} className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 bg-emerald-800/80 px-2 text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
              {isAnalyzing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              {isAnalyzing ? 'Analyzing…' : 'Analyze transcript'}
            </button>
            {analysisError && <p role="alert" className="mt-2 text-[10px] text-red-300">{analysisError}</p>}
          </section>
        </div>
      </aside>}

      <section className={embedded ? 'flex h-full min-h-0 flex-col overflow-hidden' : 'flex min-h-[68vh] flex-col overflow-hidden border border-slate-700 bg-[#090d13] lg:min-h-[calc(100vh-7rem)]'}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#111a26] px-3 py-2.5 sm:px-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200"><span className={`h-2 w-2 rounded-full ${isListening ? 'animate-pulse bg-emerald-400' : 'bg-slate-600'}`} />{isListening ? 'Transcription live' : 'Transcript'}</div>
            <span className="mt-1 block text-[10px] text-slate-500">{transcript.trim() ? `${transcript.trim().split(/\s+/).length.toLocaleString()} words` : 'Editable transcript'} · {transcriptSaveError ? 'Local save unavailable' : 'Saved on this device'}</span>
            {internetStatus === 'offline' && (
              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-amber-300" role="status" aria-live="polite">
                <WifiOff size={11} className="animate-pulse" />
                <span>Offline — Auto-reconnecting…</span>
                <span className="text-[9px] text-amber-500">(Speech will restart when online)</span>
              </div>
            )}
            {internetStatus === 'checking' && (
              <div className="mt-1 flex items-center gap-1.5 text-[10px] text-cyan-300" role="status" aria-live="polite">
                <Loader2 size={11} className="animate-spin" />
                <span>Checking connection…</span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setShowTimestamps(v => !v)} title={showTimestamps ? 'Hide segment timestamps' : 'Show segment timestamps'} className={`inline-flex h-7 items-center justify-center gap-1 px-2 text-[10px] font-semibold transition-colors ${showTimestamps ? 'bg-cyan-900 text-cyan-100 border border-cyan-700' : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'}`}>
              <Clock size={11} /> TS
            </button>
            <button type="button" onClick={isListening || isPreparing ? stopTranscription : startTranscription} disabled={!isListening && !isPreparing && internetStatus !== 'online'} className={`inline-flex h-8 items-center justify-center gap-1.5 px-3 text-xs font-bold text-white transition-colors disabled:cursor-not-allowed ${isListening || isPreparing ? 'bg-red-700 hover:bg-red-600' : internetStatus === 'online' ? 'bg-cyan-700 hover:bg-cyan-600' : 'bg-slate-800 text-slate-500'}`} aria-label={isPreparing ? 'Cancel transcription connection' : isListening ? 'Stop Detection / Transcription' : 'Start Detection / Transcription'} title={isPreparing ? 'Cancel connection attempt' : undefined}>
              {isListening || isPreparing ? <Square size={12} /> : <Mic size={13} />}
              {isPreparing ? 'Cancel connection' : isListening ? 'Stop Detection / Transcription' : internetStatus === 'online' ? 'Start Detection / Transcription' : 'Internet required'}
            </button>
            {isListening && !embedded && (
              <label className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2 text-[10px] text-slate-300" title="Adjust the peak input sensitivity shown by the microphone meter">
                <Volume2 size={12} /> Peak
                <input type="range" min="0.5" max="3" step="0.1" value={meterGain} onChange={event => setMeterGain(Number(event.target.value))} className="w-20 accent-cyan-400" aria-label="Peak microphone sensitivity" />
                <span className="w-7 text-right font-mono">{meterGain.toFixed(1)}x</span>
              </label>
            )}
            <button type="button" onClick={() => { setActiveSettingsTab('general'); setShowSettingsModal(true); }} className="inline-flex h-8 items-center justify-center gap-1.5 px-3 text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors" aria-label="Settings">
              <Settings2 size={13} /> Settings
            </button>
            <button type="button" onClick={() => void copyTranscript()} disabled={!transcript} title="Copy transcript to clipboard" aria-label="Copy transcript" className="inline-flex h-8 items-center justify-center gap-1.5 border border-slate-700 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30">
              {transcriptCopyStatus === 'copied' ? <Check size={14} /> : transcriptCopyStatus === 'failed' ? <AlertTriangle size={14} /> : <Copy size={14} />}
              {transcriptCopyStatus === 'copied' ? 'Copied' : transcriptCopyStatus === 'failed' ? 'Copy failed' : 'Copy'}
            </button>
            {embedded && onClose && <button type="button" onClick={onClose} aria-label="Close auto detect panel" title="Close Auto Detect panel" className="grid h-8 w-8 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white"><X size={15} /></button>}
            <button type="button" onClick={downloadTranscript} disabled={!transcript} title="Download transcript" aria-label="Download transcript" className="inline-flex h-8 items-center justify-center gap-1.5 border border-slate-700 px-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30"><Download size={14} /> Download</button>
            <button type="button" onClick={clearTranscript} disabled={!transcript && !interim && !analysis && transcriptChunks.length === 0 && speakerSegments.length === 0 && !searchQuery && !detectedBibleReference && !analysisError && !graphicError} title="Clear transcript, saved copy, and transcript analysis" aria-label="Clear transcript" className="inline-flex h-8 items-center justify-center gap-1.5 border border-red-900/70 px-2 text-xs font-semibold text-red-200 hover:bg-red-950/60 hover:text-white disabled:opacity-30"><X size={14} /> Clear transcript</button>
          </div>
        </header>

        {embedded && (
          <div className="shrink-0 border-b border-slate-800 bg-slate-950/60 px-3 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[10px] text-slate-400" title={inputLabel}>
                <Mic size={12} className={`shrink-0 ${isListening ? 'text-emerald-300' : 'text-slate-500'}`} />
                <span className="max-w-40 truncate">{inputLabel}</span>
                <span className="shrink-0 font-mono">{inputDb} dB</span>
              </span>
              <div className="flex h-2 w-24 shrink-0 gap-0.5" role="meter" aria-label="Microphone input level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(inputLevel * 100)}>
                {Array.from({ length: 12 }, (_, index) => {
                  const active = index < Math.round(inputLevel * 12);
                  const color = index > 9 ? 'bg-red-500' : index > 7 ? 'bg-amber-400' : 'bg-emerald-500';
                  return <span key={index} className={`flex-1 ${active ? color : 'bg-slate-800'}`} />;
                })}
              </div>
              {!isListening && !isPreparing && (
                <button type="button" onClick={() => void toggleMicrophoneTest()} className="h-7 shrink-0 border border-slate-700 px-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800">
                  {streamRef.current ? 'Stop mic test' : 'Test mic'}
                </button>
              )}
              {isListening && speechHealth !== 'receiving' && (
                <>
                  <span role="status" aria-live="polite" className={`min-w-0 flex-1 text-[10px] ${speechHealth === 'stalled' ? 'text-amber-300' : 'text-slate-400'}`}>
                    {speechHealth === 'stalled'
                      ? 'Mic signal is active, but no speech text arrived. Reconnecting…'
                      : 'No mic signal detected. Check the selected input and Windows microphone privacy.'}
                  </span>
                  {speechHealth === 'stalled' && (
                    <button type="button" onClick={() => void restartSpeechRecognition('Manually reconnecting speech recognition…')} disabled={isPreparing || isRestartingRef.current} className="h-7 shrink-0 border border-amber-700 px-2 text-[10px] font-semibold text-amber-200 hover:bg-amber-950 disabled:opacity-40">
                      Reconnect
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {embedded && (
          <div className="shrink-0 border-b border-slate-800 bg-slate-950/80 px-3 py-2">
            <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => { setActiveSettingsTab('ai'); setShowSettingsModal(true); }}
                aria-label="AI provider settings"
                title={tokenConfigured ? 'Manage AI provider settings' : 'Set up AI to create sermon post drafts'}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-slate-700 px-2.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
              >
                <Settings2 size={12} /> AI settings
              </button>
              <button
                type="button"
                onClick={() => void analyzeTranscript()}
                disabled={!transcript.trim() || isAnalyzing}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap bg-emerald-800 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                {isAnalyzing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />} {isAnalyzing ? 'Analyzing…' : 'Create post draft'}
              </button>
              <HelpShortcut section="auto-detect" label="Auto Detect and AI setup help" />
              <label className="ml-auto flex h-8 min-w-[7rem] max-w-[13rem] flex-1 basis-52 items-center gap-1.5 border border-slate-700 bg-slate-950 px-2 text-[10px] text-slate-400">
                <Mic size={12} className="shrink-0" />
                <select value={selectedDeviceId} onChange={event => setSelectedDeviceId(event.target.value)} disabled={isListening} aria-label="Microphone source" className="min-w-0 flex-1 bg-slate-950 text-[10px] font-semibold text-slate-200 outline-none disabled:opacity-50">
                  <option className="bg-slate-950 text-white" value="">System default microphone</option>
                  {devices.map((device, index) => <option className="bg-slate-950 text-white" key={device.deviceId || index} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
                </select>
              </label>
            </div>
            {analysisError && <div className="mt-2"><AiSetupNotice message={analysisError} onOpenSettings={() => {
              setActiveSettingsTab('ai');
              setShowSettingsModal(true);
            }} /></div>}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-4" aria-label="Transcription output" onScroll={event => {
            const target = event.currentTarget;
            const isAtBottom = target.scrollHeight - target.scrollTop - target.clientHeight < 50;
            setUserScrolledUp(!isAtBottom);
          }}>
          <div className="mb-2 flex shrink-0 items-center gap-2 border border-slate-700 bg-[#111a26] px-2.5 py-1.5">
            <Search size={15} className="text-gray-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setSearchMatchIndex(-1); }}
              onKeyDown={event => {
                if (event.key === 'Enter' && searchQuery.trim()) {
                  event.preventDefault();
                  navigateTranscriptMatch(event.shiftKey ? -1 : 1);
                }
              }}
              placeholder="Search transcript for keywords, topics or scriptures..."
              className="w-full bg-transparent text-xs text-white outline-none placeholder:text-slate-500 font-medium"
            />
            {normalizedSearch && <span className="shrink-0 text-[11px] tabular-nums text-gray-400">{transcriptMatches.length ? `${searchMatchIndex + 1}/${transcriptMatches.length}` : 'No matches'}</span>}
            <button type="button" onClick={() => navigateTranscriptMatch(-1)} disabled={!transcriptMatches.length} title="Previous match (Shift+Enter)" aria-label="Previous transcript match" className="flex h-7 w-7 shrink-0 items-center justify-center text-gray-400 hover:bg-gray-800 hover:text-white disabled:opacity-30"><ArrowUp size={14} /></button>
            <button type="button" onClick={() => navigateTranscriptMatch(1)} disabled={!transcriptMatches.length} title="Next match (Enter)" aria-label="Next transcript match" className="flex h-7 w-7 shrink-0 items-center justify-center text-gray-400 hover:bg-gray-800 hover:text-white disabled:opacity-30"><ArrowDown size={14} /></button>
            {searchQuery && (
              <button onClick={() => { setSearchQuery(''); setSearchMatchIndex(-1); }} className="text-gray-400 hover:text-white shrink-0" title="Clear search">
                <X size={14} />
              </button>
            )}
          </div>
          {isListening && (
            <div role="status" aria-live="polite" className="mb-2 flex shrink-0 items-start gap-2 border border-emerald-900/70 bg-emerald-950/25 px-3 py-2">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
              <div className="min-w-0">
                <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-300">Live words</span>
                <p className="text-sm leading-relaxed text-emerald-100">{interim || 'Listening for the next words…'}</p>
              </div>
            </div>
          )}
          {searchQuery && normalizedSearch && transcriptMatches.length > 0 ? (
            <div 
              className="min-h-[50vh] w-full flex-1 resize-none bg-transparent px-1 py-3 font-sans text-base leading-8 text-slate-100 outline-none sm:text-lg"
              style={{ whiteSpace: 'pre-wrap', wordWrap: 'break-word' }}
            >
              {highlightSearchMatches(formatTranscriptWithTimestamps(transcript, speakerSegments, showTimestamps), searchQuery)}
            </div>
          ) : (
            <textarea
              ref={transcriptTextareaRef}
              value={formatTranscriptWithTimestamps(transcript, speakerSegments, showTimestamps)}
              onChange={event => updateTranscript(event.target.value)}
              placeholder={isListening ? 'Listening for speech…' : 'Paste a transcript here, or start speaking to transcribe live.'}
              className="min-h-[50vh] w-full flex-1 resize-none bg-transparent px-1 py-3 font-sans text-base leading-8 text-slate-100 outline-none placeholder:text-slate-600 focus:outline-none sm:text-lg"
              aria-label="Editable transcript. Paste or type text here."
              spellCheck
            />
          )}
          <div ref={transcriptEndRef} />
        </div>

        {analysis && (
          <section className="border-t border-gray-700 bg-gray-900/70">
            <header className="flex items-center justify-between gap-3 border-b border-gray-800 px-4 py-3">
              <button type="button" onClick={() => setIsDraftCollapsed(value => !value)} aria-expanded={!isDraftCollapsed} className="flex items-center gap-2 text-left font-bold text-white hover:text-gray-300">
                {isDraftCollapsed ? <span aria-hidden="true">+</span> : <span aria-hidden="true">−</span>}
                Draft social plan
              </button>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {copyStatus !== 'idle' && <span role="status" className={`text-xs ${copyStatus === 'copied' ? 'text-emerald-300' : 'text-red-300'}`}>{copyStatus === 'copied' ? 'Plan copied' : 'Could not copy plan'}</span>}
                <button type="button" onClick={() => void makeSocialPosts()} disabled={isGeneratingGraphics} className="inline-flex min-w-44 items-center justify-center gap-2 bg-emerald-800 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-70">
                  {isGeneratingGraphics ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                  {isGeneratingGraphics ? `Creating ${graphicsProgress}/7` : socialGraphics.length ? `Regenerate · design ${(designIndex % GRAPHIC_THEMES.length) + 1}/20` : 'Make social media posts'}
                </button>
                <button type="button" onClick={copyAnalysis} className="inline-flex items-center gap-2 border border-gray-700 px-3 py-2 text-xs text-gray-300 hover:bg-gray-800">{copyStatus === 'copied' ? <Check size={14} /> : copyStatus === 'failed' ? <AlertTriangle size={14} /> : <Copy size={14} />}{copyStatus === 'copied' ? 'Copied' : copyStatus === 'failed' ? 'Copy failed' : 'Copy plan'}</button>
              </div>
            </header>
            <div className="grid grid-cols-1 gap-3 border-b border-gray-800 bg-gray-950/40 px-4 py-3 sm:grid-cols-[minmax(12rem,0.7fr)_minmax(16rem,1.3fr)]">
              <label className="space-y-1 text-xs font-semibold text-gray-400">
                Service date
                <input type="date" value={serviceDate} onChange={event => setServiceDate(event.target.value)} className="block h-9 w-full border border-gray-700 bg-gray-900 px-2 text-sm text-gray-200" />
              </label>
              <label className="space-y-1 text-xs font-semibold text-gray-400">
                Sermon title <span className="font-normal text-gray-500">(optional; uses plan title if blank)</span>
                <input type="text" value={sermonTitle} onChange={event => setSermonTitle(event.target.value)} placeholder="Use the title from the generated plan" className="block h-9 w-full border border-gray-700 bg-gray-900 px-3 text-sm text-gray-200 placeholder:text-gray-600" />
              </label>
            </div>
            {!isDraftCollapsed && <textarea
              value={analysis}
              onChange={event => { setAnalysis(event.target.value); setSocialGraphics([]); setSelectedGraphicDay(null); setPreviewGraphic(null); }}
              rows={12}
              className="w-full resize-y bg-transparent p-4 font-mono text-sm leading-relaxed text-gray-200 outline-none"
              aria-label="Editable generated social plan"
            />}
            {!isDraftCollapsed && <p className="border-t border-gray-800 px-4 py-3 text-xs text-gray-400">Create seven portrait graphics from the daily headlines. Images are generated on this device and are not posted automatically.</p>}
            {isGeneratingGraphics && <div className="h-1 w-full bg-gray-800"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${(graphicsProgress / 7) * 100}%` }} /></div>}
            {graphicError && <p role="alert" className="px-4 pb-3 text-sm text-red-300">{graphicError}</p>}
            {socialGraphics.length > 0 && (
              <section ref={socialGraphicsRef} className="scroll-mt-4 border-t border-gray-700 p-4 sm:p-6" aria-label="Generated social graphics">
                <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-white">Social graphic previews</h4>
                    <p className="mt-1 text-xs text-gray-400">Select a preview to download it, or download all seven together.</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { const graphic = socialGraphics.find(item => item.day === selectedGraphicDay); if (graphic) downloadGraphic(graphic); }} disabled={!selectedGraphicDay} className="inline-flex items-center gap-2 border border-gray-700 px-3 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-800 disabled:opacity-40">
                      <Download size={14} /> Download selected
                    </button>
                    <button type="button" onClick={() => void downloadSelectedGraphics()} disabled={isZipping} className="inline-flex items-center gap-2 bg-gray-700 px-3 py-2 text-xs font-semibold text-white hover:bg-gray-600 disabled:opacity-40">
                      {isZipping ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />} {isZipping ? 'Preparing ZIP' : 'Download all'}
                    </button>
                  </div>
                </header>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {socialGraphics.map(graphic => (
                    <button
                      key={graphic.day}
                      type="button"
                      onClick={() => { setSelectedGraphicDay(graphic.day); setPreviewGraphic(graphic); }}
                      aria-pressed={selectedGraphicDay === graphic.day}
                      title={`Preview Day ${graphic.day} graphic at full size`}
                      className={`group relative overflow-hidden border text-left transition-colors ${selectedGraphicDay === graphic.day ? 'border-rose-400 ring-1 ring-rose-400' : 'border-gray-700 hover:border-gray-500'}`}
                    >
                      <img src={graphic.dataUrl} alt={`Day ${graphic.day}: ${graphic.headline}`} className="aspect-[9/16] w-full bg-[#073b2d] object-cover" />
                      <span className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center bg-black/70 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Eye size={16} /></span>
                      <span className="block truncate bg-gray-900 px-3 py-2 text-xs font-semibold text-gray-200">Day {graphic.day} · {graphic.headline}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </section>
        )}
      </section>

      {previewGraphic && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 sm:p-8"
            role="presentation"
            onMouseDown={event => { if (event.target === event.currentTarget) setPreviewGraphic(null); }}
          >
            <section role="dialog" aria-modal="true" aria-labelledby="social-graphic-preview-title" className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden border border-gray-700 bg-gray-950 shadow-2xl">
              <header className="flex items-center justify-between gap-3 border-b border-gray-800 px-4 py-3">
                <div className="min-w-0">
                  <h3 id="social-graphic-preview-title" className="truncate font-bold text-white">Day {previewGraphic.day} · {previewGraphic.headline}</h3>
                  <p className="mt-1 truncate text-xs text-gray-400">Full-size graphic preview</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => navigatePreview(-1)} aria-label="Previous social graphic" title="Previous (left arrow)" className="flex h-9 w-9 items-center justify-center border border-gray-700 text-gray-200 hover:bg-gray-800"><ChevronLeft size={18} /></button>
                  <span className="min-w-12 text-center text-xs tabular-nums text-gray-400">{socialGraphics.findIndex(graphic => graphic.day === previewGraphic.day) + 1} / {socialGraphics.length}</span>
                  <button type="button" onClick={() => navigatePreview(1)} aria-label="Next social graphic" title="Next (right arrow)" className="flex h-9 w-9 items-center justify-center border border-gray-700 text-gray-200 hover:bg-gray-800"><ChevronRight size={18} /></button>
                  <button type="button" onClick={() => downloadGraphic(previewGraphic)} className="inline-flex h-9 items-center gap-2 bg-rose-700 px-3 text-sm font-semibold text-white hover:bg-rose-600"><Download size={15} /> Download PNG</button>
                  <button type="button" onClick={() => setPreviewGraphic(null)} aria-label="Close preview" className="flex h-9 w-9 items-center justify-center text-gray-300 hover:bg-gray-800"><X size={18} /></button>
                </div>
              </header>
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[#090b0e] p-3 sm:p-6">
                <img src={previewGraphic.dataUrl} alt={`Full-size Day ${previewGraphic.day} social graphic: ${previewGraphic.headline}`} className="max-h-[calc(100vh-9rem)] max-w-full object-contain shadow-2xl" />
              </div>
            </section>
          </div>
        </ModalPortal>
      )}

      {showSetup && (
        <ModalPortal>
          <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowSetup(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="audio-setup-title" className="w-full max-w-lg border border-gray-700 bg-gray-900 p-6 shadow-2xl">
              <header className="flex items-start justify-between gap-4">
                <div><h3 id="audio-setup-title" className="text-lg font-bold text-white">Get a clear transcript</h3><p className="mt-1 text-sm text-gray-400">Chrome speech recognition needs Chrome and an internet connection.</p></div>
                <button type="button" onClick={() => setShowSetup(false)} aria-label="Close guidance" className="p-1 text-gray-400 hover:text-white"><X size={18} /></button>
              </header>
              <ol className="mt-5 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-gray-300">
                <li>Install Google Chrome on this PC. MediaGuy opens Chrome’s speech-recognition engine to transcribe.</li>
                <li>Keep the PC connected to the internet; Chrome sends speech audio to Google’s recognition service.</li>
                <li>Best result: connect a clean output from the sound mixer directly to the PC, with the preacher’s microphone prominent and other mics/music reduced.</li>
                <li>Keep speech clear and below clipping. Crowd noise, room echo, music, and feedback can reduce accuracy; MediaGuy does not remove background noise from a mixed feed.</li>
              </ol>
              <div className="mt-5 flex items-start gap-2 border-l-2 border-amber-500 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" />Chrome speech recognition requires internet access and may be blocked by firewall, VPN, or proxy settings.</div>
              <button type="button" onClick={() => setShowSetup(false)} className="mt-6 w-full bg-gray-700 px-4 py-3 font-semibold text-white hover:bg-gray-600">Understood</button>
            </section>
          </div>
        </ModalPortal>
      )}

      {showSettings && (
        <ModalPortal>
          <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowSettings(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="ai-settings-title" className="w-full max-w-lg border border-gray-700 bg-gray-900 p-6 shadow-2xl">
              <header className="flex items-start justify-between gap-4">
                <div><h3 id="ai-settings-title" className="text-lg font-bold text-white">GitHub Copilot</h3><p className="mt-1 text-sm text-gray-400">Token is encrypted by Windows and never stored in browser storage.</p></div>
                <button type="button" onClick={() => setShowSettings(false)} aria-label="Close AI settings" className="p-1 text-gray-400 hover:text-white"><X size={18} /></button>
              </header>
              <label className="mt-5 block space-y-2 text-sm font-semibold text-gray-300">GitHub token with Copilot access
                <input value={token} onChange={event => setToken(event.target.value)} type="password" autoComplete="new-password" placeholder={tokenConfigured ? 'Token saved securely; enter a new one to replace' : 'Paste token here'} className="w-full border border-gray-700 bg-gray-950 px-3 py-3 font-mono text-white placeholder:text-gray-600" />
              </label>
              <div className="mt-5 space-y-3 border-y border-gray-800 py-4">
                <p className="text-sm leading-relaxed text-gray-300">Create a GitHub personal access token with Copilot access, then paste it here. GitHub Copilot selects an available model automatically. Transcript text is sent to Copilot only when you choose to analyze it.</p>
                <button type="button" onClick={() => void window.electronAPI?.openCopilotTokenPage?.()} className="inline-flex items-center gap-2 border border-gray-700 px-3 py-2 text-sm font-semibold text-sky-300 hover:bg-gray-800">
                  Open GitHub token settings
                </button>
              </div>
              {!secureStorageAvailable && <div className="mt-3 flex items-start gap-2 border-l-2 border-amber-500 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100"><AlertTriangle size={15} className="mt-0.5 shrink-0" />This installed Electron version does not provide OS-encrypted token storage. Update the app before saving credentials; tokens will not be written in plaintext.</div>}
              {analysisError && <p role="alert" className="mt-3 text-sm text-red-300">{analysisError}</p>}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                {tokenConfigured && <button type="button" onClick={() => void clearToken()} className="mr-auto border border-red-900 px-4 py-2.5 text-sm font-semibold text-red-300 hover:bg-red-950">Remove saved token</button>}
                <button type="button" onClick={() => setShowSettings(false)} className="border border-gray-700 px-4 py-2.5 text-sm font-semibold text-gray-300 hover:bg-gray-800">Cancel</button>
                <button type="button" onClick={() => void saveToken()} disabled={!token.trim() || !secureStorageAvailable} className="bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-40">Save securely</button>
              </div>
            </section>
          </div>
        </ModalPortal>
      )}

      {showSettingsModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowSettingsModal(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="settings-modal-title" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-slate-700 bg-slate-950 shadow-2xl animate-fade-in">
            <header className="flex items-center justify-between gap-4 border-b border-slate-800 px-4 py-3 sticky top-0 bg-slate-950 z-10">
              <h3 id="settings-modal-title" className="text-lg font-bold text-white">Settings</h3>
              <button type="button" onClick={() => setShowSettingsModal(false)} aria-label="Close settings" className="p-1 text-slate-400 hover:text-white"><X size={18} /></button>
            </header>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-1 border-b border-slate-800 pb-2 sm:grid-cols-5" role="tablist">
                {[
                  { id: 'ai', label: 'AI Providers', icon: Sparkles },
                  { id: 'meta', label: 'Meta / Instagram', icon: Facebook },
                  { id: 'branding', label: 'Church Branding', icon: ImagePlus },
                  { id: 'general', label: 'General', icon: Settings2 },
                  { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
                ].map(tab => (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={activeSettingsTab === tab.id}
                    onClick={() => setActiveSettingsTab(tab.id as typeof activeSettingsTab)}
                    className={`flex min-h-10 min-w-0 flex-col items-center justify-center gap-1 rounded px-1 py-1.5 text-center text-[10px] font-semibold transition sm:flex-row sm:text-xs ${activeSettingsTab === tab.id ? 'bg-cyan-900/50 text-cyan-100 border-b-2 border-cyan-400' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
                  >
                    <tab.icon size={13} />
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeSettingsTab === 'ai' && (
                <div className="space-y-4" role="tabpanel">
                  <div className="space-y-3">
                    <label className="block space-y-1 text-sm font-semibold text-slate-300">
                      AI Provider
                      <select value={aiProvider} onChange={event => setAiProvider(event.target.value as typeof aiProvider)} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                        <option value="copilot">GitHub Copilot (free with GitHub account)</option>
                        <option value="gemini">Google Gemini (free tier available)</option>
                        <option value="openai">OpenAI (requires API key)</option>
                        <option value="openrouter">OpenRouter (access to 100+ models)</option>
                      </select>
                    </label>
                    <p className="text-[11px] text-slate-400">Select your preferred AI provider for transcript analysis and content generation.</p>

                    {aiProvider === 'copilot' && (
                      <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                        <h4 className="font-semibold text-white">GitHub Copilot</h4>
                        <p className="text-sm text-slate-400">Uses your GitHub Copilot subscription. No separate API key needed.</p>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          GitHub token with Copilot access
                          <input value={token} onChange={event => setToken(event.target.value)} type="password" autoComplete="new-password" placeholder={tokenConfigured ? 'Token saved securely; enter a new one to replace' : 'Paste token here'} className="mt-1 w-full border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white placeholder:text-slate-600" />
                        </label>
                        <p className="text-[11px] text-slate-400">Create a GitHub personal access token with Copilot access at <a href="https://github.com/settings/tokens" target="_blank" rel="noopener" className="text-cyan-300 hover:underline">github.com/settings/tokens</a>.</p>
                        {!secureStorageAvailable && <div className="flex items-start gap-2 border-l-2 border-amber-500 bg-amber-500/10 p-2 text-[10px] text-amber-100"><AlertTriangle size={12} className="shrink-0" />OS-encrypted storage unavailable. Update the app for secure token storage.</div>}
                        {analysisError && <p className="text-[11px] text-red-300">{analysisError}</p>}
                        <div className="flex justify-end gap-2">
                          {tokenConfigured && <button type="button" onClick={() => void clearToken()} className="border border-red-900 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-950">Remove saved token</button>}
                          <button type="button" onClick={() => void saveToken()} disabled={!token.trim() || !secureStorageAvailable} className="bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40">Save securely</button>
                        </div>
                      </div>
                    )}

                    {aiProvider === 'gemini' && (
                      <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                        <h4 className="font-semibold text-white">Google Gemini</h4>
                        <p className="text-sm text-slate-400">Free tier available. Get API key at <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" className="text-cyan-300 hover:underline">aistudio.google.com/app/apikey</a>.</p>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          API Key
                          <input value={geminiApiKey} onChange={event => { setGeminiApiKey(event.target.value); saveAiConfig('geminiApiKey', event.target.value); }} type="password" autoComplete="new-password" placeholder="Enter Gemini API key" className="mt-1 w-full border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white placeholder:text-slate-600" />
                        </label>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          Model
                          <select value={geminiModel} onChange={event => { setGeminiModel(event.target.value); saveAiConfig('geminiModel', event.target.value); }} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                            <option value="gemini-1.5-flash">Gemini 1.5 Flash (fast, free)</option>
                            <option value="gemini-1.5-pro">Gemini 1.5 Pro (more capable)</option>
                            <option value="gemini-1.0-pro">Gemini 1.0 Pro</option>
                          </select>
                        </label>
                      </div>
                    )}

                    {aiProvider === 'openai' && (
                      <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                        <h4 className="font-semibold text-white">OpenAI</h4>
                        <p className="text-sm text-slate-400">Requires API key. Get one at <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener" className="text-cyan-300 hover:underline">platform.openai.com/api-keys</a>.</p>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          API Key
                          <input value={openaiApiKey} onChange={event => { setOpenaiApiKey(event.target.value); saveAiConfig('openaiApiKey', event.target.value); }} type="password" autoComplete="new-password" placeholder="Enter OpenAI API key" className="mt-1 w-full border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white placeholder:text-slate-600" />
                        </label>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          Model
                          <select value={openaiModel} onChange={event => { setOpenaiModel(event.target.value); saveAiConfig('openaiModel', event.target.value); }} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                            <option value="gpt-4o-mini">GPT-4o mini (cheap, fast)</option>
                            <option value="gpt-4o">GPT-4o (most capable)</option>
                            <option value="gpt-4-turbo">GPT-4 Turbo</option>
                            <option value="gpt-3.5-turbo">GPT-3.5 Turbo</option>
                          </select>
                        </label>
                      </div>
                    )}

                    {aiProvider === 'openrouter' && (
                      <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                        <h4 className="font-semibold text-white">OpenRouter</h4>
                        <p className="text-sm text-slate-400">Access 100+ models with one key. Get one at <a href="https://openrouter.ai/keys" target="_blank" rel="noopener" className="text-cyan-300 hover:underline">openrouter.ai/keys</a>.</p>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          API Key
                          <input value={openrouterApiKey} onChange={event => { setOpenrouterApiKey(event.target.value); saveAiConfig('openrouterApiKey', event.target.value); }} type="password" autoComplete="new-password" placeholder="Enter OpenRouter API key" className="mt-1 w-full border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white placeholder:text-slate-600" />
                        </label>
                        <label className="block space-y-1 text-sm font-semibold text-slate-300">
                          Model
                          <select value={openrouterModel} onChange={event => { setOpenrouterModel(event.target.value); saveAiConfig('openrouterModel', event.target.value); }} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                            <option value="anthropic/claude-3.5-sonnet">Claude 3.5 Sonnet</option>
                            <option value="anthropic/claude-3-haiku">Claude 3 Haiku (fast)</option>
                            <option value="openai/gpt-4o">GPT-4o</option>
                            <option value="google/gemini-pro-1.5">Gemini 1.5 Pro</option>
                            <option value="meta-llama/llama-3.1-70b">Llama 3.1 70B</option>
                            <option value="mistralai/mistral-large">Mistral Large</option>
                          </select>
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeSettingsTab === 'meta' && (
                <div className="space-y-4" role="tabpanel">
                  <div className="space-y-3">
                    <h4 className="font-semibold text-white">Facebook / Instagram Auto-Scheduling</h4>
                    <p className="text-sm text-slate-400">Connect your Meta account to schedule graphics directly to Facebook Page or Instagram Business account. Once connected, the app stores a long-lived access token (valid ~60 days, auto-refreshed on use) so you don't need to re-login.</p>

                    {/* Setup Guide */}
                    <details className="group border border-slate-700 bg-slate-900/50 rounded p-3">
                      <summary className="flex items-center gap-2 cursor-pointer text-sm font-semibold text-slate-200 list-none">
                        <ChevronRight size={14} className="text-slate-400 transition-transform group-open:rotate-90 shrink-0" />
                        <span>📋 Setup Guide (click to expand)</span>
                      </summary>
                      <div className="mt-3 space-y-3 text-sm text-slate-300">
                        <div className="space-y-1 border-l-2 border-cyan-700 pl-3">
                          <p className="font-medium text-cyan-300">Step 1: Create a Meta App</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>Go to <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener" className="text-cyan-300 hover:underline">developers.facebook.com/apps</a></li>
                            <li>Click <strong>"Create App"</strong> → Choose <strong>"Business"</strong> → Next</li>
                            <li>Enter App Name (e.g., "MediaGuy Church Scheduler") and your Business Account</li>
                            <li>Click <strong>"Create App"</strong></li>
                          </ol>
                        </div>
                        <div className="space-y-1 border-l-2 border-cyan-700 pl-3">
                          <p className="font-medium text-cyan-300">Step 2: Add Products</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>In the left sidebar, click <strong>"Add Product"</strong></li>
                            <li>Find <strong>"Facebook Login"</strong> and click <strong>"Set Up"</strong></li>
                            <li>Choose <strong>"Web"</strong> as platform</li>
                            <li>Enter <strong>Site URL</strong>: your app's HTTPS URL (e.g., <code>https://your-domain.com</code> or <code>http://localhost:3000</code> for local testing)</li>
                            <li>Save → Continue through the quickstart</li>
                          </ol>
                        </div>
                        <div className="space-y-1 border-l-2 border-cyan-700 pl-3">
                          <p className="font-medium text-cyan-300">Step 3: Configure Facebook Login</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>Go to <strong>Facebook Login → Settings</strong> in left sidebar</li>
                            <li>Under <strong>Valid OAuth Redirect URIs</strong>, add: <code>{window.location.origin}/#/meta-callback</code></li>
                            <li>Save Changes</li>
                          </ol>
                        </div>
                        <div className="space-y-1 border-l-2 border-cyan-700 pl-3">
                          <p className="font-medium text-cyan-300">Step 4: Get App Credentials</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>Go to <strong>Settings → Basic</strong> in left sidebar</li>
                            <li>Copy <strong>App ID</strong> and <strong>App Secret</strong> (click Show to reveal)</li>
                            <li>Paste them in the fields below</li>
                          </ol>
                        </div>
                        <div className="space-y-1 border-l-2 border-cyan-700 pl-3">
                          <p className="font-medium text-cyan-300">Step 5: Request Permissions (for posting)</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>Go to <strong>App Review → Permissions and Features</strong></li>
                            <li>Request these permissions (require App Review for production):</li>
                            <ul className="list-disc list-inside ml-4 space-y-1">
                              <li><strong>pages_show_list</strong> - List your Pages</li>
                              <li><strong>pages_read_engagement</strong> - Read Page insights</li>
                              <li><strong>instagram_basic</strong> - Access Instagram account info</li>
                              <li><strong>instagram_content_publish</strong> - Post to Instagram</li>
                              <li><strong>business_management</strong> - Manage Business assets</li>
                            </ul>
                            <li><em>For development/testing, you can use the app in "Development Mode" with your own admin account</em></li>
                          </ol>
                        </div>
                        <div className="space-y-1 border-l-2 border-emerald-700 pl-3">
                          <p className="font-medium text-emerald-300">Step 6: Connect & Select Page/Instagram</p>
                          <ol className="list-decimal list-inside space-y-1 ml-2 text-[12px]">
                            <li>Enter App ID & Secret below, click <strong>"Connect to Meta"</strong></li>
                            <li>Log in with your Facebook admin account and approve permissions</li>
                            <li>Select your Facebook Page (and linked Instagram Business account will be auto-detected)</li>
                            <li>You're ready to post/schedule!</li>
                          </ol>
                        </div>
                        <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded text-[11px] text-amber-200">
                          <strong>Note:</strong> The app exchanges your short-lived token for a long-lived one (~60 days). It auto-refreshes on use. For permanent access without re-login, ensure your Meta App is in <strong>Live Mode</strong> (not Development) and has approved permissions.
                        </div>
                      </div>
                    </details>

                    <div className="space-y-2">
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        Meta App ID
                        <input type="text" value={metaAppId} onChange={event => { setMetaAppId(event.target.value); saveMetaConfig('metaAppId', event.target.value); }} placeholder="Enter Meta App ID" className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none" />
                      </label>
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        Meta App Secret
                        <input type="password" value={metaAppSecret} onChange={event => { setMetaAppSecret(event.target.value); saveMetaConfig('metaAppSecret', event.target.value); }} placeholder="Enter Meta App Secret" className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none" />
                      </label>
                    </div>

                    {!metaConnected ? (
                      <button type="button" onClick={initiateMetaOAuth} disabled={!metaAppId || !metaAppSecret || metaConnecting} className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 bg-blue-800 px-4 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed">
                        {metaConnecting ? <Loader2 size={15} className="animate-spin" /> : <Facebook size={15} />}
                        {metaConnecting ? 'Connecting…' : 'Connect to Meta (Facebook/Instagram)'}
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          <span className="text-emerald-300">Connected to Meta</span>
                          {metaPageId && <span className="ml-auto text-slate-400">Page: {metaAccounts.find(a => a.id === metaPageId)?.name || metaPageId}</span>}
                        </div>
                        {metaAccounts.length > 1 && (
                          <label className="block space-y-1 text-sm font-semibold text-slate-300">
                            Select Page / Instagram Account
                            <select value={metaPageId} onChange={event => selectMetaAccount(metaAccounts.find(a => a.id === event.target.value)!)} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                              {metaAccounts.map(account => (
                                <option key={account.id} value={account.id}>
                                  {account.name} {account.instagram_business_account ? '📷' : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>
                    )}

                    {metaError && <p role="alert" className="text-sm text-red-300">{metaError}</p>}
                    {metaConnected && metaPageToken && socialGraphics.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-sm font-semibold text-slate-300">Schedule generated graphics:</p>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          {socialGraphics.map(graphic => (
                            <div key={graphic.day} className="flex flex-col gap-1">
                              <button type="button" onClick={() => scheduleToMeta(graphic, true)} disabled={metaScheduling[graphic.day]} className="h-9 border border-emerald-700 bg-emerald-900/40 text-xs font-bold text-emerald-100 hover:bg-emerald-900/60 disabled:opacity-40 disabled:cursor-not-allowed">
                                {metaScheduling[graphic.day] ? <Loader2 size={12} className="animate-spin mx-auto" /> : <>Post Day {graphic.day} now</>}
                              </button>
                              <button type="button" onClick={() => scheduleToMeta(graphic, false)} disabled={metaScheduling[graphic.day]} className="h-9 border border-cyan-700 bg-cyan-900/40 text-xs font-bold text-cyan-100 hover:bg-cyan-900/60 disabled:opacity-40 disabled:cursor-not-allowed">
                                {metaScheduling[graphic.day] ? <Loader2 size={12} className="animate-spin mx-auto" /> : <>Schedule Day {graphic.day}</>}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeSettingsTab === 'branding' && (
                <div className="space-y-4" role="tabpanel">
                  <h4 className="font-semibold text-white">Church Branding (shown on graphics)</h4>
                  <label className="block space-y-1 text-sm font-semibold text-slate-300">
                    Church name
                    <input type="text" value={churchName} onChange={event => setChurchName(event.target.value)} placeholder="e.g., Grace Community Church" className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none" />
                  </label>
                  <label className="block space-y-1 text-sm font-semibold text-slate-300">
                    Social media handles
                    <input type="text" value={socialMedia} onChange={event => setSocialMedia(event.target.value)} placeholder="e.g., @gracechurch • youtube.com/gracechurch" className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none" />
                  </label>
                  <label className="block space-y-1 text-sm font-semibold text-slate-300">
                    Logo (optional)
                    <input type="file" accept="image/*" onChange={event => {
                      const file = event.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = () => setChurchLogo(reader.result as string);
                        reader.readAsDataURL(file);
                      }
                    }} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none file:mr-2 file:py-1 file:px-2 file:border-0 file:bg-cyan-800 file:text-white" />
                    {churchLogo && <p className="text-xs text-emerald-300">Logo loaded</p>}
                  </label>
                  {(churchName || socialMedia || churchLogo) && (
                    <button type="button" onClick={() => { setChurchName(''); setSocialMedia(''); setChurchLogo(null); }} className="text-sm text-amber-300 hover:text-amber-200">Clear branding</button>
                  )}
                  <div className="border-t border-slate-700 pt-4">
                    <h5 className="font-medium text-slate-200 mb-2">Custom Vocabulary</h5>
                    <p className="text-[11px] text-slate-400 mb-2">Add church-specific terms that speech recognition often mishears. Format: <code className="text-cyan-300 bg-slate-800 px-1 rounded">spoken \u2192 written</code> (one per line)</p>
                    <textarea value={customVocabulary} onChange={event => { setCustomVocabulary(event.target.value); localStorage.setItem('customVocabulary', event.target.value); }} placeholder="hallelujah \u2192 Hallelujah\namen \u2192 Amen\npastor john \u2192 Pastor John" rows={4} className="w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none font-mono text-xs" />
                    <p className="mt-1 text-[10px] text-slate-500">Applied automatically to live transcription results.</p>
                  </div>
                  <div className="border-t border-slate-700 pt-4">
                    <h5 className="font-medium text-slate-200 mb-2">AI Prompt Templates</h5>
                    <p className="text-sm text-slate-400 mb-3">Save custom system prompts for AI analysis. Mark one as default to use it for all providers.</p>
                    <div className="space-y-2">
                      {promptTemplates.map(t => (
                        <div key={t.id} className="flex items-start justify-between gap-2 p-3 border border-slate-700 bg-slate-900/50 rounded">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-white truncate">{t.name}</span>
                              {t.isDefault && <span className="px-1.5 py-0.5 bg-emerald-900/50 text-emerald-300 text-[10px] font-semibold rounded">Default</span>}
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400 truncate">{t.prompt.slice(0, 120)}...</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!t.isDefault && <button onClick={() => savePromptTemplate({ ...t, isDefault: true })} title="Set as default" className="p-1 text-slate-400 hover:text-emerald-300"><RefreshCw size={13} /></button>}
                            <button onClick={() => deletePromptTemplate(t.id)} title="Delete" className="p-1 text-slate-400 hover:text-red-300"><X size={13} /></button>
                          </div>
                        </div>
                      ))}
                      <button type="button" onClick={() => {
                        const name = prompt('Template name:');
                        if (!name) return;
                        const promptText = prompt('System prompt:');
                        if (!promptText) return;
                        savePromptTemplate({ name, prompt: promptText, isDefault: promptTemplates.length === 0 });
                      }} className="w-full mt-2 border-2 border-dashed border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-slate-400 hover:border-cyan-500 hover:text-white transition">
                        <span className="flex items-center justify-center gap-1"><span className="text-lg">+</span> Create new template</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeSettingsTab === 'general' && (
                <div className="space-y-4" role="tabpanel">
                  <h4 className="font-semibold text-white">General Settings</h4>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Transcript Display</h5>
                    <label className="mt-2 flex items-center gap-3">
                      <input type="checkbox" checked={showTimestamps} onChange={event => { setShowTimestamps(event.target.checked); localStorage.setItem('showTimestamps', String(event.target.checked)); }} className="h-4 w-4 accent-cyan-500 border-slate-600 rounded" />
                      <span className="text-sm text-slate-200">Show segment timestamps</span>
                    </label>
                    <p className="mt-1 text-[11px] text-slate-400">Displays [HH:MM:SS] Speaker: before each transcript segment from live recognition.</p>
                  </div>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Accessibility</h5>
                    <label className="mt-2 flex items-center gap-3">
                      <input type="checkbox" checked={highContrast} onChange={event => { setHighContrast(event.target.checked); localStorage.setItem('highContrast', String(event.target.checked)); }} className="h-4 w-4 accent-cyan-500 border-slate-600 rounded" />
                      <span className="text-sm text-slate-200">High contrast mode</span>
                    </label>
                    <p className="mt-1 text-[11px] text-slate-400">Increases color contrast for better readability.</p>
                    <label className="mt-2 block space-y-1 text-sm font-semibold text-slate-300">
                      Font size
                      <div className="flex items-center gap-3">
                        <input type="range" min="50" max="150" step="10" value={fontScale} onChange={event => { setFontScale(Number(event.target.value)); localStorage.setItem('fontScale', event.target.value); }} className="flex-1 accent-cyan-500" />
                        <span className="text-sm text-slate-200 w-16 text-right">{fontScale}%</span>
                      </div>
                    </label>
                    <p className="mt-1 text-[11px] text-slate-400">Adjust UI font size globally. Shortcuts: Ctrl++ / Ctrl+-</p>
                  </div>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Settings Backup</h5>
                    <p className="text-sm text-slate-400">Export or import all settings, AI provider keys, and prompt templates.</p>
                    <div className="flex gap-2 mt-2">
                      <button type="button" onClick={exportSettings} className="flex-1 border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-800 transition">
                        <FileJson size={13} className="inline mr-1" /> Export Settings
                      </button>
                      <label className="flex-1 border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white hover:bg-slate-800 transition cursor-pointer">
                        <FileText size={13} className="inline mr-1" /> Import Settings
                        <input type="file" accept=".json" onChange={event => { const file = event.target.files?.[0]; if (file) importSettings(file); event.target.value = ''; }} className="hidden" />
                      </label>
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">Exports: AI keys (masked), prompt templates, microphone settings, branding, custom vocabulary.</p>
                  </div>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Microphone</h5>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        Microphone source
                        <select value={selectedDeviceId} onChange={event => setSelectedDeviceId(event.target.value)} className="mt-1 w-full border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none">
                          <option className="bg-slate-950 text-white" value="">Default</option>
                          {devices.map(device => <option className="bg-slate-950 text-white" key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
                        </select>
                      </label>
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        <button type="button" onClick={toggleMicrophoneTest} className="mt-1 w-full h-10 flex items-center justify-center gap-2 border border-slate-700 bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 transition">
                          {streamRef.current ? <MicOff size={14} /> : <Mic size={14} />}
                          {streamRef.current ? 'Stop test' : 'Test microphone'}
                        </button>
                      </label>
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        Input level
                        <div className="mt-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-cyan-500 transition-all duration-100" style={{ width: `${inputLevel * 100}%` }} />
                        </div>
                        <span className="text-xs text-slate-400">{inputDb} dB</span>
                      </label>
                      <label className="block space-y-1 text-sm font-semibold text-slate-300">
                        Sensitivity
                        <input type="range" min="0.1" max="5" step="0.1" value={meterGain} onChange={event => setMeterGain(Number(event.target.value))} className="mt-1 w-full accent-cyan-500" />
                        <span className="text-xs text-slate-400">{meterGain.toFixed(1)}x</span>
                      </label>
                    </div>
                  </div>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Network</h5>
                    <div className="mt-2 flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${internetStatus === 'online' ? 'bg-emerald-400' : internetStatus === 'offline' ? 'bg-red-400' : 'bg-amber-400 animate-pulse'}`} />
                      <span className="text-sm text-slate-300 capitalize">{internetStatus}</span>
                      <button type="button" onClick={() => void checkInternet()} disabled={internetStatus === 'checking'} className="ml-auto text-xs font-semibold text-cyan-300 hover:text-cyan-200 disabled:opacity-40">
                        {internetStatus === 'checking' ? <Loader2 size={12} className="animate-spin inline" /> : 'Recheck'}
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">Auto-reconnects when network recovers. Speech recognition restarts automatically.</p>
                  </div>
                </div>
              )}

              {activeSettingsTab === 'shortcuts' && (
                <div className="space-y-4" role="tabpanel">
                  <h4 className="font-semibold text-white">Keyboard Shortcuts</h4>
                  <p className="text-sm text-slate-400">Press <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-cyan-300 font-mono text-xs">Ctrl+K</kbd> anytime to open this panel.</p>
                  <div className="space-y-2 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    {shortcuts.map((s, i) => (
                      <div key={i} className="flex items-center justify-between py-1.5 border-b border-slate-800/50 last:border-0">
                        <span className="text-sm text-slate-300">{s.action}</span>
                        <div className="flex items-center gap-1">
                          {s.keys.map((k, ki) => (
                            <kbd key={ki} className="px-2 py-0.5 bg-slate-800 rounded text-white font-mono text-xs border border-slate-700">
                              {k.length > 1 ? k : k.toUpperCase()}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-3 border border-slate-700 bg-slate-900/50 p-3 rounded">
                    <h5 className="font-medium text-slate-200">Global Shortcuts</h5>
                    <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
                      <li><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-cyan-300 font-mono text-xs">Ctrl+H</kbd> Toggle high contrast</li>
                      <li><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-cyan-300 font-mono text-xs">Ctrl++</kbd> / <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-cyan-300 font-mono text-xs">Ctrl+-</kbd> Increase/decrease font size</li>
                      <li><kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-cyan-300 font-mono text-xs">Escape</kbd> Close modals, panels, previews</li>
                    </ul>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setShowSettingsModal(false)} className="px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800 border border-slate-700">Close</button>
              </div>
            </div>
          </section>
        </div>
        </ModalPortal>
      )}
    </div>
  );
};
