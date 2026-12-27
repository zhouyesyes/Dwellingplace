<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { store, roleById } from '../../store/index.js';
import { serversForMode, isMailServer } from '../../lib/mcp.js';
import { deviceWindow, deviceActivities, sharedTab } from '../../lib/deviceActivity.js';
import { deviceSpaceOf, DEVICE_COLORS } from '../../lib/deviceSpace.js';
import BrowserScreen from "./BrowserScreen.vue";
import PhoneWallpaper from './PhoneWallpaper.vue';
import Icon from '../Icon.vue';
const router = useRouter();
const role = computed(() => roleById(deviceWindow.roleId));
const space = computed(() => deviceSpaceOf(role.value));
const apps = { browser: { name: '浏览器', icon: 'globe', en: 'BROWSER' }, mail: { name: '邮箱', icon: 'mail', en: 'MAILBOX' }, box: { name: '小匣子', icon: 'box', en: 'KEEPSAKE' } };
const panel = computed(() => apps[deviceWindow.panel] ? deviceWindow.panel : 'home');
const activities = computed(() => {
  const items = deviceActivities.filter(a => a.roleId === role.value?.id);
  const selected = deviceWindow.activity;
  return selected?.roleId === role.value?.id && !items.some(a => a.id === selected.id) ? [...items, selected].sort((a, b) => b.at - a.at) : items;
});
const latest = computed(() => activities.value[0]);
const mail = computed(() => role.value && serversForMode(role.value.id, 'mail').some(isMailServer));
const christmas = computed(() => store.settings.appearance?.theme === 'christmas');
const tint = computed(() => christmas.value && !role.value?.deviceSpace ? DEVICE_COLORS.christmas : DEVICE_COLORS[space.value.color]);
const win = ref(null), handle = ref(null), x = ref(0), y = ref(0);
const now = ref(new Date());
const sizeKey = 'little-device-scale';
const scale = ref(1);
try {
  const saved = Number(localStorage.getItem(sizeKey));
  if (saved >= .45 && saved <= 1) scale.value = saved;
} catch { /* 本机禁用存储时只在本次会话记住 */ }
let drag = null, resize = null, clock;
function resizeStart(e) {
  if (e.button !== 0 || resize || drag) return;
  resize = { id: e.pointerId, x: e.clientX, y: e.clientY, initial: scale.value };
  e.currentTarget.setPointerCapture(e.pointerId);
}
function resizeMove(e) {
  if (resize?.id !== e.pointerId) return;
  const dx = (e.clientX - resize.x) / win.value.offsetWidth;
  const dy = (e.clientY - resize.y) / win.value.offsetHeight;
  // 横向或纵向单独拖也能调整，始终按机身比例缩放。
  scale.value = Math.max(.45, Math.min(1, resize.initial + (Math.abs(dx) > Math.abs(dy) ? dx : dy)));
  clamp();
}
function rememberSize() {
  try { localStorage.setItem(sizeKey, String(scale.value)); } catch { /* 仅记住本次 */ }
}
function resizeEnd(e) {
  if (resize?.id !== e.pointerId) return;
  resize = null;
  rememberSize();
}
function resizeKey(e) {
  const delta = { ArrowLeft: -.05, ArrowUp: -.05, ArrowRight: .05, ArrowDown: .05 }[e.key];
  if (!delta) return;
  e.preventDefault();
  scale.value = Math.max(.45, Math.min(1, scale.value + delta));
  clamp();
  rememberSize();
}
function clamp() {
  if (!win.value) return;
  x.value = Math.max(8, Math.min(x.value, window.innerWidth - win.value.offsetWidth * scale.value - 8));
  y.value = Math.max(8, Math.min(y.value, window.innerHeight - win.value.offsetHeight * scale.value - 8));
}
function start(e) {
  if (resize || e.target.closest('button') || e.button !== 0) return;
  drag = { px: e.clientX, py: e.clientY, x: x.value, y: y.value };
  e.currentTarget.setPointerCapture(e.pointerId);
}
function move(e) {
  if (!drag) return;
  x.value = drag.x + e.clientX - drag.px; y.value = drag.y + e.clientY - drag.py; clamp();
}
function keyboard(e) {
  const offsets = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
  if (!offsets[e.key]) return;
  e.preventDefault(); x.value += offsets[e.key][0]; y.value += offsets[e.key][1]; clamp();
}
async function together(pageId) {
  const roleId = role.value.id;
  const route = router.currentRoute.value;
  if (!route.path.startsWith('/chat/') || route.params.roleId !== roleId) {
    if (await router.push('/chat/' + encodeURIComponent(roleId))) return;
  }
  sharedTab.value = { roleId, pageId };
  deviceWindow.open = false;
}
function go(path) { router.push(path); }
watch(() => deviceWindow.open, async open => {
  if (!open) { drag = resize = null; return; }
  await nextTick();
  x.value = window.innerWidth - (win.value?.offsetWidth || 302) * scale.value - 20;
  y.value = Math.min(90, window.innerHeight * .1); clamp();
  handle.value?.focus({ preventScroll: true });
});
watch(() => deviceWindow.roleId, () => { drag = null; });
onMounted(() => { window.addEventListener('resize', clamp); clock = setInterval(() => { now.value = new Date(); }, 15000); });
onBeforeUnmount(() => { window.removeEventListener('resize', clamp); clearInterval(clock); });
const status = a => a.status === 'running' ? '进行中' : a.status === 'error' || a.status === 'interrupted' ? '未完成' : '已完成';
const time = at => new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
</script>
<template>
  <Teleport to="body">
    <section v-if="deviceWindow.open && role && !role.externalAgent" ref="win" class="little-device" :class="{ festive: christmas }" :style="{ left: x + 'px', top: y + 'px', '--device-tint': tint, '--scale': scale }" role="dialog" aria-modal="false" :aria-label="role.name + '的小设备'">
      <div class="screen" :class="{ home: panel === 'home' }">
        <PhoneWallpaper v-if="panel === 'home'" :winter="christmas"/>
      <header ref="handle" class="device-handle" tabindex="0" aria-label="拖动小设备窗口，也可以按方向键移动" @pointerdown="start" @pointermove="move" @pointerup="drag = null" @pointercancel="drag = null" @lostpointercapture="drag = null" @keydown="keyboard">
          <time>{{ time(now) }}</time><i class="island" aria-hidden="true"></i>
          <button class="device-close" aria-label="关闭小设备" @click="deviceWindow.open = false"><Icon name="close" :size="16"/></button>
        </header>
        <main v-if="panel === 'home'" class="launcher">
          <div class="clock">
            {{ now.toLocaleDateString('zh-CN',{ month:'long', day:'numeric', weekday:'long' }) }}
            <strong>{{ time(now) }}</strong>
          </div>
          <div class="caption">
            <h2>{{ space.title }}</h2>
            <p v-if="role.deviceSpace?.note">{{ space.note }}</p>
          </div>
          <nav class="device-apps" aria-label="小设备应用">
            <button v-for="id in space.apps" :key="id" @click="deviceWindow.panel = id">
              <i :class="id">
                <svg v-if="id==='browser'" viewBox="0 0 50 50" aria-hidden="true">
                  <circle cx="25" cy="25" r="19" fill="none" stroke="white" stroke-dasharray="1 2" stroke-width="3"/>
                  <path fill="#ff685b" d="M39 11L22 22L28 28Z"/><path fill="white" d="M11 39L22 22L28 28Z"/>
                </svg>
                <Icon v-else :name="apps[id].icon" :size="37"/>
                <span v-if="id==='browser' && latest?.status==='running'" class="dot"/>
              </i>
              {{ apps[id].name }}
            </button>
          </nav>
        </main>
        <template v-else>
          <div class="app-title">
            <button aria-label="返回手机桌面" @click="deviceWindow.panel='home'"><Icon name="back" :size="18"/></button>
            <strong>{{ apps[panel].name }}</strong>
          </div>
          <main :key="panel" class="device-main">
          <template v-if="panel === 'browser'">
            <BrowserScreen @together="together" :key="role.id" :role-id="role.id" @settings="go('/settings/tools')"/>
            <div class="device-section-title"><h3>刚刚在做</h3><span>{{ activities.length ? '本次打开期间' : '还没有新活动' }}</span></div>
            <ol class="device-timeline" v-if="activities.length"><li v-for="activity in activities.slice(0, 8)" :key="activity.id"><i :class="activity.status" /><div><strong>{{ activity.action }}</strong><small>{{ activity.origin || '浏览器操作' }}</small></div><span>{{ status(activity) }}<time>{{ time(activity.at) }}</time></span></li></ol>
            <div v-else class="device-quiet"><span>· · ·</span><p>这里会留下他实际操作的小足迹。</p><small>聊天中也会出现同一张活动卡片。</small></div>
            <p class="device-footnote">截图仅临时显示。</p>
          </template>
          <section v-else-if="panel === 'box'" class="device-app-detail">
            <svg viewBox="0 0 180 136" width="156" aria-hidden="true">
              <ellipse cx="90" cy="117" rx="65" ry="6" fill="currentColor" opacity=".08"/>
              <g fill="var(--device-tint)" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
                <rect x="36" y="57" width="108" height="57" rx="9"/>
                <path d="M31 64V48Q31 30 49 30H131Q149 30 149 48V64Z"/>
                <path d="M38 56H142M46 73V103H134V73" fill="none" stroke-dasharray="3 4"/>
                <rect x="79" y="54" width="22" height="27" rx="6" fill="#f6d694"/>
                <path d="M90 65v6" stroke="#745035" stroke-width="4" stroke-linecap="round"/>
              </g>
              <path d="M17 25v14m-7-7h14m116-21v10m-5-5h10m16 59v12m-6-6h12" stroke="var(--device-tint)" stroke-width="2"/>
            </svg>
            <h3>{{ role.name }}的小匣子</h3>
            <p>留给自己的一点小心思。</p>
          </section>
          <template v-else>
            <div class="device-app-detail">
              <i><Icon name="mail" :size="34" /></i>
              <h3>{{ role.name }}的邮箱</h3>
              <p>{{ mail ? '打开邮箱，看看笔友和来信。' : '还没有为这个小机连接邮箱。' }}</p>
              <button @click="go(mail ? '/mail/' + role.id : '/settings/tools')">{{ mail ? '打开邮箱' : '配置邮箱' }} ↗</button>
            </div>
            <p class="device-footnote">打开应用不会关闭小设备，点右上角 × 收起。</p>
          </template>
          </main>
        </template>
        <button class="home-bar" aria-label="回到手机主屏幕" @click="deviceWindow.panel='home'"><span/></button>
      </div>
      <div class="resize-grip" role="slider" tabindex="0" aria-label="调整小手机大小"
        aria-valuemin="45" aria-valuemax="100" :aria-valuenow="Math.round(scale * 100)"
        @pointerdown.prevent="resizeStart" @pointermove="resizeMove" @pointerup="resizeEnd"
        @pointercancel="resizeEnd" @lostpointercapture="resizeEnd" @keydown="resizeKey">
      </div>
    </section>
  </Teleport>
