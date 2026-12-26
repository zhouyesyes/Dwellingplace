<script setup>
import {ref,computed,watch,onBeforeUnmount} from 'vue';
import {CRAB,uid} from '../../store/index.js';
import {createSnowReplyGate} from '../../lib/winterPlay.mjs';
import {snowPlayState,addSnowBall,dropSnowBall,breakSnowStack,snowStackHeight} from '../../lib/snowPlayState.mjs';
import {snowFigureLayout} from '../../lib/snowFigure.mjs';
import {SNOW_SURFACE_BOTTOM} from '../../lib/snowSurface.mjs';
import SnowSurface from './SnowSurface.vue';
import PetDock from './PetDock.vue';
import PixelPet from './PixelPet.vue';
import SnowFigure from './SnowFigure.vue';
import UserFigure from './UserFigure.vue';
const props=defineProps({state:Object,work:String,workRole:String,group:Boolean,showUser:Boolean,companions:{type:Array,default:()=>[]},threadId:String,ready:Boolean,busy:Boolean,messages:{type:Array,default:()=>[]},kind:{type:String,default:null}});
const emit=defineEmits(['active','state','request-throw','assembled','collapsed','hint']);
const snowSurface=ref(null),ground=ref({user:14,middle:14,peer:14}),stage=ref(null),mode=ref('idle'),pose=ref('idle'),peerId=ref(null),shots=ref([]),rolling=ref(null),hop=ref(false),hit=ref(null),bursts=ref([]),falls=ref([]);
const userDirection = ref('right');
const userAction = computed(() => rolling.value === 'user' ? 'walk' : hop.value ? 'throw' : hit.value === 'user' ? 'think' : 'idle');
const physical=computed(()=>snowPlayState(props.state)),placed=computed(()=>Math.max(0,...physical.value.stacks.map(g=>g.balls.length)));
const motion=matchMedia('(prefers-reduced-motion: reduce)'),gate=createSnowReplyGate();
const buddies=computed(()=>{
 if(!props.group)return props.kind?[{id:'private',name:props.kind==='crab'?'小螃蟹':'小章鱼',kind:props.kind,x:.75,scale:3}]:[];
 let list=props.companions.slice(0,4);const active=props.companions.find(r=>r.id===peerId.value);if(active&&!list.includes(active))list=[...list.slice(0,3),active];
 return list.map((r,i)=>({...r,x:list.length===1?.75:.55+i*.36/(list.length-1),scale:2}));
});
const targetX=()=>buddies.value.find(b=>b.id===peerId.value)?.x||.75;
const groundAt=x=>SNOW_SURFACE_BOTTOM+(snowSurface.value?.heightAt(x)??14);
const groundStyle=computed(()=>({'--user-ground':SNOW_SURFACE_BOTTOM+ground.value.user+'px'}));
function buddyStyle(b){void ground.value;return{left:`calc(${b.x*100}% - ${(b.kind==='crab'?22.5:21)*b.scale}px)`,width:32*b.scale+'px',height:20*b.scale+'px',bottom:groundAt(b.x)-4*b.scale+'px'};}
function savePhysical(v){emit('state',snowPlayState(v));}
function newBall(b){savePhysical(addSnowBall(physical.value,{...b,id:uid()}));}
function looseStyle(b){void ground.value;return{left:b.x*100+'%',bottom:groundAt(b.x)+'px',width:b.size+'px',height:b.size+'px'};}
function figureStyle(g){void ground.value;const l=snowFigureLayout(g.balls.map(b=>b.size));return{left:g.x*100+'%',bottom:groundAt(g.x)-4+'px',width:l.width+'px',height:l.height+'px'};}
let fxTimers=new Set();
function fxLater(fn,ms){const t=setTimeout(()=>{fxTimers.delete(t);fn()},ms);fxTimers.add(t);}
function clearFX(){for(const t of fxTimers)clearTimeout(t);fxTimers.clear();bursts.value=[];falls.value=[];}
let timers=new Set(),cueQueue=[],playing=false,serial=0,drag=null,lastAction=0,lastTap=null,autoGroupId=null;
function later(fn,ms){const t=setTimeout(()=>{timers.delete(t);fn()},ms);timers.add(t);return t;}
function clean(reset=true){if(reset){cueQueue=[];playing=false;}for(const t of timers)clearTimeout(t);timers.clear();shots.value=[];rolling.value=null;hop.value=false;hit.value=null;pose.value='idle';drag=null;}
function close(){clean();mode.value='idle';}
watch(mode,v=>emit('active',!!v),{immediate:true});
function throwBall(from='user',consume=true,size=10){
 if(shots.value.length>=3)return;
 if(from==='user'&&consume&&physical.value.balls.length){size=physical.value.balls[0].size;savePhysical({...physical.value,balls:physical.value.balls.slice(1)});}else snowSurface.value?.collect(from==='peer'?targetX():.25,2);
 const id=++serial,fromX=from==='user'?.25:targetX(),toX=from==='user'?targetX():.25;
 shots.value.push({id,from,x:fromX,to:toX,size});if(from==='peer')pose.value='walk';else hop.value=true;
 later(()=>{hit.value=from==='peer'?'user':'peer'},motion.matches?0:820);
 later(()=>{shots.value=shots.value.filter(s=>s.id!==id);pose.value='idle';hit.value=null;hop.value=false},1050);
}
function rollBall(from){
 if(rolling.value)return;let group=physical.value.stacks.find(g=>g.id===autoGroupId);if(group?.balls.length>=3)return;
 rolling.value=from;if(from==='peer')pose.value='walk';snowSurface.value?.collect(from==='peer'?targetX():.25,4);
 if(from==='user'){userDirection.value='right';later(()=>{userDirection.value='left'},325);}
 later(()=>{const s=physical.value;group=s.stacks.find(g=>g.id===autoGroupId);if(!group){if(s.stacks.length>=8){rolling.value=null;pose.value='idle';return;}const occupied=s.stacks.map(g=>g.x);const x=[.45,.65,.3,.85,.15].sort((a,b)=>Math.min(1,...occupied.map(v=>Math.abs(v-b)))-Math.min(1,...occupied.map(v=>Math.abs(v-a))))[0];group={id:autoGroupId,x,balls:[]};s.stacks.push(group);}
 const top=group.balls.at(-1);group.balls.push({id:uid(),x:group.x,size:top?Math.max(10,Math.round(top.size*.72)):32});savePhysical(s);rolling.value=null;pose.value='idle';},motion.matches?0:650);
}
function interact(payload={}){if(Date.now()-lastAction<450)return;lastAction=Date.now();emit('request-throw',payload);}
function begin(cue){cueQueue.push(cue);nextCue();}
function nextCue(){if(playing||drag)return;const c=cueQueue.shift();if(c)playCue(c);}
function playCue(c){
 clean(false);playing=true;mode.value=c.mode;peerId.value=c.targetId||c.who||props.companions[0]?.id||null;
 if(c.action==='catch'){pose.value='happy';hit.value='peer';later(()=>{pose.value='idle';hit.value=null;playing=false;nextCue()},900);return;}
 if(document.hidden){playing=false;cueQueue=[];return;}
 if(c.mode==='build'){autoGroupId=physical.value.stacks.find(g=>g.balls.length<3)?.id||uid();}
 const count=c.mode==='build'?(physical.value.stacks.find(g=>g.id===autoGroupId)?.balls.length||0):0;
 const actors=c.mode==='build'?Array.from({length:3-count},(_,i)=>c.actor==='both'?(i%2?'peer':'user'):(c.actor||'peer')):c.actor==='both'?['user','peer']:[c.actor||'peer'];
 actors.forEach((a,i)=>later(()=>c.mode==='fight'?throwBall(a,c.consumeBall!==false,c.ballSize||10):rollBall(a),motion.matches?i*30:300+i*1300));
 later(()=>{playing=false;nextCue()},motion.matches?actors.length*30+80:1800+Math.max(0,actors.length-1)*1300);
}
watch(()=>[props.threadId,props.ready,props.busy,props.messages.at(-1)?.id,props.messages.at(-1)?.pending,props.messages.at(-1)?.streaming,props.messages.at(-1)?.error],()=>{const c=gate.observe({threadId:props.threadId,ready:props.ready,busy:props.busy,messages:props.messages});if(c)begin(c)},{immediate:true});
watch(()=>props.threadId,()=>{close();clearFX()});
function burst(items,x,deposit=true){for(const b of items){if(deposit)snowSurface.value?.scatter(x??b.x,b.size);const id=++serial;bursts.value.push({id,x:x??b.x,size:b.size});fxLater(()=>bursts.value=bursts.value.filter(p=>p.id!==id),700);}}
function collapseGroup(id,reason='doubletap'){if(id===autoGroupId)close();const result=breakSnowStack(physical.value,id);if(!result.broken.length)return;savePhysical(result.state);burst(result.broken,result.broken[0].x);emit('collapsed',reason);}
function startDrag(e,item,type='ball'){
 if(e.isPrimary===false||(e.button!=null&&e.button!==0))return;e.preventDefault();e.stopPropagation();const rect=e.currentTarget.getBoundingClientRect();drag={id:e.pointerId,item,type,el:e.currentTarget,startX:e.clientX,startY:e.clientY,offsetX:e.clientX-(rect.x+rect.width/2),offsetY:e.clientY-(rect.y+rect.height/2),moved:false};drag.el.setPointerCapture(e.pointerId);
}
function moveDrag(e){if(!drag||drag.id!==e.pointerId)return;e.preventDefault();const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;drag.moved ||= Math.hypot(dx,dy)>5;drag.el.style.transform=`translate(calc(-50% + ${dx}px),${dy}px)`;}
function finishDrop(ball,x,bottom){const result=dropSnowBall(physical.value,ball.id,{x,bottom,width:stage.value.clientWidth,groundAt});savePhysical(result.state);if(result.kind==='collapsed'&&result.groupId===autoGroupId)close();if(result.kind==='shattered'&&!motion.matches){for(const b of result.broken)snowSurface.value?.scatter(result.x,b.size);const id=++serial;falls.value.push({id,x:result.x,bottom,size:ball.size,dy:Math.max(0,bottom-groundAt(result.x))});fxLater(()=>{falls.value=falls.value.filter(b=>b.id!==id);burst(result.broken,result.x,false)},340);}else if(result.broken.length)burst(result.broken,result.x);if(result.kind==='collapsed')emit('collapsed',result.reason);if(result.kind==='stacked')emit('assembled',result.state.stacks.find(g=>g.id===result.groupId)?.balls.length||2);}

