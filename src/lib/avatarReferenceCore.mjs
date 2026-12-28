// 头像资料只依据实际设置建立索引，不从名字猜图片内容。
const nameOf=(value,fallback)=>String(value||'').trim()||fallback;
export const avatarCardId=(roleId,key)=>`avref:${encodeURIComponent(roleId)}:${key}`;
export function avatarDescriptors(role,profile={}) {
 if(!role)return [];
 const owner=nameOf(role.name,'小机'),user=nameOf(role.me?.name,nameOf(profile.userName,'对方'));
 const library=(role.avatars||[]).filter(a=>a.img).map(a=>({key:'library:'+encodeURIComponent(a.id||a.img),subject:'library',owner,name:nameOf(a.name,'未命名头像'),img:a.img}));
 const current=library.find(a=>a.img===role.avatar);
 return [{key:'self',subject:'self',owner,name:owner,img:role.avatar||null,libraryName:current?.name||'',color:role.color||''},
  {key:'user',subject:'user',owner:user,name:user,img:profile.avatar||null,color:profile.color||'',aliases:[role.me?.name,profile.userName].filter(Boolean)},...library]
  .map(d=>({...d,roleId:role.id,id:avatarCardId(role.id,d.key)}));
}
const clean=q=>String(q||'').toLowerCase().replace(/[\s「」『』“”"'《》:：]/g,'').trim();
export function avatarQuery(raw,descriptors=[]) {
 const q=clean(raw);return /头像|頭像|avatar/.test(q)||descriptors.some(d=>d.subject==='library'&&clean(d.name)===q);
}
export function resolveAvatarQuery(raw,descriptors=[]) {
 const q=clean(raw),self=descriptors.find(d=>d.subject==='self'),user=descriptors.find(d=>d.subject==='user');
 if(!q||!avatarQuery(raw,descriptors))return {matches:[],reason:'unrelated'};
 if(/我们的|双方|两人|两边/.test(q))return {matches:[self,user].filter(Boolean)};
 if(/^(我的|我现在的|我当前的|自己的|自己现在的|自己当前的)(头像|頭像)$/.test(q)||q==='当前头像'||q==='现在的头像')return {matches:self?[self]:[]};
 if(/^(对方|用户|她|他|ta|你)的?(头像|頭像)$/.test(q))return {matches:user?[user]:[]};
 const library=descriptors.filter(d=>d.subject==='library');
 const named=library.filter(d=>[clean(d.name),'头像'+clean(d.name),'头像库'+clean(d.name),'头像库里的'+clean(d.name)].includes(q));
 if(named.length)return {matches:named.length===1?named:[],reason:named.length>1?'ambiguous':undefined};
 const people=[self,user].filter(Boolean).filter(d=>[d.name,...(d.aliases||[])].some(n=>q===clean(n)+'头像'||q===clean(n)+'的头像'));
 const matches=[...people,...library.filter(d=>q===clean(d.name)+'的头像')];
 if(matches.length)return {matches:matches.length===1?matches:[],reason:matches.length>1?'ambiguous':undefined};
 if(['头像','頭像','avatar'].includes(q))return {matches:[self,user].filter(Boolean)};
 return {matches:[],reason:'unknown'};
}
