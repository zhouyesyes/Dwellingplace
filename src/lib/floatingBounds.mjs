const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
export const bound=(n,min,max)=>Math.max(min,Math.min(max,finite(n,min)));
export function floatingRect(view,width,height,position={}) {
 position=position&&typeof position==='object'?position:{};
 const margin=8,w=bound(width,Math.min(210,view.width-16),Math.max(1,view.width-16));
 const roomX=Math.max(0,view.width-w-16),roomY=Math.max(0,view.height-height-16);
 return {width:w,left:(view.x||0)+margin+roomX*bound(finite(position.x,.5),0,1),top:(view.y||0)+margin+roomY*bound(finite(position.y,.8),0,1),roomX,roomY};
}
