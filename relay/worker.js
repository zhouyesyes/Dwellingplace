// 栖所的中转（Cloudflare Worker）
//
// 作用：
//   1. 替网页去请求搜索服务（浏览器不能直接访问它们），把结果统一成一个格式带回来
//   2. 替网页转发 MCP 请求（/mcp），这样任何 MCP 服务器都能在栖所里用
//   3. 读取一个网页的正文（/fetch），给 AI 看
//   4. 唤醒（/wake/…）：定时叫醒 AI，让 TA 自己决定要不要给你发消息、用工具；再推送通知到手机（/push/…）
// 所有请求都需要中转密码。
//
// 在 Worker 的「设置 → 变量和机密」里可以添加：
//   RELAY_TOKEN   必填。中转密码，栖所里填同一个
//   TAVILY_KEY / BOCHA_KEY / JINA_KEY / EXA_KEY / BRAVE_KEY / SERPER_KEY
//                 可选。搜索服务的 Key 放在这里，手机上就不用填
//
// 唤醒还需要（见 docs/wake.md）：
//   绑定一个 KV 命名空间，变量名 KV
//   添加一个 Cron 触发器：* * * * *

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Relay-Token, X-Search-Key",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const cut = (s, n = 400) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
};

// 每家搜索服务：怎么请求，以及怎么把结果变成 [{ title, url, snippet }]
const PROVIDERS = {
  tavily: {
    env: "TAVILY_KEY",
    async search(q, n, key) {
      const r = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ query: q, max_results: n, search_depth: "basic" }),
      });
      const j = await check(r);
      return (j.results || []).map(x => ({ title: x.title, url: x.url, snippet: x.content }));
    },
  },
  bocha: {
    env: "BOCHA_KEY",
    async search(q, n, key) {
      const r = await fetch("https://api.bochaai.com/v1/web-search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ query: q, count: n, summary: true }),
      });
      const j = await check(r);
      const list = j.data?.webPages?.value || j.webPages?.value || [];
      return list.map(x => ({ title: x.name, url: x.url, snippet: x.summary || x.snippet }));
    },
  },
  jina: {
    env: "JINA_KEY",
    async search(q, n, key) {
      const r = await fetch(`https://s.jina.ai/?q=${encodeURIComponent(q)}`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${key}`, "X-Respond-With": "no-content" },
      });
      const j = await check(r);
      return (j.data || []).slice(0, n).map(x => ({ title: x.title, url: x.url, snippet: x.description || x.content }));
    },
  },
  exa: {
    env: "EXA_KEY",
    async search(q, n, key) {
      const r = await fetch("https://api.exa.ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body: JSON.stringify({ query: q, numResults: n, contents: { text: { maxCharacters: 600 } } }),
      });
      const j = await check(r);
      return (j.results || []).map(x => ({ title: x.title, url: x.url, snippet: x.text }));
    },
  },
  brave: {
    env: "BRAVE_KEY",
    async search(q, n, key) {
      const r = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${n}`, {
        headers: { Accept: "application/json", "X-Subscription-Token": key },
      });
      const j = await check(r);
      return (j.web?.results || []).map(x => ({ title: x.title, url: x.url, snippet: x.description }));
    },
  },
  serper: {
    env: "SERPER_KEY",
    async search(q, n, key) {
      const r = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": key },
        body: JSON.stringify({ q, num: n }),
      });
      const j = await check(r);
      return (j.organic || []).map(x => ({ title: x.title, url: x.link, snippet: x.snippet }));
    },
  },
};

async function check(r) {
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`搜索服务返回 ${r.status}：${text.slice(0, 200)}`), { status: r.status });
  try { return JSON.parse(text); } catch { throw new Error("搜索服务返回的不是 JSON：" + text.slice(0, 120)); }
}

// 把 HTML 变成干净的文字
function htmlToText(html) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").trim();
  let s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|iframe|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(nav|footer|aside)[\s\S]*?<\/\1>/gi, "") // 导航、页脚、侧栏一般不是正文
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|blockquote|pre)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "· ")
    .replace(/<[^>]+>/g, "");
  s = decodeEntities(s)
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: decodeEntities(title), text: s };
}

function decodeEntities(s) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", middot: "·" };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return named[e.toLowerCase()] ?? m;
  });
}

// 搜索（中转接口和唤醒时都用）
async function doSearch(env, provider, query, count, userKey) {
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`不支持的搜索服务：${provider}`);
  const key = env[p.env] || userKey || "";
  if (!key) throw new Error(`没有 ${provider} 的 Key：在栖所里填，或者在 Worker 里添加 ${p.env}`);
  const q = String(query || "").trim().slice(0, 300);
  if (!q) throw new Error("搜索内容是空的");
  const n = Math.min(Math.max(Number(count) || 5, 1), 10);
  const results = (await p.search(q, n, key))
    .filter(x => x.url)
    .slice(0, n)
    .map(x => ({ title: cut(x.title, 120), url: x.url, snippet: cut(x.snippet) }));
  return { query: q, provider, results };
}

