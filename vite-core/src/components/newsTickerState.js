const validImage=value=>typeof value.image==='string'&&(/^(?:mediaguy-media:\/\/source|https:\/\/mg\.localhost\/media)\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp|gif|bmp)$/i.test(value.image)||(/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(value.image)&&value.image.length<=180000))?value.image:'';
export const sermonFonts=['Design default','Segoe UI','Arial','Georgia','Times New Roman','Trebuchet MS','Verdana','Cambria','Calibri','Tahoma','Impact','Courier New'];
export function normalizeSermon(input){
  const v=input && typeof input==='object'?input:{};
  const clean=(a,n)=>typeof a==='string'?a.slice(0,n):'';
  const limit=(x,min,max,f)=>Number.isFinite(x)?Math.max(min,Math.min(max,x)):f;
  const color=x=>typeof x==='string'&&/^#[a-f0-9]{6}$/i.test(x)?x:'';
  const line=x=>({size:limit(x?.size,50,180,100),color:color(x?.color),font:sermonFonts.includes(x?.font)?x.font:sermonFonts[0]});
  return {nameStyle:line(v.nameStyle),titleStyle:line(v.titleStyle),referenceStyle:line(v.referenceStyle),
    cardColor:color(v.cardColor),cardOpacity:limit(v.cardOpacity,0,100,100),cardWidth:limit(v.cardWidth,0,92,0),
    name:clean(v.name,76),title:clean(v.title,140),reference:clean(v.reference,80),
    image:validImage(v),style:['studio','paper','cinema'].includes(v.style)?v.style:'heritage',
    align:['center','right'].includes(v.align)?v.align:'left',scale:limit(v.scale,55,155,100),focus:limit(v.focus,0,100,35)};
}
export const DEFAULT_TICKER = { enabled:false, title:'', message:'', date:'', image:'', foreground:'#ffffff', background:'#101c36', opacity:94, speed:90, size:34, position:'bottom', mode:'scroll', revision:0 };
export function normalizeTicker(input) {
  const value=input && typeof input==='object'?input:{};
  const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
  const color=(v,fallback)=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)?v:fallback;
  const number=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
  return {
    sermon:value.sermon?normalizeSermon(value.sermon):undefined, enabled:value.enabled===true, title:text(value.title,150), message:text(value.message,1800), date:text(value.date,100),
    image:validImage(value),
    foreground:color(value.foreground,DEFAULT_TICKER.foreground),background:color(value.background,DEFAULT_TICKER.background),
    opacity:number(value.opacity,0,100,94),speed:number(value.speed,20,240,90),size:number(value.size,20,76,34),
    position:value.position==='top'?'top':'bottom',mode:value.mode==='static'?'static':'scroll',revision:number(value.revision,0,Number.MAX_SAFE_INTEGER,0)
  };
}
export const hasTickerContent=ticker=>Boolean(ticker.title.trim()||ticker.message.trim()||ticker.date.trim()||ticker.image);
