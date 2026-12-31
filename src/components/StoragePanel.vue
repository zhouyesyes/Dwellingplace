<script setup>
import { ref, onMounted, onBeforeUnmount } from "vue";
import { inspectStorage, clearAssets, clearSpeech } from "../lib/localStorageUsage.js";
import { releaseSpeechCache } from "../lib/media.js";
import Icon from "./Icon.vue";

const total = ref(null), report = ref(null), busy = ref(false), status = ref("");
let closed = false;
const size = n => n >= 1048576 ? (n/1048576).toFixed(1)+" MB" : Math.ceil(n/1024)+" KB";
async function estimate() {
  try { total.value = (await navigator.storage?.estimate())?.usage; } catch { total.value=null; }
}
onMounted(estimate);
onBeforeUnmount(()=>{closed=true;});
async function scan(label) {
  if (busy.value) return;
  const speech = label==="朗读缓存";
  if (label && !confirm(speech ? "清理本机朗读缓存？再次朗读需要重新生成，可能产生费用。原始消息和录音会保留。" : "清理本机网页资源缓存？下次打开需要联网重新加载。聊天、图片、书籍和同步数据会保留。")) return;
  busy.value=true;
  status.value="";
  try {
    if (label) {
      if (speech) { await clearSpeech(); releaseSpeechCache(); }
      else await clearAssets();
    }
    report.value=await inspectStorage(()=>closed);
    await estimate();
    if (label) status.value="清理完成，浏览器的总占用可能稍后更新。";
  } catch { status.value="操作未完成，请重新查看明细。"; }
  finally { busy.value=false; }
}
</script>

<template>
  <details class="card storage" @toggle="$event.target.open && !report && scan()">
    <summary>存储占用与缓存<span>{{ total == null ? '查看明细' : '约 '+size(total) }}</span><Icon name="right" :size="16"/></summary>
    <p>总量来自浏览器的网站存储估算，明细按本机内容估算，两者可能不同。只清理你选中的缓存。</p>
    <div v-for="[label,n] in report?.rows" :key="label" class="entry">
      {{ label }}<span>{{ size(n) }}</span>
      <button v-if="n && ['网页资源缓存','朗读缓存'].includes(label)" class="btn soft small" :disabled="busy" @click="scan(label)">清理</button>
    </div>
    <p v-if="report?.partial">部分存储无法读取，明细不完整。</p>
    <p v-else-if="report && !report.rows.some(([k,n])=>n && ['网页资源缓存','朗读缓存'].includes(k))">没有可清理的缓存。</p>
    <p role="status">{{ status }}</p>
    <button class="btn soft wide" :disabled="busy" @click="scan()">{{ busy ? '正在处理…' : '重新统计' }}</button>
  </details>
</template>

<style scoped>
.storage { padding:0 18px; }
.storage[open] { padding-bottom:16px; }
summary,.entry { display:flex; align-items:center; gap:10px; min-height:48px; }
summary { cursor:pointer; font-weight:600; min-height:60px; }
summary::-webkit-details-marker { display:none; }
.storage[open] summary svg { transform:rotate(90deg); }
.entry { border-top:1px solid var(--line); }
span { margin-left:auto; font-variant-numeric:tabular-nums; font-weight:400; }
span,p { color:var(--text-2); font-size:.9rem; }
p { line-height:1.6; margin:0 0 12px; }
</style>
