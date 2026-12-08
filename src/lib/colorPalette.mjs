// 取色、混色与对比度计算，不修改图片本身。
export const validHex = value => /^#[0-9a-f]{6}$/i.test(value || '');
export const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
const hex = values => '#' + values.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')).join('');
export const mix = (a,b,t) => hex(rgb(a).map((v,i)=>v*(1-t)+rgb(b)[i]*t));
export function luminance(color) { return rgb(color).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0); }
export const contrast = (a,b) => { const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
export const readable = bg => contrast('#000000',bg)>=contrast('#ffffff',bg)?'#000000':'#ffffff';
export function dominantColor(data) {
  const bins=new Map(),average=[0,0,0];let count=0;
  for(let i=0;i<data.length;i+=4){if(data[i+3]<128)continue;const c=[data[i],data[i+1],data[i+2]];c.forEach((v,j)=>average[j]+=v);count++;const hi=Math.max(...c),lo=Math.min(...c);if(hi<24||lo>238)continue;const key=c.map(v=>Math.round(v/32)).join(',');const bin=bins.get(key)||{sum:[0,0,0],weight:0};const w=.2+(hi-lo)/255;c.forEach((v,j)=>bin.sum[j]+=v*w);bin.weight+=w;bins.set(key,bin);}
  const best=[...bins.values()].sort((a,b)=>b.weight-a.weight)[0];
  return best?hex(best.sum.map(v=>v/best.weight)):count?hex(average.map(v=>v/count)):'#ed8552';
}
export function paletteFromSeed(seed) {
  if(!validHex(seed))seed='#ed8552';
  let accent=seed;
  if(luminance(accent)>.55)accent=mix(accent,'#332820',.3);
  if(luminance(accent)<.12)accent=mix(accent,'#ffffff',.3);
  return {paper:mix(seed,'#ffffff',.955),card:mix(seed,'#ffffff',.985),accent};
}
export function paletteTokens(fixed,dark=false) {
  const fallback={paper:'#fbf6f1',card:'#fffaf6',accent:'#ed8552'};
  const base=Object.fromEntries(Object.keys(fallback).map(k=>[k,validHex(fixed?.[k])?fixed[k]:fallback[k]]));
  const paper=dark?mix(base.accent,'#171719',.92):base.paper;
  let card=dark?mix(base.accent,'#242426',.90):base.card;
  const ink=readable(paper);
  for(let i=0;i<12&&contrast(ink,card)<4.5;i++)card=mix(card,paper,.25);
  const muted=mix(ink,paper,.30),line=mix(ink,paper,.88);
  const accent=dark?mix(base.accent,'#ffffff',.23):base.accent;
  return {'--shell-paper':paper,'--shell-pink':mix(accent,paper,.92),'--shell-peach':mix(accent,paper,.85),'--shell-ink':ink,'--shell-muted':muted,'--shell-orange':accent,'--shell-line':line,'--bg':paper,'--bg-deep':mix(ink,paper,.94),'--card':card,'--card-2':mix(paper,card,.5),'--line':line,'--text':ink,'--text-2':muted,'--text-3':mix(ink,paper,.45),'--ink':ink,'--accent':accent,'--on-ink':readable(ink),'--glass-rgb':rgb(card).join(', '),'--tint-rgb':rgb(ink).join(', ')};
}
export function coverTextColor(sample,paper,opacity=1) { return readable(mix(paper,sample,Math.max(0,Math.min(1,opacity)))); }
