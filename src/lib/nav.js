// 页面退出只有一个目的地，不读取历史栈或推测父页面。
export const goHome = router => router.replace('/');

// 全局只注册一次左边缘右划退出；音乐把手、弹层和输入操作不触发页面退出。
import { onMounted, onBeforeUnmount } from "vue";
export function useSwipeBack(onBack) {
  let sx = 0, sy = 0, on = false;
  const start = e => { if (e.touches.length !== 1 || e.target.closest?.(".music-dock, .music-edge-tab, .home-drawer-mask, .music-resize, .right-drawer-mask, .backdrop, .sp-mask, .ctx-mask, dialog, [role=dialog], input, textarea, [contenteditable=true]")) { on = false; return; } const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = sx < 28; };
  const end = e => {
    if (!on) return;
    on = false;
    const t = e.changedTouches[0];
    if (t.clientX - sx > 80 && Math.abs(t.clientY - sy) < 60) onBack();
  };
  const cancel = () => { on = false; };
  onMounted(() => { document.addEventListener("touchcancel", cancel, { passive: true }); document.addEventListener("touchstart", start, { passive: true }); document.addEventListener("touchend", end, { passive: true }); });
  onBeforeUnmount(() => { document.removeEventListener("touchcancel", cancel); document.removeEventListener("touchstart", start); document.removeEventListener("touchend", end); });
}
