export const DEFAULT_TICKER = { enabled:false, title:'', message:'', date:'', image:'', foreground:'#ffffff', background:'#101c36', opacity:94, speed:90, size:34, position:'bottom', mode:'scroll', revision:0 };
export function normalizeTicker(input) {
  const value=input && typeof input==='object'?input:{};
  const text=(v,n)=>typeof v==='string'?v.slice(0,n):'';
  const color=(v,fallback)=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)?v:fallback;
  const number=(v,min,max,fallback)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
  return {
    enabled:value.enabled===true, title:text(value.title,150), message:text(value.message,1800), date:text(value.date,100),
    image:typeof value.image==='string'&&(/^mediaguy-media:\/\/source\/[a-f0-9-]{36}\.(?:jpg|jpeg|png|webp|gif|bmp)$/i.test(value.image)||(/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(value.image)&&value.image.length<=180000))?value.image:'',
    foreground:color(value.foreground,DEFAULT_TICKER.foreground),background:color(value.background,DEFAULT_TICKER.background),
    opacity:number(value.opacity,0,100,94),speed:number(value.speed,20,240,90),size:number(value.size,20,76,34),
    position:value.position==='top'?'top':'bottom',mode:value.mode==='static'?'static':'scroll',revision:number(value.revision,0,Number.MAX_SAFE_INTEGER,0)
  };
}
export const hasTickerContent=ticker=>Boolean(ticker.title.trim()||ticker.message.trim()||ticker.date.trim()||ticker.image);