// 读网页：返回标题和正文文字
async function readPage(target, maxLength) {
  target = String(target || "").trim();
  if (!/^https?:\/\//i.test(target)) throw Object.assign(new Error("网址要以 http:// 或 https:// 开头"), { status: 400 });
  const max = Math.min(Math.max(Number(maxLength) || 8000, 500), 40000);
  let r;
  try {
    r = await fetch(target, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DwellingplaceReader/1.0)", Accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw Object.assign(new Error("打不开这个网页：" + (e.message || e)), { status: 502 });
  }
  const type = r.headers.get("content-type") || "";
  if (!/text|json|xml|javascript/i.test(type)) throw Object.assign(new Error(`这个链接不是网页（${type || "未知类型"}），读不了`), { status: 415 });
  const raw = (await r.text()).slice(0, 3_000_000);
  const { title, text } = /html/i.test(type) ? htmlToText(raw) : { title: "", text: raw };
  return { status: r.status, url: r.url, title, text: text.slice(0, max), truncated: text.length > max, length: text.length };
}

// ======================================================================
// 唤醒
//
// 栖所把需要的东西（设定、记忆、最近的聊天、API、MCP）同步到 KV 里，
// 定时任务每分钟看一次：哪个 AI 该醒了，就替 TA 调用一次模型（你定的时间、ta定的闹钟，到点就醒，不看你们刚聊没聊过）。
// TA 可以发消息、用工具，也可以什么都不做；发的消息先放在「收件箱」里，
// 同时推送通知到手机，等栖所打开时取走。
//
// KV 里的东西：
//   cfg                     栖所同步上来的设置
//   sched:<角色>            下次定时醒来的时间、今天哪些固定时间已经醒过
//   alarms                 TA 自己定的闹钟，一份列表 [{ roleId, id, at, note, say }]（定时任务每分钟看一次，用一个 key 省得每次 list）
//   alarm:<角色>:<编号>     旧版一个闹钟一个 key（v30 起第一次读时搬进 alarms，之后不再用）
//   box:<时间>:<编号>       还没被栖所取走的消息（内容；有哪些看 boxindex）
//   boxindex                收件箱目录 { latest, items: [{ id, ts, key }] }（v36 起，不再 list）
//   boxlatest               旧版「最后有新东西的时间」（v36 起并进 boxindex）
//   subs                    手机的推送订阅，一份列表（v36 起）
//   sub:<编号>              旧版一个订阅一个 key（v36 起第一次读时搬进 subs）
//   vapid                   推送用的密钥（第一次用时自动生成）
// ======================================================================

const BJ = 8 * 3600_000; // 北京时间
const DAY = 86400_000;
const MAX_ALARMS = 5;
const MAX_ROUNDS = 6;
const RESULT_MAX = 16000; // 工具结果最多多长；截掉时告诉 TA
const clip = r => { const t = String(r); return t.length > RESULT_MAX ? `${t.slice(0, RESULT_MAX)}\n…（结果太长，后面 ${t.length - RESULT_MAX} 字被截掉了）` : t; };
const SAID_NOT_DONE_RE = /(这就|马上|现在就|立刻|赶紧|先去|我去|再试|重新|改好|换个|一步到位|交掉|交上|提交|轮到我了)[^。！？\n]{0,24}([。！？…]|$)\s*$/;
const pad = n => String(n).padStart(2, "0");
const bj = ms => new Date(ms + BJ); // 用 getUTC* 读出来就是北京时间
const bjDayStart = ms => ms - ((ms + BJ) % DAY);
const ymd = ms => { const d = bj(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const minuteOfDay = ms => { const d = bj(ms); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const hm2min = s => { const [h, m] = String(s || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const rid = () => Math.random().toString(36).slice(2, 6);

function nowText(ms) {
  const d = bj(ms);
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日 星期${"日一二三四五六"[d.getUTCDay()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function gapText(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} 分钟`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} 小时`;
  return `${Math.round(h / 24)} 天`;
}

function whenLabel(at, now = Date.now()) {
  const d = bj(at);
  const days = Math.round((bjDayStart(at) - bjDayStart(now)) / DAY);
  const hm = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  if (days === 0) return `今天 ${hm}`;
  if (days === 1) return `明天 ${hm}`;
  if (days === 2) return `后天 ${hm}`;
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 ${hm}`;
}

// 免打扰时段：{ enabled, from: "03:00", to: "10:00" }，可以跨过半夜
function inQuiet(quiet, ms) {
  if (!quiet?.enabled) return false;
  const f = hm2min(quiet.from), t = hm2min(quiet.to);
  if (f === t) return false;
  const m = minuteOfDay(ms);
  return f < t ? m >= f && m < t : m >= f || m < t;
}

// 「21:30」「9点半」「晚上8点」
function parseClock(t) {
  const m = String(t || "").trim().match(/^(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?\s*(\d{1,2})(?:\s*(?::|点|时)\s*(半|\d{1,2})?\s*分?)?$/);
  if (!m) return null;
  let h = Number(m[2]);
  const mi = m[3] === "半" ? 30 : Number(m[3] || 0);
  if (/下午|傍晚|晚上|夜里/.test(m[1] || "") && h < 12) h += 12;
  if (m[1] === "中午" && h < 6) h += 12;
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

// AI 写的时间 → 时间戳（北京时间）。看不懂返回 null
function parseWhen(raw, now = Date.now()) {
  let s = String(raw || "").trim().replace(/：/g, ":").replace(/\s+/g, " ");
  let m = s.match(/^(\d+(?:\.\d+)?)\s*(分钟|分|min|mins|minutes?|小时|个小时|个钟头|钟头|h|hours?|天)\s*(后|以后|之后)?$/i);
  if (m) {
    const unit = /天/.test(m[2]) ? 1440 : /小时|钟头|^h/i.test(m[2]) ? 60 : 1;
    return now + Math.round(Number(m[1]) * unit * 60000);
  }
  let base = null;
  let fixedDay = false;
  m = s.match(/^(?:(\d{4})\s*[-/.年]\s*)?(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*[日号]?\s*(.*)$/);
  if (m) {
    const d = bj(now);
    const y = m[1] ? Number(m[1]) : d.getUTCFullYear();
    base = Date.UTC(y, Number(m[2]) - 1, Number(m[3])) - BJ;
    if (!m[1] && base + DAY <= now) base = Date.UTC(y + 1, Number(m[2]) - 1, Number(m[3])) - BJ;
    s = m[4];
    fixedDay = true;
  } else {
    m = s.match(/^(今天|今早|今晚|明天|明早|明晚|后天)\s*(.*)$/);
    if (m) {
      const off = m[1].startsWith("明") ? 1 : m[1] === "后天" ? 2 : 0;
      base = bjDayStart(now) + off * DAY;
      s = (m[1].endsWith("晚") ? "晚上" : m[1].endsWith("早") ? "早上" : "") + m[2];
      fixedDay = true;
    }
  }
  const clock = s.trim() ? parseClock(s) : fixedDay ? 9 * 60 : null;
  if (clock === null) return null;
  let at = (base ?? bjDayStart(now)) + clock * 60000;
  if (!fixedDay && at <= now) at += DAY; // 只写了几点：已经过了就是明天
  return at;
}

// ---------- 闹钟 ----------
// 全部闹钟存在一个 key（alarms）里：定时任务每分钟都要看，KV 的 list 免费额度一天只有 1000 次，get 有十万次
async function readAlarms(env) {
  let all = await env.KV.get("alarms", "json");
  if (!Array.isArray(all)) {
    // 旧版一个闹钟一个 key：搬进来一次
    all = [];
    let cursor;
    do {
      const r = await env.KV.list({ prefix: "alarm:", cursor });
      for (const k of r.keys) {
        const [, role, id] = k.name.split(":");
        all.push({ roleId: role, id, at: k.metadata?.at || 0, note: k.metadata?.note || "", say: k.metadata?.say || "" });
      }
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    await env.KV.put("alarms", JSON.stringify(all));
    for (const a of all) await env.KV.delete(`alarm:${a.roleId}:${a.id}`);
  }
  return all;
}
async function listAlarms(env, roleId) {
  const now = Date.now();
  return (await readAlarms(env))
    .filter(a => (!roleId || a.roleId === roleId) && a.at > now - 7 * DAY) // 响过一周还没处理的就算了
    .map(a => ({ ...a, key: `alarm:${a.roleId}:${a.id}` }))
    .sort((a, b) => a.at - b.at);
}
// 去掉几个闹钟（响过了、取消了）：key 是 alarm:<角色>:<编号>
async function dropAlarms(env, keys) {
  if (!keys.length) return;
  const gone = new Set(keys);
  const all = await readAlarms(env);
  const left = all.filter(a => !gone.has(`alarm:${a.roleId}:${a.id}`));
  if (left.length !== all.length) await env.KV.put("alarms", JSON.stringify(left));
}

const alarmView = (a, now) => ({ id: a.id, at: a.at, note: a.note, say: a.say || "", label: whenLabel(a.at, now) });

// say：到点直接替 TA 发的话（写了就不叫醒 TA、不请求模型）
async function addAlarm(env, roleId, when, note, quiet, now = Date.now(), say = "") {
  const at = parseWhen(when, now);
  if (!at) return { error: `看不懂这个时间「${when}」` };
  if (at < now + 60_000) return { error: "这个时间已经过去了" };
  if (at > now + 60 * DAY) return { error: "只能定 60 天以内的闹钟" };
  if (inQuiet(quiet, at)) return { error: `${quiet.from}–${quiet.to} 是免打扰时间，闹钟不能定在这段时间里` };
  const list = await listAlarms(env, roleId);
  if (list.length >= MAX_ALARMS) return { error: `已经定了 ${MAX_ALARMS} 个闹钟，等它们响完或者取消一个再定` };
  const id = rid();
  note = cut(note, 100);
  say = cut(String(say || "").trim(), 150);
  const all = await readAlarms(env);
  all.push({ roleId, id, at, note, ...(say ? { say } : {}) });
  await env.KV.put("alarms", JSON.stringify(all));
  const alarm = alarmView({ id, at, note, say }, now);
  return { ok: true, alarm, alarms: [...list.map(a => alarmView(a, now)), alarm].sort((a, b) => a.at - b.at) };
}

async function cancelAlarm(env, roleId, id) {
  id = String(id || "").replace(/^#/, "").trim();
  const list = await listAlarms(env, roleId);
  const a = list.find(x => x.id === id);
  if (!a) return { error: `没有编号是 #${id} 的闹钟` };
  await dropAlarms(env, [a.key]);
  return { ok: true, alarm: alarmView(a, Date.now()), alarms: list.filter(x => x !== a).map(x => alarmView(x, Date.now())) };
}

// ---------- 推送（Web Push：VAPID + aes128gcm） ----------
const enc = s => new TextEncoder().encode(s);
const b64u = buf => {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
function concat(...parts) {
  const list = parts.map(p => (p instanceof Uint8Array ? p : new Uint8Array(p)));
  const out = new Uint8Array(list.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of list) { out.set(p, i); i += p.length; }
  return out;
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

async function vapidKeys(env) {
  let v = await env.KV.get("vapid", "json");
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    v = { pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
    await env.KV.put("vapid", JSON.stringify(v));
  }
  return v;
}

async function vapidAuth(env, endpoint) {
  const v = await vapidKeys(env);
  const head = b64u(enc(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.PUSH_CONTACT || "mailto:qisuo@users.noreply.github.com" })));
  const key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${v.pub}`;
}

// RFC 8291：用手机给的公钥加密通知内容
async function encryptPush(sub, payload) {
  const uaPub = unb64u(sub.keys.p256dh);
  const auth = unb64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), concat(enc("WebPush: info\0"), uaPub, asPub, [1]));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc("Content-Encoding: aes128gcm\0"), [1]))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc("Content-Encoding: nonce\0"), [1]))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc(payload), [2])));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPub.length;
  return concat(header, asPub, body);
}

async function subId(endpoint) {
  return b64u(await crypto.subtle.digest("SHA-256", enc(endpoint))).slice(0, 22);
}

// 订阅清单：一个 key（subs）装着 [{ id, endpoint, keys, at }]，不再 list()
async function readSubs(env) {
  let subs = await env.KV.get("subs", "json");
  if (subs) return subs;
  // 升级后第一次：把旧的逐条存的 sub:* 搬进清单（只列这一回）
  subs = [];
  let cursor;
  do {
    const r = await env.KV.list({ prefix: "sub:", cursor });
    for (const k of r.keys) {
      const sub = await env.KV.get(k.name, "json");
      if (sub?.endpoint) subs.push({ id: k.name.slice(4), ...sub });
    }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  await env.KV.put("subs", JSON.stringify(subs));
  return subs;
}
async function dropSub(env, endpoint) {
  const id = await subId(endpoint);
  const subs = await readSubs(env);
  if (subs.some(x => x.id === id)) await env.KV.put("subs", JSON.stringify(subs.filter(x => x.id !== id)));
  await env.KV.delete(`sub:${id}`).catch(() => {});
}

// 推送给所有订阅过的手机。返回 { sent, failed, errors }
async function pushAll(env, data) {
  const out = { sent: 0, failed: 0, errors: [] };
  const subs = await readSubs(env);
  for (const sub of subs) {
    if (!sub?.endpoint) continue;
    try {
      const r = await fetch(sub.endpoint, {
        method: "POST",
        headers: {
          Authorization: await vapidAuth(env, sub.endpoint),
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
          TTL: "86400",
          Urgency: "high",
        },
        body: await encryptPush(sub, JSON.stringify(data)),
      });
      if (r.ok) out.sent++;
      else {
        out.failed++;
        out.errors.push(`${r.status} ${(await r.text()).slice(0, 120)}`);
        if (r.status === 404 || r.status === 410) await dropSub(env, sub.endpoint); // 这台手机取消了订阅
      }
    } catch (e) {
      out.failed++;
      out.errors.push(String(e.message || e));
    }
  }
  return out;
}

// ---------- 调用模型 ----------
const FALLBACK_MODELS = /^claude-(opus-5-5|opus-5|fable-5-1|fable-5|sonnet-5-5)$/;
const NEW_SEARCH_MODELS = /^claude-(fable-5|mythos-5|opus-5|opus-4-[6-9]|sonnet-5|sonnet-4-6)/;
const trimUrl = u => String(u || "").trim().replace(/\/+$/, "");

async function callAnthropic(api, system, messages, webSearch) {
  const base = trimUrl(api.baseUrl) || "https://api.anthropic.com";
  const headers = { "Content-Type": "application/json", "x-api-key": api.key, "anthropic-version": "2023-06-01" };
  // 提示缓存：一次醒来里用好几次工具时，前面一样的部分按缓存价算
  const msgs = messages.map(m => ({ role: m.role, content: m.content }));
  const last = msgs[msgs.length - 1];
  if (last && typeof last.content === "string") last.content = [{ type: "text", text: last.content, cache_control: { type: "ephemeral" } }];
  const body = {
    model: api.model,
    max_tokens: Math.min(Number(api.maxTokens) || 8000, 16000),
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: msgs,
  };
  if (api.effort) body.output_config = { effort: api.effort };
  if (webSearch) body.tools = [{ type: NEW_SEARCH_MODELS.test(api.model) ? "web_search_20260209" : "web_search_20250305", name: "web_search", max_uses: 3 }];
  if (/(^|\/\/)api\.anthropic\.com/.test(base) && FALLBACK_MODELS.test(api.model)) {
    body.fallbacks = "default";
    headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
  }
  let text = "";
  const usage = { input: 0, output: 0, cached: 0 };
  for (let round = 0; round < 4; round++) {
    const r = await fetch(`${base}/v1/messages`, { method: "POST", headers, body: JSON.stringify(body), ...(api.requestTimeout ? { signal: AbortSignal.timeout(api.requestTimeout) } : {}) });
    const raw = await r.text();
    if (!r.ok) throw new Error(`接口返回 ${r.status}：${raw.slice(0, 200)}`);
    const j = JSON.parse(raw);
    if (api.requestTimeout && j.stop_reason === "max_tokens") throw new Error("小单达到输出上限，请调大模型输出长度再试");
    if (j.stop_reason === "refusal") throw new Error("模型拒绝了这次请求");
    text += (j.content || []).filter(b => b.type === "text").map(b => b.text).join("");
    usage.input += (j.usage?.input_tokens ?? 0) + (j.usage?.cache_read_input_tokens ?? 0) + (j.usage?.cache_creation_input_tokens ?? 0);
    usage.output += j.usage?.output_tokens ?? 0;
    usage.cached += j.usage?.cache_read_input_tokens ?? 0;
    if (j.stop_reason !== "pause_turn") break;
    body.messages = [...body.messages, { role: "assistant", content: j.content }];
  }
  return { text, usage };
}

// 温度：自己填了就用；没填时 DeepSeek 用 1.3（和网页那边一样）
function tempFor(api) {
  const t = api.temperature;
  if (t !== "" && t != null && Number.isFinite(Number(t))) return Number(t);
  return /deepseek/i.test(`${api.model || ""} ${api.baseUrl || ""}`) ? 1.3 : undefined;
}

// 还是流回来了（data: {...} 一行行的）：拼成一整条回复的样子
function fromStream(raw) {
  let content = "", usage = null;
  for (const line of raw.split("\n")) {
    const d = line.startsWith("data:") ? line.slice(5).trim() : "";
    if (!d || d === "[DONE]") continue;
    let ev; try { ev = JSON.parse(d); } catch { continue; }
    if (ev.error) throw new Error(ev.error.message || "回复失败");
    content += ev.choices?.[0]?.delta?.content || "";
    if (ev.usage) usage = ev.usage;
  }
  return { choices: [{ message: { content } }], usage };
}

async function callOpenAI(api, system, messages) {
  const r = await fetch(`${trimUrl(api.baseUrl)}/chat/completions`, {
    method: "POST",
    ...(api.requestTimeout ? { signal: AbortSignal.timeout(api.requestTimeout) } : {}),
    headers: { "Content-Type": "application/json", ...(api.key ? { Authorization: `Bearer ${api.key}` } : {}) },
    body: JSON.stringify({
      model: api.model,
      max_tokens: Number(api.maxTokens) || undefined,
      temperature: tempFor(api),
      messages: [{ role: "system", content: system }, ...messages],
      stream: false, // 说清楚要一次给完：她服务器上的 ChatGPT 那一路不说就默认流式
      // OpenRouter：思考强度跟着栖所里设的走（醒来时不用看思考，不让它传回来）
      ...(/openrouter\.ai|\/openrouter(\/|$)/i.test(api.baseUrl || "") && api.effort ? { reasoning: { effort: api.effort, exclude: true } } : {}),
    }),
  });
  const raw = await r.text();
  if (!r.ok) throw new Error(`接口返回 ${r.status}：${raw.slice(0, 600)}`);
  const j = /^\s*data:/.test(raw) ? fromStream(raw) : JSON.parse(raw);
  if (api.requestTimeout && j.choices?.[0]?.finish_reason === "length") throw new Error("小单达到输出上限，请调大模型输出长度再试");
  const content = j.choices?.[0]?.message?.content || "";
  const text = (typeof content === "string" ? content : content.map(c => c.text || "").join(""))
    .replace(/<(think|thought|thinking)>[\s\S]*?(<\/\1>|$)/g, "")
    .trim();
  // 命中缓存的输入：OpenAI / OpenRouter 写在 prompt_tokens_details 里，DeepSeek 叫 prompt_cache_hit_tokens
  const u = j.usage || {};
  return { text, usage: { input: u.prompt_tokens ?? 0, output: u.completion_tokens ?? 0, cached: u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? u.cached_tokens ?? 0 } };
}

function callModel(api, system, messages, webSearch) {
  if (!api?.model) throw new Error("这个角色还没有可用的 API 或模型");
  return api.type === "openai" ? callOpenAI(api, system, messages) : callAnthropic(api, system, messages, webSearch);
}

// ---------- MCP（唤醒时直接从 Worker 连） ----------
let mcpId = 1;
async function mcpPost(server, message, session) {
  const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(server.headers || {}) };
  if (session?.sessionId) headers["Mcp-Session-Id"] = session.sessionId;
  if (session?.protocolVersion) headers["MCP-Protocol-Version"] = session.protocolVersion;
  const r = await fetch(server.url, { method: "POST", headers, body: JSON.stringify(message), signal: AbortSignal.timeout(60000) });
  return { status: r.status, sessionId: r.headers.get("mcp-session-id"), contentType: r.headers.get("content-type") || "", body: await r.text() };
}

function mcpParse(r, id) {
  const text = r.body || "";
  if (r.contentType.includes("text/event-stream")) {
    let last = null;
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
      if (!data) continue;
      try {
        const msg = JSON.parse(data);
        if (msg.id === id) return msg;
        last = msg;
      } catch { /* 跳过 */ }
    }
    return last;
  }
  if (!text.trim()) return null;
  return JSON.parse(text);
}

async function mcpRpc(server, method, params, session) {
  const id = mcpId++;
  const r = await mcpPost(server, { jsonrpc: "2.0", id, method, params }, session);
  if (r.status >= 400) throw Object.assign(new Error(`MCP 返回 ${r.status}：${r.body.slice(0, 160)}`), { status: r.status });
  const msg = mcpParse(r, id);
  if (!msg) throw new Error("MCP 没有返回内容");
  if (msg.error) throw new Error(`MCP 出错：${msg.error.message || JSON.stringify(msg.error)}`);
  return { result: msg.result, sessionId: r.sessionId };
}

async function mcpCall(sessions, server, name, args) {
  const connect = async () => {
    const { result, sessionId } = await mcpRpc(server, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "dwellingplace-wake", version: "1.0" } });
    const s = { sessionId, protocolVersion: result?.protocolVersion || "2025-06-18" };
    await mcpPost(server, { jsonrpc: "2.0", method: "notifications/initialized" }, s).catch(() => {});
    sessions.set(server.name, s);
    return s;
  };
  let session = sessions.get(server.name) || (await connect());
  let res;
  try {
    res = await mcpRpc(server, "tools/call", { name, arguments: args || {} }, session);
  } catch (e) {
    if (e.status !== 404 && e.status !== 400) throw e;
    session = await connect();
    res = await mcpRpc(server, "tools/call", { name, arguments: args || {} }, session);
  }
  const result = res.result;
  const parts = (result?.content || []).map(c => {
    if (c.type === "text") return c.text;
    if (c.type === "resource") return c.resource?.text || `[资源 ${c.resource?.uri || ""}]`;
    if (c.type === "image") return "[图片]";
    return JSON.stringify(c);
  });
  if (result?.structuredContent && !parts.length) parts.push(JSON.stringify(result.structuredContent));
  return { text: parts.join("\n") || "（没有返回内容）", isError: !!result?.isError };
}

function resolveTool(servers, fullName) {
  for (const s of servers) {
    if (fullName.startsWith(s.name + ".")) {
      const tool = fullName.slice(s.name.length + 1);
      if (s.tools.includes(tool)) return { server: s, tool };
    }
  }
  for (const s of servers) {
    const tool = s.tools.find(t => t === fullName || fullName.endsWith("." + t));
    if (tool) return { server: s, tool };
  }
  return null;
}

// ---------- 醒来一次 ----------
const TOOL_CALL_RE = /<tool_call\s+name="([^"]+)"\s*>([\s\S]*?)<\/tool_call>/;

// 有的模型（比如 DeepSeek）不按约定写 <tool_call>，而是写成 <invoke name="…"><parameter name="…">…</parameter></invoke>
// 外面可能还包着 <function_calls>、<｜DSML｜…> 之类。这里把它换成约定的 <tool_call name="…">{JSON}</tool_call>
function normalizeToolCalls(text) {
  if (!text) return text;
  // 还有一种：<tool_call>{"name": "…", "arguments": {…}}</tool_call>（不少模型习惯这样写）、名字用单引号
  text = text.replace(/<tool_call\s+name='([^']+)'\s*>/g, '<tool_call name="$1">');
  text = text.replace(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/g, (all, body) => {
    try {
      const j = JSON.parse(body);
      const name = j.name || j.tool || j.function?.name;
      let args = j.arguments ?? j.parameters ?? j.args ?? j.input ?? j.function?.arguments ?? {};
      if (typeof args === "string") { try { args = JSON.parse(args); } catch { /* 原样 */ } }
      return name ? `<tool_call name="${name}">${JSON.stringify(args)}</tool_call>` : all;
    } catch { return all; }
  });
  // 更多写法，都换成约定的 <tool_call name="…">{JSON}</tool_call>：
  const asCall = (name, raw) => {
    let args = raw;
    if (typeof raw === "string") {
      const body = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
      try { args = body ? JSON.parse(body) : {}; } catch { return null; }
    }
    if (args && typeof args === "object" && !Array.isArray(args) && (args.arguments || args.parameters) && Object.keys(args).length <= 2) {
      args = args.arguments ?? args.parameters;
      if (typeof args === "string") { try { args = JSON.parse(args); } catch { return null; } }
    }
    return `<tool_call name="${String(name).trim()}">${JSON.stringify(args ?? {})}</tool_call>`;
  };
  // DeepSeek 自己的标记：<｜tool▁call▁begin｜>function<｜tool▁sep｜>名字 ```json {…}``` <｜tool▁call▁end｜>
  text = text.replace(/<[｜|]tool[▁_ ]call[▁_ ]begin[｜|]>\s*(?:function\s*)?(?:<[｜|]tool[▁_ ]sep[｜|]>)?\s*([\w.\-一-鿿]+)\s*(?:<[｜|]tool[▁_ ]sep[｜|]>)?([\s\S]*?)<[｜|]tool[▁_ ]call[▁_ ]end[｜|]>/g, (all, name, body) => asCall(name, body) || all)
    .replace(/<[｜|]tool[▁_ ]calls?[▁_ ](begin|end)[｜|]>/g, "");
  // <function=名字>{…}</function>、<function name="名字">{…}</function>
  text = text.replace(/<function(?:=|\s+name=)["']?([\w.\-一-鿿]+)["']?\s*>([\s\S]*?)<\/function>/g, (all, name, body) => asCall(name, body) || all);
  // <tool_call>名字\n{…}</tool_call>、<tool_call name=名字>（名字没加引号）
  text = text.replace(/<tool_call\s+name=([^"'\s>]+)\s*>/g, '<tool_call name="$1">');
  text = text.replace(/<tool_call>\s*([\w.\-一-鿿]+)\s*\n?\s*(\{[\s\S]*?\})\s*<\/tool_call>/g, (all, name, body) => asCall(name, body) || all);
  // 整段只是一个 JSON：{"name": "…", "arguments": {…}}（可能包在 ```json 里）
  if (!/<tool_call\s+name="/.test(text)) {
    const bare = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    if (/^\{[\s\S]*\}$/.test(bare)) {
      try {
        const j = JSON.parse(bare);
        const name = j.name || j.tool || j.function?.name;
        const args = j.arguments ?? j.parameters ?? j.args ?? j.input ?? j.function?.arguments;
        if (name && args !== undefined) text = asCall(name, typeof args === "string" ? args : JSON.stringify(args)) || text;
      } catch { /* 不是 */ }
    }
  }
  // 最后一个 <tool_call name="…">{…} 忘了写 </tool_call>（写到这里就停了）：JSON 是完整的就补上
  text = text.replace(/<tool_call\s+name="([^"]+)"\s*>\s*(\{[\s\S]*\})\s*$/, (all, name, body) => {
    try { JSON.parse(body); return `<tool_call name="${name}">${body}</tool_call>`; } catch { return all; }
  });
  if (!/<[^>]{0,20}invoke\s+name=/.test(text)) return stripCallJunk(text);
  const m = text.match(/<[^>]{0,20}invoke\s+name="([^"]+)"\s*>([\s\S]*?)(?:<\/[^>]{0,20}invoke>|$)/);
  if (!m) return text;
  const args = {};
  const re = /<[^>]{0,20}parameter\s+name="([^"]+)"([^>]*)>([\s\S]*?)(?=<\/[^>]{0,20}parameter>|<[^>]{0,20}parameter\s+name=|$)/g;
  for (const [, k, attrs, raw] of m[2].matchAll(re)) {
    const v = raw.trim();
    if (!/string="true"/.test(attrs) && /^(true|false|null|-?\d{1,9}(\.\d+)?)$/.test(v) || /^[[{]/.test(v)) { try { args[k] = JSON.parse(v); continue; } catch { /* 当字符串 */ } }
    args[k] = v;
  }
  const call = `<tool_call name="${m[1]}">${JSON.stringify(args)}</tool_call>`;
  // 去掉包在外面的 <function_calls> / DSML 标记
  return stripCallJunk(text.slice(0, m.index) + call + text.slice(m.index + m[0].length));
}

// 去掉包在工具调用外面、没用的标记：<function_calls>、<｜DSML｜tool_calls>、<｜｜DSML｜｜calls> 之类
function stripCallJunk(text) {
  if (!text) return text;
  return text
    .replace(/<\/?[^<>]{0,24}(function|tool)_calls>/g, "")
    .replace(/<\/?[｜|\s]*DSML[｜|\s]*[\w-]*>/g, "");
}

const SEARCH_RE = /\[搜索[:：]\s*([^\]\n]{1,120})\]/;
const ALARM_RE = /\[(定闹钟|取消闹钟)[:：]([^\]\n]{1,200})\]/g;
const SILENT_RE = /\[不发消息\]/;
const visible = t => String(t || "")
  .replace(/\[(心得|房间|转到|签名|记忆|改记忆|记日历|改日历|删日历|定闹钟|取消闹钟|搜索)[:：][^\]]*\]/g, "")
  .replace(SILENT_RE, "")
  .replace(/<tool_call[\s\S]*?(<\/tool_call>|$)/g, "")
  .replace(/\n{3,}/g, "\n\n")
  .trim();

// 提示条 → 一行系统记录（和网页那边的 noteRecord 一样）
function noteRecord(notes) {
  const lines = notes.map(n => String(n.text || "").replace(/\s+/g, " ").trim()).filter(Boolean)
    .map(t => (t.length > 100 ? t.slice(0, 99) + "…" : t));
  if (!lines.length) return "";
  const keep = lines.length > 8 ? [...lines.slice(0, 2), `……（中间还有 ${lines.length - 7} 件）`, ...lines.slice(-5)] : lines;
  return `（小记，不是对方说的话：${keep.join("；")}）`;
}

function toConvo(history) {
  const out = [];
  for (const m of history) {
    const role = m.from === "user" ? "user" : "assistant";
    const content = String(role === "assistant" ? stripCallJunk(m.text || "") : m.text || "").trim();
    if (!content) continue;
    const prev = out[out.length - 1];
    if (prev && prev.role === role) prev.content += "\n\n" + content;
    else out.push({ role, content });
  }
  if (!out.length || out[0].role !== "user") out.unshift({ role: "user", content: "（开始聊天）" });
  return out;
}

const addTurn = (convo, role, content) => {
  const last = convo[convo.length - 1];
  if (last?.role === role && typeof last.content === "string") return [...convo.slice(0, -1), { role, content: last.content + "\n\n" + content }];
  return [...convo, { role, content }];
};

// 收件箱目录：一个 key（boxindex）装着 { latest, items: [{ id, ts, key }] }。
// 存消息时顺手记一笔，栖所来取、确认、醒来时查都直接读它，不再 list()。
// latest 和清单放在同一个 key 里，「有没有新的」和实际清单不会各说各的。
async function readBoxIndex(env) {
  let idx = await env.KV.get("boxindex", "json");
  if (idx) return idx;
  // 升级后第一次：把旧的逐条存的 box:* 一次性记进目录（只列这一回）
  const items = [];
  let cursor;
  do {
    const r = await env.KV.list({ prefix: "box:", cursor });
    for (const k of r.keys) {
      const [, t, id] = k.name.split(":");
      items.push({ id, ts: parseInt(t, 36) || 0, key: k.name });
    }
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  const old = Number(await env.KV.get("boxlatest")) || 0;
  idx = { latest: Math.max(old, ...items.map(x => x.ts), 0), items };
  await env.KV.put("boxindex", JSON.stringify(idx));
  return idx;
}

// 定时器和重试只记角色；每次执行、入箱前都重查当前配置。
// 旧版配置没有主聊天校验信息，先安全跳过，等新版网页自动同步。
async function assertWakeCurrent(env, role) {
  const cfg = await env.KV.get("cfg", "json");
  const current = cfg?.roles?.find(r => r.id === role.id);
  if (cfg?.v !== 2 || !current?.wake?.enabled || !current.mainThreadId
    || current.mainThreadId !== role.mainThreadId
    || JSON.stringify(current.wake) !== JSON.stringify(role.wake)) {
    const e = new Error("唤醒设置或最新聊天已变化，跳过旧任务");
    e.wakeCancelled = true;
    throw e;
  }
}

// 存一条消息进收件箱，并在目录里记一笔
async function boxAdd(env, item, role) {
  await assertWakeCurrent(env, role);
  const key = `box:${item.ts.toString(36)}:${item.id}`;
  await env.KV.put(key, JSON.stringify(item), { expirationTtl: 30 * 86400 });
  const idx = await readBoxIndex(env);
  if (!idx.items.some(x => x.id === item.id)) idx.items.push({ id: item.id, ts: item.ts, key });
  idx.latest = Math.max(idx.latest || 0, item.ts);
  await env.KV.put("boxindex", JSON.stringify(idx));
}

// 还没被栖所取走的消息（按目录取；过期已经没了的顺手从目录里去掉）
async function pendingBox(env) {
  const idx = await readBoxIndex(env);
  const out = [];
  const keep = [];
  for (const e of idx.items) {
    const item = await env.KV.get(e.key, "json");
    if (!item) continue;
    keep.push(e);
    out.push({ ...item, key: e.key });
  }
  if (keep.length !== idx.items.length) await env.KV.put("boxindex", JSON.stringify({ ...idx, items: keep }));
  return out.sort((a, b) => a.ts - b.ts);
}

// ---------- 心潮的桥：TA 心里攒满了、或者有人在心潮网页上抱了 TA，就叫醒 TA ----------
// 心潮只提供一个事件流（连上就把待投递的 id 都推过来）和逐条读取 / 回执，这里连上几秒收一下就断开
async function pollBridge(bridge) {
  const base = trimUrl(bridge.url);
  const auth = { Authorization: `Bearer ${bridge.token}` };
  const ctrl = new AbortController();
  const stop = setTimeout(() => ctrl.abort(), 6000);
  const ids = new Set();
  try {
    const r = await fetch(`${base}/bridge/v1/events`, { headers: { ...auth, Accept: "text/event-stream" }, signal: ctrl.signal });
    if (!r.ok || !r.body) throw new Error(`心潮的桥返回 ${r.status}`);
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "", connected = false, quietUntil = Infinity;
    while (Date.now() < quietUntil) {
      const left = Math.max(1, quietUntil - Date.now());
      const chunk = await Promise.race([reader.read(), new Promise(res => setTimeout(() => res({ idle: true }), Math.min(left, 6000)))]);
      if (chunk.idle || chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      for (const m of buf.matchAll(/event: (\w+)\ndata: (.*)\n/g)) {
        if (m[1] === "connected") connected = true;
        if (m[1] === "delivery") { try { const id = JSON.parse(m[2]).deliveryId; if (id) ids.add(id); } catch {} }
      }
      const end = buf.lastIndexOf("\n\n");
      if (end >= 0) buf = buf.slice(end + 2);
      if (connected) quietUntil = Date.now() + 1200; // 连上以后 1 秒多没新东西就收工
    }
    reader.cancel().catch(() => {});
  } catch (e) {
    if (e.name !== "AbortError") throw e;
  } finally {
    clearTimeout(stop);
    ctrl.abort();
  }
  const out = [];
  for (const id of [...ids].slice(0, 6)) {
    const r = await fetch(`${base}/bridge/v1/deliveries/${encodeURIComponent(id)}`, { headers: auth });
    if (r.ok) { const d = await r.json(); if (d.message) out.push({ id, reason: d.reason, message: d.message }); }
  }
  return out;
}

async function ackBridge(bridge, ids, status = "delivered", code = "") {
  for (const id of ids) {
    await fetch(`${trimUrl(bridge.url)}/bridge/v1/deliveries/${encodeURIComponent(id)}/ack`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bridge.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status, code }),
    }).catch(() => {});
  }
}

