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
export function selfMemoForAI(role) {
 if(!role)return '';
 const list=selfMemosOf(role.id);
 return ['\n# 给自己的备忘录',
 `这是你自己的小备忘，跨对话保留，不会24小时过期，最多${SELF_MEMO_MAX}条，每条${SELF_MEMO_LENGTH}字以内。记眼下想留给自己、以后接着做或留意的事，不是让对方完成的清单，也不必每轮都记。`,
 `现在 ${list.length}/${SELF_MEMO_MAX} 条：`,list.length?list.map(x=>`${memoHandle(x)} ${x.text}`).join('\n'):'（还没留备忘）',
 '想记一条，在回复末尾单独一行写 [备忘:内容]；修改写 [改备忘:#编号|新内容]；删除写 [删备忘:#编号]。编号完整照抄上面带短码的编号，不是列表序号。只执行代码块外单独一行的标记。',
 '已经记着的别重复。满8条先整理或删掉确实不需要的，再记新条；不会自动挤掉旧条。不要拿过时编号操作，整理时留意原意。更重要、长期的共同经历仍放正式记忆；即时感受仍按原心情/此刻格式记。',
 ].join('\n');
}
