// 备忘录固定八个槽位；同一角色同一槽位跨设备仍是同一个ID，不会合并成第九条。
export const SELF_MEMO_MAX=8, SELF_MEMO_LENGTH=120;
export const memoSlotId=(roleId,slot)=>`self-memo:${encodeURIComponent(roleId)}:${slot}`;
const memoText=text=>typeof text==='string'?text.replace(/[\u0000-\u001f]/g,' ').trim():'';
const slotRows=(records,roleId)=>Array.from({length:SELF_MEMO_MAX},(_,i)=>{
 const slot=i+1;return (Array.isArray(records)?records:[]).filter(x=>x.roleId===roleId && x.slot===slot && x.id===memoSlotId(roleId,slot)).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
});
export const memoEntries=(records,roleId)=>slotRows(records,roleId).filter(x=>x && !x.deleted && x.text).sort((a,b)=>(a.ts||0)-(b.ts||0)||a.slot-b.slot);
export const memoHandle=entry=>`#${entry.slot}-${entry.token}`;
export function applyMemoOperation(records,roleId,op,argument,{now=Date.now(),token=''}={}) {
 if(!roleId || !Array.isArray(records))return {ok:false,error:'备忘录还没有准备好'};
 const active=memoEntries(records,roleId);
 if(op==='备忘') {
  const text=memoText(argument);
  if(!text || [...text].length>SELF_MEMO_LENGTH)return {ok:false,error:`备忘每条需在1至${SELF_MEMO_LENGTH}字之间，这次没有保存`};
  if(active.some(x=>x.text===text))return {ok:true,changed:false};
  if(active.length>=SELF_MEMO_MAX)return {ok:false,error:'备忘录已经有8条，这次没有保存；先整理、修改或删除一条再记'};
  if(!/^[a-z0-9]{4,16}$/i.test(token))return {ok:false,error:'备忘编号没有准备好'};
  const slot=Array.from({length:SELF_MEMO_MAX},(_,i)=>i+1).find(n=>!active.some(x=>x.slot===n));
  const existing=slotRows(records,roleId)[slot-1];
  const row={id:memoSlotId(roleId,slot),roleId,slot,token,text,ts:now,updatedAt:now,deleted:false};
  if(existing){Object.assign(existing,row);delete existing.deletedAt;}else records.push(row);
  return {ok:true,changed:true,entry:row};
 }
 const [raw,...rest]=String(argument||'').split(/[|｜]/);
 const match=raw.trim().match(/^#?([1-8])-([a-z0-9]{4,16})$/i);
 const row=match && active.find(x=>x.slot===Number(match[1]) && x.token===match[2]);
 if(!row)return {ok:false,error:'没找到这条备忘，可能已经更新或删掉了；请按最新编号操作'};
 if(op==='删备忘') {
  if(rest.length)return {ok:false,error:'删除备忘只需写编号'};
  row.deleted=true;row.deletedAt=row.updatedAt=now;return {ok:true,changed:true,entry:row};
 }
 if(op==='改备忘') {
  const text=memoText(rest.join('|'));
  if(!text || [...text].length>SELF_MEMO_LENGTH)return {ok:false,error:`备忘每条需在1至${SELF_MEMO_LENGTH}字之间，这次没有修改`};
  if(active.some(x=>x!==row&&x.text===text))return {ok:false,error:'已经有相同的备忘，这次没有重复修改'};
  if(row.text===text)return {ok:true,changed:false};
  row.text=text;row.updatedAt=now;return {ok:true,changed:true,entry:row};
 }
 return {ok:false,error:'没有识别这项备忘操作'};
}
// 只执行代码块外、单独一行的标记，讲解格式或示例代码不会写进备忘。
export function transformMemoTags(text,command=()=>{}) {
 let fence=null,changed=false;const original=String(text||'');
 const result=original.split(/\r?\n/).map(line=>{
  const edge=line.match(/^\s*(`{3,}|~{3,})(.*)$/);
  if(edge){if(!fence)fence=edge[1];else if(edge[1][0]===fence[0] && edge[1].length>=fence.length && !edge[2].trim())fence=null;return line;}
  if(fence)return line;
  const hit=line.match(/^[ \t]*\[(备忘|改备忘|删备忘)[:：]([^\]\r\n]{1,400})\][ \t]*$/);
  if(!hit)return line;
  changed=true;command(hit[1],hit[2]);return '';
 }).join('\n');
 return changed?result.replace(/\n{3,}/g,'\n\n').trim():original;
}
