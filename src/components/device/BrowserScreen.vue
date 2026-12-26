<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { serversForMode } from '../../lib/mcp.js';
import { deviceFrames, safePageOrigin } from '../../lib/deviceActivity.js';
import Icon from '../Icon.vue';

const props = defineProps({ roleId: String });
defineEmits(['settings']);
// 与工具页共用已授权的服务器 Chrome，只取视口，不向网页发送操作。
const endpoint = computed(() => {
  const server = serversForMode(props.roleId).find(s => s.browser && !s.viaRelay);
  const url = server?.url?.trim();
  return /\/chrome\/?$/.test(url || '') ? url.replace(/\/chrome\/?$/, '/chromectl/') : '';
});
const shot = shallowRef(null), busy = ref(false), error = ref(false);
const auto = ref(false), expanded = ref(false), visible = ref(!document.hidden);
const frame = computed(() => visible.value && (shot.value || deviceFrames[props.roleId]));
let request, timer;
function stop() {
  clearTimeout(timer);
  request?.abort();
  request = null;
  busy.value = false;
}
async function refresh() {
  if (!endpoint.value || !visible.value || busy.value) return;
  clearTimeout(timer);
  const current = request = new AbortController();
  const timeout = setTimeout(() => current.abort(), 12000);
  busy.value = true;
  try {
    const res = await fetch(endpoint.value, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'screenshot' }), signal: current.signal,
      cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (request !== current) return;
    if (typeof data.image !== 'string' || !data.image || data.image.length > 6000000) throw Error();
    shot.value = { src: 'data:image/jpeg;base64,' + data.image, origin: safePageOrigin(data.url), at: Date.now() };
    error.value = false;
  } catch {
    if (request === current) {
      error.value = true;
      auto.value = false;
    }
  } finally {
    clearTimeout(timeout);
    if (request === current) {
      busy.value = false;
      request = null;
      if (auto.value) timer = setTimeout(refresh, 2000);
    }
  }
}
function toggleAuto() {
  auto.value = !auto.value;
  if (auto.value) refresh();
  else stop();
}
function visibility() { visible.value = !document.hidden; }
document.addEventListener('visibilitychange', visibility);
onBeforeUnmount(() => {
  stop();
  document.removeEventListener('visibilitychange', visibility);
});
watch([visible, endpoint], () => {
  stop();
  shot.value = null;
  expanded.value = false;
  auto.value = false;
  error.value = false;
  refresh();
}, { immediate: true, flush: 'sync' });
watch(frame, value => { if (!value) expanded.value = false; });
</script>

<template>
  <section class="viewer" :class="{ expanded }" @keydown.esc="expanded=false">
    <header>
      <Icon name="globe" :size="16"/>
      <span>{{ shot ? shot.origin || '共享浏览器' : frame ? '工具截图' : '共享浏览器' }}</span>
      <button v-if="expanded" aria-label="退出全屏" @click="expanded=false"><Icon name="close"/></button>
    </header>
    <button v-if="frame" class="picture" :aria-label="expanded ? '缩回小手机' : '全屏查看浏览器'" @click="expanded=!expanded">
      <img :src="frame.src" alt="浏览器画面" @error="stop(); auto=false; error=true; shot=null"/>
    </button>
    <div v-else class="empty">
      <Icon name="globe" :size="42"/>
      <p>{{ busy ? '正在获取画面…' : error ? '暂时没取到画面' : endpoint ? '暂无画面' : '尚未连接共享浏览器' }}</p>
    </div>
    <small v-if="frame">{{ error ? '刷新失败 · ' : '' }}{{ shot ? '共享标签页' : '最近工具截图' }} · {{ new Date(frame.at).toLocaleTimeString('zh-CN') }} · {{ expanded ? '点图缩小' : '点图放大' }}</small>
    <footer v-if="endpoint">
      <button :disabled="busy" @click="refresh">{{ busy ? '刷新中…' : '刷新画面' }}</button>
      <button :aria-pressed="auto" @click="toggleAuto">{{ auto ? '暂停跟看' : '连续跟看' }}</button>
    </footer>
    <footer v-else><button @click="$emit('settings')">浏览器设置 ↗</button></footer>
  </section>
</template>

<style scoped>
.viewer{border:1px solid var(--line);border-radius:16px;overflow:hidden;background:var(--card-2);font-size:12px;display:flex;flex-direction:column}
header,footer{display:flex;align-items:center;gap:8px;padding:10px}
header span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.viewer button{color:inherit;border:0;background:none;font:inherit;padding:0;display:grid;place-items:center;cursor:pointer}
.viewer .picture{width:100%;min-height:0;flex:1 0 auto;background:var(--bg-deep)}
.picture img{display:block;width:100%;max-height:290px;object-fit:contain}
.empty{text-align:center;padding:36px 8px 24px;color:var(--text-2)}
small{display:block;text-align:center;padding-top:10px}
footer button{flex:1;min-height:36px;background:var(--card)!important;border-radius:10px}
footer button[aria-pressed=true]{color:var(--accent)}
.viewer.expanded{position:fixed;inset:0;background:#111;color:white;z-index:2;border:none;border-radius:0;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}
.expanded .picture{flex:1 1 0;background:#111;position:relative}
.expanded img{position:absolute;inset:0;height:100%;max-height:none}
.expanded footer button{color:var(--text)}
.expanded header button{width:44px;height:44px}
</style>
