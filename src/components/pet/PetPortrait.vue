<script setup>
// 右侧小世界：只展示当前对话的穿戴、动作和真实状态，随机小动作不改变聊天或全局桌宠。
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { store, CRAB } from '../../store/index.js';
import { referenceOf, petReferenceStatus } from '../../lib/petReference.js';
import { petForThread } from '../../lib/pet.js';
import { moodOf, moodByKey } from '../../lib/meanwhile.js';
import { momentsOf, momentText } from '../../lib/moment.js';
import { todayYmd } from '../../lib/dates.js';
import { orientationFacts } from "../../lib/roleOrientation.js";
import OrientationEditor from "./OrientationEditor.vue";
import Icon from "../Icon.vue";
import SelfMemo from "./SelfMemo.vue";
import PixelPet from './PixelPet.vue';
const props = defineProps({ role:Object, thread:Object, work:String, working:Boolean });
const selected = computed(() => petForThread(props.thread, props.role?.id));
const kind = computed(() => selected.value || (props.role?.id === CRAB ? 'crab' : 'octopus'));
const kindName = computed(() => kind.value === 'crab' ? '小螃蟹' : '小章鱼');
const savedReference = computed(()=>{const m=referenceOf(props.role?.id);return m && !['deleted','obsolete','pending'].includes(m.status) ? m : null;});
const holiday = computed(() => store.settings.appearance?.theme === 'christmas');
const now = ref(Date.now()), preview = ref(null), stage = ref(null), shown = ref(true), foreground = ref(!document.hidden);
const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)'), reduced = ref(reducedQuery.matches);
const animated = computed(() => shown.value && foreground.value && !reduced.value);
const mood = computed(() => { void now.value; return moodOf(props.role?.id, todayYmd()); });
const moodText = computed(() => mood.value ? [moodByKey(mood.value.key)?.name || mood.value.key, mood.value.text].filter(Boolean).join(' · ') : '');
const orientation = computed(()=>orientationFacts(props.role,props.thread));
const editingOrientation = ref(false);
const moments = computed(() => { void now.value; return momentsOf(props.role?.id).slice(-3); });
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
  <header class="portrait-heading"><span>LITTLE WORLD</span><small>{{ kindName }}</small></header>
  <div ref="stage" class="portrait-stage" :class="{ winter:holiday }">
   <i class="pixel-spark spark-one" aria-hidden="true"/><i class="pixel-spark spark-two" aria-hidden="true"/>
   <div class="portrait-character" :class="{ wandering:state==='walk' && animated }" :style="{'--body-shift':kind==='crab'?'-39px':'-30px'}" role="img" :aria-label="kindName + (holiday ? '戴着圣诞帽和围巾' : '的日常形象')">
    <PixelPet :key="kind" :kind="kind" :state="state" :scale="6" :paused="!animated" @done="clearPreview"/>
   </div>
   <span class="portrait-caption">{{ holiday ? '圣诞帽 · 围巾' : '日常轻装' }}</span>
  </div>
  <article class="portrait-now" aria-label="此刻定位记忆卡片"><header class="now-heading"><span>RIGHT NOW</span><button class="orientation-edit" aria-label="编辑此刻定位" @click="editingOrientation=true"><Icon name="edit" :size="14"/></button></header>
   <h3 class="orientation-name">{{ orientation.name }}</h3>
   <p v-if="orientation.companion" class="orientation-companion">在栖所，和 {{ orientation.companion }} 一起。</p>
   <dl><div><dt>模型</dt><dd>{{ orientation.model }}</dd></div><div><dt>通道</dt><dd>{{ orientation.mode }}</dd></div><div v-if="orientation.form"><dt>模样</dt><dd>{{ orientation.form }} · {{ orientation.outfit }}<span v-if="!selected">（聊天中隐藏）</span></dd></div><div v-if="moodText"><dt>心情</dt><dd>{{ moodText }}</dd></div></dl>
   <p v-if="orientation.note" class="orientation-anchor">{{ orientation.note }}</p>
   <p v-if="role.signature" class="orientation-signature">{{ role.signature }}</p>
   <div v-if="moments.length" class="orientation-moments"><span>ON MY MIND</span><ul class="portrait-moments" aria-label="小机记在此刻的小事"><li v-for="moment in moments" :key="moment.id">{{ momentText(moment) }}</li></ul></div>
  </article>
  <SelfMemo :role="role"/>
  <OrientationEditor :open="editingOrientation" :role="role" @close="editingOrientation=false"/>
  <p class="portrait-reference" role="status">{{ petReferenceStatus.saving[role.id] ? '正在保存形象参考…' : petReferenceStatus.errors[role.id] ? '形象图片暂未保存' : savedReference ? savedReference.access==='pinned' ? '形象说明已常驻 · 图片按需读取' : savedReference.petReference.pinSkipped==='full' ? '常驻已满 · 形象参考保存在记忆中' : '形象参考已存入记忆 · 图片按需读取' : '' }}</p>
 </section>
