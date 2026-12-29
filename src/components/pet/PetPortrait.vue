<script setup>
// 右侧小世界：只展示当前对话的穿戴、动作和真实状态，随机小动作不改变聊天或全局桌宠。
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { store } from '../../store/index.js';
import { petForThread } from '../../lib/pet.js';
import { currentMoodOf } from '../../lib/meanwhile.js';
import MoodStatusCard from '../meanwhile/MoodStatusCard.vue';
import MoodTimeline from '../meanwhile/MoodTimeline.vue';
import { orientationFacts } from "../../lib/roleOrientation.js";
import SelfMemo from "./SelfMemo.vue";
import PixelPet from './PixelPet.vue';
const props = defineProps({ role:Object, thread:Object, work:String, working:Boolean });
const kind = computed(() => petForThread(props.thread, props.role?.id, { requireConfigured: true }));
const kindName = computed(() => kind.value === 'crab' ? '小螃蟹' : kind.value === 'octopus' ? '小章鱼' : '');
const holiday = computed(() => store.settings.appearance?.theme === 'christmas');
const now = ref(Date.now()), preview = ref(null), stage = ref(null), shown = ref(true), foreground = ref(!document.hidden);
const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)'), reduced = ref(reducedQuery.matches);
const animated = computed(() => !!kind.value && shown.value && foreground.value && !reduced.value);
const mood = computed(() => { void now.value; return currentMoodOf(props.role?.id); });
const orientation = computed(()=>orientationFacts(props.role,props.thread));
// 模型名称只做展示精简，完整配置仍供记忆与调用使用。
const modelLabel = computed(()=>orientation.value.model.replace(/[（(][^（）()]*[）)]/g,'').trim());
const moodTimelineOpen=ref(false);
const state = computed(() => props.work || (props.working ? 'wait' : preview.value || ({night:'m-night',ebb:'m-ebb'}[mood.value?.key]) || 'idle'));
let clock, wander, reset, observer, lastAction = '';
function clearPreview() { clearTimeout(reset); preview.value = null; }
function play(action) {
 if (props.work || props.working) return;
 clearPreview(); preview.value = action;
 reset = setTimeout(clearPreview, action === 'walk' ? 3200 : 4000);
}
function onVisibility() { foreground.value = !document.hidden; }
function onMotion() { reduced.value = reducedQuery.matches; }
watch(stage, element => { observer?.disconnect(); if (element) observer?.observe(element); });
watch(() => [props.role?.id, kind.value, props.work, props.working, animated.value], clearPreview);
function scheduleWander() {
 clearTimeout(wander);
 wander = setTimeout(() => {
  if (animated.value && !props.work && !props.working && !preview.value && !['night','ebb'].includes(mood.value?.key)) {
   const actions = ['bubble','walk','happy','read','think'].filter(action => action !== lastAction);
   lastAction = actions[Math.floor(Math.random() * actions.length)]; play(lastAction);
  }
  scheduleWander();
 }, 7000 + Math.random() * 5000);
}
onMounted(() => {
 clock = setInterval(() => { now.value = Date.now(); }, 30000);
 scheduleWander();
 observer = new IntersectionObserver(entries => { shown.value = entries[0]?.isIntersecting !== false; });
 if (stage.value) observer.observe(stage.value);
 document.addEventListener('visibilitychange', onVisibility); reducedQuery.addEventListener('change', onMotion);
});
onBeforeUnmount(() => { clearInterval(clock); clearTimeout(wander); clearTimeout(reset); observer?.disconnect(); document.removeEventListener('visibilitychange', onVisibility); reducedQuery.removeEventListener('change', onMotion); });
</script>

