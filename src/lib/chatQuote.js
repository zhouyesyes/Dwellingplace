const flat = text => (text || "").replace(/\s+/g, " ").trim();

function fallback(m) {
  if (m.share) return "[聊天记录] " + (m.share.title || "");
  if (m.hug) return "[抱抱]";
  const a = m.attachments?.[0];
  if (!a) return "";
  if (a.kind === "audio") return a.text || "[语音]";
  if (a.kind === "image") return "[图片]";
  if (a.kind === "video") return "[视频]";
  return a.name || "[文件]";
}

export function makeQuote(m, bubble, key = "") {
  const text = flat(bubble || (m.from !== "ai" && m.text) || fallback(m));
  if (!text) return null;
  // 长消息让引用片段出现在预览里，跳转仍然指向完整气泡。
  const start = Math.max(0, text.indexOf(key) - 16);
  return { id: m.id, from: m.from, ...(m.who ? { who: m.who } : {}),
    text: (start ? "…" : "") + Array.from(text.slice(start)).slice(0, 80).join("") };
}

export function resolveQuote(value, history, speaker, split) {
  const [, side, raw] = /^(?:(对方|自己)[|｜])?([\s\S]*)$/.exec(value.trim());
  const key = flat(raw).replace(/^[「“"]|[」”"]$/g, "").trim();
  if (!key) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (!["user", "ai"].includes(m.from) || m.groupLines || m.poke || m.pending || m.error) continue;
    const own = m.from === "ai" && (!speaker || m.who === speaker);
    if (side && own !== (side === "自己")) continue;
    if (m.from === "ai" && !flat(m.text).includes(key)) continue;
    const parts = m.from === "ai" ? split(m.text || "") : [m.text || fallback(m)];
    const part = parts.find(p => flat(p).includes(key));
    if (part) return makeQuote(m, part, key);
  }
  return null;
}
