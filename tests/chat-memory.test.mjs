import test from "node:test";
import assert from "node:assert/strict";
import { buildSummary } from "../src/lib/summaryBatches.js";
import { isCodexStep, visibleNote } from "../src/lib/codexProgress.js";
import { recentReactionNote, toggleUserReaction } from "../src/lib/messageReaction.js";

const options = {
  lines: ["新聊天"],
  fullPrompt: (base, batch) => "合并" + base + batch,
  deltaPrompt: batch => "新增" + batch,
  tokens: text => text.length,
  request: async input => ({ text: input.startsWith("合并") ? "整份" : "小段", suggestions: ["卡片"] }),
};
test("前三次只写增量，第四次合并，重置计数", async () => {
  let previous = { text: "完整旧版" };
  const requests = [];
  for (let i=1; i<=4; i++) {
    previous = await buildSummary({ ...options, previous, request: async input => {
      requests.push(input);
      return options.request(input);
    } });
    assert.equal(previous.appendRounds, i % 4);
    assert.equal(previous.appendTokens, 2 * (i % 4));
    assert.equal(previous.text, i === 4 ? "整份" : "完整旧版" + "\n\n小段".repeat(i));
    assert.deepEqual(previous.suggestions, ["卡片"]);
  }
  assert.equal(requests.length, 4);
  assert.ok(requests.slice(0,3).every(x => !x.includes("完整旧版")));
  assert.match(requests.at(-1), /完整旧版[\s\S]*小段新聊天/);
});
test("达到增量上限或手动触发会提前合并", async () => {
  const previous = { text: "旧版", appendTokens: 3998 };
  assert.equal((await buildSummary({ ...options, previous })).mode, "merge");
  assert.equal((await buildSummary({ ...options, previous, lines: [], force: true })).mode, "merge");
});
test("长积压按批处理，空答和中途失败不能覆盖原版", async () => {
  const previous = Object.freeze({ text: "旧版" });
  const args = { ...options, previous, limit: 8, lines: ["第一批", "第二批"] };
  assert.equal((await buildSummary(args)).text, "旧版\n\n小段\n\n小段");
  await assert.rejects(buildSummary({ ...args, request: async input => {
    if(input.includes("第二批")) throw Error("断线");
    return options.request(input);
  }}), /断线/);
  await assert.rejects(buildSummary({ ...args, request: async () => ({text:""}) }), /没有收到/);
  assert.deepEqual(previous,{text:"旧版"});
});
test("启动、排队和重连不是工具记录，命令和文件操作仍展示", () => {
  for (const text of ["Codex 已打开仓库…","Codex 正在回复…","Codex 排队中（前面还有 2 条等待）","连接中断，正在重连 Codex…"]) {
    assert.equal(isCodexStep({ text }), false);
    assert.equal(visibleNote({codexProgress:true,detail:text}),false);
  }
  assert.ok(isCodexStep({text:"正在运行命令…"}));
  assert.ok(visibleNote({codexProgress:true,detail:"Codex 已打开仓库…\n\n已处理文件"}));
});
test("旧气泡的新表情和图片回应能进入下一条消息，取消和已发过的不会重复提醒", () => {
  const old={from:"ai",ts:1,text:"甲\n\n乙"}, newer={from:"ai",ts:2,text:"丙"};
  const note = () => recentReactionNote([old,newer], t=>t.split("\n\n"));
  toggleUserReaction(old,1,"🐙");
  toggleUserReaction(newer,"image","🥹");
  assert.match(note(),/「乙」 → 🐙/);
  assert.match(note(),/图片」 → 🥹/);
  toggleUserReaction(newer,"image","🥹");
  newer.ts = Date.now()+1;
  assert.equal(note(),"");
});
