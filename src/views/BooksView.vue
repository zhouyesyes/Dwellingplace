<script setup>
// 共读室：两页——书（封面一格格排着，下面写读到百分之几）、读书统计。
// 点封面去读；长按（或「…」里的整理）看这本书的卡片：进度、评分、读后感、换封面
import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import { store, MAIN, roleById } from "../store/index.js";
import { importBook, progressOf, readingTotals, fmtDur } from "../lib/books.js";
import { pickFile } from "../lib/images.js";
import { toast } from "../lib/toast.js";
import { goHome } from "../lib/nav.js";
import Icon from "../components/Icon.vue";
import BookCover from "../components/books/BookCover.vue";
import BookInfo from "../components/books/BookInfo.vue";
import TxtPreview from "../components/books/TxtPreview.vue";

const router = useRouter();
const role = computed(() => roleById(MAIN));
const books = computed(() => [...(store.books || [])].sort((a, b) => (b.readAt || b.addedAt) - (a.readAt || a.addedAt)));
const query = ref("");
const filtered = computed(() => {
  const key = query.value.trim().toLowerCase();
  return key ? books.value.filter(b => [b.title, b.author].some(v => v?.toLowerCase().includes(key))) : books.value;
});
const tab = ref("books");
const more = ref(false);
const trigger = ref(null);
function closeMore() {
  more.value = false;
  trigger.value?.focus({ preventScroll: true });
}
const busy = ref(false);
const info = ref(null);

// TXT 放上书架前先看一眼：分章预览在 TxtPreview 组件里
const txt = ref(null); // { file, bytes, force }
async function confirmTxt(options) {
  if (!txt.value || busy.value) return;
  await place(txt.value.file, options);
}
async function place(file, options) {
  busy.value = true;
  try {
    const id = await importBook(file, options);
    txt.value = null;
    toast("放上书架了");
    router.push(`/read/${id}`);
  } catch (e) {
    toast(`没放上去：${e.message}`, 4000);
  } finally {
    busy.value = false;
  }
}
async function add(forceEncoding = false) {
  const [file] = await pickFile(".txt,.epub,text/plain,application/epub+zip");
  if (!file) return;
  busy.value = true;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.epub$/i.test(file.name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)) {
      await place(file);
    } else {
      txt.value = { file, bytes, force: forceEncoding };
    }
  } catch (e) {
    toast(`没放上去：${e.message}`, 4000);
  } finally { busy.value = false; }
}

// 长按封面：看这本书的卡片
let press = 0;
const down = b => { press = setTimeout(() => { press = 0; info.value = b; navigator.vibrate?.(10); }, 450); };
const up = b => { if (press) { clearTimeout(press); press = 0; router.push(`/read/${b.id}`); } };
const cancel = () => { clearTimeout(press); press = 0; };

const totals = computed(() => readingTotals());
// 一整年的热力图：十二个小月份，读得越久颜色越深（粉 → 红）；左右箭头换年份
const year = ref(new Date().getFullYear());
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const months = computed(() => {
  const log = store.readingLog || {};
  const today = ymd(new Date());
  const out = [];
  for (let mo = 0; mo < 12; mo++) {
    const first = new Date(year.value, mo, 1);
    const n = new Date(year.value, mo + 1, 0).getDate();
    const lead = (first.getDay() + 6) % 7; // 周一在最前
    let sum = 0;
    const cells = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= n; d++) {
      const key = ymd(new Date(year.value, mo, d));
      const sec = log[key] || 0;
      sum += sec;
      // 0：没读；1～4：读了不到 10 分钟、半小时、一小时、更久
      const lv = !sec ? 0 : sec < 600 ? 1 : sec < 1800 ? 2 : sec < 3600 ? 3 : 4;
      cells.push({ d, key, s: sec, lv, today: key === today, future: key > today });
    }
    out.push({ label: `${mo + 1} 月`, cells, sum });
  }
  return out;
});
const yearSum = computed(() => months.value.reduce((a, m) => a + m.sum, 0));
const yearDays = computed(() => months.value.reduce((a, m) => a + m.cells.filter(c => c?.s).length, 0));
const tapDay = c => c && !c.future && toast(`${c.key.slice(5).replace("-", " 月 ")} 日：${c.s ? fmtDur(c.s) : "没读"}`, 1800);
const finished = computed(() => books.value.filter(b => b.mine).length);
</script>

