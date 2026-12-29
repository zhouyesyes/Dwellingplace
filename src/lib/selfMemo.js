import { store, uid } from '../store/index.js';
import { SELF_MEMO_MAX, SELF_MEMO_LENGTH, memoEntries, memoHandle, applyMemoOperation, transformMemoTags } from './selfMemoCore.mjs';
export { SELF_MEMO_MAX, SELF_MEMO_LENGTH };
export const selfMemosOf=roleId=>memoEntries(store.selfMemos||[],roleId);
export const stripSelfMemoTags=text=>transformMemoTags(text);
export function applySelfMemoTags(role,text) {
 const notes=[];store.selfMemos??=[];
 const clean=transformMemoTags(text,(op,argument)=>{
  const result=applyMemoOperation(store.selfMemos,role.id,op,argument,{token:uid().slice(0,8)});
  if(!result.ok)notes.push(result.error);
  else if(result.changed)notes.push(op==='备忘'?`${role.name} 给自己留了一条备忘`:op==='改备忘'?`${role.name} 改了自己的备忘`:`${role.name} 划掉了一条备忘`);
 });
 return {text:clean,notes};
}
export function selfMemoForAI(role, includeList = true) {
 if (!role) return "";
 const list = includeList ? selfMemosOf(role.id) : [];
 return [
   list.length ? list.map(x => memoHandle(x) + " " + x.text).join("\n") : "",
   `给自己的跨窗口备忘（最多 ${SELF_MEMO_MAX} 条，每条 ${SELF_MEMO_LENGTH} 字）：[备忘:内容]、[改备忘:#编号|新内容]、[删备忘:#编号]。照抄完整短码，满了先整理，别重复。`,
 ].join('\n');
}
