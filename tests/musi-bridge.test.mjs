import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createMusiBridge} from '../deploy/qisuo-server/musi-bridge.mjs';
import {createMusiDoorbell} from '../deploy/qisuo-server/musi-doorbell.mjs';
async function fixture(t,sendDoorbell){const dir=await mkdtemp(join(tmpdir(),'qmusi-'));let time=Date.parse('2026-12-25T00:00:00Z'),owner=true;
 const authorizeOwner=req=>{if(!owner||req.headers.authorization!=='Bearer owner')throw Object.assign(Error('未绑定'),{status:401});return {id:'owner'};};
 const makeBridge=()=>createMusiBridge({dir,authorizeOwner,now:()=>time,sendDoorbell});
 let bridge=makeBridge();const server=createServer((req,res)=>{const u=new URL(req.url,'http://localhost');bridge.handle(req,res,u.pathname,u.searchParams);});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});});
 const request=async(path,token='owner',method='GET',body)=>{const r=await fetch(base+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,headers:r.headers,json:await r.json()};};
 const key=async scopes=>(await request('/admin/keys','owner','POST',scopes?{scopes}:{})).json.token;
 const room=async(id='test',type='direct',members=['yes','musi'])=>request('/admin/rooms','owner','POST',{room_id:id,type,name:id,members});
 const message=async(id,text='你好',extra={})=>request('/admin/messages','owner','POST',{room_id:'test',participant_id:'yes',client_msg_id:id,content:text,...extra});
 return {dir,request,key,room,message,advance:n=>time+=n,restart:()=>{bridge=makeBridge();},revokeOwner:()=>owner=false};}
