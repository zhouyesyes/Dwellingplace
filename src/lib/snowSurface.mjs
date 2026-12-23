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
  deposit(x,amount=4){const center=at(x);for(let i=Math.max(0,center-6);i<=Math.min(count-1,center+6);i++){const w=Math.max(0,1-Math.abs(i-center)/7);heights[i]=Math.min(caps[i],heights[i]+amount*w);}return true;},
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
 // 内沿精确沿24px框角走四分之一圆，消除直线雪底与圆角之间的三角空隙。
 const radius=24,k=radius*.447715;
 return `M${-3*left} ${base+radius} C${-3*left} ${base+k-3*left} ${k} ${base-16*left} ${fmt(firstX)} ${fmt(firstY)} `+
 inner.slice(1).map(([x,y])=>`L${fmt(x)} ${fmt(y)}`).join(' ')+
 ` C${width-k} ${base-16*right} ${width+3*right} ${base+k-3*right} ${width+3*right} ${base+radius}`+
 ` C${width+3*right} ${base+radius+12*right} ${width+2*right} ${base+radius+21*right} ${width+.5*right} ${base+radius+14*right}`+
 ` C${width-right} ${base+radius+9*right} ${width} ${base+radius+5*right} ${width} ${base+radius}`+
 ` C${width} ${base+k} ${width-k} ${base} ${width-radius} ${base} L${radius} ${base}`+
 ` C${k} ${base} 0 ${base+k} 0 ${base+radius}`+
 ` C0 ${base+radius+5*left} ${left} ${base+radius+9*left} ${-.5*left} ${base+radius+14*left}`+
 ` C${-2*left} ${base+radius+21*left} ${-3*left} ${base+radius+12*left} ${-3*left} ${base+radius}Z`;
}
