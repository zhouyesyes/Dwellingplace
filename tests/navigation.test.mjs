import test from 'node:test';
import assert from 'node:assert/strict';
import {goBack,navigationArea} from '../src/lib/nav.js';
const check=(path,back,fallback)=>{
 const calls=[];globalThis.window={history:{state:{back}}};
 goBack({currentRoute:{value:{path}},back:()=>calls.push('back'),replace:p=>calls.push(p)},fallback);
 return calls;
};
test('阅读与书架是同一区域，群聊与聊天是同一区域',()=>{
 assert.equal(navigationArea('/read/book'),'books');assert.equal(navigationArea('/group/room'),'chat');
});
test('区域内可以返回，跨区返回不回到旧页面',()=>{
 assert.deepEqual(check('/read/book','/books','/books'),['back']);
 assert.deepEqual(check('/write/project','/books','/write'),['/write']);
});
test('顶层与聊天回主页，直接打开详情有明确的返回位置',()=>{
 assert.deepEqual(check('/chat/main','/chat/crab','/'),['/']);
 assert.deepEqual(check('/settings','/settings/tools','/settings'),['/']);
 assert.deepEqual(check('/read/book',null,'/books'),['/books']);
});
