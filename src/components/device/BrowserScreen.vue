<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from "vue";
import Icon from "../Icon.vue";
import { serversForMode } from "../../lib/mcp.js";
import { safePageOrigin, deviceActivities, deviceFrames } from "../../lib/deviceActivity.js";

const props = defineProps({ roleId: String });
defineEmits(["settings"]);
const endpoint = computed(() => {
  const url = serversForMode(props.roleId).find(s => s.browser && !s.viaRelay)?.url?.trim();
  return /\/chrome\/?$/.test(url || "") ? url.replace(/\/chrome\/?$/, "/chromectl/") : "";
});
const expanded = ref(false), auto = ref(false);
const fallback = computed(() => deviceFrames[props.roleId]?.src);
const latest = computed(() => deviceActivities.find(a => a.roleId === props.roleId));
let timer, needsRefresh = false;
function schedule() {
  clearTimeout(timer);
  if (!endpoint.value || document.hidden || busy.value || mode.value || mark.value || pointing.value || start) return;
  if (auto.value || needsRefresh) timer = setTimeout(() => {
    if (needsRefresh) pageId = null;
    needsRefresh = false;
    update();
  }, needsRefresh ? 180 : 2000);
}
const frame = shallowRef(null), img = ref(null), busy = ref(false), error = ref("");
const tabs = ref([]), stage = ref(null), fill = ref(true);
function toggleFit() {
  fill.value = !fill.value;
  stage.value.scrollTop = 0;
  mark.value = null;
}
const input = ref(""), mode = ref(""), mark = ref(null), pointing = ref(false), share = ref(true);
let pageId, pending, start, wheelTimer, wheel = 0;
function reset() {
  clearTimeout(timer);
  auto.value = needsRefresh = false;
  clearTimeout(wheelTimer);
  tabs.value = [];
  pending?.abort();
  pending = pageId = start = null;
  wheel = 0;
  frame.value = mark.value = null;
  input.value = mode.value = error.value = "";
  busy.value = pointing.value = false;
}
async function update(action = "screenshot", args = {}) {
  if (busy.value || !endpoint.value || document.hidden) return;
  clearTimeout(timer);
  const controller = pending = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const call = async body => {
    const res = await fetch(endpoint.value, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
      signal:controller.signal, cache:"no-store", redirect:"error", referrerPolicy:"no-referrer"
    });
    if (!res.ok) throw Error();
    return res.json();
  };
  busy.value = true;
  error.value = "";
  mark.value = null;
  try {
    if (stage.value && action === "open") stage.value.scrollTop = 0;
    if (action === "pages") {
      const result = await call({ action });
      if (pending === controller) {
        tabs.value = result.pages.map(p => ({ id:p.page_id, title:p.title || safePageOrigin(p.url) || "空白页" }));
        mode.value = "pages";
      }
      return;
    }
    if (action !== "screenshot") {
      const result = await call({ action, page_id: pageId, ...args });
      if (pending !== controller) return;
      if (action === "open") pageId = result.page_id;
      input.value = mode.value = "";
      await new Promise(resolve => setTimeout(resolve, action === "open" ? 1100 : 420));
    }
    if (pending !== controller) return;
    const data = await call({ action:"screenshot", page_id:pageId });
    if (pending !== controller) return;
    if (!data.page_id || typeof data.image !== "string" || !data.image || data.image.length > 6000000) throw Error();
    if (pageId !== data.page_id && stage.value) stage.value.scrollTop = 0;
    pageId = data.page_id;
    frame.value = { data:data.image, origin:safePageOrigin(data.url) };
  } catch {
    if (pending !== controller) return;
    frame.value = null;
    auto.value = false;
    error.value = action === "scroll" ? "滚动失败，请确认服务器浏览器已更新" : "未取得画面，请刷新或打开网址";
    pageId = null;
  } finally {
    clearTimeout(timeout);
    if (pending === controller) { busy.value = false; schedule(); }
  }
}
function visibility() {
  const current = pageId;
  reset();
  pageId = current;
  if (!document.hidden) update();
}
watch(endpoint, () => { reset(); update(); }, { immediate:true });
watch(() => latest.value?.finishedAt, at => {
  if (!at || document.hidden || latest.value.status !== "done") return;
  needsRefresh = true;
  schedule();
});
watch([auto, mode, mark, pointing], schedule);
document.addEventListener("visibilitychange", visibility);
onBeforeUnmount(() => { reset(); document.removeEventListener("visibilitychange", visibility); });

