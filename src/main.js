import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";
import { loadStore, store } from "./store/index.js";
import { startOrientationCards } from "./lib/roleOrientation.js";
import { startMusiBridge } from "./lib/musiBridge.js";
import { startAvatarReferences } from "./lib/avatarReference.js";
import { startPetReferences } from "./lib/petReference.js";
import { startWake } from "./lib/wake.js";
import { startSync } from "./lib/sync.js";
import { startCrabBook } from "./lib/crabBook.js";
import { startCodexJobs } from "./lib/codexJobs.js";
import "./styles/base.css";
import "./styles/mobile-shell.css";
import "./styles/home-dashboard.css";
import "./styles/tablet-shell.css";
import "./lib/theme.js"; // 深色 / 浅色：要在组件之前就定好

// 离线缓存（只在正式版里）
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
// 万一某个文件没下载下来，刷新一次
addEventListener("vite:preloadError", () => location.reload());

// 读取本地数据与样式下载同时开始，等样式可用再挂载，避免首屏布局跳动。
const stylesReady = Array.from(document.querySelectorAll('link[data-qisuo-style][media="print"]'), link =>
  new Promise(resolve => {
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", resolve, { once: true });
  })
);
Promise.all([loadStore(), ...stylesReady]).then(() => {
  // 首次启用新外观只替换旧的默认气泡，自选颜色继续沿用原字段。
  if (!store.settings.mobileShellTheme) {
    for (const role of store.roles) {
      if (["#eeeff3", "#e3effd"].includes(role.bubbleColor)) role.bubbleColor = "#fffaf6";
    }
    store.profile.bubbleColor ||= "#ffe9dd";
    store.settings.mobileShellTheme = "peach";
  }
  createApp(App).use(router).mount("#app");
  router.isReady().then(() => window.qisuoIntro?.ready());
  startPetReferences();
  startAvatarReferences();
  startMusiBridge();
  startOrientationCards();
  startWake(router);
  startSync();
  startCrabBook();
  startCodexJobs();
});

import "./styles/music-dock.css";

import "./styles/season-theme.css";
