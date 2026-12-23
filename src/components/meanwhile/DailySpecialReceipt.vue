<script setup>
import { computed, ref } from 'vue';
import DailySpecialArt from './DailySpecialArt.vue';
import Sheet from '../Sheet.vue';
import { planItemsOn } from '../../lib/meanwhile.js';
const props = defineProps({ card: { type: Object, required: true }, compact: Boolean });
const expanded = ref(false);
// 旧版没有任务快照时才读当天实际任务；新小单永远使用生成时的系统快照。
const tasks = computed(() => Array.isArray(props.card.tasks) ? props.card.tasks : props.card.chatReceipt ? null : planItemsOn(props.card.date).map(p => ({ id:p.key, text:p.text, done:!!p.doneAt })));
const completed = computed(() => tasks.value?.filter(p => p.done).length || 0);
</script>

<template>
 <button v-if="compact" class="special-mini" aria-label="查看完整每日小单" @click="expanded=true">
  <span class="mini-top">DAILY SPECIAL <time>{{ card.date.slice(5).replace('-','.') }}</time></span>
  <strong>{{ card.spec.title }}</strong>
  <DailySpecialArt :drink="card.spec.drink" :dessert="card.spec.dessert"/>
  <span class="mini-names">{{ card.spec.drink.name }} <i>＋</i> {{ card.spec.dessert.name }}</span>
  <span v-if="card.spec.tomorrow" class="mini-note">留给明天 · {{ card.spec.tomorrow }}</span>
  <span class="mini-bottom"><span v-if="tasks">今日任务 {{ completed }}/{{ tasks.length }}</span><span>展开小单 ↗</span></span>
 </button>
 <div v-else class="special-receipt">
  <h3 class="special-title">{{ card.spec.title }}</h3>
  <p v-if="card.spec.mood" class="special-mood">{{ card.spec.mood }}</p>
  <DailySpecialArt :drink="card.spec.drink" :dessert="card.spec.dessert"/>
  <div class="special-pair"><div><h4>{{ card.spec.drink.name }}</h4><p>{{ card.spec.drink.description }}</p></div><div><h4>{{ card.spec.dessert.name }}</h4><p>{{ card.spec.dessert.description }}</p></div></div>
  <div class="special-story"><span>THE PAIRING</span><p>{{ card.spec.story }}</p></div>
  <div v-if="card.spec.events?.length" class="special-story special-events"><span>A LITTLE OF TODAY</span><ul><li v-for="(event,i) in card.spec.events" :key="i">{{ event }}</li></ul></div>
  <div v-if="card.spec.tomorrow" class="special-story special-tomorrow"><span>FOR TOMORROW</span><p>{{ card.spec.tomorrow }}</p></div>
  <div class="special-story special-tasks"><div class="tasks-heading"><span>TODAY'S CHECKLIST</span><small v-if="tasks">{{ completed }} / {{ tasks.length }}</small></div>
   <ul v-if="tasks?.length"><li v-for="(task,i) in tasks" :key="task.id || i" :class="{done:task.done}"><span class="task-check" aria-hidden="true">{{ task.done ? '✓' : '' }}</span><span>{{ task.text }}</span><small>{{ task.done ? '已完成' : '未完成' }}</small></li></ul>
   <p v-else class="task-empty">{{ tasks ? '这一天没有安排任务。' : '当天任务尚未同步，暂不统计。' }}</p>
   <small class="task-source">系统记录 · 生成时已同步的完成情况</small>
  </div>
 </div>
 <Sheet v-if="compact" :open="expanded" title="每日小单" @close="expanded=false"><article class="receipt-paper"><div class="receipt-by">{{ card.date }} · {{ card.roleName }}</div><DailySpecialReceipt :card="card"/></article></Sheet>
</template>

