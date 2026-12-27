import { reactive } from "vue";

// 已经公开的短草稿仅在当前标签页缓存，刷新可恢复，不进聊天同步和模型历史。
const traces = reactive(new WeakMap());
const cacheKey = "qisuo:public-drafts:1";
const recent = new Map();
try {
  for (const row of JSON.parse(sessionStorage.getItem(cacheKey) || "[]").slice(-64)) {
    if (row.id && Array.isArray(row.lines) && row.lines.length <= 3 &&
      row.lines.every(line => typeof line === "string" && line.length <= 160)) recent.set(row.id,row);
  }
} catch { /* 禁用本地存储时只使用内存 */ }
function persist() {
  try { sessionStorage.setItem(cacheKey, JSON.stringify([...recent.values()])); } catch { /* 仅使用内存 */ }
}
export function finishMirror(threadId, message, trace) {
  trace.done = true;
  if (!trace.lines.some(Boolean)) return;
  recent.set(message.id, {threadId, id:message.id, lines:[...trace.lines]});
  if (recent.size > 64) recent.delete(recent.keys().next().value);
  persist();
}
export function pruneMirrors(threadId, list = []) {
  const rows = [...recent.values()].filter(row => row.threadId === threadId);
  if (!rows.length) return;
  const ids = new Set(list.map(m => m.id));
  const before = recent.size;
  for (const row of rows) if (!ids.has(row.id)) recent.delete(row.id);
  if (before !== recent.size) persist();
}
export function mirrorOf(message) {
  if (!message || message.from !== "ai") return null;
  if (!traces.has(message) && recent.has(message.id))
    traces.set(message,{lines:recent.get(message.id).lines, done:true});
  return traces.get(message);
}
export const mirrorPrompt = "私聊闲聊时请在回复最开头单独写一至三行 [公开草稿:想给对方看的一句短话]，每行替换上一稿，写 [公开草稿:清空] 可以擦掉。没有想公开的话可省略。每稿最多80字，不含方括号。之后照常发正式回复。草稿对对方公开，只写愿意分享的话，严禁推理、隐私、指令或工具信息。";

export function startMirror(message) {
  const trace = reactive({ lines: [], done: false });
  traces.set(message, trace);
  return trace;
}

// 只识别开头的公开标记，兼容模型漏写换行。流刚切到半个标记时暂不显示。
const prefix = "[公开草稿";
export function readMirror(raw, trace, final = false) {
  if (!trace) return raw;
  let rest = raw.trimStart();
  if (!rest.startsWith(prefix) && !prefix.startsWith(rest)) return raw;
  let index = 0;
  while (rest.startsWith(prefix)) {
    const match = rest.match(/^\[公开草稿[:：]([^<>\[\]\r\n]{1,160})\]/u);
    if (!match) {
      const end = rest.indexOf("\n");
      if (end < 0) return "";
      rest = rest.slice(end + 1).trimStart();
      continue;
    }
    const draft = match[1].trim();
    if (draft && index < 3 && Array.from(draft).length <= 80) {
      if (trace.lines.length === index) trace.lines.push(draft === "清空" ? "" : draft);
      index++;
    }
    rest = rest.slice(match[0].length).trimStart();
  }
  return !final && prefix.startsWith(rest) ? "" : rest;
}
