// 按小机累计，独立窗口只维护各自的聊天进度。
export const MERGE_ROUNDS = 4;
export const MERGE_TOKENS = 4000;

// 一次积压可能超过 CLI 的单次输入。每批只写新片段，全部成功后由调用方统一保存。
export async function buildSummary({ previous, lines, force, deltaPrompt, fullPrompt, request, tokens, limit = 59000 }) {
  const base = previous?.text || "";
  const rounds = (previous?.appendRounds || 0) + 1;
  const suggestions = [];
  const run = async prompt => {
    if (prompt.length > limit) throw new Error("摘要超过本次输入容量，请先缩短摘要");
    const result = await request(prompt);
    if (!result.text) throw new Error("没有收到摘要，已保留原来的版本");
    suggestions.push(...result.suggestions);
    return result.text;
  };
  const merge = async prompt => ({
    text: await run(prompt), suggestions, appendRounds: 0, appendTokens: 0, mode: "merge",
  });

  // 已知本轮需要合并时，优先一次请求完成。
  const due = force || rounds >= MERGE_ROUNDS;
  if (due) {
    const prompt = fullPrompt(base, lines.join("\n"));
    if (prompt.length <= limit) return merge(prompt);
  }
  const room = limit - deltaPrompt("").length;
  const segments = [];
  let batch = "";
  for (const line of lines) {
    if (line.length + 1 > room) throw new Error("单条聊天超出整理容量，已保留原进度");
    if (batch.length + line.length + 1 > room) {
      segments.push(await run(deltaPrompt(batch)));
      batch = "";
    }
    batch += line + "\n";
  }
  if (batch) segments.push(await run(deltaPrompt(batch)));
  if (!segments.length) throw new Error("没有可整理的聊天内容");
  const delta = segments.join("\n\n");
  const size = (previous?.appendTokens || 0) + tokens(delta);
  if (due || size >= MERGE_TOKENS) return merge(fullPrompt(base, delta));
  return { text: [base, delta].filter(Boolean).join("\n\n"), suggestions, appendRounds: rounds, appendTokens: size, mode: "append" };
}
