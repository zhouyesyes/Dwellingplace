<script setup>
import { nextTick, ref, watch } from "vue";
import MusicDock from "./MusicDock.vue";
import { musicDockWidth, adjustMusicWidth } from "../lib/musicDock.js";
import { homeDrawerOpen } from "../lib/homeShell.js";
const props = defineProps({ open: Boolean, role: Object, thread: Object });
const emit = defineEmits(["close", "threads", "search", "summary"]);
const panel = ref(null);
let previousFocus;
function close() { homeDrawerOpen.value = false; emit("close"); }
watch(() => props.open, async on => {
  if (on) { previousFocus = document.activeElement; await nextTick(); panel.value?.focus({ preventScroll: true }); }
  else previousFocus?.focus?.({ preventScroll: true });
});
function keydown(event) {
  if (event.key === "Escape") close();
  if (event.key !== "Tab") return;
  const nodes = [...panel.value.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), summary")].filter(n => n.getClientRects().length);
  const first = nodes[0], last = nodes.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}
</script>
<template><Teleport to="body"><Transition name="home-drawer"><div v-if="open" class="home-drawer-mask" @click.self="close" @keydown="keydown"><aside ref="panel" class="home-drawer-panel music-only-panel" :style="{ width: musicDockWidth + 'px' }" role="dialog" aria-modal="true" aria-label="音乐抽屉" tabindex="-1"><MusicDock @resize="adjustMusicWidth" /></aside></div></Transition></Teleport></template>
