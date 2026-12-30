<script setup>
import "./lib/snowDelivery.js";
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { exitPage, useSwipeBack } from "./lib/nav.js";
import { useAppearance } from "./lib/appearance.js";
import GlobalNav from "./components/GlobalNav.vue";
import WorldDrawer from "./components/WorldDrawer.vue";
import MusicDock from "./components/MusicDock.vue";
import FloatingLyrics from "./components/FloatingLyrics.vue";
import DeviceWindow from "./components/device/DeviceWindow.vue";
import { musicTabletWidth, startMusicResize, adjustMusicWidth } from "./lib/musicDock.js";
import { tabletLayout } from "./lib/layout.js";
import Icon from "./components/Icon.vue";
import Foreground from "./components/Foreground.vue";
import Cropper from "./components/Cropper.vue";
import FullEditor from "./components/FullEditor.vue";
import { store } from "./store/index.js";
import { toastText } from "./lib/toast.js";

import { homeDrawerOpen } from "./lib/homeShell.js";
import { fileActivity } from "./lib/filePicker.js";

useAppearance();
const route = useRoute();
const inFile = computed(() => route.path.startsWith("/bench/n/"));
const router = useRouter();
useSwipeBack(() => { if (route.path !== '/') exitPage(router); });
const tab = computed(() => route.meta.tab);
// 书架自带底栏，聊天、阅读、编辑和详情页保留完整空间。
const showNav = computed(() => ["home", "record", "memory", "settings"].includes(tab.value)
  || (tab.value === "bench" && !route.query.f)
  || ["/letters", "/write"].includes(route.path) || route.path.startsWith("/mail/"));
const worldOpen = homeDrawerOpen;
watch(tabletLayout, () => { worldOpen.value = false; });
watch(() => route.path, () => { worldOpen.value = false; }, { flush: "sync" });

// iPhone：聊天页是整屏固定的，键盘弹出时 iOS 会把整页（window / visualViewport）顶上去，
// 键盘收起后有时不复原：顶栏不见了、下面空一截、触摸位置和画面对不上，输入框点不动。
// 判断「键盘收起了」看屏幕高度（不看焦点：点别处收起键盘时，输入框有时还占着焦点）；收起了还偏着就复位
const inChat = () => /^\/(chat|group)(\/|$)/.test(route.path); // 群聊路径是 /group（后面没有斜杠），以前漏了它
const kbOpen = () => { const vv = window.visualViewport; return !!vv && (vv.height < window.innerHeight * 0.8 || window.innerHeight - vv.height > 160); };
const shifted = () => { const vv = window.visualViewport; return !!(window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || (vv && (vv.offsetTop > 1 || vv.pageTop > 1))); };
function resetViewport() {
  if (!inChat() || kbOpen() || !shifted()) return;
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  // 光滚回去不够时：让聊天页按现在的屏幕高度重新排一次（iOS 会重新对准点哪里是哪里）
  const chat = document.querySelector("div.chat");
  if (chat) { chat.style.height = `${window.innerHeight}px`; requestAnimationFrame(() => { chat.style.height = ""; }); }
}
function resetSoon() { [0, 60, 250, 500, 900, 1500].forEach(ms => setTimeout(resetViewport, ms)); }
// 键盘开着：聊天页只占键盘上面看得见的那块（高度、位置跟着 visualViewport 走），输入框就贴在键盘上面
// （以前靠 iOS 自己把整页顶上去露出输入框；有的键盘带翻译栏特别高，或者顶的时候被上面复位抢回去，输入框就被键盘盖住了）
function fitChat() {
  const chat = document.querySelector("div.chat"); // 主页的聊天条也叫 chat，只认聊天页那个 div
  if (!chat) return;
  const vv = window.visualViewport;
  if (inChat() && kbOpen()) {
    const sc = chat.querySelector(".scroll");
    const stick = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 140;
    chat.style.top = `${Math.round(vv.offsetTop)}px`;
    chat.style.height = `${Math.round(vv.height)}px`;
    if (stick) sc.scrollTop = sc.scrollHeight;
  } else if (chat.style.top) {
    chat.style.top = "";
    chat.style.height = "";
  }
}
document.addEventListener("focusout", resetSoon);
// 键盘弹出的那一下 iOS 的 resize 事件有时来得早或漏掉（这时屏幕高度还没缩够），输入框就留在键盘下面：
// 点进输入框后的一小会儿里反复量一次，键盘开着期间也每隔一会儿校一次
document.addEventListener("focusin", e => {
  if (!inChat() || !e.target.closest?.("textarea,input,[contenteditable]")) return;
  [0, 80, 200, 350, 550, 800, 1200, 1800].forEach(ms => setTimeout(fitChat, ms));
});
setInterval(() => { if (inChat() && kbOpen()) fitChat(); }, 600);
window.visualViewport?.addEventListener("resize", () => { fitChat(); resetSoon(); });
window.visualViewport?.addEventListener("scroll", () => { fitChat(); resetViewport(); });
window.addEventListener("scroll", resetViewport, { passive: true });
// 点输入框和按钮以外的地方：让输入框真的失去焦点（键盘收了、焦点还留着，iOS 就会卡在半路），再复位
document.addEventListener("touchend", e => {
  if (!inChat() || e.target.closest?.("textarea,input,button,a,[contenteditable]")) return;
  const el = document.activeElement;
  if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.blur();
  resetSoon();
}, { passive: true });
// 切回 App 时也复位一次
document.addEventListener("visibilitychange", () => { if (!document.hidden) resetSoon(); });

