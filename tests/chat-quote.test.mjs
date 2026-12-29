import test from 'node:test';
import assert from 'node:assert/strict';
import { makeQuote, resolveQuote } from '../src/lib/chatQuote.js';

const msgs=[
  {id:'a',from:'user',text:'今天没有看到星星'},
  {id:'b',from:'ai',who:'main',text:'晚安\n\n明天会有星星'},
  {id:'c',from:'ai',who:'cc',text:'星星'},
  {id:'d',from:'user',text:'星星',groupLines:true},
];
const find=key=>resolveQuote(key,msgs,'main',s=>s.split('\n\n'));
test('按说话人选中气泡，兼容旧引用',()=>{
  assert.deepEqual(find('自己|星星'),{id:'b',from:'ai',who:'main',text:'明天会有星星'});
  assert.equal(find('对方｜星星').id,'c');
  assert.equal(find('对方|今天没有').id,'a');
  assert.equal(find('「晚安」').id,'b');
});
test('无法定位时不伪造引用或按前缀误引',()=>{
  assert.equal(find('自己|今天没有'),null);
  assert.equal(find('对方|'),null);
  assert.equal(find('今天没有看到星星但明天可以'),null);
});
test('长消息保留被引用片段，附件不会被误标为语音',()=>{
  assert(makeQuote({text:'一'.repeat(100)+'月亮'},null,'月亮').text.includes('月亮'));
  assert.equal(makeQuote({attachments:[{kind:'image'}]}).text,'[图片]');
});
