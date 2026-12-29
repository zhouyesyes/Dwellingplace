// 每个请求单独运行。凭据仅走进程间消息，不进命令行或环境变量。
import { pathToFileURL } from 'node:url';

const MAX_SOURCE=3*1024*1024;
const limit=(v, fallback, max)=>Math.min(max,Math.max(1,Math.floor(Number(v)||fallback)));
function reject(message){throw Object.assign(Error(message),{safe:message});}
const clean=s=>String(s||'').replace(/[\r\n]/g,' ').trim();
const address=s=>(clean(s).match(/<([^<>]+)>/)?.[1]||clean(s)).toLowerCase();
const recipients=s=>clean(s).split(',').map(address).filter(Boolean);
const display=a=>a?.address ? (a.name ? clean(a.name).replaceAll(',',' ')+' <'+a.address+'>' : a.address) : '';
const addresses=arr=>(arr||[]).map(display).filter(Boolean).join(', ');
const clip=text=>String(text||'').slice(0,15000);
function outgoing(a){
  const to=recipients(a.to), cc=recipients(a.cc);
  if(!to.length || !clean(a.subject) || typeof a.body!=='string' || !a.body.trim() ||
    [...to,...cc].some(s=>!/^([^\s<>@,;]+)@([^\s<>@,;]+)$/.test(s))) reject('请检查收件地址、主题和正文');
  return {to,cc,subject:clean(a.subject),text:a.body,disableFileAccess:true,disableUrlAccess:true};
}
function reply(m,body){
  return {...outgoing({to:m.replyTo||m.from,subject:/^re:/i.test(m.subject)?m.subject:'Re: '+m.subject,body}),
    inReplyTo:clean(m.messageId),references:clean(m.messageId)};
}
export function penPals(messages,email,days){
  const list=new Map();
  for(const m of messages){
    if(!(Date.parse(m.date)>=Date.now()-days*86400000)) continue;
    const sent=address(m.from)===email.toLowerCase();
    for(const who of sent?m.to.split(','):[m.from]){
      const key=address(who);
      if(!key.includes('@')||key===email.toLowerCase()||/no-?reply|mailer-daemon|notification/i.test(key))continue;
      const p=list.get(key)||{email:key,name:who.split('<')[0].trim()||key,sent:0,received:0,unread:0};
      if(sent)p.sent++;else{p.received++;if(m.unread)p.unread++;}
      if(!p.last || Date.parse(m.date)>Date.parse(p.last))Object.assign(p,{last:m.date,last_from_me:sent,last_subject:m.subject,last_id:m.id,preview:m.preview||''});
      list.set(key,p);
    }
  }
  return [...list.values()].sort((a,b)=>Date.parse(b.last)-Date.parse(a.last));
}

// API 目标固定，拒绝重定向。响应超限即停止，避免下载超大邮件和附件。
async function api(base,job,path,opt={}){
  const r=await fetch(base+path,{...opt,redirect:'error',signal:AbortSignal.timeout(18000),
    headers:{Authorization:'Bearer '+job.access,'Content-Type':'application/json',...opt.headers}});
  if(!r.ok){
    if([401,403].includes(r.status))reject('授权已失效或权限不足，请重新绑定');
    if(r.status===429)reject('邮箱请求太频繁，请稍后重试');
    reject('邮箱服务未能确认操作，请核对邮箱及权限（'+r.status+'）');
  }
  if(!r.body)return {};
  const chunks=[];
  let size=0;
  for await(const data of r.body){
    if((size+=data.length)>5*1024*1024)reject('邮件太大，请到邮箱官网查看');
    chunks.push(data);
  }
  return size?JSON.parse(Buffer.concat(chunks).toString()):{};
}
const post=body=>({method:'POST',body:JSON.stringify(body)});
const graphAddr=items=>addresses((items||[]).map(x=>x.emailAddress));
const graphBrief=m=>({id:m.id,from:graphAddr([m.from].filter(Boolean)),to:graphAddr(m.toRecipients),subject:m.subject||'',
  date:m.sentDateTime||m.receivedDateTime,unread:!m.isRead,preview:(m.bodyPreview||'').slice(0,160)});
