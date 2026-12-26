export const VOICE_RATE:number;
export const VOICE_PACKET:number;
export function encodeVoiceSample(value:number):number;
export function decodeVoiceSample(value:number):number;
export function decodeVoicePacket(packet:string):Float32Array;
export function createVoiceEncoder(inputRate:number,emit:(packet:string)=>void):(input:Float32Array)=>void;
