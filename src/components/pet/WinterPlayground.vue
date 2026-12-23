<script setup>
import { ref,computed,watch,onBeforeUnmount } from 'vue';
import { CRAB,uid } from '../../store/index.js';
import { PET_FRAMES } from '../../lib/petFrames.js';
import { CRAB_FRAMES, CRAB_VER } from '../../lib/crabFrames.js';
import { createSnowReplyGate } from '../../lib/winterPlay.mjs';
import {snowPlayState,addSnowBall,stackSnowBall} from '../../lib/snowPlayState.mjs';
import { SNOW_SURFACE_BOTTOM } from '../../lib/snowSurface.mjs';
import SnowSurface from './SnowSurface.vue';
import PetDock from './PetDock.vue';
import SnowFigure from './SnowFigure.vue';
import playerSnow from '../../assets/winter/player-snow.svg';
const props=defineProps({state:Object,work:String,threadId:String,ready:Boolean,busy:Boolean,messages:{type:Array,default:()=>[]},kind:{type:String,default:'octopus'}});
const snowSurface=ref(null),ground=ref({user:14,middle:14,peer:14});
const groundStyle=computed(()=>({'--user-ground':SNOW_SURFACE_BOTTOM+ground.value.user+'px','--middle-ground':SNOW_SURFACE_BOTTOM+ground.value.middle+'px','--peer-ground':SNOW_SURFACE_BOTTOM+ground.value.peer+'px'}));
const emit=defineEmits(['active','state','request-throw','assembled']);
const gate=createSnowReplyGate(),mode=ref('idle'),peer=ref(props.kind),pose=ref('idle'),shots=ref([]),rolling=ref(null),hop=ref(false),hit=ref(null);
const physical=computed(()=>snowPlayState(props.state)),placed=computed(()=>physical.value.stack.length);
function savePhysical(value){emit('state',snowPlayState(value));}
function newBall(ball){savePhysical(addSnowBall(physical.value,{...ball,id:uid()}));}
function addToStack(id){const before=placed.value,next=stackSnowBall(physical.value,id);savePhysical(next);if(before<3&&next.stack.length===3)emit('assembled');}
function looseStyle(ball){return {left:ball.x*100+'%',bottom:SNOW_SURFACE_BOTTOM+(snowSurface.value?.heightAt(ball.x)||0)+'px',width:ball.size+'px',height:ball.size+'px'};}
const stage=ref(null),motion=matchMedia('(prefers-reduced-motion: reduce)');
let cueQueue=[],playing=false;
let timers=new Set(),serial=0,drag=null,lastAction=0;
function later(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn()},ms);timers.add(timer);return timer;}
function clean(resetQueue=true){if(resetQueue){cueQueue=[];playing=false;}lastAction=0;for(const t of timers)clearTimeout(t);timers.clear();shots.value=[];rolling.value=null;pose.value='idle';hop.value=false;hit.value=null;drag=null;}
function close(){clean();mode.value='idle';peer.value=props.kind;}
watch(mode,value=>emit('active',!!value),{immediate:true});
watch(()=>props.kind,value=>{if(mode.value==='idle')peer.value=value});
const art=computed(()=>{const crab=peer.value==='crab',f=(crab?CRAB_FRAMES:PET_FRAMES)[pose.value]||PET_FRAMES.idle,n=f.durs.length;return{backgroundImage:`url(${import.meta.env.BASE_URL}pet/${crab?'crab/':''}${pose.value}.png${crab?'?v='+CRAB_VER:''})`,backgroundSize:`${64*n}px 40px`,'--frames':n,'--sheet':-64*n+'px'};});
function throwBall(from='user',consumeBall=true){
 if(mode.value!=='fight'||shots.value.length>=3)return false;
 if(from==='user'&&consumeBall&&physical.value.balls.length)savePhysical({...physical.value,balls:physical.value.balls.slice(1)});else snowSurface.value?.collect(from==='peer'?.75:.25,2);
 const id=++serial;shots.value.push({id,from});if(from==='peer')pose.value='walk';else hop.value=true;
 later(()=>{hit.value=from==='peer'?'user':'peer';},motion.matches?0:820);
 later(()=>{shots.value=shots.value.filter(s=>s.id!==id);pose.value='idle';hop.value=false;hit.value=null},1050);return true;
}
function rollBall(from='user'){
 if(mode.value!=='build'||placed.value>=3||rolling.value||drag)return;
 snowSurface.value?.collect(from==='peer'?.75:.25,4);rolling.value=from;if(from==='peer')pose.value='walk';
 later(()=>{if(mode.value!=='build')return;const ball={id:uid(),x:from==='peer'?.75:.25,size:28-placed.value*5};savePhysical({...physical.value,stack:[...physical.value.stack,ball]});rolling.value=null;pose.value=placed.value===3?'happy':'idle';later(()=>{pose.value='idle'},800);},motion.matches?0:650);
}
function interact(){
 if(Date.now()-lastAction<650)return;lastAction=Date.now();emit('request-throw');
}
function begin(cue){cueQueue.push(cue);nextCue();}
function nextCue(){if(playing)return;const cue=cueQueue.shift();if(cue)playCue(cue);}
function playCue(cue){
 const same=mode.value===cue.mode;
 const count=same?placed.value:0;
 clean(false);playing=true;peer.value=cue.who===CRAB?'crab':props.kind;mode.value=cue.mode;
 if(cue.action==='catch'){pose.value='happy';hit.value='peer';later(()=>{pose.value='idle';hit.value=null;playing=false;nextCue()},900);return;}
 if(document.hidden){playing=false;cueQueue=[];return;}
 const actors=cue.mode==='build'?Array.from({length:3-count},(_,i)=>cue.actor==='both'?(i%2?'peer':'user'):(cue.actor||'peer')):cue.actor==='both'?['user','peer']:[cue.actor||'peer'];
 actors.forEach((actor,i)=>later(()=>cue.mode==='fight'?throwBall(actor,cue.consumeBall!==false):rollBall(actor),motion.matches?i*30:300+i*1300));
 later(()=>{playing=false;nextCue()},motion.matches?actors.length*30+80:300+Math.max(0,actors.length-1)*1300+1500);
}

