<script setup>
import { ref,computed,watch,onBeforeUnmount } from 'vue';
import { CRAB } from '../../store/index.js';
import { PET_FRAMES } from '../../lib/petFrames.js';
import { CRAB_FRAMES, CRAB_VER } from '../../lib/crabFrames.js';
import { createSnowReplyGate } from '../../lib/winterPlay.mjs';
import playerSnow from '../../assets/winter/player-snow.svg';
const props=defineProps({threadId:String,ready:Boolean,busy:Boolean,messages:{type:Array,default:()=>[]},kind:{type:String,default:'octopus'}});
const emit=defineEmits(['active']);
const gate=createSnowReplyGate(),mode=ref(null),peer=ref('octopus'),pose=ref('idle'),placed=ref(0),shots=ref([]),rolling=ref(null),hop=ref(false),hit=ref(null);
const stage=ref(null),motion=matchMedia('(prefers-reduced-motion: reduce)');
let timers=new Set(),serial=0,drag=null,skipClickUntil=0,lastAction=0;
function later(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn()},ms);timers.add(timer);return timer;}
function clean(){lastAction=0;for(const t of timers)clearTimeout(t);timers.clear();shots.value=[];rolling.value=null;pose.value='idle';hop.value=false;hit.value=null;drag=null;}
function close(){clean();mode.value=null;}
watch(mode,value=>emit('active',!!value));
const art=computed(()=>{const crab=peer.value==='crab',f=(crab?CRAB_FRAMES:PET_FRAMES)[pose.value]||PET_FRAMES.idle,n=f.durs.length;return{backgroundImage:`url(${import.meta.env.BASE_URL}pet/${crab?'crab/':''}${pose.value}.png${crab?'?v='+CRAB_VER:''})`,backgroundSize:`${64*n}px 40px`,'--frames':n,'--sheet':-64*n+'px'};});
function throwBall(from='user'){
 if(mode.value!=='fight'||shots.value.length>=3)return false;
 const id=++serial;shots.value.push({id,from});if(from==='peer')pose.value='happy';else hop.value=true;
 later(()=>{hit.value=from==='peer'?'user':'peer';},motion.matches?0:620);
 later(()=>{shots.value=shots.value.filter(s=>s.id!==id);pose.value='idle';hop.value=false;hit.value=null},1050);return true;
}
function rollBall(from='user'){
 if(mode.value!=='build'||placed.value>=3||rolling.value||drag)return;
 rolling.value=from;pose.value='walk';
 later(()=>{if(mode.value!=='build')return;placed.value=Math.min(3,placed.value+1);rolling.value=null;pose.value=placed.value===3?'happy':'idle';if(placed.value===3){hop.value=true;later(()=>{hop.value=false;pose.value='idle'},1000)}},motion.matches?0:650);
}
function interact(){
 if(Date.now()<skipClickUntil||Date.now()-lastAction<650)return;lastAction=Date.now();
 if(mode.value==='fight'){if(throwBall())later(()=>throwBall('peer'),1300);}
 else if(placed.value<3)rollBall();else{hop.value=true;pose.value='happy';later(()=>{hop.value=false;pose.value='idle'},800);}
}
function begin(cue){
 clean();placed.value=0;peer.value=cue.who===CRAB?'crab':props.kind;mode.value=cue.mode;
 if(motion.matches||document.hidden)return;
 if(cue.mode==='fight'){later(()=>throwBall('peer'),800);later(()=>throwBall('user'),2200);later(()=>throwBall('peer'),3600);}
 else{later(()=>rollBall('peer'),900);later(()=>rollBall('user'),2600);later(()=>rollBall('peer'),4300);}
}
watch(()=>[props.threadId,props.ready,props.busy,props.messages.at(-1)?.id,props.messages.at(-1)?.pending,props.messages.at(-1)?.streaming,props.messages.at(-1)?.error],()=>{
 const cue=gate.observe({threadId:props.threadId,ready:props.ready,busy:props.busy,messages:props.messages});if(cue)begin(cue);
},{immediate:true});
watch(()=>props.threadId,close);
function startDrag(e){if(mode.value!=='build'||placed.value>=3||rolling.value||e.isPrimary===false||(e.button!=null&&e.button!==0))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,el:e.currentTarget,moved:false};drag.el.setPointerCapture(e.pointerId);}
function moveDrag(e){if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)<5)return;drag.moved=true;e.preventDefault();drag.el.style.transform=`translate(${dx}px,${dy}px)`;}
function endDrag(e){if(!drag||e.pointerId!==drag.id)return;const old=drag;drag=null;old.el.style.removeProperty('transform');if(old.el.hasPointerCapture(e.pointerId))old.el.releasePointerCapture(e.pointerId);if(old.moved){skipClickUntil=Date.now()+350;const r=stage.value.getBoundingClientRect();if(e.type==='pointerup'&&Math.abs(e.clientX-(r.x+r.width/2))<42&&e.clientY>r.y&&e.clientY<r.bottom)rollBall();}}
const suspend=()=>{if(document.hidden){for(const t of timers)clearTimeout(t);timers.clear();shots.value=[];rolling.value=null;pose.value='idle';hop.value=false;hit.value=null;}};
document.addEventListener('visibilitychange',suspend);
onBeforeUnmount(()=>{clean();document.removeEventListener('visibilitychange',suspend);emit('active',false)});
</script>
<template>
 <section v-if="mode" ref="stage" class="winter-playground" :class="[mode,{finished:placed===3}]" :data-winter-mode="mode" :data-snowman-balls="placed" :aria-label="mode==='fight'?'雪地打雪仗':'一起堆雪人'">
  <button class="winter-close" aria-label="收起雪地互动" @click="close">×</button>
  <svg class="snow-bank" viewBox="0 0 400 22" preserveAspectRatio="none" aria-hidden="true"><path d="M0 13Q20 7 40 11T92 10T140 13T195 9T250 12T310 8T365 10T400 11V22H0Z"/></svg>
  <button class="winter-user" :class="{hop,hit:hit==='user'}" :aria-label="mode==='fight'?'扔一个雪球':'一起滚雪球'" title="轻点你的小雪团" @click="interact"><img :src="playerSnow" alt="红围巾小雪团" draggable="false"></button>
  <span class="winter-peer" :class="[peer,pose,{hit:hit==='peer',helping:pose==='walk'}]" :aria-label="peer==='crab'?'小螃蟹':'小章鱼'"><span class="winter-peer-art" :style="art"/><svg class="winter-hat" viewBox="0 0 24 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="#b94f46" d="M6 1h8v2h4v3h3v6H3V7h3z"/><path fill="#eee7d4" d="M2 11h20v4H2zM3 4h4v4H3z"/></svg><i class="winter-scarf"/></span>
  <template v-if="mode==='fight'"><i v-for="shot in shots" :key="shot.id" class="snow-shot" :class="shot.from" aria-hidden="true"/></template>
  <template v-else>
   <span class="snowman" aria-hidden="true"><svg viewBox="0 0 48 70"><g fill="#fff8e9" stroke="#91aaa3" stroke-width="1.1"><ellipse v-if="placed>=1" cx="24" cy="53" rx="16" ry="14"/><ellipse v-if="placed>=2" cx="24" cy="35" rx="12" ry="11"/><circle v-if="placed>=3" cx="24" cy="18" r="9"/></g><g v-if="placed>=3"><path d="M13 26h22v5H13zM29 30h5v11h-5" fill="#b95049"/><circle cx="21" cy="16" r="1.2" fill="#354a41"/><circle cx="27" cy="16" r="1.2" fill="#354a41"/><path d="m24 19 9 2-9 2z" fill="#d68e4f"/><path d="M18 8h12V3H18zM14 8h20v3H14z" fill="#436551"/><circle cx="24" cy="37" r="1.3" fill="#436551"/><circle cx="24" cy="45" r="1.3" fill="#436551"/></g></svg></span>
   <button v-if="placed<3" class="snow-pile" aria-label="把雪球拖到中间，也可点一下滚雪球" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag" @click="interact"><i/><i/><i/></button>
   <i v-if="rolling" class="rolling-ball" :class="rolling" aria-hidden="true"/>
  </template>
 </section>
