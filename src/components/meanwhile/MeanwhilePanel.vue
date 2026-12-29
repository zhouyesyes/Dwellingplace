<script setup>
// 日常（Days）：她、ta、小螃蟹三个人共用的生活记录页。
// 日常：纸页日历、心情与共同便笺，数据继续沿用 meanwhile，不迁移或清空历史。
// 住在抽屉打开的记录页里（RecordView 引用），日记本之类的放进插槽 after-temp
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from "vue";
import { toast } from "../../lib/toast.js";
import { store } from "../../store/index.js";
import { todayYmd } from "../../lib/dates.js";
import { pickFile, saveImage, deleteImage } from "../../lib/images.js";
import {
  ME, MOODS, REACTS, STATUSES, moodByKey, moodOf, currentMoodOf, whoList, whoInfo, ensureMeanwhile, postsOf, postsOn, plansOf, planItemsOn, occursOn, planItemOf, recurringPlans, planAlive, stopPlan, finishWholePlan, repeatLabel, emptyRepeatForm, repeatFormOf, repeatFromForm, updatePlan,
  setMood, clearMood, addPost, removePost, imgsOf, setPostMedia, POST_IMG_MAX, addReply, toggleReact, reactorsOf, addPlan, togglePlan, removePlan, markSeen, unseenCount, dayLabel, monthOf, stamp,
} from "../../lib/meanwhile.js";
import Icon from "../Icon.vue";
import Avatar from "../Avatar.vue";
import Sheet from "../Sheet.vue";
import ImageViewer from "../ImageViewer.vue";
import TideHero from "./TideHero.vue";
import MoodStatusCard from "./MoodStatusCard.vue";
import MoodTimeline from "./MoodTimeline.vue";
import DaySticker from "./DaySticker.vue";
import TideCalendar from "./TideCalendar.vue";
import RepeatPicker from "./RepeatPicker.vue";
import TideImg from "./TideImg.vue";
import DailySpecialCard from "./DailySpecialCard.vue";

ensureMeanwhile();
const today = ref(todayYmd());
const month = ref(monthOf(today.value));
const selected = ref(null); // 点了哪天（没点就是看全部）
const day = computed(() => selected.value || today.value);
const people = computed(() => whoList().map(whoInfo));

const moments = ref(false);
const feedDate = ref(null);
const panel = ref(null);
function switchPage(showFeed, date = null) {
  moments.value = showFeed;
  feedDate.value = date;
  more.value = 0;
  actions.value = null;
  if (showFeed && !date) markSeen();
  nextTick(() => panel.value?.scrollIntoView({ block: "start" }));
}

// 回到前台、过了零点：「今天」跟着换
let timer;
onMounted(() => { timer = setInterval(() => { const t = todayYmd(); if (t !== today.value) today.value = t; if (moments.value && !feedDate.value) markSeen(); }, 30_000); });
onBeforeUnmount(() => clearInterval(timer));

function shift(n) {
  const [y, m] = month.value.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  month.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  selected.value = null;
}
const toToday = () => { month.value = monthOf(today.value); selected.value = null; };
function pick(date) {
  selected.value = selected.value === date ? null : date;
}

// ---------- 心情 ----------
const moods = computed(() => people.value.map(p => ({ ...p, m: selected.value?moodOf(p.who, day.value):currentMoodOf(p.who) })).map(p => ({ ...p, mood: p.m && moodByKey(p.m.key) })));
const canSet = computed(() => day.value <= today.value);
const moodOpen = ref(false);
const moodKey = ref("");
const moodLine = ref("");
// 两边共用同一张心情卡和时间轴，自己的卡片还能进入原来的心情选择。
const card = ref(null);
function showCard(who, date) { card.value={who,date:date||null}; }
function editFromCard(date) { card.value=null;selected.value=date===today.value?null:date;openMood(); }
function openMood() {
  if (!canSet.value) return;
  const cur = moodOf(ME, day.value);
  moodKey.value = cur?.key || "";
  moodLine.value = cur?.text || "";
  moodOpen.value = true;
}
function saveMood() {
  if (moodKey.value) setMood(ME, moodKey.value, moodLine.value, day.value);
  moodOpen.value = false;
}
function dropMood() { clearMood(ME, day.value); moodOpen.value = false; }

