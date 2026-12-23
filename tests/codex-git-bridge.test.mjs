import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createConnection } from 'node:net';
import { gitBridge } from '../deploy/qisuo-server/codex-worker.mjs';

const wrapper = resolve('deploy/qisuo-server/qisuo-git.mjs');
const exec = (file, args, options = {}) => new Promise(resolve => execFile(file, args, {
  timeout: 15000, env: { ...process.env, GIT_EDITOR: '/usr/bin/true', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' }, ...options,
}, (error, stdout, stderr) => resolve({ code: error ? error.code || 1 : 0, text: stdout + stderr })));
async function git(cwd, ...args) {
  const result = await exec('/usr/bin/git', args, { cwd });
  assert.equal(result.code, 0, result.text);
  return result.text.trim();
}
async function fixture(t, { conflicting = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'qgit-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const remote = join(root, 'remote.git'), local = join(root, 'local'), other = join(root, 'other');
  await mkdir(local);
  await git(root, 'init', '--bare', '-b', 'main', remote);
  await git(local, 'init', '-b', 'main');
  await git(local, 'config', 'user.name', '测试');
  await git(local, 'config', 'user.email', 'test@example.invalid');
  await writeFile(join(local, 'shared.txt'), '原文\n');
  await git(local, 'add', '.'); await git(local, 'commit', '-m', '初始');
  await git(local, 'remote', 'add', 'origin', remote); await git(local, 'push', '-u', 'origin', 'main');
  await git(root, 'clone', remote, other);
  await git(other, 'config', 'user.name', '测试');
  await git(other, 'config', 'user.email', 'test@example.invalid');
  await writeFile(join(local, 'shared.txt'), '本地改动\n');
  await git(local, 'commit', '-am', '保留本地意图');
  const before = await git(local, 'rev-parse', 'HEAD');
  if (conflicting) await writeFile(join(other, 'shared.txt'), '远端改动\n');
  await writeFile(join(other, 'remote-only.txt'), '远端独有\n');
  await git(other, 'add', '.'); await git(other, 'commit', '-m', '远端更新'); await git(other, 'push');
  const bridge = await gitBridge(local, join(root, 'g.sock'), 'test-only');
  t.after(() => new Promise(resolve => bridge.server.close(resolve)));
  const cli = (...args) => exec(process.execPath, [wrapper, ...args], { cwd: local, env: {
    ...process.env, QISUO_GIT_SOCKET: bridge.socketPath, QISUO_GIT_SECRET: bridge.secret,
  } });
  const conflict = async () => {
    const result = await cli('pull'); assert.notEqual(result.code, 0, result.text);
    assert.match((await cli('status')).text, /git rebase --continue/);
  };
  const fix = () => writeFile(join(local, 'shared.txt'), '本地改动\n远端改动\n');
  return { root, local, remote, before, bridge, cli, conflict, fix };
}

test('冲突后继续变基会自动暂存、保留双方提交并可推送', async t => {
  const f = await fixture(t); await f.conflict();
  assert.notEqual((await f.cli('push')).code, 0);
  assert.notEqual((await f.cli('rebase', '--continue')).code, 0);
  await f.fix();
  // 即使冲突标记已经被暂存，也不能把它作为已解决的内容继续。
  await git(f.local, 'add', '.');
  await writeFile(join(f.local, 'shared.txt'), '<<<<<<< HEAD\n远端\n=======\n本地\n>>>>>>> local\n');
  await git(f.local, 'add', '.');
  assert.notEqual((await f.cli('rebase', '--continue')).code, 0);
  await f.fix();
  // 从子目录调用仍应暂存整个已授权仓库。
  await mkdir(join(f.local, 'sub'));
  const result = await exec(process.execPath, [wrapper, 'rebase', '--continue'], { cwd: join(f.local, 'sub'), env: {
    ...process.env, QISUO_GIT_SOCKET: f.bridge.socketPath, QISUO_GIT_SECRET: f.bridge.secret,
  } });
  assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'status', '--porcelain'), '');
  assert.equal(await readFile(join(f.local, 'remote-only.txt'), 'utf8'), '远端独有\n');
  assert.equal(await git(f.local, 'log', '-1', '--format=%s'), '保留本地意图');
  assert.equal((await f.cli('push')).code, 0);
  assert.equal(await git(f.root, '--git-dir', f.remote, 'rev-parse', 'main'), await git(f.local, 'rev-parse', 'HEAD'));
});

test('变基中的 commit 继续原操作，不留下游离提交', async t => {
  const f = await fixture(t); await f.conflict(); await f.fix();
  const result = await f.cli('commit', '-m', '解决冲突'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'log', '-1', '--format=%s'), '保留本地意图');
});

test('兼容已经手动提交冲突解决结果的旧工作区', async t => {
  const f = await fixture(t); await f.conflict(); await f.fix();
  await git(f.local, 'add', '.'); await git(f.local, 'commit', '-m', '旧通道保存的提交');
  const saved = await git(f.local, 'rev-parse', 'HEAD');
  const result = await f.cli('rebase', '--continue'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'rev-parse', 'HEAD'), saved);
});

test('明确中止会恢复变基前的本地提交', async t => {
  const f = await fixture(t); await f.conflict();
  const result = await f.cli('rebase', '--abort'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'rev-parse', 'HEAD'), f.before);
  assert.equal(await readFile(join(f.local, 'shared.txt'), 'utf8'), '本地改动\n');
});

