<script setup>
// 参考小吧台：单行胶囊、展开前后歌词、拖动/调宽；共用当前音频实例。
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { store } from '../store/index.js';
import { getMusicPlayer, musicRevision } from '../lib/musicPlayer.js';
import { webLyricsOpen, webLyricsConfig } from '../lib/webLyrics.js';
import { bound, floatingRect } from '../lib/floatingBounds.mjs';
const player=getMusicPlayer(),root=ref(null),lineFrame=ref(null),lineText=ref(null),expanded=ref(false);
const holiday=computed(()=>store.settings.appearance?.theme==='christmas');
const track=computed(()=>{musicRevision.value;return player.current();});
const lines=computed(()=>{musicRevision.value;return player.lyric();});
const index=computed(()=>{musicRevision.value;return player.line();});
const active=computed(()=>lines.value[index.value]);
const seconds=computed(()=>{musicRevision.value;return player.audio.currentTime||0;});
const playing=computed(()=>{musicRevision.value;return player.playing();});
const words=computed(()=>active.value?.words||[]);
const lyricRows=computed(()=>{const start=Math.max(0,Math.min(index.value-2,lines.value.length-5));return lines.value.slice(start,start+5).map((line,i)=>({line,index:start+i}));});
const fallback=computed(()=>active.value?.text||track.value?.title||'选择一首歌');
const view=()=>{const v=window.visualViewport;return{x:v?.offsetLeft||0,y:v?.offsetTop||0,width:v?.width||innerWidth,height:v?.height||innerHeight};};
let observer,marquee,marqueeKey='',drag,frame=0,pending,skipClickUntil=0;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
function scrollLine(){
 if(!webLyricsOpen.value||!lineFrame.value||!lineText.value)return;
 const distance=Math.max(0,lineText.value.scrollWidth-lineFrame.value.clientWidth),key=fallback.value+':'+distance+':'+motion.matches;
 if(key===marqueeKey)return;marqueeKey=key;marquee?.cancel();marquee=null;
 if(distance>1&&!motion.matches){const travel=distance/35*1000,total=travel*2+2400,hold=1200/total;marquee=lineText.value.animate([{transform:'translateX(0)',offset:0},{transform:'translateX(0)',offset:hold},{transform:`translateX(${-distance}px)`,offset:.5},{transform:`translateX(${-distance}px)`,offset:.5+hold},{transform:'translateX(0)',offset:1}],{duration:total,iterations:Infinity,easing:'linear'});}
}
function fit(){
 if(!root.value||!webLyricsOpen.value||drag)return;
 const v=view(),el=root.value,cfg=store.settings.webLyrics||{};
 el.style.maxHeight=Math.max(44,v.height-16)+'px';
 const width=floatingRect(v,cfg.width||300,0,cfg.position).width;el.style.width=width+'px';
 const r=floatingRect(v,width,el.offsetHeight,cfg.position);el.style.left=r.left+'px';el.style.top=r.top+'px';scrollLine();
}
function persist(){
 const el=root.value,v=view(),r=el.getBoundingClientRect(),b=floatingRect(v,r.width,r.height),cfg=webLyricsConfig();
 cfg.width=r.width;cfg.position={x:b.roomX?bound((r.left-v.x-8)/b.roomX,0,1):0,y:b.roomY?bound((r.top-v.y-8)/b.roomY,0,1):0};
}
function applyPending(){
 frame=0;if(!drag||!pending||!root.value)return;
 const el=root.value,v=view(),dx=pending.x-drag.x,dy=pending.y-drag.y;
 if(drag.side){const min=Math.min(210,v.width-16);if(drag.side==='right')el.style.width=bound(drag.width+dx,min,v.x+v.width-8-drag.left)+'px';else{const left=bound(drag.left+dx,v.x+8,drag.right-min);el.style.left=left+'px';el.style.width=(drag.right-left)+'px';}el.style.top=bound(parseFloat(el.style.top),v.y+8,Math.max(v.y+8,v.y+v.height-el.offsetHeight-8))+'px';scrollLine();}
 else{el.style.left=bound(drag.left+dx,v.x+8,v.x+v.width-el.offsetWidth-8)+'px';el.style.top=bound(drag.top+dy,v.y+8,Math.max(v.y+8,v.y+v.height-el.offsetHeight-8))+'px';}
}
function start(e,side){
 if((e.button!=null&&e.button!==0)||e.isPrimary===false)return;
 e.stopPropagation();if(side)e.preventDefault();const r=root.value.getBoundingClientRect();drag={id:e.pointerId,side,x:e.clientX,y:e.clientY,left:r.left,top:r.top,right:r.right,width:r.width,moved:false,handle:e.currentTarget};drag.handle.setPointerCapture(e.pointerId);
}
function move(e){
 if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<6)return;
 drag.moved=true;e.preventDefault();pending={x:e.clientX,y:e.clientY};if(!frame)frame=requestAnimationFrame(applyPending);
}
function end(e){
 if(!drag||e.pointerId!==drag.id)return;const cancelled=e.type==='pointercancel'||e.type==='lostpointercapture';
 if(frame)cancelAnimationFrame(frame);applyPending();const previous=drag;drag=null;pending=null;if(previous.handle.hasPointerCapture(e.pointerId))previous.handle.releasePointerCapture(e.pointerId);
 if(previous.moved){skipClickUntil=Date.now()+350;if(!cancelled)persist();}nextTick(fit);
}
function toggleExpand(){if(Date.now()<skipClickUntil)return;expanded.value=!expanded.value;nextTick(fit);}
function keymove(e,side){
 if(e.key==='Escape'){e.preventDefault();if(expanded.value)expanded.value=false;else webLyricsOpen.value=false;nextTick(fit);return;}
 const step={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(!step||!root.value)return;e.preventDefault();const el=root.value,r=el.getBoundingClientRect(),v=view();
 if(side){webLyricsConfig().width=bound(r.width+step[0]*(side==='left'?-1:1),Math.min(210,v.width-16),v.width-16);}
 else{el.style.left=bound(r.left+step[0],v.x+8,v.x+v.width-r.width-8)+'px';el.style.top=bound(r.top+step[1],v.y+8,Math.max(v.y+8,v.y+v.height-r.height-8))+'px';persist();}nextTick(fit);
}
watch(root,el=>{observer?.disconnect();if(el){observer=new ResizeObserver(fit);observer.observe(el);nextTick(fit);}});
watch([fallback,expanded],()=>nextTick(fit));
watch(webLyricsOpen,on=>{if(!on){expanded.value=false;marquee?.cancel();marquee=null;marqueeKey='';drag=null;pending=null;if(frame)cancelAnimationFrame(frame);frame=0;}else nextTick(fit);});
const refit=()=>nextTick(fit);
onMounted(()=>{window.addEventListener('resize',refit);window.visualViewport?.addEventListener('resize',refit);window.visualViewport?.addEventListener('scroll',refit);motion.addEventListener('change',refit);});
onBeforeUnmount(()=>{observer?.disconnect();marquee?.cancel();cancelAnimationFrame(frame);window.removeEventListener('resize',refit);window.visualViewport?.removeEventListener('resize',refit);window.visualViewport?.removeEventListener('scroll',refit);motion.removeEventListener('change',refit);});
</script>
<template>
 <Teleport to="body"><aside v-if="webLyricsOpen" ref="root" class="floating-lyrics" :class="{holiday,expanded}" role="region" aria-label="悬浮歌词">
  <span v-for="side in ['left','right']" :key="side" class="lyrics-resize" :class="side" role="separator" tabindex="0" :aria-label="side==='left'?'调整歌词左边缘':'调整歌词右边缘'" aria-orientation="vertical" @pointerdown="e=>start(e,side)" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @keydown="e=>keymove(e,side)"/>
  <div class="float-cap"><button class="float-grip" aria-label="展开或收起悬浮歌词，可拖动位置" :aria-expanded="expanded" aria-controls="floating-lyrics-details" @pointerdown="e=>start(e)" @pointermove="move" @pointerup="end" @pointercancel="end" @lostpointercapture="end" @click="toggleExpand" @keydown="keymove">
    <span class="float-note" aria-hidden="true">♪</span><span ref="lineFrame" class="float-line-frame"><span ref="lineText" class="float-line-text"><template v-if="words.length"><span v-for="(word,i) in words" :key="i" :class="{'word-active':seconds>=word.start&&seconds<word.end,'word-played':seconds>=word.end}">{{word.text}}</span></template><template v-else>{{fallback}}</template></span></span><span class="float-chevron" aria-hidden="true">⌃</span>
   </button><button class="float-close" aria-label="关闭悬浮歌词" @click="webLyricsOpen=false">×</button></div>
  <div v-if="expanded" id="floating-lyrics-details" class="float-details"><p class="float-title">{{track?.title||'还没有播放的歌曲'}}<span v-if="track?.artist"> · {{track.artist}}</span></p><template v-if="lyricRows.length"><p v-for="row in lyricRows" :key="row.index" :class="row.index===index?'float-current':'float-neighbor'"><template v-if="row.index===index&&words.length"><span v-for="(word,i) in words" :key="i" :class="{'word-active':seconds>=word.start&&seconds<word.end,'word-played':seconds>=word.end}">{{word.text}}</span></template><template v-else>{{row.line.text}}</template></p></template><p v-else class="float-current">暂无歌词</p>
   <div class="float-controls"><button aria-label="上一首" :disabled="!track" @click="player.prev()"><svg viewBox="0 0 24 24"><path d="M6 5v14M19 5 8 12l11 7Z"/></svg></button><button :aria-label="playing?'暂停':'播放'" :disabled="!track" @click="player.toggle()"><svg viewBox="0 0 24 24"><path v-if="playing" d="M8 5v14M16 5v14"/><path v-else d="m9 5 11 7-11 7Z"/></svg></button><button aria-label="下一首" :disabled="!track" @click="player.next()"><svg viewBox="0 0 24 24"><path d="M18 5v14M5 5l11 7-11 7Z"/></svg></button></div>
  </div>
 </aside></Teleport>
</template>
<style scoped>
.floating-lyrics{position:fixed;left:8px;top:8px;z-index:850;box-sizing:border-box;width:300px;max-width:calc(100vw - 16px);overflow:auto;border:1px solid color-mix(in srgb,var(--shell-orange) 35%,var(--shell-line));border-radius:24px;background:var(--card);color:var(--shell-ink);box-shadow:0 6px 24px #34271f25;font:13px/1.5 var(--font);pointer-events:auto;overscroll-behavior:contain;isolation:isolate;}
.floating-lyrics button{border:0;background:none;color:inherit;font:inherit;cursor:pointer;padding:0;box-shadow:none;}
.floating-lyrics button:focus-visible,.lyrics-resize:focus-visible{outline:2px solid var(--shell-orange);outline-offset:-3px;border-radius:16px;}
.lyrics-resize{position:absolute;top:0;width:9px;height:44px;z-index:2;cursor:ew-resize;touch-action:none;}.lyrics-resize.left{left:0}.lyrics-resize.right{right:0}
.float-cap{display:flex;align-items:center;min-height:44px;padding-right:6px;user-select:none;-webkit-user-select:none;}
.float-grip{display:flex;align-items:center;gap:9px;flex:1;min-width:0;padding:10px 8px 10px 15px!important;touch-action:none;cursor:grab!important;text-align:left;}
.float-note{font:19px/1 Georgia,serif;color:var(--shell-orange);flex:none;}
.float-line-frame{display:block;flex:1;min-width:0;white-space:nowrap;overflow:hidden;}.float-line-text{display:block;width:max-content;min-width:100%;}
.float-chevron{font-size:15px;color:var(--shell-muted);flex:none;}.expanded .float-chevron{transform:rotate(180deg)}
.float-close{width:30px;height:32px;flex:none;font-size:21px!important;color:var(--shell-muted)!important;}
.float-details{padding:2px 17px 14px;border-top:1px solid var(--shell-line);}.float-details p{margin:8px 0;text-align:center;overflow-wrap:anywhere;}
.float-title{font-size:11px;color:var(--shell-muted);margin:10px 0 14px!important;}.float-neighbor{font-size:12px;color:var(--shell-muted);}.float-neighbor:empty{display:none;}.float-current{font-size:15px;max-height:96px;overflow:auto;user-select:text;-webkit-user-select:text;}
.word-played{color:var(--shell-muted)}.word-active{color:var(--shell-orange)}
.float-controls{display:flex;justify-content:center;gap:25px;padding-top:8px;}.float-controls button{width:34px;height:34px;display:grid;place-items:center;}.float-controls svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;}.float-controls button:disabled{opacity:.4;}
.holiday{border-color:color-mix(in srgb,var(--holiday-green) 45%,var(--shell-line));background:var(--card);box-shadow:0 6px 24px #34271f25,inset 0 3px 0 var(--shell-orange);}
.holiday .float-note{display:grid;place-items:center;width:24px;height:24px;flex:0 0 24px;background:url('../assets/themes/christmas-record-wreath.webp') center/contain no-repeat;color:var(--holiday-green);font-size:12px;}.holiday .float-cap{background-image:repeating-linear-gradient(90deg,transparent 0 22px,#50744f0b 22px 24px,transparent 24px 44px);}.holiday .float-controls button{border:1px solid var(--shell-line);border-radius:50%;color:var(--holiday-green);}
:root[data-theme='dark'] .holiday{background:#44272d;color:#f1e5d9;border-color:#805850;}:root[data-theme='dark'] .holiday .float-title,:root[data-theme='dark'] .holiday .float-neighbor,:root[data-theme='dark'] .holiday .float-chevron,:root[data-theme='dark'] .holiday .float-close{color:#d2bfb7!important;}:root[data-theme='dark'] .holiday .float-details{border-color:#795750;}
:root:has(.backdrop) .floating-lyrics{z-index:40;}
</style>