<style scoped>
.special-receipt,.special-mini,.receipt-paper {--ticket:#fffdf5;--ticket-ink:#665747;--ticket-muted:#82715e;color:var(--ticket-ink);font-family:var(--font);}
.special-receipt {min-width:0;}
.special-title {margin:17px 0 5px;text-align:center;font-size:17px;font-weight:500;letter-spacing:.5px;overflow-wrap:anywhere;}
.special-mood {margin:0;text-align:center;font-size:10px;color:var(--ticket-muted);line-height:1.6;}
.special-pair {display:grid;grid-template-columns:1fr 1fr;gap:18px;}
.special-pair h4 {margin:0 0 6px;font-size:13px;font-weight:500;line-height:1.5;overflow-wrap:anywhere;}
.special-pair p {margin:0;color:var(--ticket-muted);font-size:11px;line-height:1.8;overflow-wrap:anywhere;}
.special-story {margin-top:18px;padding-top:15px;border-top:1px dashed #b19b7b55;}
.special-story > span,.tasks-heading > span {font-size:8px;letter-spacing:1.7px;color:var(--ticket-muted);}
.special-story p,.special-story li {margin:9px 0 0;font-size:12px;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere;}
.special-events ul {margin:0;padding-left:15px;}
.special-tomorrow p {font-size:13px;}
.tasks-heading {display:flex;align-items:center;justify-content:space-between;gap:10px;}
.tasks-heading small,.task-source {font-size:9px;color:var(--ticket-muted);}
.special-tasks ul {list-style:none;margin:10px 0;padding:0;}
.special-tasks li {display:flex;align-items:baseline;gap:8px;font-size:11px;}
.task-check {flex-shrink:0;position:relative;top:2px;display:grid;place-items:center;width:12px;height:12px;border:1px solid #b19b7b80;border-radius:2px;font-size:11px;line-height:1;}
.special-tasks li > span:nth-child(2) {flex:1;min-width:0;}
.special-tasks li > small {flex-shrink:0;font-size:9px;color:var(--ticket-muted);}
.done .task-check {background:#e7eadb;color:#778366;}
.task-source {display:block;margin-top:10px;line-height:1.7;}
.special-story .task-empty {font-size:11px;color:var(--ticket-muted);}
.special-mini {display:block;text-align:left;max-width:100%;width:254px;padding:15px 16px 12px;background:var(--ticket);border:1px solid #b7a17e40;border-radius:3px 3px 10px 3px;box-shadow:0 3px 12px #6b4c2c0b;cursor:pointer;}
.mini-top {display:flex;justify-content:space-between;font-size:8px;letter-spacing:1.4px;color:var(--ticket-muted);}
.mini-top time {letter-spacing:.5px;}
.special-mini > strong {display:block;margin:12px 0 0;font-size:14px;font-weight:500;line-height:1.6;overflow-wrap:anywhere;}
.special-mini .special-art {margin-top:-6px;}
.mini-names {display:block;font-size:10px;line-height:1.8;overflow-wrap:anywhere;}
.mini-names i {font-style:normal;margin:0 3px;color:var(--ticket-muted);}
.mini-note {display:block;margin-top:9px;font-size:10px;line-height:1.8;color:var(--ticket-muted);overflow-wrap:anywhere;}
.mini-bottom {display:flex;justify-content:space-between;gap:8px;margin-top:12px;padding-top:9px;border-top:1px dashed #b19b7b55;font-size:8px;color:var(--ticket-muted);}
.mini-bottom > :last-child {margin-left:auto;}
.receipt-paper {padding:18px 20px 22px;background:var(--ticket);border:1px solid #b7a17e40;border-radius:3px;margin:10px 0;}
.receipt-by {font-size:10px;color:var(--ticket-muted);}
:root[data-theme=dark] :is(.special-receipt,.special-mini,.receipt-paper) {--ticket:#eee8da;--ticket-ink:#514737;--ticket-muted:#6f604e;}
:root[data-appearance=christmas] .special-mini {border-top:2px solid #a65949;}
</style>
