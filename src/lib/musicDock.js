import { ref } from 'vue';
import { tabletLayout } from './layout.js';
import { homeDrawerOpen } from './homeShell.js';
const read = key => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
export const musicDockWidth = ref(read('qisuo-music-width-phone') || 296);
export const musicTabletWidth = ref(read('qisuo-music-width-tablet') || 340);
export function startMusicResize(event) {
  if (event.button != null && event.button !== 0) return;
  const handle = event.currentTarget, tablet = tabletLayout.value;
  const width = tablet ? musicTabletWidth : musicDockWidth;
  const start = event.clientX, initial = homeDrawerOpen.value || tablet ? width.value : 0;
  let moved = false;
  handle.setPointerCapture(event.pointerId);
  const move = e => {
    const next = initial + e.clientX - start;
    if (Math.abs(e.clientX - start) < 4 && !moved) return;
    moved = true;
    homeDrawerOpen.value = true;
    width.value = Math.max(240, Math.min(window.innerWidth - (tablet ? 280 : 24), next));
  };
  const end = e => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    if (e.type !== 'pointercancel' && !tablet && moved && initial + e.clientX - start < 110) homeDrawerOpen.value = false;
    else if (!moved && !tablet && e.type !== 'pointercancel') homeDrawerOpen.value = !homeDrawerOpen.value;
    try { localStorage.setItem('qisuo-music-width-' + (tablet ? 'tablet' : 'phone'), String(width.value)); } catch { /* 当前窗口仍可使用 */ }
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  event.preventDefault();
}

export function adjustMusicWidth(delta) {
  const tablet = tabletLayout.value, width = tablet ? musicTabletWidth : musicDockWidth;
  width.value = Math.max(240, Math.min(window.innerWidth - (tablet ? 280 : 24), width.value + delta));
  try { localStorage.setItem('qisuo-music-width-' + (tablet ? 'tablet' : 'phone'), String(width.value)); } catch { /* 当前窗口仍可使用 */ }
}
