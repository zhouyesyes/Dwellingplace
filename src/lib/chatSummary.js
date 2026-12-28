import { store, roleById } from "../store/index.js";

// 摘要正文归小机所有，每个窗口仅保留各自整理到哪条的进度。
// 旧窗口正文保留作备份，按原文识别是否已收录，避免反复导入。
export function summaryOwner(thread) {
  if (!thread || thread.group) return thread;
  const role = roleById(thread.roleId);
  if (!role) return thread;
  const imported = role.summaryImported ||= {};
  const windows = store.threads.filter(t => !t.group && t.roleId === role.id);
  const pending = windows.filter(t => t.summary?.text && imported[t.id] !== t.summary.text);
  if (pending.length) {
    const parts = [role.summary?.text];
    const progress = { ...(role.summary?.progress || {}) };
    for (const t of pending) {
      if (!parts.includes(t.summary.text)) parts.push(t.summary.text);
      progress[t.id] = { ...t.summary, text: undefined };
      imported[t.id] = t.summary.text;
    }
    role.summary = { ...role.summary, text: parts.filter(Boolean).join("\n\n"), progress, count: Object.values(progress).reduce((sum, p) => sum + (p.count || 0), 0), at: Date.now() };
  }
  return role;
}

export function chatSummary(thread) {
  return summaryOwner(thread)?.summary;
}

export function summaryProgress(thread) {
  const owner = summaryOwner(thread);
  return owner === thread ? thread?.summary : owner?.summary?.progress?.[thread.id];
}
