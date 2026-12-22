import test from 'node:test';import assert from 'node:assert/strict';import {floatingRect} from '../src/lib/floatingBounds.mjs';
test('悬浮歌词在手机/平板/键盘视口内保留边距',()=>{
 for(const view of [{width:390,height:844},{width:1180,height:900},{x:12,y:200,width:320,height:300}])for(const width of [210,300,1200])for(const position of [{x:0,y:0},{x:1,y:1},{x:-5,y:7},null,{x:NaN,y:Infinity}]){
  const r=floatingRect(view,width,200,position);assert(r.left>=(view.x||0)+8);assert(r.left+r.width<=(view.x||0)+view.width-8+1e-8);assert(r.top>=(view.y||0)+8);assert(r.top+200<=(view.y||0)+view.height-8+1e-8);
 }
});
