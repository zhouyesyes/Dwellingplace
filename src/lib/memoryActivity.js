import { reactive } from "vue";

// 同一个小机的窗口共用整理状态，只在本次打开期间显示。
export const memoryActivity = reactive({});
export function beginMemoryActivity(key) {
  if (!memoryActivity[key]?.pending) memoryActivity[key] = { pending: 0, failed: false, phase: "running" };
  const state = memoryActivity[key];
  state.pending++;
  return success => {
    state.failed ||= !success;
    state.pending--;
    if (state.pending) return;
    state.phase = state.failed ? "failed" : "done";
    setTimeout(() => {
      if (memoryActivity[key] === state) delete memoryActivity[key];
    }, 6000);
  };
}