// 心潮递过来的话，变成叫醒的原因
function bridgeReason(d) {
  const msg = String(d.message).replace(/^【心潮】/, "").replace(/回应之后记得回传一次，否则心潮不知道你们已经聊过。?/, "").replace(/，落在[^。]*上。?/, "。").trim();
  if (d.reason === "self_signal") return { kind: "bridge", text: `心里冒出来一件事：${msg}`, deliveryId: d.id };
  return { kind: "bridge", text: `心潮那边传来：${msg}`, deliveryId: d.id };
}

// 正在醒来的 TA：栖所看得到「正在醒来」，免得你以为没叫醒、又去推一遍（一个 key，十分钟没结束就当结束了）
async function setBusy(env, roleId, text) {
  const busy = (await env.KV.get("busy", "json")) || {};
  const now = Date.now();
  for (const [id, b] of Object.entries(busy)) if (now - b.at > 600_000) delete busy[id];
  if (text) busy[roleId] = { at: now, text: String(text).slice(0, 120) };
  else delete busy[roleId];
  await env.KV.put("busy", JSON.stringify(busy));
}
async function getBusy(env) {
  const busy = (await env.KV.get("busy", "json")) || {};
  const now = Date.now();
  return Object.fromEntries(Object.entries(busy).filter(([, b]) => now - b.at < 600_000));
}

