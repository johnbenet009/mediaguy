export type YouTubeStatus = {ready:boolean;time:number;duration:number;index:number;state:number;muted:boolean;error?:string;blocked?:boolean};
export type YouTubeCue = {sourceId:string;url:string;time:number;duration:number;index:number;playing:boolean;at:number};
export type YouTubeCommand = {action:'play'|'pause'|'seek'|'previous'|'next'; time?:number};
export type YouTubeControl = {send:(command:YouTubeCommand)=>void};
export function cueTime(anchor:YouTubeCue|null|undefined,now?:number):number;
export function createYouTubeCue(sourceId:string,url:string,status?:YouTubeStatus|null,now?:number):YouTubeCue;
export function matchesYouTubeCue(cue:YouTubeCue|null|undefined,sourceId:string,url:string):boolean;
