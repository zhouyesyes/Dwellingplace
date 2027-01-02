<script setup>
import { mapStats } from "../lib/mapText.js";
import { exportFile } from "../lib/benchFiles.js";
// 一篇笔记：纯文字，自动保存。点正文进入编辑。
// 底下：ta们挂的小纸条（她点好才改）
import MapIcon from "../components/bench/MapIcon.vue";
import MindMap from "../components/bench/MindMap.vue";
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "../components/Icon.vue";
import Sheet from "../components/Sheet.vue";
import FolderPicker from "../components/bench/FolderPicker.vue";
import { store } from "../store/index.js";
import { toast } from "../lib/toast.js";
import { vAutoGrow } from "../lib/autogrow.js";
import { exitPage } from "../lib/nav.js";
import {
  bench, loadBench, editNote, flushNote, renameNote, moveNote, deleteNote,
  tipsOf, applyTip, rejectTip, tipKindLabel, pathOf,
} from "../lib/notes.js";

const route = useRoute(), router = useRouter();
const id = computed(() => route.params.id);
const note = computed(() => bench.notes[id.value]);
// 视图偏好按文件保存在当前设备，不触发笔记编辑或同步。
const outline = ref(false), down = ref(false), zoom = ref(1);
const viewKey = computed(() => "bench-view:" + id.value);
watch(viewKey, key => {
  let view;
  try { view = JSON.parse(localStorage.getItem(key)); } catch {}
  outline.value = view?.outline === true;
  down.value = view?.down === true;
  zoom.value = Number.isFinite(view?.zoom) ? Math.max(.25,Math.min(2,view.zoom)) : 1;
}, { immediate:true });
watch([outline,down,zoom], ([outline,down,zoom]) => {
  if (!note.value?.mindMap) return;
  try { localStorage.setItem(viewKey.value,JSON.stringify({outline,down,zoom})); } catch {}
});
const editing = ref(false);
const body = ref(null), titleEl = ref(null);
const titleText = ref("");

onMounted(async () => {
  await loadBench();
  if (route.query.fresh) { editing.value = true; await nextTick(); titleEl.value?.focus(); titleEl.value?.select(); }
});
watch(note, n => { if (n && document.activeElement !== titleEl.value) titleText.value = n.title; }, { immediate: true });
// 这篇被别的设备删了：退出到所属列表
watch(() => [bench.ready, note.value], () => { if (bench.ready && !note.value) exitPage(router); });
// 换了一篇（点链接跳过去）：回到阅读状态
watch(id, () => { editing.value = false; });

const back = () => { flushNote(id.value); exitPage(router); };
onBeforeUnmount(() => flushNote(id.value));

// ---------- 正文 ----------
const text = computed({
  get: () => note.value?.body ?? "",
  set: v => note.value && editNote(note.value, { body: v }),
});
const stats = computed(() => mapStats(text.value));
async function startEdit(e) {
  if (e?.target?.closest?.("[data-tok]")) return;
  const sel = String(getSelection?.() || "");
  if (sel) return; // 正在选字：别打断
  editing.value = true;
  await nextTick();
  body.value?.focus();
}
// ---------- 标题（）----------
async function saveTitle() {
  const n = note.value;
  if (!n) return;
  const t = titleText.value.trim();
  if (!t || t === n.title) { titleText.value = n.title; return; }
  const got = await renameNote(n.id, t);
  titleText.value = got || n.title;
}

// ---------- 小纸条 ----------
const tips = computed(() => (note.value ? tipsOf(note.value.id) : []));
const aiName = idv => store.roles.find(r => r.id === idv)?.name || "ta";
async function yes(t) { const r = await applyTip(t.id); toast(r.msg); }
const tipLine = t => t.kind === "move" ? `挪进「${t.folder}」` : t.kind === "edit" ? "改这一段" : "";

const crumb = computed(() => { const p = pathOf(note.value?.folder); return p.length ? p.join(" / ") : "最外层"; });

// ---------- ⋯ ----------
const menu = ref(false), picking = ref(false);
async function pick(f) { picking.value = false; await moveNote(id.value, f); }
async function remove() {
  menu.value = false;
  if (!confirm(`删掉「${note.value.title}」？删了就找不回来了。`)) return;
  await deleteNote(id.value);
  exitPage(router);
}
</script>

