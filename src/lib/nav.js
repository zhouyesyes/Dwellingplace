// 普通页面直接回主页；聊天设置另带显式来源，不读取历史栈。
export const goHome = router => router.replace('/');

// 仅聊天设置携带显式来源；不读取历史，也不推测上一个页面。
export function chatReturnTarget(value) {
  if(typeof value!=='string')return null;
  try {
    const url=new URL(value,'https://qisuo.invalid');
    if(url.origin!=='https://qisuo.invalid'||!/^\/(?:chat\/[^/]+(?:\/[^/]+)?|group(?:\/[^/]+)?)$/.test(url.pathname))return null;
    url.searchParams.delete('returnChat');
    return url.pathname+url.search;
  }catch{return null;}
}
const isSettings=path=>/^\/settings(?:\/|$)/.test(path||'');
export function exitTarget(route) { return isSettings(route.path)&&chatReturnTarget(route.query?.returnChat)||'/'; }
export const exitPage=router=>router.replace(exitTarget(router.currentRoute.value));
export function openChatSettings(router,target,threadId) {
  const from=router.currentRoute.value,to=router.resolve(target);
  let origin=chatReturnTarget(from.fullPath||from.path);
  if(origin&&from.path.startsWith('/chat/')&&threadId)origin=from.path.split('/').slice(0,3).join('/')+'/'+encodeURIComponent(threadId);
  return router.replace({path:to.path,query:{...to.query,...(origin?{returnChat:origin}:{})},hash:to.hash});
}
export function inheritChatReturn(to,from) {
  if(!isSettings(to.path)||!isSettings(from.path)||Object.hasOwn(to.query||{},'returnChat'))return null;
  const origin=chatReturnTarget(from.query?.returnChat);
  return origin?{path:to.path,query:{...to.query,returnChat:origin},hash:to.hash,replace:true}:null;
}

// 全局只注册一次左边缘右划退出；音乐把手、弹层和输入操作不触发页面退出。
import { onMounted, onBeforeUnmount } from "vue";
export function useSwipeBack(onBack) {
  let sx = 0, sy = 0, on = false;
  const start = e => { if (e.touches.length !== 1 || e.target.closest?.(".music-dock, .music-edge-tab, .home-drawer-mask, .music-resize, .right-drawer-mask, .backdrop, .sp-mask, .ctx-mask, dialog, [role=dialog], input, textarea, [contenteditable=true]")) { on = false; return; } const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = sx < 28; };
  const end = e => {
    if (!on) return;
    on = false;
    const t = e.changedTouches[0];
    if (t.clientX - sx > 80 && Math.abs(t.clientY - sy) < 60) onBack();
  };
  const cancel = () => { on = false; };
  onMounted(() => { document.addEventListener("touchcancel", cancel, { passive: true }); document.addEventListener("touchstart", start, { passive: true }); document.addEventListener("touchend", end, { passive: true }); });
  onBeforeUnmount(() => { document.removeEventListener("touchcancel", cancel); document.removeEventListener("touchstart", start); document.removeEventListener("touchend", end); });
}
