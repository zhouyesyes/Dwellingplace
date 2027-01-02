<script setup>
import { toRef, computed, ref, nextTick, provide, watch, onMounted, onBeforeUnmount } from "vue";
import { parseOutline, relocate, childDepth, joinPrevious } from "../../lib/mapOutline.js";
import { mapTargets, chooseDrop } from "../../lib/mapDrop.js";
import { mapViewport } from "../../lib/mapViewport.js";
import MapBranch from "./MapBranch.vue";

import MapIcon from "./MapIcon.vue";
import Sheet from "../Sheet.vue";
import { markdown, offsets, selectText, splitText, toggleMark, render } from "../../lib/mapText.js";
const selected = ref(null), editing = ref(null), scope = ref(-1), menu = ref(false), position = ref({});
const props = defineProps({ noteId:String, title: String, modelValue: String, outline: Boolean, fresh: Boolean });
const emit = defineEmits(["update:modelValue", "update:title", "save"]);
const canvas = ref(), active = ref(-1), panel = ref("");
const zoom = defineModel("zoom",{ type:Number, default:1 });
const down = defineModel("down",{ type:Boolean, default:false });
const folded = ref(new Set()), empty = ref(false), drop = ref(null), ghost = ref(null);
const tree = computed(() => parseOutline(props.modelValue, props.title, empty.value));
const get = id => tree.value.nodes[id + 1];
const current = computed(() => get(active.value) || tree.value.root);
const field = id => canvas.value?.querySelector(`[data-node="${id}"] .node-text`);
const save = () => emit("save");
function focus(id, start, end = start) {
  const el = field(id);
  if (!el) return;
  selected.value = null;
  editing.value = id;
  el.contentEditable = "true";
  el.focus({ preventScroll: true });
  selectText(el,start ?? el.textContent.length,end ?? el.textContent.length);
  nextTick(revealCaret);
}
// 文本模式保持每行的 DOM 层级不变，缩进时不卸载正在输入的元素。
const rows = computed(() => {
  const result = [];
  function add(node,level) {
    result.push({node,level});
    if (!folded.value.has(node.id)) node.children.forEach(child => add(child,level+1));
  }
  add(tree.value.root,-1);
  return result;
});

