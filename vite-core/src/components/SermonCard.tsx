import type {Sermon,LineStyle} from './newsTickerState.js';
import './sermon.css';

export const styles = [
  ['heritage','Heritage'],['studio','Studio'],['paper','Ivory'],['cinema','Cinema']
] as const;

const textStyle=(line:LineStyle,base:number)=>({
  fontFamily:line.font==='Design default'?undefined:line.font,
  color:line.color||undefined,
  fontSize:base*line.size/100+'em'
});
export const backgrounds={studio:'#061827',heritage:'#101e38',paper:'#fffaf1',cinema:'#080712'};
export function defaultColour(s:Sermon,key:'nameStyle'|'titleStyle'|'referenceStyle'){
  if(key==='titleStyle')return s.style==='paper'?'#372332':'#ffffff';
  if(key==='referenceStyle')return {heritage:'#f5ce87',paper:'#814153',studio:'#8ef8e6',cinema:'#e1c6ff'}[s.style];
  return {heritage:'#ffffff',paper:'#923b53',studio:s.cardColor||s.cardOpacity<100?'#ffffff':'#032226',cinema:'#eee3ff'}[s.style];
}
export function SermonCard({value:s}:{value:Sermon}){
  const length=Math.max(s.name.length*1.35,s.title.length,s.reference.length);
  const custom=s.cardColor||s.cardOpacity<100;
  const background=custom?(s.cardColor||backgrounds[s.style])+Math.round(s.cardOpacity*255/100).toString(16).padStart(2,'0'):undefined;
  return <div className={'sermon-card sermon-'+s.style} style={{background,width:s.cardWidth?s.cardWidth+"%":undefined,boxShadow:s.cardOpacity===0?"none":undefined,fontSize:(length>100?1.55:length>64?1.9:2.25)*s.scale/100+'cqw'}}>
    {s.image && <img alt="" src={s.image} style={{objectPosition:'50% '+s.focus+'%'}}/>}
    <div className="sermon-lines">
      {s.name.trim() && <strong style={{...textStyle(s.nameStyle,({heritage:1.24,paper:.78,studio:1.12,cinema:.7})[s.style]),background:custom?"none":undefined,color:s.nameStyle.color||defaultColour(s,'nameStyle')}}>{s.name}</strong>}
      {s.title.trim() && <div style={textStyle(s.titleStyle,({heritage:.95,paper:1.25,studio:.95,cinema:1.27})[s.style])}>{s.title}</div>}
      {s.reference.trim() && <span style={textStyle(s.referenceStyle,.7)}>{s.reference}</span>}
    </div>
  </div>;
}

