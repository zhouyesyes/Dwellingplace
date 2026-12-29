<script setup>
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { store, uid } from "../store/index.js";
import { projects, newProject, cardsOf, freshNotes, ideaBox, openIdeaBox } from "../lib/writing.js";
import { goHome } from "../lib/nav.js";
import Icon from "../components/Icon.vue";
import Sheet from "../components/Sheet.vue";
import BookCover from "../components/books/BookCover.vue";

const router = useRouter();
const route = useRoute();
const folders = computed(() => store.writeFolders || []);
const current = computed(() => folders.value.find(f => f.id === route.query.folder));
const shelf = computed(() => {
  const groups = new Map(folders.value.map(f => [f.id, { ...f, books: [] }]));
  const root = [];
  const books = projects().sort((a, b) => !!a.archived - !!b.archived || b.updatedAt - a.updatedAt);
  for (const b of books) {
    // 兼容旧备份和部分同步，找不到文件夹的作品仍在首页可见。
    (groups.get(b.shelfId)?.books || root).push(b);
  }
  if (current.value) return groups.get(current.value.id).books;
  return [...root.filter(b => !b.archived), ...groups.values(), ...root.filter(b => b.archived)];
});
const panel = ref("");
const selected = ref(null);
const name = ref("");
const error = ref("");
const box = computed(() => ideaBox());
const ideas = computed(() => box.value ? cardsOf(box.value.id).filter(c => !c.groupId).length : 0);
const newIdeas = computed(() => box.value && freshNotes(box.value.id).length);
const labels = { actions: "共写", book: "新建作品", folder: "新建文件夹", rename: "重命名文件夹", move: "移动作品", dissolve: "解散文件夹" };
const root = () => router.replace("/write");
function open(item) {
  if (item.books) router.push({ path: "/write", query: { folder: item.id } });
  else router.push({ path: "/write/" + item.id, query: current.value ? { folder: current.value.id } : {} });
}
function show(type, book = null) {
  selected.value = book;
  name.value = type === "rename" ? current.value.title : "";
  error.value = "";
  panel.value = type;
}
function move(id) {
  if (selected.value) selected.value.shelfId = id;
  panel.value = "";
}
function save() {
  const title = name.value.trim();
  if (!title) return;
  if (panel.value === "book") {
    const book = newProject(title);
    if (current.value) book.shelfId = current.value.id;
    panel.value = "";
    open(book);
    return;
  }
  const rename = panel.value === "rename";
  if (folders.value.some(f => f.title === title && !(rename && f.id === current.value?.id))) {
    error.value = "已有同名文件夹";
    return;
  }
  if (rename) current.value.title = title;
  else {
    const folder = { id: uid(), title };
    (store.writeFolders ??= []).push(folder);
    if (selected.value) move(folder.id);
  }
  panel.value = "";
}
function dissolve() {
  const id = current.value.id;
  for (const b of projects()) if (b.shelfId === id) b.shelfId = null;
  store.writeFolders = folders.value.filter(f => f.id !== id);
  panel.value = "";
  root();
}
</script>

