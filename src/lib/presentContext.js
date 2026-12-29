// 此刻只读当前配置和公开动态。其ta小机只取活动时间，不读取私聊正文。
import { store, solo } from "../store/index.js";
import { orientationFacts } from "./roleOrientation.js";
import { ME, currentMoodOf, moodByKey, ensureMeanwhile } from "./meanwhile.js";
import { selfMemosOf } from "./selfMemo.js";
import { memoHandle } from "./selfMemoCore.mjs";
import { pokeText } from "./poke.js";
import { momentParts, ago } from "./moment.js";
import { nowForAI, stamp } from "./time.js";
import { parseYmd, daysBetween, ymd } from "./dates.js";

const unset = "未设置";
const titles = items => items.map(x => "《" + x.title + "》").join("、") || "暂无";
function mood(id) {
  const m = currentMoodOf(id);
  if (!m) return "心情未记录";
  return "心情：" + [moodByKey(m.key)?.name, m.text, m.ts ? stamp(m.ts) : m.date].filter(Boolean).join(" · ");
}
function identity(r, thread) {
  const x = orientationFacts(r, thread);
  const avatar = r.avatar && (r.avatars || []).find(a => a.img === r.avatar)?.name;
  return [
    `名字：${x.name}｜昵称：${r.nickname || unset}｜模型：${x.model}（${x.mode}）`,
    [x.form && `形象：${x.form}，${x.outfit}`, `头像：${avatar || (r.avatar ? "未命名图片" : unset)}`].filter(Boolean).join("｜"),
    `签名：${r.signature || unset}｜${mood(r.id)}`,
  ].join("\n");
}
function activity(id, posts) {
  let latest = 0, action = "";
  function consider(item, text) {
    const time = item.editedAt || item.ts;
    if (item.who === id && time > latest) {
      latest = time;
      action = text;
    }
  }
  for (const p of posts) {
    consider(p, `发布 #${p.n} ${p.text}`);
    for (const r of p.replies || []) consider(r, `回复 #${p.n} ${r.text}`);
    for (const r of p.reacts || []) consider(r, `回应 #${p.n} ${r.kind}`);
  }
  const last = store.threads.filter(t => t.roleId === id && !t.group)
    .reduce((ts, t) => Math.max(ts, t.updatedAt || 0), Math.max(latest, currentMoodOf(id)?.ts || 0));
  return `最近活动：${last ? stamp(last) : "暂无"}｜公共空间：${action ? stamp(latest) + " " + action.slice(0, 80) : "暂无"}`;
}

function together(role, now) {
  const records = (store.anniversaries || []).filter(a => (!a.roleId || a.roleId === role.id) && a.date);
  const met = role.metDate || records.find(a => a.roleId === role.id && (!a.title || /相遇|初遇|初识/.test(a.title)))?.date;
  const days = met ? daysBetween(parseYmd(met), now) : NaN;
  const lines = [Number.isFinite(days) && days >= 0 ? `初次相遇：${met}，认识第 ${days + 1} 天` : "初次相遇：未设置"];
  if (met && !records.some(a => a.date === met)) records.push({ date: met, title: "初次相遇" });
  for (const a of records) {
    const start = parseYmd(a.date);
    const next = new Date(start);
    next.setFullYear(Math.max(now.getFullYear(), start.getFullYear()));
    if (daysBetween(now, next) < 0) next.setFullYear(next.getFullYear() + 1);
    const left = daysBetween(now, next);
    if (left >= 0 && left <= 7) lines.push(`纪念日：${a.title || "相遇"}（${ymd(next)}，${left ? left + " 天后" : "今天"}）`);
  }
  return lines.join("\n");
}

export function previousChat(history, incoming = true) {
  const messages = history.filter(m => m.ts && !m.pending && !m.error && m.from !== "event");
  return messages.at(incoming && messages.at(-1)?.from === "user" ? -2 : -1)?.ts;
}

export function presentContext(role, who, { thread, previous, peek = true, brief = false } = {}) {
  const others = store.roles.filter(r => r.id !== role.id);
  const memos = selfMemosOf(role.id).map(m => memoHandle(m) + " " + m.text);
  const profile = store.profile;
  const note = orientationFacts(role, thread).note;
  const parts = momentParts(role, who, { peek, brief, compact: true });
  const posts = ensureMeanwhile().posts;
  return [
    "## 小机信息（你）", identity(role, thread), note && "定位：" + note,
    `戳一戳文案（仅展示）：你戳对方「${pokeText(role, "ai")}」，对方戳你「${pokeText(role, "user")}」`,
    "我的备忘录：" + (memos.length ? "\n" + memos.join("\n") : "空"),
    "## 我的信息（聊天对象）",
    `名字：${role.me?.displayName || profile.userName || unset}｜昵称：${role.me?.name || unset}`,
    `形象：${role.me?.figure || unset}｜头像：${profile.avatar ? "已设置图片" : unset}｜${mood(ME)}`,
    "## 家里其ta小机",
    ...others.map(r => identity(r) + "\n" + activity(r.id, posts)),
    !others.length && "暂无",
    "## 🏡 我们", together(role, new Date()),
    "同住：" + [role.me?.name || profile.userName || who, ...store.roles.map(r => r.name)].join("、"),
    "## 🕰 现在", nowForAI() + " · " + Intl.DateTimeFormat().resolvedOptions().timeZone,
    "上次聊天：" + (previous ? ago(previous) : "暂无记录"),
    !solo(role) && "共读：" + titles((store.books || []).filter(b => b.readAt && !b.mine)),
    !solo(role) && "共写：" + titles((store.writings || []).filter(p => !p.archived && p.kind !== "ideas")),
    ...parts.filter(p => p.text).map(p => (p.key === "tide" ? "日常与未读回应" : p.key === "self" ? "最近 24 小时的小事" : p.title) + "\n" + p.text),
  ].filter(Boolean).join("\n");
}
