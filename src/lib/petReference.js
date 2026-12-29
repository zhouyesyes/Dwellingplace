// 每个小机一张形象参考：只在外观变化时存PNG，需要看图时才读取，不逐帧保存。
import { reactive, watch } from 'vue';
import { store, roleById, uid } from '../store/index.js';
import { PIN_MAX, accessOf, isLive } from './memoryTags.js';
import { configuredPet } from './roleOrientation.js';
import { get, set } from './kv.js';
import { imageBase64, deleteImage } from './images.js';
import { todayYmd } from './dates.js';
import { PET_W, PET_H } from './petFrames.js';
import { CRAB_VER } from './crabFrames.js';
import { PET_HAT_PATHS, PET_RED, PET_SCARF_LIGHT, petCostumeGeometry } from './petAppearance.js';
export const petReferenceStatus = reactive({ saving:{}, errors:{} });
const REFERENCE_VERSION = '1'; // 画布布局变化时递增；主体与穿戴另外按实际像素/几何校验。
const spriteVersions = new Map();
const visualCode = data => { let n=2166136261;for(const value of data)n=Math.imul(n^value,16777619);return (n>>>0).toString(16); };
const referenceId = roleId => 'pimg-' + roleId;
const storedReference = roleId => store.memories.find(m => m.id===referenceId(roleId) && m.roleId===roleId && m.petReference);
function descriptor(roleId) {
 const kind=configuredPet(roleById(roleId));
 if(!kind) return null;
 const holiday=store.settings.appearance?.theme==='christmas';
 const costume=holiday?visualCode(new TextEncoder().encode(JSON.stringify([petCostumeGeometry(kind),PET_HAT_PATHS,PET_RED,PET_SCARF_LIGHT]))):'none';
 return {roleId,kind,holiday,displayed:true,key:[REFERENCE_VERSION,kind,holiday?'christmas':'daily',spriteVersions.get(kind)||'unloaded',costume].join(':')};
}
const same = (a,b) => a?.key===b?.key && a?.displayed===b?.displayed;
const current = d => same(d,descriptor(d.roleId));
const live = m => m && !['deleted','obsolete','pending'].includes(m.status);
// 读取时也核对选择，避免切换窗口后在异步更新前短暂显示旧图。
export function referenceOf(roleId, thread) {
 const card = storedReference(roleId);
 if (!card || !live(card)) return null;
 const kind = configuredPet(roleById(roleId), thread);
 if (!kind || kind !== card.petReference.kind || !same(card.petReference, descriptor(roleId))) return null;
 return card;
}
function description(d) {
 const kind=d.kind==='crab'?'橘色的小螃蟹':'蓝色的小章鱼';
 return `我在栖所里是一只${kind}，像素画的。${d.holiday?'圣诞这几天，我戴着红帽子，也围上了红围巾。':'平时不戴帽子，就是图里这个样子。'}想画头像、做表情包的时候，翻出来看看就好。`;
}

