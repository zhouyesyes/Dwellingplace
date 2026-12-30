<script setup>
import { computed, ref, nextTick, provide, watch, onMounted, onBeforeUnmount } from "vue";
import { parseOutline, relocate, childDepth } from "../../lib/mapOutline.js";
import MapBranch from "./MapBranch.vue";

const props = defineProps({ title: String, modelValue: String, outline: Boolean, fresh: Boolean });
const emit = defineEmits(["update:modelValue", "update:title", "save"]);
const canvas = ref(), active = ref(-1), zoom = ref(1), down = ref(false), panel = ref("");
const folded = ref(new Set()), empty = ref(false), drop = ref(null), ghost = ref(null);
const tree = computed(() => parseOutline(props.modelValue, props.title, empty.value));
const get = id => tree.value.nodes[id + 1];
const current = computed(() => get(active.value) || tree.value.root);
const field = id => canvas.value?.querySelector(`[data-node="${id}"] textarea`);
const save = () => emit("save");
function focus(id, start, end = start) {
  const el = field(id);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.setSelectionRange(start ?? el.value.length, end ?? el.value.length);
  el.scrollIntoView({ inline: "nearest", block: "nearest" });
}
function write(lines) {
  empty.value = lines.length === 1 && !lines[0];
  emit("update:modelValue", lines.join("\n"));
}
function commit(lines, id, pos) {
  folded.value.clear();
  active.value = id;
  write(lines);
  nextTick(() => focus(id, pos));
}
function input(e, n) {
  const value = e.target.value.replace(/[\r\n]/g, " ");
  if (n.id < 0) return emit("update:title", value);
  const lines = tree.value.lines.slice();
  // 行首空格留给缩进，避免输入时意外换父节点。
  const label = value.replace(/^[ \t]+/, "");
  if (value !== label) e.target.value = label;
  lines[n.id] = n.indent + label;
  write(lines);
}
function insert(child, split = false) {
  const n = current.value, lines = tree.value.lines.slice();
  child ||= n.id < 0;
  const at = child ? n.id + 1 : n.end;
  const depth = child ? childDepth(n) : n.depth;
  let tail = "";
  if (split && !child) {
    const el = field(n.id);
    tail = el.value.slice(el.selectionEnd);
    lines[n.id] = n.indent + el.value.slice(0, el.selectionStart);
  }
  lines.splice(at, 0, " ".repeat(depth) + tail);
  commit(lines, at, 0);
}
function paste(e, n) {
  const text = e.clipboardData?.getData("text/plain");
  if (!text || !/[\r\n]/.test(text)) return;
  e.preventDefault();
  const el = e.target, lines = tree.value.lines.slice();
  const rows = (el.value.slice(0,el.selectionStart) + text.replace(/\r\n?/g,"\n") + el.value.slice(el.selectionEnd)).split("\n");
  if (n.id < 0) emit("update:title", rows.shift());
  const at = Math.max(n.id,0);
  lines.splice(at, n.id < 0 ? 0 : 1, ...rows.map(row => (n.indent || "") + row));
  commit(lines, at + rows.length - 1);
}
function move(source, target, position) {
  const result = relocate(tree.value, source, target, position);
  if (result) commit(result.lines, result.at);
}
function indent(out) {
  const n = current.value;
  if (n.id < 0) return insert(true);
  if (out && n.parent >= 0) move(n,get(n.parent),"after");
  if (!out && n.prev != null) move(n,get(n.prev),"child");
}
function remove() {
  const n = current.value;
  if (n.id < 0 || ((n.children.length || n.label) && !confirm("删除这个分支和它的全部子分支？"))) return;
  const lines = tree.value.lines.slice();
  lines.splice(n.id,n.end-n.id);
  commit(lines,n.id-1);
}
function toggle(n) {
  if (folded.value.has(n.id)) folded.value.delete(n.id);
  else {
    folded.value.add(n.id);
    if (active.value > n.id && active.value < n.end) active.value = n.id;
  }
}
function format(mark) {
  const el = field(current.value.id);
  if (!el) return;
  let a = el.selectionStart, b = el.selectionEnd;
  if (a === b && el.value) { a = 0; b = el.value.length; }
  const len = mark.length;
  if (a >= len && el.value.slice(a-len,a) === mark && el.value.slice(b,b+len) === mark) {
    a -= len; b += len;
  }
  const part = el.value.slice(a,b);
  const undo = part.length >= 2*len && part.startsWith(mark) && part.endsWith(mark);
  el.setRangeText(undo ? part.slice(len,-len) : mark+part+mark,a,b);
  input({target:el}, current.value);
  focus(current.value.id, undo ? a : a+len, undo ? b-2*len : b+len);
}
function before(e) {
  if (!e.isComposing && ["insertLineBreak","insertParagraph"].includes(e.inputType)) {
    e.preventDefault(); insert(false,true);
  }
}
// 用与输入框同宽的测量层判断光标是否已经在第一或最后一行。
function atEdge(el, dir) {
  const line = parseFloat(getComputedStyle(el).lineHeight);
  const measure = el.parentElement.querySelector(".measure");
  if (measure.offsetHeight < line * 1.6 || !el.value) return true;
  if (el.selectionStart !== el.selectionEnd) return false;
  const range = document.createRange();
  const pos = Math.min(el.selectionStart, el.value.length - 1);
  range.setStart(measure.firstChild, pos);
  range.setEnd(measure.firstChild, pos + 1);
  const cursor = range.getBoundingClientRect(), box = measure.getBoundingClientRect();
  const scaled = line * box.height / measure.offsetHeight;
  return (dir < 0 ? cursor.top - box.top : box.bottom - cursor.bottom) < scaled;
}
function keys(e,n) {
  if (e.isComposing || e.keyCode === 229) return;
  const cmd = e.metaKey || e.ctrlKey;
  const el = e.target;
  if (cmd && ["b","i"].includes(e.key.toLowerCase())) {
    e.preventDefault(); format(e.key.toLowerCase() === "b" ? "**" : "*");
  } else if (e.key === "Enter") {
    e.preventDefault(); insert(cmd,!cmd);
  } else if (e.key === "Tab") {
    e.preventDefault(); indent(e.shiftKey);
  } else if (e.key === "Backspace" && !el.value && !n.children.length && n.id >= 0) {
    e.preventDefault(); remove();
  } else if (["ArrowUp","ArrowDown"].includes(e.key) && !cmd && !e.shiftKey && !e.altKey) {
    const dir = e.key === "ArrowUp" ? -1 : 1;
    // 长段落内部保留原生换行导航，首尾再跳到相邻可见节点。
    if (!atEdge(el,dir)) return;
    const all = [...canvas.value.querySelectorAll("textarea")];
    const next = all[all.indexOf(el)+dir];
    if (next) {
      e.preventDefault();
      focus(Number(next.closest(".topic").dataset.node),el.selectionStart);
    }
  }
}