test('合并冲突可继续或中止，非法参数与越界请求仍拒绝', async t => {
  const f = await fixture(t); await git(f.local, 'fetch');
  assert.notEqual((await exec('/usr/bin/git', ['merge', 'origin/main'], { cwd: f.local })).code, 0);
  assert.match((await f.cli('status')).text, /git merge --continue/);
  assert.equal((await f.cli('merge', '--abort')).code, 0);
  assert.equal(await git(f.local, 'rev-parse', 'HEAD'), f.before);
  await exec('/usr/bin/git', ['merge', 'origin/main'], { cwd: f.local }); await f.fix();
  const result = await f.cli('merge', '--continue'); assert.equal(result.code, 0, result.text);
  assert.equal((await git(f.local, 'show', '-s', '--format=%P')).split(' ').length, 2);
  assert.notEqual((await f.cli('rebase', '--skip')).code, 0);
  const request = body => new Promise(resolve => {
    const socket = createConnection(f.bridge.socketPath); let data = '';
    socket.on('connect', () => socket.write(JSON.stringify(body)));
    socket.on('data', chunk => { data += chunk; }); socket.on('close', () => resolve(JSON.parse(data)));
  });
  assert.equal((await request({ secret: f.bridge.secret, cwd: f.local, command: 'rebase', action: '--skip' })).ok, false);
  assert.equal((await request({ secret: f.bridge.secret, cwd: f.root, command: 'status' })).ok, false);
  assert.equal((await request({ secret: 'wrong', cwd: f.local, command: 'status' })).ok, false);
  await git(f.local, 'checkout', '--detach');
  assert.match((await f.cli('push')).text, /游离HEAD/);
});

test('普通提交仍自动暂存并排除聊天附件', async t => {
  const f = await fixture(t);
  const attachments = join(f.local, 'qisuo-shots-test', 'chat-files');
  await mkdir(attachments, { recursive: true });
  await writeFile(join(attachments, 'private.txt'), '不应提交的附件');
  await writeFile(join(f.local, 'new.txt'), '正常改动');
  const result = await f.cli('commit', '-m', '正常提交'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'show', 'HEAD:new.txt'), '正常改动');
  assert.equal(await git(f.local, 'ls-files', 'qisuo-shots-test/chat-files'), '');
});

async function removeIdentity(local) {
  await git(local, 'config', 'user.name', '');
  await git(local, 'config', 'user.email', '');
  await git(local, 'config', 'user.useConfigOnly', 'true');
}

test('没有仓库身份也能拉取并重放本地提交', async t => {
  const f = await fixture(t, { conflicting: false }); await removeIdentity(f.local);
  const result = await f.cli('pull'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'log', '-1', '--format=%s'), '保留本地意图');
  assert.equal(await readFile(join(f.local, 'shared.txt'), 'utf8'), '本地改动\n');
  assert.equal(await readFile(join(f.local, 'remote-only.txt'), 'utf8'), '远端独有\n');
});

test('恢复旧拉取因缺少身份而没有 message 的真实状态', async t => {
  const f = await fixture(t, { conflicting: false }); await removeIdentity(f.local);
  const author = await git(f.local, 'show', '-s', '--format=%an <%ae> %aI', f.before);
  const failed = await exec('/usr/bin/git', ['pull', '--rebase', 'origin'], { cwd: f.local });
  assert.notEqual(failed.code, 0); assert.match(failed.text, /identity unknown/);
  await assert.rejects(readFile(join(f.local, '.git/rebase-merge/message')));
  const result = await f.cli('rebase', '--continue'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'show', '-s', '--format=%an <%ae> %aI'), author);
  assert.equal(await git(f.local, 'log', '-1', '--format=%s'), '保留本地意图');
  assert.equal(await readFile(join(f.local, 'shared.txt'), 'utf8'), '本地改动\n');
  assert.equal(await readFile(join(f.local, 'remote-only.txt'), 'utf8'), '远端独有\n');
  assert.equal((await f.cli('push')).code, 0);
});

test('冲突状态缺少 message 时从原提交恢复说明，未知状态保留现场', async t => {
  const f = await fixture(t); await f.conflict(); await f.fix();
  await rm(join(f.local, '.git/rebase-merge/message'));
  const donePath = join(f.local, '.git/rebase-merge/done');
  const done = await readFile(donePath, 'utf8');
  await writeFile(donePath, '未知状态\n');
  assert.notEqual((await f.cli('rebase', '--continue')).code, 0);
  assert.equal(await git(f.local, 'rev-parse', 'HEAD'), await git(f.local, 'rev-parse', 'origin/main'));
  await writeFile(donePath, done);
  const result = await f.cli('commit', '-m', '继续'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'log', '-1', '--format=%s'), '保留本地意图');
  assert.equal(await readFile(join(f.local, 'shared.txt'), 'utf8'), '本地改动\n远端改动\n');
});

test('恢复身份中断后继续重放后续提交，保持完整历史', async t => {
  const f = await fixture(t, { conflicting: false });
  await writeFile(join(f.local, 'second.txt'), '第二笔本地改动\n');
  await git(f.local, 'add', '.'); await git(f.local, 'commit', '-m', '第二笔本地提交');
  await removeIdentity(f.local);
  const failed = await exec('/usr/bin/git', ['pull', '--rebase', 'origin'], { cwd: f.local });
  assert.notEqual(failed.code, 0); assert.match(failed.text, /identity unknown/);
  const result = await f.cli('rebase', '--continue'); assert.equal(result.code, 0, result.text);
  assert.equal(await git(f.local, 'branch', '--show-current'), 'main');
  assert.equal(await git(f.local, 'log', '-2', '--format=%s'), '第二笔本地提交\n保留本地意图');
  assert.equal(await readFile(join(f.local, 'second.txt'), 'utf8'), '第二笔本地改动\n');
  assert.equal((await f.cli('push')).code, 0);
});