</template>
<style scoped>
.winter-playground{position:relative;container-type:inline-size;height:106px;flex:none;margin:0 0 6px;border-radius:18px 18px 12px 12px;overflow:hidden;background:linear-gradient(180deg,transparent 38%,#dcebe34d);}
.winter-close{position:absolute;right:3px;top:0;z-index:5;width:28px;height:26px;border:0;background:none;color:var(--shell-muted);font:20px var(--font);cursor:pointer;}
.snow-bank{position:absolute;bottom:0;left:0;width:100%;height:18px;fill:#e0ece6;pointer-events:none;}
.winter-user{position:absolute;bottom:6px;left:calc(25% - 24px);width:48px;height:56px;padding:0;background:none;border:0;cursor:pointer;touch-action:manipulation;}.winter-user img{display:block;width:100%;height:100%;image-rendering:pixelated;}
.winter-peer{position:absolute;bottom:2px;left:calc(75% - 42px);width:64px;height:40px;pointer-events:none;}.winter-peer-art{display:block;width:64px;height:40px;image-rendering:pixelated;background-repeat:no-repeat;animation:winter-pet-frames 3s steps(var(--frames)) infinite;}
.winter-hat{position:absolute;top:-1px;left:30px;width:24px;height:16px;image-rendering:pixelated;}.winter-scarf{position:absolute;top:26px;left:29px;width:26px;height:4px;background:#b95049;}.winter-scarf::after{content:'';position:absolute;right:2px;top:2px;width:5px;height:8px;background:#b95049;}
/* 原帧图身体偏右，装饰按身体而不是透明画布居中；呼吸帧同步上移两像素。 */
.winter-peer.crab{left:calc(75% - 45px)}.crab .winter-hat{left:33px;top:3px}.crab .winter-scarf{left:33px;width:23px}
.winter-hat,.winter-scarf{animation:winter-accessory 3s step-end infinite}.walk .winter-hat,.walk .winter-scarf{animation-name:winter-accessory-walk}.happy .winter-hat,.happy .winter-scarf{animation-name:winter-accessory-happy}
@keyframes winter-accessory{0%,40%,100%{transform:translateY(0)}20%{transform:translateY(-2px)}}
@keyframes winter-accessory-walk{0%,50%,100%{transform:translateY(0)}25%,75%{transform:translateY(-2px)}}
@keyframes winter-accessory-happy{0%,40%,80%,100%{transform:translateY(0)}20%,60%{transform:translateY(-2px)}}
.helping{animation:snow-help .65s ease-in-out;}.hop{animation:winter-hop .7s ease-in-out;}.hit{animation:winter-hit .35s ease-in-out;}
.snow-shot,.rolling-ball{position:absolute;width:9px;height:9px;top:44px;border-radius:50%;background:#fffbed;border:1px solid #8da9a3;pointer-events:none;box-shadow:0 1px 2px #29483c22;}
.snow-shot.peer{left:75%;--dx:-50cqw;}.snow-shot.user{left:25%;--dx:50cqw;}.snow-shot{animation:snow-toss .9s ease-out both;}
.snowman{position:absolute;left:calc(50% - 25px);bottom:6px;width:50px;height:73px;pointer-events:none;}.snowman svg{width:100%;height:100%;}.finished .snowman{animation:winter-hop .7s ease-in-out;}
.snow-pile{position:absolute;left:calc(37% - 10px);bottom:5px;width:36px;height:29px;padding:0;border:0;background:none;cursor:grab;touch-action:none;z-index:4;}.snow-pile i{position:absolute;bottom:0;left:0;width:15px;height:15px;border-radius:50%;border:1px solid #9eb4ab;background:#fff8e9;}.snow-pile i:nth-child(2){left:13px;width:12px;height:12px;}.snow-pile i:nth-child(3){left:7px;bottom:12px;width:10px;height:10px;}
.rolling-ball{width:17px;height:17px;top:auto;bottom:13px;animation:snow-roll .65s ease-out both;}.rolling-ball.user{left:25%;--dx:25cqw;}.rolling-ball.peer{left:75%;--dx:-25cqw;}
.winter-user:focus-visible,.snow-pile:focus-visible,.winter-close:focus-visible{outline:2px solid var(--shell-orange);outline-offset:2px;border-radius:10px;}
@keyframes winter-pet-frames{to{background-position:var(--sheet) 0}}@keyframes snow-toss{0%{transform:translate(0,0) scale(.6);opacity:0}10%{opacity:1}50%{transform:translate(calc(var(--dx)*.5),-30px)}85%{transform:translate(var(--dx),7px);opacity:1}100%{transform:translate(var(--dx),7px) scale(1.5);opacity:0}}
@keyframes snow-roll{from{transform:translateX(0) rotate(0)}to{transform:translateX(var(--dx)) rotate(240deg)}}@keyframes snow-help{50%{transform:translateX(-12px) rotate(-5deg)}}@keyframes winter-hop{50%{transform:translateY(-5px)}}@keyframes winter-hit{40%{transform:rotate(-9deg)}80%{transform:rotate(6deg)}}
:root[data-theme='dark'] .winter-playground{background:linear-gradient(180deg,transparent 38%,#71958b24);}:root[data-theme='dark'] .snow-bank{fill:#bdcfc8;}
@media(prefers-reduced-motion:reduce){.winter-playground *{animation:none!important;}}
</style>
