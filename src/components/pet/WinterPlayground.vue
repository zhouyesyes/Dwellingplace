<script setup>
import { ref,computed,watch,onBeforeUnmount,useId } from 'vue';
import { CRAB } from '../../store/index.js';
import { PET_FRAMES } from '../../lib/petFrames.js';
import { CRAB_FRAMES, CRAB_VER } from '../../lib/crabFrames.js';
import { createSnowReplyGate } from '../../lib/winterPlay.mjs';
import PetDock from './PetDock.vue';
import SnowFigure from './SnowFigure.vue';
import playerSnow from '../../assets/winter/player-snow.svg';
const props=defineProps({work:String,threadId:String,ready:Boolean,busy:Boolean,messages:{type:Array,default:()=>[]},kind:{type:String,default:'octopus'}});
const groundId=useId().replace(/:/g,'')+'ground';
const flakes=Array.from({length:10},(_,i)=>({left:(i*37)%100,size:3+i%3*2,delay:-i*1.7,duration:8+i%4*2}));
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
 const id=++serial;shots.value.push({id,from});if(from==='peer')pose.value='walk';else hop.value=true;
 later(()=>{hit.value=from==='peer'?'user':'peer';},motion.matches?0:820);
 later(()=>{shots.value=shots.value.filter(s=>s.id!==id);pose.value='idle';hop.value=false;hit.value=null},1050);return true;
}
function rollBall(from='user'){
 if(mode.value!=='build'||placed.value>=3||rolling.value||drag)return;
 rolling.value=from;if(from==='peer')pose.value='walk';
 later(()=>{if(mode.value!=='build')return;placed.value=Math.min(3,placed.value+1);rolling.value=null;pose.value=placed.value===3?'happy':'idle';if(placed.value===3){hop.value=true;later(()=>{hop.value=false;pose.value='idle'},1000)}},motion.matches?0:650);
}
function interact(){
 if(Date.now()<skipClickUntil||Date.now()-lastAction<650)return;lastAction=Date.now();
 if(mode.value==='fight')throwBall();
 else if(placed.value<3)rollBall();else{hop.value=true;pose.value='happy';later(()=>{hop.value=false;pose.value='idle'},800);}
}
function begin(cue){
 const same=mode.value===cue.mode;
 const count=same?placed.value:0;
 clean();placed.value=count;peer.value=cue.who===CRAB?'crab':props.kind;mode.value=cue.mode;
 if(document.hidden)return;
 const actors=cue.mode==='build'?Array.from({length:3-count},(_,i)=>cue.actor==='both'?(i%2?'peer':'user'):(cue.actor||'peer')):cue.actor==='both'?['user','peer']:[cue.actor||'peer'];
 actors.forEach((actor,i)=>later(()=>cue.mode==='fight'?throwBall(actor):rollBall(actor),motion.matches?i*30:300+i*1300));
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
  <div class="winter-fall" aria-hidden="true"><i v-for="(f,i) in flakes" :key="i" :style="{left:f.left+'%',width:f.size+'px',height:f.size+'px',animationDelay:f.delay+'s',animationDuration:f.duration+'s'}"/></div>
  <svg class="snow-bank" viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient :id="groundId" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".48" stop-color="#f0f5ff"/><stop offset="1" stop-color="#b9cbe6"/></linearGradient></defs><path :fill="'url(#'+groundId+')'" d="M0 11Q28 5 60 8H340Q372 5 400 11V30H0Z"/><path d="M0 12Q28 6 60 9H340Q372 6 400 12" fill="none" stroke="#fff" stroke-opacity=".8"/></svg>
  <span v-for="side in ['left','right']" :key="side" class="snow-edge-grains" :class="side" aria-hidden="true"><i/><i/><i/></span>
  <i class="ground-contact user-contact" aria-hidden="true"/><i class="ground-contact peer-contact" aria-hidden="true"/>

  <button class="winter-user" :class="{hop,running:rolling==='user',hit:hit==='user'}" :aria-label="mode==='fight'?'扔一个雪球':'一起滚雪球'" title="轻点你的小雪团" @click="interact"><img :src="playerSnow" alt="红围巾小雪团" draggable="false"></button>
  <span class="winter-peer" :class="[peer,pose,{hit:hit==='peer',helping:pose==='walk'}]" :aria-label="peer==='crab'?'小螃蟹':'小章鱼'"><PetDock v-if="pose==='idle'" :key="peer" :kind="peer" :work="work" :roam="false" :scale="3"/><span v-else class="winter-costume"><span class="winter-peer-art" :style="art"/><svg class="winter-hat" viewBox="0 0 24 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="#b94f46" d="M6 1h8v2h4v3h3v6H3V7h3z"/><path fill="#eee7d4" d="M2 11h20v4H2zM3 4h4v4H3z"/></svg><i class="winter-scarf"/></span></span>
  <template v-if="mode==='fight'"><i v-for="shot in shots" :key="shot.id" class="snow-shot" :class="shot.from" aria-hidden="true"/></template>
  <template v-else>
   <span class="snowman" aria-hidden="true"><SnowFigure :balls="placed"/></span>
   <button v-if="placed<3" class="snow-pile" aria-label="把雪球拖到中间，也可点一下滚雪球" @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="endDrag" @pointercancel="endDrag" @lostpointercapture="endDrag" @click="interact"><i/><i/><i/></button>
   <i v-if="rolling" class="rolling-ball" :class="rolling" aria-hidden="true"/>
  </template>
 </section>
</template>
<style scoped>
.winter-playground{position:relative;container-type:inline-size;height:132px;flex:none;margin:0 0 6px;border-radius:18px 18px 12px 12px;overflow:visible;background:linear-gradient(180deg,transparent 24%,#e4edfc40);}
/* 角色透明画布的留白单独扣除，脚底统一在距底部20px的雪面内。 */
.winter-playground::before,.winter-playground::after{content:'';position:absolute;z-index:1;bottom:-34px;width:6px;height:56px;pointer-events:none;background:linear-gradient(90deg,#b9cbe6,#f0f5ff 55%,#fff);mask-image:linear-gradient(#000 45%,transparent);border-radius:0 0 12px 12px}.winter-playground::before{left:-10px}.winter-playground::after{right:-10px;transform:scaleX(-1)}
.snow-edge-grains{position:absolute;z-index:1;bottom:-42px;width:7px;height:66px;overflow:hidden;pointer-events:none}.snow-edge-grains.left{left:-8px}.snow-edge-grains.right{right:-8px}.snow-edge-grains i{position:absolute;top:0;width:4px;height:5px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#dce8fc 65%,transparent);animation:snow-edge-slip 4.8s linear infinite}.snow-edge-grains i:nth-child(2){animation-delay:-1.6s;left:2px}.snow-edge-grains i:nth-child(3){animation-delay:-3.2s;width:3px}.snow-edge-grains.right i{animation-duration:5.4s}@keyframes snow-edge-slip{0%{transform:translateY(-6px);opacity:0}15%,55%{opacity:.85}100%{transform:translateY(66px);opacity:0}}
.ground-contact{position:absolute;bottom:18px;width:34px;height:4px;border-radius:50%;background:radial-gradient(ellipse,#6d87ac40,transparent 70%);pointer-events:none}.user-contact{left:calc(25% - 17px)}.peer-contact{left:calc(75% - 17px);width:42px}
.winter-fall{position:absolute;inset:0;overflow:hidden;border-radius:18px;pointer-events:none}.winter-fall i{position:absolute;top:-10px;border-radius:50%;background:radial-gradient(circle,#fffdf2 0%,#fff5dbb8 32%,#ffd68538 62%,#ffcc7300 100%);animation:winter-fall linear infinite}
@keyframes winter-fall{to{transform:translate(15px,150px)}}
.winter-close{position:absolute;right:3px;top:0;z-index:5;width:28px;height:26px;border:0;background:none;color:var(--shell-muted);font:20px var(--font);cursor:pointer;}
.snow-bank{position:absolute;bottom:0;left:-10px;width:calc(100% + 20px);height:30px;border-radius:0 0 12px 12px;pointer-events:none;}
.winter-user{position:absolute;bottom:16px;left:calc(25% - 24px);width:48px;height:56px;padding:0;background:none;border:0;cursor:pointer;touch-action:manipulation;}.winter-user img{display:block;width:100%;height:100%;image-rendering:pixelated;}
.winter-peer{position:absolute;bottom:8px;left:calc(75% - 63px);width:96px;height:60px;pointer-events:none;}.winter-costume{position:absolute;inset:0 auto auto 0;width:64px;height:40px;transform:scale(1.5);transform-origin:top left}.winter-peer :deep(.pet-dock){right:0!important;bottom:0!important;transform:none!important}.winter-peer-art{display:block;width:64px;height:40px;image-rendering:pixelated;background-repeat:no-repeat;animation:winter-pet-frames 3s steps(var(--frames)) infinite;}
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
.snowman{position:absolute;left:calc(50% - 36px);bottom:14.375px;width:72px;height:92.25px;pointer-events:none;}.snowman svg{width:100%;height:100%;}.finished .snowman{animation:winter-hop .7s ease-in-out;}
.snow-pile{position:absolute;left:calc(37% - 10px);bottom:20px;width:36px;height:29px;padding:0;border:0;background:none;cursor:grab;touch-action:none;z-index:4;}.snow-pile i{position:absolute;bottom:0;left:0;width:15px;height:15px;border-radius:50%;border:0;background:radial-gradient(circle at 38% 36%,#fff,#f0f5ff 55%,#adbfE0);}.snow-pile i:nth-child(2){left:13px;width:12px;height:12px;}.snow-pile i:nth-child(3){left:7px;bottom:12px;width:10px;height:10px;}
.rolling-ball{width:17px;height:17px;top:auto;bottom:20px;animation:snow-roll .65s ease-out both;}.rolling-ball.user{left:25%;--dx:25cqw;}.rolling-ball.peer{left:75%;--dx:-25cqw;}
.winter-user:focus-visible,.snow-pile:focus-visible,.winter-close:focus-visible{outline:2px solid var(--shell-orange);outline-offset:2px;border-radius:10px;}
@keyframes winter-pet-frames{to{background-position:var(--sheet) 0}}@keyframes snow-toss{0%{transform:translate(0,0) scale(.6);opacity:0}10%{opacity:1}50%{transform:translate(calc(var(--dx)*.5),-30px)}85%{transform:translate(var(--dx),7px);opacity:1}100%{transform:translate(var(--dx),7px) scale(1.5);opacity:0}}
@keyframes snow-roll{from{transform:translateX(0) rotate(0)}to{transform:translateX(var(--dx)) rotate(240deg)}}@keyframes snow-help{20%{transform:translate(-4cqw,-2px)}40%,60%{transform:translate(-9cqw,0)}80%{transform:translate(-4cqw,-2px)}}@keyframes snow-user-run{20%{transform:translate(4cqw,-2px)}50%{transform:translate(10cqw,0)}80%{transform:translate(4cqw,-2px)}}@keyframes winter-hop{50%{transform:translateY(-5px)}}@keyframes winter-hit{40%{transform:rotate(-9deg)}80%{transform:rotate(6deg)}}
:root[data-theme='dark'] .winter-playground{background:linear-gradient(180deg,transparent 38%,#71958b24);}
@media(prefers-reduced-motion:reduce){.snow-edge-grains{display:none}.winter-playground *{animation:none!important;}}
</style>
