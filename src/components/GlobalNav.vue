<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import { store } from "../store/index.js";
import Icon from "./Icon.vue";
import SeasonMarker from "./SeasonMarker.vue";

const route = useRoute();
const holiday = computed(() => store.settings.appearance?.theme === "christmas");
const items = [
  { path: "/", label: "主页", icon: "home", art: "Home" },
  { path: "/bench", label: "工作台", icon: "folder", art: "Workbench" },
  { path: "/record", label: "日常", icon: "calendar", art: "Days" },
  { path: "/memory", label: "记忆", icon: "heart", art: "Memory" },
  { path: "/settings", label: "设置", icon: "settings", art: "Settings" },
];
const active = computed(() => items.findIndex(item => item.path === route.path));
</script>

<template>
  <div class="nav-anchor">
    <nav aria-label="主导航" :style="{ '--index': active }">
      <span v-if="active >= 0" class="selection" aria-hidden="true" />
      <RouterLink v-for="item in items" :key="item.path" :to="item.path" replace :aria-label="item.label">
        <SeasonMarker v-if="holiday" :name="item.art" section />
        <svg v-else-if="item.icon === 'calendar'" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" aria-hidden="true">
          <rect x="4" y="5.5" width="16" height="15" rx="3"/>
          <path d="M8 3.5v4m8-4v4M4 10h16m-11.5 4h1m3.5 0h1m-5.5 3h1"/>
        </svg>
        <Icon v-else :name="item.icon" :size="24" stroke-width="1.35" />
      </RouterLink>
    </nav>
  </div>
</template>

<style scoped>
.nav-anchor { position: fixed; inset: auto 0 0; height: 0; z-index: 8; }
@media (min-width: 768px) and (min-height: 600px) {
  .nav-anchor { position: sticky; }
}
nav {
  position: absolute; bottom: calc(var(--safe-bottom) + 12px); left: 50%; transform: translateX(-50%);
  width: min(86%, 380px); display: grid; grid-template-columns: repeat(5, 1fr);
  padding: 4px; border-radius: 40px; background: color-mix(in srgb, var(--card) 86%, transparent);
  -webkit-backdrop-filter: blur(22px); backdrop-filter: blur(22px);
  box-shadow: 0 5px 24px #0002, inset 0 0 0 1px #ffffff26;
}
.selection {
  position: absolute; inset: 4px auto 4px 4px; width: calc((100% - 8px) / 5); border-radius: 30px;
  background: color-mix(in srgb, var(--ink) 11%, transparent);
  transform: translateX(calc(var(--index) * 100%));
}
@media (prefers-reduced-motion: no-preference) { .selection { transition: transform .24s ease; } }
a { display: grid; place-items: center; height: 44px; position: relative; color: var(--text-2); border-radius: 30px; }
a[aria-current] { color: var(--ink); }
a:active { transform: scale(.94); }
</style>
