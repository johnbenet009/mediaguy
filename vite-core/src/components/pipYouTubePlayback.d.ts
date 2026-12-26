import type { YouTubeCue, YouTubeStatus } from './youtubePlayback.js';
export function pipPlayerViewport(width: number, height: number): {width:number;height:number;scale:number}|null;
export function selectPipCue(sourceId:string,url:string,liveCue:YouTubeCue|null|undefined,draftStatus:YouTubeStatus|null|undefined,now?:number):YouTubeCue;
export function updatePipCue(previous:YouTubeCue|null|undefined,sourceId:string,url:string,status:YouTubeStatus,now?:number):YouTubeCue|null|undefined;
