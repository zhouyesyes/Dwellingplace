<script setup>
import { computed } from 'vue';
import Sheet from './Sheet.vue';
import ThemePicker from './ThemePicker.vue';
import { appearanceSettings, colorPresets, coverAnalysis } from '../lib/appearance.js';
const props=defineProps({open:Boolean});defineEmits(['close']);
const settings=computed(()=>props.open?appearanceSettings():null);
function mode(value){settings.value.mode=value;if(value==='cover'&&coverAnalysis.value)settings.value.seed=coverAnalysis.value.seed;}
function preset(value){settings.value.fixed={...value};mode('fixed');}
</script>
<template>
 <Sheet :open="open" title="外观" @close="$emit('close')"><section v-if="settings" class="appearance-panel">
  <ThemePicker /><p v-if="settings.theme==='christmas'">圣诞主题使用专属配色；切回默认即可恢复原来的背景取色或固定配色。</p>
  <template v-else><div class="appearance-modes"><button :aria-pressed="settings.mode==='cover'" @click="mode('cover')">跟随背景</button><button :aria-pressed="settings.mode==='fixed'" @click="mode('fixed')">固定配色</button></div>
  <p>{{ settings.mode==='cover'?'从主页背景提取颜色，自动搭配全局页面、卡片和点缀色。':'选择一套配色，或自己调整；更换背景不会改动固定配色，文字明暗会自动适配。' }}</p>
  <template v-if="settings.mode==='fixed'"><div class="appearance-presets"><button v-for="item in colorPresets" :key="item.name" @click="preset(item)"><i :style="{background:item.paper}"></i><i :style="{background:item.accent}"></i>{{ item.name }}</button></div><label v-for="[key,name] in [['paper','页面底色'],['card','卡片底色'],['accent','点缀颜色']]" :key="key"><span>{{name}}</span><input v-model="settings.fixed[key]" type="color" :aria-label="name"></label></template>
 </template></section></Sheet>
</template>
<style scoped>
.appearance-panel{padding:4px 4px 16px;color:var(--text);}.appearance-panel p{font-size:12px;line-height:1.8;color:var(--text-2);margin:16px 0;}.appearance-modes{display:flex;gap:10px;}.appearance-modes button{flex:1;padding:10px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--text);font:13px var(--font);}.appearance-modes button[aria-pressed=true]{border-color:var(--accent);}.appearance-presets{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px;}.appearance-presets button{display:flex;align-items:center;gap:5px;padding:8px 10px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--text);font:12px var(--font);}.appearance-presets i{width:13px;height:13px;border-radius:50%;border:1px solid var(--line);}.appearance-panel label{display:flex;align-items:center;justify-content:space-between;margin:12px 0;font-size:13px;}.appearance-panel input{width:54px;height:36px;padding:3px;border:1px solid var(--line);border-radius:9px;background:var(--card);}
</style>
