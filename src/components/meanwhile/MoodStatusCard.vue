<script setup>
import { computed } from 'vue';
import { moodOf,currentMoodOf,moodByKey,whoInfo,stamp } from '../../lib/meanwhile.js';
import DaySticker from './DaySticker.vue';
import Icon from '../Icon.vue';
const props=defineProps({who:String,date:{type:String,default:null},tile:Boolean});
const emit=defineEmits(['open']);
const info=computed(()=>whoInfo(props.who));
const record=computed(()=>props.date?moodOf(props.who,props.date):currentMoodOf(props.who));
const mood=computed(()=>record.value&&moodByKey(record.value.key));
</script>
<template><button class="mood-status-card" :class="{tile}" :aria-label="'查看'+info.name+'的心情时间轴'" @click="emit('open',{who,date})"><span class="mood-status-face"><DaySticker v-if="mood" :name="'mood-'+mood.key" :label="mood.name"/><span v-else class="empty-face" aria-hidden="true">·</span></span><span class="mood-status-copy"><span class="mood-status-label">{{ tile?info.name:'MOOD' }}</span><strong>{{ mood?mood.name:'心情' }}</strong><span class="mood-status-note">{{ record?.text || (mood?'留住这一刻的感受':'看看一路的心情') }}</span><time v-if="record">{{ Number(record.ts)>0 ? stamp(record.ts)+'记录' : '时间未记录' }}</time></span><Icon v-if="!tile" name="right" :size="14" class="mood-status-arrow"/></button></template>
<style scoped>
.mood-status-card {display:flex;align-items:center;gap:12px;width:100%;min-width:0;padding:14px;border:1px solid var(--shell-line);border-radius:14px;background:color-mix(in srgb,var(--shell-peach) 32%,var(--card));color:var(--shell-ink);text-align:left;font-family:var(--font);cursor:pointer;}
.mood-status-card:focus-visible {outline:2px solid var(--shell-orange);outline-offset:3px;}
.mood-status-face {display:grid;place-items:center;flex:none;width:49px;height:49px;}
.mood-status-face .day-sticker {width:44px;height:44px;}
.empty-face {display:grid;place-items:center;width:36px;height:36px;border:1px dashed var(--shell-line);border-radius:50%;font-size:24px;color:var(--shell-muted);}
.mood-status-copy {display:flex;flex:1;min-width:0;flex-direction:column;gap:4px;}
.mood-status-label {font-size:8px;letter-spacing:1.3px;color:var(--shell-muted);}
.mood-status-copy strong {font-size:13px;font-weight:500;line-height:1.4;}
.mood-status-note {font-size:10px;line-height:1.7;overflow-wrap:anywhere;}
.mood-status-copy time {font-size:8px;line-height:1.5;color:var(--shell-muted);}
.mood-status-arrow {flex:none;color:var(--shell-muted);}
.tile {height:100%;flex-direction:column;gap:8px;padding:12px 7px;text-align:center;border-radius:8px;background:var(--note,var(--card));}
.tile .mood-status-copy {width:100%;align-items:center;gap:5px;}
.tile .mood-status-label {font-size:10px;letter-spacing:0;line-height:1.5;overflow-wrap:anywhere;}
.tile .mood-status-copy strong {font-size:12px;}
.tile .mood-status-note {font-size:10px;}
.tile .mood-status-copy time {font-size:8px;}
</style>
