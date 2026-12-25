<script setup>
import { inviteBridgeGroup } from "../lib/musiBridge.js";
import { toast } from "../lib/toast.js";
import { computed, ref, onMounted, onBeforeUnmount, watch, nextTick } from "vue";
import { useRouter } from "vue-router";
import { store, MAIN, GROUP_TID, threadsOf, loadMessages, newRole, createThread } from "../store/index.js";
import { unreadMessages } from "../lib/inbox.js";
import { useImage, pickAndCrop } from "../lib/images.js";
import Avatar from "./Avatar.vue";
import GroupAvatar from "./GroupAvatar.vue";
import AppearancePanel from "./AppearancePanel.vue";
import { coverAnalysis, appearanceRevision } from "../lib/appearance.js";
import { coverTextColor } from "../lib/colorPalette.mjs";
import Icon from "./Icon.vue";
import SeasonMarker from "./SeasonMarker.vue";
import Sheet from "./Sheet.vue";
const router = useRouter();
const coverMenuOpen = ref(false);
const appearanceOpen = ref(false), coverElement = ref(null), profileElement = ref(null);
const cover = useImage(() => store.profile.cover);
const holidayScene = computed(() => store.settings.appearance?.theme === 'christmas' && !cover.value);
const addOpen = ref(false), adding = ref(''), newName = ref(''), members = ref([]);
function add(kind) { addOpen.value = false; adding.value = kind; newName.value = ''; members.value = store.roles.map(r => r.id); }
async function saveNew() {
  if (!newName.value.trim()) return;
  if (adding.value === 'role') {
    const r = newRole({ name: newName.value.trim() }); store.roles.push(r); adding.value = ''; go('/settings/role/' + r.id);
  } else if (members.value.length) {
    const t = createThread(null); t.group = true; t.members = [...members.value]; t.title = newName.value.trim(); if(t.members.includes('musi')){try{await inviteBridgeGroup(t);}catch(e){store.threads.splice(store.threads.indexOf(t),1);return toast(e.message,5000);}} adding.value = ''; go('/group/' + t.id);
  }
}
const latest = r => threadsOf(r.id).find(t => t.id === r.lastThreadId) || threadsOf(r.id)[0];
const groups = computed(() => store.threads.filter(t => t.group));
function go(path) { router.replace(path); }
onMounted(() => { for (const r of store.roles) { const t = latest(r); if (t) loadMessages(t.id); } });

const editingBio = ref(false), bioDraft = ref('');
function editBio() { bioDraft.value = store.profile.bioSelf || '日子慢一点，我们在这里见面。'; editingBio.value = true; }
function saveBio() { store.profile.bioSelf = bioDraft.value.trim(); editingBio.value = false; }
function resetCover() { store.profile.cover = null; coverMenuOpen.value = false; }
async function changeCover() { coverMenuOpen.value = false; const id = await pickAndCrop({ aspect: 2.2, title: '主页封面' }); if (id) store.profile.cover = id; }
const spaces = [['Library','/books'],['Co-writing','/write'],['Workbench','/bench'],['Days','/record'],['Memory','/memory'],['Letters','/letters'],['Mailbox','/mail/' + MAIN]];


