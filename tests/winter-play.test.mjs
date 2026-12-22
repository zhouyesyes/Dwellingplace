import test from 'node:test';import assert from 'node:assert/strict';
import {snowCue,createSnowReplyGate} from '../src/lib/winterPlay.mjs';
test('只从实际话语里识别雪仗与堆雪人，否定和代码不触发',()=>{
 for(const s of ['来打雪仗吧！','我向你扔一个雪球。','Let us have a snowball fight.'])assert.equal(snowCue(s),'fight',s);
 for(const s of ['一起堆个雪人吧','不如堆一个雪人','Let us build a snowman.'])assert.equal(snowCue(s),'build',s);
 for(const s of ['不要打雪仗','别堆雪人','今天不想打雪仗','No snowball fight today.','```\n打雪仗\n```','```\n堆雪人','> 来堆雪人吧','`打雪仗`','今天下雪了'])assert.equal(snowCue(s),null,s);
});
test('旧消息、双方指令、流式未完成、错误、分支重放和换主题均不误触发',()=>{
 let now=1000;const gate=createSnowReplyGate(()=>now),old={id:'old',from:'ai',text:'堆雪人',ts:1};let list=[old];const go=(extra={})=>gate.observe({threadId:'one',ready:true,busy:false,messages:list,...extra});
 assert.equal(go(),null);assert.equal(go(),null);
 list.push({id:'user',from:'user',text:'来打雪仗',ts:now});assert.equal(go({busy:true}).mode,'fight');assert.equal(go(),null);
 const ai={id:'live',from:'ai',text:'来打雪仗',ts:now,pending:true};list.push(ai);assert.equal(go({busy:true}),null);delete ai.pending;assert.equal(go({busy:true}),null);assert.equal(go().mode,'fight');assert.equal(go(),null);
 list=[old];assert.equal(go(),null);list.push({id:'imported',from:'ai',text:'堆雪人',ts:2});assert.equal(go(),null);
 list.push({id:'failed',from:'ai',text:'堆雪人',ts:now,error:true});assert.equal(go(),null);
 assert.equal(go({ready:false}),null);assert.equal(go(),null);
 list.push({id:'snowman',from:'ai',text:'一起堆雪人',ts:++now});assert.equal(go().mode,'build');
 assert.equal(go({threadId:'two'}),null);
});

test('生成回复时她的指令也及时触发，否定和历史仍跳过',()=>{
 const gate=createSnowReplyGate(()=>1000),messages=[];const go=()=>gate.observe({threadId:'one',ready:true,busy:true,messages});go();
 messages.push({id:'no',from:'user',text:'不要堆雪人',ts:1000});assert.equal(go(),null);
 messages.push({id:'yes',from:'user',text:'你来丢一个雪球吧',ts:1000});messages.push({id:'pending',from:'ai',pending:true,ts:1000});assert.equal(go().mode,'fight');assert.equal(go(),null);
 messages.push({id:'build',from:'user',text:'给我堆一个雪人',ts:1000});assert.equal(go().mode,'build');assert.equal(go(),null);
});
