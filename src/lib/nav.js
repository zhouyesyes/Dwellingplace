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
// 按页面归属退出一层，不依赖浏览器历史，直接打开详情也能正确返回。
export function exitTarget(route, bench = {}) {
  const path=route.path||'', query=route.query||{};
  const chat=isSettings(path)&&chatReturnTarget(query.returnChat);
  if(chat)return chat;
  if(/^\/(?:read\/|books\/talk\/)/.test(path))return '/books';
  if(path.startsWith('/write/'))return query.folder ? '/write?folder='+encodeURIComponent(query.folder) : '/write';
  if(path==='/write' && query.folder)return '/write';
  if(path.startsWith('/bench/n/')) {
    const folder=bench.notes?.[route.params?.id]?.folder;
    return folder&&bench.folders?.[folder]?'/bench?f='+encodeURIComponent(folder):'/bench';
  }
  if(path==='/bench'&&query.f) {
    const parent=bench.folders?.[query.f]?.parent;
    return parent&&parent!==query.f&&bench.folders?.[parent]?'/bench?f='+encodeURIComponent(parent):'/bench';
  }
  if(path.startsWith('/settings/api/'))return '/settings/apis';
  if(path.startsWith('/settings/mcp/'))return '/settings/tools';
  if(isSettings(path)&&path!=='/settings')return '/settings';
  if(path.startsWith('/garden/')&&route.params?.roleId)return '/room/'+encodeURIComponent(route.params.roleId);
  return '/';
}
export async function exitPage(router) {
  const route=router.currentRoute.value;
  let data;
  if(route.path.startsWith('/bench')) {
    const notes=await import('./notes.js');
    await notes.loadBench();data=notes.bench;
    if(router.currentRoute.value!==route)return;
  }
  return router.replace(exitTarget(route,data));
}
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
  const start = e => { if (e.touches.length !== 1 || e.target.closest?.(".floating-lyrics, .music-dock, .music-edge-tab, .home-drawer-mask, .music-resize, .right-drawer-mask, .backdrop, .sp-mask, .ctx-mask, dialog, [role=dialog], input, textarea, [contenteditable=true]")) { on = false; return; } const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = sx < 28; };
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
