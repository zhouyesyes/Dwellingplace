// SVG高38、雪底基线36：下移2px，使真实雪底贴到输入框上沿。
export const SNOW_SURFACE_BOTTOM = -2;
// 参考 SnowTale Pile 的高度列/边缘上限：只维护小数组，取雪会真实减少局部高度。
export function createSnowSurface(count=96){
 const caps=Array.from({length:count},(_,i)=>{
  const x=i/(count-1),edge=Math.sqrt(Math.min(1,Math.min(x,1-x)/.1));
  return edge*(13.5+1.6*Math.sin(x*12)+.9*Math.sin(x*31));
 });
 const heights=[...caps];
 const at=x=>Math.max(0,Math.min(count-1,Math.round(x*(count-1))));
 return {heights,caps,
  height:x=>heights[at(x)],
  carve(from,to=from,depth=20){
   from=Math.max(0,Math.min(1,from));to=Math.max(0,Math.min(1,to));
   const steps=Math.max(1,Math.ceil(Math.abs(to-from)*(count-1)));let removed=0;
   for(let j=0;j<=steps;j++){
    const c=at(from+(to-from)*j/steps),radius=Math.max(2,count*.04);
    for(let i=Math.max(0,Math.floor(c-radius));i<=Math.min(count-1,Math.ceil(c+radius));i++){
     const w=Math.max(0,1-((i-c)/radius)**2),next=Math.max(0,heights[i]-depth*w);
     removed+=heights[i]-next;heights[i]=next;
    }
   }
   return removed;
  },
  settle(amount=.35){let changed=false;for(let i=0;i<count;i++){const next=Math.min(caps[i],heights[i]+amount);if(next!==heights[i])changed=true;heights[i]=next;}return changed;},
  path(base=36){return `M0 ${base} `+heights.map((h,i)=>`L${(i/(count-1)*100).toFixed(2)} ${(base-h).toFixed(2)}`).join(' ')+` L100 ${base}Z`;},
 };
}

// 横向雪面与两端垂雪使用同一条轮廓、同一套用户坐标渐变，消除拼接色块。
export function snowSilhouette(heights,width){
 const base=36,n=heights.length,step=width/(n-1),edge=Math.min(32,width*.1);
 const hAt=x=>heights[Math.max(0,Math.min(n-1,Math.round(x*(n-1))))];
 const left=Math.min(1,hAt(.04)/7),right=Math.min(1,hAt(.96)/7);
 const inner=heights.map((h,i)=>[i*step,base-h]).filter(([x])=>x>=edge&&x<=width-edge);
 if(!inner.length)return '';
 const [firstX,firstY]=inner[0],[lastX,lastY]=inner.at(-1);
 const fmt=v=>Number(v.toFixed(2));
 return `M0 ${base+6*left} C-1 ${base-4*left} 0 ${base-13*left} 8 ${base-17*left} C16 ${base-20*left} ${fmt(firstX-5)} ${fmt(firstY)} ${fmt(firstX)} ${fmt(firstY)} `+
 inner.slice(1).map(([x,y])=>`L${fmt(x)} ${fmt(y)}`).join(' ')+
 ` C${fmt(lastX+5)} ${fmt(lastY)} ${width-6} ${base-19*right} ${width-1} ${base-9*right} C${width+1} ${base-2*right} ${width} ${base+7*right} ${width-1} ${base+14*right} C${width-2} ${base+20*right} ${width-5} ${base+17*right} ${width-4} ${base+11*right} C${width-3} ${base+3*right} ${width-5} ${base} ${width-11} ${base} L11 ${base} C5 ${base} 3 ${base+4*left} 4 ${base+11*left} C5 ${base+18*left} 2 ${base+20*left} 1 ${base+14*left}Z`;
}
