import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSpecial,parseSpecial,specialDueDate,specialLocalParts, normalizeSpecialTasks, specialChatText} from '../src/lib/dailySpecialCore.mjs';
import worker from '../relay/worker.js';

const spec={events:['今天一起读了书。'],tomorrow:'明天也慢慢来。',title:'晚安橘子',mood:'安静',story:'今天想把杂乱的念头放下来。橘子气泡水的清爽配一点柔软的布丁，像给这一天留一个温柔的句号。',drink:{name:'橘子气泡水',glass:'coupe',color:'#e5b864',topColor:'#fff0c2',garnish:'orange',bubbles:true,ice:true},dessert:{name:'焦糖布丁',kind:'pudding',color:'#c99665',creamColor:'#fff1cf',topping:'cherry'}};
const cfg={v:2,dailySpecial:{enabled:true,roleId:'main',time:'23:59',timeZone:'UTC',since:Date.parse('2026-12-23T12:00Z'),revision:'r1'},roles:[{id:'main',name:'小章鱼',wake:{enabled:false},system:'你是小章鱼，喜欢安静的夜晚。',specialContexts:[{date:'2026-12-23',text:'当天心情是平静；一起读了书。',tasks:[{id:'plan1',text:'读书',done:true},{id:'plan2',text:'散步',done:false}]}],history:[],specialApi:{id:'test',type:'openai',baseUrl:'https://unit.invalid/v1',key:'test-only',model:'test-model'}}]};
class KV {data=new Map();async get(k,format){const v=this.data.get(k);return v==null?null:format==='json'?JSON.parse(v):v}async put(k,v){this.data.set(k,v)}async delete(k){this.data.delete(k)}async list({prefix=""}={}){return {keys:[...this.data.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true,cursor:""}}}
async function env(config=cfg){const KVStore=new KV();await KVStore.put('cfg',JSON.stringify(config));return {KV:KVStore,RELAY_TOKEN:'test-only'}}
async function tick(e,now){const tasks=[];await worker.scheduled({scheduledTime:now},e,{waitUntil:p=>tasks.push(p)});await Promise.all(tasks)}
async function mockFetch(t, fn){const original=globalThis.fetch;globalThis.fetch=fn;t.after(()=>{globalThis.fetch=original})}
function completion(value=spec){return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(value)}}],usage:{prompt_tokens:100,completion_tokens:200}}),{headers:{'content-type':'application/json'}})}

