import test from 'node:test';
import assert from 'node:assert/strict';
import {appearanceTheme, seasonalTokens} from '../src/lib/seasonTheme.mjs';
import {contrast} from '../src/lib/colorPalette.mjs';
test('旧设置与未知主题沿用默认，不覆盖原配色',()=>{
 for(const value of [undefined,null,'default','unknown']){assert.equal(appearanceTheme(value),'default');assert.equal(seasonalTokens(value),null);}
});
test('圣诞浅深色正文、卡片和点缀均可读',()=>{
 for(const dark of [false,true]){
  const t=seasonalTokens('christmas',dark);
  for(const bg of ['--shell-paper','--card']){
   assert(contrast(t['--text'],t[bg])>=4.5);
   assert(contrast(t['--text-2'],t[bg])>=4.5);
   assert(contrast(t['--accent'],t[bg])>=3);
  }
 }
});
