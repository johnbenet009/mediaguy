import { sanitizeSongHtml } from './songHtml';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SongSlide, Verse } from './BibleSongsTab';
import { projectionFontStack, textBoxBackground, type ProjectionSettings } from './projectionSettings';
import { ProjectionBackground } from './ProjectionBackground';

interface ProjectionSurfaceProps {
  settings: ProjectionSettings;
  verses?: Verse[];
  songText?: string;
  songStyle?: SongSlide;
  editableSong?: boolean;
  songEditorRef?: React.RefObject<HTMLDivElement>;
  songEditorSyncKey?: string | number;
  songPlaceholder?: string;
  onSongHtmlChange?: (html: string, text: string, editor: HTMLDivElement) => void;
  onSongSelectionChange?: () => void;
  blackout?: boolean;
  referenceOnly?: boolean;
  translationName?: string;
  className?: string;
  backgroundOverlay?: React.ReactNode;
  live?: boolean;
  hideBackground?: boolean;
}

const splitHtmlLines = (html: string): string[] => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];
  let current = '';
  const escapeText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const pushLine = () => { lines.push(current); current = ''; };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      current += escapeText(node.textContent || '');
      return;
    }
    if (node instanceof HTMLElement && node.tagName === 'BR') { pushLine(); return; }
    if (node instanceof HTMLElement && (node.tagName === 'DIV' || node.tagName === 'P')) {
      node.childNodes.forEach(walk);
      pushLine();
      return;
    }
    if (node instanceof HTMLElement) current += node.outerHTML;
  };
  parsed.body.childNodes.forEach(walk);
  if (current) pushLine();
  return lines.length ? lines : [''];
};

// The content is rendered at `currentScale`, so its measured size is
// proportional to that scale. Multiplying the fit ratio by the current
// scale therefore estimates the correct scale in a single step and
// converges immediately. The previous absolute formula (fitScale in the
// effect deps) oscillated 1 -> 0.18 -> 1 forever in small containers
// (song-slide thumbnails) and tripped React error #185.
const measureFitScale = (container: HTMLElement, content: HTMLElement, currentScale: number) => {
  const style = getComputedStyle(container);
  const availableHeight = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const availableWidth = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  if (availableHeight <= 0 || availableWidth <= 0 || content.scrollHeight <= 0 || content.scrollWidth <= 0) return null;
  const ratio = Math.min(availableHeight / content.scrollHeight, availableWidth / content.scrollWidth);
  return Math.max(0.18, Math.min(1, currentScale * ratio));
};

