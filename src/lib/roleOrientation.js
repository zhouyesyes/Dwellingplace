// 此刻定位：基础信息来自实际配置，定位文字由她填写；短期小事仍用原24小时此刻。
import { watch } from 'vue';
import { store, latestThreadOf, modelFor, replySettingsFor } from '../store/index.js';
import { codexBase } from './codexJobs.js';
import { petForThread } from './pet.js';
import { todayYmd } from './dates.js';
const idOf = roleId => 'orientation-' + roleId;
export const orientationCardOf = roleId => store.memories.find(m=>m.id===idOf(roleId) && m.roleId===roleId && m.orientationCard);
const live = card => card && !['deleted','obsolete','pending'].includes(card.status);
const noteOf = role => { const c=orientationCardOf(role?.id);return live(c)?String(c.orientationCard.note||''):''; };
export function orientationThread(role) {
 return store.threads.find(t=>t.id===role?.lastThreadId && t.roleId===role.id && !t.mail && !t.studio) || latestThreadOf(role?.id);
}
// 资料页沿用最近打开的窗口。群聊里各小机沿用自己的私聊设置。
export function configuredPet(role, thread) {
 if (!role || role.externalAgent) return null;
 const source = thread?.group ? orientationThread(role) : thread ?? orientationThread(role);
 return petForThread(source, role.id, { requireConfigured: true });
}
export function orientationFacts(role, thread=undefined, {apiOnly=false}={}) {
 const t=replySettingsFor(thread ?? orientationThread(role),role);
 const cli=!apiOnly && t && !t.group && !t.mail && !t.studio && ['codex','dsh'].includes(t.replyBackend);
 const mode=cli ? t.replyBackend==='codex'?'CLI · Codex':'CLI · DSH' : 'Chat';
 const reported=t?.codexModel;
 const codexModel=reported?.source===codexBase(role,t) && typeof reported?.name==='string' && reported.name.trim() && reported.name.length<=120 && !/[\r\n\x00-\x1f]/.test(reported.name) ? reported.name.trim() : '';
 const model=cli ? (t.replyBackend==='codex' ? codexModel || '尚未返回型号' : 'DeepSeek（具体模型由服务器配置）') : modelFor(t,role)||'尚未选择';
 const kind=configuredPet(role,thread);
 const form=kind==='crab'?'橘色小螃蟹':kind==='octopus'?'蓝色小章鱼':'';
 const outfit=form ? store.settings.appearance?.theme==='christmas'?'红帽子、红围巾':'日常的样子' : '';
 return {name:role?.name||'还没取名字',companion:role?.me?.name||'',mode,model,form,outfit,note:noteOf(role)};
}
export function orientationContent(role, thread) {
 const x=orientationFacts(role,thread);
 return [`我在栖所里叫「${x.name}」。${x.companion?`在这里和「${x.companion}」聊天。`:''}`,
 `主聊天的模型设置：${x.model}；通道：${x.mode}。这是配置记录，其他场景以本次实际配置为准。`,
 x.form?`我在这里的模样：${x.form}，${x.outfit}。`:'',x.note?`想记着的定位：${x.note}`:''].filter(Boolean).join('\n');
}
export function ensureOrientationCard(role) {
 if(!role || role.externalAgent)return null;
 const old=orientationCardOf(role.id);if(old&&!live(old))return null;
 const content=orientationContent(role);if(old?.content===content)return old;
 const now=Date.now();
 const card={id:idOf(role.id),roleId:role.id,title:'此刻 · 我在栖所',content,img:null,date:todayYmd(),author:role.id,ts:now,createdAt:old?.createdAt||now,updatedAt:now,status:'valid',access:old?.access||'archived',source:{type:'orientation',by:'system',label:'此刻定位自动更新'},tags:['此刻','定位','名字','模型','身份'],cat:'日常',importance:3,orientationCard:{note:old?.orientationCard?.note||''}};
 if(old)Object.assign(old,card);else store.memories.push(card);
 return orientationCardOf(role.id);
}
export function saveOrientationNote(role,text) {
 const note=String(text||'').trim().slice(0,400),old=orientationCardOf(role.id);
 // 从编辑面板保存是明确重新启用；自动同步不会复活回收或过时的卡片。
 if(old){old.status='valid';old.orientationCard.note=note;}
 const card=ensureOrientationCard(role);
 if(card && !old){card.orientationCard.note=note;ensureOrientationCard(role);}
}
export function orientationForAI(role,thread=undefined,options={}) {
 const card=orientationCardOf(role?.id);if(!role || (card&&!live(card)))return '';
 const x=orientationFacts(role,thread,options);
 return ['\n# 此刻定位（系统按当前配置更新，帮你认清自己在哪里）',
 `你在栖所里的名字是「${x.name}」${x.companion?`，眼前和你聊天的是「${x.companion}」`:''}。`,
 `本次模型设置：${x.model}；通道：${x.mode}。这是调用配置，不是你的名字或关系设定，不猜测未提供的真实底层型号。`,
 x.form?`你在栖所的像素模样：${x.form}，${x.outfit}。`:'',x.note?`她给你留的定位：${x.note}`:'',
 '这份基础定位不会像24小时的小事一样过期；最近的事仍在「此刻」附注里。心情以实际记录为准；有明显变化时按已有心情格式更新，不用为了填满卡片编造感受。'].filter(Boolean).join('\n');
}
let stop;
export function startOrientationCards() {
 if(stop)return;
 stop=watch(()=>store.roles.map(role=>[role.id,orientationContent(role)]),()=>{for(const role of store.roles)ensureOrientationCard(role);},{deep:true,immediate:true});
}
