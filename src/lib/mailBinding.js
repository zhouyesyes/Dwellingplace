// 邮箱管理沿用绑定设备凭证。同步配置里只保存作用于这一份邮箱的 MCP 凭证。
import { get } from "idb-keyval";
import { store, flushStore } from "../store/index.js";

export const boundMail = role => store.mcpServers.find(s => s.mailBinding?.role === role);

export async function mailRequest(action, body) {
  const conf = await get("sync:conf");
  if (!conf?.device?.token) throw Error("请先在「设置 → 多设备同步」绑定这台设备。");
  const url = new URL(conf.url);
  if (url.protocol !== "https:" && !["127.0.0.1","localhost"].includes(url.hostname)) throw Error("绑定邮箱需要 HTTPS 服务器。");
  const base = url.origin + "/api/mail/";
  const response = await fetch(base + action, {
    method: "POST", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(55000),
    headers: { Authorization: "Bearer " + conf.device.token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => { throw Error("连接超时或服务器不可用，请检查网络后重试。"); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Error(data?.error || "请先将栖所服务器更新到支持邮箱绑定的版本。");
  return { ...data, base };
}

export async function bindMail(role, ticket) {
  const {id,provider,email,secret,tools,base} = await mailRequest("confirm", {role,ticket});
  const existing = boundMail(role);
  const server = {
    id: "mail-" + id, name: "邮箱", enabled: true, viaRelay: false,
    roleIds: [role], mailBinding: { role, id, provider, email },
    url: base + "mcp/" + role, headers: [{ key:"Authorization", value:"Bearer " + secret }],
    tools, toolsAt: Date.now(), disabledTools: existing?.disabledTools || [],
  };
  if (existing) store.mcpServers.splice(store.mcpServers.indexOf(existing),1,server);
  else store.mcpServers.push(server);
  await flushStore();
}

export async function unbindMail(role) {
  const server = boundMail(role);
  if (!server) return;
  const {id} = server.mailBinding;
  await mailRequest("unbind", {role,id});
  const index = store.mcpServers.findIndex(s => s.mailBinding?.id === id);
  if (index >= 0) store.mcpServers.splice(index,1);
  await flushStore();
}
