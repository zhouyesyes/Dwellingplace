<script setup>
// 主页面共用轻量前景：花瓣或雪花；设置→外观可以切换或关闭。
import { computed } from "vue";
import { store } from "../store/index.js";
import { foregroundKind } from "../lib/foreground.mjs";

const PETALS = Object.values(import.meta.glob("../assets/petals/*.png", { eager: true, import: "default" }));
const kind = computed(() => foregroundKind(store.settings));

// 随机但每次打开都一样：位置、大小、快慢、晃的幅度
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const items = Array.from({ length: 14 }, (_, i) => ({
  src: PETALS[i % PETALS.length],
  left: rnd() * 100, // vw
  size: 9 + rnd() * 9, // 小小的：9～18px
  dur: 16 + rnd() * 14, // 落一次多少秒
  delay: -rnd() * 30, // 一打开就已经在半空里
  sway: 18 + rnd() * 34, // 左右飘多远
  spin: (rnd() < .5 ? -1 : 1) * (160 + rnd() * 260),
  op: .55 + rnd() * .35,
}));
// 参考 SnowTale 的暖光雪粒与六臂双枝晶体，许可见 docs/licenses/SnowTale-MIT.txt。
const snow = Array.from({length:24},(_,i)=>({
  left:rnd()*100,size:i%4===0?9+rnd()*5:3+rnd()*5,dur:22+rnd()*18,
  delay:-rnd()*40,sway:12+rnd()*24,spin:(rnd()<.5?-1:1)*(55+rnd()*70),op:.45+rnd()*.35,flake:i%4===0,
}));
</script>

<template>
 <Teleport to="body">
  <div v-if="kind === 'petals' && PETALS.length" class="fg" aria-hidden="true">
    <span v-for="(p, i) in items" :key="i" class="drop"
      :style="{ left: p.left + 'vw', '--dur': p.dur + 's', '--delay': p.delay + 's', '--sway': p.sway + 'px', '--spin': p.spin + 'deg', opacity: p.op }">
      <img :src="p.src" alt="" :style="{ width: p.size + 'px' }" />
    </span>
  </div>
  <div v-else-if="kind === 'snow'" class="fg snow" aria-hidden="true">
    <span v-for="(p,i) in snow" :key="i" class="drop" :style="{left:p.left+'vw','--dur':p.dur+'s','--delay':p.delay+'s','--sway':p.sway+'px','--spin':p.spin+'deg',opacity:p.op}">
      <svg v-if="p.flake" class="snow-flake" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width=".7" stroke-linecap="round" :style="{width:p.size+'px'}"><g v-for="arm in 6" :key="arm" :transform="`rotate(${arm*60} 10 10)`"><path d="M10 10V1M10 6l-2-1.5M10 6l2-1.5M10 3.4 8.5 2M10 3.4 11.5 2"/></g><circle cx="10" cy="10" r="1" fill="#fffdf7" stroke="none"/></svg>
      <span v-else class="snow-dot" :style="{width:p.size+'px',height:p.size+'px'}"/>
    </span>
  </div>
 </Teleport>
</template>

<style scoped>
.fg { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 30; }
.fg.snow{z-index:60;}
.drop { position: absolute; top: -30px; animation: fall var(--dur) linear var(--delay) infinite; }
.drop img { display: block; height: auto; animation: sway calc(var(--dur) / 3) ease-in-out var(--delay) infinite alternate; filter: drop-shadow(0 1px 1.5px rgba(80, 70, 60, .18)); }
.snow-flake,.snow-dot{display:block;animation:sway calc(var(--dur) / 3) ease-in-out var(--delay) infinite alternate;}
.snow-flake{height:auto;color:#fffdf0;filter:drop-shadow(0 0 2px #ffcc7380);}
.snow-dot{border-radius:50%;background:radial-gradient(circle,#fffdf2 0%,#fff5dbb8 32%,#ffd68538 62%,#ffcc7300 100%);}
@keyframes fall { to { transform: translateY(calc(100lvh + 60px)); } }
@keyframes sway { from { transform: translateX(calc(var(--sway) * -1)) rotate(0deg); } to { transform: translateX(var(--sway)) rotate(var(--spin)); } }
:root[data-theme="dark"] .drop img { filter: brightness(.85) drop-shadow(0 1px 1.5px rgba(0, 0, 0, .3)); }
@media (prefers-reduced-motion: reduce) { .fg { display: none; } }
</style>