function choose(id) {
  if (busy.value) return;
  pageId = id;
  mode.value = "";
  stage.value.scrollTop = 0;
  frame.value = null;
  update();
}
function submit() {
  const value = input.value.trim();
  if (!value) return;
  if (mode.value === "type") return update("type", { text:input.value });
  const url = /^https?:\/\//i.test(value) ? value : "https://" + value;
  if (!safePageOrigin(url)) return;
  update("open", { url });
}
function point(e) {
  const r = img.value.getBoundingClientRect();
  return { x:(e.clientX-r.left)/r.width, y:(e.clientY-r.top)/r.height };
}
function down(e) {
  if (busy.value || !e.isPrimary || e.button !== 0) return;
  clearTimeout(timer);
  img.value.setPointerCapture(e.pointerId);
  start = { ...point(e), id:e.pointerId };
}
function up(e) {
  if (!start || start.id !== e.pointerId || busy.value) return;
  const p = point(e), from = start;
  start = null;
  schedule();
  const x = from.x * img.value.naturalWidth, y = from.y * img.value.naturalHeight;
  if (Math.abs(from.y-p.y)*img.value.clientHeight > 8)
    return movePage(x, y, (from.y-p.y)*img.value.clientHeight);
  if (Math.abs(from.x-p.x)*img.value.clientWidth > 8) return;
  if (pointing.value) { mark.value = from; pointing.value = false; }
  else update("click",{x,y});
}
function movePage(x,y,delta) {
  const el = stage.value;
  const before = el.scrollTop;
  el.scrollTop += delta;
  mark.value = null;
  const rest = delta - (el.scrollTop - before);
  if (Math.abs(rest) > 2) update("scroll",{x,y,delta:rest*img.value.naturalHeight/img.value.clientHeight});
}
function scroll(e) {
  if (busy.value) return;
  const p = point(e);
  clearTimeout(timer);
  wheel += e.deltaY * (e.deltaMode ? 24 : 1);
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => {
    if (img.value && wheel) movePage(p.x*img.value.naturalWidth, p.y*img.value.naturalHeight, wheel);
    wheel = 0;
    schedule();
  },100);
}
// 只取用户已经看到的那一帧，标记只画在本次发送的副本上。
function snapshot() {
  if (!share.value || wheel || !img.value?.complete || !frame.value || busy.value || !img.value?.naturalWidth || document.hidden) return null;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1,1280/img.value.naturalWidth,1280/img.value.naturalHeight);
  canvas.width = Math.round(img.value.naturalWidth*scale);
  const ratio = img.value.naturalHeight/img.value.clientHeight;
  const top = stage.value.scrollTop*ratio;
  const height = Math.min(img.value.naturalHeight-top, stage.value.clientHeight*ratio);
  canvas.height = Math.round(height*scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img.value,0,top,img.value.naturalWidth,height,0,0,canvas.width,canvas.height);
  const markY = mark.value && (mark.value.y*img.value.naturalHeight-top)*scale;
  const marked = !!mark.value && markY >= 0 && markY <= canvas.height;
  if (marked) {
    ctx.beginPath();
    ctx.arc(mark.value.x*canvas.width,markY,Math.max(10,canvas.width*.025),0,2*Math.PI);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = "#ef423d"; ctx.lineWidth = 4; ctx.stroke();
  }
  if (marked) mark.value = null;
  return { data:canvas.toDataURL("image/jpeg",.82).split(",")[1], marked };
}
defineExpose({ roleId: props.roleId, snapshot, sharing:computed(() => share.value && !!frame.value) });
</script>