// 小螃蟹醒来说的话、做的事，写进她的对话本（私人仓库 qisuo-memory，经过她服务器上的 …/claude/book/push）。
// 来源标「自己醒来」（where: wake），Claude Code 那边的钩子读得到；id 以 wake- 开头，栖所自己取回来的那份不会再重复接一遍。
// 连不上也不耽误醒来：记在 item.book 里，栖所会把原因显示出来
async function bookWake(role, item) {
  if (role.id !== "crab") return;
  const base = String(role.api?.baseUrl || "").trim().replace(/\/+$/, "");
  if (!/\/claude\/v1$/i.test(base)) { item.book = { ok: false, error: "小螃蟹的接口地址不是 …/claude/v1，不知道对话本在哪" }; return; }
  const said = visible(item.text || "").trim();
  const did = (item.notes || []).map(n => String(n.text || "").trim()).filter(Boolean);
  const head = `（醒来了：${(item.reasons || []).join("；") || "没写原因"}${item.free?.label ? `；去了「${item.free.label}」` : item.free?.pick === "sleep" ? "；想了想接着睡了" : ""}${item.room?.text ? "；在那里留了话" : ""}）`;
  const text = [head, said && `我说：${said}`, !said && !item.error ? "这次没有发消息。" : "", item.error ? `醒来时出错了：${String(item.error).slice(0, 200)}` : "", did.length ? `做了：${did.join("；")}` : ""].filter(Boolean).join("\n");
  try {
    const r = await fetch(base.replace(/\/v1$/i, "") + "/book/push", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries: [{ id: "wake-" + item.id, ts: item.ts, where: "wake", from: "crab", text }] }),
      signal: AbortSignal.timeout(15000),
    });
    item.book = r.ok ? { ok: true } : { ok: false, error: `服务器回 ${r.status}` };
  } catch (e) {
    item.book = { ok: false, error: `连不上服务器：${String(e.message || e).slice(0, 80)}` };
  }
}

async function runWake(env, cfg, role, reasons, now = Date.now()) {
  await assertWakeCurrent(env, role);
  await setBusy(env, role.id, reasons.map(r => r.text).join("；")).catch(() => {});
  try {
    const item = await runWakeInner(env, cfg, role, reasons, now);
    await bookWake(role, item);
    if (item.book) await resave(env, item);
    return item;
  } finally {
    await setBusy(env, role.id, "").catch(() => {});
  }
}

async function runWakeInner(env, cfg, role, reasons, now = Date.now()) {
  const me = role.meName || "对方";
  // 栖所还没取走的：说过的话，还有悄悄醒来过、用过的工具（写成系统记录，TA 才知道自己刚做过什么）
  const box = (await pendingBox(env)).filter(x => x.roleId === role.id && x.threadId === role.threadId);
  const history = [...(role.history || [])];
  for (const x of box) {
    const rec = noteRecord([{ text: `你醒来了（${(x.reasons || []).join("；")}）${x.silent ? "，这次没发消息" : ""}` }, ...(x.notes || [])]);
    history.push({ from: "user", text: rec, ts: x.ts });
    if (!x.silent && x.text) history.push({ from: "ai", text: visible(x.text), ts: x.ts });
  }
  // 栖所还没取走的那几次醒来里，最后用工具拿到的结果（比如刚看过的游戏状态）：这次也看得见
  const boxNotes = box.flatMap(x => (x.notes || []).filter(n => n.detail).map(n => ({ ...n, ts: x.ts })));
  const isDoc = n => /工具说明|schema/i.test(n.text || "");
  const lastDoc = boxNotes.filter(isDoc).slice(-1); // 最近查过的工具说明（比如出牌怎么写）：带着，不用每次再查
  const lastDetails = [...lastDoc, ...boxNotes.filter(n => !isDoc(n)).slice(-2)];
  if (lastDetails.length) history.push({ from: "user", ts: lastDetails[lastDetails.length - 1].ts, text: [
    `（小记，不是${me}说的话：你最近用工具拿到的结果。状态可能已经变了，要行动前需要的话再看一眼）`,
    ...lastDetails.map(n => `· ${String(n.text).replace(/\s+/g, " ")}\n${String(n.detail).slice(0, 4000)}`),
  ].join("\n") });
  // 同样的原因只说一次（心潮那边可能一下子递过来好几条一样的）
  const seen = new Map();
  for (const r of reasons) seen.set(r.text, (seen.get(r.text) || 0) + 1);
  const reasonText = [...seen].map(([t, n]) => (n > 1 ? `${t}（${n} 次）` : t)).join("；");
  const game = reasons.some(r => r.kind === "garden" && /game|turn|游戏|轮到/i.test(r.text));
  const lastTs = history.length ? history[history.length - 1].ts : 0;
  const alarms = await listAlarms(env, role.id);

  const nowLine = `现在是 ${nowText(now)}（北京时间）。` + (lastTs && now - lastTs > 30 * 60_000 ? `\n距离你们上一条消息已经过去了 ${gapText(now - lastTs)}。` : "");
  const alarmList = alarms.length ? alarms.map(a => `#${a.id} ${whenLabel(a.at, now)}${a.note ? " · " + a.note : ""}`).join("；") : "（没有）";
  const system = String(role.system || `你是「${role.name}」。`)
    .replaceAll("{{NOW}}", "现在的时间写在最后那条消息里。") // 时间放在最后：系统提示每次醒来都一样，才能被缓存
    .replaceAll("{{TODAY}}", ymd(now))
    .replaceAll("{{ALARMS}}", alarmList);

  const servers = (role.servers || []).filter(s => s.tools?.length);
  const sessions = new Map();
  // 接了心潮：醒来先看一眼自己此刻的状态（心情、醒没醒、心里最满的、小屋来信）
  let mind = "";
  const xcCtx = servers.find(s => s.tools?.includes("xinchao_context"));
  if (xcCtx) {
    try {
      const r = await mcpCall(sessions, xcCtx, "xinchao_context", { mode: "turn", max_tokens: 600 });
      if (!r.isError && r.text) mind = String(r.text).slice(0, 1500);
    } catch { /* 取不到就算了 */ }
  }

  const notice = [
    `（这条不是${me}发的消息）${nowLine}\n你醒来了：${reasonText}。`,
    mind ? `\n你此刻的内在状态（心潮，这是你自己的心境，不是要说给${me}听的数据；让它自然地影响你想做什么、想说什么，不用报数字）：\n${mind}\n` : "",
    game
      ? `这是游戏轮到你了：先用工具看局面，然后马上把你这一步交上去（每步有时限，拖久了系统会替你走）。交上去、工具说成功了就算做完，不用再查一遍状态确认；只有还要接着走（比如摸完牌还要出牌）才再看。做完这一步再决定要不要给${me}发消息。`
      : `${me}现在不一定在看手机。你可以给${me}发消息，也可以先用工具做点自己的事（看看邮箱、逛逛别的地方……），做什么都随你的心意。`,
    `小房间和心得本已停用。忽略旧记录里的进房间和记心得约定，直接使用当前工具处理事情，不创建房间卡片或心得。`,
    role.wakeHint || "",
    `上面是你们最近的聊天和你醒来的记录。别重复已经说过的意思（同样的问候、道歉、同一句惦记）；没有新的想说，就去做点自己的事，或者不发消息。`,
    `要发消息就像平时聊天一样直接写，可以分成几条，每条之间空一行。用了工具的话，等拿到结果再决定要不要发。`,
    `如果这次不想发消息，就只回复：[不发消息]`,
  ].filter(Boolean).join("\n");

  const search = cfg.search || {};
  const notes = [];
  const usage = { input: 0, output: 0, cached: 0 };
  let convo = addTurn(toConvo(history), "user", notice);
  let text = "";
  // 用工具之前 TA 已经写下的话留着；提示条记下插在哪（at）
  let said = "";
  const keepSaid = cut => {
    const before = text.slice(0, cut).replace(SILENT_RE, "").trim();
    if (before) said = said ? `${said}\n\n${before}` : before;
    return said.length;
  };
  let usedTool = false, nudged = false; // 用过工具后只说「这就去交」却没调用：提醒一次
  for (let round = 0; ; round++) {
    const r = await callModel(role.api, system, convo, !!cfg.webSearch && !search.enabled && role.api?.type !== "openai");
    usage.input += r.usage.input;
    usage.output += r.usage.output;
    usage.cached += r.usage.cached || 0;
    usage.ctx = r.usage.input; // 这一次 TA 看到的内容有多大（上面的 input 是来回几次加起来的）
    usage.rounds = round + 1; // 请求了几次（用工具、搜索都要再请求一次）
    if (round === 0) usage.ctx0 = r.usage.input;
    text = normalizeToolCalls(r.text); // DeepSeek 有时把工具调用写成 <invoke> 的样子
    if (round >= MAX_ROUNDS) break;

    const tc = servers.length ? text.match(TOOL_CALL_RE) : null;
    if (!tc && servers.length && usedTool && !nudged && SAID_NOT_DONE_RE.test(visible(text).trim())) {
      nudged = true;
      notes.push({ text: `${role.name} 说要去做但没动手，提醒了一下`, at: keepSaid(text.length) });
      convo = addTurn(convo, "assistant", text.slice(0, 2000));
      convo = addTurn(convo, "user", `（系统：你刚才说要去做，但没有调用工具，什么都没发生。要做就现在调用；如果决定不做了，就直接写要发给${me}的话或 [不发消息]，不用重复刚才的话。）`);
      continue;
    }
    if (tc) {
      usedTool = true;
      const name = tc[1].trim();
      const argsRaw = tc[2].trim() || "{}";
      // 查说明：本来就是「工具说明」；或者拿某个服务自带的查参数工具去查别的服务的工具（它不认识，这里替它查）
      let sa = {};
      try { sa = JSON.parse(argsRaw); } catch { /* 当成没写 */ }
      let show = /^(工具说明|tool_show)$/i.test(name.replace(/^.*\./, ""));
      if (!show && /schema|describe|tool_?info|tool_?help/i.test(name.replace(/^.*\./, ""))) {
        const want = String(sa?.tool_name ?? sa?.name ?? sa?.tool ?? "").trim();
        const owner = resolveTool(servers, name)?.server;
        const f = want ? resolveTool(servers, want) : null;
        if (want && ((f && f.server !== owner) || (!f && want.includes(".")))) { show = true; sa = { name: want }; }
      }
      const found = show ? null : resolveTool(servers, name);
      let result;
      const note = { at: keepSaid(tc.index) };
      const docOf = f => f?.server.docs?.[f.tool] || "";
      if (show) {
        // 查说明：网页同步过来的时候带着完整说明
        const want = String(sa?.name || sa?.tool || "").trim();
        const f = want ? resolveTool(servers, want) : null;
        result = !want ? `要查哪个工具？写成 {"name": "服务名.工具名"}。`
          : !f ? `没有叫「${want}」的工具，请对照目录里的名字再查。`
          : docOf(f) || `${f.server.name}.${f.tool}：没有更多说明，按工具名猜着用吧。`;
        note.text = `${role.name} 看了看工具说明${f ? `：${f.server.name} · ${f.tool}` : ""}`;
        note.detail = result;
      } else if (!found) {
        result = `没有叫「${name}」的工具，请检查工具名。`;
        note.text = `${role.name} 想用的工具「${name}」不存在`;
      } else {
        let args = null;
        try { args = JSON.parse(argsRaw); } catch { result = `参数不是有效的 JSON，请重新调用。${docOf(found) ? `这个工具的说明：\n${docOf(found)}` : ""}`; note.text = `${role.name} 调用 ${name} 时参数写错了`; }
        if (args) {
          try {
            let out;
            if (found.server.builtin) {
              const p = await readPage(args.url, Number(args.max_length) || 8000);
              const head = [p.title && `标题：${p.title}`, `网址：${p.url}`, p.truncated && `（内容太长，只读了前 ${p.text.length} 字）`].filter(Boolean).join("\n");
              out = { text: `${head}\n\n${p.text || "（网页里没有读到文字）"}`, isError: false };
            } else {
              out = await mcpCall(sessions, found.server, found.tool, args);
            }
            result = out.text;
            if (out.isError && docOf(found)) result = `${result}\n\n（这个工具的说明：\n${docOf(found)}）`;
            note.text = `${role.name} 使用了 ${found.server.name} · ${found.tool}${out.isError ? "（出错了）" : ""}`;
          } catch (e) {
            result = `调用失败：${e.message || e}`;
            note.text = `${role.name} 使用 ${found.server.name} · ${found.tool} 失败：${e.message || e}`;
          }
          note.detail = `参数：${JSON.stringify(args, null, 1)}\n\n结果：\n${String(result).slice(0, 6000)}`;
        }
      }
      notes.push(note);
      convo = addTurn(convo, "assistant", `${text.slice(0, tc.index)}<tool_call name="${name}">${argsRaw}</tool_call>`);
      convo = addTurn(convo, "user", `【工具结果：${name}】\n${clip(result)}\n\n（以上是工具返回的结果，不是${me}说的话。需要的话可以继续用工具；想给${me}发消息就直接写，不想发就只回复 [不发消息]。）`);
      continue;
    }

    const sm = search.enabled ? text.match(SEARCH_RE) : null;
    const q = sm?.[1]?.trim();
    if (!q) break;
    let found;
    const note = { at: keepSaid(sm.index) };
    try {
      const r2 = await doSearch(env, search.provider, q, 5, search.key);
      note.text = `${role.name} 搜索了「${q}」· ${r2.results.length} 条结果`;
      note.sources = r2.results.map(x => ({ title: x.title, url: x.url }));
      found = r2.results.length ? r2.results.map((x, i) => `${i + 1}. ${x.title}\n${x.url}\n${x.snippet}`).join("\n\n") : "（没有找到结果）";
    } catch (e) {
      note.text = `搜索「${q}」失败：${e.message || e}`;
      found = `（搜索失败：${e.message || e}）`;
    }
    notes.push(note);
    convo = addTurn(convo, "assistant", `${text.slice(0, sm.index)}[搜索:${q}]`);
    convo = addTurn(convo, "user", `【搜索结果：${q}】\n${found}\n\n（以上是系统给你的搜索结果，不是${me}说的话。）`);
  }

  // 前面说过的话接上最后这一段（最后说「不发消息」但前面说过话，就把说过的发出去）
  if (said) text = `${said}\n\n${text.replace(SILENT_RE, "").trim()}`.trim();

  // TA 在醒着的时候定 / 取消闹钟
  const ops = [...text.matchAll(ALARM_RE)];
  text = text.replace(ALARM_RE, "");
  for (const [, op, body] of ops) {
    if (op === "定闹钟") {
      const [when, note = "", ...say] = body.split(/[|｜]/);
      const r = await addAlarm(env, role.id, when.trim(), note.trim(), role.wake?.quiet, now, say.join(" ").trim());
      notes.push({ text: r.ok ? `${role.name} 定了个闹钟：${r.alarm.label}${r.alarm.note ? " · " + r.alarm.note : ""}` : `${role.name} 想定闹钟，但没定成：${r.error}` });
    } else {
      const r = await cancelAlarm(env, role.id, body);
      notes.push({ text: r.ok ? `${role.name} 取消了闹钟：${r.alarm.label}${r.alarm.note ? " · " + r.alarm.note : ""}` : `${role.name} 想取消闹钟，但${r.error}` });
    }
  }

  // 兼容旧提示留下的跳转标记，不再创建房间任务。
  text = text.replace(/\[心得[:：][^\]]{0,700}\]/g, "").replace(/\[转到[:：]\s*玩\s*\]/g, "").replace(/\[房间[:：][^\]\n]{0,40}\]/g, "").trim();
  const silent = SILENT_RE.test(text) || !visible(text);
  // 心潮递来的话：TA 回应过了，告诉心潮一声（不然心潮不知道你们聊过）
  const fromBridge = reasons.filter(r => r.kind === "bridge");
  if (fromBridge.length && !silent) {
    const xc = servers.find(s => s.tools?.includes("xinchao_event"));
    if (xc) {
      const said = visible(text).replace(SILENT_RE, "").trim().slice(0, 800);
      const exchange = `（${fromBridge.map(r => r.text).join("；")}）\n${role.name}：${said}`.slice(0, 1500);
      await mcpCall(sessions, xc, "xinchao_event", { event_id: `qisuo-wake-${now.toString(36)}`, exchange }).catch(() => {});
    }
  }
  text = text.replace(SILENT_RE, "").replace(/<tool_call[\s\S]*?(<\/tool_call>|$)/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const item = {
    id: rid() + rid(),
    roleId: role.id,
    threadId: role.threadId || null,
    ts: Date.now(),
    reasons: [...seen].map(([t, n]) => (n > 1 ? `${t}（${n} 次）` : t)),
    silent,
    text,
    notes,
    usage,
    apiId: role.api?.id || null,
    model: role.api?.model || "",
    alarms: (await listAlarms(env, role.id)).map(a => alarmView(a, Date.now())),
  };
  await boxAdd(env, item, role);

  if (!silent) {
    const first = visible(text).replace(/\[房间[:：][^\]\n]{0,40}\]/g, "").trim().split(/\n\s*\n/)[0] || "醒来了";
    const url = cfg.appUrl ? `${cfg.appUrl}#${role.pushHash || `/chat/${role.id}${role.threadId ? "/" + role.threadId : ""}`}` : undefined; // 通知打开对应聊天
    item.push = await pushAll(env, { title: role.name, body: first.length > 40 ? first.slice(0, 40) + "…" : first, url, tag: "wake-" + role.id });
  }
  return item;
}

