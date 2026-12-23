// 仓库任务专用容器，只通过共享 Unix socket 接受主服务的请求。
import { execFile, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { Socket, createServer } from "node:net";
import { basename, join, resolve } from "node:path";

export const WORK_ROOT = "/codex-workspaces";
export const WORKER_SOCKET = "/codex-worker-ipc/codex.sock";
export const GIT_SOCKET = "/codex-worker-ipc/git/git.sock";
const REAL_GIT = process.env.QISUO_REAL_GIT || "/usr/bin/git";

// 允许执行 Codex 生成的辅助程序。登录文件与其余 CODEX_HOME 内容仍由根目录规则禁止读取。
export function workspaceArgs(extraCwds = []) {
  const extraRules = extraCwds.flatMap(dir => [
    `${JSON.stringify(dir)}="write"`,
    ...[".git", ".codex", ".agents"].map(name => `${JSON.stringify(join(dir, name))}="read"`),
  ]);
  return [
    'default_permissions="qisuo_chat"',
    'permissions.qisuo_chat.extends=":workspace"',
    `permissions.qisuo_chat.filesystem={":root"="deny",":minimal"="read",":slash_tmp"="deny","/app/qisuo-git.mjs"="read","/app/codex-bin"="read","/codex-home/tmp/arg0-linux"="read","/codex-worker-ipc"="deny","/codex-worker-ipc/git"="write"${extraRules.length ? "," + extraRules.join(",") : ""}}`,
    'shell_environment_policy.ignore_default_excludes=true',
    'shell_environment_policy.include_only=["PATH","HOME","TMPDIR","QISUO_GIT_SOCKET","QISUO_GIT_SECRET"]',
    'features.network_proxy=true',
    'permissions.qisuo_chat.network.enabled=true',
    'permissions.qisuo_chat.network.allow_upstream_proxy=false',
    'permissions.qisuo_chat.network.unix_sockets={"/codex-worker-ipc/git/git.sock"="allow"}',
    'permissions.qisuo_chat.network.dangerously_allow_all_unix_sockets=true',
    'permissions.qisuo_chat.network.domains={"registry.npmjs.org"="allow","github.com"="allow","api.github.com"="allow","raw.githubusercontent.com"="allow","127.0.0.1"="allow","localhost"="allow"}',
  ].flatMap(value => ["-c", value]);
}

export const commonArgs = [
  "--disable", "apps", "--disable", "plugins", "--disable", "multi_agent",
  "-c", 'web_search="disabled"', "-c", "mcp_servers={}",
];

// Git 元数据不交给模型的文件沙箱直接写。这个小桥只替当前打开的仓库执行几种必要操作，
// GitHub 钥匙留在父进程里，不放进 App Server 的环境，也不会出现在命令或日志中。
export function gitBridge(cwd, socketPath, token, extraCwds = []) {
  const secret = randomUUID();
  rmSync(socketPath, { force: true });
  const allowed = new Set(["status", "diff", "log", "commit", "pull", "push", "rebase", "merge"]);
  const roots = [cwd, ...extraCwds];
  let changing = false;
  const run = (target, args) => new Promise(resolve => execFile(REAL_GIT, args, {
    cwd: target, timeout: 180_000, maxBuffer: 4_000_000,
    // 继续变基/合并不能启动交互编辑器，也不能等待终端输入。
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_EDITOR: "/usr/bin/true", GIT_SEQUENCE_EDITOR: "/usr/bin/true", LC_ALL: "C" },
  }, (error, stdout, stderr) => resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, text: String(stdout || "") + String(stderr || "") })));
  const identity = ["-c", "user.name=栖所 Codex", "-c", "user.email=codex@qisuo.local"];
  const auth = token ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${Buffer.from("x-access-token:" + token).toString("base64")}`] : [];
  async function operation(target) {
    const names = ["rebase-merge", "rebase-apply", "MERGE_HEAD"];
    const paths = await Promise.all(names.map(name => run(target, ["rev-parse", "--git-path", name])));
    const present = paths.map(result => !result.code && existsSync(resolve(target, result.text.trim())));
    return present[0] || present[1] ? "rebase" : present[2] ? "merge" : null;
  }
  const instruction = op => `当前${op === "rebase" ? "变基" : "合并"}尚未完成。解决冲突并保存文件后执行 git ${op} --continue；只有确定要撤销这次操作时才执行 git ${op} --abort。`;
  async function stage(target) {
    const pending = await run(target, ["diff", "--check"]);
    const unresolved = { code: 1, text: "文件里还有冲突标记，请先编辑解决冲突，再执行继续。" };
    if (pending.text.includes("leftover conflict marker")) return unresolved;
    const added = await run(target, ["add", "-A", "--", ".", ":(top,glob,exclude)qisuo-shots-*/chat-files/**"]);
    if (added.code) return added;
    // 暂存后再检查，既拦住已暂存的标记，也允许修正它们后再次继续。
    const staged = await run(target, ["diff", "--cached", "--check"]);
    return staged.text.includes("leftover conflict marker") ? unresolved : added;
  }
  async function continueOperation(target, op) {
    const added = await stage(target); if (added.code) return added;
    if (op === "rebase") {
      const path = await run(target, ["rev-parse", "--git-path", "rebase-merge"]);
      const dir = resolve(target, path.text.trim());
      // 旧 pull 缺少身份时，补丁已暂存，但 Git 尚未来得及写 message/stopped-sha。
      // 只恢复能从原历史和最后一条 pick 核实的提交，不猜说明、不重置现场。
      if (!path.code && existsSync(dir) && !existsSync(join(dir, "message")) && !existsSync(join(dir, "amend"))) {
        const pending = await run(target, ["diff", "--cached", "--quiet"]);
        if (pending.code === 1) {
          const read = name => { try { return readFileSync(join(dir, name), "utf8").trim(); } catch { return ""; } };
          const last = read("done").split("\n").filter(line => line && !line.startsWith("#")).at(-1);
          const picked = /^pick ([0-9a-f]{40,64})(?: |$)/.exec(last || "")?.[1];
          const original = read("orig-head"), stopped = read("stopped-sha");
          if (!picked || !/^[0-9a-f]{40,64}$/.test(original) || (stopped && stopped !== picked)
            || !read("author-script") || (await run(target, ["merge-base", "--is-ancestor", picked, original])).code
            || !(await run(target, ["merge-base", "--is-ancestor", picked, "HEAD"])).code) {
            return { code: 1, text: "变基提交信息不完整，无法安全核实原提交；现场已保留，请检查 git status，不要中止或重置。" };
          }
          const committed = await run(target, [...identity, "commit", "-C", picked]);
          if (committed.code) return committed;
        } else if (pending.code) return pending;
      }
    }
    return run(target, [...identity, op, "--continue"]);
  }
  async function perform(target, body) {
    const op = await operation(target);
    if (body.command === "status") {
      const result = await run(target, ["status", "--short", "--branch"]);
      if (op) result.text += "\n" + instruction(op);
      return result;
    }
    if (body.command === "diff") return run(target, ["diff", "--", "."]);
    if (body.command === "log") return run(target, ["log", "--oneline", "-10"]);
    if (["rebase", "merge"].includes(body.command)) {
      if (!["--continue", "--abort"].includes(body.action)) return { code: 1, text: "这里只支持 --continue 或 --abort，不接受其他变基/合并参数。" };
      if (op !== body.command) return { code: 1, text: op ? instruction(op) : "当前没有待继续或撤销的变基/合并，请先执行 git status。" };
      if (body.action === "--continue") return continueOperation(target, op);
      return run(target, [...identity, body.command, body.action]);
    }
    if (body.command === "commit") {
      // 冲突处理中再说“提交”，应接着完成原操作，不制造一个悬在游离HEAD上的提交。
      if (op) {
        const result = await continueOperation(target, op);
        result.text = "检测到未完成的操作，本次提交用于继续" + (op === "rebase" ? "变基" : "合并") + "。\n" + result.text;
        return result;
      }
      const message = String(body.message || "").trim();
      if (!message || message.length > 200) return { code: 1, text: "提交说明不能为空，最多 200 字" };
      const added = await stage(target); if (added.code) return added;
      return run(target, [...identity, "commit", "-m", message]);
    }
    if (op) return { code: 1, text: instruction(op) };
    if (body.command === "push") {
      const branch = await run(target, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
      if (branch.code) return { code: 1, text: "当前处于游离HEAD，不能直接推送。请先执行 git status，完成未结束的操作。" };
    }
    if (!token) return { code: 1, text: "服务器还没有 GitHub 写入钥匙，请重新运行安装并按提示粘贴" };
    return run(target, body.command === "pull" ? [...identity, ...auth, "pull", "--rebase", "origin"] : [...auth, "push", "origin", "HEAD"]);
  }
  const server = createServer(socket => socket.once("data", async chunk => {
    let body; try { body = JSON.parse(chunk.toString()); } catch { body = {}; }
    const reply = (ok, text) => { if (!socket.destroyed) socket.end(JSON.stringify({ ok, text })); };
    if (body.secret !== secret || !allowed.has(body.command)) return reply(false, "Git 操作不允许");
    const target = typeof body.cwd === "string" ? roots.find(root => body.cwd === root || body.cwd.startsWith(root + "/")) : cwd;
    try {
      const current = realpathSync(body.cwd ?? cwd);
      if (!target || realpathSync(target) !== target || !(current === target || current.startsWith(target + "/"))) throw new Error();
    } catch { return reply(false, "请在当前聊天勾选的仓库目录执行 Git"); }
    const mutating = !["status", "diff", "log"].includes(body.command);
    if (mutating && changing) return reply(false, "上一条 Git 写入操作还没完成，请等它结束后重试。");
    if (mutating) changing = true;
    try { const result = await perform(target, body); reply(!result.code, result.text || (result.code ? "Git 操作失败" : "完成")); }
    catch { reply(false, "Git 通道执行失败，请先检查 git status 后重试。"); }
    finally { if (mutating) changing = false; }
  }));
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      try { chmodSync(socketPath, 0o600); resolve({ server, secret, socketPath }); }
      catch (error) { server.close(); reject(error); }
    });
  });
}

function serve(socketPath, root, binary) {
  rmSync(socketPath, { force: true });
  let active = false;
  const server = createServer(socket => {
    let buffer = Buffer.alloc(0), child, kill;
    socket.on("error", () => socket.destroy());
    socket.on("close", () => {
      if (!child) return;
      child.kill("SIGTERM");
      kill = setTimeout(() => child.kill("SIGKILL"), 2000);
      kill.unref();
    });
    socket.setTimeout(5000, () => socket.destroy());
    const reject = message => socket.end(JSON.stringify({ id: 1, error: { message } }) + "\n");
    function start(chunk) {
      buffer = Buffer.concat([buffer, chunk]);
      const end = buffer.indexOf(10);
      const maxHeader = 90_000;
      if (end === -1 && buffer.length <= maxHeader) return;
      socket.off("data", start);
      // Git 通道是异步启动的；这期间先暂停读取，让后续的 App Server 初始化消息留在 Socket 缓冲区。
      // 否则手机/服务器稍快一点时，initialize 会落在「还没 pipe」的空档里而丢失。
      socket.pause();
      if (end < 0 || end > maxHeader) return reject("仓库执行请求格式不对");
      let cwd, tmp, extraCwds;
      try {
        const { workspace, shots, extraWorkspaces = [] } = JSON.parse(buffer.subarray(0, end));
        const valid = path => typeof path === "string" && /^[a-zA-Z0-9_-]{1,100}\/[0-9a-f]{64}$/.test(path);
        if (!valid(workspace) || !Array.isArray(extraWorkspaces) || extraWorkspaces.length > 500
          || typeof shots !== "string" || !/^qisuo-shots-[0-9a-f-]{36}$/.test(shots)) throw new Error();
        const thread = workspace.split("/")[0];
        if (extraWorkspaces.some(path => !valid(path) || !path.startsWith(thread + "/") || path === workspace)) throw new Error();
        cwd = join(root, workspace);
        tmp = join(cwd, shots);
        extraCwds = [...new Set(extraWorkspaces)].map(path => join(root, path));
        if ([cwd, tmp, ...extraCwds].some(path => realpathSync(path) !== path)) throw new Error();
      } catch { return reject("仓库执行目录无效"); }
      if (active) return reject("已有仓库任务在执行");
      active = true;
      socket.setTimeout(0);
      let bridge;
      // Unix Socket 路径上限很短，不能放进「对话/仓库/截图目录」的长路径里。
      // 一次只跑一个仓库任务，所以使用 IPC 目录下的固定短路径。
      gitBridge(cwd, process.env.QISUO_GIT_SOCKET || GIT_SOCKET, process.env.CODEX_GITHUB_TOKEN || "", extraCwds).then(opened => {
        bridge = opened;
        child = spawn(binary, ["app-server", ...workspaceArgs(extraCwds), ...commonArgs], {
        cwd, env: { PATH: `/app/codex-bin:${process.env.PATH}`, CODEX_HOME: process.env.CODEX_HOME || "/codex-home", HOME: cwd, TMPDIR: tmp, QISUO_GIT_SOCKET: bridge.socketPath, QISUO_GIT_SECRET: bridge.secret },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stderr = "";
      child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-500); });
      child.stdin.on("error", () => {});
      child.on("error", error => { stderr = error.message; });
      child.on("close", (code) => {
        active = false;
        bridge.server.close();
        clearTimeout(kill);
        child = undefined;
        if (code && stderr && !socket.destroyed) socket.end(JSON.stringify({ method: "qisuo/workerError", params: { message: stderr } }) + "\n");
        else socket.end();
      });
      child.stdout.pipe(socket, { end: false });
      child.stdin.write(buffer.subarray(end + 1));
      socket.pipe(child.stdin);
      socket.resume();
      }).catch(error => { active = false; reject(`Git 通道启动失败：${error.message}`); });
    }
    socket.on("data", start);
  });
  server.listen(socketPath, () => chmodSync(socketPath, 0o600));
}

// 和网页一样走 socket，验证 App Server 能在沙箱里装载仓库指令。
export async function check(socketPath, root) {
  const scratch = mkdtempSync(join(root, "check-"));
  const workspace = join(basename(scratch), "0".repeat(64));
  const cwd = join(root, workspace);
  const shots = `qisuo-shots-${randomUUID()}`;
  // 先备好仓库，再连接。Git 初始化期间 connect 事件可能已经发生，晚挂监听会漏掉握手。
  const socket = new Socket();
  const lines = createInterface({ input: socket });
  try {
    mkdirSync(join(cwd, shots), { recursive: true });
    writeFileSync(join(cwd, "AGENTS.md"), "# 栖所执行环境自检\n");
    await new Promise((resolve, reject) => execFile(REAL_GIT, ["init", "-q", "-b", "main"], { cwd }, error => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => {
      socket.setTimeout(30000, () => reject(new Error("执行容器自检超时")));
      socket.once("error", reject);
      socket.once("close", () => reject(new Error("执行容器在自检时提前退出")));
      const send = value => socket.write(JSON.stringify(value) + "\n");
      socket.once("connect", () => {
        send({ workspace, shots });
        send({ id: 1, method: "initialize", params: { clientInfo: { name: "qisuo-check", version: "1" } } });
      });
      socket.connect(socketPath);
      lines.on("line", line => {
        let reply;
        try { reply = JSON.parse(line); } catch { return; }
        if (reply.error || reply.method === "qisuo/workerError") {
          return reject(new Error(reply.error?.message || reply.params?.message || "执行容器自检失败"));
        }
        if (reply.id === 1) {
          send({ method: "initialized" });
          send({ id: 2, method: "thread/start", params: { cwd, approvalPolicy: "never", ephemeral: true } });
        }
        if (reply.id === 2 && reply.result?.thread?.id) {
          // 真实进入命令沙箱，验证入口脚本、解释器、环境变量和 Git 通道都可用，不消耗模型额度。
          send({ id: 3, method: "command/exec", params: { cwd, command: ["/usr/bin/git", "status"] } });
        }
        if (reply.id === 3) {
          if (reply.result?.exitCode !== 0) return reject(new Error("沙箱 Git 自检失败：" + (reply.result?.stderr || reply.result?.stdout || JSON.stringify(reply.result))));
          send({ id: 4, method: "command/exec", params: { cwd, command: ["/usr/bin/git", "commit", "-m", "沙箱提交自检"] } });
        }
        if (reply.id === 4) {
          if (reply.result?.exitCode !== 0) return reject(new Error("沙箱提交自检失败：" + (reply.result?.stderr || reply.result?.stdout || JSON.stringify(reply.result))));
          send({ id: 5, method: "command/exec", params: { cwd, command: ["/usr/bin/git", "log"] } });
        }
        if (reply.id === 5) {
          if (reply.result?.exitCode !== 0 || !reply.result?.stdout?.includes("沙箱提交自检")) return reject(new Error("沙箱提交记录未通过验证"));
          resolve();
        }
      });
    });
  } finally {
    lines.close();
    socket.destroy();
    rmSync(scratch, { recursive: true, force: true });
  }
}

// 安装时真实走一遍受控 Git 通道；不碰远端，也不需要 GitHub 钥匙。
async function checkGitBridge(root) {
  const scratch = mkdtempSync(join(root, "git-check-"));
  const tmp = join(scratch, "tmp");
  mkdirSync(tmp);
  const run = (file, args, options = {}) => new Promise((resolve, reject) => execFile(file, args, options, (error, stdout, stderr) => error ? reject(new Error(String(stderr || error.message))) : resolve(String(stdout || ""))));
  let bridge;
  try {
    await run(REAL_GIT, ["init", "-q", "-b", "main"], { cwd: scratch });
    writeFileSync(join(scratch, "README.md"), "受控 Git 自检\n");
    bridge = await gitBridge(scratch, join(tmp, "git.sock"), "");
    const env = { ...process.env, PATH: `/app/codex-bin:${process.env.PATH}`, QISUO_GIT_SOCKET: bridge.socketPath, QISUO_GIT_SECRET: bridge.secret };
    await run("/usr/bin/git", ["commit", "-m", "受控 Git 自检"], { cwd: scratch, env });
    const log = await run(REAL_GIT, ["log", "-1", "--pretty=%s"], { cwd: scratch });
    if (log.trim() !== "受控 Git 自检") throw new Error("受控 Git 没有写入提交");
  } finally {
    if (bridge) await new Promise(resolve => bridge.server.close(resolve));
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.env.QISUO_CODEX_WORKER === "1") {
  const socketPath = process.env.CODEX_WORKER_SOCKET || WORKER_SOCKET;
  const root = process.env.CODEX_WORK_ROOT || WORK_ROOT;
  if (process.argv.includes("--check")) {
    await checkGitBridge(root);
    await check(socketPath, root);
    console.log("Codex 仓库会话和受控 Git 自检通过");
  } else {
    serve(socketPath, root, process.env.CODEX_BIN || "codex");
  }
}