<template>
  <div class="page write">
    <header>
      <button class="icon-btn" aria-label="返回" @click="current ? root() : goHome(router)"><Icon name="back" /></button>
      <h1 class="script-title" lang="en">Co-writing</h1>
      <button class="icon-btn" aria-label="共写操作" @click="show('actions')"><Icon name="more" /><i v-if="newIdeas" /></button>
    </header>
    <h2 v-if="current">{{ current.title }}</h2>
    <div class="grid">
      <div v-for="item in shelf" :key="item.id" class="tile" :class="{ archived: item.archived }">
        <button class="open" :aria-label="item.title" @click="open(item)">
          <span v-if="item.books" class="folder">
            <BookCover v-for="b in item.books.slice(0, 4)" :key="b.id" :book="b" :style="{ '--length': Math.min(9, [...b.title].length) }" />
            <Icon v-if="!item.books.length" class="empty-icon" name="folder" :size="32" />
          </span>
          <BookCover v-else :book="item" :style="{ '--length': Math.min(9, [...item.title].length) }" />
          <i v-if="item.books ? item.books.some(b => freshNotes(b.id).length) : freshNotes(item.id).length" title="新便利贴" />
          <b>{{ item.title }}</b>
        </button>
        <small v-if="item.books"><Icon name="folder" :size="15" />{{ item.books.length }} 本</small>
        <button v-else class="manage" :aria-label="'移动作品 ' + item.title" @click="show('move', item)">
          {{ item.archived ? "已归档" : cardsOf(item.id).length + " 张卡片" }} <Icon name="more" :size="18" />
        </button>
      </div>
    </div>
    <div v-if="!shelf.length" class="empty">
      <p>{{ current ? "文件夹里还没有作品" : "还没有作品" }}</p>
      <button class="btn" @click="show('book')"><Icon name="plus" />新建作品</button>
      <p v-if="current">点作品下方的「…」可以移入已有作品</p>
    </div>

    <Sheet :open="!!panel" :title="labels[panel]" @close="panel = ''">
      <template v-if="panel === 'actions'">
        <button class="list-row" @click="show('book')"><Icon name="plus" />新建作品</button>
        <button v-if="!current" class="list-row" @click="show('folder')"><Icon name="folder" />新建文件夹</button>
        <template v-else>
          <button class="list-row" @click="show('rename')"><Icon name="edit" />重命名文件夹</button>
          <button class="list-row" @click="show('dissolve')">解散文件夹</button>
        </template>
        <button class="list-row" @click="open(openIdeaBox())"><Icon name="star" />
          <span class="grow">灵感抽屉<small class="sub">{{ ideas }} 张灵感 · {{ box?.groups?.length || 0 }} 本以前的书</small></span>
          <span v-if="newIdeas">{{ newIdeas }} 张新便利贴</span>
        </button>
      </template>
      <template v-else-if="panel === 'move'">
        <p class="subject">{{ selected.title }}</p>
        <button v-if="current" class="list-row" @click="move(null)"><Icon name="back" />移回共写首页</button>
        <button v-for="f in folders.filter(f => f.id !== selected.shelfId)" :key="f.id" class="list-row" :aria-label="'移入' + f.title" @click="move(f.id)">
          <Icon name="folder" /><span class="grow">{{ f.title }}</span>
        </button>
        <button class="list-row" @click="show('folder', selected)"><Icon name="plus" />新建文件夹并移入</button>
      </template>
      <template v-else-if="panel === 'dissolve'">
        <p>文件夹里的作品会全部移回共写首页。</p>
        <button class="btn" @click="dissolve">确认解散</button>
      </template>
      <form v-else-if="panel" @submit.prevent="save">
        <input class="input" v-model="name" maxlength="60" :placeholder="panel === 'book' ? '作品名称' : '文件夹名称'" @input="error = ''" />
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="btn" :disabled="!name.trim()">确定</button>
      </form>
    </Sheet>
  </div>
</template>

<style src="../styles/script-title.css"></style>
<style scoped>
.write { max-width: 760px; padding: calc(var(--safe-top) + 12px) clamp(18px, 5vw, 32px) 90px; }
header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
header button { position: relative; justify-self: start; }
header button:last-child { justify-self: end; }
h2 { font-size: 1rem; text-align: center; margin: 16px 0 0; overflow-wrap: anywhere; }
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px clamp(20px, 7vw, 52px); margin-top: 26px; }
.tile { min-width: 0; }
.archived { opacity: .65; }
.open, .manage { position: relative; display: block; width: 100%; border: 0; background: none; padding: 0; color: var(--text); }
.open > :deep(.cover), .folder { border-radius: 0; box-shadow: 0 6px 14px #00000017; }
.folder { display: grid; position: relative; grid-template-columns: repeat(2,minmax(0,1fr)); grid-template-rows: repeat(2,minmax(0,1fr)); gap: 6%; padding: 6%; aspect-ratio: 2/3; background: color-mix(in srgb, var(--text) 8%, var(--bg)); }
.folder::after { content: ""; position: absolute; bottom: 0; right: 0; width: 13%; aspect-ratio: 1; background: linear-gradient(135deg, transparent 49%, color-mix(in srgb, var(--ink) 26%, var(--bg)) 50%); }
.folder :deep(.cover) { width: 100%; height: 100%; border-radius: 1px; box-shadow: 0 1px 3px #0001; }
.open :deep(.plain span) { font-size: min(15cqw, 90cqw / var(--length, 6), 18px); }
.empty-icon { grid-area: 1/1/3/3; place-self: center; color: var(--text-3); }
b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 10px; font-size: .83rem; font-weight: 600; }
.tile small, .manage { display: flex; align-items: center; justify-content: center; gap: 4px; font-size: .72rem; color: var(--text-2); min-height: 32px; }
i { position: absolute; right: -3px; top: -3px; width: 10px; height: 10px; background: var(--ink); border-radius: 50%; box-shadow: 0 0 0 2px var(--bg); }
.empty { text-align: center; color: var(--text-2); font-size: .84rem; }
.subject { overflow-wrap: anywhere; }
form { display: grid; gap: 14px; }
</style>
