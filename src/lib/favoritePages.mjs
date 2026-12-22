// 先把小网页原样收好，只有旁边的聊天文字可以压缩换行。
export function favoriteContent(m, plainOf) {
  const pages = [];
  if (m.from !== "ai") return { text: plainOf(m) };
  const text = String(m.text || "").replace(/```([\w-]*)[^\n]*\n([\s\S]*?)```/g, (block, lang, code) => {
    if (!/^(html|htm|svg)$/i.test(lang) && !/<(!doctype|html|body|svg|canvas)\b/i.test(code)) return block;
    pages.push(block);
    return "✦ " + (code.match(/<title>([^<]{1,40})<\/title>/i)?.[1]?.trim() || "互动卡片");
  });
  return pages.length ? { text: plainOf({ ...m, text }), pages } : { text: plainOf(m) };
}
