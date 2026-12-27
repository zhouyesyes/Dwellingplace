<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import Avatar from "./Avatar.vue";

const props = defineProps({ role: Object, thread: Object, trace: Object });
const open = ref(false);
const playback = ref(null);
const active = computed(() => playback.value || props.trace);
const shown = ref("");
const editing = ref(false);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let holdTimer, stepTimer, closeTimer, held = false, temporary = false, index = 0;

function close() {
  open.value = false;
  playback.value = null;
  clearTimeout(stepTimer);
  clearTimeout(closeTimer);
}
function markViewed() {
  if (!playback.value && props.trace?.lines.length && !props.trace.done)
    props.trace.viewed = !!props.thread.shareMirrorView;
}
function advance() {
  clearTimeout(stepTimer);
  const trace = active.value;
  if (!open.value || !trace) return;
  if (index >= trace.lines.length) {
    editing.value = false;
    if (trace.done && trace.lines.length) closeTimer = setTimeout(close, 2000);
    return;
  }
  editing.value = true;
  const goal = trace.lines[index];
  if (shown.value === goal) {
    index++;
    stepTimer = setTimeout(advance, 600);
    return;
  }
  const chars = Array.from(shown.value);
  const removing = !goal.startsWith(shown.value);
  if (removing) chars.pop();
  else chars.push(Array.from(goal)[chars.length]);
  shown.value = reduced ? goal : chars.join("");
  stepTimer = setTimeout(advance, removing ? 34 : 68);
}
function start() {
  clearTimeout(closeTimer);
  clearTimeout(stepTimer);
  shown.value = "";
  index = 0;
  editing.value = false;
  open.value = true;
  markViewed();
  advance();
}
function replay(trace) {
  playback.value = trace;
  start();
}
function press(e) {
  if (e.button !== 0 || !e.isPrimary) return;
  e.currentTarget.setPointerCapture(e.pointerId);
  held = false;
  holdTimer = setTimeout(() => {
    held = true;
    temporary = !open.value;
    if (temporary) start();
  }, 360);
}
function release() {
  clearTimeout(holdTimer);
  if (temporary) close();
  temporary = false;
}
function cancel() { release(); held = false; }
function tap(e) {
  if (!held || e.detail === 0) open.value ? close() : start();
  held = false;
}
watch(() => props.trace, (trace, previous) => {
  if (!open.value) return;
  if (playback.value || (previous && !previous.done)) close();
  else if (trace) start();
});
watch(() => [props.trace?.lines.length, props.trace?.done], () => {
  if (!open.value || playback.value) return;
  markViewed();
  if (props.trace?.done && !props.trace.lines.length) {
    clearTimeout(stepTimer);
    shown.value = "";
    index = 0;
    editing.value = false;
    closeTimer = setTimeout(close, 2000);
  } else if (!editing.value) advance();
});
onBeforeUnmount(() => { clearTimeout(holdTimer); close(); });
defineExpose({ open, tap, press, release, cancel, replay });
</script>

<template>
  <section v-if="open" class="mirror" aria-label="公开草稿">
    <header>
      <Avatar :img="role.avatar" :name="role.name" :color="role.color" :size="24"/>
      <strong>{{ role.name }}</strong>
      <small>{{ playback || (active?.done && active.lines.length) ? "草稿回放" : "公开草稿" }}</small>
      <button aria-label="收起草稿" @click="close">×</button>
    </header>
    <div class="paper">
      <span v-if="shown">{{ shown }}</span>
      <span v-else class="hint">{{ index ? "擦掉了…" : active && !active.done ? "等一等，看看会写些什么…" : "还没有公开的草稿" }}</span>
      <i v-if="editing || (active && !active.done)" />
    </div>
    <label v-if="!playback">
      <input type="checkbox" v-model="thread.shareMirrorView" @change="markViewed">让 {{ role.name }} 知道我看过草稿
    </label>
    <small v-else>仅本次打开栖所期间可回放</small>
  </section>
</template>

<style scoped>
.mirror { margin:2px auto 8px; padding:8px 13px 10px; border-radius:19px; max-width:760px; color:var(--text); background:color-mix(in srgb,var(--accent) 6%,var(--card)); border:1px solid color-mix(in srgb,var(--accent) 20%,transparent); }
header,label { display:flex; align-items:center; gap:7px; }
strong { font-size:13px; font-weight:600; max-width:45%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
header button { border:0; padding:0; background:transparent; margin-left:auto; width:30px; height:30px; color:var(--text-2); font-size:19px; }
.paper { margin:6px 0 9px; min-height:1.6em; font-size:15px; line-height:1.6; overflow-wrap:anywhere; }
.hint,label,small { color:var(--text-2); font-size:12px; }
label input { width:14px; height:14px; margin:0; accent-color:var(--accent); }
i { display:inline-block; width:2px; height:1em; margin-left:3px; vertical-align:-2px; background:var(--accent); }
@media (prefers-reduced-motion:no-preference) { i { animation:blink 1s infinite; } }
@keyframes blink { 50% { opacity:.2; } }
</style>