<template>
  <div class="room">
    <header class="head">
      <button class="icon-btn" aria-label="返回" @click="goHome(router)"><Icon name="back" /></button>
      <h1 lang="en">Bookshelf</h1>
      <div class="acts" @keydown.esc="closeMore" @focusout="!$event.currentTarget.contains($event.relatedTarget) && (more = false)">
        <button ref="trigger" class="icon-btn" aria-label="更多操作" :aria-expanded="more" @click="more = !more"><Icon name="more" /></button>
        <template v-if="more">
          <div class="dismiss" @pointerdown.prevent="closeMore" />
          <div class="options">
            <button :disabled="busy" @click="closeMore(); add(false)"><Icon name="plus" />添加书籍</button>
            <button @click="closeMore(); router.push('/books/talk/hall')"><Icon name="chat" />讨论室</button>
          </div>
        </template>
      </div>
    </header>

    <div class="tools">
      <label v-if="tab === 'books'" class="search">
        <Icon name="search" :size="19" />
        <input v-model="query" type="search" placeholder="搜索书名或作者" aria-label="搜索书名或作者" />
      </label>
      <strong v-else>阅读统计</strong>
    </div>

    <template v-if="tab === 'books'">
      <p v-if="!filtered.length && query.trim()" class="hint" role="status">没有找到匹配的书</p>
      <div class="grid">
        <div v-for="b in filtered" :key="b.id" class="item">
          <button class="cv" :aria-label="b.title" @click="!$event.detail && router.push(`/read/${b.id}`)" @pointerdown="down(b)" @pointerup="up(b)" @pointerleave="cancel" @pointercancel="cancel" @contextmenu.prevent>
            <BookCover :book="b" />
            <i v-if="(store.bookNotes || []).some(n => n.bookId === b.id && n.from === 'ai' && !n.seen)" class="new" />
          </button>
          <b>{{ b.title }}</b>
          <span>{{ b.mine ? "读完了 " + "★".repeat(b.mine.stars) : progressOf(b) > 0.01 ? `已读 ${Math.round(progressOf(b) * 100)}%` : "还没开始" }}</span>
        </div>
      </div>
      <p v-if="!query.trim()" class="hint">{{ books.length ? "点封面去读，长按看这本书的进度、评分和读后感。" : "书架还空着：点右上角「…」 放一本书（txt / epub）。" }}</p>
      <button v-if="!query.trim()" class="hint link" :disabled="busy" @click="add(true)">重新选择编码导入</button>
    </template>

    <!-- 统计 -->
    <template v-else>
      <div class="totals">
        <div><b>{{ fmtDur(totals.today) }}</b><span>今天</span></div>
        <div><b>{{ fmtDur(totals.month) }}</b><span>这个月</span></div>
        <div><b>{{ fmtDur(totals.year) }}</b><span>今年</span></div>
      </div>
      <div class="year">
        <div class="yh">
          <button aria-label="上一年" @click="year--">‹</button>
          <b>{{ year }}</b>
          <button aria-label="下一年" :disabled="year >= new Date().getFullYear()" @click="year++">›</button>
          <span>{{ yearDays ? `读了 ${yearDays} 天 · ${fmtDur(yearSum)}` : "这一年还没读" }}</span>
        </div>
        <div class="months">
          <div v-for="m in months" :key="m.label" class="month">
            <small>{{ m.label }}</small>
            <div class="cal"><i v-for="(c, i) in m.cells" :key="i" :class="c ? ['lv' + c.lv, { today: c.today, future: c.future }] : 'blank'" @click="tapDay(c)" /></div>
          </div>
        </div>
      </div>
      <div class="legend"><span>少</span><i class="lv0" /><i class="lv1" /><i class="lv2" /><i class="lv3" /><i class="lv4" /><span>多</span></div>
      <div class="totals small">
        <div><b>{{ books.length }}</b><span>本书</span></div>
        <div><b>{{ finished }}</b><span>读完了</span></div>
        <div><b>{{ (store.bookNotes || []).length }}</b><span>张便利贴</span></div>
      </div>
      <p class="hint">每本书的进度（你和{{ role?.name || "ta" }}各读到哪）、读了多久，长按封面就能看到。</p>
    </template>

    <nav class="shelf-nav" aria-label="共读导航">
      <button aria-label="书架" :aria-pressed="tab === 'books'" @click="tab = 'books'"><Icon name="book" :size="23" /></button>
      <button aria-label="统计" :aria-pressed="tab === 'stats'" @click="tab = 'stats'">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 19v-6m7 6V5m7 14V9"/></svg>
      </button>
    </nav>

    <TxtPreview v-if="txt" :file="txt.file" :bytes="txt.bytes" :force="txt.force" :busy="busy" @cancel="txt = null" @confirm="confirmTxt" />
    <BookInfo :book="info" @close="info = null" @read="b => { info = null; router.push(`/read/${b.id}`); }" />

  </div>
</template>

