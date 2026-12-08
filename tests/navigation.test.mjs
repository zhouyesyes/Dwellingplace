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

import { chatReturnTarget, exitTarget, openChatSettings, inheritChatReturn } from '../src/lib/nav.js';
test('聊天设置退出保留具体会话，普通页面仍回主页',()=>{
  assert.equal(chatReturnTarget('/chat/main/old-thread?mid=message'),'/chat/main/old-thread?mid=message');
  assert.equal(exitTarget({path:'/settings/stickers',query:{returnChat:'/chat/main/old-thread'}}),'/chat/main/old-thread');
  assert.equal(exitTarget({path:'/books',query:{returnChat:'/chat/main/old-thread'}}),'/');
  assert.equal(exitTarget({path:'/settings/media',query:{}}),'/settings');
  for(const invalid of ['https://evil.example/chat/main','//evil.example/chat/main','/settings','/','/chat/main/a/b',null,['/chat/main']])assert.equal(chatReturnTarget(invalid),null);
});
test('设置入口记录实际线程，表情包归属与嵌套设置不丢失',async()=>{
 const calls=[];const router={currentRoute:{value:{path:'/chat/main',fullPath:'/chat/main'}},resolve:()=>({path:'/settings/stickers',query:{owner:'main'},hash:''}),replace:async target=>calls.push(target)};
 await openChatSettings(router,'/settings/stickers?owner=main','old-thread');
 assert.deepEqual(calls[0].query,{owner:'main',returnChat:'/chat/main/old-thread'});
 const from={path:'/settings/apis',query:{returnChat:'/chat/main/old-thread'}};
 assert.deepEqual(inheritChatReturn({path:'/settings/api/new',query:{},hash:''},from).query,{returnChat:'/chat/main/old-thread'});
 assert.equal(inheritChatReturn({path:'/',query:{}},from),null);
 assert.equal(inheritChatReturn({path:'/settings/media',query:{}},{path:'/',query:{}}),null);
 assert.equal(inheritChatReturn({path:'/settings/api/new',query:{returnChat:'/group/group-id'}},from),null);
});


test('详情退回所属列表，列表再回主页；与聊天来源例外互不干扰',()=>{
 for(const [path,target] of [['/read/book','/books'],['/books/talk/book','/books'],['/books/talk/hall','/books'],['/write/project','/write'],['/write/desk','/write'],['/settings/api/new','/settings/apis'],['/settings/mcp/server','/settings/tools'],['/settings/stickers','/settings'],['/books','/'],['/write','/'],['/chat/main/thread','/'],['/settings','/']])assert.equal(exitTarget({path}),target,path);
 const bench={notes:{note:{folder:'child'}},folders:{child:{parent:'parent'},parent:{}}};
 assert.equal(exitTarget({path:'/bench/n/note',params:{id:'note'}},bench),'/bench?f=child');
 assert.equal(exitTarget({path:'/bench',query:{f:'child'}},bench),'/bench?f=parent');
 assert.equal(exitTarget({path:'/bench',query:{f:'parent'}},bench),'/bench');
 assert.equal(exitTarget({path:'/bench/n/missing',params:{id:'missing'}},bench),'/bench');
 assert.equal(exitTarget({path:'/bench',query:{f:'deleted'}},bench),'/bench');
 assert.equal(exitTarget({path:'/bench'},bench),'/');
});
