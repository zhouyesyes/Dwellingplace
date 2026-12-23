import test from 'node:test';import assert from 'node:assert/strict';import {snowPlayState,addSnowBall,stackSnowBall,snowEventText} from '../src/lib/snowPlayState.mjs';
test('滚出的雪球按独立物件保存，三球可逐个组装，刷新快照不丢不重复',()=>{
 let s=snowPlayState();for(let i=0;i<3;i++)s=addSnowBall(s,{id:String(i),x:.4+i*.1,size:15+i*6});assert.equal(s.balls.length,3);
 const saved=JSON.parse(JSON.stringify(s));let p=stackSnowBall(saved,'1');assert.equal(p.balls.length,2);assert.equal(p.stack.length,1);p=stackSnowBall(p,'0');p=stackSnowBall(p,'2');assert.equal(p.stack.length,3);assert.equal(p.balls.length,0);assert.equal(stackSnowBall(p,'2').stack.length,3);assert.deepEqual(snowPlayState(JSON.parse(JSON.stringify(p))),p);assert.equal(s.stack.length,0);
});
test('事件内容明确已扔出但不假冒对方接住，物件有边界与数量上限',()=>{
 assert(snowEventText('throw','CC').includes('CC'));assert(!snowEventText('throw','CC').includes('接住'));let s={balls:[],stack:[]};for(let i=0;i<20;i++)s=addSnowBall(s,{id:String(i),x:2,size:40});assert.equal(s.balls.length,12);assert(s.balls.every(b=>b.x<=.96&&b.size<=32));assert.equal(snowPlayState({balls:[{id:'x',x:NaN,size:1}]}).balls.length,0);
});
