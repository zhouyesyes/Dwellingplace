<script setup>
import { computed, ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { store, MAIN, GROUP_TID, threadsOf, loadMessages, newRole, createThread } from "../store/index.js";
import { unreadMessages } from "../lib/inbox.js";
import { useImage } from "../lib/images.js";
import { getMusicPlayer, musicRevision } from "../lib/musicPlayer.js";
import { tabletLayout } from "../lib/layout.js";
import { homeDrawerOpen } from "../lib/homeShell.js";
import Avatar from "./Avatar.vue";
import GroupAvatar from "./GroupAvatar.vue";
import Icon from "./Icon.vue";
import MusicPlayer from "./MusicPlayer.vue";
import quietCover from "../assets/music/quiet-hours.svg";
const router = useRouter();
const cover = useImage(() => store.profile.cover);
const active = ref(0), touchStart = ref(null);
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
const player = getMusicPlayer();
const song = computed(() => { musicRevision.value; return player.current(); });
const book = computed(() => [...(store.books || [])].sort((a,b) => (b.readAt || b.addedAt || 0) - (a.readAt || a.addedAt || 0))[0]);
const project = computed(() => [...(store.writings || [])].filter(p => !p.archived).sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0]);
const cards = computed(() => [
  { key: 'chat', label: 'CONVERSATIONS', title: '留下的话', subtitle: `${store.roles.length} 位伙伴 · 从想见的人开始`, icon: 'chat' },
  { key: 'music', label: 'SOUNDTRACK', title: song.value?.title || 'A little music', subtitle: song.value?.artist || '把时间，留给这一首。', icon: 'music' },
  { key: 'read', label: 'BETWEEN THE LINES', title: book.value?.title || '一起读一本书', subtitle: book.value?.author || '故事还在，翻到上次那页。', icon: 'book' },
  { key: 'write', label: 'AT THE DESK', title: project.value?.title || '写下下一句', subtitle: project.value?.pitch || '还没成形的想法，也可以放下。', icon: 'edit' },
  { key: 'memory', label: 'KEEPSAKES', title: '留在这里的小事', subtitle: store.profile.bioSelf || '有些瞬间，值得慢慢记住。', icon: 'memory' },
]);
const selected = computed(() => cards.value[active.value]);
const latest = r => threadsOf(r.id).find(t => t.id === r.lastThreadId) || threadsOf(r.id)[0];
const groups = computed(() => store.threads.filter(t => t.group));
function go(path) { router.replace(path); }
function openCard(i) {
  if (active.value !== i) { active.value = i; return; }
  if (selected.value.key === 'read') go(book.value ? '/read/' + book.value.id : '/books');
  else if (selected.value.key === 'write') go(project.value ? '/write/' + project.value.id : '/write');
  else if (selected.value.key === 'memory') go('/memory');
  else document.querySelector('.dashboard-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function offset(i) { const n = cards.value.length; return (i - active.value + n + 2) % n - 2; }
function shift(d) { active.value = (active.value + d + cards.value.length) % cards.value.length; }
function touchEnd(e) { if (!touchStart.value) return; const dx = e.changedTouches[0].clientX - touchStart.value.x, dy = e.changedTouches[0].clientY - touchStart.value.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 1 : -1); touchStart.value = null; }
onMounted(() => { for (const r of store.roles) { const t = latest(r); if (t) loadMessages(t.id); } });
</script>
<template>
  <section class="home-dashboard">
    <div class="dashboard-cover" :class="{ photo: cover }" :style="cover ? { backgroundImage: `url(${cover})` } : null" aria-hidden="true"><i /><i /><i /></div>
    <div class="dashboard-toolbar"><button class="dashboard-place" :disabled="tabletLayout" @click="homeDrawerOpen = true"><span />{{ store.profile.name || '栖所' }}</button><div class="dashboard-toolbar-actions"><button class="icon-btn" aria-label="添加小机或群聊" :aria-expanded="addOpen" @click="addOpen = !addOpen"><Icon name="plus" :size="17" /></button><button class="icon-btn" aria-label="打开主页设置" @click="go('/settings')"><Icon name="edit" :size="17" /></button></div><div v-if="addOpen" class="dashboard-add-menu"><button @click="add('role')">添加小机</button><button @click="add('group')">添加群聊</button></div></div>
    <header class="dashboard-profile"><p class="dashboard-eyebrow">A PLACE TO COME BACK TO</p><div><h1>{{ store.profile.userName || store.profile.name || '栖所' }}</h1><span class="dashboard-date">{{ new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }) }}</span></div><p class="dashboard-bio">{{ store.profile.bioSelf || '日子慢一点，我们在这里见面。' }}</p></header>
    <div class="dashboard-deck" role="region" aria-label="主页层叠卡片" @touchstart.passive="e => touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY }" @touchend.passive="touchEnd" @touchcancel="touchStart = null" @keydown.left.prevent="shift(-1)" @keydown.right.prevent="shift(1)">
      <button v-for="(card, i) in cards" :key="card.key" class="scene-card" :class="[card.key, { selected: active === i }]" :style="{ '--offset': offset(i), '--distance': Math.abs(offset(i)), zIndex: 5 - Math.abs(offset(i)) }" :tabindex="active === i ? 0 : -1" :aria-label="card.label + '：' + card.title" :aria-pressed="active === i" @click="openCard(i)">
        <span class="scene-art">
          <template v-if="card.key === 'chat'"><span class="scene-avatar"><Avatar :img="store.roles[0]?.avatar" :name="store.roles[0]?.name || '栖所'" :color="store.roles[0]?.color" :size="86" /></span><span class="scene-orbit" /></template>
          <template v-else-if="card.key === 'music'"><img :src="song?.cover || quietCover" alt="" @error="$event.target.src = quietCover"><span class="scene-music-mark"><Icon name="music" :size="24" /></span></template>
          <template v-else-if="card.key === 'read'"><span class="scene-book"><Icon name="book" :size="38" /><span>{{ book?.title || 'One more page.' }}</span></span></template>
          <template v-else-if="card.key === 'write'"><span class="scene-paper"><i /><i /><i /><Icon name="edit" :size="26" /></span></template>
          <template v-else><span class="scene-keepsake">*</span><span class="scene-note">little things,<br>kept close.</span></template>
        </span>
        <span class="scene-label">{{ card.label }}</span><strong>{{ card.title }}</strong><small>{{ card.subtitle }}</small>
      </button>
    </div>
    <nav class="dashboard-pagination" aria-label="切换主页卡片"><button class="icon-btn" aria-label="上一张卡片" @click="shift(-1)"><Icon name="back" :size="17" /></button><span aria-live="polite">{{ String(active + 1).padStart(2, '0') }} / 05 · {{ selected.label }}</span><button class="icon-btn" aria-label="下一张卡片" @click="shift(1)"><Icon name="right" :size="17" /></button></nav>
    <section class="dashboard-detail" :aria-label="selected.label">
      <template v-if="selected.key === 'chat'"><div class="dashboard-section-title"><span>WHO'S HERE</span><button @click="addOpen = !addOpen">Manage <Icon name="plus" :size="13" /></button></div>
        <button v-for="r in store.roles" :key="r.id" class="dashboard-conversation" @click="go('/chat/' + r.id)"><Avatar :img="r.avatar" :name="r.name" :color="r.color" :size="38" /><span><strong>{{ r.name }}</strong><small>{{ latest(r)?.preview || r.signature || '点开，接着上次的话。' }}</small></span><b v-if="unreadMessages(latest(r)).length">{{ unreadMessages(latest(r)).length }}</b><Icon v-else name="right" :size="14" /></button>
        <button v-for="t in groups" :key="t.id" class="dashboard-conversation" @click="go(t.id === GROUP_TID ? '/group' : '/group/' + t.id)"><GroupAvatar :size="38" :group="t.id === GROUP_TID ? store.group : t" /><span><strong>{{ t.id === GROUP_TID ? store.group.name : t.name || t.title }}</strong><small>{{ t.preview || '在客厅里坐一会儿。' }}</small></span><b v-if="unreadMessages(t).length">{{ unreadMessages(t).length }}</b><Icon v-else name="right" :size="14" /></button>
      </template>
      <MusicPlayer v-else-if="selected.key === 'music'" />
      <template v-else><p class="dashboard-detail-copy">{{ selected.subtitle }}</p><button class="dashboard-open" @click="openCard(active)">Open {{ selected.key === 'read' ? 'library' : selected.key === 'write' ? 'workbench' : 'memory' }}<Icon name="right" :size="16" /></button></template>
    </section>
    <button class="dashboard-quick-chat" @click="go('/chat/' + (store.roles[0]?.id || MAIN))"><Icon name="chat" :size="19" /><span>想说的话，慢慢说…</span><span class="dashboard-send"><Icon name="send" :size="16" /></span></button>
    <div v-if="adding" class="shell-form-mask" @click.self="adding = ''"><form class="shell-form" @submit.prevent="saveNew"><h2>{{ adding === 'role' ? '添加小机' : '添加群聊' }}</h2><input v-model="newName" required maxlength="60" placeholder="名字"><label v-for="r in adding === 'group' ? store.roles : []" :key="r.id"><input v-model="members" type="checkbox" :value="r.id">{{ r.name }}</label><div><button type="button" @click="adding = ''">取消</button><button class="btn" type="submit" :disabled="adding === 'group' && !members.length">添加</button></div></form></div>
  </section>
</template>
