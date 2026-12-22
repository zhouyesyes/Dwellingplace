import test from 'node:test';
import assert from 'node:assert/strict';
import {appearanceTheme, seasonalTokens, seasonalMarkers} from '../src/lib/seasonTheme.mjs';
import {contrast} from '../src/lib/colorPalette.mjs';
test('旧设置与未知主题沿用默认，不覆盖原配色',()=>{
 for(const value of [undefined,null,'default','unknown']){assert.equal(appearanceTheme(value),'default');assert.equal(seasonalTokens(value),null);}
});
test('圣诞浅深色正文、卡片和点缀均可读',()=>{
 for(const dark of [false,true]){
  const t=seasonalTokens('christmas',dark);
  for(const bg of ['--shell-paper','--card','--holiday-chat','--holiday-chat-alt']){
   assert(contrast(t['--text'],t[bg])>=4.5);
   assert(contrast(t['--text-2'],t[bg])>=4.5);
   if(!bg.startsWith('--holiday-chat'))assert(contrast(t['--accent'],t[bg])>=3);
  }
 }
});

test('不同圣诞入口使用不同素材且索引都在两张图集中',()=>{
 const icons=Object.values(seasonalMarkers);
 assert.equal(new Set(icons).size,icons.length);
 assert(icons.every(i=>Number.isInteger(i)&&i>=0&&i<18));
 for(const name of ['Shared spaces','Chat settings','Library','Co-writing','Workbench','Tidepool','Memory','Letters','Mailbox','Settings','Persona','Summary','Stickers','Voice & drawing','Wake-up','Switch conversation','Desktop pet'])assert(name in seasonalMarkers);
});