<template>
  <div v-if="note" class="page note" :class="{ mapped: note.mindMap }">
    <header class="top">
      <button class="icon-btn" aria-label="返回" @click="back"><Icon name="back" /></button>
      <span class="crumb">{{ crumb }}</span>
      <button class="icon-btn" v-if="note.mindMap" :aria-label="outline ? '思维导图' : '文本大纲'" @click="outline = !outline; flushNote(id)"><MapIcon :name="outline ? 'map' : 'list'" /></button>
      <button v-else class="icon-btn" :aria-label="editing ? '完成' : '编辑'" @click="editing ? (editing = false, flushNote(id)) : startEdit()"><Icon :name="editing ? 'check' : 'edit'" /></button>
      <button class="icon-btn" aria-label="更多" @click="menu = true"><Icon name="more" /></button>
    </header>

    <input v-if="!note.mindMap" ref="titleEl" v-model="titleText" class="title" placeholder="标题" enterkeyhint="done" @blur="saveTitle" @keydown.enter.prevent="$event.target.blur()" />

    <MindMap v-if="note.mindMap" :key="id" :note-id="id" v-model="text" v-model:title="titleText" :outline="outline" v-model:down="down" v-model:zoom="zoom" :fresh="!!route.query.fresh" @save="saveTitle" />
    <textarea v-else-if="editing" ref="body" v-model="text" v-auto-grow class="body" placeholder="写点什么…" @blur="flushNote(id)" />
    <div v-else class="body read" @click="startEdit">{{ text }}<span v-if="!text" class="ph">点一下开始写…</span></div>

    <!-- ta们的建议：她点好才生效 -->
    <section v-if="tips.length" class="tips">
      <div v-for="t in tips" :key="t.id" class="tip">
        <p class="who"><Icon name="bulb" :size="16" />{{ aiName(t.by) }} 的小纸条 · {{ tipKindLabel(t.kind) }}</p>
        <p class="why">{{ t.why }}</p>
        <p v-if="tipLine(t)" class="do">{{ tipLine(t) }}</p>
        <div v-if="t.kind === 'edit'" class="diff"><del>{{ t.find }}</del><ins>{{ t.replace }}</ins></div>
        <div class="btns">
          <button class="btn small" @click="yes(t)">{{ t.kind === 'note' ? "知道了" : "好" }}</button>
          <button v-if="t.kind !== 'note'" class="btn soft small" @click="rejectTip(t.id)">不要</button>
        </div>
      </div>
    </section>

    <Sheet :open="menu && !picking" :title="note.title" @close="menu = false">
      <p v-if="menu && note.mindMap" class="map-stats">{{ stats.chars.toLocaleString("zh-CN") }} 字 · {{ stats.items.toLocaleString("zh-CN") }} 条</p>
      <div class="acts">
        <button class="act" @click="exportFile(note); menu=false"><Icon name="file" :size="20" />导出 Markdown</button>
        <button class="act" @click="exportFile(note, 'txt'); menu=false"><Icon name="file" :size="20" />导出 TXT</button>
        <button class="act" @click="picking = true"><Icon name="folder" :size="20" />挪动</button>
        <button class="act danger" @click="remove"><Icon name="trash" :size="20" />删除</button>
      </div>
    </Sheet>
    <FolderPicker :open="picking" :current="note.folder" @close="picking = false; menu = false" @pick="f => { pick(f); menu = false; }" />
  </div>
</template>

<style scoped>
.map-stats { margin: -6px 4px 14px; color: var(--text-2); font-size: .85rem; font-variant-numeric: tabular-nums; }
.page.mapped { max-width: none; padding: var(--safe-top) 0 0; background: var(--card); }
.mapped .top, .mapped .crumb { -webkit-user-select:none; user-select:none; -webkit-touch-callout:none; }
.mapped .top { margin: 0; padding: 5px 14px; height: 54px; }
.mapped .tips { padding: 12px 20px 90px; }
.top { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.crumb { flex: 1; min-width: 0; color: var(--text-3); font-size: .8rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.title { width: 100%; border: 0; background: none; outline: none; font-size: 1.5rem; font-weight: 600; padding: 8px 2px; color: var(--text); }
.body { width: 100%; box-sizing: border-box; border: 0; background: none; outline: none; resize: none; padding: 6px 2px 14px; min-height: 22vh; line-height: 1.75; font-size: 1.02rem; color: var(--text); white-space: pre-wrap; word-break: break-word; }
.read { cursor: text; }
.ph { color: var(--text-3); }
.tips { margin-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.tip { background: var(--yellow); border-radius: var(--radius-sm); padding: 12px 14px; color: #5e5120; box-shadow: var(--shadow-soft); transform: rotate(-.4deg); }
:root[data-theme="dark"] .tip { background: #3a3522; color: #eadfae; }
.tip p { margin: 0; }
.tip .who { display: flex; align-items: center; gap: 6px; font-size: .78rem; opacity: .8; }
.tip .why { margin: 6px 0 4px; line-height: 1.6; }
.tip .do { font-weight: 600; font-size: .9rem; }
.diff { margin-top: 6px; font-size: .88rem; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
.diff del { display: block; opacity: .65; }
.diff ins { display: block; text-decoration: none; font-weight: 600; }
.diff ins::before { content: "→ "; }
.btns { display: flex; gap: 8px; margin-top: 10px; }
.acts { display: flex; flex-direction: column; }
.act { display: flex; align-items: center; gap: 12px; border: 0; background: none; padding: 14px 8px; text-align: left; color: var(--text); font-size: 1rem; border-radius: 12px; }
.act.danger { color: var(--danger); }
.act:active { background: var(--bg); }
</style>
