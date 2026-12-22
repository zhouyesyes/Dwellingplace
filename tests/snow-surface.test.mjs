import test from 'node:test';import assert from 'node:assert/strict';import {createSnowSurface} from '../src/lib/snowSurface.mjs';
test('积雪边缘变薄，拨雪真实缺失，跨越式滑动连续取雪，恢复有上限',()=>{
 const p=createSnowSurface(),before=[...p.heights];assert.equal(p.height(0),0);assert.equal(p.height(1),0);assert(p.height(.5)>10);
 assert(p.carve(.5)>0);assert.equal(p.height(.5),0);assert.equal(p.height(.1),before[Math.round(.1*95)]);
 p.carve(.2,.8);for(let i=20;i<75;i++)assert.equal(p.heights[i],0);assert(p.heights.every((h,i)=>h>=0&&h<=p.caps[i]));
 assert(p.settle());assert(p.height(.5)>.0&&p.height(.5)<1);for(let i=0;i<100;i++)p.settle();assert.deepEqual(p.heights,p.caps);assert.equal(p.settle(),false);assert(!p.path().includes('NaN'));
});
