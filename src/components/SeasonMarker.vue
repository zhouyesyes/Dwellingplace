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
 <span v-if="icon!=null" class="season-marker" :class="{extra:icon>=12,section}" :style="position" :data-season-icon="icon" aria-hidden="true"/>
 <svg v-else-if="section&&!hideDefault" class="star" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2.8 5l10.4 6m0-6L2.8 11"/></svg>
 <i v-else-if="!section" aria-hidden="true"/>
</template>
<style scoped>
.season-marker{display:inline-block;flex:0 0 24px;width:24px;height:24px;background:url('../assets/themes/christmas-icons.webp') no-repeat;background-size:400% 300%;vertical-align:middle;}
.season-marker.extra{background-image:url('../assets/themes/christmas-icons-extra.webp');background-size:300% 200%;}
.season-marker.section{width:29px;height:29px;flex-basis:29px;}
</style>