export const ProjectionSurface: React.FC<ProjectionSurfaceProps> = ({
  settings, verses, songText, songStyle, editableSong = false, songEditorRef, songEditorSyncKey, songPlaceholder = '', onSongHtmlChange, onSongSelectionChange, blackout = false, referenceOnly = false, translationName = '', className = '', backgroundOverlay, live = false, hideBackground = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const fitScaleRef = useRef(fitScale);
  fitScaleRef.current = fitScale;
  const songTextRef = useRef(songText);
  songTextRef.current = songText;

  const verseList = verses || [];
  const contentKey = `${songEditorSyncKey ?? ''}:${songText || verseList.map(v => `${v.book_name}${v.chapter}:${v.verse}:${v.text}`).join('|')}:${songStyle?.fontSize ?? ''}:${songStyle?.useGlobalStyle ?? ''}:${songStyle?.color ?? ''}:${songStyle?.bold ?? ''}:${songStyle?.italic ?? ''}`;

  useLayoutEffect(() => {
    if (!editableSong || !songEditorRef?.current) return;
    const editor = songEditorRef.current;
    const nextHtml = songTextRef.current || '';
    if (editor.innerHTML !== nextHtml) editor.innerHTML = nextHtml;
  }, [editableSong, songEditorRef, songEditorSyncKey]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (editableSong || !container || !content) return;
    const nextScale = measureFitScale(container, content, fitScaleRef.current);
    if (nextScale === null) return;
    setFitScale(current => Math.abs(current - nextScale) > 0.01 ? nextScale : current);
  }, [editableSong, contentKey, settings.fontScale, settings.fontFamily, settings.bold, settings.italic, settings.uppercase, settings.lowercase, settings.lineSpacing, settings.showVerseNumbers, settings.showReference, settings.outlineSize, settings.shadowSize, settings.position, settings.referencePosition, settings.referenceFontScale, settings.align, settings.safeMargin]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || editableSong) return;
    const resizeObserver = new ResizeObserver(() => {
      const content = contentRef.current;
      if (!content) return;
      const nextScale = measureFitScale(container, content, fitScaleRef.current);
      if (nextScale === null) return;
      setFitScale(current => Math.abs(current - nextScale) > 0.01 ? nextScale : current);
    });
    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [editableSong]);

  const boxBackground = textBoxBackground(settings);
  const boxMode = settings.textBoxEnabled && settings.textBoxMode === 'box';
  const lineMode = settings.textBoxEnabled && settings.textBoxMode === 'line';
  const renderedSongHtml = useMemo(() => {
    const safeSongHtml = sanitizeSongHtml(songText || '');
    if (!lineMode || !safeSongHtml) return safeSongHtml;
    return splitHtmlLines(safeSongHtml).map(line => `<div style="background-color:${boxBackground};padding:0.35cqh 1.4cqw;border-radius:0.9cqh;margin:0.35cqh 0">${line || '<br>'}</div>`).join('');
  }, [lineMode, songText, boxBackground]);

  if (blackout) {
    return <div className={`relative overflow-hidden bg-black ${className}`} />;
  }

  const baseVh = songText || editableSong ? 7.2 : Math.max(2.4, 6.4 - verseList.length * 0.35);
  const fontBase = baseVh * (settings.fontScale / 100) * fitScale;
  const justify = settings.position === 'top' ? 'flex-start' : settings.position === 'bottom' ? 'flex-end' : 'center';
  const sidePosition = settings.position === 'left' || settings.position === 'right';
  const refFontScale = settings.referenceFontScale ?? 100;
  const shadowRadians = settings.shadowDirection * Math.PI / 180;
  const shadowX = Math.cos(shadowRadians) * settings.shadowSize;
  const shadowY = Math.sin(shadowRadians) * settings.shadowSize;
  const shadow = settings.textShadow
    ? `${shadowX.toFixed(1)}px ${shadowY.toFixed(1)}px ${Math.max(1, settings.shadowSize * 0.45).toFixed(1)}px ${settings.shadowColor}`
    : 'none';
  const textStroke = settings.outlineSize > 0 ? `${settings.outlineSize}px ${settings.outlineColor}` : '0 transparent';

  const textStyle: React.CSSProperties = {
    fontFamily: projectionFontStack(settings.fontFamily),
    fontWeight: settings.bold ? 700 : 400,
    fontStyle: settings.italic ? 'italic' : 'normal',
    textTransform: settings.uppercase ? 'uppercase' : settings.lowercase ? 'lowercase' : 'none',
    textAlign: settings.align,
    lineHeight: settings.lineSpacing,
    color: settings.textColor,
    textShadow: shadow,
    WebkitTextStroke: textStroke,
  };

  const reference = verseList.length > 0
    ? `${verseList[0].book_name} ${verseList[0].chapter}:${verseList.length > 1 ? `${verseList[0].verse}-${verseList[verseList.length - 1].verse}` : verseList[0].verse}`
    : '';
  const referenceText = settings.showBookName || verseList.length === 0
    ? reference
    : `${verseList[0].chapter}:${verseList.length > 1 ? `${verseList[0].verse}-${verseList[verseList.length - 1].verse}` : verseList[0].verse}`;
  const referenceWithTranslation = translationName ? `${referenceText} - ${translationName}` : referenceText;
  const referenceIsTop = settings.referencePosition.startsWith('top');
  const referenceIsFull = settings.referencePosition.endsWith('full');
  const referenceIsLeft = settings.referencePosition.endsWith('left');
  const referenceIsRight = settings.referencePosition.endsWith('right');
  const referenceStyle: React.CSSProperties = {
    ...textStyle,
    color: settings.referenceColor || settings.textColor,
    position: 'absolute',
    zIndex: 20,
    top: referenceIsTop ? '3%' : undefined,
    bottom: referenceIsTop ? undefined : '3%',
    left: referenceIsFull || referenceIsLeft ? 0 : referenceIsRight ? undefined : '10%',
    right: referenceIsFull || referenceIsRight ? 0 : referenceIsLeft ? undefined : '10%',
    width: referenceIsFull ? '100%' : referenceIsLeft || referenceIsRight ? '42%' : undefined,
    textAlign: referenceIsLeft ? 'left' : referenceIsRight ? 'right' : 'center',
    fontSize: `${fontBase * (referenceOnly ? 1.25 : 0.45) * (refFontScale / 100)}cqh`,
    opacity: 0.92,
    padding: settings.referenceBackground === 'color' ? '1.2cqh 2.5cqw' : '0 2.5cqw',
    backgroundColor: settings.referenceBackground === 'color' ? settings.referenceBgColor : 'transparent',
  };
  const lineBoxStyle: React.CSSProperties = lineMode
    ? { backgroundColor: boxBackground, padding: '0.35cqh 1.4cqw', borderRadius: '0.9cqh', WebkitBoxDecorationBreak: 'clone', boxDecorationBreak: 'clone' }
    : {};
  const boxStyle: React.CSSProperties = boxMode
    ? { backgroundColor: boxBackground, borderRadius: '1.5cqh', padding: '1.8cqh 2.5cqw' }
    : {};

  const contentStyle: React.CSSProperties = editableSong
    ? { width: '100%', height: '100%', overflow: 'auto', textAlign: 'left' }
    : sidePosition
    ? { width: '58%', marginLeft: settings.position === 'left' ? '0' : 'auto', marginRight: settings.position === 'right' ? '0' : 'auto', textAlign: settings.align, ...boxStyle }
    : { width: '100%', textAlign: settings.align, ...boxStyle };

  // Reserve space so the verse block doesn't slide under the reference bar.
  // The reference is absolutely positioned at 3% from top or bottom, with ~8% height for the label.
  const refBarClearance = settings.showReference && reference ? `${Math.max(12, settings.safeMargin + 6)}%` : `${settings.safeMargin}%`;
  const paddingTop = settings.showReference && reference && referenceIsTop ? refBarClearance : `${settings.safeMargin}%`;
  const paddingBottom = settings.showReference && reference && !referenceIsTop ? refBarClearance : `${settings.safeMargin}%`;

  const handleSongPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    // Always paste plain text only: rich HTML/images from browsers or Word
    // previously flowed into the slide parser/sanitizer and could crash it.
    event.preventDefault();
    const text = (event.clipboardData.getData('text/plain') || '').slice(0, 100000);
    if (!text) return;
    const editor = event.currentTarget;
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch { inserted = false; }
    if (!inserted) {
      const selection = window.getSelection();
      if (selection?.rangeCount) {
        const range = selection.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        onSongHtmlChange?.(editor.innerHTML, editor.innerText, editor);
      }
    }
    onSongSelectionChange?.();
  };

  return (
    <div className={`relative isolate overflow-hidden ${className}`} style={{ backgroundColor: editableSong ? '#0f172a' : hideBackground || settings.backgroundType === 'transparent' ? 'transparent' : settings.bgColor, containerType: 'size' }}>
      {!hideBackground && !editableSong && <ProjectionBackground settings={settings} live={live} className="z-0" />}
      {backgroundOverlay}
      {settings.showReference && reference && !songText && !editableSong && (
        <div style={referenceStyle}>
          {settings.referenceBackground === 'color' && <span className="sr-only">Reference background</span>}
          {referenceWithTranslation}
        </div>
      )}
      <div ref={containerRef} className="absolute inset-0 z-10 flex flex-col px-[5%]" style={editableSong ? {padding:0,justifyContent:'flex-start',alignItems:'stretch'} : { paddingTop, paddingBottom, paddingLeft: `${settings.safeMargin}%`, paddingRight: `${settings.safeMargin}%`, justifyContent: justify, alignItems: sidePosition ? (settings.position === 'left' ? 'flex-start' : 'flex-end') : 'center' }}>
        <div ref={contentRef} style={contentStyle}>
          {editableSong ? <div ref={songEditorRef} contentEditable suppressContentEditableWarning onPaste={handleSongPaste} onInput={event => { onSongHtmlChange?.(event.currentTarget.innerHTML, event.currentTarget.innerText, event.currentTarget); onSongSelectionChange?.(); }} onMouseUp={onSongSelectionChange} onKeyUp={onSongSelectionChange} data-placeholder={songPlaceholder} aria-label="Edit song lyrics on slide preview" className="song-document-editor whitespace-pre-wrap break-words outline-none" style={{fontFamily:'Arial, sans-serif',fontSize:'15px',color:'#e2e8f0',fontWeight:400,fontStyle:'normal',lineHeight:1.7,textAlign:'left',textTransform:'none',textShadow:'none',WebkitTextStroke:'0px'}} /> : songText ? <div className={`whitespace-pre-wrap break-words ${songStyle?.useGlobalStyle !== false ? 'projection-global-song' : ''}`} style={{ ...textStyle, lineHeight: 1.15, fontFamily: songStyle?.useGlobalStyle === false ? songStyle.fontFamily : textStyle.fontFamily, fontSize: `${fontBase * (songStyle?.useGlobalStyle === false ? songStyle.fontSize / 44 : 1)}cqh`, color: songStyle?.useGlobalStyle === false ? songStyle.color : textStyle.color, fontWeight: songStyle?.useGlobalStyle === false ? (songStyle.bold ? 700 : 400) : textStyle.fontWeight, fontStyle: songStyle?.useGlobalStyle === false && songStyle.italic ? 'italic' : textStyle.fontStyle, margin: '0.6cqh 0' }} dangerouslySetInnerHTML={{ __html: renderedSongHtml }} /> : !referenceOnly && verseList.map(v => (
            <p key={`${v.book}-${v.chapter}-${v.verse}`} className="break-words" style={{ ...textStyle, ...(lineMode ? lineBoxStyle : {}), fontSize: `${fontBase}cqh`, margin: lineMode ? '0.35cqh 0' : '0.6cqh 0' }}>
              {settings.showVerseNumbers && (
                <sup style={{ fontSize: '0.45em', opacity: 0.75, marginRight: '0.35em', fontWeight: 700 }}>{v.verse}</sup>
              )}
              {v.text}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
};