function keyboardStack(ball){const supports=[...physical.value.stacks.map(g=>({x:g.x,top:snowStackHeight(g.balls)})),...physical.value.balls.filter(b=>b.id!==ball.id).map(b=>({x:b.x,top:b.size}))].sort((a,b)=>Math.abs(a.x-ball.x)-Math.abs(b.x-ball.x));if(supports[0])finishDrop(ball,supports[0].x,groundAt(supports[0].x)+supports[0].top);else emit('hint','先把另一颗雪球放到附近，再叠上去');}
function endDrag(e){
 if(!drag||drag.id!==e.pointerId)return;const d=drag;drag=null;queueMicrotask(nextCue);d.el.style.removeProperty('transform');if(d.el.hasPointerCapture(d.id))d.el.releasePointerCapture(d.id);if(e.type!=='pointerup')return;
 const r=stage.value.getBoundingClientRect(),cx=e.clientX-d.offsetX,cy=e.clientY-d.offsetY,x=Math.max(.03,Math.min(.97,(cx-r.x)/r.width));
 if(d.type==='stack'){
  if(!d.moved){if(lastTap?.id===d.item.id&&Date.now()-lastTap.at<360){lastTap=null;collapseGroup(d.item.id);}else lastTap={id:d.item.id,at:Date.now()};return;}
  const height=snowFigureLayout(d.item.balls.map(b=>b.size)).height,bottom=r.bottom-cy-height/2+4;
  if(bottom-groundAt(x)>38){collapseGroup(d.item.id,'drop');return;}
  savePhysical({...physical.value,stacks:physical.value.stacks.map(g=>g.id===d.item.id?{...g,x,balls:g.balls.map(b=>({...b,x}))}:g)});return;
 }
 const bottom=r.bottom-cy-d.item.size/2;
 const collision=dropSnowBall(physical.value,d.item.id,{x,bottom,width:r.width,groundAt});
 if(collision.kind==='stacked'||collision.kind==='collapsed'){finishDrop(d.item,x,bottom);return;}
 const recipient=buddies.value.map(b=>({...b,dx:Math.abs((b.x-x)*r.width)})).filter(b=>b.dx<26&&bottom<groundAt(b.x)+48&&bottom>groundAt(b.x)-14).sort((a,b)=>a.dx-b.dx)[0];
 if(recipient&&d.moved){interact({ballId:d.item.id,targetId:props.group?recipient.id:null});return;}
 finishDrop(d.item,x,bottom);
}
const suspend=()=>{if(document.hidden){clean();clearFX();}};
document.addEventListener('visibilitychange',suspend);onBeforeUnmount(()=>{clean();clearFX();document.removeEventListener('visibilitychange',suspend);emit('active',false)});
</script>
<template>
 <section ref="stage" class="winter-playground" :style="groundStyle" :data-winter-mode="mode" :data-snowman-balls="placed" aria-label="圣诞雪地">
  <button v-if="mode!=='idle'" class="winter-close" aria-label="结束当前雪地互动" @click="close">×</button>
  <SnowSurface ref="snowSurface" :can-roll="physical.balls.length<12" @surface="ground=$event" @rolled="newBall"/>
  <i v-if="showUser" class="ground-contact user-contact" aria-hidden="true"/>
  <button v-if="showUser" class="winter-user" :class="{hop,running:rolling==='user',hit:hit==='user'}" aria-label="扔一个雪球" title="轻点扔雪球" @click="interact()"><UserFigure :action="userAction" :direction="rolling==='user'?userDirection:'front'" /></button>
  <span v-for="b in buddies" :key="b.id" class="winter-peer" :class="{hit:hit==='peer'&&(!group||peerId===b.id),helping:pose==='walk'&&(!group||peerId===b.id)}" :style="buddyStyle(b)" :aria-label="b.name">
   <PixelPet v-if="pose!=='idle'&&(!group||peerId===b.id)" :kind="b.kind" :state="pose" :scale="b.scale"/>
   <PetDock v-else :kind="b.kind" :work="!group||workRole===b.id?work:null" :roam="false" :scale="b.scale"/>
  </span>
  <i v-for="s in shots" :key="s.id" class="snow-shot" :class="s.from" :style="{left:s.x*100+'%','--dx':(s.to-s.x)*100+'cqw',width:s.size+'px',height:s.size+'px'}" aria-hidden="true"/>
  <button v-for="g in physical.stacks" :key="g.id" class="snowman movable-snowman" :style="figureStyle(g)" :data-stack-id="g.id" :data-stack-layers="g.balls.length" :aria-label="g.balls.length>1?`${g.balls.length}层雪人，双击打散`:'底部雪球，双击打散'" @pointerdown="startDrag($event,g,'stack')" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag" @dblclick.prevent="collapseGroup(g.id)" @keydown.delete.prevent="collapseGroup(g.id)"><SnowFigure :sizes="g.balls.map(b=>b.size)"/></button>
  <button v-for="(b,i) in physical.balls" :key="b.id" class="loose-snowball" :style="looseStyle(b)" :data-ball-id="b.id" :data-ball-size="b.size" :aria-label="`雪球${i+1}，拖动叠放或投掷`" @pointerdown="startDrag($event,b)" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag" @keydown.enter.prevent="keyboardStack(b)" @keydown.space.prevent="keyboardStack(b)"/>
  <i v-for="f in falls" :key="f.id" class="falling-snowball" :style="{left:f.x*100+'%',bottom:f.bottom+'px',width:f.size+'px',height:f.size+'px','--drop':f.dy+'px'}" aria-hidden="true"/>
  <i v-for="b in bursts" :key="b.id" class="snow-burst" :style="{left:b.x*100+'%',bottom:groundAt(b.x)+'px'}" aria-hidden="true"/>
  <i v-if="rolling" class="rolling-ball" :class="rolling" aria-hidden="true"/>
 </section>