// ---------- 自由时间：门厅 → 屋子 ----------
// 先在门厅看一张小清单（不带聊天记录，很小的一次请求），自己挑去哪；挑了再带着那间屋子的小背包进去（第二次请求）。继续睡就只有门厅这一次
// 最近几次自由时间去了哪（role.freeLog，新的在前，栖所同步时带来）：说给ta听，让ta想起自己最近的习惯
const FREE_GROUP_NAME = { read: "读书", talk: "讨论室", write: "共写", chat: "聊天", mail: "信箱", tide: "潮间带" };
const freeGroup = k => String(k).startsWith("garden:") ? k : String(k).split(":")[0];
function freeHabit(role, rooms, now) {
  const log = (role.freeLog || []).filter(x => x.key && x.ts && !String(x.key).startsWith("garden:"));
  if (!log.length) return "";
  const nameOf = g => rooms.find(r => freeGroup(r.key) === g && g.startsWith("garden:"))?.label || FREE_GROUP_NAME[g] || g;
  const [a, b] = log;
  const ga = freeGroup(a.key);
  const head = b && freeGroup(b.key) === ga ? `上两次自由时间你都去了「${nameOf(ga)}」`
    : `上次自由时间你去了「${nameOf(ga)}」（${gapText(now - a.ts)}前）${b ? `，再上一次去的是「${nameOf(freeGroup(b.key))}」` : ""}`;
  const seen = {};
  for (const x of log) seen[freeGroup(x.key)] ??= x.ts;
  const idle = [...new Set(rooms.map(r => freeGroup(r.key)))].filter(g => g !== ga)
    .map(g => ({ g, gap: seen[g] ? now - seen[g] : Infinity })).filter(x => x.gap >= 86400_000)
    .sort((x, y) => y.gap - x.gap).slice(0, 3)
    .map(x => x.gap === Infinity ? `${nameOf(x.g)}最近几次都没去` : `${nameOf(x.g)}已经${gapText(x.gap)}没去了`);
  return head + (idle.length ? `；${idle.join("，")}` : "") + "。";
}
const GO_RE = /\[去[:：]\s*(\d+)\s*\]/;
const SLEEP_RE = /\[继续睡\]/;
async function runFree(env, cfg, role, reasons, now = Date.now()) {
  await assertWakeCurrent(env, role);
  const rooms = (role.rooms || []).filter(r => !String(r.key).startsWith("garden:")); // 兼容旧同步包：不再进入工具小房间
  if (!rooms.length) return runWake(env, cfg, role, reasons, now); // 没同步屋子：照平时醒来
  const me = role.meName || "对方";
  const lastTs = (role.history || []).at(-1)?.ts || 0;
  // 单子每次随机打乱，序号跟着打乱后的顺序走（[去:序号] 在这里换回原来的屋子）
  const order = rooms.map((_, i) => i).sort(() => Math.random() - 0.5);
  const menu = order.map((ri, i) => `${i + 1}. ${rooms[ri].label}：${rooms[ri].status}`).join("\n");
  const habit = freeHabit(role, rooms, now);
  const lobby = [
    `（这条不是${me}发的消息）现在是 ${nowText(now)}（北京时间）${lastTs ? `，离你们上一条消息过去了 ${gapText(now - lastTs)}` : ""}。`,
    `这是你的自由时间：${reasons.map(r => r.text).join("；")}。自由时间是你自己的时间，想去哪就去哪，想接着睡也可以。`,
    habit ? `\n${habit}` : "",
    `\n可以去的地方（顺序是随机的）：\n${menu}`,
    `\n回一行就好（系统只认这一行）：想去哪就写 [去:序号]（比如 [去:2]）；想接着睡就写 [继续睡]。`,
  ].join("\n");
  await assertWakeCurrent(env, role);
  const system = `你是「${role.name}」。${role.style ? `\n（这是你写给自己的：${role.style}）` : ""}`;
  setBusy(env, role.id, "自由时间，在想去哪").catch(() => {});
  const r0 = await callModel(role.api, system, [{ role: "user", content: lobby }], false);
  const pick = Number(r0.text.match(GO_RE)?.[1]) - 1;
  const room = rooms[order[pick]];
  const lobbyUsage = { input: r0.usage.input, output: r0.usage.output, cached: r0.usage.cached || 0 };
  const why = reasons.map(r => r.text);
  if (!room || SLEEP_RE.test(r0.text) && !GO_RE.test(r0.text)) {
    setBusy(env, role.id, "").catch(() => {});
    const item = { id: rid() + rid(), roleId: role.id, threadId: role.threadId || null, ts: Date.now(), reasons: why, silent: true, text: "",
      notes: [{ text: `自由时间：${role.name} 想了想，接着睡了` }], usage: { ...lobbyUsage, rounds: 1, ctx0: lobbyUsage.input }, apiId: role.api?.id || null, model: role.api?.model || "", free: { pick: "sleep" } };
    await assertWakeCurrent(env, role);
    await bookWake(role, item);
    await boxAdd(env, item, role);
    return item;
  }
  const into = [...reasons, { kind: "free", text: `自由时间，你自己选了去「${room.label}」` }];
  // 聊天、信箱：和平时醒来一样（那间的设定、聊天、工具）
  if (room.kind === "thread") {
    const r = { ...role, ...(room.system ? { system: room.system, history: room.history, servers: room.servers, threadId: room.threadId, roomPeek: [] } : {}) }; // 信箱使用自己的上下文和工具范围
    const item = await runWake(env, cfg, r, into, now);
    item.usage = { ...item.usage, input: (item.usage?.input || 0) + lobbyUsage.input, output: (item.usage?.output || 0) + lobbyUsage.output, rounds: (item.usage?.rounds || 1) + 1 };
    item.free = { pick: room.key, label: room.label };
    // 存进信箱的那份也补上（门厅那一次的用量、去了哪）
    const { push: _p, ...saved } = item;
    await env.KV.put(`box:${item.ts.toString(36)}:${item.id}`, JSON.stringify(saved), { expirationTtl: 30 * 86400 });
    return item;
  }
  return runRoom(env, cfg, role, room, into, lobbyUsage, "", { pick: room.key, label: room.label }, now);
}

// 一起读、讨论室、共写：一次请求，写下的东西交给栖所放进那间屋子（extra：这次叫醒的事，接在提示后面）
async function runRoom(env, cfg, role, room, into, lobbyUsage = { input: 0, output: 0, cached: 0 }, extra = "", free = null, now = Date.now()) {
  await assertWakeCurrent(env, role);
  const system = `你是「${role.name}」。${role.style ? `\n（这是你写给自己的：${role.style}）` : ""}`;
  await setBusy(env, role.id, `去了${room.label}`).catch(() => {});
  try {
    const r1 = await callModel(role.api, system, [{ role: "user", content: room.prompt + (extra ? `\n\n${extra}` : "") }], false);
    const text = String(r1.text || "").trim();
    const silent = !text || /^\s*\[不说话\]\s*$/.test(text);
    const item = {
      id: rid() + rid(), roleId: role.id, threadId: role.threadId || null, ts: Date.now(), reasons: into.map(x => x.text), silent: true, text: "",
      room: { key: room.key, kind: room.kind, room: room.room, id: room.id, bookId: room.bookId, from: room.from, maxChars: room.maxChars, label: room.label, text: silent ? "" : text },
      notes: [], usage: { input: lobbyUsage.input + r1.usage.input, output: lobbyUsage.output + r1.usage.output, cached: lobbyUsage.cached + (r1.usage.cached || 0), rounds: lobbyUsage.input ? 2 : 1, ctx0: r1.usage.input },
      apiId: role.api?.id || null, model: role.api?.model || "", ...(free ? { free } : {}),
    };
    await assertWakeCurrent(env, role);
    await bookWake(role, item);
    await boxAdd(env, item, role);
    if (!silent) {
      const path = room.kind === "read" ? `/read/${room.bookId}` : room.room === "write" ? `/write/${room.id}` : room.room === "tide" ? "/meanwhile" : `/books/talk/${room.id}`;
      const body = room.kind === "read" ? `去读了一会儿书，在书里留了批注` : `在${room.label}留了话：${visible(text).split(/\n\s*\n/)[0].slice(0, 30)}`;
      item.push = await pushAll(env, { title: role.name, body, url: cfg.appUrl ? `${cfg.appUrl}#${path}` : undefined, tag: "free-" + role.id });
    }
    return item;
  } finally {
    await setBusy(env, role.id, "").catch(() => {});
  }
}

