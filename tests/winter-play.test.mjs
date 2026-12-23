import test from 'node:test';import assert from 'node:assert/strict';
import {snowCue,snowIntent,createSnowReplyGate} from '../src/lib/winterPlay.mjs';
test('只从实际话语里识别雪仗与堆雪人，否定和代码不触发',()=>{
 for(const s of ['来打雪仗吧！','我向你扔一个雪球。','Let us have a snowball fight.'])assert.equal(snowCue(s),'fight',s);
 for(const s of ['一起堆个雪人吧','不如堆一个雪人','Let us build a snowman.'])assert.equal(snowCue(s),'build',s);
 for(const s of ['不要打雪仗','别堆雪人','今天不想打雪仗','No snowball fight today.','```\n打雪仗\n```','```\n堆雪人','> 来堆雪人吧','`打雪仗`','今天下雪了'])assert.equal(snowCue(s),null,s);
});
test('旧消息、双方指令、流式未完成、错误、分支重放和换主题均不误触发',()=>{
 let now=1000;const gate=createSnowReplyGate(()=>now),old={id:'old',from:'ai',text:'堆雪人',ts:1};let list=[old];const go=(extra={})=>gate.observe({threadId:'one',ready:true,busy:false,messages:list,...extra});
 assert.equal(go(),null);assert.equal(go(),null);
 list.push({id:'user',from:'user',text:'我来打雪仗',ts:now});assert.equal(go({busy:true}).mode,'fight');assert.equal(go(),null);
 const ai={id:'live',from:'ai',text:'我来打雪仗',ts:now,pending:true};list.push(ai);assert.equal(go({busy:true}),null);delete ai.pending;assert.equal(go({busy:true}),null);assert.equal(go().mode,'fight');assert.equal(go(),null);
 list=[old];assert.equal(go(),null);list.push({id:'imported',from:'ai',text:'堆雪人',ts:2});assert.equal(go(),null);
 list.push({id:'failed',from:'ai',text:'堆雪人',ts:now,error:true});assert.equal(go(),null);
 assert.equal(go({ready:false}),null);assert.equal(go(),null);
 list.push({id:'snowman',from:'ai',text:'一起堆雪人',ts:++now});assert.equal(go().mode,'build');
 assert.equal(go({threadId:'two'}),null);
});

test('生成回复时她的指令也及时触发，否定和历史仍跳过',()=>{
 const gate=createSnowReplyGate(()=>1000),messages=[];const go=()=>gate.observe({threadId:'one',ready:true,busy:true,messages});go();
 messages.push({id:'no',from:'user',text:'不要堆雪人',ts:1000});assert.equal(go(),null);
 messages.push({id:'yes',from:'user',text:'我来丢一个雪球吧',ts:1000});messages.push({id:'pending',from:'ai',pending:true,ts:1000});assert.equal(go().mode,'fight');assert.equal(go(),null);
 messages.push({id:'build',from:'user',text:'我来堆一个雪人',ts:1000});assert.equal(go().mode,'build');assert.equal(go(),null);
});

test('区分说话人、受话人和动作目标，叫他做要等回复',()=>{
 for(const [text,from,actor,wait] of [
 ['你丢个雪球','user','peer',true],['我让他丢雪球','user','peer',true],['给我堆个雪人','user','peer',true],
 ['我自己想丢雪球','user','user',false],['我向你扔一个雪球','user','user',false],['我丢你一个雪球','user','user',false],['我来堆雪人','user','user',false],
 ['我丢你一个雪球','ai','peer',false],['我向你扔雪球','ai','peer',false],['你来丢雪球','ai','user',false],['你让我丢雪球','ai','peer',false],['我们一起堆雪人','user','both',false],
 ]){const cue=snowIntent(text,from);assert.equal(cue.actor,actor,text);assert.equal(cue.waitForReply,wait,text);}
 const gate=createSnowReplyGate(()=>1000),messages=[];const go=(busy=false)=>gate.observe({threadId:'one',ready:true,busy,messages});let id=0;const add=(from,text,extra={})=>messages.push({id:String(++id),from,text,ts:1000,...extra});go();
 add('user','你来丢雪球');assert.equal(go(true),null);
 add('ai','好，接招！',{pending:true});assert.equal(go(true),null);delete messages.at(-1).pending;assert.equal(go().actor,'peer');assert.equal(go(),null);
 add('user','我来丢你一个雪球');assert.equal(go().actor,'user');assert.equal(go(),null);
 add('user','帮我堆个雪人');assert.equal(go(),null);add('ai','今天不想。');assert.equal(go(),null);
 add('user','你来丢雪球');go();add('ai','今天先聊聊其它事情');assert.equal(go(),null);
 add('user','你来丢雪球');go();add('ai','网络失败',{error:true});assert.equal(go(),null);add('ai','好呀');assert.equal(go(),null);
});

test('物件提示不重复造雪人，投掷记录保留执行方，接住与回扔分开',()=>{
 assert.equal(snowIntent('我接住了你的雪球！','ai').action,'catch');assert.equal(snowIntent('我没接住你的雪球','ai'),null);
 const g=createSnowReplyGate(()=>1000),messages=[];const go=()=>g.observe({threadId:'x',ready:true,busy:false,messages});go();
 messages.push({id:'built',from:'user',text:'我堆成了一个雪人',ts:1000,snowEvent:{kind:'assembled'}});assert.equal(go(),null);
 messages.push({id:'throw',from:'user',text:'我丢你一个雪球',ts:1000,snowEvent:{kind:'throw',consumeBall:false}});const cue=go();assert.equal(cue.actor,'user');assert.equal(cue.consumeBall,false);assert.equal(go(),null);
});
