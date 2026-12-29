// 跟着回复版本保存，切分支、重生成或删除回复时，原消息上的回应也跟着变。
export const REACTION_RE = /\[回应[:：]([^\]\r\n]{0,128})\]/;
const emoji = /^(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)$/u;

export function messageReaction(value, recent) {
  const [icon, fragment, ...extra] = value.split(/[|｜]/).map(s => s.trim());
  if (!emoji.test(icon) || extra.length || fragment === "") return null;
  const users = [...recent].filter(m => m.from === "user" && !m.groupLines && !m.pending && !m.error);
  const target = fragment ? users.reverse().find(m => m.text?.includes(fragment)) : users.at(-1);
  if (!target?.id || target.poke || target.snowEvent) return null;
  return { target: target.id, emoji: icon };
}

export function reactionsByMessage(path) {
  const result = new Map();
  for (const m of path) {
    if (m.from !== "ai" || !m.reaction || m.pending || m.error) continue;
    const { target, emoji: icon } = m.reaction;
    if (!emoji.test(icon)) continue;
    if (!result.has(target)) result.set(target, new Map());
    result.get(target).set(m.who || "", m);
  }
  return result;
}
