import test from 'node:test';
import assert from 'node:assert/strict';
import {dominantColor,paletteTokens,paletteFromSeed,contrast,coverTextColor} from '../src/lib/colorPalette.mjs';
test('取色忽略透明点，保留彩色主体，纯黑白背景仍可取色',()=>{
 assert.equal(dominantColor(new Uint8ClampedArray([30,90,130,255,30,90,130,255,255,255,255,255,255,0,0,0])),'#1e5a82');
 assert.equal(dominantColor(new Uint8ClampedArray([255,255,255,255])),'#ffffff');
 assert.equal(dominantColor(new Uint8ClampedArray([0,0,0,255])),'#000000');
});
test('浅深主题及极端自选卡片色都保留正文对比度',()=>{
 for(const dark of [false,true])for(const paper of ['#ffffff','#000000','#889988','#123456'])for(const card of ['#ffffff','#000000','#ffeedd']){
  const t=paletteTokens({paper,card,accent:'#e88c64'},dark);
  assert(contrast(t['--text'],t['--shell-paper'])>=4.5);
  assert(contrast(t['--text'],t['--card'])>=4.5);
 }
});
test('背景主色生成淡色页面，封面文字计算包含渐隐后的页面底色',()=>{
 const t=paletteTokens(paletteFromSeed('#102234'));assert(contrast(t['--text'],t['--bg'])>=4.5);
 assert.equal(coverTextColor('#102234','#ffffff',1),'#ffffff');
 assert.equal(coverTextColor('#102234','#ffffff',0),'#000000');
});