watch(()=>[props.threadId,props.ready,props.busy,props.messages.at(-1)?.id,props.messages.at(-1)?.pending,props.messages.at(-1)?.streaming,props.messages.at(-1)?.error],()=>{
 const cue=gate.observe({threadId:props.threadId,ready:props.ready,busy:props.busy,messages:props.messages});if(cue)begin(cue);
},{immediate:true});
watch(()=>props.threadId,close);
function startBallDrag(e,ball){if(e.isPrimary===false||(e.button!=null&&e.button!==0))return;e.preventDefault();e.stopPropagation();drag={id:e.pointerId,ball,x:e.clientX,y:e.clientY,el:e.currentTarget};drag.el.setPointerCapture(e.pointerId);}
function moveBallDrag(e){if(!drag||drag.id!==e.pointerId)return;e.preventDefault();drag.el.style.transform=`translate(calc(-50% + ${e.clientX-drag.x}px),${e.clientY-drag.y}px)`;}
function endBallDrag(e){if(!drag||drag.id!==e.pointerId)return;const old=drag;drag=null;old.el.style.removeProperty('transform');if(old.el.hasPointerCapture(e.pointerId))old.el.releasePointerCapture(e.pointerId);if(e.type!=='pointerup')return;const r=stage.value.getBoundingClientRect();if(Math.abs(e.clientX-r.x-r.width/2)<35&&e.clientY>=r.y+16&&e.clientY<=r.bottom&&placed.value<3){addToStack(old.ball.id);}else{savePhysical({...physical.value,balls:physical.value.balls.map(b=>b.id===old.ball.id?{...b,x:Math.max(.06,Math.min(.94,(e.clientX-r.x)/r.width))}:b)});}}