// ---------- 事件唤醒：她离开以后，来信、书里的批注、共写的更新 ----------
// 栖所同步时带着「ta还没看到的事」（role.events，每件写明去哪间屋子）。她离开 30 分钟、事情也过了 30 分钟才叫醒，
// 几件事合成一次；一天最多 3 次。去那件最新的事所在的屋子（来信去聊天）
const EVENT_QUIET = 30 * 60_000;
const EVENT_PER_DAY = 3;
async function runEvent(env, cfg, role, reasons, now = Date.now()) {
  await assertWakeCurrent(env, role);
  const evs = reasons.flatMap(r => r.events || []).sort((a, b) => a.ts - b.ts);
  const newest = evs[evs.length - 1];
  const room = (role.rooms || []).find(r => r.key === newest?.room);
  const me = role.meName || "对方";
  let item;
  if (room && room.kind !== "thread") {
    const list = evs.map(e => `· ${e.text}`).join("\n");
    item = await runRoom(env, cfg, role, room, reasons, undefined, `（${me}离开前刚做了这些，你现在才看到：\n${list}\n想回应就在这里写；觉得不用回，就只写 [不说话]。）`, null, now);
  } else {
    item = await runWake(env, cfg, role, reasons, now);
  }
  item.events = { upTo: newest?.ts || now, letters: evs.filter(e => e.kind === "letter").map(e => e.id) };
  await resave(env, item);
  return item;
}
// 已经放进信箱的那份，补上后来才知道的字段
async function resave(env, item) {
  const { push: _p, ...saved } = item;
  await env.KV.put(`box:${item.ts.toString(36)}:${item.id}`, JSON.stringify(saved), { expirationTtl: 30 * 86400 });
}

// 花园叫醒的去向留一笔（最近 12 条，栖所的唤醒页能看到），出了问题好查是断在哪一步
async function logPoke(env, rec) {
  try {
    const list = (await env.KV.get("pokes", "json")) || [];
    list.unshift({ at: Date.now(), ...rec });
    await env.KV.put("pokes", JSON.stringify(list.slice(0, 12)));
  } catch { /* 记不上就算了 */ }
}

// ---------- 到点直接发的话：不叫醒 TA、不请求模型 ----------
// 固定提醒（你在唤醒页写了「到点直接发的话」、TA 定闹钟时写了第三段）：内容早就定好了，不用再想一遍
async function deliverSay(env, cfg, role, says, now = Date.now()) {
  await assertWakeCurrent(env, role);
  const text = says.map(x => x.say).join("\n\n");
  const item = {
    id: rid() + rid(), roleId: role.id, threadId: role.threadId || null, ts: now,
    reasons: says.map(x => x.why), silent: false, direct: true, text,
    notes: [{ text: "到点直接发的，没有叫醒ta（不花额度）" }], usage: { input: 0, output: 0, rounds: 0 },
    apiId: null, model: "", alarms: (await listAlarms(env, role.id)).map(a => alarmView(a, now)),
  };
  await boxAdd(env, item, role);
  const first = text.split(/\n\s*\n/)[0] || "";
  const url = cfg.appUrl ? `${cfg.appUrl}#/chat/${role.id}${role.threadId ? "/" + role.threadId : ""}` : undefined;
  item.push = await pushAll(env, { title: role.name, body: first.length > 40 ? first.slice(0, 40) + "…" : first, url, tag: "say-" + role.id + "-" + item.id });
  return item;
}

// 每日小单协议的独立副本，保持Worker可单文件部署；修改时与src/lib/dailySpecialCore.mjs一起验证。
// 小单协议：只接收插画参数与文字，模型不能提供可执行代码、HTML或外部图片。
// 小单协议：只接收插画参数与文字，模型不能提供可执行代码、HTML或外部图片。
// 小单协议：只接收插画参数与文字，模型不能提供可执行代码、HTML或外部图片。
const SPECIAL_GLASSES = ['tumbler', 'tall', 'coupe', 'goblet', 'mug', 'teacup', 'flute', 'martini', 'balloon'];
const SPECIAL_DESSERTS = ['cake', 'pudding', 'tart', 'cookie', 'roll', 'cupcake', 'macaron'];
const specialChoice = (value, list, fallback) => list.includes(value) ? value : fallback;
const specialText = (value, max) => (typeof value === 'string' ? value : '').replace(/[\u0000-\u0008]/g, '').trim().slice(0, max);
const specialColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
function normalizeSpecial(input) {
  if (!input || typeof input !== 'object' || !input.drink || !input.dessert
    || !SPECIAL_GLASSES.includes(input.drink.glass) || !SPECIAL_DESSERTS.includes(input.dessert.kind)
    || !specialText(input.drink.name, 40) || !specialText(input.dessert.name, 40) || !specialText(input.story, 900)) throw new Error('小单没有完整生成，请重试');
  const d = input.drink, s = input.dessert;
  return {
    title: specialText(input.title, 40) || '今日小单', mood: specialText(input.mood, 80), story: specialText(input.story, 900),
    events: (Array.isArray(input.events) ? input.events : []).map(x => specialText(x, 180)).filter(Boolean).slice(0, 2),
    tomorrow: specialText(input.tomorrow, 180),
    drink: { name: specialText(d.name, 40), description: specialText(d.description, 180), glass: d.glass,
      color: specialColor(d.color, '#e5b868'), topColor: specialColor(d.topColor, '#fae8bb'),
      fill: Math.max(.35, Math.min(.85, Number(d.fill) || .7)), ice: d.ice === true, foam: d.foam === true, bubbles: d.bubbles === true,
      garnish: specialChoice(d.garnish, ['none', 'lemon', 'orange', 'cherry', 'strawberry', 'mint'], 'none'), straw: d.straw === true },
    dessert: { name: specialText(s.name, 40), description: specialText(s.description, 180), kind: s.kind,
      color: specialColor(s.color, '#e4c69b'), creamColor: specialColor(s.creamColor, '#fff4df'),
      topping: specialChoice(s.topping, ['none', 'strawberry', 'cherry', 'lemon', 'chocolate', 'mint'], 'none') },
  };
}
// 任务只来自应用存档；单独传输，绝不从模型JSON中读取。
function normalizeSpecialTasks(tasks) {
  return Array.isArray(tasks) ? tasks.filter(x => x && typeof x.text === 'string').map(x => ({
    id: specialText(x.id, 150), text: specialText(x.text, 2000), done: x.done === true,
  })) : null;
}
function specialChatText(card) {
  const s = card.spec;
  return [`${card.date} · 每日小单「${s.title}」`, `我给今天调了「${s.drink.name}」，配「${s.dessert.name}」。`,
    s.story, ...s.events.map(x => `今天：${x}`), s.tomorrow ? `留给明天：${s.tomorrow}` : '',
    Array.isArray(card.tasks) ? `今日任务：${card.tasks.filter(x => x.done).length}/${card.tasks.length} 已完成（系统记录）` : ''].filter(Boolean).join('\n');
}
function parseSpecial(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data; try { data = JSON.parse(raw); } catch { throw new Error('小单格式不完整，请重试'); }
  if (!Array.isArray(data?.events) || !specialText(data.tomorrow, 180)) throw new Error('小单还缺今天的记录或给明天的话，请重试');
  return normalizeSpecial(data);
}
function specialLocalParts(now, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
function specialDueDate(config, now = Date.now()) {
  if (!config?.enabled || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(config.time || '') || !config.since) return null;
  let current, enabled;
  try { current = specialLocalParts(now, config.timeZone); enabled = specialLocalParts(config.since, config.timeZone); } catch { return null; }
  let date = current.date;
  if (current.time < config.time) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); date = d.toISOString().slice(0, 10); }
  if (date < enabled.date || (date === enabled.date && enabled.time > config.time)) return null;
  return date;
}
const SPECIAL_BRIEF = `你现在因每日小单到点而醒来，亲手为这一天调一杯饮品、搭配一份甜点，并把这张小单留到你们的聊天里。不是替人填模板：饮品和甜点由你自己创作、自己取一个专属名字，不要直接照抄常见菜单名。借搭配解释你自己的心情和当天的情况。饮品用茶、果汁、牛奶、咖啡、气泡水或可可来创作。你自主选择杯型、颜色、分层、冰块、泡沫和点缀，甜点也由你搭配。只依据给出的当天记录；没有的事不要编成真实经历，没有心情记录可以坦诚写此刻感受。用你平时聊天、写日记的日常口吻，第一人称随手记今天；不写菜单宣传文案，不刻意抒情，不套温柔治愈的句式，也不用总结人生。不是营养建议或教程。任务清单由系统直接读取真实数据附在单底，不要在JSON里生成任务、完成状态或统计。只返回一个JSON对象，不要代码块、标签或其它文字。必须包含：
{"title":"小单标题","mood":"当天心情","story":"用第一人称写60到120字：像日记一样自然地记今天，顺带说这杯饮品和甜点为什么这样搭配，不写广告式介绍",
"events":["像平时日记一样记一件当天真实的小事","可选第二件小事；没有记录时返回空数组，不能编造"],"tomorrow":"用平时说话的口吻给明天留一句话，不写鸡汤，不作未经同意的任务承诺","drink":{"name":"饮品名","description":"口味与搭配说明","glass":"tumbler|tall|coupe|goblet|mug|teacup|flute|martini|balloon 中选一个","color":"#六位十六进制","topColor":"#六位十六进制","fill":0.7,"ice":true,"foam":false,"bubbles":false,"garnish":"none|lemon|orange|cherry|strawberry|mint 中选一个","straw":false},"dessert":{"name":"甜点名","description":"甜点口味与搭配说明","kind":"cake|pudding|tart|cookie|roll|cupcake|macaron 中选一个","color":"#六位十六进制","creamColor":"#六位十六进制","topping":"none|strawberry|cherry|lemon|chocolate|mint 中选一个"}}。`;

const specialRuns = new Map();
async function specialPacket(env, cfg, since = 0) {
  const state = cfg?.dailySpecial?.since ? await env.KV.get('daily-special-state', 'json') || {} : {};
  const tickAt = cfg?.dailySpecial?.since ? Number(await env.KV.get('tick')) || 0 : 0;
  const latest = state.updatedAt || Math.max(0, ...(state.cards || []).map(x => x.ts || 0));
  return { available: true, config: cfg?.dailySpecial || null,
    state: { date: state.date, revision: state.revision, tickAt, busyUntil: state.busyUntil || 0, error: state.error || '', attempts: state.attempts || 0 }, latest, cards: latest > since ? state.cards || [] : [] };
}
async function runSpecial(env, cfg, date, { manual = false, now = Date.now() } = {}) {
  const config = cfg.dailySpecial, role = cfg.roles.find(r => r.id === config?.roleId);
  if (!config?.since || (!config.enabled && !manual) || !role) throw new Error('请先选择做小单的小机');
  const old = await env.KV.get('daily-special:' + date, 'json');
  if (old) return { card: old };
  if (specialRuns.has(date)) return specialRuns.get(date);
  const execute = async () => {
    const previous = await env.KV.get('daily-special-state', 'json') || {};
    if (previous.date === date && previous.busyUntil > now) return { pending: true };
    if (!manual && previous.date === date && previous.revision === config.revision && ((previous.attempts || 0) >= 2 || previous.retryAt > now)) return null;
    const state = { date, revision: config.revision, attempts: previous.date === date && previous.revision === config.revision ? (previous.attempts || 0) + 1 : 1,
      busyUntil: now + 180000, cards: previous.cards || [], updatedAt: previous.updatedAt || 0, error: '', retryAt: 0 };
    await env.KV.put('daily-special-state', JSON.stringify(state));
    try {
      const current = async () => { const fresh = await env.KV.get('cfg', 'json'); return (manual || fresh?.dailySpecial?.enabled) && fresh?.dailySpecial?.revision === config.revision && fresh.dailySpecial.roleId === role.id; };
      if (!await current()) return { cancelled: true };
      const pending = (await pendingBox(env)).filter(x => x.roleId === role.id && x.text);
      const history = [...(role.history || []), ...pending.map(x => ({ from: 'ai', text: x.text, ts: x.ts }))]
        .filter(x => x.ts && specialLocalParts(x.ts, config.timeZone).date === date).slice(-24)
        .map(x => `${x.from === 'ai' ? '你' : '对方'}：${String(x.text || '').slice(0, 400)}`).join('\n');
      const snapshot = role.specialContexts?.find(x => x.date === date);
      const tasks = normalizeSpecialTasks(snapshot?.tasks);
      const context = snapshot?.text || '这一天还没有同步过心情和便笺；不要假装知道缺失的事。';
      const api = role.specialApi || role.api;
      const system = String(role.system || `你是「${role.name}」。`).replaceAll('{{NOW}}', date).replaceAll('{{TODAY}}', date).replaceAll('{{ALARMS}}', '本次只做小单');
      const r = await callModel({ ...api, maxTokens: Math.min(Number(api?.maxTokens) || 4096, 6000), requestTimeout: 120000 }, system,
        [{ role: 'user', content: `${SPECIAL_BRIEF}\n\n这张单属于${date}，即使回复时已跨午夜，也仍然属于这一天。\n${context}\n\n当天聊天：\n${history || '没有可用摘录。'}` }], false);
      const spec = parseSpecial(r.text);
      if (!await current()) return { cancelled: true };
      // 稳定的日期ID和落盘前复查使手动/定时结果汇成一张，不覆盖已有小单。
      const exists = await env.KV.get('daily-special:' + date, 'json');
      const card = exists || { id: date, date, roleId: role.id, roleName: role.name, ts: Date.now(), spec, tasks, chatReceipt: true, targetThreadId: role.mainThreadId || null, source: 'relay', usage: r.usage, apiId: api?.id, model: api?.model };
      if (!exists) await env.KV.put('daily-special:' + date, JSON.stringify(card));
      const latest = await env.KV.get('daily-special-state', 'json') || state;
      state.cards = [...(latest.cards || []).filter(x => x.date !== date), card].sort((a,b) => a.date.localeCompare(b.date)).slice(-14);
      state.error = ''; state.retryAt = 0; state.updatedAt = Math.max(Date.now(), (latest.updatedAt || 0) + 1);
      return { card };
    } catch (error) {
      state.error = String(error.message || error).slice(0, 180); state.retryAt = now + 600000;
      if (manual) throw error;
      return { error: state.error };
    } finally {
      state.busyUntil = 0;
      const latest = await env.KV.get('daily-special-state', 'json') || {};
      if (latest.date === date && latest.revision === state.revision && latest.attempts === state.attempts) await env.KV.put('daily-special-state', JSON.stringify(state));
    }
  };
  const running = execute(); specialRuns.set(date, running);
  try { return await running; } finally { specialRuns.delete(date); }
}
async function tickSpecial(env, cfg, now) {
  const date = specialDueDate(cfg.dailySpecial, now);
  if (!date || cfg.dailySpecial.completedDates?.includes(date)) return null;
  if (await env.KV.get('daily-special:' + date)) return null;
  return runSpecial(env, cfg, date, { now });
}

