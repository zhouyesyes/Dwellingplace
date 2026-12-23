import test from 'node:test';import assert from 'node:assert/strict';import {snowPlayState,addSnowBall,dropSnowBall,breakSnowStack,stackSnowBall,snowEventText,snowStackHeight} from '../src/lib/snowPlayState.mjs';import {snowFigureLayout} from '../src/lib/snowFigure.mjs';
const ball=(id,size,x=.24)=>({id,size,x});
test('任意底球位置逐层叠放，保留投放尺寸，两层和三层均成立',()=>{
 let s={balls:[ball('base',32),ball('head',22,.7),ball('top',14,.8)]};
 let r=dropSnowBall(s,'head',{x:.24,bottom:32});assert.equal(r.kind,'stacked');assert.equal(r.state.stacks[0].x,.24);assert.deepEqual(r.state.stack.map(b=>b.size),[32,22]);assert.equal(r.state.balls.length,1);
 r=dropSnowBall(r.state,'top',{x:.24,bottom:52});assert(r.completed);assert.deepEqual(r.state.stack.map(b=>b.size),[32,22,14]);assert.deepEqual(snowFigureLayout(r.state.stack.map(b=>b.size)).circles.map(c=>c.r*2),[32,22,14]);assert.deepEqual(snowPlayState(JSON.parse(JSON.stringify(r.state))),r.state);
});
test('上球大于下球则整座散掉；双击操作可拆除成品；高处无支撑释放会碎',()=>{
 const s={balls:[ball('small',14),ball('big',30,.7),ball('safe',16,.9)]};let r=dropSnowBall(s,'big',{x:.24,bottom:14});assert.equal(r.kind,'collapsed');assert.equal(r.broken.length,2);assert.deepEqual(r.state.balls.map(b=>b.id),['safe']);
 let a={balls:[ball('a',32),ball('b',20)]};a=stackSnowBall(a,'b','a');assert.equal(a.stacks.length,1);r=breakSnowStack(a,'a');assert.equal(r.state.stacks.length,0);assert.equal(r.broken.length,2);
 r=dropSnowBall({balls:[ball('high',20)]},'high',{x:.66,bottom:90});assert.equal(r.kind,'shattered');assert.equal(r.state.balls.length,0);
 r=dropSnowBall({balls:[ball('low',20)]},'low',{x:.66,bottom:8});assert.equal(r.kind,'placed');assert.equal(r.state.balls[0].x,.66);
});
test('多座雪人相互独立，旧固定雪人可迁移，异常与重复物件被归一化',()=>{
 let s={balls:[ball('a',32,.2),ball('b',20,.2),ball('c',30,.8),ball('d',16,.8)]};s=stackSnowBall(s,'b','a');s=stackSnowBall(s,'d','c');assert.deepEqual(s.stacks.map(g=>g.x),[.2,.8]);assert.equal(breakSnowStack(s,'a').state.stacks[0].id,'c');
 const old=snowPlayState({stack:[ball('old',32),ball('old2',20)]});assert.equal(old.stacks[0].x,.5);assert.equal(snowStackHeight(old.stack),50);
 assert.equal(snowPlayState({balls:[ball('x',20),ball('x',24),{id:'bad',size:2,x:NaN}]}).balls.length,1);
 let many={};for(let i=0;i<20;i++)many=addSnowBall(many,ball(String(i),20));assert.equal(many.balls.length,12);
 assert(snowEventText('throw','CC').includes('CC'));assert(!snowEventText('throw','CC').includes('接住'));assert(snowEventText('assembled',null,2).includes('两层'));assert(snowEventText('collapse').includes('散成'));
});
