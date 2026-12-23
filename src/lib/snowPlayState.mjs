// 只保存真实物件的尺寸与位置；旧版固定雪人迁成一座位于原中心的雪人。
export function snowPlayState(value){
 const seen=new Set();
 const clean=list=>(Array.isArray(list)?list:[]).filter(b=>b&&typeof b.id==='string'&&Number.isFinite(b.x)&&Number.isFinite(b.size)&&!seen.has(b.id)&&(seen.add(b.id),true)).map(b=>({id:b.id,x:Math.max(.02,Math.min(.98,b.x)),size:Math.max(10,Math.min(40,b.size))}));
 const groups=Array.isArray(value?.stacks)?value.stacks:(value?.stack?.length?[{id:value.stack[0].id,x:.5,balls:value.stack}]:[]);
 const stacks=groups.slice(0,8).map(g=>({id:String(g.id||g.balls?.[0]?.id||''),x:Number.isFinite(g.x)?Math.max(.02,Math.min(.98,g.x)):.5,balls:clean(g.balls).slice(0,3)})).filter(g=>g.id&&g.balls.length);
 const balls=clean(value?.balls).slice(0,12);
 return {version:2,balls,stacks,stack:stacks[0]?.balls||[]};
}
export const snowStackHeight=balls=>balls.reduce((h,b)=>h+b.size,0)-Math.max(0,balls.length-1)*2;
export function addSnowBall(value,ball){const s=snowPlayState(value);if(s.balls.length<12&&!s.balls.some(b=>b.id===ball.id)&&!s.stacks.some(g=>g.balls.some(b=>b.id===ball.id)))s.balls.push(ball);return snowPlayState(s);}
export function breakSnowStack(value,id){const s=snowPlayState(value),group=s.stacks.find(g=>g.id===id);if(!group)return{state:s,broken:[]};s.stacks=s.stacks.filter(g=>g.id!==id);return{state:snowPlayState(s),broken:group.balls.map(b=>({...b,x:group.x}))};}
// bottom 是释放时雪球底部距舞台底边的距离；只在落点真的碰到下方雪球时叠放。
export function dropSnowBall(value,id,{x,bottom,width=360,groundAt=()=>0}){
 const s=snowPlayState(value),ball=s.balls.find(b=>b.id===id);if(!ball)return{state:s,kind:'missing',broken:[]};
 x=Math.max(ball.size/(2*width),Math.min(1-ball.size/(2*width),x));
 const supports=[...s.stacks.map(g=>({id:g.id,x:g.x,balls:g.balls,group:true})),...s.balls.filter(b=>b.id!==id).map(b=>({id:b.id,x:b.x,balls:[b],group:false}))];
 const hit=supports.map(g=>({...g,dx:Math.abs((g.x-x)*width),top:groundAt(g.x)+snowStackHeight(g.balls),head:g.balls.at(-1)})).filter(g=>g.dx<=Math.max(10,g.head.size*.6)&&(bottom<=g.top+Math.max(10,ball.size*.5)&&bottom+ball.size>=g.top-g.head.size*.7)).sort((a,b)=>a.dx-b.dx)[0];
 if(hit){
  if(!hit.group&&s.stacks.length>=8)return{state:s,kind:'placed',x:ball.x,broken:[]};
  s.balls=s.balls.filter(b=>b.id!==id&&b.id!==(!hit.group?hit.id:null));
  s.stacks=s.stacks.filter(g=>g.id!==hit.id);
  if(ball.size>hit.head.size+.1||hit.balls.length>=3)return{state:snowPlayState(s),kind:'collapsed',reason:ball.size>hit.head.size+.1?'oversize':'too-tall',x:hit.x,groupId:hit.id,broken:[...hit.balls,ball].map(b=>({...b,x:hit.x}))};
  s.stacks.push({id:hit.id,x:hit.x,balls:[...hit.balls,{...ball,x:hit.x}]});
  return{state:snowPlayState(s),kind:'stacked',x:hit.x,groupId:hit.id,completed:hit.balls.length===2,broken:[]};
 }
 if(bottom-groundAt(x)>Math.max(38,ball.size*1.5))return{state:snowPlayState({...s,balls:s.balls.filter(b=>b.id!==id)}),kind:'shattered',x,broken:[{...ball,x}]};
 return{state:snowPlayState({...s,balls:s.balls.map(b=>b.id===id?{...b,x}:b)}),kind:'placed',x,broken:[]};
}
export function stackSnowBall(value,id,targetId){
 const s=snowPlayState(value),ball=s.balls.find(b=>b.id===id);if(!ball)return s;
 const supports=[...s.stacks.map(g=>({id:g.id,x:g.x,balls:g.balls})),...s.balls.filter(b=>b.id!==id).map(b=>({id:b.id,x:b.x,balls:[b]}))];
 const t=targetId?supports.find(g=>g.id===targetId):supports.sort((a,b)=>Math.abs(a.x-ball.x)-Math.abs(b.x-ball.x))[0];
 return t?dropSnowBall(s,id,{x:t.x,bottom:snowStackHeight(t.balls)}).state:s;
}
export function snowEventText(kind,name,layers=3,reason){
 if(kind==='throw')return`【雪地互动 · 给${name}】我丢你一个雪球，接招！`;
 if(kind==='collapse')return '【雪地互动】'+(reason==='oversize'?'上面的雪球比下面大，雪人倒下散成了雪。':reason==='doubletap'?'我双击把这座雪人打散了，雪回到了雪地里。':reason==='drop'?'雪人从高处掉下，散回了雪地里。':'雪人没有叠稳，倒下散成了雪。');
 return`【雪地互动】我把${layers===2?'两个':'三个'}雪球叠成了${layers===2?'两层':'三层'}雪人，留在我们的雪地里。`;
}

export function describeSnowScene(value){const s=snowPlayState(value),where=x=>x<1/3?'靠左':x>2/3?'靠右':'中间';return `当前共同雪地里有${s.balls.length}个可滚动雪球：${s.balls.map(b=>`${where(b.x)}直径${b.size.toFixed(1)}px`).join('、')||'无'}；${s.stacks.length}座堆叠物：${s.stacks.map(g=>`${where(g.x)}${g.balls.length}层，从下到上直径${g.balls.map(b=>b.size.toFixed(1)).join('/')}px`).join('；')||'无'}。它们保存在这条对话里，动画结束也不会删除；以最新聊天中的雪地互动记录为准。`;}
