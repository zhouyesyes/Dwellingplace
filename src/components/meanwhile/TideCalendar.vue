<script setup>
// 日常纸页日历；日期、心情、待续和记忆标记继续使用原来的数据。
// 每格：日期、当天挂待续的人（每人一个小圆点）、三个人的水温小图标、有没有记录（右上一个小点）。月初的空格放当月的「待续」
import { computed, ref } from "vue";
import DaySticker from "./DaySticker.vue";
import { todayYmd, MONTHS_EN } from "../../lib/dates.js";
import { moodByKey, moodsOn, postsOf, monthPlansOf, planItemsOn, whoList, whoInfo, ensureMeanwhile, isDayMarked, toggleDayMark } from "../../lib/meanwhile.js";
import { useDayMemories } from "../../lib/dayMemories.js";

const props = defineProps({ month: String, selected: String });
const emit = defineEmits(["select", "shift", "today", "plans", "mood"]);
const { starsOf } = useDayMemories({ load: true });

const WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]; // 周一开头
const today = todayYmd();
const y = computed(() => Number(props.month.slice(0, 4)));
const m = computed(() => Number(props.month.slice(5, 7)));
const lead = computed(() => (new Date(y.value, m.value - 1, 1).getDay() + 6) % 7);
const dayCount = computed(() => new Date(y.value, m.value, 0).getDate());
const pad = n => String(n).padStart(2, "0");

const recorded = computed(() => {
  const s = new Set();
  for (const p of postsOf()) if (p.date.startsWith(props.month)) s.add(p.date);
  for (const card of ensureMeanwhile().specials || []) if (card.date?.startsWith(props.month)) s.add(card.date);
  return s;
});
// 当天挂了待续的人，每人一个小圆点（按页面里的顺序，颜色是各自的标识色；这个人挂的全做完了就淡一点）
const planDots = date => {
  const ps = planItemsOn(date), order = whoList();
  return order.filter(w => ps.some(p => p.who === w)).map(w => ({ who: w, color: whoInfo(w).color, done: ps.filter(p => p.who === w).every(p => p.doneAt) }));
};
const cells = computed(() => Array.from({ length: dayCount.value }, (_, i) => {
  const d = i + 1, date = `${props.month}-${pad(d)}`;
  const order = whoList();
  const moods = moodsOn(date).sort((a, b) => order.indexOf(a.who) - order.indexOf(b.who)).map(x => ({ ...x, mood: moodByKey(x.key) })).filter(x => x.mood);
  return { d, date, moods, has: recorded.value.has(date), today: date === today, marked: isDayMarked(date), future: date > today, pdots: planDots(date), last: (lead.value + i + 1) % 7 === 0 };
}));
// 月末补满最后一周的空格，也画线，整张表四边都收口
const tail = computed(() => Array.from({ length: (7 - (lead.value + dayCount.value) % 7) % 7 }, (_, i) => i));
const tailLast = i => i === tail.value.length - 1;
const plans = computed(() => monthPlansOf(props.month));
const todo = computed(() => plans.value.slice(0, 3));
const monthEn = computed(() => MONTHS_EN[m.value - 1]);
const isThisMonth = computed(() => props.month === today.slice(0, 7));
const nameOf = who => whoInfo(who).name;
const drawing = ref("");
function circleSelected() {
  if (!props.selected) return;
  drawing.value = toggleDayMark(props.selected) ? props.selected : "";
}
// 略有重叠和错位的三笔，保留手写圈的起落，不使用整齐的几何圆。
const ringPaths = [
  'M36 11C39 23 20 32 7 24C-3 18 2 5 15 3C28 0 40 6 36 18C33 29 9 31 3 20',
  'M9 3C-3 9 0 24 13 28C26 33 42 22 39 11C36 0 16-2 6 7C-2 15 3 27 17 28',
  'M36 7C27-1 8 0 3 13C-2 24 18 32 31 25C43 19 40 4 27 2',
];
const label = c => `${m.value} 月 ${c.d} 日${c.pdots.length ? "，待续：" + c.pdots.map(x => nameOf(x.who)).join("、") : ""}${c.moods.length ? "，心情：" + c.moods.map(x => `${nameOf(x.who)}${x.mood.name}`).join("、") : ""}${c.has ? "，有记录" : ""}${c.marked ? "，已圈记" : ""}`;
</script>

