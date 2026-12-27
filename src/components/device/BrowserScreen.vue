<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { serversForMode } from '../../lib/mcp.js';
import { deviceFrames, safePageOrigin } from '../../lib/deviceActivity.js';
import Icon from '../Icon.vue';

const props = defineProps({ roleId: String });
defineEmits(['settings', 'together']);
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
    shot.value = { pageId:data.page_id, src: 'data:image/jpeg;base64,' + data.image, origin: safePageOrigin(data.url), at: Date.now() };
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
      <Icon v-if="!expanded" name="globe" :size="16"/>
      <span v-if="!expanded">{{ shot ? shot.origin || '共享浏览器' : frame ? '工具截图' : '共享浏览器' }}</span>
      <button v-if="endpoint" class="together" @click="$emit('together', shot?.pageId)">一起看</button>
      <button v-if="expanded" aria-label="退出放大" @click="expanded=false"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 7H7V2M16 11H11V16" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    </header>
    <button v-if="frame" class="picture" :aria-label="expanded ? '缩回预览' : '铺满小手机屏幕'" @click="expanded=!expanded">
      <img :src="frame.src" alt="浏览器画面" draggable="false" @error="stop(); auto=false; error=true; shot=null"/>
    </button>
    <div v-else class="empty">
      <Icon name="globe" :size="42"/>
      <p>{{ busy ? '正在获取画面…' : error ? '暂时没取到画面' : endpoint ? '暂无画面' : '尚未连接共享浏览器' }}</p>
    </div>
    <small v-if="frame && !expanded">{{ error ? '刷新失败 · ' : '' }}{{ shot ? '共享标签页' : '最近工具截图' }} · {{ new Date(frame.at).toLocaleTimeString('zh-CN') }} · 点图放大</small>
    <footer v-if="endpoint && !expanded">
      <button :disabled="busy" @click="refresh">{{ busy ? '刷新中…' : '刷新画面' }}</button>
      <button :aria-pressed="auto" @click="toggleAuto">{{ auto ? '暂停跟看' : '连续跟看' }}</button>
    </footer>
    <footer v-else-if="!expanded"><button @click="$emit('settings')">浏览器设置 ↗</button></footer>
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
.viewer.expanded{position:absolute;inset:0;z-index:2;border:none;border-radius:0}
.expanded header{position:absolute;top:44px;right:8px;z-index:1;padding:0}
.expanded header button{width:34px;height:34px;border-radius:50%;background:#15151baa;color:white}
.expanded .picture{display:block;position:absolute;inset:0;height:100%;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;touch-action:pan-x pan-y}
.expanded img{width:auto;height:100%;max-height:none;max-width:none;min-width:100%;object-fit:cover;object-position:top left}
.viewer .together { flex:none; border-radius:16px; padding:0 12px; min-height:30px; color:var(--accent); background:color-mix(in srgb,var(--accent) 12%,var(--card)); font-weight:600; }
.expanded header .together { width:auto; color:white; background:#15151bbd; }
</style>