const sprites = new Map();
function loadSprite(kind) {
 if(!sprites.has(kind)) sprites.set(kind,new Promise((resolve,reject)=>{
  const image=new Image();image.onload=()=>{try{const c=document.createElement('canvas');c.width=PET_W;c.height=PET_H;const ctx=c.getContext('2d');ctx.drawImage(image,0,0,PET_W,PET_H,0,0,PET_W,PET_H);spriteVersions.set(kind,visualCode(ctx.getImageData(0,0,PET_W,PET_H).data));resolve(image);}catch(e){sprites.delete(kind);reject(e);}};image.onerror=()=>{sprites.delete(kind);reject(Error('桌宠素材暂时读不到'));};
  image.src=import.meta.env.BASE_URL+(kind==='crab'?`pet/crab/idle.png?v=${CRAB_VER}`:'pet/idle.png');
 }));
 return sprites.get(kind);
}
export async function renderPetReference(d) {
 const image=await loadSprite(d.kind), canvas=document.createElement('canvas');canvas.width=384;canvas.height=256;
 const c=canvas.getContext('2d');if(!c)throw Error('无法生成形象参考图');
 c.fillStyle='#fffdf8';c.fillRect(0,0,384,256);c.imageSmoothingEnabled=false;
 const scale=8,x=192-(d.kind==='crab'?22.5:21)*scale,y=56;
 c.drawImage(image,0,0,PET_W,PET_H,x,y,PET_W*scale,PET_H*scale);
 if(d.holiday) {
  const {hat:h,scarf:s}=petCostumeGeometry(d.kind,'idle',0,scale);
  c.save();c.translate(x+h.x,y+h.y);c.scale(h.w/24,h.h/16);
  for(const path of PET_HAT_PATHS){c.fillStyle=path.fill;c.fill(new Path2D(path.d));}c.restore();
  c.fillStyle=PET_RED;c.fillRect(x+s.x,y+s.y,s.w,s.h);c.fillRect(x+s.x+s.w-2*s.tailW,y+s.y+s.h,s.tailW,s.tailH);
  c.fillStyle=PET_SCARF_LIGHT;c.fillRect(x+s.x,y+s.y,s.w,1);
 }
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('形象图片保存失败')),'image/png'));
}
const runs=new Map();
export async function ensurePetReference(roleId) {
 if(runs.has(roleId)){await runs.get(roleId);return ensurePetReference(roleId);}
 let d=descriptor(roleId);
 const old=storedReference(roleId);
 if (!d) {
  // 仅移除系统自动生成的形象卡，原图可能被别处引用，留给正常存储清理。
  if (live(old) && old.source?.type === 'appearance' && old.source.by === 'system') {
   store.memories.splice(store.memories.indexOf(old), 1);
  }
  return null;
 }
 if(old && !live(old))return null; // 尊重手动回收/过时，不自行复活。
 const run=async()=>{
  petReferenceStatus.saving[roleId]=true;petReferenceStatus.errors[roleId]='';
  try{
   // 每次应用启动只加载各素材一次，像素更新也会自动换参考图。
   await loadSprite(d.kind);d=descriptor(roleId);if(!d)return null;
   if(!spriteVersions.has(d.kind)){await loadSprite(d.kind);d=descriptor(roleId);if(!d)return null;}
   let img=old?.img;
   if(!old || old.petReference.key!==d.key || !img || !await get('img:'+img)){
    const blob=await renderPetReference(d);if(!current(d))return null;
    img=uid();await set('img:'+img,blob);
    if(!current(d)){await deleteImage(img);return null;}
   }
   if(!current(d))return null;
   const existing=storedReference(roleId);if(existing && !live(existing))return null;
   const content=description(d),now=Date.now();
   // 首次保存和旧版迁移时自动常驻一次；之后尊重她手动调整的使用方式。
   const autoPin = !existing?.petReference?.autoPinHandled;
   const pinned = store.memories.filter(m=>m.roleId===roleId && m.id!==existing?.id && isLive(m) && accessOf(m)==='pinned').length;
   const access = autoPin ? (pinned<PIN_MAX ? 'pinned' : existing ? accessOf(existing) : 'archived') : accessOf(existing);
   if(existing && existing.img===img && existing.content===content && !autoPin)return existing;
   const card={id:referenceId(roleId),roleId,title:'我的形象参考',content,img,date:todayYmd(),author:roleId,ts:now,createdAt:existing?.createdAt||now,updatedAt:now,status:'valid',access,source:{type:'appearance',by:'system',label:'桌宠形象自动更新'},tags:['形象','穿戴','桌宠','头像','表情包','贴纸','参考图'],cat:'日常',importance:3,petReference:{...d,autoPinHandled:true,pinSkipped:autoPin && access!=='pinned'?'full':null}};
   if(existing)Object.assign(existing,card);else store.memories.push(card);
   // 旧图片可能仍被另存的卡片/消息使用，保留给正常存储清理，不擅自删除。
   return referenceOf(roleId);
  }catch(e){petReferenceStatus.errors[roleId]=e.message;throw e;}
  finally{petReferenceStatus.saving[roleId]=false;}
 };
 const pending=run();runs.set(roleId,pending);
 try{return await pending;}finally{runs.delete(roleId);}
}
export const petReferenceQuery = raw => /形象|穿戴|桌宠|头像|表情包|贴纸|参考图|长什么样/.test(String(raw||''));
export function petReferenceHint(role) {
 if(!referenceOf(role?.id))return '';
 return '\n你的形象参考存于自己的记忆卡片「我的形象参考」。需要设计自己的头像、表情包或确认穿戴时，可单独回复一行 [翻记忆:我的形象] 按需查看图片；平时只记住形象说明，不附图，也不用每轮重复翻看。';
}
export async function petReferenceImageParts(role, card, thread) {
 if(!card || card.roleId!==role.id || !card.petReference || !live(card))return [];
 if(!configuredPet(role, thread))return [];
 if(referenceOf(role.id, thread)!==card)return [{type:'text',text:'形象正在更新，这次没有附上旧图，请稍后再看。'}];
 try{
  const img=card.img;
  const {data,mime}=await imageBase64(img);
  if (card.img!==img || referenceOf(role.id, thread)!==card) return [];
  return [{type:'image',data,mime}];
 }
 catch{return [{type:'text',text:'形象参考图片暂时读取失败，请照实说明，不要声称已经看到了图片。'}];}
}
let stop;
export function startPetReferences() {
 if(stop)return;
 let timer;
 stop=watch(()=>store.roles.map(role=>{const d=descriptor(role.id);return [role.id,d?.key,d?.displayed];}),()=>{
  clearTimeout(timer);timer=setTimeout(()=>{for(const role of store.roles)ensurePetReference(role.id).catch(()=>{});},200);
 },{deep:true,immediate:true});
}
