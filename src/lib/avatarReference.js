// 当前头像和命名头像库：文字索引常在，需要看时才把对应图片交给小机。
import {watch} from 'vue';
import {store,roleById} from '../store/index.js';
import {get,set} from './kv.js';
import {imageBase64} from './images.js';
import {todayYmd} from './dates.js';
import {avatarDescriptors,avatarQuery,resolveAvatarQuery} from './avatarReferenceCore.mjs';
const live=m=>m && !['deleted','obsolete','pending'].includes(m.status);
const descriptors=role=>avatarDescriptors(role,store.profile);
export const avatarReferenceQuery=(raw,role)=>avatarQuery(String(raw||'').split(/[|｜]/)[0],role?descriptors(role):[]);
const copyId=d=>`avatar-reference-image:${encodeURIComponent(d.roleId)}:${d.key}:${encodeURIComponent(d.img)}`;
function contentOf(d) {
 if(d.subject==='library')return `这是我头像库里的「${d.name}」。想换上它之前，可以先翻出来看看。`;
 const who=d.subject==='self'?'我':d.name;
 return d.img?`这是${who}现在用的头像。${d.libraryName?`在头像库里叫「${d.libraryName}」。`:''}想看看、画点什么时，再翻出来就好。`:`${who}还没有设置图片头像，页面上显示名字的首字${d.color?'和选好的底色':''}。这里没有照片，不要猜头像画了什么。`;
}
const runs=new Map();
export async function ensureAvatarReferences(roleId) {
 if(runs.has(roleId)){await runs.get(roleId);return ensureAvatarReferences(roleId);}
 const run=async()=>{
  const role=roleById(roleId);if(!role)return [];
  const expected=descriptors(role),ids=new Set(expected.map(d=>d.id));
  for(const m of store.memories.filter(m=>m.roleId===roleId&&m.avatarReference&&!ids.has(m.id)&&live(m))){m.status='obsolete';m.avatarReference.retired=true;m.updatedAt=m.ts=Date.now();}
  for(const d of expected){
   let old=store.memories.find(m=>m.id===d.id&&m.roleId===roleId);
   if(old&&!live(old)&&!(old.status==='obsolete'&&old.avatarReference?.retired))continue;
   const content=contentOf(d),title=d.subject==='library'?`头像库 · ${d.name}`:`${d.name}的当前头像`;
   // 每张资料保留自己的副本；头像更换、图库删除或另一张卡改图不会连带删掉它。
   const img=d.img?copyId(d):null;
   if(img&&!await get('img:'+img)){const blob=await get('img:'+d.img);if(blob)await set('img:'+img,blob);}
   const current=descriptors(roleById(roleId)).find(x=>x.id===d.id);
   if(!current||JSON.stringify(current)!==JSON.stringify(d))continue;
   old=store.memories.find(m=>m.id===d.id&&m.roleId===roleId);
   if(old&&!live(old)&&!(old.status==='obsolete'&&old.avatarReference?.retired))continue;
   const meta={...d,retired:false};
   if(old&&old.content===content&&old.title===title&&old.img===img&&JSON.stringify(old.avatarReference)===JSON.stringify(meta))continue;
   const now=Date.now(),card={id:d.id,roleId,title,content,img,date:todayYmd(),author:roleId,ts:now,createdAt:old?.createdAt||now,updatedAt:now,status:'valid',access:old?.access||'archived',source:{type:'avatar',by:'system',label:'头像资料自动更新'},tags:['头像',d.name,d.owner,...(d.aliases||[])],cat:'日常',importance:3,avatarReference:meta};
   if(old)Object.assign(old,card);else store.memories.push(card);
  }
  return store.memories.filter(m=>m.roleId===roleId&&m.avatarReference&&live(m));
 };
 const pending=run();runs.set(roleId,pending);try{return await pending;}finally{runs.delete(roleId);}
}
export function avatarReferenceHint(role) {
 if(!role)return '';
 const list=descriptors(role),self=list.find(d=>d.subject==='self'),user=list.find(d=>d.subject==='user');
 return `\n# 头像资料\n${self.name}（你自己）和${user.name}的当前头像，以及你命名头像库里的图片，都有对应资料。头像库名字：${list.filter(d=>d.subject==='library').map(d=>d.name).join('、')||'暂时没有'}。想看时可单独回复一行 [翻记忆:我的头像]、[翻记忆:${user.name}的头像] 或 [翻记忆:头像 名字]（把名字换成头像库里那张的名字）。名字只用于查找，不代表图片内容。平时不附图，不用每轮翻看；确认看到了图片再描述。`;
}
export async function recallAvatarReferences(role,raw) {
 try{await ensureAvatarReferences(role.id);}catch{return {count:0,text:'头像资料暂时没有更新成功，这次不附上可能过时的图片，请稍后再试。',parts:[],cards:[]};}
 const result=resolveAvatarQuery(String(raw||'').split(/[|｜]/)[0],descriptors(role));
 if(!result.matches.length)return {count:0,text:result.reason==='ambiguous'?'头像名字有重复，请先明确是哪一张或改一个不同的名字；这次没有附图。':'没有找到这个名字对应的头像资料。可以查「我的头像」、对方名字加「的头像」，或「头像 名字」查命名头像库；这次没有附图。',parts:[],cards:[]};
 const cards=[],parts=[],lines=[];
 for(const d of result.matches){
  const card=store.memories.find(m=>m.id===d.id&&m.roleId===role.id&&m.avatarReference&&live(m));
  if(!card){lines.push(`${d.name}的头像资料已被收起，这次不读取。`);continue;}
  cards.push(card);lines.push(`${card.title}：${card.content}`);
  if(!d.img)continue;
  try{
   const {data,mime}=await imageBase64(card.img),current=descriptors(roleById(role.id)).find(x=>x.id===d.id);
   if(!current||JSON.stringify(current)!==JSON.stringify(d)||!live(card)){lines.push('头像刚刚变了，这次不附旧图，请再看一次。');continue;}
   parts.push({type:'text',text:`下面这张是${card.title}${d.subject==='library'?`（头像名字：${d.name}）`:''}。`},{type:'image',data,mime});
  }catch{lines.push(`${card.title}的图片暂时读不到，请照实说没有看到图片。`);}
 }
 return {count:cards.length,text:lines.join('\n'),parts,cards};
}
let stop;
export function startAvatarReferences() {
 if(stop)return;
 let timer;
 stop=watch(()=>store.roles.map(role=>descriptors(role)),()=>{clearTimeout(timer);timer=setTimeout(()=>{for(const r of store.roles)ensureAvatarReferences(r.id).catch(()=>{});},200);},{deep:true,immediate:true});
}