</template>
<style scoped>
.winter-playground{position:relative;container-type:inline-size;height:132px;flex:none;margin:0 0 6px;border-radius:18px 18px 12px 12px;overflow:visible;background:none;}
/* 角色透明画布的留白单独扣除，脚底统一在距底部20px的雪面内。 */
.ground-contact{position:absolute;bottom:calc(var(--user-ground) - 1px);width:34px;height:4px;border-radius:50%;background:radial-gradient(ellipse,#6d87ac40,transparent 70%);pointer-events:none}.user-contact{left:calc(25% - 17px)}.peer-contact{bottom:calc(var(--peer-ground) - 1px);left:calc(75% - 17px);width:42px}
.winter-close{position:absolute;right:3px;top:0;z-index:5;width:28px;height:26px;border:0;background:none;color:var(--shell-muted);font:20px var(--font);cursor:pointer;}
.winter-user{z-index:3;position:absolute;bottom:calc(var(--user-ground) - 10px);left:calc(25% - 40px);width:80px;height:80px;padding:0;background:none;border:0;cursor:pointer;touch-action:manipulation;}
.winter-peer{z-index:3;position:absolute;bottom:calc(var(--peer-ground) - 12px);left:calc(75% - 63px);width:96px;height:60px;pointer-events:none;}.winter-costume{position:absolute;inset:0 auto auto 0;width:64px;height:40px;transform:scale(1.5);transform-origin:top left}.winter-peer :deep(.pet-dock){right:0!important;bottom:0!important;transform:none!important}.winter-peer-art{display:block;width:64px;height:40px;image-rendering:pixelated;background-repeat:no-repeat;animation:winter-pet-frames 3s steps(var(--frames)) infinite;}
.winter-hat{position:absolute;top:-1px;left:30px;width:24px;height:16px;image-rendering:pixelated;}.winter-scarf{position:absolute;top:26px;left:29px;width:26px;height:4px;background:#b95049;}.winter-scarf::after{content:'';position:absolute;right:2px;top:2px;width:5px;height:8px;background:#b95049;}
/* 原帧图身体偏右，装饰按身体而不是透明画布居中；呼吸帧同步上移两像素。 */
.winter-peer.crab{left:calc(75% - 67.5px)}.crab .winter-hat{left:33px;top:3px}.crab .winter-scarf{left:33px;width:23px}
.winter-hat,.winter-scarf{animation:winter-accessory 3s step-end infinite}.walk .winter-hat,.walk .winter-scarf{animation-name:winter-accessory-walk}.happy .winter-hat,.happy .winter-scarf{animation-name:winter-accessory-happy}
@keyframes winter-accessory{0%,40%,100%{transform:translateY(0)}20%{transform:translateY(-2px)}}
@keyframes winter-accessory-walk{0%,50%,100%{transform:translateY(0)}25%,75%{transform:translateY(-2px)}}
@keyframes winter-accessory-happy{0%,40%,80%,100%{transform:translateY(0)}20%,60%{transform:translateY(-2px)}}
.helping{animation:snow-help 1.05s ease-in-out;}.winter-user.running{animation:snow-user-run .65s ease-in-out;}.hop{animation:winter-hop .7s ease-in-out;}.hit{animation:winter-hit .35s ease-in-out;}
.snow-shot,.rolling-ball{position:absolute;width:9px;height:9px;top:76px;border-radius:50%;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfE0);border:0;pointer-events:none;box-shadow:0 1px 2px #6980a333;}
.snow-shot.peer{left:75%;--dx:-50cqw;}.snow-shot.user{left:25%;--dx:50cqw;}.snow-shot{animation:snow-toss 1.05s ease-out both;}
.snowman{position:absolute;left:calc(50% - 36px);bottom:calc(var(--middle-ground) - 5.625px);width:72px;height:92.25px;pointer-events:none;}.snowman svg{width:100%;height:100%;}.finished .snowman{animation:winter-hop .7s ease-in-out;}
.loose-snowball{position:absolute;z-index:4;padding:0;border:0;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfe0);box-shadow:0 1px 2px #6e87aa26;touch-action:none;cursor:grab}.loose-snowball:focus-visible{outline:2px solid var(--shell-orange)}.snow-stack-target{position:absolute;bottom:8px;left:calc(50% - 22px);width:44px;height:8px;border:1px dashed #8da8b4;border-radius:50%;pointer-events:none;}
.rolling-ball{width:17px;height:17px;top:auto;bottom:20px;animation:snow-roll .65s ease-out both;}.rolling-ball.user{left:25%;--dx:25cqw;}.rolling-ball.peer{left:75%;--dx:-25cqw;}
.winter-user:focus-visible,.winter-close:focus-visible{outline:2px solid var(--shell-orange);outline-offset:2px;border-radius:10px;}
@keyframes winter-pet-frames{to{background-position:var(--sheet) 0}}@keyframes snow-toss{0%{transform:translate(0,0) scale(.6);opacity:0}10%{opacity:1}50%{transform:translate(calc(var(--dx)*.5),-30px)}85%{transform:translate(var(--dx),7px);opacity:1}100%{transform:translate(var(--dx),7px) scale(1.5);opacity:0}}
@keyframes snow-roll{from{transform:translateX(0) rotate(0)}to{transform:translateX(var(--dx)) rotate(240deg)}}@keyframes snow-help{20%{transform:translate(-4cqw,-2px)}40%,60%{transform:translate(-9cqw,0)}80%{transform:translate(-4cqw,-2px)}}@keyframes snow-user-run{20%{transform:translate(4cqw,-2px)}50%{transform:translate(10cqw,0)}80%{transform:translate(4cqw,-2px)}}@keyframes winter-hop{50%{transform:translateY(-5px)}}@keyframes winter-hit{40%{transform:rotate(-9deg)}80%{transform:rotate(6deg)}}

@media(prefers-reduced-motion:reduce){.winter-playground *{animation:none!important;}}

.winter-peer{pointer-events:none}.snowman.movable-snowman{padding:0;border:0;background:none;pointer-events:none;transform:translateX(-50%);touch-action:none;cursor:grab;z-index:4;transition:none;animation:none}.snowman.movable-snowman :deep(svg){pointer-events:visiblePainted}.snowman.movable-snowman:focus-visible{outline:2px solid var(--shell-orange);border-radius:10px}.falling-snowball{position:absolute;z-index:5;border-radius:50%;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfe0);transform:translateX(-50%);pointer-events:none;animation:fall-snow-ball .34s ease-in both}@keyframes fall-snow-ball{to{transform:translate(-50%,var(--drop));opacity:.5}}
.snow-burst{position:absolute;z-index:5;width:4px;height:4px;border-radius:50%;background:#f6f9ff;box-shadow:-9px -4px #e7eefb,7px -10px #fff,12px -1px #dde8f7,-4px -12px #fff;pointer-events:none;animation:snow-scatter .7s ease-out both}@keyframes snow-scatter{to{transform:translateY(18px) scale(2);opacity:0}}
</style>