test('身份与权限隔离，独立Key不进状态或审计；无公开ping',async t=>{const f=await fixture(t),key=await f.key();await f.room();await f.message('audit-test','不要进审计的私聊正文');assert.equal((await f.request('/whoami',key)).json.participant_id,'musi');assert.equal((await f.request('/whoami','bad')).status,401);assert.equal((await f.request('/admin',key)).status,401);assert.equal((await f.request('/rooms/private/messages',key)).status,404);assert.equal((await f.request('/ping')).status,404);const read=await f.key(['bridge:read']);assert.equal((await f.request('/messages',read,'POST',{})).status,403);assert.equal((await f.request('/messages',key,'POST',{author:{participant_id:'yes'}})).status,400);const state=await readFile(join(f.dir,'musi-bridge/state.json'),'utf8'),audit=await readFile(join(f.dir,'musi-bridge/audit.jsonl'),'utf8');assert(!state.includes(key));assert(!audit.includes(key));assert(!audit.includes('不要进审计的私聊正文'));f.revokeOwner();assert.equal((await f.request('/admin')).status,401);});
test('私聊事件重投、游标分页与幂等ack，重启保留消息和确认',async t=>{const f=await fixture(t),key=await f.key();await f.room();const posted=await f.message('client-1','中文消息🍪');assert.equal(posted.status,201);const first=await f.request('/inbox?limit=1',key);assert.equal(first.json.events[0].type,'room_invited');assert(first.json.has_more);let r=await f.request('/inbox?after='+first.json.next_cursor,key);assert.equal(r.json.events[0].event_id,first.json.events[0].event_id);await f.request('/ack',key,'POST',{cursor:first.json.next_cursor});r=await f.request('/inbox',key);assert.equal(r.json.events.length,1);assert.equal(r.json.events[0].message.author.participant_id,'yes');assert.equal(r.json.events[0].message.content,'中文消息🍪');assert.equal(r.json.events[0].trigger_reason,'direct_message');assert(!JSON.stringify(r.json).includes('_input'));const cursor=r.json.next_cursor;assert.equal((await f.request('/ack',key,'POST',{cursor})).status,200);assert.equal((await f.request('/ack',key,'POST',{cursor})).status,200);assert.equal((await f.request('/ack',key,'POST',{cursor:'999999'})).status,400);f.restart();assert.equal((await f.request('/inbox',key)).json.events.length,0);assert.equal((await f.request('/rooms/test/messages',key)).json.messages[0].content,'中文消息🍪');});
test('同一房间重试不重复，冲突409；慕斯自己的消息不触发自己',async t=>{const f=await fixture(t),key=await f.key();await f.room();const body={room_id:'test',content:'我来了',kind:'text',client_msg_id:'musi-1',mentions:[]};const [a,b]=await Promise.all([f.request('/messages',key,'POST',body),f.request('/messages',key,'POST',body)]);assert.deepEqual([a.status,b.status].sort(),[200,201]);assert.equal(a.json.message_id,b.json.message_id);assert.equal(a.json.author.participant_id,'musi');assert.equal((await f.request('/messages',key,'POST',{...body,content:'不同内容'})).status,409);const inbox=await f.request('/inbox',key);assert.equal(inbox.json.events.length,1);const history=await f.request('/rooms/test/messages',key);assert.equal(history.json.messages.length,1);assert.equal((await f.request('/messages',key,'POST',{...body,client_msg_id:'musi-2',mentions:['outside']})).status,400);});
test('群聊只有结构化@或回复才通知，历史不跨房间，加入撤回立即生效',async t=>{const f=await fixture(t),key=await f.key();await f.room('group','group',['yes','main','crab','musi']);await f.message('plain','慕斯这个名字出现在正文里',{room_id:'group'});let inbox=await f.request('/inbox',key);assert.equal(inbox.json.events.length,1);await f.message('mention','请过来',{room_id:'group',mentions:['musi']});inbox=await f.request('/inbox',key);assert.equal(inbox.json.events.at(-1).trigger_reason,'mention');assert.deepEqual(inbox.json.events.at(-1).message.mentions,['musi']);assert.equal(inbox.json.events.at(-1).context_messages.length,1);const reply=(await f.request('/messages',key,'POST',{room_id:'group',content:'收到',client_msg_id:'musi-reply'})).json;await f.message('reply','接着说',{room_id:'group',reply_to_message_id:reply.message_id});assert.equal((await f.request('/inbox',key)).json.events.at(-1).trigger_reason,'reply_to_musi');await f.room();assert.equal((await f.message('bad-ref','错误引用',{reply_to_message_id:reply.message_id})).status,400);await f.request('/admin/rooms/group','owner','DELETE');assert.equal((await f.request('/rooms/group/messages',key)).status,404);assert(!(await f.request('/rooms',key)).json.rooms.some(r=>r.room_id==='group'));assert(!(await f.request('/inbox',key)).json.events.some(e=>e.room_id==='group'));});
test('无人参与时自主轮次刹车，yes发言恢复；限流、presence TTL、撤销轮换',async t=>{const f=await fixture(t),key=await f.key();await f.room('group','group',['yes','main','musi']);for(let n=0;n<8;n++)await f.message('auto-'+n,'机器发言',{room_id:'group',participant_id:'main',mentions:['musi']});let inbox=(await f.request('/inbox',key)).json;assert.equal(inbox.events.filter(e=>e.type==='message_created').length,6);await f.message('human','我来了',{room_id:'group',mentions:['musi']});inbox=(await f.request('/inbox',key)).json;assert.equal(inbox.events.at(-1).message.author.participant_id,'yes');assert.equal((await f.request('/presence',key,'POST',{status:'thinking',room_id:'group',ttl_seconds:2})).status,200);f.advance(3000);assert.equal((await f.request('/admin')).json.presence,null);const rotated=await f.request('/admin/keys','owner','POST',{rotate:true});f.advance(601000);assert.equal((await f.request('/whoami',key)).status,401);const newKey=rotated.json.token;assert.equal((await f.request('/whoami',newKey)).status,200);const id=rotated.json.key.id;await f.request('/admin/keys/'+id,'owner','DELETE');assert.equal((await f.request('/whoami',newKey)).status,401);const rate=await f.key();let last;for(let n=0;n<121;n++)last=await f.request('/whoami',rate);assert.equal(last.status,429);assert.equal(last.headers.get('retry-after'),'60');});
test('未投递的事件不能按ID确认，空收件箱200，长消息和附件明确拒绝',async t=>{const f=await fixture(t),key=await f.key();assert.equal((await f.request('/inbox',key)).status,200);assert.deepEqual((await f.request('/inbox',key)).json.events,[]);await f.room();await f.message('first');const state=JSON.parse(await readFile(join(f.dir,'musi-bridge/state.json'),'utf8'));assert.equal((await f.request('/ack',key,'POST',{event_ids:[state.events[0].event_id]})).status,400);assert.equal((await f.message('long','字'.repeat(8001))).status,400);assert.equal((await f.request('/messages',key,'POST',{room_id:'test',content:'附件',client_msg_id:'att',attachment_ids:['fake']})).status,400);assert.equal((await f.request('/rooms/test/messages?limit=-1',key)).status,400);});