</template>

<style scoped>
.portrait-reference {margin:9px 0 0;font-size:9px;line-height:1.6;color:var(--shell-muted);}
.pet-portrait {margin:0 0 18px;color:var(--shell-ink);font-family:var(--font);}
.portrait-heading,.now-heading {display:flex;align-items:center;justify-content:space-between;gap:10px;}
.portrait-heading {margin-bottom:10px;}
.portrait-heading > span,.now-heading > span:first-child {font-size:9px;letter-spacing:1.5px;color:var(--shell-muted);}
.portrait-heading small {font-size:10px;color:var(--shell-muted);}
.portrait-stage {position:relative;display:flex;justify-content:center;align-items:flex-end;height:160px;padding-bottom:28px;border:1px solid var(--shell-line);border-radius:4px;background:color-mix(in srgb,var(--card) 76%,var(--shell-paper));overflow:hidden;}
.portrait-stage::after {content:'';position:absolute;bottom:52px;left:18%;right:18%;height:1px;background:var(--shell-line);pointer-events:none;}
.portrait-character {position:relative;z-index:1;display:block;flex:none;width:192px;height:120px;padding:0;border:0;background:none;color:inherit;cursor:default;}
.portrait-character :deep(.pixel-pet) {transform:translateX(var(--body-shift));}
.portrait-caption {position:absolute;bottom:10px;left:10px;right:10px;text-align:center;font-size:9px;color:var(--shell-muted);letter-spacing:.4px;}
.pixel-spark {position:absolute;width:5px;height:5px;background:var(--shell-orange);opacity:.65;}
.spark-one {left:23%;top:28%;}.spark-two {right:24%;top:44%;width:3px;height:3px;opacity:.4;}
.winter .spark-one {background:#bda16c;}.winter .spark-two {background:#b96f59;}
.wandering {animation:portrait-stroll 3.2s ease-in-out both;}
@keyframes portrait-stroll {0%,100%{transform:translateX(0)}45%{transform:translateX(-24px)}70%{transform:translateX(12px)}}
.portrait-now {margin-top:14px;padding:13px 14px 15px;border:1px solid var(--shell-line);border-radius:12px;background:color-mix(in srgb,var(--card) 64%,var(--shell-paper));}
.orientation-edit {display:grid;place-items:center;width:28px;height:28px;margin:-7px -7px -7px 0;border:0;border-radius:50%;background:transparent;color:var(--shell-muted);}
.orientation-name {margin:13px 0 0;font-size:14px;font-weight:500;overflow-wrap:anywhere;}
.orientation-companion {margin:5px 0 0;font-size:10px;line-height:1.7;color:var(--shell-muted);}
.orientation-anchor {margin:12px 0 0;padding-top:11px;border-top:1px dashed var(--shell-line);font-size:12px;line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere;}
.orientation-signature {margin:10px 0 0;font-size:10px;line-height:1.8;color:var(--shell-muted);overflow-wrap:anywhere;}
.orientation-moments {margin-top:13px;padding-top:11px;border-top:1px dashed var(--shell-line);}
.orientation-moments > span {font-size:8px;letter-spacing:1.3px;color:var(--shell-muted);}
.orientation-moments .portrait-moments {margin-top:7px;}
.pet-hidden {font-size:9px;color:var(--shell-muted);}
.portrait-now dl {margin:11px 0 0;}
.portrait-now dl > div {display:flex;gap:16px;margin-top:7px;font-size:11px;line-height:1.7;}
.portrait-now dt {flex:none;color:var(--shell-muted);}
.portrait-now dd {margin:0;min-width:0;overflow-wrap:anywhere;}
.portrait-moments {margin:11px 0 0;padding:0;list-style:none;}
.portrait-moments li {position:relative;margin-top:6px;padding-left:11px;font-size:10px;line-height:1.8;overflow-wrap:anywhere;color:var(--shell-muted);}
.portrait-moments li::before {content:'';position:absolute;left:1px;top:8px;width:3px;height:3px;border-radius:50%;background:var(--shell-orange);}
@media(prefers-reduced-motion:reduce){.wandering {animation:none;}}
</style>
