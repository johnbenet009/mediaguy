export function brandingRotation(logos, startedAt, now) {
  if (!logos.length) return {index:0,nextMs:0};
  const total = logos.reduce((sum,logo)=>sum+logo.seconds*1000,0);
  let remaining = ((now-startedAt)%total+total)%total;
  let index=0;
  while(index<logos.length-1&&remaining>=logos[index].seconds*1000) remaining-=logos[index++].seconds*1000;
  return {index,nextMs:logos[index].seconds*1000-remaining};
}
