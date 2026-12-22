<script setup>
import { computed } from 'vue';
import { store } from '../store/index.js';
import { appearanceSettings } from '../lib/appearance.js';
import { appearanceTheme, appearanceThemes } from '../lib/seasonTheme.mjs';
const selected = computed(() => appearanceTheme(store.settings.appearance?.theme));
</script>
<template>
 <div class="theme-picker" role="group" aria-label="界面主题">
  <button v-for="item in appearanceThemes" :key="item.id" class="theme-option" :class="item.id" :aria-pressed="selected===item.id" @click="appearanceSettings().theme=item.id">
   <span class="theme-preview" aria-hidden="true"><svg class="preview-star" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 2v12M2.8 5l10.4 6m0-6L2.8 11"/></svg><i class="preview-line"/><i class="preview-line short"/><i class="preview-dot"/></span>
   <span class="theme-caption"><strong>{{item.name}}</strong><span v-if="selected===item.id" class="theme-selected" aria-hidden="true">✓</span></span>
   <small>{{item.note}}</small>
  </button>
 </div>
</template>
<style scoped>
.theme-picker{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:8px 0 18px;}
.theme-option{min-width:0;padding:8px 8px 12px;border:1px solid var(--line);border-radius:18px;background:var(--card);color:var(--text);text-align:left;cursor:pointer;font:inherit;}
.theme-option[aria-pressed=true]{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);}
.theme-option:focus-visible{outline:2px solid var(--accent);outline-offset:4px;}
.theme-preview{position:relative;display:block;height:84px;border-radius:12px;overflow:hidden;background:linear-gradient(140deg,#faeee7,#fffaf4);}
.christmas .theme-preview{background:#e9eee2 url('../assets/themes/christmas-cover.svg') center 32% / cover;}
.preview-star{position:absolute;top:14px;right:15px;color:#ed8552;width:19px;height:19px;}
.christmas .preview-star{color:#a54f45;}
.preview-line{position:absolute;left:13px;bottom:24px;width:48%;height:4px;border-radius:3px;background:#b99583;opacity:.65;}
.preview-line.short{bottom:14px;width:30%;opacity:.35;}
.christmas .preview-line{background:#40644d;}
.preview-dot{position:absolute;bottom:13px;right:15px;width:7px;height:7px;border-radius:50%;background:#ed8552;}
.christmas .preview-dot{background:#a54f45;}
.theme-caption{display:flex;justify-content:space-between;align-items:center;margin:11px 5px 5px;font-size:13px;}
.theme-caption strong{font-weight:500;}.theme-selected{color:var(--accent);}.theme-option small{display:block;margin:0 5px;font-size:10px;line-height:1.6;color:var(--text-2);}
</style>
