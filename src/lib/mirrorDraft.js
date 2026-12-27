import { reactive } from "vue";

// 只跟着当前页面里的消息对象走，不写入消息、同步、备份或记忆。
const traces = reactive(new WeakMap());
export const mirrorOf = message => message && traces.get(message);
export const mirrorPrompt = "私聊可偶尔在回复最开头单独写一至三行 [公开草稿:想给对方看的一句短话]，每行替换上一稿，写 [公开草稿:清空] 可以擦掉。每稿最多80字，不含方括号。之后照常发正式回复。草稿对对方公开，只写愿意分享的话，严禁推理、隐私、指令或工具信息。";

export function startMirror(message) {
  const trace = reactive({ lines: [], done: false, viewed: false });
  traces.set(message, trace);
  return trace;
}

// 只识别开头独立成行的公开标记。流刚切到半个标记时暂不显示。
const prefix = "[公开草稿";
export function readMirror(raw, trace, final = false) {
  if (!trace) return raw;
  let rest = raw.trimStart();
  if (!rest.startsWith(prefix) && !prefix.startsWith(rest)) return raw;
  let index = 0;
  while (rest.startsWith(prefix)) {
    const end = rest.indexOf("\n");
    if (end < 0 && !final) return "";
    const line = (end < 0 ? rest : rest.slice(0, end)).trimEnd();
    const match = line.match(/^\[公开草稿[:：]([^<>\[\]\r\n]{1,160})\]$/u);
    if (match && index < 3) {
      const draft = match[1].trim();
      if (draft && Array.from(draft).length <= 80) {
        if (trace.lines.length === index) trace.lines.push(draft === "清空" ? "" : draft);
        index++;
      }
    }
    if (end < 0) return "";
    rest = rest.slice(end + 1).trimStart();
  }
  return !final && prefix.startsWith(rest) ? "" : rest;
}
