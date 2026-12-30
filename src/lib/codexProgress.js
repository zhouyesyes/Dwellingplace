// 旧版服务器也会把会话启动状态放进 events。只有实际执行的步骤才留在聊天中。
const status = /^(?:Codex (?:已打开仓库|正在回复|排队中(?:（[^）]*）)?)|连接中断，正在重连 Codex)(?:…|\.\.\.)?$/;
export function isCodexStep(event) {
  return !!event.detail || (!!event.text && !status.test(event.text.trim()));
}
export function visibleNote(note) {
  return !note.codexProgress || (note.detail || "").split("\n").some(line => isCodexStep({ text: line.trim() }));
}