const past = ref([]), future = ref([]);
let typingId = null, typedAt = 0;
let localBody = props.modelValue;
function publishBody(body) {
  localBody = body;
  emit("update:modelValue",body);
}
// 同步或外部替换正文后，不能用旧快照覆盖新内容。
watch(() => props.modelValue, body => {
  if (body === localBody) return;
  localBody = body;
  past.value.length = future.value.length = 0;
  typingId = null;
});
function snapshot() {
  const id = current.value.id;
  const el = document.activeElement;
  const selection = canvas.value?.contains(el) && el.matches(".node-text") ? offsets(el) : [];
  return { body:props.modelValue, title:props.title, empty:empty.value, id, selection };
}
function remember(typing = false) {
  const now = Date.now();
  if (!typing || typingId !== active.value || now-typedAt > 700) {
    past.value.push(snapshot());
    if (past.value.length > 50) past.value.shift();
  }
  typingId = typing ? active.value : null;
  typedAt = now;
  future.value.length = 0;
}
function historyStep(redo = false) {
  const previousTitle = props.title;
  const state = (redo ? future : past).value.pop();
  if (!state) return;
  (redo ? past : future).value.push(snapshot());
  typingId = null;
  selected.value = null;
  scope.value = -1;
  folded.value.clear();
  empty.value = state.empty;
  active.value = state.id;
  if (props.title !== state.title) emit("update:title",state.title);
  publishBody(state.body);
  nextTick(() => {
    focus(state.id,...state.selection);
    if (state.title !== previousTitle) save();
  });
}
function write(lines) {
  empty.value = lines.length === 1 && !lines[0];
  publishBody(lines.join("\n"));
}
function commit(lines, id, pos) {
  remember();
  selected.value = null;
  scope.value = -1;
  folded.value.clear();
  active.value = id;
  write(lines);
  nextTick(() => focus(id, pos));
}
function input(e, n) {
  if (e.target.composing) return;
  const value = markdown(e.target).replace(/[\r\n]/g, " ");
  // 手打成对标记时在行尾即时排版，不打断输入法组词。
  if (e.inputType === "insertText" && /(?:\*\*[^*]+\*\*|(?<!\*)\*[^*]+\*|~~[^~]+~~|==[^=]+==)$/.test(e.target.textContent)
      && offsets(e.target)[1] === e.target.textContent.length) render(e.target,value);
  if (n.id < 0) {
    if (value === props.title) return;
    remember(!!e.inputType);
    return emit("update:title", value);
  }
  const lines = tree.value.lines.slice();
  // 行首空格留给缩进，避免输入时意外换父节点。
  const label = value.replace(/^[ \t]+/, "");
  if (value !== label) render(e.target,label);
  if (label === n.label) return;
  remember(!!e.inputType);
  lines[n.id] = n.indent + label;
  write(lines);
}
function insert(child, split = false) {
  const n = current.value, lines = tree.value.lines.slice();
  child ||= n.id < 0;
  // 子条目追加到整棵子树末尾，同级也插在子树之后。
  const at = n.end;
  const depth = child ? childDepth(n) : n.depth;
  let tail = "";
  if (split && !child) {
    const el = field(n.id);
    const halves = splitText(el);
    tail = halves[1];
    lines[n.id] = n.indent + halves[0];
  }
  lines.splice(at, 0, " ".repeat(depth) + tail);
  commit(lines, at, 0);
}
function paste(e, n) {
  const text = e.clipboardData?.getData("text/plain");
  e.preventDefault();
  if (!text) return;
  if (!/[\r\n]/.test(text)) {
    document.execCommand("insertText",false,text);
    render(e.target,markdown(e.target));
    return;
  }
  const el = e.target, lines = tree.value.lines.slice();
  const [left,right] = splitText(el);
  const rows = (left + text.replace(/\r\n?/g,"\n") + right).split("\n");
  if (n.id < 0) emit("update:title", rows.shift());
  const at = Math.max(n.id,0);
  lines.splice(at, n.id < 0 ? 0 : 1, ...rows.map(row => (n.indent || "") + row));
  commit(lines, at + rows.length - 1);
}
function move(source, target, position) {
  const result = relocate(tree.value, source, target, position);
  if (result) {
    const el = field(source.id);
    const cursor = document.activeElement === el ? offsets(el)[0] : undefined;
    commit(result.lines, result.at, cursor);
  }
}
function indent(out) {
  const n = current.value;
  if (n.id < 0) return;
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
  const n = current.value, el = field(n.id);
  if (!el) return;
  let [a,b] = offsets(el);
  if (a === b) { a = 0; b = el.textContent.length; }
  focus(n.id,a,b);
  if (a === b) return;
  const [left,right] = splitText(el);
  render(el,left + toggleMark(el,mark) + right);
  selectText(el,a,b);
  input({target:el},n);
}
function backspace(e,n) {
  const selection = window.getSelection();
  const el = e.currentTarget;
  if (!e.cancelable || el.composing || !selection?.isCollapsed || !el.contains(selection.anchorNode)) return;
  if (offsets(el)[0] !== 0) return;
  e.preventDefault();
  const lines = joinPrevious(tree.value,n);
  if (!lines) return;
  const previous = field(n.prev);
  if (previous) commit(lines,n.prev,previous.textContent.length);
}
function before(e,n) {
  if (!e.isComposing && e.inputType === "deleteContentBackward") return backspace(e,n);
  if (["historyUndo","historyRedo"].includes(e.inputType)) {
    e.preventDefault();
    historyStep(e.inputType === "historyRedo");
    return;
  }
  if (!e.isComposing && ["insertLineBreak","insertParagraph"].includes(e.inputType)) {
    e.preventDefault(); insert(false,true);
  }
}
// 用与输入框同宽的测量层判断光标是否已经在第一或最后一行。
function atEdge(el, dir) {
  const line = parseFloat(getComputedStyle(el).lineHeight);
  const [a,b] = offsets(el);
  if (a !== b) return false;
  if (!el.textContent || el.offsetHeight < line*1.6) return true;
  const cursor = window.getSelection().getRangeAt(0).getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const scaled = line * box.height / el.offsetHeight;
  return (dir < 0 ? cursor.top - box.top : box.bottom - cursor.bottom) < scaled;
}
function keys(e,n) {
  if (e.isComposing || e.keyCode === 229) return;
  const cmd = e.metaKey || e.ctrlKey;
  const el = e.target;
  if (cmd && ["z","y"].includes(e.key.toLowerCase())) {
    e.preventDefault();
    historyStep(e.shiftKey || e.key.toLowerCase() === "y");
  } else if (cmd && ["b","i"].includes(e.key.toLowerCase())) {
    e.preventDefault(); format(e.key.toLowerCase() === "b" ? "**" : "*");
  } else if (e.key === "Enter") {
    e.preventDefault(); insert(cmd,!cmd);
  } else if (e.key === "Tab") {
    e.preventDefault(); indent(e.shiftKey);
  } else if (e.key === "Backspace" && !cmd && !e.altKey) {
    backspace(e,n);
  } else if (["ArrowUp","ArrowDown"].includes(e.key) && !cmd && !e.shiftKey && !e.altKey) {
    const dir = e.key === "ArrowUp" ? -1 : 1;
    // 长段落内部保留原生换行导航，首尾再跳到相邻可见节点。
    if (!atEdge(el,dir)) return;
    const all = [...canvas.value.querySelectorAll(".node-text")];
    const next = all[all.indexOf(el)+dir];
    if (next) {
      e.preventDefault();
      focus(Number(next.closest(".topic").dataset.node),offsets(el)[0]);
    }
  }
}