<template>
 <section class="pet-portrait" :aria-label="role.name + '的桌宠和此刻状态'">
  <header class="portrait-heading"><span>LITTLE WORLD</span><small>STATUS</small></header>
  <article class="portrait-profile">
   <header class="profile-identity"><div><h3>{{ orientation.name }}</h3><small v-if="role.nickname">{{ role.nickname }}</small>
    <input v-model="role.signature" class="profile-signature" aria-label="个性签名" placeholder="添加个性签名" maxlength="20" @change="role.sigUpdatedAt = Date.now()" /></div><span v-if="kind">{{ kindName }}</span></header>
   <div v-if="kind" ref="stage" class="portrait-stage" :class="{ winter:holiday }">
    <i class="pixel-spark spark-one" aria-hidden="true"/><i class="pixel-spark spark-two" aria-hidden="true"/>
    <div class="portrait-character" :class="{ wandering:state==='walk' && animated }" :style="{'--body-shift':kind==='crab'?'-39px':'-30px'}" role="img" :aria-label="kindName + (holiday ? '戴着圣诞帽和围巾' : '的日常形象')"><PixelPet :key="kind" :kind="kind" :state="state" :scale="6" :paused="!animated" @done="clearPreview"/></div>
   </div>
   <footer class="profile-model"><span>{{ orientation.mode }}</span><p>{{ modelLabel }}</p></footer>
  </article>
  <MoodStatusCard class="portrait-mood" :who="role.id" @open="moodTimelineOpen=true"/>
  <MoodTimeline :open="moodTimelineOpen" :who="role.id" @close="moodTimelineOpen=false"/>
  <SelfMemo :role="role"/>
 </section>
</template>

<style scoped>
.pet-portrait {margin:0 0 18px;color:var(--shell-ink);font-family:var(--font);}
.portrait-heading {display:flex;align-items:center;justify-content:space-between;gap:10px;}
.portrait-heading {margin-bottom:10px;}
.portrait-heading > span {font-size:9px;letter-spacing:1.5px;color:var(--shell-muted);}
.portrait-heading small {font-size:10px;color:var(--shell-muted);}
.portrait-profile {border:1px solid var(--shell-line);border-radius:16px;background:color-mix(in srgb,var(--card) 82%,var(--shell-paper));overflow:hidden;}
.profile-identity {display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 16px 0;}
.profile-identity h3 {margin:0;font-size:15px;font-weight:500;overflow-wrap:anywhere;}
.profile-identity > div {min-width:0;flex:1;padding-bottom:10px;}
.profile-signature {display:block;width:100%;background:transparent;border:0;padding:0;font:inherit;}
.profile-identity small, .profile-signature {margin:6px 0 0;font-size:12px;line-height:1.7;color:var(--shell-muted);overflow-wrap:anywhere;white-space:pre-wrap;}
.profile-identity > span {padding-top:3px;flex:none;font-size:9px;color:var(--shell-muted);}
.portrait-stage {position:relative;display:flex;justify-content:center;align-items:flex-end;height:154px;padding-bottom:12px;overflow:hidden;}
.profile-model {display:flex;align-items:baseline;gap:10px;padding:11px 15px 13px;border-top:1px solid var(--shell-line);}
.profile-model > span {flex:none;font-size:9px;color:var(--shell-muted);}
.profile-model > p {margin:0;font-size:10px;line-height:1.7;overflow-wrap:anywhere;min-width:0;}
.portrait-mood {margin-top:12px;}
.portrait-stage::after {content:'';position:absolute;bottom:36px;left:18%;right:18%;height:1px;background:var(--shell-line);pointer-events:none;}
.portrait-character {position:relative;z-index:1;display:block;flex:none;width:192px;height:120px;padding:0;border:0;background:none;color:inherit;cursor:default;}
.portrait-character :deep(.pixel-pet) {transform:translateX(var(--body-shift));}
.pixel-spark {position:absolute;width:5px;height:5px;background:var(--shell-orange);opacity:.65;}
.spark-one {left:23%;top:28%;}.spark-two {right:24%;top:44%;width:3px;height:3px;opacity:.4;}
.winter .spark-one {background:#bda16c;}.winter .spark-two {background:#b96f59;}
.wandering {animation:portrait-stroll 3.2s ease-in-out both;}
@keyframes portrait-stroll {0%,100%{transform:translateX(0)}45%{transform:translateX(-24px)}70%{transform:translateX(12px)}}
@media(prefers-reduced-motion:reduce){.wandering {animation:none;}}
</style>
