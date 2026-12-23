<script setup>
import { computed, reactive, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { store, uid, roleById, apiFor } from '../../store/index.js';
import { todayYmd } from '../../lib/dates.js';
import { specialDueDate } from '../../lib/dailySpecialCore.mjs';
import { specialSettings, specials, specialOn, specialStatus, specialRelayReady, generateSpecial, fetchSpecial } from '../../lib/dailySpecial.js';
import DailySpecialArt from './DailySpecialArt.vue';
import Sheet from '../Sheet.vue';
import Icon from '../Icon.vue';
const props = defineProps({ date: String, followLatest: Boolean });
const cfg = computed(specialSettings), role = computed(() => roleById(cfg.value.roleId));
const card = computed(() => specialOn(props.date) || (props.followLatest ? specials().filter(x => x.date <= props.date).sort((a,b)=>b.date.localeCompare(a.date))[0] : null));
const editing = ref(false), draft = reactive({}), settingError = ref(''), historyError = ref(''), now = ref(Date.now());
let clock; onMounted(()=>{clock=setInterval(()=>now.value=Date.now(),15000)});onBeforeUnmount(()=>clearInterval(clock));
const busy = computed(() => specialStatus.busy || (specialStatus.remoteState?.date === targetDate.value && specialStatus.remoteState?.busyUntil > now.value));
const targetDate = computed(() => {
 const due = specialDueDate(cfg.value, now.value);
 return props.followLatest && due && due < props.date && !specialOn(due) ? due : props.date;
});
const canMake = computed(() => !specialOn(targetDate.value) && (targetDate.value === todayYmd() || targetDate.value === specialDueDate({ ...cfg.value, enabled: true }, now.value)));
const error = computed(() => historyError.value || ((!specialStatus.errorDate || specialStatus.errorDate === targetDate.value) ? specialStatus.error : '') || (specialStatus.remoteState?.date === targetDate.value && specialStatus.remoteState?.revision === cfg.value.revision ? specialStatus.remoteState.error : ''));
const backend = computed(() => specialStatus.remote && specialStatus.remoteConfig?.revision === cfg.value.revision && (specialStatus.remoteState?.tickAt || 0) > now.value-7200000);
const sampleDrink = { name:'等待饮品',glass:'coupe',color:'#e4d5b2',topColor:'#fbf5e7',fill:.65,ice:false,foam:false,bubbles:false,garnish:'none',straw:false };
const sampleDessert = { name:'等待甜点',kind:'pudding',color:'#dbc498',creamColor:'#fff6e1',topping:'none' };
const dateLabel = date => date?.replaceAll('-','.');
function openSettings(){Object.assign(draft,cfg.value,{enabled:cfg.value.since?cfg.value.enabled:true});settingError.value='';editing.value=true;}
async function saveSettings(){
 if(!roleById(draft.roleId)){settingError.value='选一位来做小单的小机';return;}
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(draft.time||'')){settingError.value='请填正确的时间';return;}
 const previous=cfg.value,changed=previous.roleId!==draft.roleId||previous.time!==draft.time||!previous.enabled;
 store.settings.dailySpecial={enabled:!!draft.enabled,roleId:draft.roleId,time:draft.time,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Shanghai',since:changed||!previous.since?Date.now():previous.since,revision:uid()};
 editing.value=false;specialStatus.error='';specialStatus.errorDate='';
 if(specialRelayReady()){
  const {syncNow,checkInbox,wakeStatus}=await import('../../lib/wake.js');await syncNow();await checkInbox(true);
  if(wakeStatus.error)specialStatus.error='后台安排还没同步成功：'+wakeStatus.error;
 }
}
async function make(){if(!cfg.value.since || !role.value){openSettings();return;}await generateSpecial(targetDate.value).catch(()=>{});}
watch(()=>[props.date,specialStatus.remote],()=>{const date=props.date;historyError.value='';if(date<=todayYmd())fetchSpecial(date).catch(()=>{if(props.date===date)historyError.value='这天的小单暂时没取到，请稍后再看';});},{immediate:true});
</script>

<template>
 <section class="daily-special" aria-label="每日饮品与甜点小单" :aria-busy="busy">
  <header class="special-head"><span>DAILY SPECIAL</span><button class="special-settings" aria-label="小单设置" :disabled="busy" @click="openSettings"><Icon name="settings" :size="16"/></button></header>
  <div class="special-date"><span>{{ dateLabel(card?.date || targetDate) }}</span><span>{{ card ? card.roleName : role?.name || '选择小机' }}</span></div>
  <template v-if="card">
   <h3 class="special-title">{{ card.spec.title }}</h3>
   <p v-if="card.spec.mood" class="special-mood">{{ card.spec.mood }}</p>
   <DailySpecialArt :drink="card.spec.drink" :dessert="card.spec.dessert"/>
   <div class="special-pair"><div><h4>{{ card.spec.drink.name }}</h4><p>{{ card.spec.drink.description }}</p></div><div><h4>{{ card.spec.dessert.name }}</h4><p>{{ card.spec.dessert.description }}</p></div></div>
   <div class="special-story"><span>A NOTE FOR TODAY</span><p>{{ card.spec.story }}</p></div>
  </template>
  <template v-else>
   <DailySpecialArt class="sample" :drink="sampleDrink" :dessert="sampleDessert"/>
   <p class="special-empty">{{ busy ? '正在想今天适合哪一杯……' : date > todayYmd() ? '这一天还没到，小单会慢慢到来。' : date < todayYmd() ? '这一天还没有留下小单。' : '一杯饮品，一份甜点，留住今天的心情。' }}</p>
   <small class="sample-note">杯型、配色与搭配会由小机决定</small>
  </template>
  <p v-if="error" class="special-error" role="status">{{ error }}</p>
  <div v-if="canMake" class="special-actions"><button :disabled="busy || (!!cfg.since && !!role && !apiFor(null,role))" @click="make">{{ busy ? '正在准备' : !cfg.since || !role ? '选择小机' : error ? '重新试一次' : card ? '为今天做一张' : '现在生成' }}</button></div>
  <footer class="special-footer"><span v-if="cfg.enabled">每天 {{ cfg.time }} · {{ backend ? '后台已安排' : specialRelayReady() ? '等待后台运行' : '打开栖所时自动补做' }}</span><button v-else @click="openSettings">设置每日小单</button></footer>
  <p v-if="cfg.enabled && specialRelayReady() && !specialStatus.remote" class="special-hint">后台定时需要最新版中转；现在生成仍可使用。</p>
 </section>
 <Sheet :open="editing" title="每日小单" @close="editing=false">
  <div class="special-options">
   <label>由谁来做<select v-model="draft.roleId"><option v-for="r in store.roles" :key="r.id" :value="r.id">{{ r.name }}</option></select></label>
   <label>每天的时间<input v-model="draft.time" type="time"/></label>
   <label class="switch-row">自动留一张小单<input v-model="draft.enabled" type="checkbox" class="sw"/></label>
   <p>每天一张，由选中的小机按当天心情和记录来搭配。时间按 {{ Intl.DateTimeFormat().resolvedOptions().timeZone }}，生成跨过午夜也归到原来的那一天。</p>
   <p v-if="!specialRelayReady()">连接后台定时后，关掉页面也能收到；暂未连接时，会在下次打开栖所时补做。</p>
   <p v-if="settingError" class="special-error">{{ settingError }}</p>
   <button class="btn" @click="saveSettings">保存</button>
  </div>
 </Sheet>
</template>

<style scoped>
.daily-special { --ticket:#fffdf5;--ticket-ink:#665747;--ticket-muted:#82715e; position:relative;min-width:0;margin:0 0 30px;padding:20px 20px 17px;color:var(--ticket-ink);background:var(--ticket);border:1px solid #b7a17e2e;border-radius:3px;box-shadow:0 6px 20px #6b4c2c0b;font-family:var(--font); }
.daily-special::after { content:'';position:absolute;left:-1px;right:-1px;bottom:-6px;height:6px;background:linear-gradient(135deg,var(--ticket) 25%,transparent 25%) -3px 0/8px 8px,linear-gradient(225deg,var(--ticket) 25%,transparent 25%) -3px 0/8px 8px;pointer-events:none; }
.special-head {display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:9px;letter-spacing:2px;}
.special-settings {display:grid;place-items:center;border:0;background:none;color:var(--ticket-muted);padding:6px;margin:-6px -6px -6px 0;min-width:30px;min-height:30px;}
.special-date {display:flex;justify-content:space-between;gap:8px;margin-top:12px;padding-bottom:12px;border-bottom:1px dashed #b19b7b55;color:var(--ticket-muted);font-size:10px;}
.special-title {margin:17px 0 5px;text-align:center;font-size:17px;font-weight:500;letter-spacing:.5px;overflow-wrap:anywhere;}
.special-mood {margin:0;text-align:center;font-size:10px;color:var(--ticket-muted);line-height:1.6;}
.special-art {margin:2px 0 0;}
.special-pair {display:grid;grid-template-columns:1fr 1fr;gap:18px;}
.special-pair h4 {margin:0 0 6px;font-size:13px;font-weight:500;line-height:1.5;overflow-wrap:anywhere;}
.special-pair p {margin:0;color:var(--ticket-muted);font-size:11px;line-height:1.8;overflow-wrap:anywhere;}
.special-story {margin-top:20px;padding-top:17px;border-top:1px dashed #b19b7b55;}
.special-story > span {font-size:8px;letter-spacing:1.7px;color:var(--ticket-muted);}
.special-story p {margin:9px 0 0;font-size:12px;line-height:1.95;white-space:pre-wrap;overflow-wrap:anywhere;}
.special-footer {margin-top:18px;padding-top:12px;border-top:1px dashed #b19b7b55;font-size:9px;color:var(--ticket-muted);text-align:center;}
.special-footer button {border:0;background:none;color:inherit;font:inherit;padding:3px 8px;}
.special-empty {margin:0;font-size:12px;line-height:1.8;text-align:center;}
.sample {opacity:.55;}
.sample-note {display:block;margin:7px 0;text-align:center;color:var(--ticket-muted);font-size:9px;}
.special-actions {display:flex;justify-content:center;margin-top:17px;}
.special-actions button {border:1px solid #b6a08170;border-radius:20px;padding:8px 17px;background:transparent;color:var(--ticket-ink);font:11px var(--font);}
.special-actions button:disabled {opacity:.5;}
.special-error {font-size:11px;line-height:1.7;color:#ad5143;overflow-wrap:anywhere;}
.special-hint {margin:8px 0 0;color:var(--ticket-muted);font-size:9px;line-height:1.6;text-align:center;}
.special-options label {display:flex;align-items:center;justify-content:space-between;gap:15px;margin:16px 0;font-size:13px;}
.special-options select,.special-options input[type=time] {max-width:65%;min-height:38px;border:1px solid var(--line);border-radius:10px;padding:7px 10px;background:var(--card-2);color:var(--text);font:inherit;}
.special-options p {font-size:12px;line-height:1.8;color:var(--text-3);}
.special-options > .btn {display:block;margin:20px 0 0 auto;}
:root[data-theme=dark] .daily-special {--ticket:#eee8da;--ticket-ink:#514737;--ticket-muted:#6f604e;}
:root[data-appearance=christmas] .daily-special {border-top:2px solid #a65949;}
:root[data-appearance=christmas] .special-head {color:#a25442;}
</style>
