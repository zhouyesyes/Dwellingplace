import test from 'node:test';
import assert from 'node:assert/strict';
import {avatarDescriptors,avatarQuery,resolveAvatarQuery} from '../src/lib/avatarReferenceCore.mjs';
const role={id:'main',name:'小章鱼',avatar:'a',me:{name:'小续',avatar:'unused'},avatars:[{id:'one',name:'晴天',img:'a'},{id:'two',name:'困了',img:'b'}]};
const profile={userName:'主人',avatar:'u',color:'#fff'};
const ds=()=>avatarDescriptors(role,profile);
test('当前双方与命名库索引匹配实际全局用户头像',()=>{
 assert.equal(ds().length,4);assert.equal(ds()[0].libraryName,'晴天');assert.equal(ds()[1].img,'u');
 for(const q of ['我的头像','小章鱼的头像','我现在的头像'])assert.equal(resolveAvatarQuery(q,ds()).matches[0].img,'a');
 for(const q of ['小续的头像','主人的头像','对方的头像'])assert.equal(resolveAvatarQuery(q,ds()).matches[0].img,'u');
 for(const q of ['头像 困了','头像库里的「困了」','困了的头像','困了'])assert.equal(resolveAvatarQuery(q,ds()).matches[0].img,'b');
 assert.equal(resolveAvatarQuery('我们的头像',ds()).matches.length,2);
});
test('名字精确匹配，不让近似、未知或重复名字读错图',()=>{
 assert(avatarQuery('困了',ds()));assert(!avatarQuery('今天好累',ds()));
 assert.equal(resolveAvatarQuery('头像 困',ds()).matches.length,0);
 assert.equal(resolveAvatarQuery('螃蟹的头像',ds()).matches.length,0);
 const duplicate=avatarDescriptors({...role,avatars:[...role.avatars,{id:'three',name:'困了',img:'c'}]},profile);
 assert.equal(resolveAvatarQuery('头像 困了',duplicate).reason,'ambiguous');
 const collision=avatarDescriptors({...role,avatars:[...role.avatars,{id:'person-name',name:'小续',img:'c'}]},profile);
 assert.equal(resolveAvatarQuery('小续的头像',collision).reason,'ambiguous');
 assert.equal(resolveAvatarQuery('头像库 小续',collision).matches[0].img,'c');
 const sameNames=avatarDescriptors({...role,name:'小续'},profile);
 assert.equal(resolveAvatarQuery('小续的头像',sameNames).reason,'ambiguous');
});
test('换图改名保留稳定资料ID，删除图库不串到另一个角色',()=>{
 const before=ds(),after=avatarDescriptors({...role,name:'章鱼',avatar:'b',avatars:[{id:'two',name:'晚安',img:'b'}]},profile);
 assert.equal(before[0].id,after[0].id);assert.equal(after[0].libraryName,'晚安');assert.equal(after[0].img,'b');
 assert.equal(before.find(d=>d.name==='困了').id,after.find(d=>d.subject==='library').id);
 assert.equal(resolveAvatarQuery('头像 晴天',after).matches.length,0);
 assert.notEqual(before[0].id,avatarDescriptors({...role,id:'crab'},profile)[0].id);
 assert.equal(avatarDescriptors({...role,avatar:null},{})[1].img,null);
});