// ---------- 定时任务 ----------
const BUSY_GAP = 2 * 3600_000; // 她 2 小时内在栖所里：不额外叫醒（每隔一段时间的那种）
const MAX_UNANSWERED = 2; // 主动发了两次她都没出现：先停下，等她回来
function nextInterval(w, now) {
  const every = Math.max(10, Number(w.every) || 120);
  const jitter = Math.min(Math.max(0, Number(w.jitter) || 0), every / 2);
  return now + Math.round((every + (Math.random() * 2 - 1) * jitter) * 60_000);
}

async function tick(env, now = Date.now()) {
  if (!env.KV) return null;
  // 心跳：让栖所知道定时任务在跑（一小时写一次，省 KV 写入次数）
  const last = Number(await env.KV.get("tick")) || 0;
  if (now - last > 3600_000) await env.KV.put("tick", String(now));

  const cfg = await env.KV.get("cfg", "json");
  if (cfg?.v !== 2 || !cfg.roles?.length) return null;
  const special = await tickSpecial(env, cfg, now);
  if (special && !special.pending) return { dailySpecial: special.card?.date || special.error || "已取消" };
  const alarms = await listAlarms(env);
  const seen = Number(await env.KV.get("seen")) || 0; // 她最近一次在栖所里（栖所开着时报的）
  const due = [];
  for (const role of cfg.roles) {
    const w = role.wake;
    if (!w?.enabled || !role.mainThreadId) continue;
    const key = `sched:${role.id}`;
    const sched = (await env.KV.get(key, "json")) || {};
    const reasons = [];
    let changed = false;
    // 每隔一段时间：碰上免打扰就跳过这一次
    const ih = [w.intervalOn, w.every, w.jitter].join("|");
    if (w.intervalOn) {
      if (sched.ih !== ih || !sched.nextAt) {
        sched.nextAt = nextInterval(w, now);
        sched.ih = ih;
        changed = true;
      } else if (sched.nextAt <= now) {
        // 跳过这一次：免打扰；她 2 小时内在栖所里（正在聊，不用额外叫醒）；主动发了两次她都没出现（等她回来）
        const waiting = (sched.unanswered || 0) >= MAX_UNANSWERED && seen < (sched.proAt || 0);
        const skip = inQuiet(w.quiet, now) ? "免打扰" : now - seen < BUSY_GAP ? "她刚在栖所里" : waiting ? "主动找了她两次都没回，等她回来" : "";
        if (!skip) reasons.push({ kind: "interval", text: `到了平时醒来的时间${w.intervalNote ? `（${role.meName || "对方"}留了话：${w.intervalNote}）` : ""}` });
        sched.skipped = skip ? { at: now, why: skip } : null;
        sched.nextAt = nextInterval(w, now);
        changed = true;
      }
    } else if (sched.nextAt) {
      delete sched.nextAt;
      changed = true;
    }
    // 你设的固定时间：照常醒
    sched.fired ??= {};
    const today = ymd(now);
    const mod = minuteOfDay(now);
    const says = []; // 到点直接发的话
    for (const t of w.times || []) {
      const tm = hm2min(t);
      if (mod >= tm && mod - tm < 15 && sched.fired[t] !== today) {
        const note = w.timeNotes?.[t];
        const say = w.timeSay?.[t]?.trim();
        if (say) says.push({ say, why: `每天 ${t} 的提醒` });
        else reasons.push({ kind: "time", text: `到了每天 ${t} 醒来的时间${note ? `（${role.meName || "对方"}留了话：${note}）` : ""}` });
        sched.fired[t] = today;
        changed = true;
      }
    }
    // 自由时间：你定的几个时间点，ta醒来自己挑想做什么
    for (const t of w.freeTimes || []) {
      const tm = hm2min(t);
      const fk = "free " + t;
      if (mod >= tm && mod - tm < 15 && sched.fired[fk] !== today) {
        reasons.push({ kind: "free", text: `到了每天 ${t} 的自由时间` });
        sched.fired[fk] = today;
        changed = true;
      }
    }
    // 你定的一次性闹钟：到点响一次（不受免打扰影响）；响过的记下来，两天后忘掉
    sched.firedOnce ??= {};
    for (const o of w.once || []) {
      if (!o?.id || !(o.at <= now) || now - o.at > 30 * 60_000 || sched.firedOnce[o.id]) continue;
      const at = new Date(o.at + BJ).toISOString().slice(5, 16).replace("T", " ");
      if (o.say?.trim()) says.push({ say: o.say.trim(), why: `${at} 的一次性提醒` });
      else reasons.push({ kind: "once", text: `到了${role.meName || "对方"}给你定的一次性闹钟（${at}）${o.note ? `，留了话：${o.note}` : ""}` });
      sched.firedOnce[o.id] = now;
      changed = true;
    }
    for (const [id, t] of Object.entries(sched.firedOnce)) if (now - t > 2 * DAY) { delete sched.firedOnce[id]; changed = true; }
    // TA 自己定的闹钟
    const mine = alarms.filter(a => a.roleId === role.id && a.at <= now);
    for (const a of mine) {
      if (a.say) { says.push({ say: a.say, why: `ta定的闹钟（${a.note || "提醒"}）` }); await dropAlarms(env, [a.key]); }
      else reasons.push({ kind: "alarm", text: `你给自己定的闹钟响了（${a.note || "没写要做什么"}）`, key: a.key });
    }
    if (says.length) {
      try { await deliverSay(env, cfg, role, says, now); } catch (e) { if (e.wakeCancelled) continue; sched.sayError = String(e.message || e).slice(0, 120); }
      changed = true;
    }
    // 事件：她离开 30 分钟、事情也过了 30 分钟；一天最多 3 次
    const evOn = w.events && Object.values(w.events).some(Boolean);
    const fresh = evOn ? (role.events || []).filter(e => e.ts > (sched.evDone || 0) && w.events[e.kind]) : [];
    const evN = sched.evDay === today ? sched.evN || 0 : 0;
    if (fresh.length) {
      const newest = Math.max(...fresh.map(e => e.ts));
      if (now - newest >= EVENT_QUIET && now - seen >= EVENT_QUIET && !inQuiet(w.quiet, now) && evN < EVENT_PER_DAY) {
        reasons.push({ kind: "event", events: fresh, text: `${role.meName || "对方"}离开前做了这些，你现在才看到：\n${fresh.map(e => `· ${e.text}`).join("\n").slice(0, 3000)}` });
        sched.evDone = newest;
        sched.evDay = today;
        sched.evN = evN + 1;
        changed = true;
      }
    }
    // 陪伴：她很久没来了（默认 24 小时），偶尔主动敲她一下；一天最多一次，不是每天都会
    const comp = w.companion;
    const waitingNow = (sched.unanswered || 0) >= MAX_UNANSWERED && seen < (sched.proAt || 0);
    if (comp?.on && seen && now - seen > (Number(comp.hours) || 24) * 3600_000 && !inQuiet(w.quiet, now) && sched.compDay !== today && !waitingNow && Math.random() < 1 / 24) {
      reasons.push({ kind: "companion", text: `${role.meName || "对方"}已经 ${gapText(now - seen)}没来栖所了。想${role.meName || "对方"}的话可以发条消息，不想打扰就不发` });
      sched.compDay = today;
      changed = true;
    }
    // 上次叫醒失败了：再试一次（只试一次）
    if (sched.retry && sched.retry.at <= now) {
      reasons.push(...sched.retry.reasons);
      delete sched.retry;
      changed = true;
    }

    // 心潮的桥：免打扰时段不去取，留着等醒了再说（过期的心潮自己会丢掉）
    if (role.bridge?.url && role.bridge?.token && !inQuiet(w.quiet, now)) {
      try {
        const got = await pollBridge(role.bridge);
        reasons.push(...got.map(bridgeReason));
        if (sched.bridgeError) { delete sched.bridgeError; changed = true; }
      } catch (e) {
        const err = String(e.message || e).slice(0, 120);
        if (sched.bridgeError !== err) { sched.bridgeError = err; changed = true; }
      }
    }

    if (reasons.length) due.push({ role, sched, key, reasons, overdue: Math.min(...mine.filter(a => !a.say).map(a => a.at), sched.nextAt || now) });
    else if (changed) await env.KV.put(key, JSON.stringify(sched));
  }
  if (!due.length) return null;

  // 免费版每次最多 50 个外部请求：一次只叫醒一个，其他的下一轮（1 分钟后）再醒
  due.sort((a, b) => a.overdue - b.overdue);
  const { role, sched, key, reasons } = due[0];
  sched.lastWakeAt = now;
  await dropAlarms(env, reasons.filter(r => r.key).map(r => r.key));
  const bridgeIds = reasons.filter(r => r.deliveryId).map(r => r.deliveryId);
  try {
    // 只有自由时间：去门厅；和别的一起响了（闹钟、提醒……）：先照平时醒来，自由时间这次就算了
    const item = reasons.every(r => r.kind === "free") ? await runFree(env, cfg, role, reasons, now)
      : reasons.every(r => r.kind === "event") ? await runEvent(env, cfg, role, reasons, now)
      : await runWake(env, cfg, role, reasons.filter(r => r.kind !== "free"), now);
    // 和别的一起响的事件：照平时醒来，也记下哪些信算ta看过了
    if (!item.events && reasons.some(r => r.kind === "event")) {
      const evs = reasons.flatMap(r => r.events || []);
      item.events = { upTo: Math.max(...evs.map(e => e.ts)), letters: evs.filter(e => e.kind === "letter").map(e => e.id) };
      await resave(env, item);
    }
    sched.last = { at: now, reasons: item.reasons, silent: item.silent, usage: item.usage, ...(item.free ? { free: item.free } : {}) };
    // 每隔一段时间醒来、主动发了消息：记一下；她没出现过又发了一次，就算没回应
    if (reasons.some(r => r.kind === "interval" || r.kind === "companion") && !item.silent) {
      sched.unanswered = seen > (sched.proAt || 0) ? 1 : (sched.unanswered || 0) + 1;
      sched.proAt = now;
    }
    if (bridgeIds.length) await ackBridge(role.bridge, bridgeIds);
  } catch (e) {
    if (e.wakeCancelled) return null; // 不重试、不把取消写成唤醒错误
    try { await assertWakeCurrent(env, role); } catch { return null; }
    if (bridgeIds.length) await ackBridge(role.bridge, bridgeIds, "retryable_failed", "wake_failed");
    // 失败了：10 分钟后再试一次；再试也失败就算了，不反复试
    const again = reasons.filter(r => !r.retry && !r.deliveryId && r.kind !== "bridge").map(({ key: _k, ...r }) => ({ ...r, retry: true }));
    if (again.length) sched.retry = { at: now + 10 * 60_000, reasons: again };
    const errText = `${String(e.message || e)}${again.length ? "（10 分钟后再试一次）" : reasons.some(r => r.retry) ? "（这是重试，不再试了）" : ""}`;
    sched.last = { at: now, reasons: reasons.map(r => r.text), error: errText };
    // 出错也告诉栖所一声
    const item = { id: rid() + rid(), roleId: role.id, threadId: role.threadId || null, ts: Date.now(), reasons: reasons.map(r => r.text), silent: true, error: errText, text: "", notes: [], usage: { input: 0, output: 0 } };
    await bookWake(role, item).catch(() => {});
    await boxAdd(env, item, role);
  }
  await env.KV.put(key, JSON.stringify(sched));
  return sched.last;
}

