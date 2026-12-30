// Keep the legacy transparent value for saved mixes, and use CSS hex alpha for partial opacity.
export const opacityOf = (color?:string) => color==='transparent' ? 0 :
  color && /^#[0-9a-f]{8}$/i.test(color) ? Math.round(parseInt(color.slice(7),16)*100/255) : 100;
export const rgbOf = (color:string) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color) ? color.slice(0,7) : '#000000';
export const withOpacity = (rgb:string,percent:number) => percent<=0 ? 'transparent' :
  percent>=100 ? rgb : rgb+Math.round(percent*255/100).toString(16).padStart(2,'0');

export function ColorPreview({color}:{color:string}) {
  return <div className="absolute inset-0" data-alpha={opacityOf(color)<100}>
    <div className="absolute inset-0" style={{backgroundColor:color}}/>
  </div>;
}

export function InputTint({color}:{color?:string}) {
  if(!color || color==='transparent')return null;
  return <div data-input-tint={color} className="pointer-events-none absolute inset-0" style={{backgroundColor:color}}/>;
}
