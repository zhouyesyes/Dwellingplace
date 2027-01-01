import test from "node:test";
import assert from "node:assert/strict";
import { mapViewport } from "../src/lib/mapViewport.js";
const view = {width:390,height:500,offsetTop:0,offsetLeft:0,scale:1};
test("可视区已扣除软键盘时贴底，无额外空隙",()=>{
  for (const width of [390,820]) {
    const result = mapViewport({...view,width});
    assert.equal(result.height,500);
  }
});
test("键盘覆盖网页时只扣一次，不把浮动键盘当作整行",()=>{
  const keyboard = {width:390,top:500,bottom:844,height:344};
  assert.equal(mapViewport({...view,height:844},keyboard).height,500);
  assert.equal(mapViewport(view,keyboard).height,500);
  assert.equal(mapViewport({...view,height:844},{...keyboard,width:180}).height,844);
});
test("键盘或辅助栏高度改变时跟随可见底边，保留滚动偏移",()=>{
  for (const height of [500,440,844]) {
    const result = mapViewport({...view,height,offsetTop:32});
    assert.equal(result.top + result.height,32+height);
  }
});