const suspend=()=>{if(document.hidden){playing=false;cueQueue=[];for(const t of timers)clearTimeout(t);timers.clear();shots.value=[];rolling.value=null;pose.value='idle';hop.value=false;hit.value=null;}};
document.addEventListener('visibilitychange',suspend);
onBeforeUnmount(()=>{clean();document.removeEventListener('visibilitychange',suspend);emit('active',false)});
</script>
<template>
 <section v-if="mode" ref="stage" class="winter-playground" :style="groundStyle" :class="[mode,{finished:placed===3}]" :data-winter-mode="mode" :data-snowman-balls="placed" :aria-label="mode==='idle'?'圣诞雪地':mode==='fight'?'雪地打雪仗':'一起堆雪人'">
  <button v-if="mode!=='idle'" class="winter-close" aria-label="结束当前雪地互动" @click="close">×</button>
  <SnowSurface ref="snowSurface" :can-roll="physical.balls.length<12" @surface="ground=$event" @rolled="newBall"/>
  <i class="ground-contact user-contact" aria-hidden="true"/><i class="ground-contact peer-contact" aria-hidden="true"/>

  <button class="winter-user" :class="{hop,running:rolling==='user',hit:hit==='user'}" aria-label="选择收雪球的人" title="轻点你的小雪团" @click="interact"><img :src="playerSnow" alt="红围巾小雪团" draggable="false"></button>
  <span class="winter-peer" :class="[peer,pose,{hit:hit==='peer',helping:pose==='walk'}]" :aria-label="peer==='crab'?'小螃蟹':'小章鱼'"><PetDock v-if="pose==='idle'" :key="peer" :kind="peer" :work="work" :roam="false" :scale="3"/><span v-else class="winter-costume"><span class="winter-peer-art" :style="art"/><svg class="winter-hat" viewBox="0 0 24 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="#b94f46" d="M6 1h8v2h4v3h3v6H3V7h3z"/><path fill="#eee7d4" d="M2 11h20v4H2zM3 4h4v4H3z"/></svg><i class="winter-scarf"/></span></span>
  <template v-if="mode==='fight'"><i v-for="shot in shots" :key="shot.id" class="snow-shot" :class="shot.from" aria-hidden="true"/></template>
  <span v-if="placed" class="snowman" aria-label="堆好的雪人"><SnowFigure :balls="placed"/></span>
  <span v-else-if="physical.balls.length" class="snow-stack-target" aria-hidden="true"/>
  <button v-for="(ball,i) in physical.balls" :key="ball.id" class="loose-snowball" :style="looseStyle(ball)" :aria-label="`雪球${i+1}，拖到中间堆雪人，回车可放上去`" @pointerdown="startBallDrag($event,ball)" @pointermove="moveBallDrag" @pointerup="endBallDrag" @pointercancel="endBallDrag" @lostpointercapture="endBallDrag" @keydown.enter.prevent="addToStack(ball.id)" @keydown.space.prevent="addToStack(ball.id)"/>
  <i v-if="rolling" class="rolling-ball" :class="rolling" aria-hidden="true"/>

 </section>
