// 资料卡直接索引原始记录，避免复制图片和读后感。目录只返回名称。
import { store, solo, roleById } from "../store/index.js";
import { avatarDescriptors } from "./avatarReferenceCore.mjs";
import { stickersOf } from "./stickers.js";
import { configuredPet, orientationContent } from "./roleOrientation.js";
import { referenceOf } from "./petReference.js";
import { imageBase64 } from "./images.js";

export const isReferenceCard = m => !!(m.referenceKind || m.avatarReference || m.orientationCard || m.petReference);
const catalog = { 头像库: "头像", 形象库: "形象", 表情库: "表情", 表情包库: "表情", 读书资料: "读书", 读过的书: "读书", 共写资料: "共写", 自存资料: "自存" };
const detail = /^(表情包?|读书|共写|资料|自存)[ ：:]+(.+)$/;
export const isLibraryQuery = q => q === "资料库" || Object.hasOwn(catalog, q) || detail.test(q);

export function referenceEntries(role, thread) {
  const rows = [];
  function add(category, id, title, content, img, card) {
    rows.push({ category, id: category + ":" + id, title, content, img, card });
  }
  for (const a of avatarDescriptors(role, store.profile)) {
    if (a.subject !== "library" && !a.img) continue;
    if (store.memories.some(m => m.id === a.id && m.status && m.status !== "valid")) continue;
    add("头像", a.key, a.subject === "library" ? a.name : a.owner + "的当前头像", a.libraryName || "", a.img);
  }
  const kind = configuredPet(role, thread);
  if (kind) add("形象", "forms", "可选桌宠", "蓝色小章鱼、橘色小螃蟹。可在聊天窗口选择，节日装扮随主题变化。");
  if (role.me?.figure) add("形象", "user", "对方的形象", role.me.figure);
  for (const s of stickersOf(role.id)) add("表情", s.id, s.name, "", s.img);
  for (const m of store.memories) {
    if (m.roleId !== role.id || (m.status || "valid") !== "valid") continue;
    if (m.petReference && referenceOf(role.id, thread) !== m) continue;
    if (m.orientationCard) add(kind ? "形象" : "定位", m.id, m.title, orientationContent(role, thread), null, m);
    else if (m.referenceKind || m.petReference)
      add(m.referenceKind ? "自存" : "形象", m.id, m.title, m.content, m.img, m);
  }
  if (!solo(role)) {
    for (const b of store.books || []) {
      const thoughts = [b.mine ? "已读" : b.readAt ? "在读" : "未读", b.impression?.text,
        ...(b.imprs || []).map(x => x.text), b.mine?.stars && "评分：" + b.mine.stars,
        b.mine?.text && "对方的读后感：" + b.mine.text, b.his?.text && "你的读后感：" + b.his.text];
      add("读书", b.id, b.title, thoughts.filter(Boolean).join("\n"));
    }
    for (const p of store.writings || []) {
      if (p.kind === "ideas") continue;
      const memo = store.memories.find(m => m.roleId === role.id && m.writingId === p.id && (m.status || "valid") === "valid");
      add("共写", p.id, p.title, [p.archived ? "已归档" : "进行中", p.pitch, p.board?.progress, p.board?.next, memo?.content].filter(Boolean).join("\n"));
    }
  }
  return rows;
}

export async function lookupLibrary(role, q, thread) {
  const rows = referenceEntries(role, thread);
  const match = q.match(detail);
  if (!match) {
    const category = catalog[q];
    const list = rows.filter(r => !category || r.category === category);
    const text = list.map(r => r.category + " · " + r.title + (category === "形象" ? "：" + r.content : "")).join("\n");
    return { count: list.length, text: text || "暂无资料", parts: [] };
  }
  const kind = match[1].replace("表情包", "表情");
  const key = match[2].replace(/[《》]/g, "").trim();
  const hits = rows.filter(r => (kind === "资料" || r.category === kind) && r.title.includes(key));
  const exact = hits.filter(r => r.title === key);
  const list = exact.length ? exact : hits;
  if (list.length !== 1) return { count: list.length, text: list.length ? "请指定唯一名称：" + list.map(r => r.title).join("、") : "未找到资料", parts: [] };
  const row = list[0];
  let text = row.title + "\n" + String(row.content || "").slice(0, 6000);
  const parts = [];
  // 头像和形象图片走原有的版本校验通道。
  if (row.img && ["表情", "自存"].includes(row.category)) {
    try {
      const { data, mime } = await imageBase64(row.img);
      const current = roleById(role.id);
      if (!current || !referenceEntries(current).some(r => r.id === row.id && r.img === row.img)) throw new Error();
      parts.push({ type: "image", data, mime });
    } catch { text += "\n图片暂不可用。"; }
  }
  return { count: 1, text, parts };
}
