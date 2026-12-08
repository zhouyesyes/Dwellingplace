// 返回上一页；如果是直接打开的页面（没有上一页），就回到指定页面
export const navigationArea = path => {
  const first = String(path || "/").split(/[?#]/)[0].split("/")[1];
  if (["chat", "group"].includes(first)) return "chat";
  if (["books", "read"].includes(first)) return "books";
  return first || "home";
};
export function goBack(router, fallback) {
  if (fallback === "/" || router.currentRoute.value.path === fallback) return router.replace("/");
  const back = window.history.state?.back;
  // 抽屉切换过区域后，返回只在当前区域内走，不绕回以前打开的别处。
  if (back && navigationArea(back) === navigationArea(router.currentRoute.value.path)) router.back();
  else router.replace(fallback);
}

// 手机上从屏幕左边缘往右一划 = 返回（像 Obsidian 手机版；iOS 网页应用自带的返回手势不一定有）
import { onMounted, onBeforeUnmount } from "vue";
export function useSwipeBack(onBack) {
  let sx = 0, sy = 0, on = false;
  const start = e => { if (e.target.closest?.(".music-edge-tab, .home-drawer-mask, .music-resize, .right-drawer-mask")) { on = false; return; } const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = sx < 28; };
  const end = e => {
    if (!on) return;
    on = false;
    const t = e.changedTouches[0];
    if (t.clientX - sx > 80 && Math.abs(t.clientY - sy) < 60) onBack();
  };
  onMounted(() => { document.addEventListener("touchstart", start, { passive: true }); document.addEventListener("touchend", end, { passive: true }); });
  onBeforeUnmount(() => { document.removeEventListener("touchstart", start); document.removeEventListener("touchend", end); });
}
