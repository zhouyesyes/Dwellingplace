import { ref } from "vue";
// 平板横竖屏都保留双栏，矮屏手机横屏仍使用原来的单栏。
const media = window.matchMedia("(min-width: 768px) and (min-height: 600px)");
export const tabletLayout = ref(media.matches);
const changed = event => { tabletLayout.value = event.matches; };
media.addEventListener("change", changed);
if (import.meta.hot) import.meta.hot.dispose(() => media.removeEventListener("change", changed));
export const sidebarAction = ref(null);
export function requestSidebarAction(type) { sidebarAction.value = { type, at: performance.now() }; }