async function outlook(j){
  const {name,args:a}=j;
  const get=(path,opt)=>api('https://graph.microsoft.com/v1.0/me',j,path,opt);
  const id='/messages/'+encodeURIComponent(a.id);
  if(name==='get_profile'){
    const me=await get('?$select=mail,userPrincipalName');
    const inbox=await get('/mailFolders/inbox?$select=unreadItemCount');
    return {email:me.mail||me.userPrincipalName,unread_in_inbox:inbox.unreadItemCount};
  }
  if(name==='send_email'){
    const mail=outgoing(a), to=arr=>arr.map(address=>({emailAddress:{address}}));
    await get('/sendMail',post({message:{subject:mail.subject,body:{contentType:'Text',content:mail.text},toRecipients:to(mail.to),ccRecipients:to(mail.cc)}}));
    return {sent:true};
  }
  if(name==='reply_email'){await get(id+'/reply',post({comment:a.body}));return {replied:true};}
  if(name==='mark_read'){await get(id,{...post({isRead:a.read!==false}),method:'PATCH'});return {ok:true};}
  if(name==='archive_email'){await get(id+'/move',post({destinationId:'archive'}));return {archived:true};}
  if(name==='read_email'){
    const m=await get(id+'?$select=id,from,toRecipients,ccRecipients,subject,sentDateTime,isRead,body',{headers:{Prefer:'outlook.body-content-type="text"'}});
    return {...graphBrief(m),cc:graphAddr(m.ccRecipients),body:clip(m.body?.content)};
  }
  const params=new URLSearchParams({$top:j.max,$select:'id,from,toRecipients,subject,sentDateTime,isRead,bodyPreview'});
  if(j.query==='is:unread') params.set('$filter','isRead eq false');
  else if(j.query) params.set('$search',JSON.stringify(j.query));
  else params.set('$orderby','sentDateTime desc');
  const folders=j.pals?['inbox','sentitems']:['inbox'];
  const result=[];
  for(const folder of folders)result.push(...(await get('/mailFolders/'+folder+'/messages?'+params)).value.map(graphBrief));
  return result;
}
async function parseSource(source){
  if(!source || source.length>MAX_SOURCE)reject('邮件太大或已移动，请到邮箱官网查看');
  const {simpleParser}=await import('mailparser');
  const m=await simpleParser(source,{skipTextToHtml:true,skipImageLinks:true,maxHtmlLengthToParse:MAX_SOURCE});
  return {body:clip(m.text),cc:m.cc?.text||'',attachments:m.attachments.map(x=>x.filename).filter(Boolean)};
}
function gmailBrief(m){
  const field=k=>m.payload?.headers?.find(h=>h.name.toLowerCase()===k)?.value||'';
  return {id:m.id,from:field('from'),to:field('to'),replyTo:field('reply-to'),messageId:field('message-id'),
    date:new Date(Number(m.internalDate)).toISOString(),subject:field('subject'),preview:(m.snippet||'').slice(0,160),unread:m.labelIds?.includes('UNREAD')};
}
async function gmail(j){
  const {args:a,name}=j;
  const get=(path,opt)=>api('https://gmail.googleapis.com/gmail/v1/users/me/',j,path,opt);
  const path='messages/'+encodeURIComponent(a.id);
  if(name==='get_profile'){
    const profile=await get('profile'), inbox=await get('labels/INBOX');
    return {email:profile.emailAddress,unread_in_inbox:inbox.messagesUnread};
  }
  if(name==='send_email'||name==='reply_email'){
    const parent=name==='reply_email'?await get(path+'?format=metadata'):null;
    const mail=parent?reply(gmailBrief(parent),a.body):outgoing(a);
    const {createTransport}=await import('nodemailer');
    const {message}=await createTransport({streamTransport:true,buffer:true,newline:'windows'}).sendMail({...mail,from:j.email});
    await get('messages/send',post({raw:message.toString('base64url'),threadId:parent?.threadId}));
    return parent?{replied:true}:{sent:true};
  }
  if(name==='mark_read'||name==='archive_email'){
    const change=name==='archive_email'?{removeLabelIds:['INBOX']}:a.read===false?{addLabelIds:['UNREAD']}:{removeLabelIds:['UNREAD']};
    await get(path+'/modify',post(change));return {ok:true};
  }
  if(name==='read_email'){
    const meta=await get(path+'?format=metadata');
    if(meta.sizeEstimate>MAX_SOURCE) reject('邮件太大，请到邮箱官网查看');
    const raw=await get(path+'?format=raw');
    return {...gmailBrief(meta),...await parseSource(Buffer.from(raw.raw,'base64url'))};
  }
  const q=j.pals?'newer_than:'+j.days+'d {in:inbox in:sent}':'in:inbox '+j.query;
  const list=await get('messages?'+new URLSearchParams({q,maxResults:j.max}));
  const rows=list.messages||[], result=[];
  for(let i=0;i<rows.length;i+=5){
    const batch=await Promise.all(rows.slice(i,i+5).map(m=>get('messages/'+encodeURIComponent(m.id)+'?format=metadata')));
    result.push(...batch.map(gmailBrief));
  }
  return result;
}