// 字号：小 / 标准 / 大
const FONT = { small: "81.25%", standard: "87.5%", large: "96.875%" };
watch(() => store.settings.fontSize, size => {
  document.documentElement.style.fontSize = FONT[size] || FONT.standard;
}, { immediate: true });
</script>

<template>
  <div class="app-workspace" :class="{ 'is-tablet': tabletLayout }" :style="{ '--sidebar-width': musicTabletWidth + 'px' }">
  <aside v-if="tabletLayout" class="tablet-sidebar" aria-label="音乐区"><MusicDock tablet @resize="adjustMusicWidth" /></aside>
  <div class="workspace-page" :class="{ 'with-nav': showNav }" aria-label="当前页面">
  <button v-if="tab && route.path !== '/' && !(tab === 'bench' && route.query.f)" class="icon-btn public-exit-button" aria-label="返回" @click="exitPage(router)"><Icon name="back" /></button>
  <RouterView v-slot="{ Component }">
    <component :is="Component" :key="inChat() ? route.path : undefined" />
  </RouterView>
  <GlobalNav v-if="showNav" />
  </div>
  </div>
  <Foreground v-if="!inFile && tab !== 'bench' && (tab || store.settings.appearance?.theme === 'christmas' || store.settings.foreground === 'snow')" />
  <button v-if="!tabletLayout && !inFile" class="music-edge-tab" :class="{ 'is-open': worldOpen, 'christmas-bookmark':store.settings.appearance?.theme==='christmas' }" :aria-hidden="worldOpen" :tabindex="worldOpen ? -1 : 0" aria-label="展开音乐抽屉，可左右拖动" @pointerdown="startMusicResize" @click="event => { if (event.detail === 0) worldOpen = true; }"><span /></button>
  <WorldDrawer :open="worldOpen" @close="worldOpen = false" />
  <FloatingLyrics v-if="!inFile" />
  <DeviceWindow />
  <Cropper />
  <FullEditor />
  <!-- 选图时不再盖一层「请在相册中选择」，只在处理图片的那一会儿提示一下 -->
  <div v-if="fileActivity.processing" class="file-progress" role="status" aria-live="polite">
    <div>正在处理图片…</div>
  </div>
  <Transition name="fade"><div v-if="toastText" class="toast">{{ toastText }}</div></Transition>
</template>

<style scoped>
.workspace-page.with-nav > :is(.page, .letters, .record),
.workspace-page.with-nav :deep(.home-dashboard) { padding-bottom: calc(var(--safe-bottom) + 88px); }
.workspace-page.with-nav:has(:is(input, textarea, [contenteditable=true]):focus) > .nav-anchor { display: none; }
.file-progress { position: fixed; inset: 0; z-index: 90; display: grid; place-items: center; background: var(--bg); color: var(--text); }
.file-progress > div { padding: 24px; background: var(--card); border-radius: 16px; }
</style>