test('状态账本损坏时失败关闭，不重新开放或返回底层路径',async t=>{const f=await fixture(t),key=await f.key();const {writeFile}=await import('node:fs/promises');await writeFile(join(f.dir,'musi-bridge/state.json'),'broken');f.restart();const r=await f.request('/whoami',key);assert.equal(r.status,503);assert(!JSON.stringify(r.json).includes(f.dir));});
test('再次轮换不能让已过期Key复活',async t=>{const f=await fixture(t),first=await f.key();await f.request('/admin/keys','owner','POST',{rotate:true});f.advance(601000);assert.equal((await f.request('/whoami',first)).status,401);await f.request('/admin/keys','owner','POST',{rotate:true});assert.equal((await f.request('/whoami',first)).status,401);});
test('格式不符但JSON有效的账本也持续失败关闭，不缓存错误结构',async t=>{const f=await fixture(t),key=await f.key(),file=join(f.dir,'musi-bridge/state.json');const {writeFile}=await import('node:fs/promises'),saved=JSON.parse(await readFile(file,'utf8'));saved.version=99;await writeFile(file,JSON.stringify(saved));f.restart();assert.equal((await f.request('/whoami',key)).status,503);assert.equal((await f.request('/whoami',key)).status,503);});
test('移除外部住户一次撤销所有Key和全部房间授权，外部Key不能自调管理接口',async t=>{const f=await fixture(t),a=await f.key(),b=await f.key();await f.room();await f.room('group','group',['yes','main','musi']);assert.equal((await f.request('/admin/disconnect',a,'POST',{})).status,401);assert.equal((await f.request('/admin/disconnect','owner','POST',{})).status,200);assert.equal((await f.request('/whoami',a)).status,401);assert.equal((await f.request('/whoami',b)).status,401);const state=(await f.request('/admin')).json;assert(state.rooms.every(r=>!r.members.some(m=>m.participant_id==='musi')));});

test('门铃随落盘事件触发，五条私聊合并，邮件只带事件与房间', async t => {
 const emails=[];
 const sendDoorbell=createMusiDoorbell({
  apiKey:'test-key',from:'sender@example.com',to:'musi@example.com',
  fetchImpl:async (url,options)=>{
   assert.equal(url,'https://api.resend.com/emails');
   emails.push(JSON.parse(options.body));
   return new Response(null,{status:202});
  },
 });
 const f=await fixture(t,sendDoorbell),key=await f.key();
 await f.room();
 assert.equal(emails[0].text,'event=room_invited room_id=test');
 f.advance(60000);
 for(let n=0;n<5;n++)assert.equal((await f.message('burst-'+n,'这段正文只留在 inbox')).status,201);
 f.restart();
 assert.equal((await f.message('burst-0','这段正文只留在 inbox')).status,200);
 await f.message('another');
 assert.equal(emails.length,2);
 assert.deepEqual(emails[1],{
  from:'sender@example.com',to:['musi@example.com'],subject:'[栖所门铃] 有新事件',
  text:'event=message_created room_id=test',
 });
 assert.equal((await f.request('/inbox',key)).json.events.length,7);
});

test('仅结构化群通知会响铃，在场抑制，发送失败时照常写入 inbox', async t => {
 const sent=[];
 const f=await fixture(t,event=>{sent.push(event);throw Error('provider unavailable');}),key=await f.key();
 await f.room('group','group');
 f.advance(60000);
 await f.message('plain','慕斯',{room_id:'group'});
 const reply=(await f.request('/messages',key,'POST',{room_id:'group',client_msg_id:'musi-own',content:'在'})).json;
 assert.equal(sent.length,1);
 await f.request('/presence',key,'POST',{status:'online',ttl_seconds:2});
 await f.message('online','在吗',{room_id:'group',mentions:['musi']});
 assert.equal(sent.length,1);
 f.advance(2000);
 assert.equal((await f.message('reply','回复',{room_id:'group',reply_to_message_id:reply.message_id})).status,201);
 f.advance(60000);
 await f.message('mention','提到',{room_id:'group',mentions:['musi']});
 assert.deepEqual(sent.map(e=>e.type),['room_invited','message_created','message_created']);
 assert.deepEqual((await f.request('/inbox',key)).json.events.map(e=>e.trigger_reason),['invitation','mention','reply_to_musi','mention']);
});

test('不同房间共用滚动一小时限额，重启保留额度，超限时 inbox 照常写入', async t => {
 const sent=[];
 const f=await fixture(t,event=>sent.push(event)),key=await f.key();
 for(let n=0;n<60;n++){
  if(n&&n%20===0)f.advance(60000);
  await f.room('room-'+n);
 }
 f.restart();
 await f.room('overflow');
 assert.equal(sent.length,60);
 assert.equal((await f.request('/inbox?limit=100',key)).json.events.length,61);
 f.advance(3480000);
 await f.message('after-limit','额度恢复',{room_id:'overflow'});
 assert.equal(sent.length,61);
});
