export const VOICE_RATE=16000;
export const VOICE_PACKET=1600;
export function encodeVoiceSample(value) {
  const sample=Math.max(-1,Math.min(1,value));
  const compressed=Math.sign(sample)*Math.log1p(255*Math.abs(sample))/Math.log(256);
  return Math.round((compressed+1)*127.5);
}
export function decodeVoiceSample(value) {
  const compressed=value/127.5-1;
  return Math.sign(compressed)*Math.expm1(Math.abs(compressed)*Math.log(256))/255;
}
export function decodeVoicePacket(packet) {
  const bytes=atob(packet);
  if(bytes.length!==VOICE_PACKET)throw new Error('Invalid voice packet');
  const samples=new Float32Array(bytes.length);
  for(let i=0;i<bytes.length;i++)samples[i]=decodeVoiceSample(bytes.charCodeAt(i));
  return samples;
}
export function createVoiceEncoder(inputRate, emit) {
  let phase=0,sum=0,count=0;
  let samples=new Uint8Array(VOICE_PACKET),index=0;
  return input=>{
    for(const value of input){
      sum+=value;count++;phase+=VOICE_RATE;
      if(phase>=inputRate){
        phase-=inputRate;samples[index++]=encodeVoiceSample(sum/count);sum=0;count=0;
        if(index===VOICE_PACKET){emit(btoa(String.fromCharCode(...samples)));samples=new Uint8Array(VOICE_PACKET);index=0;}
      }
    }
  };
}