// 在手柄上拖动整支；落在目标中间成为子项，上下边缘用来排序。
let dragged = false, cancelDrag, suppressTap = false;
function edgeSpeed(point, lo, hi) {
  const band = Math.min(64, (hi-lo)/4);
  const distance = Math.min(point-lo, hi-point);
  if (distance >= band) return 0;
  const strength = 1 - Math.max(0,distance)/band;
  return (point-lo < hi-point ? -1 : 1) * (90 + 810*strength*strength);
}
function startDrag(e,n) {
  if (!e.isPrimary || e.button || pinch || cancelDrag) return;
  dragged = false;
  const handle = e.currentTarget, el = canvas.value;
  const events = new AbortController();
  const options = { capture:true, signal:events.signal };
  let x = e.clientX, y = e.clientY, raf = 0, last = 0;
  handle.setPointerCapture(e.pointerId);
  handle.addEventListener("contextmenu", ev => ev.preventDefault(), options);

  let targets, parentHint, moved = false;
  function target() {
    const r = el.getBoundingClientRect();
    const d = chooseDrop(targets, x-r.left+el.scrollLeft, y-r.top+el.scrollTop);
    if (!d) return null;
    return { ...d, left:d.line.left-el.scrollLeft, top:d.line.top-el.scrollTop };
  }
  // 手指在边缘停住时不会再有 pointermove，逐帧滚动并重新判断指下的落点。
  function tick(now) {
    raf = 0;
    const r = el.getBoundingClientRect();
    const vx = props.outline ? 0 : edgeSpeed(x,r.left,r.right);
    const vy = edgeSpeed(y,r.top,r.bottom);
    const dt = last ? Math.min(40,now-last)/1000 : 1/60;
    last = now;
    if (moved && (vx || vy)) {
      const left = el.scrollLeft, top = el.scrollTop;
      const step = v => v ? Math.sign(v)*Math.max(1,Math.abs(v)*dt) : 0;
      el.scrollBy(step(vx),step(vy));
      if (left !== el.scrollLeft || top !== el.scrollTop) raf = requestAnimationFrame(tick);
    }
    const d = moved ? target() : null;
    // 父项的末尾可能在屏外，同时标明它接收子项。
    const parent = d?.position === "child" ? d.element : null;
    if (parent !== parentHint) {
      parentHint?.classList.remove("accept-child");
      parent?.classList.add("accept-child");
      parentHint = parent;
    }
    drop.value = d;
    if (d?.line.stem && Math.abs(y-r.top-d.top) < 85) {
      ghost.value.y = r.top+d.top-10;
      ghost.value.x = Math.min(innerWidth-36,d.left+74);
    }
  }
  function begin() {
    clearTimeout(hold);
    targets ??= mapTargets(el,n,scope.value,down.value && !props.outline,
      down.value || props.outline,props.outline ? 1 : zoom.value);
    if (!dragged) {
      suppressTap = true;
      if (!props.outline) window.getSelection()?.removeAllRanges();
      selected.value = null;
    }
    dragged = true;
    ghost.value = { x:Math.max(36,Math.min(innerWidth-36,x)), y, label:n.label || "空分支" };
    if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
  }
  const hold = setTimeout(begin, 380);
  function finish(commitDrop = false) {
    clearTimeout(hold);
    cancelAnimationFrame(raf);
    events.abort();
    parentHint?.classList.remove("accept-child");
    cancelDrag = null;
    const d = commitDrop && dragged && moved && target();
    if (dragged) selected.value = null;
    drop.value = ghost.value = null;
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    setTimeout(() => { dragged = false; }, 0);
    if (d && get(n.id)?.label === n.label) move(n,get(d.id),d.position);
  }
  cancelDrag = () => finish();
  window.addEventListener("pointermove", p => {
    if (p.pointerId !== e.pointerId) return;
    x = p.clientX;
    y = p.clientY;
    const distance = Math.hypot(x-e.clientX,y-e.clientY);
    if (!dragged && distance < 8) return;
    if (!dragged && !props.outline) {
      // 长按前一旦开始滑动，本次手势只能平移，停下来也不再启动拖动。
      suppressTap = true;
      selected.value = null;
      finish();
      return;
    }
    moved = true;
    begin();
  }, options);
  window.addEventListener("pointerup", p => {
    if (p.pointerId !== e.pointerId) return;
    x = p.clientX;
    y = p.clientY;
    finish(true);
  }, options);
  window.addEventListener("pointercancel", p => {
    if (p.pointerId === e.pointerId) finish();
  }, options);
  window.addEventListener("blur", cancelDrag, { signal:events.signal });
}
function guardTap(e) {
  if (!suppressTap || !e.detail) return;
  e.preventDefault();
  e.stopPropagation();
}
function canvasDown(e) {
  panel.value = "";
  if (!e.isPrimary || e.button || e.target.closest("button")) return;
  if (props.outline) {
    if (!e.target.closest(".topic")) selected.value = null;
    return;
  }
  const el = canvas.value;
  const topic = e.target.closest(".topic");
  if (topic?.contains(document.activeElement)) return;
  if (!topic && !pinch) {
    if (el.contains(document.activeElement)) document.activeElement.blur();
    window.getSelection()?.removeAllRanges();
    selected.value = null;
    editing.value = null;
    active.value = scope.value;
  }
  // 未选中的条目也可以作为平移起点。触屏沿用原生惯性滚动。
  if (e.pointerType === "touch") return;
  const x = el.scrollLeft, y = el.scrollTop;
  el.onpointermove = p => {
    if (p.pointerId !== e.pointerId || !p.buttons || cancelDrag) return;
    const dx = e.clientX-p.clientX, dy = e.clientY-p.clientY;
    if (!el.hasPointerCapture(e.pointerId)) {
      if (Math.hypot(dx,dy) < 5) return;
      el.setPointerCapture(e.pointerId);
    }
    el.scrollTo(x+dx,y+dy);
  };
  el.onpointerup = el.onpointercancel = el.onlostpointercapture = () => {
    el.onpointermove = el.onpointerup = el.onpointercancel = el.onlostpointercapture = null;
  };
}
function center(id = active.value) {
  const treeBox = canvas.value?.querySelector(".drawing > .branch");
  const fits = treeBox && treeBox.getBoundingClientRect().width <= canvas.value.clientWidth-24;
  const target = !props.outline && fits && treeBox.getBoundingClientRect().height <= canvas.value.clientHeight ? treeBox : field(id);
  target?.scrollIntoView({ inline:"center", block:props.outline ? "nearest" : "center" });
}
// 导图按原字号排版。缩放只改变绘制比例和滚动范围，不重排所有文字。
const drawing = ref(), stage = ref();
let observer, pinch = null, frame = 0;
function paintScale(scale = zoom.value) {
  if (!drawing.value || props.outline) return;
  const w = pinch?.width ?? drawing.value.offsetWidth;
  const h = pinch?.height ?? drawing.value.offsetHeight;
  stage.value.style.width = `calc(200vw + ${w*scale}px)`;
  stage.value.style.height = `calc(200dvh + ${h*scale}px)`;
  drawing.value.style.transform = `scale(${scale})`;
}
function paintGesture() {
  frame = 0;
  if (!pinch || !canvas.value) return;
  const { scale, x, y, left, top, dx, dy } = pinch;
  paintScale(scale);
  canvas.value.scrollTo(left + x * scale - dx, top + y * scale - dy);
}
function finishGesture() {
  if (!pinch) return;
  if (frame) {
    cancelAnimationFrame(frame);
    paintGesture();
  }
  zoom.value = pinch.scale;
  pinch = null;
}
// 轻点另一条时先确定落点，再无滚动聚焦，避免浏览器先把长段落首行滚进来。
let tap;
function outlineTouch(e) {
  if (e.type === "touchstart") {
    const field = e.target.closest(".node-text");
    const point = e.touches[0];
    tap = e.touches.length === 1 && field && field !== document.activeElement
      ? { field, x:point.clientX, y:point.clientY, time:e.timeStamp } : null;
    return;
  }
  if (!tap) return;
  const { field, x, y, time } = tap;
  const point = e.changedTouches[0];
  if (e.type === "touchcancel" || !point || Math.hypot(point.clientX-x,point.clientY-y)>8) {
    tap = null;
    return;
  }
  if (e.type !== "touchend") return;
  tap = null;
  if (!e.cancelable || e.timeStamp-time > 400 || e.touches.length) return;
  const pos = document.caretPositionFromPoint?.(x,y);
  const range = pos ? null : document.caretRangeFromPoint?.(x,y);
  const node = pos?.offsetNode ?? range?.startContainer;
  if (!node || !field.contains(node)) return;
  e.preventDefault();
  field.focus({preventScroll:true});
  window.getSelection().collapse(node,pos?.offset ?? range.startOffset);
}
function gesture(e) {
  if (ghost.value && e.touches.length === 1 && e.type === "touchmove" && e.cancelable) e.preventDefault();
  if (props.outline) return outlineTouch(e);
  if (e.touches.length !== 2) return finishGesture();
  if (e.cancelable) e.preventDefault();
  const [a,b] = e.touches;
  const distance = Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
  const x = (a.clientX+b.clientX)/2, y = (a.clientY+b.clientY)/2;
  if (!pinch) {
    cancelDrag?.();
    panel.value = "";
    selected.value = null;
    const r = drawing.value.getBoundingClientRect();
    const el = canvas.value;
    // 固定起始中点下的内容坐标，用当前中点反推绝对滚动位置，避免累计误差。
    pinch = { distance, start:zoom.value, scale:zoom.value,
      width:drawing.value.offsetWidth, height:drawing.value.offsetHeight,
      x:(x-r.left)/zoom.value, y:(y-r.top)/zoom.value,
      left:el.scrollLeft+r.left, top:el.scrollTop+r.top, dx:x, dy:y };
    return;
  }
  pinch.scale = Math.max(.25,Math.min(2,pinch.start*distance/pinch.distance));
  pinch.dx = x;
  pinch.dy = y;
  if (!frame) frame = requestAnimationFrame(paintGesture);
}
watch(zoom, () => paintScale(), { flush:"post" });
watch([down,()=>props.outline], () => {
  panel.value = "";
  nextTick(() => { paintScale(); center(); });
});
const height = ref(0);
const keyboard = navigator.virtualKeyboard;
const dock = ref(), viewportStyle = ref({});
// 只滚动画布，不让浏览器把笔记页和工具栏一起推走。
function revealCaret() {
  const el = canvas.value, field = document.activeElement;
  if (!el?.contains(field) || !dock.value || editing.value === null) return;
  const selection = window.getSelection();
  const range = selection?.rangeCount && field.contains(selection.focusNode)
    ? selection.getRangeAt(0).cloneRange() : null;
  range?.collapse(false);
  const caret = range?.getBoundingClientRect();
  // 轻点时选区可能还没就绪，整段文字的边界不能替代光标。
  if (props.outline && !caret?.height && field.textContent) return;
  const cursor = caret?.height ? caret : field.getBoundingClientRect();
  const view = el.getBoundingClientRect(), bar = dock.value.getBoundingClientRect();
  const top = Math.max(view.top,window.visualViewport?.offsetTop || 0) + 12;
  const bottom = bar.top - 12;
  const dx = Math.min(0,cursor.left-view.left-12) || Math.max(0,cursor.right-view.right+12);
  const dy = Math.min(0,cursor.top-top) || Math.max(0,cursor.bottom-bottom);
  if (dx || dy) el.scrollBy(dx,dy);
}
let touchButton;
function startToolbarTouch(e) {
  const button = e.target.closest("button");
  touchButton = e.touches.length === 1 && button ? {button, x:e.touches[0].clientX,y:e.touches[0].clientY} : null;
}
function endToolbarTouch(e) {
  const tap = touchButton;
  touchButton = null;
  if (!tap || !e.cancelable || e.touches.length) return;
  const p = e.changedTouches[0];
  if (Math.hypot(p.clientX-tap.x,p.clientY-tap.y)>8) return;
  e.preventDefault();
  tap.button.click();
}
function syncField(event) {
  const el = event.target.closest(".node-text[contenteditable=true]");
  if (!el || document.activeElement !== el) return;
  const id = Number(el.closest(".topic").dataset.node);
  selected.value = null;
  editing.value = active.value = id;
}
watch(editing, (id, previous, cleanup) => {
  typingId = null;
  if (id === null) return;
  dock.value?.querySelector(".formats")?.scrollTo(0,0);
  fit();
  // iOS 在焦点切换和键盘动画结束时可能没有派发 resize。
  const timers = [80,200,350,550,800,1200,1800].map(ms => setTimeout(checkViewport,ms));
  const poll = setInterval(checkViewport,600);
  cleanup(() => {
    timers.forEach(clearTimeout);
    clearInterval(poll);
  });
}, { flush:"post" });
let revealTimer;
function checkViewport() { fit(true); }
function fit(onlyChanges = false) {
  if (!canvas.value || paused) return;
  const view = mapViewport(window.visualViewport || {
    width:innerWidth,height:innerHeight,offsetTop:0,offsetLeft:0
  },keyboard?.boundingRect);
  const style = {
    top:view.top+"px", left:view.left+"px", width:view.width+"px", height:view.height+"px"
  };
  // 和聊天输入框一样补测键盘动画，尺寸未变时不打断手动滚动。
  if (onlyChanges === true && Object.keys(style).every(key => style[key] === viewportStyle.value[key])) return;
  viewportStyle.value = style;
  height.value = Math.max(110,view.top+view.height-canvas.value.getBoundingClientRect().top);
  clearTimeout(revealTimer);
  if (editing.value === null) return;
  if (props.outline) {
    const top = canvas.value.scrollTop;
    revealTimer = setTimeout(() => {
      if (canvas.value?.scrollTop === top) revealCaret();
    }, 100);
  } else nextTick(revealCaret);
}
// 位置仅存在这台设备，按文件区分。只在离开时测量，滚动中不遍历长文档。
const placeKey = props.noteId && "bench-place:" + props.noteId;
const mode = () => props.outline ? "outline" : down.value ? "down" : "right";
function savePlace() {
  const el = canvas.value;
  if (!placeKey || !el?.clientHeight || !drawing.value) return;
  const view = el.getBoundingClientRect();
  const box = drawing.value.getBoundingClientRect();
  const place = { mode:mode(), x:view.left-box.left, y:view.top-box.top,
    scope:scope.value, folded:[...folded.value] };
  if (props.outline) {
    // 记录第一条可见条目和条目内偏移，换屏宽后仍能回到这一段。
    const rows = drawing.value.children;
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo+hi) >>> 1;
      if (rows[mid].getBoundingClientRect().bottom <= view.top) lo = mid+1;
      else hi = mid;
    }
    if (rows[lo]) {
      place.row = Number(rows[lo].firstElementChild.dataset.node);
      place.offset = view.top-rows[lo].getBoundingClientRect().top;
    }
  }
  try { localStorage.setItem(placeKey,JSON.stringify(place)); } catch {}
}
function readPlace() {
  if (!placeKey) return;
  try {
    const p = JSON.parse(localStorage.getItem(placeKey));
    if (p?.mode !== mode() || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    if (Array.isArray(p.folded)) folded.value = new Set(p.folded.filter(id => get(id)?.children.length));
    if (!props.outline && Number.isInteger(p.scope) && get(p.scope)) scope.value = p.scope;
    return p;
  } catch {}
}
const initialPlace = readPlace();
function restorePlace(p) {
  const el = canvas.value;
  if (!el) return;
  if (!p) return center(-1);
  const view = el.getBoundingClientRect();
  const box = drawing.value.getBoundingClientRect();
  const row = props.outline && Number.isInteger(p.row) && field(p.row)?.closest(".branch");
  const y = row && Number.isFinite(p.offset)
    ? row.getBoundingClientRect().top + Math.min(p.offset,row.offsetHeight-1)
    : box.top + p.y;
  el.scrollBy(box.left+p.x-view.left,y-view.top);
}

// 切后台先收好未结束的输入法文字，再让笔记的隐藏事件落盘。
let paused;
function pauseEditor() {
  if (paused) return;
  cancelDrag?.();
  finishGesture();
  tap = touchButton = null;
  suppressTap = false;
  clearTimeout(revealTimer);
  savePlace();
  paused = {};
  const id = editing.value;
  if (id === null) return;
  const el = field(id);
  if (!el) return;
  if (el.composing) {
    el.composing = false;
    input({target:el},get(id));
  }
  if (id < 0) save();
  const selection = el.contains(window.getSelection()?.anchorNode) ? offsets(el) : [];
  paused = { id, label:markdown(el), selection };
}
function resumeEditor() {
  if (!paused || document.hidden) return;
  const state = paused;
  paused = null;
  fit();
  const el = state.id == null ? null : field(state.id);
  if (!el || menu.value || markdown(el) !== state.label || get(state.id)?.label !== state.label) return;
  if (document.activeElement !== document.body && document.activeElement !== el) return;
  focus(state.id,...state.selection);
  if (document.activeElement !== el) editing.value = null;
}
function visibility() {
  if (document.hidden) pauseEditor();
  else resumeEditor();
}
const lifecycle = new AbortController();
onMounted(() => {
  const options = { signal:lifecycle.signal, capture:true };
  document.addEventListener("visibilitychange",visibility,options);
  window.addEventListener("pagehide",pauseEditor,options);
  window.addEventListener("pageshow",resumeEditor,options);
  window.addEventListener("blur",pauseEditor,{signal:lifecycle.signal});
  window.addEventListener("focus",resumeEditor,{signal:lifecycle.signal});
  observer = new ResizeObserver(() => paintScale(pinch?.scale));
  observer.observe(drawing.value);
  paintScale();
  fit();
  keyboard?.addEventListener("geometrychange",fit);
  window.visualViewport?.addEventListener("resize",fit);
  window.visualViewport?.addEventListener("scroll",fit);
  window.addEventListener("resize",fit);
  window.addEventListener("scroll",fit);
  nextTick(()=>restorePlace(initialPlace));
  if (props.fresh && !initialPlace) { focus(-1,0,props.title.length); }
});
onBeforeUnmount(() => {
  lifecycle.abort();
  if (!paused) savePlace();
  cancelDrag?.();
  clearTimeout(revealTimer);
  observer.disconnect();
  cancelAnimationFrame(frame);
  keyboard?.removeEventListener("geometrychange",fit);
  window.visualViewport?.removeEventListener("resize",fit);
  window.visualViewport?.removeEventListener("scroll",fit);
  window.removeEventListener("resize",fit);
  window.removeEventListener("scroll",fit);
});
function pick(n) {
  if (dragged) { dragged = false; return; }
  panel.value = "";
  if (selected.value === n.id) return focus(n.id);
  active.value = selected.value = n.id;
  const box = canvas.value.getBoundingClientRect();
  const r = field(n.id).getBoundingClientRect();
  position.value = {
    left: Math.min(box.width-126,Math.max(126,r.left+r.width/2-box.left))+"px",
    top: Math.max(4,Math.min(box.height-125,r.top-box.top-58))+"px",
  };
}
function enter(n) {
  scope.value = n.id;
  folded.value.delete(n.id);
  selected.value = null;
  nextTick(()=>center(n.id));
}
function openMenu() {
  if (canvas.value.contains(document.activeElement)) document.activeElement.blur();
  menu.value = true;
}
async function action(kind) {
  const n = current.value, lines = tree.value.lines.slice();
  menu.value = false;
  const block = lines.slice(n.id,n.end);
  if (kind === "copy" || kind === "cut") {
    try { await navigator.clipboard.writeText(block.join("\n")); }
    catch { alert("无法写入剪贴板，内容已保留"); return; }
    if (kind === "copy" || get(n.id) !== n) return;
  }
  if (kind === "duplicate") {
    lines.splice(n.end,0,...block);
    commit(lines,n.end);
  } else if (kind === "remove") remove();
  else if (kind === "single") {
    if (!confirm("仅删除这个主题，保留下级？")) return;
    const delta = (n.children[0]?.depth ?? n.depth)-n.depth;
    const rest = block.slice(1).map((_,i)=>{
      const item = get(n.id+1+i);
      return " ".repeat(item.depth-delta)+item.label;
    });
    lines.splice(n.id,block.length,...rest);
    commit(lines,n.id-1);
  } else if (kind === "cut") {
    lines.splice(n.id,block.length);
    commit(lines,n.id-1);
  }
}
watch(()=>props.outline,()=>{ editing.value=null; selected.value=null; scope.value=-1; });
provide("map",{ outline:toRef(props,"outline"),editing,pick,selected,insert, active,folded,keys,input,startDrag,toggle,save,paste,before });
</script>

<template>
  <section class="editor" :class="{ outline, down:down && !outline, raised:editing!==null }" :style="{height:height+'px'}">
    <div class="canvas" :class="{ dragging:ghost }" ref="canvas" @focusin="syncField" @input="syncField" @click="syncField" @touchstart="gesture" @touchmove="gesture" @touchend="gesture" @touchcancel="gesture" @scroll="cancelDrag || (selected=null)" @pointerdown.capture="suppressTap=false" @click.capture="guardTap" @pointerdown="canvasDown">
      <div class="stage" ref="stage">
        <div class="drawing" ref="drawing">
          <template v-if="outline">
            <MapBranch v-for="row in rows" :key="row.node.id" :node="row.node" :level="row.level" />
          </template>
          <MapBranch v-else :node="get(scope) || tree.root" />
        </div>
      </div>
    </div>
    <div v-if="drop" class="drop-guide">
      <div v-if="drop.line.stem" class="insert-stem" :style="{
        left:drop.left-drop.line.inset+'px', bottom:'calc(100% - '+drop.top+'px)',
        height:drop.line.stem+'px', width:drop.line.inset+2+'px'
      }"></div>
      <div class="insert-line" :class="{vertical:drop.line.vertical}" :style="{left:drop.left+'px',top:drop.top+'px'}"></div>
    </div>
    <div v-if="ghost" class="ghost" :style="{left:ghost.x+'px',top:ghost.y+'px'}">{{ ghost.label }}</div>
    <button v-if="scope>=0" class="return" aria-label="返回完整导图" @click="enter(tree.root)"><MapIcon name="back"/></button>
    <div v-if="selected!==null && !ghost" class="context" :style="position" @pointerdown.prevent>
      <button v-if="current.children.length" @click="toggle(current); selected=null">{{folded.has(current.id)?'展开':'收缩'}}</button>
      <button v-if="current.id>=0 && scope!==current.id" @click="enter(current)">进入此主题</button>
      <button @click="focus(current.id)">编辑</button>
      <button v-if="current.id>=0" aria-label="更多操作" @click="openMenu"><MapIcon name="more"/></button>
    </div>
    <Sheet :open="menu" title="更多操作" @close="menu=false">
      <div class="options">
        <button @click="action('copy')">复制</button>
        <button @click="action('cut')">剪切</button>
        <button @click="action('duplicate')">创建副本</button>
        <button class="danger" @click="action('single')">仅删除当前主题</button>
        <button class="danger" @click="action('remove')">删除当前主题及下级主题</button>
      </div>
    </Sheet>
    <Teleport to="body" :disabled="editing===null">
    <div class="editor dock-layer" :class="{ pinned:editing!==null }"
      :style="editing!==null ? viewportStyle : undefined">
    <div v-show="!menu" ref="dock" class="dock" @pointerdown.prevent @mousedown.prevent @touchstart="startToolbarTouch" @touchend="endToolbarTouch">
      <div v-if="panel" class="popup">
        <template v-if="panel==='layout'">
          <button aria-label="缩小" :disabled="zoom<=.25" @click="zoom=Math.max(.25,zoom-.25); nextTick(()=>center())"><MapIcon name="minus"/></button>
          <button @click="zoom=1; nextTick(()=>center(scope))">{{ Math.round(zoom*100) }}%</button>
          <button aria-label="放大" :disabled="zoom>=2" @click="zoom=Math.min(2,zoom+.25); nextTick(()=>center())"><MapIcon name="plus"/></button>
          <button :aria-pressed="!down" @click="down=false; panel=''">向右排列</button>
          <button :aria-pressed="down" @click="down=true; panel=''">向下排列</button>
        </template>
      </div>
      <div class="bar tools">
        <div v-if="editing!==null || outline" class="formats">
          <template v-if="editing!==null">
            <button aria-label="加粗" @click="format('**')"><b>B</b></button>
            <button aria-label="斜体" @click="format('*')"><i>I</i></button>
            <button aria-label="删除线" @click="format('~~')"><s>S</s></button>
            <button aria-label="高亮" @click="format('==')"><mark>A</mark></button>
          </template>
          <template v-if="outline">
            <button aria-label="添加同级" @click="insert(false)"><MapIcon name="peer"/></button>
            <button aria-label="添加子分支" @click="insert(true)"><MapIcon name="child"/></button>
            <button aria-label="主题操作" :disabled="current.id<0" @click="openMenu"><MapIcon name="more"/></button>
          </template>
        </div>
        <button aria-label="撤销" :disabled="!past.length" @click="historyStep()"><MapIcon name="undo"/></button>
        <button aria-label="重做" :disabled="!future.length" @click="historyStep(true)"><MapIcon name="redo"/></button>
      </div>
      <div v-if="outline" class="bar">
        <button aria-label="减少缩进" :disabled="!(current.parent >= 0)" @click="indent(true)"><MapIcon name="out"/></button>
        <button aria-label="增加缩进" :disabled="current.prev == null" @click="indent(false)"><MapIcon name="in"/></button>
      </div>
      <div v-else class="bar">
        <button aria-label="添加同级" @click="insert(false)"><MapIcon name="peer"/></button>
        <button aria-label="添加子分支" @click="insert(true)"><MapIcon name="child"/></button>
        <button aria-label="布局" @click="panel=panel==='layout'?'':'layout'"><MapIcon name="map"/></button>
      </div>
    </div>
    </div>
    </Teleport>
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
.editor.raised, .editor.pinned { --dock: var(--dock-bottom, 12px); }
.raised .canvas { scroll-padding-bottom: calc(var(--dock) + 68px); }