// 在手柄上拖动整支；落在目标中间成为子项，上下边缘用来排序。
function startDrag(e,n) {
  const handle = e.currentTarget;
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = p => {
    if (!ghost.value && Math.hypot(p.clientX-e.clientX,p.clientY-e.clientY)<5) return;
    ghost.value = { x:p.clientX, y:p.clientY, label:n.label || "空分支" };
    const bounds = canvas.value.getBoundingClientRect();
    const step = (v,lo,hi) => v < lo+28 ? -12 : v > hi-28 ? 12 : 0;
    canvas.value.scrollBy(step(p.clientX,bounds.left,bounds.right),step(p.clientY,bounds.top,bounds.bottom));
    const hit = document.elementFromPoint(p.clientX,p.clientY)?.closest(".topic");
    drop.value = null;
    if (!hit || !canvas.value.contains(hit)) return;
    const id = Number(hit.dataset.node);
    if (id >= n.id && id < n.end) return;
    const r = hit.getBoundingClientRect(), y = (p.clientY-r.top)/r.height;
    drop.value = { id, position: id < 0 ? "child" : y < .3 ? "before" : y > .7 ? "after" : "child" };
  };
  handle.onlostpointercapture = p => {
    const d = drop.value;
    drop.value = ghost.value = null;
    handle.onpointermove = handle.onlostpointercapture = null;
    if (d && get(n.id)?.label === n.label) move(n,get(d.id),d.position);
  };
  handle.onpointercancel = () => { drop.value = null; };
}
function pan(e) {
  if (props.outline || e.pointerType === "touch" || e.target.closest(".topic") || e.button) return;
  const el = canvas.value, x = el.scrollLeft, y = el.scrollTop;
  el.setPointerCapture(e.pointerId);
  el.onpointermove = p => el.scrollTo(x+e.clientX-p.clientX,y+e.clientY-p.clientY);
  el.onlostpointercapture = () => { el.onpointermove = null; };
}
function center(id = active.value) {
  field(id)?.scrollIntoView({ inline:"center", block:"nearest" });
}
watch([down,zoom,()=>props.outline], () => {
  panel.value = "";
  nextTick(() => center());
});
const height = ref(0);
function fit() {
  if (!canvas.value) return;
  const vv = window.visualViewport;
  height.value = Math.max(110,(vv?.height || innerHeight) + (vv?.offsetTop || 0) - canvas.value.getBoundingClientRect().top);
  if (canvas.value.contains(document.activeElement)) nextTick(() => document.activeElement.scrollIntoView({block:"nearest",inline:"nearest"}));
}
onMounted(() => {
  fit();
  window.visualViewport?.addEventListener("resize",fit);
  window.visualViewport?.addEventListener("scroll",fit);
  window.addEventListener("resize",fit);
  center(-1);
  if (props.fresh) { focus(-1); field(-1)?.select(); }
});
onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener("resize",fit);
  window.visualViewport?.removeEventListener("scroll",fit);
  window.removeEventListener("resize",fit);
});
provide("map",{ active,folded,drop,keys,input,startDrag,toggle,save,paste,before });
</script>