async function imapMail(j){
  const {name,args:a,email}=j;
  const domain=j.provider==='qq'?'qq.com':'163.com', auth={user:email,pass:j.access};
  async function smtp(mail){
    const {createTransport}=await import('nodemailer');
    const transport=createTransport({host:'smtp.'+domain,port:465,secure:true,auth,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000});
    try{
      if(!mail)return await transport.verify();
      await transport.sendMail({...mail,from:email});
      return {sent:true};
    }finally{transport.close();}
  }
  if(name==='send_email')return smtp(outgoing(a));
  const {ImapFlow}=await import('imapflow');
  const client=new ImapFlow({host:'imap.'+domain,port:993,secure:true,auth,logger:false,disableAutoIdle:true,
    clientInfo:{name:'Qisuo',version:'1.0',vendor:'Qisuo'},connectionTimeout:10000,socketTimeout:20000,maxLiteralSize:MAX_SOURCE+1024});
  client.on('error',()=>{});
  try{
    await client.connect();
    if(name==='verify'){await client.status('INBOX',{unseen:true});await smtp();return {email};}
    if(name==='get_profile')return {email,unread_in_inbox:(await client.status('INBOX',{unseen:true})).unseen};
    const folders=j.pals||name==='archive_email'?await client.list():[];
    const sent=folders.find(f=>f.specialUse==='\\Sent'||/^(Sent( Messages| Items)?|已发送|已发邮件)$/i.test(f.path));
    const brief=(m,box)=>({id:box.uidValidity+'-'+m.uid,from:addresses(m.envelope.from),to:addresses(m.envelope.to),
      replyTo:addresses(m.envelope.replyTo),messageId:m.envelope.messageId,subject:m.envelope.subject||'',
      date:new Date(m.internalDate).toISOString(),unread:!m.flags?.has('\\Seen'),preview:''});
    const fields={uid:true,flags:true,internalDate:true,envelope:true};
    if(j.pals||name==='search_emails'){
      const rows=[];
      for(const folder of ['INBOX',...(j.pals&&sent?[sent.path]:[])]){
        const box=await client.mailboxOpen(folder,{readOnly:true});
        if(!box.exists)continue;
        let range=Math.max(1,box.exists-j.max+1)+':*', uid=false;
        if(j.query){
          const matches=await client.search(j.query==='is:unread'?{seen:false}:{text:j.query},{uid:true});
          if(!matches?.length)continue;
          range=matches.slice(-j.max);uid=true;
        }
        for(const m of await client.fetchAll(range,fields,{uid}))if(m.envelope) rows.push(brief(m,box));
      }
      return rows;
    }
    const box=await client.mailboxOpen('INBOX');
    const [valid,uid]=String(a.id).split('-');
    if(!/^\d+-[1-9]\d*$/.test(a.id)||valid!==String(box.uidValidity))reject('邮件编号已过期，请重新搜索');
    const options={uid:true};
    if(name==='mark_read'){
      const ok=a.read===false?await client.messageFlagsRemove(uid,['\\Seen'],options):await client.messageFlagsAdd(uid,['\\Seen'],options);
      if(!ok)reject('未能更改已读状态');return {ok:true};
    }
    if(name==='archive_email'){
      const dest=folders.find(f=>f.specialUse==='\\Archive'||/^(Archive|归档)$/i.test(f.path));
      if(!dest || !client.capabilities.has('MOVE'))reject('邮箱未提供归档文件夹或移动功能');
      if(!await client.messageMove(uid,dest.path,options))reject('归档失败');return {archived:true};
    }
    const m=await client.fetchOne(uid,{...fields,size:true},options);
    if(!m)reject('找不到这封邮件');
    const row=brief(m,box);
    if(name==='reply_email'){await smtp(reply(row,a.body));return {replied:true};}
    if(m.size>MAX_SOURCE)reject('邮件太大，请到邮箱官网查看');
    const data=await client.fetchOne(uid,{source:{start:0,maxLength:MAX_SOURCE}},options);
    return {...row,...await parseSource(data.source)};
  } finally {client.close();}
}
export async function dispatch(job) {
  const {args:a={},name}=job;
  const pals=name==='list_pen_pals';
  const j={...job,args:a,pals,days:limit(a.days,90,365),max:pals?50:limit(a.max,10,20),query:name==='search_emails'?clean(a.query).slice(0,300):''};
  if(a.id && (!/^[a-zA-Z0-9_=+/-]+$/.test(a.id)||a.id.length>1024))reject('邮件编号不正确');
  const value=await (j.provider==='outlook'?outlook(j):j.provider==='gmail'?gmail(j):imapMail(j));
  if(!Array.isArray(value))return value;
  const rows=value.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,j.max);
  return pals?penPals(rows,j.email,j.days):rows;
}
if(process.send && process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.once('message',async job=>{
    let response;
    try{response={result:await dispatch(job)};}
    catch(e){response={error:e.safe||(job.name==='verify'?'连接失败，请检查客户端授权码、IMAP 和 SMTP 开关及服务器网络。':'邮件操作未确认，请检查连接和已发送文件夹，避免重复发送。')};}
    process.send(response,()=>process.exit(0));
  });
}
