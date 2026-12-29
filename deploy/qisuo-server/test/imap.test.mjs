import test from 'node:test';
import assert from 'node:assert/strict';
import { ImapFlow } from 'imapflow';
import { createTransport } from 'nodemailer';
import { dispatch } from '../mail-worker.mjs';

for (const provider of ['qq','163']) test(provider+' 验证、查信、读信和大邮件保护', async t=>{
  const domain=provider+'.com', email='fixture@'+domain;
  const call=(name,args={})=>dispatch({provider,name,email,access:'mock-only',args});
  const client=ImapFlow.prototype;
  const smtp=Object.getPrototypeOf(createTransport({port:465,secure:true}).transporter);
  const verify=t.mock.method(smtp,'verify',async function(){
    assert.equal(this.options.host,'smtp.'+domain);
    assert.equal(this.options.secure,true);
    return true;
  });
  const send=t.mock.method(smtp,'send',()=>{throw Error('验证时不应发信');});
  t.mock.method(client,'connect',async function(){
    assert.equal(this.options.host,'imap.'+domain);
    assert.equal(this.options.secure,true);
  });
  t.mock.method(client,'close',()=>{});
  t.mock.method(client,'status',async()=>({unseen:4}));
  t.mock.method(client,'mailboxOpen',async()=>({exists:100,uidValidity:99n}));
  const row={uid:42,internalDate:new Date(),envelope:{from:[{address:'sender@example.invalid'}],subject:'测试'},flags:new Set()};
  t.mock.method(client,'fetchAll',async range=>{
    assert.equal(range,'81:*');
    return [row];
  });
  let downloads=0, size=100;
  t.mock.method(client,'fetchOne',async(uid,fields)=>{
    assert.equal(uid,'42');
    if(!fields.source)return {...row,size};
    downloads++;
    return {source:Buffer.from('Content-Type: text/plain; charset=UTF-8\r\n\r\n模拟邮件')};
  });
  assert.equal((await call('verify')).email,email);
  assert.equal(verify.mock.callCount(),1);
  assert.equal(send.mock.callCount(),0);
  assert.equal((await call('get_profile')).unread_in_inbox,4);
  const [m]=await call('search_emails',{max:100});
  assert.equal(m.id,'99-42');
  assert.equal(m.from,'sender@example.invalid');
  assert.equal((await call('read_email',{id:m.id})).body.trim(),'模拟邮件');
  size=4*1024*1024;
  await assert.rejects(call('read_email',{id:m.id}),/太大/);
  await assert.rejects(call('read_email',{id:'98-42'}),/过期/);
  assert.equal(downloads,1);
});
