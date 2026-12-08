import test from 'node:test';
import assert from 'node:assert/strict';
import { goHome } from '../src/lib/nav.js';

test('退出总是替换为主页，不读取历史或根据所在页面寻找父页面', async () => {
  for (const path of ['/chat/main','/group','/read/book','/write/project','/bench/n/note','/bench?f=folder','/settings/api/new','/settings/media','/mail/main','/']) {
    const calls=[];
    const router={
      currentRoute:{value:{path}},
      back:()=>assert.fail('退出不应倒退历史'),
      replace:async target=>{calls.push(target);return 'home';},
    };
    assert.equal(await goHome(router),'home');
    assert.deepEqual(calls,['/'],path);
  }
});