// ---------- 发一条 ----------
const composeOpen = ref(false);
const text = ref("");
const photos = ref([]);
const stKind = ref("");
const stText = ref("");
const quickMood = ref("");
const busyImg = ref(false);
const latestBook = computed(() => [...(store.books || [])].sort((a, b) => (b.readAt || b.addedAt || 0) - (a.readAt || a.addedAt || 0))[0]);
function openCompose() { text.value = ""; photos.value = []; stKind.value = ""; stText.value = ""; quickMood.value = ""; composeOpen.value = true; }
function pickStatus(kind) {
  if (stKind.value === kind) { stKind.value = ""; stText.value = ""; return; }
  stKind.value = kind;
  stText.value = kind === "read" && latestBook.value ? `《${latestBook.value.title}》` : "";
}
async function pickImg() {
  if (busyImg.value) return;
  const draft = photos.value;
  const files = await pickFile("image/*", true);
  if (draft !== photos.value || !files.length) return;
  busyImg.value = true;
  try {
    if (files.length + draft.length > POST_IMG_MAX) toast("每条动态最多放 9 张图");
    for (const file of files.slice(0, POST_IMG_MAX - draft.length)) {
      const id = await saveImage(file, { maxSize: 1280, quality: 0.8 });
      if (draft !== photos.value) { deleteImage(id); break; }
      draft.push(id);
    }
  } catch { toast("图片没保存，请再试一次"); }
  finally { busyImg.value = false; }
}
function dropImg(index) { deleteImage(photos.value.splice(index, 1)[0]); }
const canPost = computed(() => !busyImg.value && (text.value.trim() || photos.value.length || stKind.value));
function closeCompose() {
  for (const id of photos.value) deleteImage(id);
  photos.value = [];
  composeOpen.value = false;
}
onBeforeUnmount(closeCompose);
function post() {
  if (!canPost.value) return;
  const entry = addPost(ME, { text: text.value, img: photos.value[0], status: stKind.value ? { kind: stKind.value, text: stText.value } : null });
  if (photos.value.length > 1) entry.imgs = [...photos.value];
  if (quickMood.value) setMood(ME, quickMood.value, moodOf(ME, today.value)?.key === quickMood.value ? moodOf(ME, today.value).text : "", today.value);
  photos.value = [];
  composeOpen.value = false;
  switchPage(true);
}
function dropPost(p) {
  if (!confirm("把这条从日常拿下来？")) return;
  removePost(p);
}

// ---------- 动态 ----------
const LIMIT = 20;
const more = ref(0);
const actions = ref(null);
const feed = computed(() => feedDate.value ? postsOn(feedDate.value) : [...postsOf()].sort((a, b) => b.ts - a.ts));
const shown = computed(() => feed.value.slice(0, LIMIT + more.value * LIMIT));
const replyInput = ref(null);
function openReply(p) {
  actions.value = null;
  if (replying.value !== p.id) replyText.value = "";
  replying.value = p.id;
  nextTick(() => replyInput.value?.focus());
}
const statusName = k => STATUSES.find(s => s.kind === k)?.name || "";
const info = who => whoInfo(who);
const replying = ref(null);
const replyText = ref("");
function sendReply(p) {
  if (addReply(p, ME, replyText.value)) { replyText.value = ""; replying.value = null; }
}
const viewImgs = ref([]);
const viewAt = ref(null);
const openImg = (p, i = 0) => { viewImgs.value = imgsOf(p); viewAt.value = i; };
const gridOf = p => { const n = imgsOf(p).length; return n <= 1 ? 'g1' : n === 2 || n === 4 ? 'g2' : 'g3'; };
const poked = ref("");
function react(p, kind) {
  actions.value = null;
  toggleReact(p, ME, kind);
  if (kind === "poke") { poked.value = p.id; setTimeout(() => { if (poked.value === p.id) poked.value = ""; }, 500); }
}

// ---------- 打卡配图配字（勾掉待续时弹一次，也能在那条打卡上点「编辑」随时改）----------
const ck = ref(null); // { post, fresh, note, imgs, added }
const ckBusy = ref(false);
function openCheckin(post, fresh = false) { ck.value = { post, fresh, note: post.note || "", imgs: [...imgsOf(post)], added: [] }; }
async function ckAdd() {
  if (ckBusy.value || !ck.value) return;
  const files = (await pickFile("image/*", true)).slice(0, POST_IMG_MAX - ck.value.imgs.length);
  if (!files.length) return;
  ckBusy.value = true;
  try {
    for (const f of files) { const id = await saveImage(f, { maxSize: 1280, quality: 0.8 }); if (!ck.value) { deleteImage(id); continue; } ck.value.imgs.push(id); ck.value.added.push(id); }
  } finally { ckBusy.value = false; }
}
function ckDrop(id) { ck.value.imgs = ck.value.imgs.filter(x => x !== id); }
// 没存就关了：这次新加的图不留
function ckClose() {
  if (!ck.value) return;
  for (const id of ck.value.added) if (!imgsOf(ck.value.post).includes(id)) deleteImage(id);
  ck.value = null;
}
const ckDirty = computed(() => !!ck.value && (ck.value.note.trim() || ck.value.imgs.length || imgsOf(ck.value.post).length || ck.value.post.note));
function ckSave() {
  const c = ck.value;
  if (!c) return;
  setPostMedia(c.post, { note: c.note, imgs: c.imgs });
  ck.value = null;
}