// 按文字实际位置采样，计算封面渐隐后与页面底色混合的明暗。
function updateCoverText(){
 const analysis=coverAnalysis.value,el=coverElement.value,profile=profileElement.value;
 if(!el||!profile)return;
 const rect=el.getBoundingClientRect(),css=getComputedStyle(document.documentElement);
 const paper=css.getPropertyValue('--shell-paper').trim();
 for(const node of profile.querySelectorAll('.dashboard-eyebrow,.dashboard-date,.dashboard-bio')){
  if(!analysis){node.style.removeProperty('color');node.style.removeProperty('text-shadow');continue;}
  const range=document.createRange();range.selectNodeContents(node);
  const box=range.getBoundingClientRect(),scale=Math.max(rect.width/analysis.width,rect.height/analysis.height);
  const y=box.y+box.height/2-rect.y;
  const sy=Math.max(0,Math.min(63,Math.floor(((y+(analysis.height*scale-rect.height)/2)/(analysis.height*scale))*64)));
  const x=box.x+box.width/2-rect.x;
  const sx=Math.max(0,Math.min(63,Math.floor(((x+(analysis.width*scale-rect.width)/2)/(analysis.width*scale))*64)));
  const offset=(sy*64+sx)*4;
  const sample='#'+[...analysis.data.slice(offset,offset+3)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const alpha=Math.max(0,Math.min(1,(1-y/rect.height)/.6));
  const color=coverTextColor(sample,paper,alpha);
  node.style.color=color;node.style.textShadow=color==='#ffffff'?'0 1px 5px #0008':'0 1px 4px #fff6';
 }
}
let profileObserver;
onMounted(()=>{profileObserver=new ResizeObserver(updateCoverText);if(profileElement.value)profileObserver.observe(profileElement.value);if(coverElement.value)profileObserver.observe(coverElement.value);updateCoverText();});
watch([coverAnalysis,appearanceRevision],()=>nextTick(updateCoverText));
onBeforeUnmount(()=>profileObserver?.disconnect());
</script>
<template>
  <section class="home-dashboard simple-home" :class="{'christmas-scene':holidayScene}">
    <button ref="coverElement" class="dashboard-cover" :class="{ photo: cover }" :style="cover ? { backgroundImage: `url(${cover})` } : null" aria-label="更换主页封面" @click="coverMenuOpen = true"><span class="cover-edit">Change cover</span></button>
    <div class="dashboard-toolbar"><div class="dashboard-toolbar-actions"><button class="icon-btn" aria-label="添加小机或群聊" :aria-expanded="addOpen" @click="addOpen = !addOpen"><Icon name="plus" :size="17" /></button><button class="icon-btn" aria-label="调整全局配色" @click="appearanceOpen = true"><Icon name="edit" :size="17" /></button></div><div v-if="addOpen" class="dashboard-add-menu"><button @click="add('role')">添加小机</button><button @click="add('group')">添加群聊</button></div></div>
    <header ref="profileElement" class="dashboard-profile"><p class="dashboard-eyebrow">A LITTLE PLACE, JUST FOR US.</p><div><span class="dashboard-date">{{ new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }) }}</span></div><button class="dashboard-bio" aria-label="编辑主页短句" @click="editBio">{{ store.profile.bioSelf || '日子慢一点，我们在这里见面。' }}</button></header>
    <section class="dashboard-detail" aria-label="聊天列表">
      <button v-for="r in store.roles" :key="r.id" class="dashboard-conversation" @click="go('/chat/' + r.id)"><Avatar :img="r.avatar" :name="r.name" :color="r.color" :size="40" /><span><strong>{{ r.name }}</strong><small>{{ latest(r)?.preview || r.signature || '点开，接着上次的话。' }}</small></span><b v-if="unreadMessages(latest(r)).length">{{ unreadMessages(latest(r)).length }}</b></button>
      <button v-for="t in groups" :key="t.id" class="dashboard-conversation" @click="go(t.id === GROUP_TID ? '/group' : '/group/' + t.id)"><GroupAvatar :size="40" :group="t.id === GROUP_TID ? store.group : t" /><span><strong>{{ t.id === GROUP_TID ? store.group.name : t.name || t.title }}</strong><small>{{ t.preview || '在客厅里坐一会儿。' }}</small></span><b v-if="unreadMessages(t).length">{{ unreadMessages(t).length }}</b></button>
    </section>
    <details class="shell-section homepage-spaces" open><summary><SeasonMarker name="Shared spaces" section hide-default/><span>Shared spaces</span></summary><button v-for="[label,path] in spaces" :key="path" class="space-link" @click="go(path)"><SeasonMarker :name="label"/>{{ label }}<span class="space-arrow">›</span></button></details>
    <footer class="homepage-footer"><span>a quiet place to stay.</span><button @click="go('/settings')"><SeasonMarker name="Settings"/>Settings　›</button></footer>
    <Sheet :open="coverMenuOpen" title="主页封面" @close="coverMenuOpen = false">
      <button class="list-row" @click="changeCover">选择图片</button>
      <button class="list-row" :disabled="!store.profile.cover" @click="resetCover">恢复默认</button>
    </Sheet>
    <AppearancePanel :open="appearanceOpen" @close="appearanceOpen = false" />
    <div v-if="editingBio" class="shell-form-mask" @click.self="editingBio = false"><form class="shell-form" @submit.prevent="saveBio"><h2>主页短句</h2><textarea v-model="bioDraft" aria-label="主页短句" maxlength="300" rows="3" /><div><button type="button" @click="editingBio = false">取消</button><button type="submit" class="btn">保存</button></div></form></div>
    <div v-if="adding" class="shell-form-mask" @click.self="adding = ''"><form class="shell-form" @submit.prevent="saveNew"><h2>{{ adding === 'role' ? '添加小机' : '添加群聊' }}</h2><input v-model="newName" required maxlength="60" placeholder="名字"><label v-for="r in adding === 'group' ? store.roles : []" :key="r.id"><input v-model="members" type="checkbox" :value="r.id">{{ r.name }}</label><div><button type="button" @click="adding = ''">取消</button><button class="btn" type="submit" :disabled="adding === 'group' && !members.length">添加</button></div></form></div>
  </section>
</template>
