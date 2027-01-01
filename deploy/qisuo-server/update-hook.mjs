import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const limit = 2 * 1024 * 1024;

export async function updateHook(req, res, dir = "/run/qisuo-update", key = "/run/qisuo-secret") {
  const reply = status => res.writeHead(status).end();
  if (req.method !== "POST") return reply(405);
  let secret;
  try { secret = readFileSync(key, "utf8").trim(); }
  catch { return reply(404); }
  if (!secret) return reply(404);
  const signature = req.headers["x-hub-signature-256"] || "";
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return reply(401);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return reply(413);
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  const expected = createHmac("sha256", secret).update(body).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"))) return reply(401);
  let payload;
  try { payload = JSON.parse(body.toString()); }
  catch { return reply(400); }
  if (payload?.repository?.full_name !== "zhouyesyes/Dwellingplace") return reply(403);
  if (req.headers["x-github-event"] !== "push" || payload.ref !== "refs/heads/main" ||
      payload.deleted || !/^[a-f0-9]{40}$/.test(payload.after)) return reply(204);

  // 只发唤醒信号。宿主机自行读取 main，绝不执行通知中的命令或地址。
  try { writeFileSync(dir + "/pending", "", { flag: "wx" }); }
  catch (err) { if (err.code !== "EEXIST") return reply(503); }
  return reply(202);
}