.canvas { height: 100%; overflow: auto; overscroll-behavior: contain; scroll-padding: 26px 14px 96px; cursor: grab; }
.editor:not(.outline) .canvas { touch-action: pan-x pan-y; overflow-anchor: none; scroll-behavior: auto; }
.stage { position:relative; overflow:clip; }
.drawing { position:absolute; left:100vw; top:100dvh; display:flex; width:max-content; transform-origin:0 0; }
.outline .stage { display:contents; }
.outline .drawing { position:static; transform:none !important; }
.outline .drawing { display:block; width:100%; padding: 22px clamp(12px,3vw,50px) 130px; }
.outline .canvas { cursor: auto; overflow-anchor: none; scroll-behavior: auto; }
.editor :deep(button) { background: transparent; color: inherit; border: 0; padding: 0; font: inherit; display: grid; place-items: center; cursor: pointer; }
.editor :deep(button:disabled) { opacity: .3; }
.dock { display:flex; align-items:center; gap:8px; max-width:calc(100% - 32px); position:absolute; right:16px; bottom:var(--dock); }
.editor .dock { z-index:5; pointer-events:auto; }
.editor.dock-layer { display:contents; }
.editor.dock-layer.pinned { display:block; position:fixed; pointer-events:none; background:transparent; z-index:100; }
.bar,.popup,.return { display:flex; padding:5px 9px; background:var(--paper); border-radius:32px; box-shadow:0 2px 18px #0002; border:1px solid var(--soft); }
.tools { min-width:0; }
.formats { display:flex; min-width:0; overflow-x:auto; scrollbar-width:none; touch-action:pan-x; }
.bar button,.popup button { height:40px; min-width:48px; }
.popup { position:absolute; right:0; bottom:calc(100% + 8px); white-space:nowrap; }
.popup button { min-width:40px; padding:0 8px; border-radius:20px; }
.popup button[aria-pressed=true] { background:var(--soft); }
.editor .return { position:absolute; top:10px; left:12px; background:var(--paper); width:40px; height:40px; }
.context { position:absolute; transform:translateX(-50%); background:var(--fg); color:var(--paper); display:flex; border-radius:9px; white-space:nowrap; z-index:4; box-shadow:0 3px 12px #0002; }
.context button { height:36px; padding:0 10px; font-size:13px; }
.context button+button { border-left:1px solid #8886; }
.options button { display:block; width:100%; text-align:left; background:none; border:0; padding:16px; border-bottom:1px solid var(--line); }
.options .danger { color:var(--danger); }
.dragging :deep(.accept-child) { outline:2px dashed var(--focus); outline-offset:2px; }
.dragging :deep(.branch-add) { visibility:hidden; }
.drop-guide { position:absolute; inset:0; overflow:hidden; pointer-events:none; z-index:4; }
.insert-stem { position:absolute; border-left:2px dashed var(--focus); border-bottom:2px dashed var(--focus); transform:translateY(2px); }
.insert-line { position:absolute; width:88px; border-top:2px dashed var(--focus); }
.insert-line.vertical { width:0; height:54px; border-top:0; border-left:2px dashed var(--focus); }
.insert-line::before { content:""; position:absolute; width:7px; height:7px; border-radius:50%; background:var(--focus); transform:translate(-50%,-50%); }
.ghost { position: fixed; pointer-events: none; transform: translate(-50%,-135%); max-width: min(46vw,210px); overflow:hidden; white-space: nowrap; text-overflow: ellipsis; padding: 8px 16px; background: var(--soft); box-shadow: var(--shadow); border-radius: 10px; z-index: 5; }
@media (max-width: 520px) {
  .dock { right:10px; }
  .dock { gap:8px; }
  .bar { padding:3px 4px; }
  .bar button { min-width:min(10vw,40px); }
  .dock { max-width:calc(100% - 20px); }
  .popup button { padding:0 6px; min-width:36px; }
}
</style>
