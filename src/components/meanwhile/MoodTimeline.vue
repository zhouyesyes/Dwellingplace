<script setup>
import { computed,ref,watch } from 'vue';
import { moodTimelineOf,whoInfo,moodByKey,moodOf,currentMoodOf,stamp,dayLabel } from '../../lib/meanwhile.js';
import { todayYmd } from '../../lib/dates.js';
import DaySticker from './DaySticker.vue';
import Sheet from '../Sheet.vue';
const props=defineProps({open:Boolean,who:String,date:{type:String,default:null},canEdit:Boolean});
const emit=defineEmits(['close','edit']);const limit=ref(50);
watch(()=>[props.open,props.who,props.date],()=>{limit.value=50;});
const info=computed(()=>whoInfo(props.who));
const entries=computed(()=>moodTimelineOf(props.who));
const current=computed(()=>props.date?moodOf(props.who,props.date):currentMoodOf(props.who));
const mood=computed(()=>current.value&&moodByKey(current.value.key));
const groups=computed(()=>{const out=[];for(const entry of entries.value.slice(0,limit.value)){let group=out.at(-1);if(group?.date!==entry.date){group={date:entry.date,items:[]};out.push(group);}group.items.push(entry);}return out;});
const when=entry=>Number(entry.ts)>0?stamp(Number(entry.ts)):'时间未记录';
</script>
<template><Sheet :open="open" :z="840" :title="info.name+'的心情时间轴'" @close="emit('close')"><section class="mood-timeline" :aria-label="info.name+'的心情变化'"><header class="mood-timeline-current"><DaySticker v-if="mood" :name="'mood-'+mood.key" :label="mood.name"/><div><small>{{ date?dayLabel(date):'LAST RECORDED' }}</small><h3>{{ mood?mood.name:'还没有留下心情' }}</h3><p v-if="current?.text">{{ current.text }}</p><time v-if="current">{{ when(current) }}记录</time></div></header><button v-if="canEdit && (!date || date<=todayYmd())" class="mood-timeline-edit" @click="emit('edit',date||todayYmd())">{{ current?'改一改':'记个心情' }}</button><p v-if="!entries.length" class="timeline-empty">以后记下的感受，会一条条留在这里。</p><div v-for="group in groups" :key="group.date" class="mood-timeline-day"><h4>{{ group.date.replaceAll('-','.') }}</h4><ol><li v-for="entry in group.items" :key="entry.id"><span class="timeline-dot"><DaySticker v-if="!entry.cleared && moodByKey(entry.key)" :name="'mood-'+entry.key" :label="moodByKey(entry.key).name"/><i v-else/></span><div><header><strong>{{ entry.cleared?'清除了当天的心情':moodByKey(entry.key)?.name||'心情记录' }}</strong><small>{{ entry.snapshot?'旧记录':'' }}</small></header><p v-if="entry.text">{{ entry.text }}</p><time>{{ when(entry) }}</time></div></li></ol></div><p v-if="entries.some(x=>x.snapshot)" class="timeline-legacy">更早的记录，按当时保存下来的状态显示。</p><button v-if="entries.length>limit" class="timeline-more" @click="limit+=50">再往前看看</button></section></Sheet></template>
<style scoped>
.mood-timeline {font-family:var(--font);color:var(--text);}
.mood-timeline-current {display:flex;align-items:center;gap:16px;padding:15px 0 18px;}
.mood-timeline-current .day-sticker {width:65px;height:65px;}
.mood-timeline-current > div {min-width:0;}
.mood-timeline-current small {font-size:9px;letter-spacing:1px;color:var(--text-3);}
.mood-timeline-current h3 {margin:6px 0 0;font-size:18px;font-weight:500;}
.mood-timeline-current p {margin:7px 0 0;font-size:12px;line-height:1.8;overflow-wrap:anywhere;}
.mood-timeline-current time {display:block;margin-top:7px;font-size:10px;color:var(--text-3);}
.mood-timeline-edit,.timeline-more {padding:7px 14px;border:1px solid var(--line);border-radius:20px;background:var(--card-2);font:11px var(--font);color:var(--text);}
.mood-timeline-edit {margin-bottom:17px;}
.mood-timeline-day h4 {margin:19px 0 14px;font-size:11px;letter-spacing:1px;font-weight:500;color:var(--text-3);}
.mood-timeline-day ol {margin:0;padding:0;list-style:none;}
.mood-timeline-day li {position:relative;display:flex;align-items:flex-start;gap:13px;padding:0 0 22px 0;}
.mood-timeline-day li::before {position:absolute;content:'';left:17px;top:36px;bottom:0;width:1px;background:var(--line);}
.mood-timeline-day li:last-child::before {display:none;}
.timeline-dot {display:grid;place-items:center;flex:none;width:36px;height:36px;}
.timeline-dot .day-sticker {width:32px;height:32px;}
.timeline-dot i {width:9px;height:9px;border:1px solid var(--text-3);border-radius:50%;opacity:.6;}
.mood-timeline-day li > div {flex:1;min-width:0;padding-top:3px;}
.mood-timeline-day li header {display:flex;align-items:baseline;justify-content:space-between;gap:12px;}
.mood-timeline-day strong {font-size:12px;font-weight:500;}
.mood-timeline-day small {font-size:9px;color:var(--text-3);}
.mood-timeline-day p {margin:6px 0;font-size:12px;line-height:1.8;overflow-wrap:anywhere;}
.mood-timeline-day time {font-size:9px;color:var(--text-3);}
.timeline-empty,.timeline-legacy {margin:16px 0;font-size:10px;color:var(--text-3);line-height:1.8;}
.timeline-more {display:block;margin:15px auto;}
</style>
