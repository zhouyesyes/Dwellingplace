<script setup>
import { computed } from 'vue';
import { store } from '../store/index.js';
import { seasonalMarkers } from '../lib/seasonTheme.mjs';
const props=defineProps({name:String,section:Boolean,hideDefault:Boolean});
const icon=computed(()=>store.settings.appearance?.theme==='christmas' ? seasonalMarkers[props.name==='Co-writing settings'?'Co-writing':props.name] : null);
const position=computed(()=>{
 const index=icon.value,extra=index>=12,i=extra?index-12:index,cols=extra?3:4,rows=extra?2:3;
 return {backgroundPosition:`${(i%cols)/(cols-1)*100}% ${Math.floor(i/cols)/(rows-1)*100}%`};
});
</script>
<template>
 <svg v-if="name==='My device' && store.settings.appearance?.theme==='christmas'" class="device-art" viewBox="0 0 32 32" aria-hidden="true" stroke="#755447" stroke-width="1" stroke-linejoin="round">
   <rect x="7" y="4" width="17" height="25" rx="3.5" fill="#b64d46"/>
   <rect x="9" y="6" width="13" height="19" rx="2" fill="#fff2d7"/>
   <path d="M15.5 10 12 15h2l-4 6h11l-4-6h2Z" fill="#618661"/>
   <path d="M15.5 9v3m-1.5-1.5h3M14 27h3" stroke="#f5ce77" stroke-linecap="round"/>
   <path d="M22 8Q17 8 17 2q5 0 5 6ZM23 8q1-6 7-5-1 6-7 5Z" fill="#769263"/>
   <circle cx="22" cy="8" r="2" fill="#de5744"/><circle cx="25" cy="10" r="1.8" fill="#c14139"/>
 </svg>
 <span v-else-if="icon!=null" class="season-marker" :class="{extra:icon>=12,section}" :style="position" :data-season-icon="icon" aria-hidden="true"/>
 <svg v-else-if="section&&!hideDefault" class="star" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2.8 5l10.4 6m0-6L2.8 11"/></svg>
 <i v-else-if="!section" aria-hidden="true"/>
</template>
<style scoped>
.device-art { width:24px; height:24px; flex:0 0 24px; }
.season-marker{display:inline-block;flex:0 0 24px;width:24px;height:24px;background:url('../assets/themes/christmas-icons.webp') no-repeat;background-size:400% 300%;vertical-align:middle;}
.season-marker.extra{background-image:url('../assets/themes/christmas-icons-extra.webp');background-size:300% 200%;}
.season-marker.section{width:29px;height:29px;flex-basis:29px;}
</style>
