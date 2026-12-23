<script setup>
// 右侧小世界：只展示当前对话的穿戴、动作和真实状态，试动作不改变聊天或全局桌宠。
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { store, CRAB } from '../../store/index.js';
import { petForThread } from '../../lib/pet.js';
import { moodOf, moodByKey } from '../../lib/meanwhile.js';
import { momentsOf, momentText } from '../../lib/moment.js';
import { todayYmd } from '../../lib/dates.js';
import PixelPet from './PixelPet.vue';
const props = defineProps({ role:Object, thread:Object, work:String, working:Boolean });
const selected = computed(() => petForThread(props.thread, props.role?.id));
const kind = computed(() => selected.value || (props.role?.id === CRAB ? 'crab' : 'octopus'));
const kindName = computed(() => kind.value === 'crab' ? '小螃蟹' : '小章鱼');
const holiday = computed(() => store.settings.appearance?.theme === 'christmas');
const now = ref(Date.now()), preview = ref(null), stage = ref(null), shown = ref(true), foreground = ref(!document.hidden);
const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)'), reduced = ref(reducedQuery.matches);
const animated = computed(() => shown.value && foreground.value && !reduced.value);
const mood = computed(() => { void now.value; return moodOf(props.role?.id, todayYmd()); });
const moodText = computed(() => mood.value ? [moodByKey(mood.value.key)?.name || mood.value.key, mood.value.text].filter(Boolean).join(' · ') : '今天还没记心情');
const moments = computed(() => { void now.value; return momentsOf(props.role?.id).slice(-3); });
const activity = computed(() => ({think:'正在想怎么回复',type2:'正在回复你',type4:'正在认真写回复',tool:'正在使用工具',error:'上一条回复遇到了问题'}[props.work] || (props.working ? '等下一段回复' : '没有进行中的回复')));
const state = computed(() => props.work || (props.working ? 'wait' : preview.value || ({night:'m-night',ebb:'m-ebb'}[mood.value?.key]) || 'idle'));
const actionLabel = computed(() => ({walk:'走两步',happy:'挥挥手',bubble:'吐个泡泡',read:'翻翻书',think:'想一想'}[preview.value] || ''));
let clock, wander, reset, observer, step = 0;
function clearPreview() { clearTimeout(reset); preview.value = null; }
function play(action) {
 if (props.work || props.working) return;
 clearPreview(); preview.value = action;
 reset = setTimeout(clearPreview, action === 'walk' ? 3200 : 4000);
}
function onVisibility() { foreground.value = !document.hidden; }
function onMotion() { reduced.value = reducedQuery.matches; }
watch(() => [props.role?.id, kind.value, props.work, props.working, animated.value], clearPreview);
onMounted(() => {
 clock = setInterval(() => { now.value = Date.now(); }, 30000);
 wander = setInterval(() => {
  if (!animated.value || props.work || props.working || preview.value || ['night','ebb'].includes(mood.value?.key)) return;
  play(['bubble','walk','happy'][step++ % 3]);
 }, 9000);
 observer = new IntersectionObserver(entries => { shown.value = entries[0]?.isIntersecting !== false; });
 if (stage.value) observer.observe(stage.value);
 document.addEventListener('visibilitychange', onVisibility); reducedQuery.addEventListener('change', onMotion);
});
onBeforeUnmount(() => { clearInterval(clock); clearInterval(wander); clearTimeout(reset); observer?.disconnect(); document.removeEventListener('visibilitychange', onVisibility); reducedQuery.removeEventListener('change', onMotion); });
</script>

