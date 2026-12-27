// 浏览活动只留在本次页面会话；截图不进入聊天存储，也不录屏。
import { reactive, shallowReactive, shallowRef } from 'vue';
export const deviceWindow = reactive({ open: false, roleId: '', panel: 'home', activity: null });
// 只在浏览器组件挂载期间向对应私聊提供取图入口。
export const phoneBrowser = shallowRef(null);
export function browserForChat(roleId) {
  return deviceWindow.open && deviceWindow.panel === 'browser' && deviceWindow.roleId === roleId &&
    phoneBrowser.value?.roleId === roleId ? phoneBrowser.value : null;
}
export const deviceActivities = reactive([]);
export const deviceFrames = shallowReactive({});
export function openDevice(roleId, panel = 'home', activity = null) {
  Object.assign(deviceWindow, { open: true, roleId, panel, activity });
}
export function safePageOrigin(value) {
  try { const u = new URL(value); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch { return ''; }
}
export function browserAction(name) {
  return /navigate|open.*url|goto/i.test(name) ? '打开网页' : /screenshot|capture/i.test(name) ? '查看页面' : /click|tap/i.test(name) ? '点击页面' : /type|fill|input/i.test(name) ? '填写内容' : /scroll/i.test(name) ? '滚动页面' : '使用浏览器';
}
export function beginDeviceActivity(roleId, name, args) {
  const activity = reactive({ id: crypto.randomUUID(), roleId, action: browserAction(name), origin: safePageOrigin(args?.url), status: 'running', at: Date.now() });
  deviceActivities.unshift(activity);
  deviceActivities.splice(32);
  for (const id of Object.keys(deviceFrames)) if (!deviceActivities.some(a => a.roleId === id)) delete deviceFrames[id];
  // 新操作后，旧截图不再代表当前页面。
  delete deviceFrames[roleId];
  return activity;
}
export function finishDeviceActivity(activity, failed, images = []) {
  activity.status = failed ? 'error' : 'done';
  activity.finishedAt = Date.now();
  const image = images.find(im => /^image\/(?:png|jpe?g|webp)$/.test(im.mime) && im.data?.length < 6_000_000);
  if (!failed && image && deviceActivities.find(a => a.roleId === activity.roleId)?.id === activity.id) {
    deviceFrames[activity.roleId] = { activityId: activity.id, src: `data:${image.mime};base64,${image.data}`, at: activity.finishedAt };
    // 多个小机也共用一个有限的图片预算，优先释放最旧的画面。
    const entries = Object.entries(deviceFrames).sort((a, b) => a[1].at - b[1].at);
    let size = entries.reduce((n, [, frame]) => n + frame.src.length, 0);
    for (const [key, frame] of entries) {
      if (size <= 8_000_000) break;
      delete deviceFrames[key]; size -= frame.src.length;
    }
  }
}
// 切到别的应用后释放画面；活动文字保留，回来等下一次实际截图。
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.hidden) for (const key of Object.keys(deviceFrames)) delete deviceFrames[key];
});