<template>
  <section class="cal" aria-label="日常日历">
    <div class="paper-decor" aria-hidden="true">
      <svg class="garland" viewBox="0 0 600 55" preserveAspectRatio="none"><path d="M-10 4Q135 77 275 19Q402-18 610 31"/><path class="glint" d="M50 21l3 9m78 3 2 9m84-12 1 10m111-29 1 9m102-1 1 9m91 7-2 9"/></svg>
      <DaySticker v-if="!lead" name="gingerbread-bow" class="charm gingerbread" />
      <DaySticker name="velvet" class="charm bow" />
      <DaySticker name="pine" class="charm holly" />
      <DaySticker name="bell" class="charm bell" />
      <DaySticker v-if="!tail.length" name="bauble" class="charm bauble" />
    </div>
    <div class="head">
      <button class="nav" aria-label="上个月" @click="emit('shift', -1)">‹</button>
      <div class="ttl"><span class="edition">{{ y }} · OUR DAYS</span><h2 class="mo">{{ monthEn }}</h2></div>
      <button class="nav" aria-label="下个月" @click="emit('shift', 1)">›</button>
    </div>
    <div class="sub-ttl">
      <span class="ordinary-note">a little note for every day</span>
      <span class="holiday-note">little moments, warm wishes</span>
      <button v-if="!isThisMonth" class="back-today" @click="emit('today')">回到今天</button>
    </div>
    <div class="grid" role="group" aria-label="选择日期">
      <div v-for="w in WEEK" :key="w" class="wk">{{ w }}</div>
      <div v-for="i in lead" :key="'l'+i" class="blank" aria-hidden="true">
        <DaySticker v-if="i === lead" name="gingerbread-bow" class="calendar-sticker gingerbread-note" />
      </div>
      <button v-for="c in cells" :key="c.date" class="cell" :class="{ today: c.today, sel: c.date === selected, future: c.future, marked: c.marked, last: c.last }" :aria-label="label(c)" :aria-pressed="c.date === selected" @click="emit('select', c.date)">
        <span class="d">{{ c.d }}
          <svg v-if="c.marked || c.today" class="date-ring" :class="{ drawing: drawing === c.date, marked: c.marked }" viewBox="-4 -4 48 40" aria-hidden="true">
            <path v-for="(path, i) in ringPaths" :key="i" :d="path" pathLength="1" :style="{ '--stroke': i }" @animationend="i === 2 && (drawing = '')" />
          </svg>
        </span>
        <i v-if="c.has" class="dot" />
        <span v-if="c.pdots.length" class="pdots"><i v-for="x in c.pdots" :key="x.who" :class="{ done: x.done }" :style="{ background: x.color }" /></span>
        <span v-if="starsOf(c.date).length" class="stars"><i v-for="(col, j) in starsOf(c.date)" :key="j" :style="{ color: col }">✦</i></span>
        <span v-if="c.moods.length" class="ms" :class="`n${c.moods.length}`">
          <DaySticker v-for="x in c.moods" :key="x.id" :name="'mood-' + x.mood.key" :label="`${nameOf(x.who)}：${x.mood.name}`" @click.stop="emit('mood', x)" />
        </span>
        <span v-if="m === 12 && c.d === 25" class="holiday-day" aria-label="圣诞节">✧</span>
      </button>
      <div v-for="i in tail" :key="'t' + i" class="blank" :class="{ last: tailLast(i) }" aria-hidden="true">
        <DaySticker v-if="i === 0" name="bauble" class="calendar-sticker bauble-note" />
      </div>
    </div>
    <div v-if="selected" class="circle-tools">
      <span>{{ Number(selected.slice(5, 7)) }} / {{ Number(selected.slice(8)) }}</span>
      <button :aria-pressed="isDayMarked(selected)" @click="circleSelected">{{ isDayMarked(selected) ? '取消圈记' : '圈记这天' }}<svg viewBox="-4 -4 48 40" aria-hidden="true"><path :d="ringPaths[0]" /></svg></button>
    </div>
    <button class="todo" @click="emit('plans')">
      <b>Little plans <span>待续</span></b>
      <span v-for="p in todo" :key="p.id" class="ln" :class="{ done: p.doneAt }">{{ p.text }}</span>
      <span v-if="!plans.length" class="ln ph">写点接下来想做的</span><span class="add-plan" aria-hidden="true">＋</span>
    </button>
    <div class="paper-foot"><span>慢慢来，日子还有很多页。</span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v16M3 6l14 8M3 14 14 6"/></svg></div>
  </section>
</template>

