<script setup>
import { useId } from 'vue';
defineProps({balls:{type:Number,default:3}});
const id=useId().replace(/:/g,'')+'snow';
// 按 SnowTale 的 makeSnowballTexture / makeSnowman 移植为 SVG，许可见 docs/licenses。
</script>
<template>
<svg viewBox="0 0 64 82" aria-hidden="true">
 <defs><radialGradient :id="id" cx="38%" cy="36%" r="60%"><stop stop-color="#fff"/><stop offset=".55" stop-color="#f0f5ff"/><stop offset="1" stop-color="#adbfE0"/></radialGradient><pattern :id="id+'grain'" width="13" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r=".7" fill="#a8badb" opacity=".38"/><circle cx="10" cy="9" r=".45" fill="#a8badb" opacity=".3"/></pattern></defs>
 <ellipse cx="32" cy="77" rx="20" ry="2" fill="#58706b" opacity=".16"/>
 <g v-if="balls>=2" fill="none" stroke="#6b4729" stroke-width="1.5" stroke-linecap="round"><path d="M20 47 7 39m5 3-2-7M44 47l13-8m-5 3 2-7"/></g>
 <g :fill="'url(#'+id+')'"><circle v-if="balls>=1" cx="32" cy="60" r="17"/><circle v-if="balls>=2" cx="32" cy="40" r="12"/><circle v-if="balls>=3" cx="32" cy="21" r="10"/></g>
 <g :fill="'url(#'+id+'grain)'"><circle v-if="balls>=1" cx="32" cy="60" r="16"/><circle v-if="balls>=2" cx="32" cy="40" r="11"/><circle v-if="balls>=3" cx="32" cy="21" r="9"/></g>
 <g v-if="balls>=3"><g fill="#151515"><circle cx="29" cy="19" r="1"/><circle cx="35" cy="19" r="1"/><circle v-for="(p,i) in [[28,24],[30,25],[32,25.5],[34,25],[36,24]]" :key="i" :cx="p[0]" :cy="p[1]" r=".7"/><circle v-for="y in [36,40,44]" :key="y" cx="32" :cy="y" r="1"/></g><path d="m32.2 20.4 7.3 1-7.3 1.8z" fill="#f58521"/><g fill="#d1292e"><rect x="23.5" y="28" width="17" height="3" rx="1.2"/><rect x="35" y="30" width="2.8" height="7" rx=".8" transform="rotate(9 35 30)"/></g><g fill="#242424"><rect x="24" y="11" width="16" height="2.5" rx=".8"/><rect x="27" y="4" width="10" height="8.5" rx="1"/></g><path d="M27 10h10v1.8H27z" fill="#d1292e"/></g>
</svg>
</template>