test('插画参数规范化，拒绝代码/不完整小单并保留普通文字',()=>{
 const n=normalizeSpecial({...spec,drink:{...spec.drink,color:'url(javascript:bad)',fill:99},dessert:{...spec.dessert,topping:'<img>'}});
 assert.equal(n.drink.color,'#e5b868');assert.equal(n.drink.fill,.85);assert.equal(n.dessert.topping,'none');
 assert.throws(()=>parseSpecial('一半的JSON {'));assert.throws(()=>normalizeSpecial({...spec,drink:{...spec.drink,glass:'<svg>'}}));
 assert.equal(parseSpecial('```json\n'+JSON.stringify(spec)+'\n```').title,spec.title);
});
test('23:59按配置时区触发，跨午夜仍归原日，启用前不补造历史',()=>{
 const c=cfg.dailySpecial;assert.equal(specialDueDate(c,Date.parse('2026-12-23T23:58Z')),null);
 assert.equal(specialDueDate(c,Date.parse('2026-12-23T23:59Z')),'2026-12-23');
 assert.equal(specialDueDate(c,Date.parse('2026-12-24T00:12Z')),'2026-12-23');
 assert.equal(specialDueDate({...c,enabled:false},Date.parse('2026-12-24T00:12Z')),null);
 assert.equal(specialLocalParts(Date.parse('2026-12-23T15:59Z'),'Asia/Shanghai').time,'23:59');
 assert.equal(specialDueDate({...c,timeZone:'Asia/Shanghai'},Date.parse('2026-12-23T15:59Z')),'2026-12-23');
});
test('真实Worker定时入口在普通唤醒关闭时也能生成，保存跨午夜的原日期且不重复',async t=>{
 const e=await env();let calls=0;await mockFetch(t,async(url,options)=>{calls++;const body=JSON.parse(options.body);assert.equal(body.stream,false);assert.match(body.messages[0].content,/小章鱼/);assert.match(body.messages.at(-1).content,/当天心情是平静/);return completion()});
 const now=Date.parse('2026-12-23T23:59Z');await Promise.all([tick(e,now),tick(e,now)]);
 assert.equal(calls,1);const card=await e.KV.get('daily-special:2026-12-23','json');assert.equal(card.date,'2026-12-23');assert.equal(card.roleId,'main');assert.equal(card.spec.drink.glass,'coupe');
 await tick(e,now+600000);assert.equal(calls,1);
});
test('生成失败有上限，不写假卡；10分钟后重试仍属于前一天',async t=>{
 const e=await env();let calls=0;await mockFetch(t,async()=>{calls++;return new Response('失败',{status:503})});const now=Date.parse('2026-12-23T23:59Z');
 await tick(e,now);assert.equal(await e.KV.get('daily-special:2026-12-23'),null);await tick(e,now+60000);assert.equal(calls,1);
 await tick(e,now+600000);assert.equal(calls,2);await tick(e,now+1200000);assert.equal(calls,2);
 assert.match((await e.KV.get('daily-special-state','json')).error,/503/);
});
test('角色设置变化会丢弃旧请求，新配置仍能生成',async t=>{
 const e=await env();let calls=0;await mockFetch(t,async()=>{calls++;if(calls===1){const c=structuredClone(cfg);c.dailySpecial.revision='r2';await e.KV.put('cfg',JSON.stringify(c))}return completion()});const now=Date.parse('2026-12-23T23:59Z');
 await tick(e,now);assert.equal(await e.KV.get('daily-special:2026-12-23'),null);await tick(e,now+60000);assert.equal(calls,2);assert(await e.KV.get('daily-special:2026-12-23'));
});
test('收件箱与按日读取不受普通唤醒收件箱的ack影响；配置revision不符不可手动生成',async t=>{
 const e=await env();await mockFetch(t,async()=>completion());await tick(e,Date.parse('2026-12-23T23:59Z'));
 const request=(path,body)=>worker.fetch(new Request('https://relay.invalid'+path,{method:body?'POST':'GET',headers:{'X-Relay-Token':'test-only','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),e);
 const inbox=await (await request('/wake/inbox')).json();assert.equal(inbox.dailySpecial.cards.length,1);
 await request('/wake/ack',{ids:[]});const archived=await(await request('/wake/special?date=2026-12-23')).json();assert.equal(archived.card.spec.title,spec.title);
 const stale=await request('/wake/special',{date:'2026-12-23',revision:'stale'});assert.equal(stale.status,409);
});

test('自动关闭仍可由选中的小机手动生成，参数或密码不符时不调用模型',async t=>{
 const c=structuredClone(cfg);c.dailySpecial.enabled=false;const e=await env(c);let calls=0;await mockFetch(t,async()=>{calls++;return completion()});
 const date=specialLocalParts(Date.now(),'UTC').date;
 const req=(token,revision)=>worker.fetch(new Request('https://relay.invalid/wake/special',{method:'POST',headers:{'X-Relay-Token':token,'Content-Type':'application/json'},body:JSON.stringify({date,revision})}),e);
 assert.equal((await req('wrong','r1')).status,401);assert.equal((await req('test-only','old')).status,409);assert.equal(calls,0);
 const r=await req('test-only','r1');assert.equal(r.status,200);const value=await r.json();assert.equal(value.dailySpecial.cards.length,1);assert.equal(calls,1);
 await req('test-only','r1');assert.equal(calls,1);
});
test('不完整JSON不写入小单，已在前端完成的日期不再后台生成',async t=>{
 const e=await env();let calls=0;await mockFetch(t,async()=>{calls++;return new Response(JSON.stringify({choices:[{message:{content:'{"title":"只有一半'}}]}))});
 await tick(e,Date.parse('2026-12-23T23:59Z'));assert.equal(await e.KV.get('daily-special:2026-12-23'),null);assert.match((await e.KV.get('daily-special-state','json')).error,/格式不完整/);
 const c=structuredClone(cfg);c.dailySpecial.completedDates=['2026-12-23'];await e.KV.put('cfg',JSON.stringify(c));await tick(e,Date.parse('2026-12-24T00:10Z'));assert.equal(calls,1);
});

test('模型达到输出上限不落半张卡；无效时间与时区不启动计划',async t=>{
 const e=await env();await mockFetch(t,async()=>new Response(JSON.stringify({choices:[{finish_reason:'length',message:{content:JSON.stringify(spec)}}]})));
 await tick(e,Date.parse('2026-12-23T23:59Z'));assert.equal(await e.KV.get('daily-special:2026-12-23'),null);assert.match((await e.KV.get('daily-special-state','json')).error,/输出上限/);
 assert.equal(specialDueDate({...cfg.dailySpecial,time:'29:90'}),null);assert.equal(specialDueDate({...cfg.dailySpecial,timeZone:'not-a-zone'}),null);
});
test('收件箱没有普通消息更新时仍能取回新小单；相同游标只取状态不重复传正文',async t=>{
 const e=await env();await mockFetch(t,async()=>completion());await tick(e,Date.parse('2026-12-23T23:59Z'));
 const get=async suffix=>(await worker.fetch(new Request('https://relay.invalid/wake/inbox?since=999999'+suffix,{headers:{'X-Relay-Token':'test-only'}}),e)).json();
 const first=await get('');assert.equal(first.items.length,0);assert.equal(first.dailySpecial.cards.length,1);
 const next=await get('&specialSince='+first.dailySpecial.latest);assert.equal(next.dailySpecial.cards.length,0);assert(next.dailySpecial.available);
});

test('Anthropic接口同样生成完整参数，并且不附带搜索或工具',async t=>{
 const c=structuredClone(cfg);c.roles[0].specialApi={id:'cc',type:'anthropic',baseUrl:'https://unit.invalid',key:'test-only',model:'claude-test'};const e=await env(c);
 await mockFetch(t,async(url,options)=>{assert.match(url,/v1\/messages$/);const body=JSON.parse(options.body);assert.equal(body.tools,undefined);return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(spec)}],stop_reason:'end_turn',usage:{input_tokens:50,output_tokens:100}}))});
 await tick(e,Date.parse('2026-12-23T23:59Z'));assert.equal((await e.KV.get('daily-special:2026-12-23','json')).spec.dessert.kind,'pudding');
});