<style scoped>
@font-face { font-family: 'Qisuo Days Script'; src: url('../../assets/fonts/christmas/days-script.woff') format('woff'); font-style: normal; font-weight: 400; font-display: swap; }
.cal {
  --paper: #fffdf7; --paper-line: #ae9c8345; --ink-cal: #584a3e; --cal-muted: #958473; --cal-accent: #b96749;
  --text-2: var(--cal-muted); --text-3: var(--cal-muted);
  position: relative; min-width: 0; padding: 26px 16px 15px; border-radius: 3px;
  color: var(--ink-cal); background: var(--paper);
  background-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%22140%22%20height%3D%22140%22%3E%3Cfilter%20id%3D%22n%22%3E%3CfeTurbulence%20type%3D%22fractalNoise%22%20baseFrequency%3D%22.7%22%20numOctaves%3D%223%22%20stitchTiles%3D%22stitch%22/%3E%3C/filter%3E%3Cpath%20fill%3D%22%23957957%22%20opacity%3D%22.07%22%20filter%3D%22url%28%23n%29%22%20d%3D%22M0%200h140v140H0z%22/%3E%3C/svg%3E"); background-size: 140px 140px;
  box-shadow: 0 2px 4px #553d2210, 0 15px 38px #553d2210, 0 0 0 1px #b3966e22;
  font-family: var(--font);
}
.cal::before { content: ''; position: absolute; top: -8px; left: calc(50% - 25px); width: 50px; height: 19px; background: #eacdaa77; transform: rotate(-3deg); }
.head { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.ttl { min-width: 0; text-align: center; }
.edition { display: block; font-size: 9px; letter-spacing: .18em; color: var(--cal-muted); }
.mo { margin: 5px 0 0; font-family: 'Qisuo Days Script', cursive; font-size: clamp(32px, 6cqi, 48px); font-weight: 400; letter-spacing: 0; line-height: 1.3; }
.nav { border: 0; background: none; font-size: 24px; line-height: 1; color: var(--ink-cal); width: 28px; min-height: 44px; padding: 0; flex: none; }
.sub-ttl { min-height: 25px; display: flex; justify-content: center; flex-wrap: wrap; align-items: center; gap: 9px; margin: 6px 0 20px; color: var(--cal-muted); font-size: 10px; letter-spacing: .04em; }
.back-today { border: 0; border-bottom: 1px solid var(--paper-line); background: none; color: var(--cal-accent); font-size: 11px; padding: 2px 3px; }
.grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); border-top: 1px solid var(--paper-line); border-left: 1px solid var(--paper-line); }
.wk { padding: 11px 0; text-align: center; font-size: 9px; color: var(--cal-muted); border-bottom: 1px solid var(--paper-line); }
.wk:nth-child(7) { border-right: 1px solid var(--paper-line); }
.cell, .blank { position: relative; min-width: 0; min-height: 58px; height: clamp(58px, 7.8cqi, 76px); border: 0; border-right: 1px solid var(--paper-line); border-bottom: 1px solid var(--paper-line); background: transparent; }
.cell { color: var(--ink-cal); text-align: right; padding: 0; font-family: inherit; transition: background-color .15s; }
.cell:hover { background: #d3b99116; }
.cell:focus-visible, .todo:focus-visible, .nav:focus-visible { outline: 2px solid var(--cal-accent); outline-offset: 3px; z-index: 1; }
.d { position: absolute; right: 7px; top: 7px; font-size: 11px; line-height: 20px; min-width: 18px; text-align: center; }
.date-ring { position: absolute; left: -10px; top: -6px; width: 38px; height: 32px; overflow: visible; pointer-events: none; fill: none; stroke: var(--cal-accent); stroke-width: .8; stroke-linecap: round; stroke-linejoin: round; }
.date-ring path { opacity: .45; }
.date-ring path:first-child { opacity: .8; }
.date-ring:not(.marked) path:last-child { display: none; }
.date-ring.marked path { opacity: .8; }
.date-ring.drawing path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: pencil-circle .45s ease-out forwards; animation-delay: calc(var(--stroke) * .14s); }
@keyframes pencil-circle { to { stroke-dashoffset: 0; } }
.circle-tools { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 1px; border-bottom: 1px solid var(--paper-line); color: var(--cal-muted); font-size: 11px; }
.circle-tools button { display: flex; align-items: center; gap: 8px; min-height: 34px; border: 0; border-radius: 4px; padding: 3px 6px; font: inherit; background: none; color: var(--cal-accent); }
.circle-tools button:focus-visible { outline: 2px solid var(--cal-accent); outline-offset: 2px; }
.circle-tools svg { width: 25px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1; }
.sel { background-color: #d8bc9528; }
.sel .d { font-weight: 700; color: var(--cal-accent); }
.future .d { color: var(--cal-muted); }
.pdots { position: absolute; left: 6px; top: 11px; display: flex; flex-wrap: wrap; gap: 3px; max-width: 20px; }
.pdots i { width: 5px; height: 5px; border-radius: 50%; }
.pdots i.done { opacity: .5; }
.dot { position: absolute; left: 7px; bottom: 7px; width: 4px; height: 4px; border-radius: 50%; background: var(--cal-accent); }
.ms { position: absolute; inset: auto 3px 7px; display: flex; justify-content: center; align-items: flex-end; }
.ms .day-sticker { display: block; width: 29%; max-width: 24px; aspect-ratio: 1; object-fit: contain; }
.stars { position: absolute; left: 5px; top: 23px; display: flex; font-size: 8px; }
.stars i { font-style: normal; }
.todo { position: relative; width: 100%; border: 0; border-bottom: 1px solid var(--paper-line); text-align: left; display: flex; flex-direction: column; gap: 5px; background: none; padding: 16px 25px 15px 2px; color: var(--ink-cal); }
.todo b { font-size: 12px; font-weight: 500; }
.todo b span { font-size: 10px; margin-left: 9px; color: var(--cal-muted); }
.todo .ln { display: block; max-width: 100%; font-size: 11px; line-height: 1.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--cal-muted); }
.todo .ln.done { text-decoration: line-through; }
.add-plan { position: absolute; right: 0; top: 20px; font-size: 18px; color: var(--cal-accent); }
.paper-foot { display: flex; justify-content: space-between; align-items: center; padding-top: 12px; font-size: 9px; letter-spacing: .06em; color: var(--cal-muted); }
.paper-foot svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.2; color: var(--cal-accent); }
.paper-decor, .holiday-note, .holiday-day, .calendar-sticker { display: none; }
:root[data-theme='dark'] .cal { --paper: #38332d; --paper-line: #c5ad8c38; --ink-cal: #ece0cd; --cal-muted: #bcae98; --cal-accent: #eeab84; }
/* 圣诞是一整张暖纸，日历本身在日夜两种模式都保持清楚的墨色。 */
:root[data-appearance='christmas'] .cal { --paper: #f8f3e5; --paper-line: #6e765342; --ink-cal: #514a3a; --cal-muted: #8e826a; --cal-accent: #a44338; padding-top: 38px; box-shadow: 0 3px 6px #21150e1c, 0 18px 45px #21150e25; }
:root[data-appearance='christmas'] .cal::before { display: none; }
:root[data-appearance='christmas'] .ordinary-note { display: none; }
:root[data-appearance='christmas'] .holiday-note { display: inline; color: #8a4537; }
:root[data-appearance='christmas'] .paper-decor { display: block; pointer-events: none; }
.garland { position: absolute; left: -10px; top: -22px; width: calc(100% + 20px); height: 47px; overflow: visible; }
.garland path { fill: none; stroke: #a3a093; stroke-width: 2; stroke-dasharray: 3 2; filter: drop-shadow(0 1px 0 #fff); }
.garland .glint { stroke: #c0a772; stroke-width: 5; stroke-dasharray: none; }
/* 贴纸落在当月的留白里，和边缘挂饰错落摆放，不压日期或记录。 */
:root[data-appearance='christmas'] .calendar-sticker { display: block; position: absolute; left: 50%; top: 50%; pointer-events: none; }
.calendar-sticker.gingerbread-note { width: clamp(28px, 9cqi, 42px); height: clamp(35px, 11cqi, 50px); transform: translate(-50%, -50%) rotate(-13deg); }
.calendar-sticker.bauble-note { width: 26px; height: 36px; transform: translate(-43%, -50%) rotate(12deg); }
.charm { position: absolute; filter: drop-shadow(1px 3px 2px #4c2a1918); }
.charm.gingerbread { left: -13px; top: -31px; width: 64px; height: 78px; transform: rotate(-16deg); }
.charm.bow { right: 26%; top: -26px; width: 56px; height: 56px; transform: rotate(9deg); }
.charm.holly { left: -14px; bottom: -34px; width: 58px; height: 47px; transform: rotate(-14deg); }
.charm.bell { right: -6px; bottom: -13px; width: 41px; height: 46px; transform: rotate(15deg); }
.charm.bauble { right: -9px; top: 46%; width: 30px; height: 40px; transform: rotate(-8deg); }
:root[data-appearance='christmas'] .paper-foot > svg { visibility: hidden; }
:root[data-appearance='christmas'] .holiday-day { display: block; position: absolute; bottom: 7px; right: 8px; color: #a44338; font-size: 18px; }
@media(prefers-reduced-motion: reduce) { .cell { transition: none; } .date-ring.drawing path { animation: none; stroke-dasharray: none; stroke-dashoffset: 0; } }
</style>
