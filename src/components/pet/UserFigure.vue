<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import atlas from "../../assets/user/daily-cardigan.png";

const props = defineProps({
  action: { type: String, default: "idle" },
  direction: { type: String, default: "front" },
  size: { type: Number, default: 80 },
  paused: Boolean,
});
const directions = { front: 0, back: 1, left: 2, right: 3, "front-left": 4, "front-right": 5, "back-left": 6, "back-right": 7 };
const poses = { blink: 17, wave: 18, think: 19, sit: 20, read: 21, type: 22, throw: 23 };
// 各帧按人物透明边界居中，脚底统一到每格的第 224 像素。
const offsets = [
  [-4, -30], [-0.5, -30], [2, -30], [6.5, -30],
  [-5, -28], [2.5, -28], [0.5, -28], [6, -28],
  [-2.5, -13], [-2.5, -12], [-2, -11], [2.5, -11],
  [-6, -1], [3.5, 0], [2.5, 2], [1, 1],
  [-4.5, -6], [-1, -6], [5, -6], [9, -5],
  [-5.5, -5], [-1.5, -5], [2.5, -7], [9, -10],
];
const tick = ref(0), visible = ref(!document.hidden);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const reduced = ref(motion.matches);
let timer;
const frame = computed(() => {
  if (props.action === "walk") {
    if (reduced.value || props.paused) return directions[props.direction] ?? 0;
    return (props.direction === "left" ? 12 : 8) + tick.value % 4;
  }
  if (props.action === "wave" && !reduced.value && !props.paused) return tick.value % 4 < 2 ? 18 : 16;
  if (props.action in poses) return poses[props.action];
  if (props.direction !== "front") return directions[props.direction] ?? 0;
  return !reduced.value && !props.paused && tick.value % 32 === 31 ? 17 : 16;
});
const style = computed(() => {
  const [x, y] = offsets[frame.value];
  const scale = props.size / 256;
  return {
    width: props.size + "px",
    height: props.size + "px",
    backgroundImage: `url(${atlas})`,
    backgroundPosition: `calc(${(frame.value % 4) / 3 * 100}% + ${x * scale}px) calc(${Math.floor(frame.value / 4) / 5 * 100}% + ${y * scale}px)`,
  };
});
watch([() => props.action, () => props.direction], () => { tick.value = 0; });
watch([() => props.paused, reduced, visible], ([paused, reduce, foreground]) => {
  clearInterval(timer);
  if (!paused && !reduce && foreground) timer = setInterval(() => { tick.value++; }, 140);
}, { immediate: true });
const onVisibility = () => { visible.value = !document.hidden; };
const onMotion = () => { reduced.value = motion.matches; };
onMounted(() => {
  document.addEventListener("visibilitychange", onVisibility);
  motion.addEventListener("change", onMotion);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", onVisibility);
  motion.removeEventListener("change", onMotion);
});
</script>

<template>
  <span class="user-figure" :style="style" :data-action="action" :data-frame="frame" role="img" aria-label="绿色开衫像素小人" />
</template>

<style scoped>
.user-figure { display: block; flex: none; background-size: 400% 600%; background-repeat: no-repeat; image-rendering: pixelated; user-select: none; -webkit-user-select: none; }
</style>