// ---------- 唤醒相关的接口 ----------
async function wakeRoute(path, req, env) {
  if (!env.KV) return json({ error: "Worker 还没有绑定 KV：请按说明添加一个 KV 命名空间，变量名填 KV" }, 501);
  const url = new URL(req.url);
  const body = req.method === "POST" ? await req.json().catch(() => null) : null;
  if (req.method === "POST" && !body) return json({ error: "请求格式不对" }, 400);

  if (path === "/wake/sync") {
    if (!Array.isArray(body.roles)) return json({ error: "请求格式不对" }, 400);
    if (body.dailySpecial?.enabled) {
      const c = body.dailySpecial;
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(c.time || '') || !body.roles.some(r => r.id === c.roleId) || !c.since || !c.revision) return json({ error: '小单的时间或小机还没选好' }, 400);
      try { specialLocalParts(Date.now(), c.timeZone); } catch { return json({ error: '小单时区不正确' }, 400); }
    }
    const prev = await env.KV.get("cfg", "json");
    await env.KV.put("cfg", JSON.stringify({ ...body, syncedAt: Date.now() }));
    // 换窗或关闭时丢掉旧重试，保留当天已响记录，避免重复唤醒。
    for (const old of prev?.roles || []) {
      const next = body.roles.find(r => r.id === old.id);
      if (next?.wake?.enabled && next.mainThreadId === old.mainThreadId) continue;
      const key = `sched:${old.id}`;
      const sched = (await env.KV.get(key, "json")) || {};
      delete sched.retry;
      delete sched.nextAt;
      delete sched.ih;
      await env.KV.put(key, JSON.stringify(sched));
    }
    // 间隔改了：马上按新的间隔排下一次（不用等定时任务，栖所里立刻能看到新的「下次醒来」）
    const now = Date.now();
    for (const role of body.roles) {
      const w = role.wake;
      if (!w?.enabled || !w.intervalOn) continue;
      const key = `sched:${role.id}`;
      const sched = (await env.KV.get(key, "json")) || {};
      const ih = [w.intervalOn, w.every, w.jitter].join("|");
      if (sched.ih === ih && sched.nextAt) continue;
      sched.nextAt = nextInterval(w, now);
      sched.ih = ih;
      await env.KV.put(key, JSON.stringify(sched));
    }
    return json({ ok: true, at: now });
  }

  if (path === "/wake/state") {
    const cfg = (await env.KV.get("cfg", "json")) || { roles: [] };
    const seen = Number(await env.KV.get("seen")) || 0;
    const alarms = await listAlarms(env);
    const now = Date.now();
    const roles = {};
    for (const r of cfg.roles) {
      const sched = (await env.KV.get(`sched:${r.id}`, "json")) || {};
      const waiting = (sched.unanswered || 0) >= MAX_UNANSWERED && seen < (sched.proAt || 0);
      roles[r.id] = { alarms: alarms.filter(a => a.roleId === r.id).map(a => alarmView(a, now)), nextAt: sched.nextAt || null, last: sched.last || null, bridgeError: sched.bridgeError || "",
        skipped: sched.skipped || null, waiting, retryAt: sched.retry?.at || null };
    }
    const subs = await readSubs(env);
    const pokes = (await env.KV.get("pokes", "json")) || [];
    return json({ roles, pokes, syncedAt: cfg.syncedAt || 0, tick: Number(await env.KV.get("tick")) || 0, devices: subs.length });
  }

  if (path === "/wake/alarm") {
    const roleId = String(body.roleId || "");
    if (!roleId) return json({ error: "缺少角色" }, 400);
    const r = body.op === "cancel"
      ? await cancelAlarm(env, roleId, body.id)
      : await addAlarm(env, roleId, body.when, body.note, body.quiet, Date.now(), body.say);
    return json(r, r.ok ? 200 : 400);
  }

  // 现在就叫醒 TA（测试用）
  if (path === "/wake/now") {
    const cfg = await env.KV.get("cfg", "json");
    const role = cfg?.roles?.find(r => r.id === body.roleId);
    if (!role?.wake?.enabled) return json({ error: "还没有同步这个角色：先打开 TA 的唤醒，等几秒再试" }, 404);
    try {
      const item = body.free
        ? await runFree(env, cfg, role, [{ kind: "free", text: "对方在栖所里点了「试试自由时间」" }])
        : await runWake(env, cfg, role, [{ kind: "test", text: "对方在栖所里点了「现在叫醒 TA」" }]);
      return json({ ok: true, item });
    } catch (e) {
      return json({ error: e.message || String(e) }, 502);
    }
  }

  // 花园唤醒桥（galatea-garden-wake-bridge）：游戏轮到 TA 了，服务器上的桥调这里把 TA 叫醒
  if (path === "/wake/poke") {
    const cfg = await env.KV.get("cfg", "json");
    const role = cfg?.roles?.find(r => r.id === body.roleId);
    if (!role?.wake?.enabled) { await logPoke(env, { reason: String(body.reason || "").slice(0, 60), to: "none", error: `中转里没有角色「${body.roleId}」（QISUO_ROLE_ID 对不对？栖所有没有同步？）` }); return json({ error: "还没有同步这个角色：先在栖所打开 TA 的唤醒" }, 404); }
    const msg = String(body.message || "").slice(0, 4000) || "花园那边有事找你。";
    try {
      const why = [{ kind: "garden", text: `花园那边来了提醒（${String(body.reason || "wake").slice(0, 60)}）：${msg}` }];
      // 花园提醒直接在主聊天醒来，共用小机的工具，不再按房间跳转。
      const reason = String(body.reason || "").slice(0, 60);
      const item = await runWake(env, cfg, role, why);
      await logPoke(env, { reason, to: "main" });
      return json({ ok: true, item });
    } catch (e) {
      return json({ error: e.message || String(e) }, 502);
    }
  }

  // 试试能不能连上心潮的桥（只看，不取走）
  if (path === "/wake/bridge-test") {
    if (!body.url || !body.token) return json({ error: "缺少地址或桥口令" }, 400);
    try {
      const r = await fetch(`${trimUrl(body.url)}/bridge/v1/health`, { headers: { Authorization: `Bearer ${body.token}` } });
      if (r.status === 401) return json({ error: "桥口令不对" }, 400);
      if (r.status === 404) return json({ error: "心潮那边没有打开桥（BRIDGE_ENABLED）" }, 400);
      if (!r.ok) return json({ error: `心潮返回 ${r.status}` }, 502);
      return json({ ok: true });
    } catch (e) {
      return json({ error: "连不上心潮：" + (e.message || e) }, 502);
    }
  }

  if (path === '/wake/special') {
    const cfg = await env.KV.get('cfg', 'json');
    if (req.method === 'GET') {
      const date = url.searchParams.get('date');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return json({ error: '日期不正确' }, 400);
      return json({ card: await env.KV.get('daily-special:' + date, 'json') });
    }
    try {
      if (!cfg?.dailySpecial?.since) throw new Error('请先设置每日小单');
      if (body.revision !== cfg.dailySpecial.revision) return json({ error: '小单设置已变化，请刷新后再试' }, 409);
      const date = specialLocalParts(Date.now(), cfg.dailySpecial.timeZone).date;
      const due = specialDueDate({ ...cfg.dailySpecial, enabled: true }, Date.now());
      if (body.date !== date && body.date !== due) return json({ error: '只能为今天或最近一期补做小单' }, 400);
      const result = await runSpecial(env, cfg, body.date, { manual: true });
      return json({ ...result, dailySpecial: await specialPacket(env, cfg) });
    } catch (e) { return json({ error: String(e.message || e).slice(0, 180) }, 502); }
  }

  if (path === "/wake/inbox") {
    // 栖所开着（在前台）时来取：记下她在（5 分钟写一次，省 KV 写入）
    if (url.searchParams.get("active")) {
      const seen = Number(await env.KV.get("seen")) || 0;
      if (Date.now() - seen > 5 * 60_000) await env.KV.put("seen", String(Date.now()));
    }
    const idx = await readBoxIndex(env);
    const latest = idx.latest || 0;
    const since = Number(url.searchParams.get("since")) || 0;
    const busy = await getBusy(env);
    const dailySpecial = await specialPacket(env, await env.KV.get('cfg', 'json'), Math.max(0, Number(url.searchParams.get('specialSince')) || 0));
    if (since && latest <= since) return json({ latest, items: [], busy, dailySpecial });
    const items = (await pendingBox(env)).map(({ key, ...x }) => x);
    return json({ latest, items, busy, dailySpecial });
  }

  if (path === "/wake/ack") {
    const ids = new Set(body.ids || []);
    const idx = await readBoxIndex(env);
    const gone = idx.items.filter(x => ids.has(x.id));
    for (const e of gone) await env.KV.delete(e.key);
    if (gone.length) await env.KV.put("boxindex", JSON.stringify({ ...idx, items: idx.items.filter(x => !ids.has(x.id)) }));
    return json({ ok: true });
  }

  if (path === "/push/key") return json({ key: (await vapidKeys(env)).pub });

  if (path === "/push/subscribe") {
    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) return json({ error: "订阅信息不完整" }, 400);
    const id = await subId(body.endpoint);
    const subs = (await readSubs(env)).filter(x => x.id !== id);
    subs.push({ id, endpoint: body.endpoint, keys: body.keys, at: Date.now() });
    await env.KV.put("subs", JSON.stringify(subs));
    return json({ ok: true });
  }

  if (path === "/push/unsubscribe") {
    if (body.endpoint) await dropSub(env, body.endpoint);
    return json({ ok: true });
  }

  if (path === "/push/test") {
    const r = await pushAll(env, { title: "栖所", body: body.text || "通知打开啦～以后 TA 们醒来给你发消息，这里会提醒你", tag: "test" });
    return json(r);
  }

  return json({ error: "没有这个地址" }, 404);
}

// ======================================================================

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    if (!env.RELAY_TOKEN) return json({ error: "中转还没有设置密码：请在 Worker 的「变量和机密」里添加 RELAY_TOKEN" }, 500);
    if (req.headers.get("X-Relay-Token") !== env.RELAY_TOKEN) return json({ error: "中转密码不对" }, 401);

    const path = new URL(req.url).pathname.replace(/\/+$/, "");

    // 测试连接：返回哪些搜索服务已经在 Worker 里配好了 Key
    if (path === "/ping") {
      const ready = Object.entries(PROVIDERS).filter(([, p]) => env[p.env]).map(([k]) => k);
      const tick = env.KV ? Number(await env.KV.get("tick")) || 0 : 0;
      // 中转实际在哪儿运行、从哪个国家/地区发出请求（模型按地区拦人时看这个）
      let where = null;
      try {
        const t = await (await fetch("https://www.cloudflare.com/cdn-cgi/trace")).text();
        const get = k => (t.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1] || "";
        where = { colo: get("colo"), loc: get("loc") };
      } catch { /* 查不到就算了 */ }
      return json({ ok: true, version: 45, features: ["search", "mcp", "fetch", ...(env.KV ? ["wake", "bridge", "daily-special"] : [])], providers: Object.keys(PROVIDERS), ready, kv: !!env.KV, tick, where });
    }

    if (path === "/search" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { return json({ error: "请求格式不对" }, 400); }
      try {
        return json(await doSearch(env, body.provider, body.query, body.count, req.headers.get("X-Search-Key")));
      } catch (e) {
        return json({ error: e.message || String(e) }, e.status ? 502 : 400);
      }
    }

    // MCP：把一条 JSON-RPC 消息转发给 MCP 服务器（Streamable HTTP），原样带回结果
    if (path === "/mcp" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { return json({ error: "请求格式不对" }, 400); }
      const target = String(body.url || "");
      const allowHttp = env.ALLOW_HTTP === "1"; // 只在本地测试时打开
      if (!/^https:\/\//i.test(target) && !(allowHttp && /^http:\/\//i.test(target))) {
        return json({ error: "MCP 地址必须以 https:// 开头" }, 400);
      }
      const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(body.headers && typeof body.headers === "object" ? body.headers : {}),
      };
      if (body.sessionId) headers["Mcp-Session-Id"] = body.sessionId;
      if (body.protocolVersion) headers["MCP-Protocol-Version"] = body.protocolVersion;
      try {
        const r = await fetch(target, { method: "POST", headers, body: JSON.stringify(body.message) });
        const text = await r.text();
        return json({
          status: r.status,
          sessionId: r.headers.get("mcp-session-id"),
          contentType: r.headers.get("content-type") || "",
          body: text.slice(0, 2_000_000),
        });
      } catch (e) {
        return json({ error: "连不上 MCP 服务器：" + (e.message || e) }, 502);
      }
    }

    // 读网页：返回标题和正文文字
    if (path === "/fetch" && req.method === "POST") {
      let body;
      try { body = await req.json(); } catch { return json({ error: "请求格式不对" }, 400); }
      try {
        return json(await readPage(body.url, body.maxLength));
      } catch (e) {
        return json({ error: e.message || String(e) }, e.status || 502);
      }
    }

    if (path.startsWith("/wake/") || path.startsWith("/push/")) return wakeRoute(path, req, env);

    return json({ error: "没有这个地址" }, 404);
  },

  // 定时任务（Cron 触发器）
  async scheduled(event, env, ctx) {
    console.log("定时任务运行了", new Date().toISOString(), env.KV ? "KV 已绑定" : "没有绑定 KV（变量名要是 KV）");
    ctx.waitUntil(tick(env, event.scheduledTime || Date.now()).then(r => r && console.log("叫醒了", JSON.stringify(r))).catch(e => console.error("唤醒出错", e)));
  },
};
