// 雪地互动识别双方本次说的话；代码块、引用和否定句不作邀请。
export function snowIntent(text,from='ai') {
 const source=String(text||'').replace(/```[\s\S]*?(?:```|$)/g,'').replace(/`[^`]*`/g,'').replace(/^\s*>.*$/gm,'');
 const actions=/(堆(?:一[个只]|个|只)?(?:小|大)?雪人|打雪仗|(?:扔|丢|抛)(?:给你|向你|你|给我|向我|我)?(?:一[个团]|个|团)?雪球|build(?:ing)?\s+(?:a\s+)?snowman|snowball\s+fight|throw(?:ing)?\s+(?:a\s+)?snowball)/gi;
 for(const match of source.matchAll(actions)) {
  const prefix=source.slice(Math.max(0,match.index-24),match.index).split(/[。！？!?\n]/).at(-1).replace(/要不|不如/g,'');
  if(/(?:不想|不要|不能|不许|别|暂不|先不|不再|不会|不用|停止|暂停|不).{0,5}$/.test(prefix)||/\b(?:don't|do not|not|stop|no)\b.{0,18}$/i.test(prefix))continue;
  const speaker=from==='user'?'user':'peer',listener=from==='user'?'peer':'user';
  const clause=source.slice(Math.max(0,match.index-40),match.index).split(/[，,。！？!?；;\n]/).at(-1);
  let actor=speaker;
  if(/一起|咱们|我们|let.?s|together/i.test(clause+match[0]))actor='both';
  else if(/(?:给我|帮我|替我).{0,6}$/.test(clause))actor=listener;
  else {
   const subjects=[...clause.replace(/(?:向|朝|对着|冲着|往|给|帮|替)(?:我|你|他|ta|章鱼|螃蟹)/g,'').matchAll(/我|你|他|ta|章鱼|螃蟹|\bI\b|\byou\b/gi)];
   const subject=subjects.at(-1)?.[0]?.toLowerCase();
   if(subject)actor=/^(我|i)$/.test(subject)?speaker:/^(你|you)$/.test(subject)?listener:'peer';
   else if(from==='user')actor='peer';
  }
  return {mode:/堆|build/i.test(match[0])?'build':'fight',actor,waitForReply:from==='user'&&actor==='peer'};
 }
 if(from==='ai'&&!/不|没|别/.test(source)&&/接住(?:了)?(?:你(?:的)?|这[个只]|那[个只])?(?:小)?雪球/.test(source))return{mode:'fight',actor:'peer',action:'catch'};
 return null;
}
export function snowCue(text){return snowIntent(text)?.mode||null;}
export function createSnowReplyGate(now=()=>Date.now()) {
 let thread=null,initialized=false,since=0,request=null,seen=new Set(),inFlight=new Set();
 return {observe({threadId,ready,busy,messages=[]}){
  if(thread!==threadId){thread=threadId;initialized=false;request=null;seen.clear();inFlight.clear();}
  if(!ready){initialized=false;request=null;return null;}
  const last=messages.at(-1);
  if(!initialized){initialized=true;since=now();seen=new Set(messages.filter(m=>!m.pending&&!m.streaming).map(m=>m.id));if(last?.from==='ai'&&(last.pending||last.streaming))inFlight.add(last.id);return null;}
  // 回复正在生成时，也及时接住她刚发送的指令。
  const user=messages.findLast(m=>m.from==='user'&&!seen.has(m.id));
  if(user?.id){
   seen.add(user.id);request=null;
   if(!user.error&&!user.pending&&Number.isFinite(user.ts)&&user.ts>=since){
    if(['assembled','collapse'].includes(user.snowEvent?.kind))return null;
    const intent=user.snowEvent?.kind==='throw'?{mode:'fight',actor:'user',targetId:user.snowEvent.targetId,ballSize:user.snowEvent.ballSize,consumeBall:user.snowEvent.consumeBall!==false&&(!user.snowEvent.sourceThreadId||user.snowEvent.sourceThreadId===threadId)}:snowIntent(user.text,'user');
    if(intent?.waitForReply)request=intent;
    else if(intent)return{...intent,messageId:user.id,from:'user'};
   }
  }
  if(!last?.id)return null;
  if(busy||last.pending||last.streaming){if(last.from==='ai'&&(last.pending||last.streaming))inFlight.add(last.id);return null;}
  if(seen.has(last.id))return null;
  seen.add(last.id);if(seen.size>2000)seen.delete(seen.values().next().value);
  const live=inFlight.delete(last.id);
  if(last.from!=='ai')return null;
  if(last.error||last.incomplete||(!live&&(!Number.isFinite(last.ts)||last.ts<since))){request=null;return null;}
  const asked=request;request=null;
  const intent=snowIntent(last.text,'ai');
  // 叫ta做的事等ta回应；拒绝或无关回复不替ta执行。
  const accepted=asked&&!/(?:不想|不要|不能|不行|不丢|不扔|不堆|不会|没法|拒绝|\bno\b|can't|cannot|won't)/i.test(last.text||'')&&/(?:好|来啦|来了|接招|那我|这就|收到|没问题|可以|当然|给你|一起|sure|yes|okay|ok)/i.test(last.text||'');
  const cue=intent||(accepted?asked:null);
  return cue?{...cue,messageId:last.id,who:last.who,from:'ai'}:null;
 }};
}
