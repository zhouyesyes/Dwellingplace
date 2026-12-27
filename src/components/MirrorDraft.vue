<script setup>
import { onBeforeUnmount, ref, watch } from "vue";
import Avatar from "./Avatar.vue";

const props = defineProps({ role: Object, trace: Object });
defineEmits(["close"]);
const shown = ref("");
const playing = ref(false);
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let timer, index = 0;

function advance() {
  clearTimeout(timer);
  const goal = props.trace.lines[index];
  playing.value = goal !== undefined;
  if (!playing.value) return;
  if (shown.value === goal) {
    index++;
    timer = setTimeout(advance, 650);
    return;
  }
  const chars = Array.from(shown.value);
  const removing = !goal.startsWith(shown.value);
  if (removing) chars.pop();
  else chars.push(Array.from(goal)[chars.length]);
  shown.value = reduced ? goal : chars.join("");
  timer = setTimeout(advance, removing ? 34 : 68);
}
function replay() {
  shown.value = "";
  index = 0;
  advance();
}
watch(() => props.trace.lines.length, count => {
  if (!count) replay();
  else if (!playing.value) advance();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <section class="mirror" role="dialog" aria-label="公开草稿" @keydown.esc="$emit('close')">
    <header>
      <Avatar :img="role.avatar" :name="role.name" :color="role.color" :size="24"/>
      <strong>{{ role.name }}</strong>
      <small>公开草稿</small>
      <button aria-label="关闭草稿" @click="$emit('close')">×</button>
    </header>
    <div class="paper">
      <span v-if="shown">{{ shown }}</span>
      <small v-else>{{ trace.lines.length ? "擦掉了…" : trace.done ? "这次没有公开草稿" : "等一等，看看会写些什么…" }}</small>
      <i v-if="playing || !trace.done"/>
    </div>
    <button v-if="trace.done && trace.lines.length" class="again" @click="replay">↺ 再看一次</button>
  </section>
</template>

<style scoped>
.mirror { position:fixed; width:288px; max-width:calc(100vw - 24px); box-sizing:border-box; padding:10px 14px; border-radius:18px; color:var(--text); background:var(--card); box-shadow:0 10px 34px #24233328; overflow:auto; }
header { display:flex; align-items:center; gap:7px; }
strong { font-size:13px; font-weight:600; max-width:42%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
button { border:0; padding:0; background:transparent; color:var(--text-2); }
header button { margin-left:auto; width:30px; height:30px; font-size:20px; }
.paper { margin:8px 0; min-height:3.2em; font-size:15px; line-height:1.6; overflow-wrap:anywhere; }
small,.again { color:var(--text-2); font-size:12px; }
.again { padding:5px 0; color:var(--accent); }
i { display:inline-block; width:2px; height:1em; margin-left:3px; vertical-align:-2px; background:var(--accent); }
@media (prefers-reduced-motion:no-preference) { i { animation:blink 1s infinite; } }
@keyframes blink { 50% { opacity:.2; } }
</style>
