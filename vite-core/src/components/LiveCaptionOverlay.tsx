function lineLimit(value:unknown):number {
  return value===1 || value===3 ? value : 2;
}

export type CaptionStyle = { font:string; size:number; color:string; background:string; backgroundOpacity:number; lines:number };
export const defaultCaptionStyle:CaptionStyle = {font:'Segoe UI',size:3,color:'#ffffff',background:'#000000',backgroundOpacity:90,lines:2};
export const captionFonts = ['Segoe UI','Arial','Calibri','Georgia','Verdana','Tahoma','Times New Roman'];
function opacity(value:unknown) {
  return typeof value==='number' && value>=0 && value<=100 ? value : defaultCaptionStyle.backgroundOpacity;
}

export function captionBackground(style:CaptionStyle) {
  return style.background + Math.round(opacity(style.backgroundOpacity)*255/100).toString(16).padStart(2,'0');
}

export function readCaptionStyle(): CaptionStyle {
  try {
    const value = JSON.parse(localStorage.getItem('captionStyle') || 'null');
    if (value && captionFonts.includes(value.font) && typeof value.size==='number' && value.size>=1.5 && value.size<=6 &&
        [value.color,value.background].every(c=>/^#[0-9a-f]{6}$/i.test(c))) return {...value,backgroundOpacity:opacity(value.backgroundOpacity),lines:lineLimit(value.lines)};
  } catch { /* Use defaults if local storage is unavailable. */ }
  return defaultCaptionStyle;
}

export function LiveCaptionOverlay({ caption }: { caption?: { enabled: boolean; text: string; style?: CaptionStyle } }) {
  if (!caption?.enabled || !caption.text.trim()) return null;
  const style=caption.style || defaultCaptionStyle;
  // Anchor the wrapped text to the bottom. Browser line boxes account for
  // font metrics, screen width and translations without measuring each update.
  const line = Array.from(caption.text.trim()).slice(-320).join('');
  return <div aria-label="Live caption" className="pointer-events-none absolute inset-0 z-40" style={{containerType:'inline-size'}}>
    <div className="absolute bottom-[3%] left-[4%] right-[4%] flex justify-center">
      <div dir="auto" className="rounded bg-black/90 text-center text-white font-semibold leading-tight break-words" style={{fontFamily:style.font+', sans-serif',color:style.color,backgroundColor:captionBackground(style),fontSize:style.size+'cqw',padding:'.16em .6em',maxWidth:'100%'}}>
        <div data-caption-lines={lineLimit(style.lines)} style={{display:'flex',flexDirection:'column',justifyContent:'flex-end',maxHeight:lineLimit(style.lines)+'lh',overflow:'hidden',lineHeight:1.25}}>
          <span style={{flex:'none',overflowWrap:'anywhere'}}>{line}</span>
        </div>
      </div>
    </div>
  </div>;
}