<template>
  <section class="editor" :class="{ outline, down:down && !outline }" :style="{height:height+'px'}">
    <div class="canvas" ref="canvas" @pointerdown="panel=''; pan($event)">
      <div class="drawing" :style="{zoom:outline ? 1 : zoom}">
        <MapBranch :node="tree.root" />
      </div>
    </div>
    <div v-if="ghost" class="ghost" :style="{left:ghost.x+'px',top:ghost.y+'px'}">{{ ghost.label }}</div>
    <div class="dock" @mousedown.prevent>
      <div v-if="panel" class="popup">
        <template v-if="panel==='layout'">
          <button :aria-pressed="!down" @click="down=false; panel=''">向右排列</button>
          <button :aria-pressed="down" @click="down=true; panel=''">向下排列</button>
        </template>
        <template v-else>
          <button aria-label="加粗" @click="format('**')"><b>B</b></button>
          <button aria-label="斜体" @click="format('*')"><i>I</i></button>
          <button aria-label="删除线" @click="format('~~')"><s>S</s></button>
          <button aria-label="高亮" @click="format('==')"><mark>A</mark></button>
        </template>
      </div>
      <div class="bar">
        <button aria-label="文字格式" @click="panel=panel==='format'?'':'format'">Aa</button>
        <button aria-label="添加同级" @click="insert(false)">＋</button>
        <button aria-label="添加子分支" @click="insert(true)">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 4v11h7m5-4v8m-4-4h8"/></svg>
        </button>
        <button aria-label="减少缩进" :disabled="!(current.parent >= 0)" @click="indent(true)">⇤</button>
        <button aria-label="增加缩进" :disabled="current.prev == null" @click="indent(false)">⇥</button>
        <button aria-label="删除分支" :disabled="current.id < 0" @click="remove">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>
        </button>
        <button v-if="!outline" aria-label="布局" @click="panel=panel==='layout'?'':'layout'">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" :style="{transform:down?'rotate(90deg)':''}"><path d="M7 12h4M16 5h-5v14h5"/><circle cx="5" cy="12" r="2"/><circle cx="18" cy="5" r="2"/><circle cx="18" cy="19" r="2"/></svg>
        </button>
      </div>
    </div>
    <div v-if="!outline" class="scale" @mousedown.prevent>
      <button aria-label="缩小" :disabled="zoom<=.25" @click="zoom-=.25">−</button>
      <button aria-label="回到中心" @click="zoom=1; active=-1; center(-1)">{{ zoom*100 }}%</button>
      <button aria-label="放大" :disabled="zoom>=2" @click="zoom+=.25">＋</button>
    </div>
  </section>
</template>

<style scoped>
.editor {
  --paper: #fefefe; --fg: #303135; --soft: #eff0f2; --rail: #d3d5d9; --muted: #777c85;
  --focus: #5984c4; --dock: max(12px,var(--safe-bottom));
  position: relative; background: var(--paper); color: var(--fg);
}
:root[data-theme="dark"] .editor {
  --paper: #1d1d20; --fg: #dedee1; --soft: #333438; --rail: #424348; --muted: #92949e; --focus: #92b5eb;
}
.canvas { height: 100%; overflow: auto; overscroll-behavior: contain; scroll-padding: 26px 14px 96px; cursor: grab; }
.drawing { display: flex; width: max-content; min-width: 100%; min-height: 100%; justify-content: center; padding: 60px 15vw 140px; }
.outline .drawing { display:block; width:100%; padding: 22px clamp(12px,3vw,50px) 130px; }
.outline .canvas { cursor: auto; }
.editor :deep(button) { background: transparent; color: inherit; border: 0; padding: 0; font: inherit; display: grid; place-items: center; cursor: pointer; }
.editor :deep(button:disabled) { opacity: .3; }
.dock,.scale { position: absolute; bottom: var(--dock); }
.dock { right: 16px; }
.scale { left: 16px; font-size: 13px; }
.bar,.scale,.popup { display: flex; padding: 4px 7px; align-items: center; background: var(--paper); border-radius: 32px; border: 1px solid var(--rail); box-shadow: 0 5px 24px #0001; }
.popup { position: absolute; right: 0; bottom: calc(100% + 8px); white-space: nowrap; }
.popup button { padding: 0 10px; border-radius: 20px; }
.popup button[aria-pressed=true] { background: var(--soft); }
.bar,.popup { font-size: 16px; }
.editor button { height: 40px; min-width: 42px; }
.scale button { min-width: 36px; }
.ghost { position: fixed; pointer-events: none; transform: translate(-20%,-125%); max-width: 210px; overflow:hidden; white-space: nowrap; text-overflow: ellipsis; padding: 8px 16px; background: var(--soft); box-shadow: var(--shadow); border-radius: 10px; z-index: 5; }
@media (max-width: 520px) {
  .scale { top: 6px; bottom: auto; left: auto; right: 10px; padding: 0 3px; }
  .dock { right: 50%; transform: translateX(50%); }
  .bar button { min-width: min(12.6vw,44px); }
  .canvas { scroll-padding-top: 64px; }
}
</style>
