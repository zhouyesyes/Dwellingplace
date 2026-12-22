<script setup>
import {ref,computed,onMounted,onBeforeUnmount,useId} from 'vue';
import {createSnowSurface,SNOW_SURFACE_BOTTOM} from '../../lib/snowSurface.mjs';
const emit=defineEmits(['surface']);
const snow=createSnowSurface(),root=ref(null),version=ref(0),chips=ref([]),cursor=ref(.5),id=useId().replace(/:/g,'')+'snowpack';
const path=computed(()=>{void version.value;return snow.path()});
const edgeLoads=computed(()=>{void version.value;return {left:Math.min(1,snow.height(.04)/7),right:Math.min(1,snow.height(.96)/7)}});
const drapes={left:'M33 1C20 -1 6 6 1 20C-1 28 0 37 1 47C1 53 4 55 5 48C6 43 3.5 39 6 34C8 30 5 27 9 23C15 17 24 18 33 16Z',right:'M33 1C19 -1 6 7 1 21C-1 28 0 37 1 43C2 49 5 48 5 42C5 38 4 35 7 31C9 27 7 25 11 22C17 17 25 18 33 16Z'};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let pointer=null,frame=0,nextX=null,previous=0,timer=null,serial=0,chipTimers=new Set();
function update(){version.value++;emit('surface',{user:snow.height(.25),middle:snow.height(.5),peer:snow.height(.75)});}
function crumble(x){if(reduced.matches||chips.value.length>15)return;const n=++serial;chips.value.push({id:n,x});const t=setTimeout(()=>{chipTimers.delete(t);chips.value=chips.value.filter(c=>c.id!==n)},700);chipTimers.add(t);}
function cut(from,to=from,depth=20){if(snow.carve(from,to,depth)>.1){update();crumble(to);}}
function xAt(e){const r=root.value.getBoundingClientRect();return Math.max(0,Math.min(1,(e.clientX-r.x)/r.width));}
function flush(){frame=0;if(nextX==null)return;cut(previous,nextX);previous=nextX;nextX=null;}
function down(e){if(e.isPrimary===false||(e.button!=null&&e.button!==0))return;e.stopPropagation();e.preventDefault();pointer={id:e.pointerId,el:e.currentTarget};previous=xAt(e);cursor.value=previous;cut(previous);pointer.el.setPointerCapture(e.pointerId);}
function move(e){if(pointer?.id!==e.pointerId)return;e.stopPropagation();e.preventDefault();nextX=xAt(e);cursor.value=nextX;if(!frame)frame=requestAnimationFrame(flush);}
function end(e){if(pointer?.id!==e.pointerId)return;if(frame)cancelAnimationFrame(frame);flush();const old=pointer;pointer=null;if(old.el.hasPointerCapture(old.id))old.el.releasePointerCapture(old.id);}
function keyboard(e){if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();cursor.value=Math.max(0,Math.min(1,cursor.value+(e.key==='ArrowLeft'?-.06:.06)));}else if(e.key===' '||e.key==='Enter'){e.preventDefault();cut(cursor.value);}}
function suspend(){if(!document.hidden)return;if(frame)cancelAnimationFrame(frame);frame=0;nextX=null;if(pointer?.el.hasPointerCapture(pointer.id))pointer.el.releasePointerCapture(pointer.id);pointer=null;}
defineExpose({collect:(x,depth=4)=>cut(x,x,depth)});
onMounted(()=>{update();timer=setInterval(()=>{if(!document.hidden&&!reduced.matches&&!pointer&&snow.settle())update()},2200);document.addEventListener('visibilitychange',suspend)});
onBeforeUnmount(()=>{clearInterval(timer);cancelAnimationFrame(frame);for(const t of chipTimers)clearTimeout(t);document.removeEventListener('visibilitychange',suspend)});
</script>
<template>
 <div ref="root" class="snow-surface" :style="{bottom:SNOW_SURFACE_BOTTOM+'px'}" role="button" tabindex="0" aria-label="拨开积雪，左右键移动位置，空格拨雪" :data-snow-revision="version" @pointerdown="down" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @keydown="keyboard">
  <svg viewBox="0 0 100 38" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient :id="id" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fffdf6"/><stop offset=".7" stop-color="#f4f7ff"/><stop offset="1" stop-color="#d4e0f1"/></linearGradient></defs><path :d="path" :fill="`url(#${id})`"/></svg>
  <!-- 雪从横向雪面连续绕过框角，末端不规则收尖；雪被拨走时垂雪也同步减少。 -->
  <svg v-for="side in ['left','right']" :key="'drape-'+side" class="snow-drape" :class="side" viewBox="0 0 34 64" aria-hidden="true" :style="{opacity:edgeLoads[side]}"><defs><linearGradient :id="id+side" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fffdf6"/><stop offset=".45" stop-color="#eef4ff"/><stop offset=".72" stop-color="#dbe7f5" stop-opacity=".85"/><stop offset="1" stop-color="#dbe7f5" stop-opacity="0"/></linearGradient></defs><path :d="drapes[side]" :fill="`url(#${id+side})`"/></svg>
  <i v-for="c in chips" :key="c.id" class="snow-crumble" :style="{left:c.x*100+'%'}" aria-hidden="true"/>
  <span v-for="side in ['left','right']" :key="side" class="snow-spill" :class="side" aria-hidden="true"><i/><i/><i/></span>
  <i class="brush-cursor" :style="{left:cursor*100+'%'}" aria-hidden="true"/>
 </div>
</template>
<style scoped>
.snow-surface{position:absolute;z-index:2;left:-10px;width:calc(100% + 20px);height:38px;touch-action:none;cursor:grab;outline:none;}
.snow-surface:active{cursor:grabbing}.snow-surface svg{display:block;width:100%;height:100%;pointer-events:none;}
.snow-surface .snow-drape{position:absolute;top:20px;width:34px;height:64px;overflow:visible;pointer-events:none;filter:drop-shadow(.4px .5px .5px #a7bcd22e)}.snow-drape.left{left:0}.snow-drape.right{right:0;transform:scaleX(-1)}
.brush-cursor{display:none;position:absolute;bottom:0;width:24px;height:7px;border:1px dashed #9bb0bd;border-radius:50%;transform:translateX(-50%);pointer-events:none}.snow-surface:focus-visible .brush-cursor{display:block;}
.snow-crumble{position:absolute;bottom:10px;width:4px;height:4px;border-radius:50%;background:#f4f7ff;box-shadow:-5px -3px #e5edf8,5px -1px #fffaf0;animation:snow-crumble .7s ease-out both;pointer-events:none;}
.snow-spill{position:absolute;bottom:-22px;width:9px;height:46px;overflow:hidden;pointer-events:none}.snow-spill.left{left:-2px}.snow-spill.right{right:-2px}.snow-spill i{position:absolute;top:5px;width:3px;height:3px;border-radius:50%;background:radial-gradient(circle,#fff,#e2eaf9 60%,transparent);animation:snow-spill 5.2s linear infinite}.snow-spill i:nth-child(2){left:3px;animation-delay:-2s;opacity:.5}.snow-spill i:nth-child(3){left:5px;animation-delay:-3.6s;width:2px;height:2px;opacity:.3}
@keyframes snow-crumble{to{transform:translate(7px,24px) scale(.4);opacity:0}}
@keyframes snow-spill{0%{transform:translateY(-4px);opacity:0}20%{opacity:.7}100%{transform:translateY(46px);opacity:0}}
@media(prefers-reduced-motion:reduce){.snow-crumble,.snow-spill{display:none;animation:none}}
</style>