</template>
<style scoped>
.resize-grip{
  position:absolute;bottom:-5px;right:-5px;z-index:5;width:42px;height:42px;
  touch-action:none;cursor:nwse-resize;user-select:none;
  transform-origin:bottom right;
  transform:scale(calc(1 / var(--scale)));border-radius:50%;
}
.resize-grip:focus-visible{outline:2px solid var(--accent)}
.little-device{
  transform:scale(var(--scale));transform-origin:top left;
  position:fixed;z-index:860;width:min(302px,calc(100vw - 32px),max(242px,46dvh));
  height:min(610px,calc(100dvh - 40px),calc((100vw - 32px)*2.04));
  border-radius:43px;padding:7px;color:var(--text);font-family:var(--font);
  background:#101013;border:2px solid #959393;
  box-shadow:0 0 0 1px #373639,inset 0 0 0 1px #444,0 16px 44px #16112240;
}
.screen button{appearance:none;border:0;background:none;padding:0;color:inherit;cursor:pointer;font-family:inherit}
.screen button:focus-visible{outline:2px solid currentColor;outline-offset:-2px;border-radius:12px}
.screen:has(.expanded) .device-handle{z-index:3;background:linear-gradient(#10101588,transparent);color:white}
.screen:has(.expanded) .home-bar{position:absolute;bottom:0;left:0;z-index:3;color:white;filter:drop-shadow(0 1px 2px #333)}
.screen:has(.expanded) .device-main{overflow:hidden}
.little-device:before,.little-device:after{content:"";position:absolute;width:3px;border-radius:2px;background:linear-gradient(#6c6866,#b9b5b2,#575553)}
.little-device:before{left:-5px;top:23%;height:6%;box-shadow:0 46px #777}
.little-device:after{right:-5px;top:29%;height:11%}
.screen{position:relative;isolation:isolate;overflow:hidden;border-radius:35px;background:var(--card);display:flex;flex-direction:column;height:100%}
.home{color:white}
.device-handle{position:relative;height:44px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 10px 0 23px;touch-action:none;cursor:grab;user-select:none}
.device-handle time{font-size:12px;font-weight:600}
.island{position:absolute;left:50%;transform:translateX(-50%);background:#09090b;width:30%;height:21px;border-radius:20px}
.island:after{content:"";position:absolute;right:8px;top:6px;border-radius:50%;width:8px;height:8px;background:radial-gradient(#353451,#0c1017)}
.device-close,.app-title button{display:grid;place-items:center;width:36px;height:36px;color:inherit;background:transparent}
.screen .device-close{background:radial-gradient(circle,#8883 52%,transparent 54%)}
.launcher{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;text-align:center;padding:0 13px;overflow:auto}
.clock{margin-top:10%;font-size:13px;text-shadow:0 1px 8px #432b4133}
.clock strong{display:block;font:500 64px/1.1 var(--font);letter-spacing:-3px}
.caption{margin:auto 0 15px;padding:0 10px;text-shadow:0 1px 5px #131319;overflow-wrap:anywhere}
.caption h2{font-size:15px;font-weight:500;margin:0}
.caption p{font-size:11px;line-height:1.6;max-height:52px;overflow:auto;margin:5px 0 0;white-space:pre-wrap}
.device-apps{display:flex;padding:14px 0 10px;border-radius:26px;background:#ffffff26;border:1px solid #ffffff2e;backdrop-filter:blur(14px)}
.device-apps button{flex:1;display:grid;justify-items:center;gap:6px;color:white;font:12px var(--font)}
.device-apps i{display:grid;place-items:center;position:relative;width:49px;height:49px;border-radius:14px;box-shadow:inset 0 1px #fff7,0 3px 7px #15142433}
.browser{background:linear-gradient(#55d9ed,#2065e0)}
.mail{background:linear-gradient(#ffa882,#ea5555)}
.box{background:linear-gradient(#ffe3a7,#dd9c54);color:#75401f}
.dot{position:absolute;right:-2px;top:-2px;background:#ff5349;border:1px solid white;border-radius:50%;width:11px;height:11px}
.screen .home-bar{position:relative;flex:none;height:30px;display:grid;place-items:center;color:inherit;width:100%}
.home-bar span{background:currentColor;width:35%;height:4px;border-radius:4px}
.app-title{position:relative;text-align:center;font-size:14px;line-height:36px}
.app-title button{position:absolute;left:8px;top:0}
.device-main{overflow:auto;overscroll-behavior:contain;padding:10px 14px}
@media(max-height:550px){.clock{margin-top:0}.clock strong{font-size:40px}.caption{margin-bottom:6px}.device-apps{padding:6px 0}}
.device-section-title{display:flex;align-items:center;justify-content:space-between;margin-top:24px;gap:8px}.device-section-title h3{font-size:12px;font-weight:500;margin:0}.device-section-title>span{font-size:9px;color:var(--text-2)}.device-quiet{text-align:center;padding:20px 0 25px;color:var(--text-2)}.device-quiet>span{color:var(--device-tint);letter-spacing:7px;font-size:24px}.device-quiet p{font-size:11px;margin:7px 0}.device-quiet small{font-size:9px}.device-footnote{color:var(--text-2);font-size:9px;line-height:1.8;padding-top:12px;border-top:1px dashed var(--line)}.device-timeline{list-style:none;padding:6px 0 0;margin:0}.device-timeline li{display:flex;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}.device-timeline li>i{width:6px;height:6px;border-radius:50%;background:var(--device-tint);flex-shrink:0}.device-timeline li>i.error{background:var(--danger)}.device-timeline li>div{display:flex;flex:1;min-width:0;flex-direction:column;gap:4px}.device-timeline strong{font-size:11px;font-weight:500}.device-timeline small{font-size:10px;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.device-timeline li>span{font-size:9px;text-align:right;color:var(--text-2)}.device-timeline time{display:block;margin-top:4px}.device-app-detail{padding:45px 8px 70px;text-align:center}.device-app-detail>i{width:76px;height:76px;border-radius:23px;background:color-mix(in srgb,var(--device-tint) 14%,var(--card));color:var(--device-tint);display:grid;place-items:center;margin:0 auto 24px}.device-app-detail h3{font-size:16px;font-weight:500}.device-app-detail p{font-size:12px;line-height:2;color:var(--text-2);margin-bottom:25px}.device-app-detail button{padding:11px 18px;border:1px solid var(--line);border-radius:20px;background:var(--card-2);color:var(--text);font:inherit;font-size:12px;cursor:pointer}
</style>
