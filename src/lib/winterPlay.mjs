// 雪地互动识别双方本次说的话；代码块、引用和否定句不作邀请。
export function snowCue(text) {
 const source=String(text||'').replace(/```[\s\S]*?(?:```|$)/g,'').replace(/`[^`]*`/g,'').replace(/^\s*>.*$/gm,'');
 const actions=/(堆(?:一[个只]|个|只|小)?雪人|打雪仗|(?:扔|丢|抛)(?:一[个团]|个|团)?雪球|build(?:ing)?\s+(?:a\s+)?snowman|snowball\s+fight|throw(?:ing)?\s+(?:a\s+)?snowball)/gi;
 for(const match of source.matchAll(actions)) {
  const prefix=source.slice(Math.max(0,match.index-24),match.index).split(/[。！？!?\n]/).at(-1).replace(/要不|不如/g,'');
  if(/(?:不想|不要|不能|不许|别|暂不|先不|不再|不会|不用|停止|暂停|不).{0,5}$/.test(prefix)||/\b(?:don't|do not|not|stop|no)\b.{0,18}$/i.test(prefix))continue;
  return /堆|build/i.test(match[0])?'build':'fight';
 }
 return null;
}
export function createSnowReplyGate(now=()=>Date.now()) {
 let thread=null,initialized=false,since=0,seen=new Set(),inFlight=new Set();
 return {observe({threadId,ready,busy,messages=[]}){
  if(thread!==threadId){thread=threadId;initialized=false;seen.clear();inFlight.clear();}
  if(!ready){initialized=false;return null;}
  const last=messages.at(-1);
  if(!initialized){initialized=true;since=now();seen=new Set(messages.filter(m=>!m.pending&&!m.streaming).map(m=>m.id));if(last?.from==='ai'&&(last.pending||last.streaming))inFlight.add(last.id);return null;}
  // 回复正在生成时，也及时接住她刚发送的指令。
  const user=messages.findLast(m=>m.from==='user'&&!seen.has(m.id));
  if(user?.id){seen.add(user.id);if(!user.error&&!user.pending&&Number.isFinite(user.ts)&&user.ts>=since){const mode=snowCue(user.text);if(mode)return{mode,messageId:user.id,from:'user'};}}
  if(!last?.id)return null;
  if(busy||last.pending||last.streaming){if(last.from==='ai'&&(last.pending||last.streaming))inFlight.add(last.id);return null;}
  if(seen.has(last.id))return null;
  seen.add(last.id);if(seen.size>2000)seen.delete(seen.values().next().value);
  const live=inFlight.delete(last.id);
  if(last.from!=='ai'||last.error||last.incomplete||(!live&&(!Number.isFinite(last.ts)||last.ts<since)))return null;
  const mode=snowCue(last.text);return mode?{mode,messageId:last.id,who:last.who,from:'ai'}:null;
 }};
}
