export const sermonFonts:string[];
export type LineStyle={size:number;color:string;font:string};
export type Sermon={nameStyle:LineStyle;titleStyle:LineStyle;referenceStyle:LineStyle;cardColor:string;cardOpacity:number;cardWidth:number;name:string;title:string;reference:string;image:string;style:"heritage"|"paper"|"studio"|"cinema";align:"left"|"center"|"right";scale:number;focus:number};
export function normalizeSermon(value:unknown):Sermon;
export type NewsTicker={enabled:boolean;sermon?:Sermon;title:string;message:string;date:string;image:string;foreground:string;background:string;opacity:number;speed:number;size:number;position:'top'|'bottom';mode:'scroll'|'static';revision:number};
export const DEFAULT_TICKER:NewsTicker;
export function normalizeTicker(input:unknown):NewsTicker;
export function hasTickerContent(ticker:NewsTicker):boolean;