test('小机自主搭配命名、记录今天并留明日一句；系统任务不采用模型伪造的清单',async t=>{
 const e=await env();let prompt='';await mockFetch(t,async(url,options)=>{prompt=JSON.parse(options.body).messages.at(-1).content;return completion({...spec,tasks:[{id:'fake',text:'模型编造任务',done:true}],drink:{...spec.drink,glass:'martini'}})});
 await tick(e,Date.parse('2026-12-23T23:59Z'));
 const card=await e.KV.get('daily-special:2026-12-23','json');
 assert.match(prompt,/自己取一个专属名字/);assert.match(prompt,/任务清单由系统直接读取/);
 assert.equal(card.spec.drink.glass,'martini');assert.deepEqual(card.spec.events,spec.events);assert.equal(card.spec.tomorrow,spec.tomorrow);
 assert.deepEqual(card.tasks,cfg.roles[0].specialContexts[0].tasks);assert.equal(card.spec.tasks,undefined);assert.equal(card.chatReceipt,true);
 assert.match(specialChatText(card),/1\/2 已完成/);assert.match(specialChatText(card),/留给明天：明天也慢慢来/);
 assert.deepEqual(normalizeSpecialTasks([{text:'真任务',done:'true'}]),[{id:'',text:'真任务',done:false}]);
 assert.throws(()=>parseSpecial(JSON.stringify({...spec,tomorrow:''})),/给明天/);
});