// ---------- 待续 ----------
const plansOpen = ref(false);
const planText = ref("");
const plans = computed(() => plansOf(month.value));
// 点了某一天看那天要做的；没点就只看今天要做的周期待续
const dayPlans = computed(() => (selected.value ? planItemsOn(selected.value) : planItemsOn(today.value).filter(i => i.label)));
// 还在继续的周期待续（每一串一行）；小圆圈勾的是「正在看的这一天」，那天不用做的就没有圈
const series = computed(() => recurringPlans().filter(p => planAlive(p, today.value)).map(p => ({ ...planItemOf(p, day.value), on: occursOn(p, day.value) })));
const newRep = ref(emptyRepeatForm());
// 新加：挂在这个月，或者挂在某一天
const planScope = ref("month");
const planDay = ref("");
function openPlans() {
  planScope.value = "month"; planDay.value = selected.value || (month.value === today.value.slice(0, 7) ? today.value : `${month.value}-01`);
  newRep.value = emptyRepeatForm(selected.value || today.value);
  plansOpen.value = true;
}
function savePlan() {
  const date = planScope.value === "day" && planDay.value ? planDay.value : null;
  const rep = repeatFromForm(newRep.value);
  if (newRep.value.type !== "none" && !rep) return alert("这个周期还没填完整（每周几至少选一天）");
  if (addPlan(ME, planText.value, month.value, date, rep)) { planText.value = ""; newRep.value = emptyRepeatForm(selected.value || today.value); }
}
function tickPlan(p, date) { const post = togglePlan(p, ME, date); if (post) openCheckin(post, true); }
const monthName = computed(() => `${Number(month.value.slice(5))} 月`);
const md = d => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
// 点开一件待续：改文字、改日期（月和日之间可以换）、删掉
const editing = ref(null);
const edit = ref({ text: "", scope: "month", date: "", month: "" });
const editDate = ref(""); // 周期待续是从哪一天点进来的（「这次做完了」算哪天）
const editRep = ref(emptyRepeatForm());
function openEdit(p, date = "") {
  editing.value = p;
  editDate.value = p.repeat ? date : "";
  edit.value = { text: p.text, scope: p.date ? "day" : "month", date: p.date || `${p.month}-01`, month: p.month };
  editRep.value = repeatFormOf(p.repeat, p.date || today.value);
}
const editDone = computed(() => !!editing.value?.dones?.some(x => x.id === editDate.value));
const editStopped = computed(() => !!editing.value?.stoppedAt && editing.value.stoppedAt < today.value);
function saveEdit() {
  const e = edit.value;
  const rep = editRep.value.type === "none" ? null : repeatFromForm(editRep.value);
  if (editRep.value.type !== "none" && !rep) return alert("这个周期还没填完整（每周几至少选一天）");
  if (!updatePlan(editing.value, { text: e.text, date: e.scope === "day" ? e.date : null, month: e.month, repeat: rep })) return;
  editing.value = null;
}
// 在卡里点「做完了」：等于在待续清单里点前面的小圆圈（留一条「✓ 待续完成了」），然后关卡
function finishEdit() {
  const post = editing.value.doneAt ? null : togglePlan(editing.value, ME);
  editing.value = null;
  if (post) openCheckin(post, true);
}
// 周期待续：「这次做完了」只算点进来的那一天。一直重复的点「停掉」：之后的日子不再出现，不留记录；整件做完才停的点「整件做完了」：同样不再出现，日常当天留一条「整件完成了」。勾过的都留着
function finishOnce() { const post = togglePlan(editing.value, ME, editDate.value); editing.value = null; if (post) openCheckin(post, true); }
const wholeStop = computed(() => editing.value?.repeat?.stop === "whole");
function stopWhole() {
  if (wholeStop.value) {
    if (!confirm("整件做完了？之后的日子不再出现，日常今天会留一条「整件完成了」，已经勾过的记录会留着。")) return;
    const post = finishWholePlan(editing.value, ME);
    editing.value = null;
    if (post) openCheckin(post, true);
    return;
  } else {
    if (!confirm("停掉这件？之后的日子不再出现，已经勾过的记录会留着。")) return;
    stopPlan(editing.value);
  }
  editing.value = null;
}
function dropEdit() {
  if (!confirm("把这件待续拿掉？")) return;
  removePlan(editing.value);
  editing.value = null;
}
</script>

