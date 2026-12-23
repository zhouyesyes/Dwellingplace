// 尺寸单位与雪地里的雪球一致，不把物件拉成预设大小。
export function snowFigureLayout(sizes){
 const ds=sizes.slice(0,3),width=Math.max(10,...ds)*2+8,height=ds.reduce((a,b)=>a+b,0)-Math.max(0,ds.length-1)*2+18;
 let bottom=height-4;
 const circles=ds.map((size,i)=>{const r=size/2,cy=bottom-r;bottom-=size-2;return{r,cx:width/2,cy,size,index:i}});
 return{width,height,circles,head:circles.at(-1),body:circles[0]};
}
