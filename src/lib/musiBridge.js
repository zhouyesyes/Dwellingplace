// 慕斯只通过独立桥接收发；绑定凭证留在本机，不给模型或外部连接器。
import {reactive,watch} from 'vue';
import {get} from 'idb-keyval';
import {store,newRole,roleById,loadMessages,saveMessages,createThread,uid} from '../store/index.js';
import {onLocalChange} from './kv.js';
import {activePath,ROOT} from './tree.js';
export const MUSI='musi';
export const bridgeState=reactive({ready:false,busy:false,error:'',rooms:[],keys:[],presence:null,lastAt:0});
const cursor=new Map(),queues=new Map();let syncing=false,started=false,timer;
async function call(path,{method='GET',body}={}){
 const conf=await get('sync:conf');if(!conf?.device?.token)throw Error('先在「设置 → 多设备同步」绑定这台设备，再管理慕斯桥接');
 const origin=new URL(conf.url).origin;
 const r=await fetch(origin+'/api/bridge/musi/admin'+path,{method,cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(30000),headers:{Authorization:`Bearer ${conf.device.token}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>null);if(!r.ok||!data)throw Object.assign(Error(data?.error?.message||'桥接服务还未就绪，请更新服务器'),{status:r.status,code:data?.error?.code});return data;
}
export async function refreshBridge(){const data=await call('');bridgeState.rooms=data.rooms;bridgeState.keys=data.keys;bridgeState.presence=data.presence;bridgeState.ready=true;bridgeState.error='';return data;}
export const createBridgeKey=async rotate=>call('/keys',{method:'POST',body:{rotate}});
export async function revokeBridgeKey(id){await call('/keys/'+encodeURIComponent(id),{method:'DELETE'});await refreshBridge();}
function ensureMusi(){let r=roleById(MUSI);if(!r){r=newRole({id:MUSI,name:'慕斯',externalAgent:'musi',color:'#cb987d',bubbleColor:'#f6ece4',avatar:null,petKind:'none'});store.roles.push(r);}else if(r.externalAgent!=='musi')throw Error('musi已被另一个角色使用，请先处理身份冲突');return r;}
export async function createBridgeTest(){if(roleById(MUSI)&&roleById(MUSI).externalAgent!=='musi')throw Error('musi身份已被占用');const id=uid();await call('/rooms',{method:'POST',body:{room_id:id,name:'慕斯 · 测试对话',type:'direct',members:['yes','musi']}});const r=ensureMusi(),t=createThread(MUSI);t.id=id;t.title='慕斯 · 测试对话';t.bridgeRoomId=id;t.replyBackend='external';r.lastThreadId=t.id;await refreshBridge();return t;}
export async function inviteBridgeGroup(thread,membersOverride){
 if(!thread?.group)throw Error('只能选择已有群聊');const members=membersOverride||thread.members||['main','crab'];if(members.some(id=>!['main','crab','musi'].includes(id)))throw Error('一期群聊桥接只支持现有章鱼、螃蟹和慕斯');
 ensureMusi();await call('/rooms',{method:'POST',body:{room_id:thread.id,name:thread.title||'客厅',type:'group',members:['yes',...new Set([...members,MUSI])]}});
 thread.bridgeRoomId=thread.id;thread.members=[...new Set([...members,MUSI])];
 // 邀请前的历史不自动导出；只提交从此刻开始的新消息。
 thread.bridgeSince??=Date.now();await refreshBridge();
}
export async function removeBridgeRoom(room){await call('/rooms/'+encodeURIComponent(room.room_id),{method:'DELETE'});const t=store.threads.find(t=>t.id===room.room_id);if(t){delete t.bridgeRoomId;t.members=t.members?.filter(x=>x!==MUSI);}await refreshBridge();}
export async function disconnectMusiBridge(){await call('/disconnect',{method:'POST',body:{}});for(const t of store.threads.filter(bridgeThread)){delete t.bridgeRoomId;t.members=t.members?.filter(x=>x!==MUSI);}await refreshBridge();}
export const externalThread=t=>t?.roleId===MUSI&&roleById(MUSI)?.externalAgent==='musi';
export const bridgeThread=t=>!!t?.bridgeRoomId;
export async function publishBridgeMessage(thread,m){
 if(!bridgeThread(thread)||m.bridgeMessageId||m.bridgeError||m.pending||m.error||!['user','ai'].includes(m.from))return;
 const who=m.from==='user'?'yes':m.who||thread.roleId;if(!['yes','main','crab'].includes(who))return;
 if(m.ts<(thread.bridgeSince||0))return;
 if(m.attachments?.length||m.share||!String(m.text||'').trim()){if(externalThread(thread))throw Error('慕斯桥接一期仅支持文字，图片和文件暂未开放');return;}
 const previous=queues.get(thread.id)||Promise.resolve();
 const next=previous.catch(()=>{}).then(async()=>{
  if(m.bridgeMessageId)return;const all=await loadMessages(thread.id),reply=m.quote?.id&&all.find(x=>x.id===m.quote.id)?.bridgeMessageId;
  const {visibleText}=await import('./chat.js');const content=m.from==='ai'?visibleText(m.text):m.text;if(!content.trim())return;
  const posted=await call('/messages',{method:'POST',body:{room_id:thread.bridgeRoomId,participant_id:who,kind:'text',content,client_msg_id:m.id,mentions:m.mentions||[],reply_to_message_id:reply||null}});
  m.bridgeMessageId=posted.message_id;m.bridgeQueued=false;saveMessages(thread.id);
 }).catch(e=>{
  if([400,409,413].includes(e.status)){m.bridgeQueued=false;m.bridgeError=e.message;(m.notes??=[]).push({bridgeDelivery:true,text:'这条未转交慕斯：'+e.message+'。请另发一条更正消息。'});saveMessages(thread.id);if(!externalThread(thread))return;}
  throw e;
 });queues.set(thread.id,next);return next;
}
export async function sendBridgeText(thread,text,quote=null){
 if(!externalThread(thread)||!bridgeThread(thread))throw Error('先在工具里的「慕斯桥接」创建测试对话');if(!text.trim())return;if(Array.from(text.trim()).length>8000)throw Error('慕斯桥接每条最多8000字，请分段发送');
 const all=await loadMessages(thread.id),path=activePath(all,thread.sel||{}),parent=path.at(-1)?.id||ROOT,m={id:uid(),parentId:parent,from:'user',text:text.trim(),attachments:[],ts:Date.now(),bridgeQueued:true,...(quote?{quote}:{})};all.push(m);thread.sel??={};thread.sel[parent]=m.id;thread.preview=m.text;thread.updatedAt=m.ts;saveMessages(thread.id);await publishBridgeMessage(thread,m);return m;
}
async function pullRoom(thread){
 let after=cursor.get(thread.id)||0;for(let i=0;i<20;i++){
  const requestedRoom=thread.bridgeRoomId;
  const page=await call('/rooms/'+encodeURIComponent(requestedRoom)+'/messages?after='+after+'&limit=200');
  const current=store.threads.find(t=>t.id===thread.id);if(!current?.bridgeRoomId||current.bridgeRoomId!==requestedRoom)return;thread=current;
  const all=await loadMessages(thread.id);let changed=false;
  for(const incoming of page.messages){
   if(all.some(m=>m.bridgeMessageId===incoming.message_id))continue;
   const local=incoming.client_msg_id&&all.find(m=>m.id===incoming.client_msg_id&&((m.from==='user'?'yes':m.who||thread.roleId)===incoming.author.participant_id));if(local){local.bridgeMessageId=incoming.message_id;local.bridgeQueued=false;changed=true;continue;}
   const who=incoming.author.participant_id;if(who!=='musi'&&!externalThread(thread))continue;
   const path=activePath(all,thread.sel||{}),parent=path.at(-1)?.id||ROOT;
   const target=incoming.reply_to_message_id&&all.find(m=>m.bridgeMessageId===incoming.reply_to_message_id);
   const m={id:who==='musi'?'bridge-'+incoming.message_id:incoming.client_msg_id,parentId:parent,from:who==='yes'?'user':'ai',who:who==='yes'?undefined:who,text:incoming.content,ts:Date.parse(incoming.created_at),model:who==='musi'?'Muse':undefined,attachments:[],mentions:incoming.mentions||[],...(target?{quote:{id:target.id,from:target.from,who:target.who,text:target.text?.slice(0,200)||''}}:{}),bridgeMessageId:incoming.message_id};all.push(m);thread.sel??={};thread.sel[parent]=m.id;thread.preview=m.text.slice(0,100);thread.updatedAt=Math.max(thread.updatedAt||0,m.ts);changed=true;
  }
  if(changed)saveMessages(thread.id);after=Number(page.next_cursor)||after;cursor.set(thread.id,after);if(!page.has_more)break;
 }
}
export async function syncBridge(){
 if(syncing||!store.threads.some(bridgeThread))return;syncing=true;
 try{await refreshBridge();for(const t of store.threads.filter(bridgeThread)){
  if(!bridgeState.rooms.some(r=>r.room_id===t.bridgeRoomId&&r.members.some(m=>m.participant_id===MUSI)))continue;
  for(const m of activePath(await loadMessages(t.id),t.sel||{}))await publishBridgeMessage(t,m);
  await pullRoom(t);
 }bridgeState.error='';bridgeState.lastAt=Date.now();}catch(e){bridgeState.error=e.message;}finally{syncing=false;}
}
export function startMusiBridge(){
 if(started)return;started=true;
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>syncBridge(),500);};
 onLocalChange(k=>{if(k.startsWith('msgs:')&&store.threads.some(bridgeThread))schedule();});
 watch(()=>store.threads.filter(bridgeThread).map(t=>[t.id,t.members]),schedule,{deep:true});
 setInterval(()=>{if(!document.hidden)syncBridge();},15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncBridge();});schedule();
}
