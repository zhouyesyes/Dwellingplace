// 动作和普通聊天使用同一条消息链，AI上下文、聊天提示和持久记录保持一致。
import {watch} from 'vue';
import {store,roleById,flushMessages,flushStore} from '../store/index.js';
import {sendMessage,generate,generating,following} from './chat.js';
import {groupRuns} from './groupChat.js';
import {snowEventText,snowPlayState} from './snowPlayState.mjs';
const running=new Set();
function drain(){
 for(const t of store.threads){
  if(!(t.snowReplyQueue?.length||t.snowReplyPending)||generating[t.id]||following[t.id]||groupRuns[t.id]||running.has(t.id))continue;
  running.add(t.id);const pending=t.snowReplyQueue?.shift()||t.snowReplyPending;delete t.snowReplyPending;
  const recipient=roleById(pending.targetId);if(t.group&&(!recipient||(Array.isArray(t.members)&&!t.members.includes(pending.targetId)))){running.delete(t.id);flushStore().catch(console.error);continue;}
  (async()=>{await flushStore();await generate(t,undefined,t.group?{speaker:recipient}:{});})().catch(console.error).finally(()=>{running.delete(t.id);if(t.snowReplyQueue?.length||t.snowReplyPending)queueMicrotask(drain)});
 }
}
watch(()=>store.threads.map(t=>[t.id,t.snowReplyPending,t.snowReplyQueue,!!generating[t.id],!!following[t.id],!!groupRuns[t.id]]),drain,{deep:true,immediate:true});
export async function sendSnowEvent(thread,{kind,targetId,name,sourceThreadId,ballId,layers,reason},reply=true){
 if(store.settings.appearance?.theme!=='christmas')throw new Error('玩雪互动只在圣诞主题开放');
 thread=store.threads.find(t=>t.id===thread.id);
 if(!thread)throw new Error('这条对话已不存在，请重新选择');
 if(kind==='throw'&&!roleById(targetId))throw new Error('这位伙伴已不存在，请重新选择');
 const source=store.threads.find(t=>t.id===(sourceThreadId||thread.id)),state=snowPlayState(source?.snowPlay);
 const used=kind==='throw'?(ballId?state.balls.find(b=>b.id===ballId):state.balls[0]):null;
 if(kind==='throw'&&ballId&&!used)throw new Error('这个雪球已不在雪地里');
 if(used)state.balls=state.balls.filter(b=>b.id!==used.id);
 if(used&&source)source.snowPlay=state;
 try{await sendMessage(thread,snowEventText(kind,name,layers,reason),[],{reply:false,snowEvent:{kind,targetId,sourceThreadId:sourceThreadId||thread.id,consumeBall:false,ballSize:used?.size,actor:'user'}});}
 catch(error){if(used&&source){const current=snowPlayState(source.snowPlay);if(!current.balls.some(b=>b.id===used.id))current.balls.unshift(used);source.snowPlay=current;}throw error;}

 await flushMessages();
 if(reply){thread.snowReplyQueue??=[];if(!thread.snowReplyQueue.some(p=>p.targetId===targetId))thread.snowReplyQueue.push({targetId});}
 await flushStore();
}
