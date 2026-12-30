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

// 同一条回复可能拆成几个气泡。回应存在所属版本上，不改消息正文。
export const reactionChoices = [
  "❤️", "🥰", "😂", "🥹", "👍", "🫶", "😘", "🤗", "😍", "🥺", "😌", "🤭",
  "😳", "🫣", "😎", "🤔", "🙃", "😏", "🤣", "😭", "😢", "😤", "😡", "😱",
  "💔", "💗", "✨", "🎉", "👏", "🔥", "🌷", "🐙", "🦀", "🌙", "💤",
];

export function toggleUserReaction(m, index, icon) {
  if (m.from !== "ai" || m.pending || m.error || !reactionChoices.includes(icon)) return;
  if (index !== "image" && !(Number.isInteger(index) && index >= 0)) return;
  const reactions = m.userReactions ??= {};
  if (reactions[index] === icon) delete reactions[index];
  else reactions[index] = icon;
  const times = m.userReactionTimes ??= {};
  if (reactions[index]) times[index] = Date.now();
  else delete times[index];
  if (!Object.keys(reactions).length) {
    delete m.userReactions;
    delete m.userReactionTimes;
  }
}

export function userReactionNote(m, bubbles) {
  const notes = [];
  for (const [key, icon] of Object.entries(m.userReactions || {})) {
    if (!reactionChoices.includes(icon)) continue;
    const label = key === "image" ? "图片" : bubbles[Number(key)]?.replace(/\s+/g, " ").slice(0, 40);
    if (label) notes.push("「" + label + "」" + icon);
  }
  return notes.length ? "【对方贴在上条回复下的表情】" + notes.join("、") : "";
}

// 贴在早先气泡上的新回应，也要进入下一轮。只沿当前分支找，不受摘要和原文窗口裁剪影响。
export function recentReactionNote(path, split, speaker) {
  const last = path.findLast(m => m.from === "ai" && (!speaker || m.who === speaker) && !m.pending && !m.error && !m.incomplete);
  const changes = [];
  for (const m of path) {
    if (m.from !== "ai" || !m.userReactions || m.pending || m.error || (speaker && m.who !== speaker)) continue;
    const bubbles = split(m.text || "");
    for (const [key, icon] of Object.entries(m.userReactions)) {
      const at = m.userReactionTimes?.[key] || 0;
      if (m !== last && (!at || at <= (last?.ts || 0))) continue;
      const label = key === "image" ? "图片" : bubbles[Number(key)]?.replace(/\s+/g, " ").slice(0, 100);
      if (label && reactionChoices.includes(icon)) changes.push({ at, text: "「" + label + "」 → " + icon });
    }
  }
  if (!changes.length) return "";
  return "【对方刚给你的消息贴了表情，箭头左边是你的原话或图片，右边是对方的回应】\n"
    + changes.sort((a, b) => a.at - b.at).slice(-12).map(c => c.text).join("\n");
}
