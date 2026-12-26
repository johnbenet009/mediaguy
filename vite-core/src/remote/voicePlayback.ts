import { decodeVoicePacket, VOICE_RATE } from './voiceRelay.js';
export class VoicePlayback {
  private context:AudioContext|null=null;
  private sources=new Set<AudioBufferSourceNode>();
  private next=0;
  private enabled=false;
  enable() {
    this.enabled=true;
    try{this.context||=new AudioContext();if(this.context.state==='suspended')void this.context.resume().catch(()=>undefined);}catch{void 0;}
  }
  play(data:string) {
    if(!this.enabled||!this.context||this.context.state!=='running')return;
    try {
      const samples=decodeVoicePacket(data),context=this.context;
      if(this.next>context.currentTime+.65)this.clear();
      const buffer=context.createBuffer(1,samples.length,VOICE_RATE);
      buffer.getChannelData(0).set(samples);
      const source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
      const start=Math.max(context.currentTime+.10,this.next);this.next=start+buffer.duration;
      this.sources.add(source);source.onended=()=>{source.disconnect();this.sources.delete(source);};source.start(start);
    }catch{void 0;}
  }
  clear() {
    for(const source of this.sources){try{source.stop();source.disconnect();}catch{void 0;}}
    this.sources.clear();this.next=0;
  }
  mute(){this.enabled=false;this.clear();}
  close(){this.mute();void this.context?.close().catch(()=>undefined);this.context=null;}
}
