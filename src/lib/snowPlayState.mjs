// 对话里保存的雪地物件；动画结束、切页和刷新都不删除物件。
export function snowPlayState(value){
 const valid=b=>b&&typeof b.id==='string'&&Number.isFinite(b.x)&&Number.isFinite(b.size);
 const seen=new Set(),clean=list=>(Array.isArray(list)?list:[]).filter(b=>valid(b)&&!seen.has(b.id)&&(seen.add(b.id),true)).map(b=>({id:b.id,x:Math.max(.04,Math.min(.96,b.x)),size:Math.max(14,Math.min(32,b.size))}));
 const stack=clean(value?.stack).slice(0,3),balls=clean(value?.balls).slice(0,12);
 return {balls,stack};
}
export function addSnowBall(value,ball){const s=snowPlayState(value);if(s.balls.length<12&&!s.balls.some(b=>b.id===ball.id)&&!s.stack.some(b=>b.id===ball.id))s.balls.push(ball);return snowPlayState(s);}
export function stackSnowBall(value,id){const s=snowPlayState(value),ball=s.balls.find(b=>b.id===id);if(!ball||s.stack.length>=3)return s;s.balls=s.balls.filter(b=>b.id!==id);s.stack.push(ball);s.stack.sort((a,b)=>b.size-a.size);return s;}
export function snowEventText(kind,name){return kind==='throw'?`【雪地互动 · 给${name}】我丢你一个雪球，接招！`:'【雪地互动】我把三个雪球堆成了一个雪人，留在我们的雪地里。';}
