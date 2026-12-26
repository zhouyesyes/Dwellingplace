<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import UserFigure from "./UserFigure.vue";

const props = defineProps({ typing: Boolean });
const activity = ref("idle"), direction = ref("front"), offset = ref(0), walking = ref(false);
const foreground = ref(!document.hidden);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const reduced = ref(motion.matches);
const action = computed(() => props.typing ? "type" : activity.value);
const idleActions = ["wave", "sit", "read", "think", "walk"];
let timer, reset, nextAction = 0;
function clearTimers() {
  clearTimeout(timer);
  clearTimeout(reset);
}
function schedule() {
  clearTimers();
  if (!foreground.value || reduced.value || props.typing) return;
  timer = setTimeout(() => {
    activity.value = idleActions[nextAction++ % idleActions.length];
    walking.value = activity.value === "walk";
    if (walking.value) {
      direction.value = offset.value ? "left" : "right";
      offset.value = offset.value ? 0 : 24;
    } else direction.value = "front";
    reset = setTimeout(() => {
      activity.value = "idle";
      walking.value = false;
      direction.value = "front";
      schedule();
    }, walking.value ? 1120 : 2400);
  }, 6000 + Math.random() * 4000);
}
function wave() {
  clearTimers();
  walking.value = false;
  activity.value = "wave";
  direction.value = "front";
  reset = setTimeout(() => { activity.value = "idle"; schedule(); }, 1400);
}
watch([() => props.typing, foreground, reduced], () => {
  activity.value = "idle";
  walking.value = false;
  direction.value = "front";
  schedule();
}, { immediate: true });
const onVisibility = () => { foreground.value = !document.hidden; };
const onMotion = () => { reduced.value = motion.matches; };
onMounted(() => {
  document.addEventListener("visibilitychange", onVisibility);
  motion.addEventListener("change", onMotion);
});
onBeforeUnmount(() => {
  clearTimers();
  document.removeEventListener("visibilitychange", onVisibility);
  motion.removeEventListener("change", onMotion);
});
</script>

<template>
  <button class="user-figure-dock" :class="{ walking }" :style="{ transform: `translateX(${offset}px)` }"
    type="button" aria-label="我的像素形象，点击挥手" @click="wave">
    <UserFigure :action="action" :direction="direction" :paused="!foreground" />
  </button>
</template>

<style scoped>
.user-figure-dock { position: absolute; z-index: 3; left: calc(25% - 40px); bottom: calc(100% - 10px); width: 80px; height: 80px; border: 0; padding: 0; background: none; cursor: pointer; touch-action: manipulation; }
.user-figure-dock.walking { transition: transform 1.12s linear; }
.user-figure-dock:focus-visible { outline: 2px solid var(--ink); outline-offset: -8px; border-radius: 12px; }
@media (prefers-reduced-motion: reduce) { .user-figure-dock { transition: none; } }
</style>
