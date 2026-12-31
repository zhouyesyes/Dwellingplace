const encoder = new TextEncoder();
import { keys, get, delMany } from "idb-keyval";

export const speechKey = key => typeof key === "string" && key.startsWith("sync:tts:");
export function category(key) {
  if (speechKey(key)) return "朗读缓存";
  if (/^sync:(backup|book-reimport):/.test(key)) return "迁移与恢复备份";
  if (/^sync:/.test(key)) return "同步记录";
  if (/^msgs:/.test(key)) return "聊天记录与附件";
  if (/^img:/.test(key)) return "图片";
  if (/^(book|font):/.test(key)) return "书籍与字体";
  if (/^(note:|fold:|tip:|bord:|bench)/.test(key)) return "工作台";
  if (key === "meta") return "设置与应用数据";
  return "其他本地数据";
}

// 逐项估算，包含迁移备份里嵌套的图片，避免把全部文件一起读进内存。
export function bytes(value) {
  if (value instanceof Blob) return value.size;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value.byteLength;
  if (typeof value === "string") return encoder.encode(value).length + 2;
  if (Array.isArray(value)) return value.reduce((sum,v)=>sum+bytes(v)+1,2);
  if (!value || typeof value !== "object") return String(value).length;
  let size = 2;
  for (const key of Object.keys(value)) size += key.length + 4 + bytes(value[key]);
  return size;
}

export function appAsset(url, base) {
  const asset = new URL(url);
  const root = new URL("assets/",base);
  return asset.origin === root.origin && asset.pathname.startsWith(root.pathname);
}
async function assets() {
  if (!globalThis.caches || !await caches.has("qisuo-v1")) return [];
  const cache = await caches.open("qisuo-v1");
  return (await cache.keys()).filter(req=>appAsset(req.url,document.baseURI)).map(req=>({cache,req}));
}
export async function clearAssets() {
  for (const {cache,req} of await assets()) await cache.delete(req);
}
export async function clearSpeech() {
  await delMany((await keys()).filter(speechKey));
}

export async function inspectStorage(cancelled) {
  const totals = new Map();
  const add = (label,n) => totals.set(label,(totals.get(label)||0)+n);
  let partial = false;
  try {
    for (const key of await keys()) {
      if (cancelled()) return;
      try { add(category(key),bytes(await get(key))); } catch { partial=true; }
    }
  } catch { partial=true; }
  try {
    for (const {cache,req} of await assets()) {
      if (cancelled()) return;
      const res = await cache.match(req);
      if (res) add("网页资源缓存",(await res.blob()).size);
    }
  } catch { partial=true; }
  return {rows:[...totals].sort((a,b)=>b[1]-a[1]),partial};
}
