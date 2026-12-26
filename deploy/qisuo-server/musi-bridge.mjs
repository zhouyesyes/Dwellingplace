// 慕斯桥接独立账本。设备凭证只管理，外部Key只能扮演musi；不读取原同步数据或私人记忆。
import {readFileSync,writeFileSync,renameSync,mkdirSync,appendFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
const fail=(status,code,message)=>{throw Object.assign(new Error(message),{status,code});};
const hash=s=>createHash('sha256').update(s).digest('hex');
const equal=(a,b)=>typeof a==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const idOK=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const ids=['yes','main','crab','musi'];
const names={yes:'yes',main:'小章鱼',crab:'小螃蟹',musi:'慕斯'};
const author=id=>({participant_id:id,display_name:names[id],type:id==='yes'?'human':id==='musi'?'external_agent':'model_agent'});
const iso=t=>new Date(t).toISOString();
export function createMusiBridge({dir=process.env.DATA_DIR||'/app/data',authorizeOwner,now=Date.now,sendDoorbell}={}) {
 const folder=join(dir,'musi-bridge'),file=join(folder,'state.json'),audit=join(folder,'audit.jsonl');let state;
 const buckets=new Map();
 const load=()=>{
  if(state)return state;
  try{
   const saved=JSON.parse(readFileSync(file,'utf8'));
   if(saved.version!==1||!Number.isSafeInteger(saved.seq)||saved.seq<0||!['rooms','keys','messages','events','acked','delivered'].every(k=>Array.isArray(saved[k])))throw Error('invalid');
   state=saved;
  }catch(e){
   if(e.code!=='ENOENT')throw Error('账本无法读取');
   state={version:1,seq:0,keys:[],rooms:[],messages:[],events:[],acked:[],delivered:[],offered:0,presence:null};
  }
  return state;
 };
 const reserveDoorbell=(draft,event)=>{
  if(!sendDoorbell||!event)return;
  const at=now();
  if(draft.presence?.status==='online'&&draft.presence.until>at)return;
  const recent=(draft.doorbells??[]).filter(entry=>at-entry.at<3600000);
  if(recent.length>=60||recent.some(entry=>entry.room_id===event.room_id&&at-entry.at<60000))return;
  const {type,room_id}=event;
  draft.doorbells=[...recent,{room_id,at}];
  return {type,room_id};
 };
 const change=fn=>{
  const previous=load(),draft=structuredClone(previous),result=fn(draft);
  const doorbell=reserveDoorbell(draft,draft.events[previous.events.length]);
  const json=JSON.stringify(draft);
  if(Buffer.byteLength(json)>64*1024*1024)fail(507,'storage_full','桥接账本已满，请联系管理者');
  mkdirSync(folder,{recursive:true,mode:0o700});const tmp=file+'.tmp';
  try{writeFileSync(tmp,json,{mode:0o600});renameSync(tmp,file);}catch{throw Error('保存失败');}
  state=draft;
  if(doorbell)Promise.resolve().then(()=>sendDoorbell(doorbell)).catch(()=>{
   console.warn('[慕斯门铃] 投递请求失败，事件仍可从 inbox 拉取');
  });
  return result;
 };
 const limit=(name,max)=>{const t=now();for(const [k,v] of buckets)if(t-v.at>=60000)buckets.delete(k);const b=buckets.get(name)||{at:t,n:0};if(b.n>=max)fail(429,'rate_limited','请求太频繁，请稍后再试');b.n++;buckets.set(name,b);};
 const bearer=req=>/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'')?.[1]||'';
 const keyOf=req=>{const token=bearer(req);if(!token||token.length>300)fail(401,'unauthorized','需要有效的桥接Key');const k=load().keys.find(k=>equal(k.hash,hash(token))&&!k.revoked_at&&(!k.expires_at||k.expires_at>now()));if(!k)fail(401,'unauthorized','桥接Key无效或已撤销');return k;};
 const bodyOf=async req=>{const chunks=[];let size=0;for await(const part of req){const buf=Buffer.from(part);size+=buf.length;if(size>128000)fail(413,'body_too_large','请求太大');chunks.push(buf);}try{const b=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');if(!b||Array.isArray(b)||typeof b!=='object')throw Error();return b;}catch{fail(400,'invalid_json','请求应为JSON对象');}};
 const roomOf=(s,id)=>{const r=s.rooms.find(x=>x.room_id===id);if(!r||!r.members.includes('musi'))fail(404,'room_not_found','房间不存在或慕斯不在该房间');return r;};
 const numeric=(v,fallback,max)=>{if(v===null||v===undefined||v==='')return fallback;if(!/^\d+$/.test(String(v))||!Number.isSafeInteger(Number(v))||Number(v)>max)fail(400,'invalid_cursor','游标或数量不正确');return Number(v);};
 const publicRoom=r=>({...r,members:r.members.map(author)});
 const event=(s,r,type,reason,message)=>{
  const e={event_id:randomUUID(),seq:++s.seq,type,trigger_reason:reason,room_id:r.room_id,created_at:iso(now()),...(message?{message,context_messages:s.messages.filter(x=>x.room_id===r.room_id&&!x.deleted_at&&x.message_id!==message.message_id).slice(-20)}:{})};s.events.push(e);return e;
 };
 const addMessage=(s,r,b,who)=>{
  if(b.kind!==undefined&&b.kind!=='text')fail(400,'unsupported_kind','一期仅支持文字消息');
  if(typeof b.content!=='string'||!b.content.trim()||Array.from(b.content).length>8000)fail(400,'invalid_content','正文应为1至8000字');
  if(!idOK(b.client_msg_id))fail(400,'invalid_client_msg_id','需要稳定的client_msg_id');
  if(b.attachment_ids?.length)fail(400,'attachments_not_ready','附件尚未开放，请先发文字');
  const mentions=b.mentions??[];if(!Array.isArray(mentions)||mentions.length>4||mentions.some(x=>!r.members.includes(x)))fail(400,'invalid_mentions','只能@本房间成员');
  const reply=b.reply_to_message_id??null;if(reply!==null&&!s.messages.some(x=>x.message_id===reply&&x.room_id===r.room_id&&!x.deleted_at))fail(400,'invalid_reply','被回复消息不在该房间');
  const wanted={room_id:r.room_id,kind:'text',content:b.content,reply_to_message_id:reply,mentions:[...new Set(mentions)].sort(),attachment_ids:[],participant_id:who};
  const old=s.messages.find(x=>x.room_id===r.room_id&&x.author.participant_id===who&&x.client_msg_id===b.client_msg_id);
  if(old){if(JSON.stringify(old._input)!==JSON.stringify(wanted))fail(409,'idempotency_conflict','该client_msg_id已用于不同内容');return {status:200,message:old};}
  if(s.messages.length>=100000||s.events.length>=100000)fail(507,'storage_full','桥接账本已满，请联系管理者');
  if(who==='yes')r.autonomous_round=0;else r.autonomous_round=(r.autonomous_round||0)+1;
  const msg={message_id:randomUUID(),seq:++s.seq,room_id:r.room_id,author:author(who),kind:'text',content:b.content,reply_to_message_id:reply,mentions:wanted.mentions,attachments:[],created_at:iso(now()),edited_at:null,deleted_at:null,client_msg_id:b.client_msg_id,_input:wanted};s.messages.push(msg);
  const replyToMusi=reply&&s.messages.find(x=>x.message_id===reply)?.author.participant_id==='musi';
  const reason=r.type==='direct'?'direct_message':mentions.includes('musi')?'mention':replyToMusi?'reply_to_musi':null;
  if(who!=='musi'&&reason&&r.autonomous_round<=r.max_autonomous_rounds)event(s,r,'message_created',reason,msg);
  return {status:201,message:msg};
 };
 const publicMessage=m=>{const {_input,...out}=m;return out;};
 const publicEvent=e=>({...e,...(e.message?{message:publicMessage(e.message),context_messages:e.context_messages.map(publicMessage)}:{})});
 const auditLine=(requestId,path,method,status,details={})=>{try{mkdirSync(folder,{recursive:true,mode:0o700});try{if(statSync(audit).size>2000000)renameSync(audit,audit+'.previous');}catch{}appendFileSync(audit,JSON.stringify({at:iso(now()),request_id:requestId,path,method,status,...details})+'\n',{mode:0o600});}catch{ /* 不记录正文或凭证 */ }};
 return {async handle(req,res,path,query,cors={}) {
  const requestId=randomUUID();let auditPath='unknown';
  const send=(status,obj)=>{auditLine(requestId,auditPath,req.method,status,{...(obj?.message_id?{message_id:obj.message_id}:{}),...(Array.isArray(obj?.events)?{event_ids:obj.events.map(e=>e.event_id)}:{}),...(Array.isArray(obj?.messages)?{message_ids:obj.messages.map(m=>m.message_id)}:{})});res.writeHead(status,{...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',...(status===429?{'Retry-After':'60'}:{})});res.end(JSON.stringify(obj));};
  try{
   if(req.method==='OPTIONS'){res.writeHead(204,cors);return res.end();}
   if(path==='/ping')return send(404,{error:{code:'not_found',message:'没有这个接口',request_id:requestId}});
   const admin=path==='/admin'||path.startsWith('/admin/');
   // 未知路径也先鉴权，管理入口不接受外部Key。
   limit('all',1000);let principal;
   const auth=()=>{if(admin){principal=authorizeOwner?.(req);if(!principal)fail(401,'unauthorized','需要已绑定设备凭证');}else{principal=keyOf(req);const scope=req.method==='GET'?'bridge:read':'bridge:write';if(!principal.scopes.includes(scope))fail(403,'forbidden','桥接Key没有所需权限');}};
   auth();limit((admin?'owner:':'key:')+principal.id+':'+(req.method==='GET'?'read':'write'),req.method==='GET'?120:30);
   const b=['POST','PATCH','PUT'].includes(req.method)?await bodyOf(req):{};auth();
   const s=load();
   if(admin){
    auditPath='/admin';
    if(path==='/admin'&&req.method==='GET')return send(200,{participant_id:'musi',keys:s.keys.map(({hash,...k})=>k),rooms:s.rooms.map(publicRoom),presence:s.presence&&s.presence.until>now()?s.presence:null});
    if(path==='/admin/disconnect'&&req.method==='POST'){change(d=>{for(const k of d.keys)k.revoked_at??=iso(now());for(const r of d.rooms)r.members=r.members.filter(x=>x!=='musi');d.presence=null;});return send(200,{ok:true});}
    if(path==='/admin/keys'&&req.method==='POST'){
     const scopes=b.scopes??['bridge:read','bridge:write'];if(!Array.isArray(scopes)||!scopes.length||scopes.some(x=>!['bridge:read','bridge:write'].includes(x)))fail(400,'invalid_scope','权限不正确');
     const secret=randomBytes(32).toString('base64url');const key=change(d=>{if(d.keys.filter(x=>!x.revoked_at&&(!x.expires_at||x.expires_at>now())).length>=5)fail(409,'key_limit','先撤销不用的Key');const k={id:randomUUID(),hash:hash(secret),scopes:[...new Set(scopes)],created_at:iso(now()),revoked_at:null,expires_at:null};if(b.rotate){for(const old of d.keys.filter(x=>!x.revoked_at&&(!x.expires_at||x.expires_at>now())))old.expires_at=now()+600000;}d.keys.push(k);const {hash:_,...pub}=k;return pub;});return send(201,{key,token:secret});
    }
    if(path.startsWith('/admin/keys/')&&req.method==='DELETE'){change(d=>{const k=d.keys.find(x=>x.id===path.slice(12));if(!k)fail(404,'key_not_found','Key不存在');k.revoked_at=iso(now());});return send(200,{ok:true});}
    if(path==='/admin/rooms'&&req.method==='POST'){
     if(!idOK(b.room_id)||!['direct','group'].includes(b.type)||typeof b.name!=='string'||b.name.length>100||!Array.isArray(b.members)||!b.members.includes('yes')||!b.members.includes('musi')||b.members.some(x=>!ids.includes(x))||b.type==='direct'&&b.members.some(x=>!['yes','musi'].includes(x)))fail(400,'invalid_room','房间信息不正确');
     const room=change(d=>{let r=d.rooms.find(x=>x.room_id===b.room_id);const first=!r||!r.members.includes('musi');if(!r){r={room_id:b.room_id,name:b.name,type:b.type,members:[],joined_at:iso(now()),max_autonomous_rounds:6,autonomous_round:0};d.rooms.push(r);}if(r.type!==b.type)fail(409,'room_type_conflict','房间类型不能变更');r.name=b.name;r.members=[...new Set(b.members)];if(first){r.joined_at=iso(now());event(d,r,'room_invited','invitation');}return publicRoom(r);});return send(200,{room});
    }
    if(path.startsWith('/admin/rooms/')&&req.method==='DELETE'){const id=path.slice(13);change(d=>{const r=d.rooms.find(x=>x.room_id===id);if(!r)fail(404,'room_not_found','房间不存在');r.members=r.members.filter(x=>x!=='musi');});return send(200,{ok:true});}
    if(path==='/admin/messages'&&req.method==='POST'){
     if(!['yes','main','crab'].includes(b.participant_id))fail(400,'invalid_author','设备仅能提交本人或已有模型的发言');
     const out=change(d=>{const r=roomOf(d,b.room_id);if(!r.members.includes(b.participant_id))fail(403,'forbidden','作者不在房间');return addMessage(d,r,b,b.participant_id);});return send(out.status,publicMessage(out.message));
    }
    const match=/^\/admin\/rooms\/([^/]+)\/messages$/.exec(path);
    if(match&&req.method==='GET'){const r=s.rooms.find(x=>x.room_id===match[1]);if(!r)fail(404,'room_not_found','房间不存在');const after=numeric(query.get('after'),0,Number.MAX_SAFE_INTEGER),limitN=numeric(query.get('limit'),50,200);if(!limitN)fail(400,'invalid_limit','limit至少为1');const rows=s.messages.filter(x=>x.room_id===r.room_id&&x.seq>after);return send(200,{messages:rows.slice(0,limitN).map(publicMessage),next_cursor:String(rows.slice(0,limitN).at(-1)?.seq||after),has_more:rows.length>limitN});}
    return send(404,{error:{code:'not_found',message:'没有这个管理接口',request_id:requestId}});
   }
   if(path==='/whoami'&&req.method==='GET'){auditPath='/whoami';return send(200,{...author('musi'),scopes:principal.scopes,server_time:iso(now())});}
   if(path==='/rooms'&&req.method==='GET'){auditPath='/rooms';return send(200,{rooms:s.rooms.filter(r=>r.members.includes('musi')).map(publicRoom)});}
   if(path==='/inbox'&&req.method==='GET'){
    auditPath='/inbox';const after=numeric(query.get('after'),0,Number.MAX_SAFE_INTEGER),limitN=numeric(query.get('limit'),50,200);if(!limitN)fail(400,'invalid_limit','limit至少为1');
    const available=s.events.filter(e=>!s.acked.includes(e.event_id)&&s.rooms.some(r=>r.room_id===e.room_id&&r.members.includes('musi')));
    // 游标不能跳过未确认的事件；先把旧事件重投，避免客户端误把拉取当ack。
    const first=available[0];const effective=first&&first.seq<=after?first.seq-1:after;
    const rows=available.filter(e=>e.seq>effective),batch=rows.slice(0,limitN);if(batch.length)change(d=>{d.offered=Math.max(d.offered,batch.at(-1).seq);for(const e of batch)if(!d.delivered.includes(e.event_id))d.delivered.push(e.event_id);});
    return send(200,{events:batch.map(publicEvent),next_cursor:String(batch.at(-1)?.seq||after),has_more:rows.length>limitN});
   }
   if(path==='/ack'&&req.method==='POST'){
    auditPath='/ack';const result=change(d=>{
     let rows;if(b.cursor!==undefined){const cursor=numeric(b.cursor,0,Number.MAX_SAFE_INTEGER);if(cursor>d.offered)fail(400,'invalid_ack','不能确认尚未投递的游标');rows=d.events.filter(e=>e.seq<=cursor&&d.delivered.includes(e.event_id));}else if(Array.isArray(b.event_ids)&&b.event_ids.length<=200){rows=b.event_ids.map(id=>d.events.find(e=>e.event_id===id));if(rows.some(e=>!e||!d.delivered.includes(e.event_id)))fail(400,'invalid_ack','事件不存在或尚未投递');}else fail(400,'invalid_ack','需要cursor或event_ids');
     for(const e of rows)if(!d.acked.includes(e.event_id))d.acked.push(e.event_id);let cursor=0;for(const e of d.events){if(!d.acked.includes(e.event_id))break;cursor=e.seq;}return {acked_cursor:String(cursor)};
    });return send(200,result);
   }
   const history=/^\/rooms\/([^/]+)\/messages$/.exec(path);
   if(history&&req.method==='GET'){
    auditPath='/rooms/:room/messages';const r=roomOf(s,history[1]),after=numeric(query.get('after'),0,Number.MAX_SAFE_INTEGER),before=numeric(query.get('before'),Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),limitN=numeric(query.get('limit'),50,200);if(!limitN)fail(400,'invalid_limit','limit至少为1');const rows=s.messages.filter(x=>x.room_id===r.room_id&&x.seq>after&&x.seq<before);const batch=query.has('before')?rows.slice(-limitN):rows.slice(0,limitN);return send(200,{messages:batch.map(publicMessage),next_cursor:String(batch.at(-1)?.seq||after),has_more:rows.length>limitN});
   }
   if(path==='/messages'&&req.method==='POST'){auditPath='/messages';if('author'in b||'participant_id'in b)fail(400,'author_is_server_defined','作者由Key认定，不能指定');const out=change(d=>addMessage(d,roomOf(d,b.room_id),b,'musi'));return send(out.status,publicMessage(out.message));}
   if(path==='/presence'&&req.method==='POST'){auditPath='/presence';if(!['online','thinking','away'].includes(b.status))fail(400,'invalid_presence','状态不正确');const ttl=numeric(b.ttl_seconds,120,300);if(!ttl)fail(400,'invalid_ttl','TTL至少为1秒');if(b.room_id)roomOf(s,b.room_id);const result=change(d=>(d.presence={status:b.status,room_id:b.room_id||null,until:now()+ttl*1000}));return send(200,{status:result.status,expires_at:iso(result.until)});}
   return send(404,{error:{code:'not_found',message:'没有这个桥接接口',request_id:requestId}});
  }catch(e){return send(e.status||503,{error:{code:e.code||(e.status===401?'unauthorized':e.status===403?'forbidden':'service_unavailable'),message:e.status?e.message:'桥接服务暂不可用，请稍后再试',request_id:requestId}});}
 }};
}