<template>
  <div ref="panel" class="mw" :class="{ moments }" @click="actions = null">
    <header class="days-bar">
      <nav aria-label="日常视图">
        <button :aria-pressed="!moments" @click="switchPage(false)">日历</button>
        <button :aria-pressed="moments" @click="switchPage(true)">朋友圈<i v-if="unseenCount()" aria-label="有新动态" /></button>
      </nav>
      <button class="compose" aria-label="发布动态" @click="openCompose"><Icon name="plus" :size="22" /></button>
    </header>
    <template v-if="!moments">

    <div class="day-layout">
    <div class="calendar-main">
    <TideCalendar :month="month" :selected="selected" @select="pick" @shift="shift" @today="toToday" @plans="openPlans" @mood="x => showCard(x.who, x.date, x.key, x.text)" />

    <button v-if="selected" class="day-link" @click="switchPage(true, selected)">
      <span>{{ dayLabel(selected) }} 的动态</span><span>{{ postsOn(selected).length }} 条 <Icon name="right" :size="15" /></span>
    </button>
    </div>
    <aside class="day-sidebar">
    <!-- 每日小单：默认展示最新一张，选日期时只看对应那天 -->
    <DailySpecialCard :date="day" :follow-latest="!selected" />

    <!-- 默认看最近记录的心情，点了日历上的哪天就看哪天 -->
    <section class="temp">
      <div class="sec-head">
        <h2>{{ selected ? dayLabel(selected) : "Mood" }}</h2>
        <button v-if="selected" class="chip" @click="selected = null">看全部 ×</button>
      </div>
      <div class="slots">
        <MoodStatusCard v-for="p in moods" :key="p.who" tile :who="p.who" :date="selected" @open="x=>showCard(x.who,x.date)"/>
      </div>
    </section>

    <!-- 点了某一天：挂在那天的待续 -->
    <section v-if="dayPlans.length" class="day-plans">
      <button v-for="p in dayPlans" :key="p.key" class="dp" :class="{ done: p.doneAt }" :style="{ '--c': info(p.who).color }" @click="openEdit(p.plan, p.date)">
        <span class="tag">待续</span><span class="t">{{ p.text }}</span><em v-if="p.label" class="cyc">{{ p.label }}</em><small>{{ info(p.who).name }}</small>
      </button>
    </section>

    <slot name="after-temp" :date="selected" />
    </aside>
    </div>

    <slot name="end" />
    </template>

    <section v-else class="tide" aria-label="朋友圈动态">
      <TideHero />
      <button v-if="feedDate" class="chip filter" @click="switchPage(true)">{{ dayLabel(feedDate) }} · 查看全部 ×</button>
      <div v-if="!feed.length" class="empty">
        <p>{{ feedDate ? "这一天还没有动态" : "还没有动态" }}</p>
        <button class="chip" @click="openCompose">分享今天的小事</button>
      </div>
      <article v-for="p in shown" :key="p.id" class="moment" :style="{ '--c': info(p.who).color }">
        <Avatar :img="info(p.who).avatar" :name="info(p.who).name" :color="info(p.who).color" :size="42" class="ava" />
        <div class="post-main">
          <b class="author">{{ info(p.who).name }}</b>
          <p v-if="p.status" class="st"><span>{{ statusName(p.status.kind) }}</span>{{ p.status.text }}</p>
          <p v-if="p.planId" class="done">{{ p.whole ? "✓ 整件完成了" : "✓ 待续完成了" }}</p>
          <p v-if="p.text" class="body">{{ p.text }}</p>
          <p v-if="p.note" class="body note">{{ p.note }}</p>
          <div v-if="imgsOf(p).length" class="grid" :class="gridOf(p)">
            <button v-for="(id, i) in imgsOf(p)" :key="id" class="cell" :aria-label="`看第 ${i + 1} 张图`" @click="openImg(p, i)"><TideImg :id="id" /></button>
          </div>
          <footer>
            <time>{{ stamp(p.ts) }}</time>
            <button v-if="p.who === ME && p.planId" class="more" @click="openCheckin(p)">编辑</button>
            <button v-if="p.who === ME" class="more" aria-label="删除动态" @click="dropPost(p)">删除</button>
            <button class="interact" aria-label="回应或评论" :aria-expanded="actions === p.id" @click.stop="actions = actions === p.id ? null : p.id"><Icon name="more" :size="20" /></button>
          </footer>
          <div v-if="actions === p.id" class="choices" @click.stop>
            <button v-for="r in REACTS" :key="r.kind" :aria-pressed="reactorsOf(p, r.kind).includes(ME)" :aria-label="r.name" :title="r.name" @click="react(p, r.kind)">{{ r.emoji }}</button>
            <button @click="openReply(p)">评论</button>
          </div>
          <div v-if="p.replies.length || p.reacts.length" class="discussion">
            <div v-if="p.reacts.length" class="likes">
              <template v-for="r in REACTS" :key="r.kind">
                <span v-if="reactorsOf(p, r.kind).length" :class="{ pop: poked === p.id && r.kind === 'poke' }">{{ r.emoji }} {{ reactorsOf(p, r.kind).map(w => info(w).name).join('、') }}</span>
              </template>
            </div>
            <button v-for="r in p.replies" :key="r.id" class="comment" @click="openReply(p)"><b>{{ info(r.who).name }}</b>：{{ r.text }}</button>
          </div>
          <form v-if="replying === p.id" class="reply-box" @submit.prevent="sendReply(p)">
            <input :ref="el => replyInput = el" v-model="replyText" class="input" maxlength="300" placeholder="短短回一句…" enterkeyhint="send" @keydown.esc="replying = null" />
            <button class="btn small" :disabled="!replyText.trim()">发</button>
          </form>
        </div>
      </article>
      <button v-if="feed.length > shown.length" class="more-btn" @click="more++">再往前看看</button>
    </section>

    <MoodTimeline :open="!!card" :who="card?.who" :date="card?.date" :can-edit="card?.who===ME && canSet" @close="card=null" @edit="editFromCard"/>

    <!-- 选今天的心情 -->
    <Sheet :open="moodOpen" :title="selected && selected !== today ? `${dayLabel(selected)}的心情` : '今天的心情'" @close="moodOpen = false">
      <div class="mood-grid">
        <button v-for="m in MOODS" :key="m.key" class="mood" :class="{ on: moodKey === m.key }" @click="moodKey = m.key">
          <DaySticker :name="'mood-' + m.key" :label="m.name" />
          <b>{{ m.name }}</b><small v-if="m.name !== m.feel">{{ m.feel }}</small>
        </button>
      </div>
      <input v-model="moodLine" class="input" maxlength="30" placeholder="一句状态（可以不写）" />
      <div class="sheet-act">
        <button v-if="moodOf(ME, day)" class="btn soft" @click="dropMood">清掉</button>
        <button class="btn" :disabled="!moodKey" @click="saveMood">记下来</button>
      </div>
    </Sheet>

    <!-- 贴一条 -->
    <Sheet :open="composeOpen" title="发布动态" @close="closeCompose">
      <textarea v-model="text" class="input area" rows="3" maxlength="1000" placeholder="分享今天的小事…" />
      <div v-if="photos.length" class="ck-imgs">
        <div v-for="(id, index) in photos" :key="id" class="ck-img">
          <TideImg :id="id" /><button class="x" :aria-label="`移除第 ${index + 1} 张`" @click="dropImg(index)">×</button>
        </div>
      </div>
      <div class="row-chips">
        <button class="chip" :disabled="busyImg || photos.length >= POST_IMG_MAX" @click="pickImg"><Icon name="image" :size="14" /> {{ busyImg ? "处理中…" : "图片" }}</button>
        <button v-for="s in STATUSES" :key="s.kind" class="chip" :class="{ on: stKind === s.kind }" @click="pickStatus(s.kind)">{{ s.name }}</button>
      </div>
      <input v-if="stKind" v-model="stText" class="input" maxlength="60" :placeholder="STATUSES.find(s => s.kind === stKind).hint" />
      <div class="quick">
        <span class="lab">顺便记今天的心情</span>
        <div class="q-row">
          <button v-for="m in MOODS" :key="m.key" class="q" :class="{ on: quickMood === m.key }" :aria-label="m.name" @click="quickMood = quickMood === m.key ? '' : m.key"><DaySticker :name="'mood-' + m.key" /></button>
        </div>
      </div>
      <div class="sheet-act"><button class="btn" :disabled="!canPost" @click="post">发布</button></div>
    </Sheet>

    <!-- 待续 -->
    <Sheet :open="plansOpen" :title="`${monthName}的待续`" @close="plansOpen = false">
      <p class="hint">接下来想做的事，可以挂在这个月，也可以挂在某一天。点一件可以改字、改日期、删掉；做完了点前面的圈，就会在当天留下一条记录，没做完也没关系。</p>
      <form class="plan-add" @submit.prevent="savePlan">
        <input v-model="planText" class="input" maxlength="60" placeholder="写一件想做的事" enterkeyhint="done" />
        <button class="btn small" :disabled="!planText.trim()">贴上</button>
      </form>
      <div v-if="newRep.type === 'none'" class="scope">
        <button type="button" class="chip" :class="{ on: planScope === 'month' }" @click="planScope = 'month'">这个月</button>
        <button type="button" class="chip" :class="{ on: planScope === 'day' }" @click="planScope = 'day'">某一天</button>
        <input v-if="planScope === 'day'" v-model="planDay" class="input date" type="date" :min="`${month}-01`" :max="`${month}-31`" />
      </div>
      <RepeatPicker :form="newRep" />
      <ul class="plan-list">
        <li v-for="p in plans" :key="p.id" :class="{ done: p.doneAt }" :style="{ '--c': info(p.who).color }">
          <button class="tick" :aria-label="p.doneAt ? '取消完成' : '完成'" @click="tickPlan(p)"><Icon v-if="p.doneAt" name="check" :size="14" /></button>
          <button class="t" @click="openEdit(p)"><em v-if="p.date">{{ md(p.date) }}</em>{{ p.text }}</button>
          <small>{{ info(p.who).name }}</small>
          <button class="x" aria-label="拿掉" @click="removePlan(p)">×</button>
        </li>
        <li v-if="!plans.length && !series.length" class="none">这个月还没有待续</li>
      </ul>
      <template v-if="series.length">
        <p class="hint sub">周期待续（勾的是{{ day === today ? "今天" : md(day) }}）</p>
        <ul class="plan-list">
          <li v-for="p in series" :key="p.key" :class="{ done: p.doneAt }" :style="{ '--c': info(p.who).color }">
            <button v-if="p.on" class="tick" :aria-label="p.doneAt ? '取消这次' : '这次做完了'" @click="tickPlan(p.plan, p.date)"><Icon v-if="p.doneAt" name="check" :size="14" /></button>
            <span v-else class="tick off" />
            <button class="t" @click="openEdit(p.plan, p.on ? p.date : '')">{{ p.text }}<em class="cyc">{{ p.label }}</em></button>
            <small>{{ info(p.who).name }}</small>
          </li>
        </ul>
      </template>
    </Sheet>

    <!-- 改一件待续 -->
    <Sheet :open="!!editing" title="改待续" :z="60" @close="editing = null">
      <template v-if="editing">
        <input v-model="edit.text" class="input" maxlength="60" placeholder="这件事" />
        <template v-if="!editing.repeat">
          <div v-if="editRep.type === 'none'" class="scope">
            <button type="button" class="chip" :class="{ on: edit.scope === 'month' }" @click="edit.scope = 'month'">挂在月上</button>
            <button type="button" class="chip" :class="{ on: edit.scope === 'day' }" @click="edit.scope = 'day'">挂在某一天</button>
          </div>
          <template v-if="editRep.type === 'none'">
            <input v-if="edit.scope === 'day'" v-model="edit.date" class="input date" type="date" />
            <label v-else class="mon">挂在 <input v-model="edit.month" class="input" type="month" /></label>
          </template>
        </template>
        <RepeatPicker :form="editRep" :no-none="!!editing.repeat" />
        <p v-if="editing.repeat" class="hint sub">改文字或改周期是整串一起改，已经勾过的那几天不受影响。{{ editStopped ? "这件已经停掉了。" : "" }}</p>
        <div v-if="editing.repeat" class="sheet-act once">
          <button v-if="editDate" class="btn soft" @click="finishOnce">{{ editDone ? "撤回这次的勾" : "这次做完了" }}</button>
          <button v-if="!editStopped" class="btn soft" @click="stopWhole">{{ wholeStop ? "整件做完了" : "停掉" }}</button>
        </div>
        <div class="sheet-act">
          <button class="btn soft" @click="dropEdit">删掉</button>
          <span class="act-gap" />
          <button v-if="!editing.repeat && !editing.doneAt && editRep.type === 'none'" class="btn soft" @click="finishEdit">做完了</button>
          <button class="btn" :disabled="!edit.text.trim() || (!editing.repeat && editRep.type === 'none' && ((edit.scope === 'day' && !edit.date) || (edit.scope === 'month' && !edit.month)))" @click="saveEdit">保存</button>
        </div>
      </template>
    </Sheet>

    <!-- 打卡配图配字：勾掉待续时弹一次，可以跳过；留下的打卡上点「编辑」也是这个框 -->
    <Sheet :open="!!ck" :title="ck?.fresh ? '记一笔' : '编辑打卡'" :z="70" @close="ckClose">
      <template v-if="ck">
        <p class="hint">{{ ck.post.text }}{{ ck.fresh ? " 勾掉了。想留张图、几句话就加上，也可以跳过。" : "" }}</p>
        <textarea v-model="ck.note" class="input area" rows="3" maxlength="1000" placeholder="想说点什么（可以不写）" />
        <div class="ck-imgs">
          <div v-for="id in ck.imgs" :key="id" class="ck-img"><TideImg :id="id" /><button class="x" aria-label="去掉这张" @click="ckDrop(id)">×</button></div>
          <button v-if="ck.imgs.length < POST_IMG_MAX" class="ck-add" :disabled="ckBusy" @click="ckAdd">{{ ckBusy ? "…" : "＋" }}</button>
        </div>
        <p class="hint sub">{{ ck.imgs.length }} / {{ POST_IMG_MAX }} 张</p>
        <div class="sheet-act">
          <button class="btn soft" @click="ckClose">{{ ck.fresh ? "跳过" : "取消" }}</button>
          <button class="btn" :disabled="ckBusy || (ck.fresh && !ck.note.trim() && !ck.imgs.length)" @click="ckSave">{{ ck.fresh ? "记下" : "保存" }}</button>
        </div>
      </template>
    </Sheet>

    <ImageViewer :open="viewAt != null" :images="viewImgs" :start="viewAt || 0" @close="viewAt = null" />
  </div>
