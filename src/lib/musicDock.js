import { ref } from 'vue';
import { tabletLayout } from './layout.js';
import { homeDrawerOpen } from './homeShell.js';
const read = key => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
export const musicDockWidth = ref(read('qisuo-music-width-phone') || 296);
export const musicTabletWidth = ref(read('qisuo-music-width-tablet') || 340);
export function startMusicResize(event) {
  if ((event.button != null && event.button !== 0) || event.isPrimary === false) return;
  const handle = event.currentTarget, tablet = tabletLayout.value;
  const bookmark = handle.classList.contains('music-edge-tab');
  const width = tablet ? musicTabletWidth : musicDockWidth;
  const startX = event.clientX, startY = event.clientY;
  const initial = homeDrawerOpen.value || tablet ? width.value : 0;
  let moved = false, active = true;
  handle.setPointerCapture(event.pointerId);
  const clean = () => {
    active = false;
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    handle.removeEventListener('lostpointercapture', end);
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  };
  const move = e => {
    if (!active || e.pointerId !== event.pointerId) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!moved) {
      if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) { clean(); return; }
      if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      moved = true;
    }
    if (e.cancelable) e.preventDefault();
    homeDrawerOpen.value = true;
    width.value = Math.max(240, Math.min(window.innerWidth - (tablet ? 280 : 24), initial + dx));
  };
  const end = e => {
    if (!active || e.pointerId !== event.pointerId) return;
    const cancelled = e.type === 'pointercancel' || e.type === 'lostpointercapture';
    clean();
    if (!cancelled && !tablet && moved && initial + e.clientX - startX < 110) homeDrawerOpen.value = false;
    else if (!cancelled && !moved && !tablet && bookmark) homeDrawerOpen.value = !homeDrawerOpen.value;
    if (moved) {
      try { localStorage.setItem('qisuo-music-width-' + (tablet ? 'tablet' : 'phone'), String(width.value)); } catch { /* 当前窗口仍可使用 */ }
    }
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('lostpointercapture', end);
  if (bookmark) event.preventDefault();
}

export function adjustMusicWidth(delta) {
  const tablet = tabletLayout.value, width = tablet ? musicTabletWidth : musicDockWidth;
  width.value = Math.max(240, Math.min(window.innerWidth - (tablet ? 280 : 24), width.value + delta));
  try { localStorage.setItem('qisuo-music-width-' + (tablet ? 'tablet' : 'phone'), String(width.value)); } catch { /* 当前窗口仍可使用 */ }
}
