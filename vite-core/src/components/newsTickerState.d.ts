export type NewsTicker={enabled:boolean;title:string;message:string;date:string;image:string;foreground:string;background:string;opacity:number;speed:number;size:number;position:'top'|'bottom';mode:'scroll'|'static';revision:number};
export const DEFAULT_TICKER:NewsTicker;
export function normalizeTicker(input:unknown):NewsTicker;
export function hasTickerContent(ticker:NewsTicker):boolean;
