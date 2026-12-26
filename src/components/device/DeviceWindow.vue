<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { store, roleById } from '../../store/index.js';
import { serversForMode, isMailServer } from '../../lib/mcp.js';
import { deviceWindow, deviceActivities, deviceFrames } from '../../lib/deviceActivity.js';
import { deviceSpaceOf, DEVICE_COLORS } from '../../lib/deviceSpace.js';
import PixelPet from '../pet/PixelPet.vue';
import Icon from '../Icon.vue';
const router = useRouter();
const role = computed(() => roleById(deviceWindow.roleId));
const space = computed(() => deviceSpaceOf(role.value));
const apps = { browser: { name: '浏览器', icon: 'globe', en: 'BROWSER' }, mail: { name: '邮箱', icon: 'mail', en: 'MAILBOX' }, box: { name: '小匣子', icon: 'box', en: 'KEEPSAKE' } };
const panel = computed(() => apps[deviceWindow.panel] ? deviceWindow.panel : 'browser');
const activities = computed(() => {
  const items = deviceActivities.filter(a => a.roleId === role.value?.id);
  const selected = deviceWindow.activity;
  return selected?.roleId === role.value?.id && !items.some(a => a.id === selected.id) ? [...items, selected].sort((a, b) => b.at - a.at) : items;
});
const latest = computed(() => activities.value[0]);
const frame = computed(() => deviceFrames[role.value?.id]);
const browser = computed(() => role.value && serversForMode(role.value.id).some(s => s.browser));
const mail = computed(() => role.value && serversForMode(role.value.id, 'mail').some(isMailServer));
const christmas = computed(() => store.settings.appearance?.theme === 'christmas');
const tint = computed(() => christmas.value && !role.value?.deviceSpace ? DEVICE_COLORS.christmas : DEVICE_COLORS[space.value.color]);
const win = ref(null), handle = ref(null), x = ref(0), y = ref(0);
const now = ref(new Date());
let drag = null, clock;
function clamp() {
  if (!win.value) return;
  x.value = Math.max(8, Math.min(x.value, window.innerWidth - win.value.offsetWidth - 8));
  y.value = Math.max(8, Math.min(y.value, window.innerHeight - win.value.offsetHeight - 8));
}
function start(e) {
  if (e.target.closest('button') || e.button !== 0) return;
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
function go(path) { router.push(path); }
watch(() => deviceWindow.open, async open => {
  if (!open) return;
  await nextTick();
  x.value = window.innerWidth - (win.value?.offsetWidth || 560) - 20;
  y.value = Math.min(90, window.innerHeight * .1); clamp();
  handle.value?.focus({ preventScroll: true });
});
watch(() => deviceWindow.roleId, () => { drag = null; });
onMounted(() => { window.addEventListener('resize', clamp); clock = setInterval(() => { now.value = new Date(); }, 60000); });
onBeforeUnmount(() => { window.removeEventListener('resize', clamp); clearInterval(clock); });
const status = a => a.status === 'running' ? '进行中' : a.status === 'error' || a.status === 'interrupted' ? '未完成' : '已完成';
const time = at => new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
</script>
<template>
  <Teleport to="body">
    <section v-if="deviceWindow.open && role && !role.externalAgent" ref="win" class="little-device" :class="{ festive: christmas }" :style="{ left: x + 'px', top: y + 'px', '--device-tint': tint }" role="dialog" aria-modal="false" :aria-label="role.name + '的小设备'">
      <header ref="handle" class="device-handle" tabindex="0" aria-label="拖动小设备窗口，也可以按方向键移动" @pointerdown="start" @pointermove="move" @pointerup="drag = null" @pointercancel="drag = null" @lostpointercapture="drag = null" @keydown="keyboard">
        <span class="device-led" /><span>{{ role.name }}的小设备</span><span class="device-handle-grip" aria-hidden="true">⠿</span><button class="device-close" aria-label="关闭小设备" @click="deviceWindow.open = false"><Icon name="close" :size="17" /></button>
      </header>
      <div class="device-desktop">
        <aside class="device-side">
          <div class="device-welcome"><span>{{ now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase() }}</span><h2>{{ space.title }}</h2><p>一点自己的时间。</p></div>
          <div class="device-pet"><PixelPet :key="role.id" :kind="role.id === 'crab' ? 'crab' : 'octopus'" :state="latest?.status === 'running' ? 'tool' : 'idle'" :scale="4" /><span>{{ latest?.status === 'running' ? '正在忙一小会儿' : '待在自己的小空间里' }}</span></div>
          <nav class="device-apps" aria-label="小设备应用"><button v-for="id in space.apps" :key="id" :class="{ selected: panel === id }" :aria-pressed="panel === id" @click="deviceWindow.panel = id"><i><Icon :name="apps[id].icon" :size="21" /></i><span>{{ apps[id].name }}</span><span class="app-dot" v-if="id === 'browser' && latest?.status === 'running'" /></button></nav>
          <div class="device-sticky"><span>NOTE TO SELF</span><p>{{ space.note }}</p><small>{{ role.name }}的桌面便签</small></div>
        </aside>
        <main class="device-main">
          <div class="device-panel-head"><span>{{ apps[panel].en }}</span><small>{{ panel === 'browser' ? (browser ? '工具已配置' : '尚未连接') : '自己的小抽屉' }}</small></div>
          <template v-if="panel === 'browser'">
            <div class="device-browser">
              <div class="device-address"><Icon name="globe" :size="14" /><span>{{ latest?.origin || '等待打开一个网页' }}</span><span class="address-dot" :class="{ working: latest?.status === 'running' }" /></div>
              <div class="device-viewport"><img v-if="frame" :src="frame.src" alt="浏览器最近一次工具截图" /><template v-else><div class="empty-browser-art"><Icon name="globe" :size="38" /><span>↗</span></div><h3>{{ latest?.status === 'running' ? '正在操作浏览器' : '下一页，想去哪里？' }}</h3><p>{{ latest ? '当前没有新截图，实际操作记录在下面。' : '在聊天里让他打开网页，真实的操作会出现在这里。' }}</p></template></div>
              <div class="device-caption"><span>{{ frame ? '最近一次截图 · ' + time(frame.at) : '按工具操作更新 · 非实时直播' }}</span><button v-if="!browser" @click="go('/settings/tools')">连接浏览器 ↗</button></div>
            </div>
            <div class="device-section-title"><h3>刚刚在做</h3><span>{{ activities.length ? '本次打开期间' : '还没有新活动' }}</span></div>
            <ol class="device-timeline" v-if="activities.length"><li v-for="activity in activities.slice(0, 8)" :key="activity.id"><i :class="activity.status" /><div><strong>{{ activity.action }}</strong><small>{{ activity.origin || '浏览器操作' }}</small></div><span>{{ status(activity) }}<time>{{ time(activity.at) }}</time></span></li></ol>
            <div v-else class="device-quiet"><span>· · ·</span><p>这里会留下他实际操作的小足迹。</p><small>聊天中也会出现同一张活动卡片。</small></div>
            <p class="device-footnote">截图临时显示，不录屏。后台定时任务尚未接入。</p>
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
      </div>
    </section>
  </Teleport>
</template>
<style scoped>
.little-device{position:fixed;z-index:860;width:min(620px,calc(100vw - 24px));height:min(654px,calc(100dvh - 32px));display:flex;flex-direction:column;border:1px solid color-mix(in srgb,var(--device-tint) 30%,var(--line));border-radius:24px;overflow:hidden;background:var(--card);color:var(--text);box-shadow:0 20px 70px #0003,0 3px 10px #0001;font-family:var(--font);isolation:isolate}.device-handle{display:flex;flex-shrink:0;align-items:center;gap:9px;height:48px;padding:0 12px 0 18px;background:color-mix(in srgb,var(--device-tint) 12%,var(--card));border-bottom:1px solid var(--line);font-size:12px;cursor:grab;touch-action:none;user-select:none}.device-handle:active{cursor:grabbing}.device-handle:focus-visible{outline:2px solid var(--device-tint);outline-offset:-3px}.device-led{width:7px;height:7px;border-radius:50%;background:var(--device-tint)}.device-handle-grip{margin-left:auto;font-size:22px;color:var(--text-3)}.device-close{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;border:1px solid var(--line);color:var(--text);background:var(--card);cursor:pointer}.device-desktop{display:grid;grid-template-columns:178px minmax(0,1fr);min-height:0;flex:1}.device-side{padding:26px 16px;background:radial-gradient(ellipse at top left,color-mix(in srgb,var(--device-tint) 20%,transparent),transparent 80%),var(--card-2);border-right:1px solid var(--line);overflow:auto}.device-welcome>span{font-size:9px;letter-spacing:2px;color:var(--text-2)}.device-welcome h2{font-size:20px;font-weight:500;line-height:1.5;margin:12px 0 3px;overflow-wrap:anywhere}.device-welcome p{font-size:11px;color:var(--text-2);margin:0}.device-pet{display:flex;align-items:center;flex-direction:column;margin:25px 0 22px;gap:13px}.device-pet>span{font-size:9px;color:var(--text-2)}.device-apps{display:flex;flex-direction:column;gap:5px}.device-apps button{display:flex;align-items:center;gap:10px;border:none;background:transparent;color:var(--text-2);padding:9px 10px;border-radius:11px;font:inherit;font-size:12px;text-align:left;cursor:pointer}.device-apps button.selected{background:var(--card);color:var(--text);box-shadow:0 2px 12px #00000006}.device-apps i{display:grid;place-items:center;color:var(--device-tint);font-style:normal}.app-dot{width:5px;height:5px;border-radius:50%;background:var(--device-tint);margin-left:auto}.device-sticky{margin-top:25px;padding:16px 12px;border:1px solid color-mix(in srgb,var(--device-tint) 22%,var(--line));border-radius:3px 14px 14px 14px;background:color-mix(in srgb,var(--device-tint) 9%,var(--card));transform:rotate(-1.5deg)}.device-sticky>span{font-size:8px;letter-spacing:1.5px;color:var(--text-2)}.device-sticky p{font-size:12px;line-height:1.9;white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}.device-sticky small{font-size:9px;color:var(--text-2)}.device-main{min-width:0;overflow-y:auto;overscroll-behavior:contain;padding:22px 22px 12px}.device-panel-head{display:flex;justify-content:space-between;gap:10px;margin-bottom:19px;align-items:center}.device-panel-head>span{font-size:10px;letter-spacing:2px}.device-panel-head small{font-size:9px;color:var(--text-2)}.device-browser{border:1px solid var(--line);border-radius:14px;overflow:hidden}.device-address{display:flex;align-items:center;gap:8px;background:var(--card-2);padding:12px;color:var(--text-2);font-size:10px}.device-address>span:first-of-type{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}.address-dot{width:5px;height:5px;border-radius:50%;background:var(--text-3)}.address-dot.working{background:var(--device-tint)}.device-viewport{min-height:218px;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:20px 18px;background:radial-gradient(ellipse at center,color-mix(in srgb,var(--device-tint) 9%,transparent),transparent 75%)}.device-viewport img{width:100%;max-height:300px;object-fit:contain}.empty-browser-art{width:72px;height:58px;display:grid;place-items:center;color:var(--device-tint);border:1px solid color-mix(in srgb,var(--device-tint) 35%,var(--line));border-radius:16px;position:relative;transform:rotate(-7deg);margin-bottom:10px;background:var(--card)}.empty-browser-art span{position:absolute;bottom:-10px;right:-9px;background:var(--device-tint);color:var(--card);width:25px;height:25px;display:grid;place-items:center;border-radius:8px;font-size:16px;transform:rotate(12deg)}.device-viewport h3{font-weight:500;font-size:14px;margin:14px 0 8px}.device-viewport p{font-size:11px;line-height:1.9;color:var(--text-2);text-align:center;max-width:240px;margin:0}.device-caption{display:flex;justify-content:space-between;align-items:center;gap:5px;padding:10px 12px;border-top:1px solid var(--line);font-size:9px;color:var(--text-2)}.device-caption button{font:inherit;border:none;background:none;color:var(--text);padding:0;cursor:pointer}.device-section-title{display:flex;align-items:center;justify-content:space-between;margin-top:24px;gap:8px}.device-section-title h3{font-size:12px;font-weight:500;margin:0}.device-section-title>span{font-size:9px;color:var(--text-2)}.device-quiet{text-align:center;padding:20px 0 25px;color:var(--text-2)}.device-quiet>span{color:var(--device-tint);letter-spacing:7px;font-size:24px}.device-quiet p{font-size:11px;margin:7px 0}.device-quiet small{font-size:9px}.device-footnote{color:var(--text-2);font-size:9px;line-height:1.8;padding-top:12px;border-top:1px dashed var(--line)}.device-timeline{list-style:none;padding:6px 0 0;margin:0}.device-timeline li{display:flex;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}.device-timeline li>i{width:6px;height:6px;border-radius:50%;background:var(--device-tint);flex-shrink:0}.device-timeline li>i.error{background:var(--danger)}.device-timeline li>div{display:flex;flex:1;min-width:0;flex-direction:column;gap:4px}.device-timeline strong{font-size:11px;font-weight:500}.device-timeline small{font-size:10px;color:var(--text-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.device-timeline li>span{font-size:9px;text-align:right;color:var(--text-2)}.device-timeline time{display:block;margin-top:4px}.device-app-detail{padding:45px 8px 70px;text-align:center}.device-app-detail>i{width:76px;height:76px;border-radius:23px;background:color-mix(in srgb,var(--device-tint) 14%,var(--card));color:var(--device-tint);display:grid;place-items:center;margin:0 auto 24px}.device-app-detail h3{font-size:16px;font-weight:500}.device-app-detail p{font-size:12px;line-height:2;color:var(--text-2);margin-bottom:25px}.device-app-detail button{padding:11px 18px;border:1px solid var(--line);border-radius:20px;background:var(--card-2);color:var(--text);font:inherit;font-size:12px;cursor:pointer}.festive .device-side{background:repeating-linear-gradient(0deg,transparent 0 40px,color-mix(in srgb,var(--device-tint) 7%,transparent) 40px 41px),repeating-linear-gradient(90deg,transparent 0 40px,color-mix(in srgb,var(--device-tint) 7%,transparent) 40px 41px),var(--card-2)}
@media(max-width:600px){.little-device{width:calc(100vw - 24px);height:min(660px,calc(100dvh - 32px));border-radius:22px}.device-desktop{display:flex;flex-direction:column;overflow-y:auto;overscroll-behavior:contain}.device-side{padding:16px 18px 14px;border-right:none;border-bottom:1px solid var(--line);overflow:visible;display:grid;grid-template-columns:minmax(0,1fr) 80px;gap:12px}.device-welcome h2{font-size:21px;margin-top:5px}.device-welcome p{display:none}.device-pet{margin:0;justify-content:center;transform:scale(.8);transform-origin:center}.device-pet>span{display:none}.device-apps{grid-column:1/-1;flex-direction:row;gap:10px;justify-content:space-between}.device-apps button{flex:1;flex-direction:column;padding:10px 4px 7px;gap:5px;font-size:10px;position:relative}.app-dot{position:absolute;right:10px;top:10px}.device-sticky{display:none}.device-main{overflow:visible;padding:18px;flex-shrink:0}.device-viewport{min-height:175px}.device-panel-head{margin-bottom:14px}.device-quiet{padding:14px 0}.device-section-title{margin-top:18px}.device-footnote{margin-bottom:0}.device-app-detail{padding:25px 8px 35px}}
</style>