<template>
  <section class="viewer" :class="{expanded}" aria-label="共享浏览器" @keydown.esc="expanded=false">
    <div class="bar">
      <button class="url" :disabled="!endpoint" @click="mode=mode==='open'?'':'open'; input=''">
        <Icon name="globe" :size="16"/><span>{{ frame?.origin || '打开网址' }}</span>
      </button>


      <button v-if="frame" :aria-pressed="pointing || !!mark" @click="mark ? mark=null : pointing=!pointing">{{ mark ? '清除' : pointing ? '点选位置' : '指给看' }}</button>
      <button v-if="endpoint" aria-label="刷新网页画面" :disabled="busy" @click="update()"><Icon name="refresh" :size="18"/></button>
      <button v-if="frame || fallback" :aria-label="expanded?'退出放大':'铺满小手机屏幕'" @click="expanded=!expanded">{{ expanded?'缩回':'放大' }}</button>
    </div>
    <div v-if="mode==='pages'" class="tabs">
      <button v-for="tab in tabs" :key="tab.id" :aria-pressed="tab.id===pageId" @click="choose(tab.id)">{{ tab.title }}</button>
      <span v-if="!tabs.length">暂无网页</span>
    </div>
    <form v-else-if="mode" class="bar" @submit.prevent="submit">
      <input v-model="input" :maxlength="mode==='type'?200:2048" :placeholder="mode==='type'?'先点网页输入框，再输入文字':'输入网址'" autocomplete="off">
      <button :disabled="busy">{{ mode==='type'?'填入':'打开' }}</button>
      <button v-if="mode==='type'" type="button" @click="update('key',{key:'Enter'})">回车</button>
    </form>
    <div ref="stage" class="stage" :class="{ compact: mode, fill }">
      <button v-if="!endpoint && !fallback" @click="$emit('settings')">浏览器设置 ↗</button>
      <div v-else-if="frame" class="shot">
        <img ref="img" :src="'data:image/jpeg;base64,'+frame.data" alt="共享网页" draggable="false"
          @pointerdown="down" @pointerup="up" @pointercancel="start=null; schedule()" @wheel.prevent="scroll" @contextmenu.prevent>
        <i v-if="mark" :style="{left:mark.x*100+'%',top:mark.y*100+'%'}"/>
      </div>
      <img v-else-if="fallback" :src="fallback" alt="最近工具截图">
      <span v-else>{{ busy ? '正在打开…' : error }}</span>
    </div>
    <div v-if="endpoint" class="controls">
      <button :disabled="busy" @click="mode==='pages' ? mode='' : update('pages')">标签页</button>
      <button v-if="frame" @click="mode=mode==='type'?'':'type'; input=''">输入</button>
      <button v-if="frame" @click="toggleFit">{{ fill ? '全图' : '铺满' }}</button>
      <button :aria-pressed="auto" @click="auto=!auto">{{ auto?'暂停跟看':'连续跟看' }}</button>
    </div>
    <label v-if="frame"><input type="checkbox" v-model="share">请小机回复时附上画面</label>
  </section>
</template>

<style scoped>
.viewer { border:1px solid var(--line); border-radius:16px; overflow:hidden; background:var(--card-2); color:var(--text); font-size:12px; display:flex; flex-direction:column; }
.viewer.expanded { position:absolute; inset:0; padding:44px 0 30px; z-index:2; background:var(--card); border:0; }
.expanded .stage { flex:1; min-height:0; max-height:none; --limit:100%; }
.controls { display:flex; justify-content:space-around; gap:3px; padding:4px; }
.controls button { flex:1; border-radius:9px; background:var(--card); }
.controls button:last-child { flex:1.45; }
.viewer button { min-height:32px; font-size:12px; padding:0 3px; }
.viewer .bar { flex:none; }
.viewer .url { text-align:left; }
.viewer:has(.url:disabled) .bar { display:none; }
.bar,.bar button,label { display:flex; align-items:center; gap:5px; }
.bar { padding:0 9px; }
button { padding:0 7px; height:36px; color:inherit; background:none; border:none; white-space:nowrap; }
button[aria-pressed=true],.stage button { color:var(--accent); }
.url,form input { flex:1; min-width:0; }
.url span { overflow:hidden; text-overflow:ellipsis; }
form input { background:var(--bg); color:inherit; border:0; padding:7px; font-size:16px; }
.stage { display:grid; place-items:center; min-height:60px; background:var(--bg); overflow:hidden; }
.tabs { max-height:85px; overflow:auto; }
.tabs button { display:block; max-width:100%; overflow:hidden; text-overflow:ellipsis; padding:0 16px; }
.stage { --limit:270px; max-height:var(--limit); align-items:start; overflow:hidden; }
.stage.compact { --limit:150px; }
.fill .shot,.fill img { width:100%; max-height:none; }


.shot { position:relative; min-width:0; max-width:100%; }
img { display:block; width:auto; max-width:100%; max-height:var(--limit); touch-action:none; user-select:none; -webkit-touch-callout:none; }
i { position:absolute; width:6%; min-width:14px; aspect-ratio:1; border-radius:50%; border:2px solid #ef423d; box-shadow:0 0 0 1px white; transform:translate(-50%,-50%); pointer-events:none; }
label { padding:5px 10px 9px; font-size:11px; color:var(--text-2); }
input[type=checkbox] { accent-color:var(--accent); }
</style>