<style scoped>
@font-face {
  font-family: "Shelf Script";
  src: url("../assets/fonts/christmas/days-script.woff") format("woff");
  font-display: swap;
}
.room { min-height: 100%; padding: calc(var(--safe-top) + 12px) clamp(16px, 5vw, 32px) calc(var(--safe-bottom) + 88px); max-width: 760px; margin: auto; background: var(--bg); }
.head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
.head > button { justify-self: start; }
.acts { position: relative; justify-self: end; }
.dismiss { position: fixed; inset: 0; z-index: 11; }
.options { position: absolute; top: calc(100% + 8px); right: 0; z-index: 12; width: 154px; padding: 5px; background: var(--card); border-radius: 18px; box-shadow: var(--shadow); }
.options button { display: flex; gap: 12px; align-items: center; width: 100%; padding: 12px; border: 0; border-radius: 13px; background: transparent; color: var(--text); }
.options button:hover { background: var(--bg); }
.shelf-nav { position: fixed; z-index: 5; bottom: calc(var(--safe-bottom) + 14px); left: 50%; transform: translateX(-50%); width: min(76%, 320px); display: flex; padding: 3px; border-radius: 40px; background: color-mix(in srgb, var(--card) 89%, transparent); backdrop-filter: blur(20px); box-shadow: 0 4px 24px #0002, inset 0 0 0 1px #ffffff24; }
.shelf-nav button { flex: 1; border: 0; background: transparent; border-radius: 32px; color: var(--text-2); display: grid; place-items: center; height: 44px; padding: 0; }
.shelf-nav button[aria-pressed="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 10%, transparent); }
.head h1 { margin: 0; font: 400 clamp(27px, 9vw, 46px)/1.4 "Shelf Script", cursive; color: var(--ink); }
@media (max-width: 360px) { .head .icon-btn { width: 36px; height: 36px; } }
.tools { display: flex; align-items: center; justify-content: space-between; gap: 14px; margin: 16px 0 26px; }
.search { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; padding: 0 14px; border-radius: 24px; background: color-mix(in srgb, var(--text) 6%, var(--bg)); color: var(--text-2); }
.search:focus-within { outline: 1px solid var(--text-3); }
.search input { min-width: 0; width: 100%; height: 42px; padding: 0; border: none; outline: none; background: transparent; color: var(--text); font-size: 16px; }
.search input::placeholder { color: var(--text-2); font-size: 14px; }
.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 26px clamp(12px, 4.6vw, 32px); }
.item { display: flex; flex-direction: column; gap: 4px; min-width: 0; border: 0; background: none; padding: 0; text-align: center; }
.cv { border: 0; padding: 0; background: none; position: relative; -webkit-touch-callout: none; user-select: none; }
.cv :deep(.cover) { border-radius: 0; box-shadow: 0 8px 16px rgba(40, 40, 60, .12); }
.item b { margin-top: 5px; font-size: .8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.item span { font-size: .7rem; color: var(--text-2); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.new { position: absolute; top: -4px; right: -4px; width: 12px; height: 12px; border-radius: 50%; background: var(--ink); box-shadow: 0 0 0 2px var(--bg); }
.hint { text-align: center; color: var(--text-3); font-size: .78rem; line-height: 1.7; margin: 22px 10px; }
.hint.link { display: block; margin: -14px auto 22px; border: 0; background: none; padding: 4px 10px; text-decoration: underline; text-underline-offset: 3px; }
.totals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.totals div { background: var(--card); border-radius: 18px; padding: 14px 12px; display: flex; flex-direction: column; gap: 2px; box-shadow: var(--shadow-soft); }
.totals b { font-size: 1.05rem; font-weight: 600; }
.totals span { font-size: .72rem; color: var(--text-3); }
.totals.small b { font-size: 1.3rem; font-weight: 300; }
.year { background: var(--card); border-radius: 18px; padding: 12px 14px 14px; margin: 12px 0 8px; box-shadow: var(--shadow-soft); }
.yh { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; }
.yh b { font-weight: 600; font-size: .95rem; }
.yh button { border: 0; background: none; font-size: 1.1rem; color: var(--text-2); width: 26px; height: 26px; padding: 0; }
.yh button:disabled { opacity: .25; }
.yh span { margin-left: auto; font-size: .7rem; color: var(--text-3); }
.months { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 14px; }
@media (min-width: 640px) { .months { grid-template-columns: repeat(4, 1fr); } }
.month small { display: block; font-size: .64rem; color: var(--text-3); margin-bottom: 4px; }
.cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.cal i { aspect-ratio: 1; border-radius: 2px; cursor: pointer; }
.cal i.blank { visibility: hidden; }
.cal i.future { opacity: .35; }
.cal i.today { box-shadow: 0 0 0 1.2px #e9657e; }
/* 粉 → 红 */
.lv0 { background: var(--bg-deep); }
.lv1 { background: color-mix(in srgb, #fbd3dc var(--pastel), var(--card)); }
.lv2 { background: #f5a3b4; }
.lv3 { background: #e9657e; }
.lv4 { background: #c9304c; }
.legend { display: flex; align-items: center; justify-content: flex-end; gap: 3px; font-size: .64rem; color: var(--text-3); margin: 0 4px 12px; }
.legend i { width: 10px; height: 10px; border-radius: 2px; }
.chart { display: flex; align-items: flex-end; gap: 4px; height: 130px; margin: 16px 0; padding: 14px 12px 8px; background: var(--card); border-radius: 18px; box-shadow: var(--shadow-soft); }
.bar { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; }
.bar i { width: 100%; max-width: 14px; background: var(--ink); opacity: .75; border-radius: 4px; }
.bar span { font-size: .6rem; color: var(--text-3); }
</style>
