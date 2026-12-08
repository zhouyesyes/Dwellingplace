<script setup>
import { computed, ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { store, MAIN, GROUP_TID, threadsOf, loadMessages, newRole, createThread } from "../store/index.js";
import { unreadMessages } from "../lib/inbox.js";
import { useImage, pickAndCrop } from "../lib/images.js";
import Avatar from "./Avatar.vue";
import GroupAvatar from "./GroupAvatar.vue";
import Icon from "./Icon.vue";
const router = useRouter();
const cover = useImage(() => store.profile.cover);
const addOpen = ref(false), adding = ref(''), newName = ref(''), members = ref([]);
function add(kind) { addOpen.value = false; adding.value = kind; newName.value = ''; members.value = store.roles.map(r => r.id); }
function saveNew() {
  if (!newName.value.trim()) return;
  if (adding.value === 'role') {
    const r = newRole({ name: newName.value.trim() }); store.roles.push(r); adding.value = ''; go('/settings/role/' + r.id);
  } else if (members.value.length) {
    const t = createThread(null); t.group = true; t.members = [...members.value]; t.title = newName.value.trim(); adding.value = ''; go('/group/' + t.id);
  }
}
const latest = r => threadsOf(r.id).find(t => t.id === r.lastThreadId) || threadsOf(r.id)[0];
const groups = computed(() => store.threads.filter(t => t.group));
function go(path) { router.replace(path); }
onMounted(() => { for (const r of store.roles) { const t = latest(r); if (t) loadMessages(t.id); } });

const editingBio = ref(false), bioDraft = ref('');
function editBio() { bioDraft.value = store.profile.bioSelf || '日子慢一点，我们在这里见面。'; editingBio.value = true; }
function saveBio() { store.profile.bioSelf = bioDraft.value.trim(); editingBio.value = false; }
async function changeCover() { const id = await pickAndCrop({ aspect: 2.2, title: '主页封面' }); if (id) store.profile.cover = id; }
const spaces = [['Library','/books'],['Co-writing','/write'],['Workbench','/bench'],['Tidepool','/record'],['Memory','/memory'],['Letters','/letters'],['Mailbox','/mail/' + MAIN]];

</script>
<template>
  <section class="home-dashboard simple-home">
    <button class="dashboard-cover" :class="{ photo: cover }" :style="cover ? { backgroundImage: `url(${cover})` } : null" aria-label="更换主页封面" @click="changeCover"><span class="cover-edit">Change cover</span></button>
    <div class="dashboard-toolbar"><span class="dashboard-place"><span />栖所</span><div class="dashboard-toolbar-actions"><button class="icon-btn" aria-label="添加小机或群聊" :aria-expanded="addOpen" @click="addOpen = !addOpen"><Icon name="plus" :size="17" /></button><button class="icon-btn" aria-label="更换主页封面" @click="changeCover"><Icon name="edit" :size="17" /></button></div><div v-if="addOpen" class="dashboard-add-menu"><button @click="add('role')">添加小机</button><button @click="add('group')">添加群聊</button></div></div>
    <header class="dashboard-profile"><p class="dashboard-eyebrow">A LITTLE PLACE, JUST FOR US.</p><div><span class="dashboard-date">{{ new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }) }}</span></div><button class="dashboard-bio" aria-label="编辑主页短句" @click="editBio">{{ store.profile.bioSelf || '日子慢一点，我们在这里见面。' }}</button></header>
    <section class="dashboard-detail" aria-label="聊天列表">
      <button v-for="r in store.roles" :key="r.id" class="dashboard-conversation" @click="go('/chat/' + r.id)"><Avatar :img="r.avatar" :name="r.name" :color="r.color" :size="40" /><span><strong>{{ r.name }}</strong><small>{{ latest(r)?.preview || r.signature || '点开，接着上次的话。' }}</small></span><b v-if="unreadMessages(latest(r)).length">{{ unreadMessages(latest(r)).length }}</b></button>
      <button v-for="t in groups" :key="t.id" class="dashboard-conversation" @click="go(t.id === GROUP_TID ? '/group' : '/group/' + t.id)"><GroupAvatar :size="40" :group="t.id === GROUP_TID ? store.group : t" /><span><strong>{{ t.id === GROUP_TID ? store.group.name : t.name || t.title }}</strong><small>{{ t.preview || '在客厅里坐一会儿。' }}</small></span><b v-if="unreadMessages(t).length">{{ unreadMessages(t).length }}</b></button>
    </section>
    <details class="shell-section homepage-spaces" open><summary><span>Shared spaces</span></summary><button v-for="[label,path] in spaces" :key="path" class="space-link" @click="go(path)"><i />{{ label }}<span class="space-arrow">›</span></button></details>
    <footer class="homepage-footer"><span>a quiet place to stay.</span><button @click="go('/settings')">Settings　›</button></footer>
    <div v-if="editingBio" class="shell-form-mask" @click.self="editingBio = false"><form class="shell-form" @submit.prevent="saveBio"><h2>主页短句</h2><textarea v-model="bioDraft" aria-label="主页短句" maxlength="300" rows="3" /><div><button type="button" @click="editingBio = false">取消</button><button type="submit" class="btn">保存</button></div></form></div>
    <div v-if="adding" class="shell-form-mask" @click.self="adding = ''"><form class="shell-form" @submit.prevent="saveNew"><h2>{{ adding === 'role' ? '添加小机' : '添加群聊' }}</h2><input v-model="newName" required maxlength="60" placeholder="名字"><label v-for="r in adding === 'group' ? store.roles : []" :key="r.id"><input v-model="members" type="checkbox" :value="r.id">{{ r.name }}</label><div><button type="button" @click="adding = ''">取消</button><button class="btn" type="submit" :disabled="adding === 'group' && !members.length">添加</button></div></form></div>
  </section>
</template>