<template>
 <section class="pet-portrait" :aria-label="role.name + '的桌宠和此刻状态'">
  <header class="portrait-heading"><span>LITTLE WORLD</span><small>{{ kindName }}</small></header>
  <div ref="stage" class="portrait-stage" :class="{ winter:holiday }">
   <i class="pixel-spark spark-one" aria-hidden="true"/><i class="pixel-spark spark-two" aria-hidden="true"/>
   <button class="portrait-character" :class="{ wandering:state==='walk' && animated }" :style="{'--body-shift':kind==='crab'?'-39px':'-30px'}" :disabled="!!work || working" aria-label="和桌宠打招呼" @click="play('happy')">
    <PixelPet :key="kind" :kind="kind" :state="state" :scale="6" :paused="!animated" @done="clearPreview"/>
   </button>
   <span class="portrait-caption">{{ actionLabel ? actionLabel + ' · 动作预览' : holiday ? '圣诞帽 · 围巾' : '日常轻装' }}</span>
  </div>
  <div class="portrait-actions" aria-label="桌宠动作预览"><button v-for="[action,label] in [['happy','挥手'],['read','看书'],['walk','走两步']]" :key="action" :disabled="!!work || working" :aria-pressed="preview===action" @click="play(action)">{{ label }}</button></div>
  <div class="portrait-now"><div class="now-heading"><span>RIGHT NOW</span><span v-if="!selected" class="pet-hidden">桌宠未显示</span></div>
   <dl><div><dt>此刻</dt><dd>{{ activity }}</dd></div><div><dt>心情</dt><dd>{{ moodText }}</dd></div><div v-if="role.signature"><dt>签名</dt><dd>{{ role.signature }}</dd></div></dl>
   <ul v-if="moments.length" class="portrait-moments" aria-label="小机记在此刻的小事"><li v-for="moment in moments" :key="moment.id">{{ momentText(moment) }}</li></ul>
  </div>
 </section>
</template>

<style scoped>
.pet-portrait {margin:0 0 18px;color:var(--shell-ink);font-family:var(--font);}
.portrait-heading,.now-heading {display:flex;align-items:center;justify-content:space-between;gap:10px;}
.portrait-heading {margin-bottom:10px;}
.portrait-heading > span,.now-heading > span:first-child {font-size:9px;letter-spacing:1.5px;color:var(--shell-muted);}
.portrait-heading small {font-size:10px;color:var(--shell-muted);}
.portrait-stage {position:relative;display:flex;justify-content:center;align-items:flex-end;height:160px;padding-bottom:28px;border:1px solid var(--shell-line);border-radius:4px;background:color-mix(in srgb,var(--card) 76%,var(--shell-paper));overflow:hidden;}
.portrait-stage::after {content:'';position:absolute;bottom:52px;left:18%;right:18%;height:1px;background:var(--shell-line);pointer-events:none;}
.portrait-character {position:relative;z-index:1;display:block;flex:none;width:192px;height:120px;padding:0;border:0;background:none;color:inherit;cursor:pointer;touch-action:manipulation;}
.portrait-character :deep(.pixel-pet) {transform:translateX(var(--body-shift));}
.portrait-character:disabled {cursor:default;opacity:1;}
.portrait-character:focus-visible,.portrait-actions button:focus-visible {outline:2px solid var(--shell-orange);outline-offset:3px;}
.portrait-caption {position:absolute;bottom:10px;left:10px;right:10px;text-align:center;font-size:9px;color:var(--shell-muted);letter-spacing:.4px;}
.pixel-spark {position:absolute;width:5px;height:5px;background:var(--shell-orange);opacity:.65;}
.spark-one {left:23%;top:28%;}.spark-two {right:24%;top:44%;width:3px;height:3px;opacity:.4;}
.winter .spark-one {background:#bda16c;}.winter .spark-two {background:#b96f59;}
.wandering {animation:portrait-stroll 3.2s ease-in-out both;}
@keyframes portrait-stroll {0%,100%{transform:translateX(0)}45%{transform:translateX(-24px)}70%{transform:translateX(12px)}}
.portrait-actions {display:flex;justify-content:center;gap:8px;margin:10px 0 16px;}
.portrait-actions button {border:1px solid var(--shell-line);background:transparent;color:var(--shell-muted);border-radius:12px;padding:5px 12px;font:10px var(--font);min-height:28px;}
.portrait-actions button[aria-pressed=true] {background:var(--card);color:var(--shell-ink);}
.portrait-actions button:disabled {opacity:.4;}
.portrait-now {padding:12px 1px 14px;border-bottom:1px solid var(--shell-line);}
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
