<script setup>
import { onBeforeUnmount, ref, watch } from "vue";
import Avatar from "./Avatar.vue";
import Icon from "./Icon.vue";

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
      <span class="spacer" />
      <button v-if="trace.done && trace.lines.length" aria-label="再看一次" @click="replay"><Icon name="refresh" :size="17" /></button>
      <button aria-label="关闭草稿" @click="$emit('close')"><Icon name="close" :size="17" /></button>
    </header>
    <div class="paper">
      <span v-if="shown">{{ shown }}</span>
      <small v-else>{{ trace.lines.length ? "擦掉了…" : trace.done ? "这次没有公开草稿" : "等一等，看看会写些什么…" }}</small>
      <i v-if="playing || !trace.done"/>
    </div>
  </section>
</template>

<style scoped>
.mirror {
  width:100%; max-width:520px; margin:0 auto 10px; box-sizing:border-box;
  padding:9px 15px 13px; border-radius:23px; color:var(--text);
  background:rgba(var(--glass-rgb),.92);
  border:1px solid rgba(255,255,255,.32);
  box-shadow:inset 0 1px 0 #ffffff30, 0 6px 22px #28203812;
}
@supports ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))) {
  .mirror {
    background:linear-gradient(120deg,#ffffff12,transparent 70%),rgba(var(--glass-rgb),.61);
    -webkit-backdrop-filter:blur(22px) saturate(145%);
    backdrop-filter:blur(22px) saturate(145%);
  }
}
@media (prefers-reduced-transparency:reduce) { .mirror { background:var(--card); } }
.above-pets { margin-bottom:72px; }
header { display:flex; align-items:center; gap:7px; }
.spacer { flex:1; }
strong { font-size:13px; font-weight:600; min-width:0; max-width:42%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
button { border:0; padding:0; background:transparent; color:inherit; }
header button { flex:none; display:grid; place-items:center; width:36px; height:32px; opacity:.85; }
.paper { margin-top:4px; min-height:1.6em; max-height:18dvh; overflow:auto; font-size:15px; line-height:1.6; overflow-wrap:anywhere; }
small { color:inherit; opacity:.8; font-size:12px; white-space:nowrap; }
i { display:inline-block; width:2px; height:1em; margin-left:3px; vertical-align:-2px; background:var(--accent); }
@media (prefers-reduced-motion:no-preference) { i { animation:blink 1s infinite; } }
@keyframes blink { 50% { opacity:.2; } }
</style>
