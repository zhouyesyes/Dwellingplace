import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createMail, runMail } from '../deploy/qisuo-server/mail.mjs';
import { dispatch, penPals } from '../deploy/qisuo-server/mail-worker.mjs';

function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'qisuo-mail-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const app={clientId:'mock',clientSecret:'fixture'};
  writeFileSync(join(dir,'mail-oauth.json'),JSON.stringify({origin:'https://example.invalid',gmail:app,outlook:app}));
  const jobs=[];
  const options={dir,
    authenticate(req) {
      const id=req.headers.authorization;
      if(!['device','other'].includes(id))throw Object.assign(Error(),{status:401});
      return {id};
    },
    async request(url,{body}){
      assert.equal(body.get('code'),'sample');
      assert.ok(body.get('code_verifier'));
      return Response.json({access_token:'mock-access',refresh_token:'mock-refresh',expires_in:3600});
    },
    async run(job){
      jobs.push(job);
      if(job.name==='verify'&&job.access==='invalid') throw Error('内部详情不应回传');
      return {email:job.email||'mock@example.invalid'};
    }
  };
  let api=createMail(options);
  const call=async(path,body,authorization='device',cookie='')=>{
    const req=Readable.from([Buffer.from(JSON.stringify(body||{}))]);
    req.method=body?'POST':'GET';req.headers={authorization,cookie};
    const res={writeHead(status,headers){this.status=status;this.headers=headers;},end(text){this.text=text;}};
    await api.handle(req,res,new URL('https://example.invalid/api/mail/'+path));
    if(res.headers['Content-Type']?.startsWith('application/json'))res.json=JSON.parse(res.text);
    return res;
  };
  return {dir,call,jobs,restart:()=>{api=createMail(options);}};
}

test('授权码先验证再确认，凭据隔离、重启、换绑与解绑', async t=>{
  const {dir,call,jobs,restart}=setup(t);
  const role='main';
  const data={role,provider:'qq',code:'fixture-pass',email:'test@qq.com'};
  assert.equal((await call('start',data,'')).status,401);
  assert.equal((await call('start',{...data,email:'test@163.com'})).status,400);
  assert.ok(!(await call('start',{...data,code:'invalid'})).text.includes('内部详情'));
  const first=await call('start',data);
  assert.deepEqual(jobs.map(j=>j.name),['verify','verify']);
  const proof={role,ticket:first.json.ticket};
  assert.equal((await call('confirm',proof,'other')).status,410);
  assert.equal((await call('confirm',{...proof,role:'crab'})).status,410);
  const bound=(await call('confirm',proof)).json;
  assert.equal(bound.tools.length,8);
  assert.ok(!JSON.stringify(bound).includes(data.code));
  assert.equal((await call('confirm',proof)).json.secret,bound.secret);
  const file=readdirSync(join(dir,'mail')).find(x=>x.endsWith('.bin'));
  assert.ok(!readFileSync(join(dir,'mail',file)).includes(data.code));
  restart();
  const msg={id:1,method:'tools/call',params:{name:'get_profile'}};
  const bearer='Bearer '+bound.secret;
  assert.equal((await call('mcp/main',msg,bearer)).status,200);
  assert.equal((await call('mcp/crab',msg,bearer)).status,401);
  const alt=(await call('start',{...data,provider:'163',email:'test@163.com'})).json;
  const next=(await call('confirm',{role,ticket:alt.ticket})).json;
  assert.equal((await call('mcp/main',msg,bearer)).status,401);
  assert.equal((await call('unbind',{role,id:bound.id})).status,409);
  assert.equal((await call('unbind',{role,id:next.id})).status,200);
  assert.equal((await call('mcp/main',msg,'Bearer '+next.secret)).status,401);
});
for(const provider of ['gmail','outlook'])test(provider+' 官方授权回调与确认', async t=>{
  const {call}=setup(t);
  const role='main';
  const {ticket}=(await call('start',{role,provider})).json;
  const start=await call('authorize?state='+ticket);
  const login=new URL(start.headers.Location);
  assert.equal(login.hostname,provider==='gmail'?'accounts.google.com':'login.microsoftonline.com');
  assert.equal(login.searchParams.get('code_challenge_method'),'S256');
  assert.equal(login.searchParams.get('redirect_uri'),'https://example.invalid/api/mail/callback/'+provider);
  assert(!login.searchParams.has('client_secret'));
  const callback='callback/'+provider+'?state='+ticket+'&code=sample';
  const cookie=start.headers['Set-Cookie'].split(';')[0];
  assert.equal((await call(callback)).status,403);
  assert.equal((await call('confirm',{role,ticket})).status,409);
  assert.equal((await call(callback,null,'',cookie)).status,200);
  assert.equal((await call(callback,null,'',cookie)).status,403);
  assert.deepEqual((await call('status',{role,ticket})).json,{phase:'ready',email:'mock@example.invalid'});
  const res=await call('confirm',{role,ticket});
  assert.equal(res.status,200);
  assert(!res.text.includes('mock-refresh')&&!res.text.includes('mock-access'));
});
test('取消授权后不能确认，不会创建邮箱连接',async t=>{
  const {call}=setup(t);
  const role='main';
  const {ticket}=(await call('start',{role,provider:'gmail'})).json;
  await call('cancel',{role,ticket});
  assert.equal((await call('confirm',{role,ticket})).status,410);
});
test('笔友聚合不包含自己和通知邮件',()=>{
  const date=new Date().toISOString(),email='self@example.invalid';
  const pals=penPals([{from:email,to:'a@example.invalid',date},{from:'a@example.invalid',to:email,date,unread:true},{from:'noreply@example.invalid',to:email,date}],email,90);
  assert.equal(pals.length,1); assert.equal(pals[0].sent,1); assert.equal(pals[0].unread,1);
});
test('邮件进程拒绝错误的邮件编号，无需连接真实服务',async()=>{
  await assert.rejects(runMail({provider:'qq',name:'read_email',args:{id:'bad..'}}),/编号/);
});
test('微软和 Google 邮箱读取、写信使用模拟接口',async t=>{
  const logs=[];
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch=async(url,opts)=>{
    logs.push([url,opts]);
    if(url.endsWith('profile'))return Response.json({emailAddress:'user@example.invalid'});
    if(url.includes('labels/INBOX'))return Response.json({messagesUnread:3});
    if(url.includes('mailFolders/inbox'))return Response.json({unreadItemCount:3});
    return Response.json({mail:'user@example.invalid'});
  };
  for(const provider of ['outlook','gmail']){
    const job={provider,email:'user@example.invalid',access:'sample'};
    assert.equal((await dispatch({...job,name:'get_profile'})).unread_in_inbox,3);
    assert((await dispatch({...job,name:'send_email',args:{to:'friend@example.invalid',subject:'标题',body:'正文'}})).sent);
    const [url,opt]=logs.at(-1);
    assert(url.endsWith(provider==='gmail'?'messages/send':'sendMail'));
    assert.equal(opt.method,'POST');
  }
});