</template>
<style scoped>
.winter-playground{position:relative;container-type:inline-size;height:132px;flex:none;margin:0 0 6px;border-radius:18px 18px 12px 12px;overflow:visible;background:none;}
/* 角色透明画布的留白单独扣除，脚底统一在距底部20px的雪面内。 */
.ground-contact{position:absolute;bottom:calc(var(--user-ground) - 1px);width:34px;height:4px;border-radius:50%;background:radial-gradient(ellipse,#6d87ac40,transparent 70%);pointer-events:none}.user-contact{left:calc(25% - 17px)}.peer-contact{bottom:calc(var(--peer-ground) - 1px);left:calc(75% - 17px);width:42px}
.winter-close{position:absolute;right:3px;top:0;z-index:5;width:28px;height:26px;border:0;background:none;color:var(--shell-muted);font:20px var(--font);cursor:pointer;}
.winter-user{z-index:3;position:absolute;bottom:calc(var(--user-ground) - 4px);left:calc(25% - 24px);width:48px;height:56px;padding:0;background:none;border:0;cursor:pointer;touch-action:manipulation;}.winter-user img{display:block;width:100%;height:100%;image-rendering:pixelated;}
.winter-peer{z-index:3;position:absolute;bottom:calc(var(--peer-ground) - 12px);left:calc(75% - 63px);width:96px;height:60px;pointer-events:none;}.winter-costume{position:absolute;inset:0 auto auto 0;width:64px;height:40px;transform:scale(1.5);transform-origin:top left}.winter-peer :deep(.pet-dock){right:0!important;bottom:0!important;transform:none!important}.winter-peer-art{display:block;width:64px;height:40px;image-rendering:pixelated;background-repeat:no-repeat;animation:winter-pet-frames 3s steps(var(--frames)) infinite;}
.winter-hat{position:absolute;top:-1px;left:30px;width:24px;height:16px;image-rendering:pixelated;}.winter-scarf{position:absolute;top:26px;left:29px;width:26px;height:4px;background:#b95049;}.winter-scarf::after{content:'';position:absolute;right:2px;top:2px;width:5px;height:8px;background:#b95049;}
/* 原帧图身体偏右，装饰按身体而不是透明画布居中；呼吸帧同步上移两像素。 */
.winter-peer.crab{left:calc(75% - 67.5px)}.crab .winter-hat{left:33px;top:3px}.crab .winter-scarf{left:33px;width:23px}
.winter-hat,.winter-scarf{animation:winter-accessory 3s step-end infinite}.walk .winter-hat,.walk .winter-scarf{animation-name:winter-accessory-walk}.happy .winter-hat,.happy .winter-scarf{animation-name:winter-accessory-happy}
@keyframes winter-accessory{0%,40%,100%{transform:translateY(0)}20%{transform:translateY(-2px)}}
@keyframes winter-accessory-walk{0%,50%,100%{transform:translateY(0)}25%,75%{transform:translateY(-2px)}}
@keyframes winter-accessory-happy{0%,40%,80%,100%{transform:translateY(0)}20%,60%{transform:translateY(-2px)}}
.helping{animation:snow-help 1.05s ease-in-out;}.winter-user.running{animation:snow-user-run .65s ease-in-out;}.hop{animation:winter-hop .7s ease-in-out;}.winter-user.hop{animation:snow-user-run 1.05s ease-in-out;}.hit{animation:winter-hit .35s ease-in-out;}
.snow-shot,.rolling-ball{position:absolute;width:9px;height:9px;top:76px;border-radius:50%;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfE0);border:0;pointer-events:none;box-shadow:0 1px 2px #6980a333;}
.snow-shot.peer{left:75%;--dx:-50cqw;}.snow-shot.user{left:25%;--dx:50cqw;}.snow-shot{animation:snow-toss 1.05s ease-out both;}
.snowman{position:absolute;left:calc(50% - 36px);bottom:calc(var(--middle-ground) - 5.625px);width:72px;height:92.25px;pointer-events:none;}.snowman svg{width:100%;height:100%;}.finished .snowman{animation:winter-hop .7s ease-in-out;}
.loose-snowball{position:absolute;z-index:4;padding:0;border:0;transform:translateX(-50%);border-radius:50%;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfe0);box-shadow:0 1px 2px #6e87aa26;touch-action:none;cursor:grab}.loose-snowball:focus-visible{outline:2px solid var(--shell-orange)}.snow-stack-target{position:absolute;bottom:8px;left:calc(50% - 22px);width:44px;height:8px;border:1px dashed #8da8b4;border-radius:50%;pointer-events:none;}
.rolling-ball{width:17px;height:17px;top:auto;bottom:20px;animation:snow-roll .65s ease-out both;}.rolling-ball.user{left:25%;--dx:25cqw;}.rolling-ball.peer{left:75%;--dx:-25cqw;}
.winter-user:focus-visible,.winter-close:focus-visible{outline:2px solid var(--shell-orange);outline-offset:2px;border-radius:10px;}
@keyframes winter-pet-frames{to{background-position:var(--sheet) 0}}@keyframes snow-toss{0%{transform:translate(0,0) scale(.6);opacity:0}10%{opacity:1}50%{transform:translate(calc(var(--dx)*.5),-30px)}85%{transform:translate(var(--dx),7px);opacity:1}100%{transform:translate(var(--dx),7px) scale(1.5);opacity:0}}
@keyframes snow-roll{from{transform:translateX(0) rotate(0)}to{transform:translateX(var(--dx)) rotate(240deg)}}@keyframes snow-help{20%{transform:translate(-4cqw,-2px)}40%,60%{transform:translate(-9cqw,0)}80%{transform:translate(-4cqw,-2px)}}@keyframes snow-user-run{20%{transform:translate(4cqw,-2px)}50%{transform:translate(10cqw,0)}80%{transform:translate(4cqw,-2px)}}@keyframes winter-hop{50%{transform:translateY(-5px)}}@keyframes winter-hit{40%{transform:rotate(-9deg)}80%{transform:rotate(6deg)}}

@media(prefers-reduced-motion:reduce){.winter-playground *{animation:none!important;}}
</style>