</template>

<style scoped>
.mw {
  --cream: var(--bg); --note: #fffdf7; --note-line: rgba(120, 100, 70, .14);
  --days-ink: var(--text); --days-muted: var(--text-3); --days-accent: #b97452;
  position: relative; min-height: 100%; width: 100%; max-width: 1180px; margin: 0 auto; background: var(--cream); container-type: inline-size;
  padding: 0 0 calc(var(--safe-bottom) + 40px); overflow-x: clip;
  font-family: var(--font);
}
:root[data-theme="dark"] .mw { --note: #2a2f3a; --note-line: rgba(255, 255, 255, .07); }

.sec-head { display: flex; align-items: baseline; justify-content: space-between; padding: 0 20px; margin-bottom: 10px; }
.sec-head h2 { margin: 0; font-size: .95rem; font-weight: 600; color: var(--text); letter-spacing: .3px; }
.sec-head .cap { font-size: .75rem; color: var(--text-3); }
.chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--card); color: var(--text-2); font-size: .78rem; }
.chip.on { background: color-mix(in srgb, var(--accent) 16%, var(--card)); border-color: var(--accent); color: var(--text); }
.chip:disabled { opacity: .5; }

/* 今天的心情 */
.temp { margin-top: 10px; padding-top: 6px; }
.slots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding: 0 16px; }
.slot { border: 0; border-radius: 16px; padding: 8px 6px 10px; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; background: var(--note); box-shadow: 0 0 0 1px var(--note-line), 0 3px 10px rgba(80, 70, 50, .06); min-width: 0; color: var(--text); }
.slot:disabled { opacity: 1; }
.slot.mine:not(:disabled) { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--c) 60%, transparent), 0 3px 10px rgba(80, 70, 50, .06); }
.slot .pic { width: 56px; height: 56px; display: grid; place-items: center; }
.slot .pic .day-sticker { width: 100%; height: 100%; object-fit: contain; }
.slot .ph { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; border: 1.5px dashed var(--text-3); color: var(--text-3); font-size: 1.1rem; }
.slot .who { display: flex; align-items: center; gap: 5px; font-size: .74rem; font-weight: 600; max-width: 100%; }
.slot .who i { width: 7px; height: 7px; border-radius: 50%; background: var(--c); flex: none; }
.slot .say { font-size: .72rem; color: var(--text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.slot.empty .say { color: var(--text-3); }

/* 共用切换栏，给左上角公共返回键留出位置 */
.days-bar { position:sticky; top:0; z-index:21; display:flex; justify-content:center; align-items:center; padding:calc(var(--safe-top) + 18px) 62px 18px; background:inherit; }
.days-bar nav { display:flex; padding:3px; border-radius:24px; background:var(--bg-deep); }
.days-bar button { border:0; color:var(--text-2); background:none; }
.days-bar nav button { position:relative; min-width:72px; height:30px; border-radius:20px; font-size:.9rem; }
.days-bar nav button[aria-pressed="true"] { color:var(--text); background:var(--card); font-weight:600; box-shadow:var(--shadow-soft); }
.days-bar i { position:absolute; right:5px; top:3px; background:var(--danger); border-radius:50%; width:7px; height:7px; }
.days-bar .compose { position:absolute; right:20px; width:36px; height:36px; border-radius:50%; display:grid; place-items:center; background:var(--card); color:var(--ink); box-shadow:var(--shadow-soft); }
.calendar-main { min-width:0; }
.day-link { display:flex; align-items:center; justify-content:space-between; width:100%; padding:14px; border-radius:12px; background:var(--card); color:var(--text); border:0; margin-top:14px; }
.day-link span:last-child { display:flex; align-items:center; gap:4px; color:var(--text-2); }

/* 朋友圈 */
.mw.moments { background:var(--card); }
.tide { max-width:680px; margin:auto; --name:color-mix(in srgb, var(--text) 40%, #7591be); }
.empty { margin:32px 20px; text-align:center; color:var(--text-2); }
.filter { margin:0 18px 10px; }
.moment { display:flex; gap:13px; padding:20px 18px 15px; border-bottom:1px solid var(--line); }
.ava { border-radius:9px; box-shadow:none; }
.post-main { flex:1; min-width:0; overflow-wrap:anywhere; }
.author { font-size:1.03rem; }
.author, .comment b, .likes { color:var(--name); font-weight:600; }
.moment footer { display:flex; align-items:center; gap:6px; margin-top:8px; font-size:.8rem; color:var(--text-2); min-height:30px; }
.more, .interact, .comment { border:0; background:none; color:var(--name); }
.more { padding:6px; font-size:inherit; }
.interact { display:grid; place-items:center; margin-left:auto; padding:3px 8px; border-radius:6px; background:var(--bg); }
.choices { margin:5px 0 6px auto; width:fit-content; max-width:100%; display:flex; background:var(--ink); padding:4px; border-radius:10px; }
.choices button { min-width:0; width:42px; height:36px; padding:0; border:0; background:none; font-size:1.15rem; border-radius:8px; color:var(--on-ink); }
.choices button[aria-pressed="true"] { background:color-mix(in srgb,var(--on-ink) 23%,transparent); }
.choices button:last-child { font-size:.86rem; width:56px; }
.discussion { margin-top:8px; padding:5px 11px; border-radius:6px; background:var(--bg); font-size:.9rem; }
.likes { display:flex; flex-wrap:wrap; gap:6px 12px; padding:4px 0; }
.likes:has(+ .comment) { padding-bottom:8px; border-bottom:1px solid var(--line); margin-bottom:4px; }
.comment { padding:3px 0; text-align:left; width:100%; font-size:inherit; line-height:1.6; color:var(--text); white-space:pre-wrap; overflow-wrap:anywhere; }
.pop { animation:pop .45s; }
.body.note { margin-top: 6px; }
.grid { max-width:410px; display: grid; gap: 4px; margin-top: 10px; }
.grid.g1 { max-width:min(78%, 320px); grid-template-columns: 1fr; }
.grid.g2 { grid-template-columns: repeat(2, 1fr); }
.grid.g3 { grid-template-columns: repeat(3, 1fr); }
.cell { display: block; padding: 0; border: 0; background: none; min-width: 0; overflow: hidden; border-radius: 2px; }
.grid.g2 .cell, .grid.g3 .cell { aspect-ratio: 1; }
.grid.g2 .cell :deep(.tide-img), .grid.g3 .cell :deep(.tide-img) { height: 100%; max-height: none; }
.ck-imgs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; }
.ck-img, .ck-add { position: relative; aspect-ratio: 1; border-radius: 6px; overflow: hidden; min-width: 0; }
.ck-img :deep(.tide-img) { height: 100%; max-height: none; }
.ck-img .x { position: absolute; top: 4px; right: 4px; border: 0; background: rgba(30, 30, 40, .55); color: #fff; width: 22px; height: 22px; border-radius: 50%; line-height: 1; }
.ck-add { border: 1.5px dashed var(--text-3); background: none; color: var(--text-3); font-size: 1.4rem; }
.st { margin: 10px 0 0; font-size: .8rem; color: var(--text-2); }
.st span { display: inline-block; margin-right: 6px; padding: 1px 8px; border-radius: 999px; background: color-mix(in srgb, var(--c) 28%, transparent); color: var(--text); font-size: .72rem; }
.done { margin: 8px 0 0; font-size: .74rem; color: color-mix(in srgb, var(--c) 70%, var(--text-2)); }
.body { margin: 8px 0 0; font-size: .92rem; line-height: 1.65; white-space: pre-wrap; word-break: break-word; }
@keyframes pop { 30% { transform: translateX(5px) scale(1.2); } 60% { transform: translateX(-3px); } }
.reply-box { display: flex; gap: 8px; margin-top: 6px; }
.reply-box .input { flex: 1; min-width: 0; }
.more-btn { display: block; margin: 0 auto; border: 0; background: none; color: var(--text-2); font-size: .82rem; padding: 10px 18px; }



/* 弹层里 */
.mood-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 4px 0 12px; }
.mood { border: 1.5px solid transparent; border-radius: 14px; background: var(--card-2); padding: 6px 2px 6px; display: flex; flex-direction: column; align-items: center; gap: 0; color: var(--text); }
.mood.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, var(--card-2)); }
.mood .day-sticker { width: 100%; max-width: 52px; aspect-ratio: 1; object-fit: contain; }
.mood b { font-size: .72rem; font-weight: 600; margin-top: 2px; }
.mood small { font-size: .62rem; color: var(--text-3); }
.sheet-act .btn:not(.soft):not(.danger), .reply-box .btn { color:var(--on-ink); }
.sheet-act { display: flex; justify-content: flex-end; gap: 10px; margin-top: 14px; }
.act-gap { flex: 1; min-width: 14px; }
.area { width: 100%; resize: none; }
.plan-list .x { border: 0; background: rgba(30, 30, 40, .55); color: #fff; width: 24px; height: 24px; border-radius: 50%; line-height: 1; }
.row-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.sheet-act + * { margin-top: 0; }
.row-chips + .input { margin-top: 10px; }
.quick { margin-top: 14px; }
.quick .lab { font-size: .75rem; color: var(--text-3); }
.q-row { display: flex; gap: 4px; margin-top: 6px; overflow-x: auto; padding-bottom: 4px; }
.q { flex: none; width: 40px; height: 40px; padding: 2px; border-radius: 12px; border: 1.5px solid transparent; background: var(--card-2); }
.q.on { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--card-2)); }
.q .day-sticker { width: 100%; height: 100%; object-fit: contain; display: block; }
.hint { margin: 0 0 10px; font-size: .78rem; color: var(--text-3); line-height: 1.6; }
.plan-add { display: flex; gap: 8px; }
.plan-add .input { flex: 1; min-width: 0; }
.plan-list { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.plan-list li { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 10px; background: color-mix(in srgb, var(--c, #ccc) 12%, var(--card-2)); }
.plan-list .tick { flex: none; width: 24px; height: 24px; border-radius: 50%; border: 1.5px solid var(--text-3); background: none; display: grid; place-items: center; color: #fff; }
.plan-list li.done .tick { background: color-mix(in srgb, var(--c) 80%, #555); border-color: transparent; }
.plan-list .t { flex: 1; min-width: 0; font-size: .9rem; word-break: break-word; border: 0; background: none; padding: 0; text-align: left; color: var(--text); font-family: inherit; }
.plan-list .t em { font-style: normal; font-size: .7rem; font-weight: 700; margin-right: 6px; padding: 1px 6px; border-radius: 999px; background: #f3dc8b; color: #6b5a22; }
.scope { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.scope .date, .mon .input { width: auto; flex: 1; min-width: 150px; }
.scope + .input { margin-top: 10px; }
.mon { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: .85rem; color: var(--text-2); }
.plan-list .t + small { flex: none; }
.day-plans { margin: 14px 16px 0; display: flex; flex-direction: column; gap: 6px; }
.dp { border: 0; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: color-mix(in srgb, #f3dc8b 22%, var(--note)); box-shadow: 0 0 0 1px var(--note-line); color: var(--text); text-align: left; font-family: inherit; }
.dp .tag { flex: none; font-size: .68rem; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: #f3dc8b; color: #6b5a22; }
.dp .t { flex: 1; min-width: 0; font-size: .92rem; word-break: break-word; }
.dp.done .t { text-decoration: line-through; color: var(--text-3); }
.cyc { flex: none; font-style: normal; font-size: .64rem; padding: 0 6px; border-radius: 999px; color: var(--text-3); background: color-mix(in srgb, var(--text-3) 14%, transparent); margin-left: 6px; }
.dp .cyc { margin-left: 0; color: var(--text-2); background: color-mix(in srgb, var(--text-2) 16%, transparent); }
.plan-list .tick.off { border-style: dashed; opacity: .35; }
.hint.sub { margin: 14px 0 0; }
.sheet-act.once { justify-content: flex-start; margin-top: 12px; }
.dp small { color: var(--text-3); font-size: .72rem; flex: none; }
.plan-list li.done .t { color: var(--text-3); text-decoration: line-through; }
.plan-list small { color: var(--text-3); font-size: .7rem; }
.plan-list .x { background: none; color: var(--text-3); font-size: 1.1rem; }
.plan-list .none { justify-content: center; background: none; color: var(--text-3); font-size: .82rem; }
@media (prefers-reduced-motion: reduce) { .pop { animation: none; } }

/* 布局按右侧页面实际宽度响应，拖宽音乐抽屉也不会把日历挤出屏幕。 */
.mw { --note: color-mix(in srgb, #fffcf5 85%, var(--card)); --note-line: #aa89632b; background: color-mix(in srgb, var(--bg) 92%, #e6cda4); }
.day-layout { padding: 0 18px; }
.day-sidebar { min-width: 0; margin-top: 25px; }
.day-sidebar .temp { margin-top: 0; }
.day-sidebar .slots { padding: 0; grid-template-columns: repeat(auto-fit, minmax(78px, 1fr)); }
.day-sidebar .sec-head { padding: 0 0 12px; }
.slot { border-radius: 8px; padding: 12px 7px; box-shadow: 0 1px 0 var(--note-line); }
.slot .pic { width: 44px; height: 44px; }
.slot .ph { width: 32px; height: 32px; font-size: 16px; border-color: var(--note-line); }
.section-cn { margin-left: 10px; font-size: 11px; font-weight: 400; color: var(--days-muted); }
.sec-head h2 { color: var(--days-ink); }
:root[data-theme='dark'] .mw { --note: #2b302c; --note-line: #baa58c2b; }
:root[data-appearance='christmas'] .mw { --days-accent: var(--holiday-green); }
:root[data-appearance='christmas'] .slot { border: 1px solid var(--note-line); }
@container(min-width: 620px) {
  .day-layout { padding: 0 32px; }
}
@container(min-width: 870px) {
  .day-layout { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(245px, 1fr); gap: 32px; align-items: start; }
  .day-sidebar { margin-top: 12px; }
}
</style>
