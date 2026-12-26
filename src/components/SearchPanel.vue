<script setup>
// 搜聊天 / 收藏：从小世界点进来，和小世界一样只占右边半边
import { ref, computed, watch } from "vue";
import { store, roleById } from "../store/index.js";
import { searchChats, snippet, isFav, toggleFav, whoName } from "../lib/recall.js";
import { meName } from "../lib/chat.js";
import HtmlBlock from "./HtmlBlock.vue";
import Icon from "./Icon.vue";

const props = defineProps({ open: Boolean, roleId: String, threadId: String, embedded: Boolean });
const emit = defineEmits(["close", "go"]);
const role = computed(() => roleById(props.roleId));
const groupThread = computed(() => store.threads.find(t => t.id === props.threadId && t.group));
const me = computed(() => (role.value ? meName(role.value) : "我"));

const view = ref("chats"); // chats：搜聊天；favs：收藏
const q = ref("");
const hits = ref([]);
const searching = ref(false);
const openHit = ref({});
let timer = 0;
watch([q, () => props.roleId, () => props.threadId], (_, __, onCleanup) => {
  let active = true;
  clearTimeout(timer);
  onCleanup(() => { active = false; clearTimeout(timer); });
  const query = q.value, roleId = props.roleId, threadId = props.threadId;
  timer = setTimeout(async () => {
    if (!query.trim() || !roleId && !threadId) { hits.value = []; searching.value = false; return; }
    searching.value = true;
    try {
      const results = await searchChats(roleId, query, { limit: 100, threadId });
      if (active) hits.value = results;
    } finally { if (active) searching.value = false; }
  }, 300);
});
const favs = computed(() => (store.favorites || []).filter(f => props.threadId ? f.threadId === props.threadId : f.roleId === props.roleId));
const unfav = f => store.favorites.splice(store.favorites.indexOf(f), 1);
const when = ts => new Date(ts).toLocaleString("zh-CN", { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
</script>

<template>
  <Teleport to="body" :disabled="embedded">
    <Transition name="sp">
      <div v-if="open && (role || groupThread)" class="sp-mask" :class="{ embedded }" @click.self="!embedded && emit('close')">
        <aside class="sp" @click.stop>
          <div class="sp-head">
            <div class="tabs">
              <button :class="{ on: view === 'chats' }" @click="view = 'chats'">搜聊天</button>
              <button :class="{ on: view === 'favs' }" @click="view = 'favs'">收藏<template v-if="favs.length"> {{ favs.length }}</template></button>
            </div>
            <button v-if="!embedded" class="x" aria-label="关上" @click="emit('close')"><Icon name="close" :size="18" /></button>
          </div>

          <template v-if="view === 'chats'">
            <div class="search">
              <Icon name="search" :size="17" />
              <input v-model="q" aria-label="搜索聊天记录" :placeholder="groupThread ? '搜索本群聊记录' : '搜你们说过的话（空格隔开：都要有）'" />
            </div>
            <div class="hits">
              <article v-for="h in hits" :key="h.m.id" class="hit" :class="{ mine: h.m.from === 'user' }" @click="openHit[h.m.id] = !openHit[h.m.id]">
                <div class="meta"><span>{{ when(h.m.ts) }} · {{ h.m.from === "user" ? me : roleById(h.m.who)?.name || role?.name || "成员" }}</span>
                  <button class="star" :class="{ on: isFav(h.m) }" :aria-label="isFav(h.m) ? '取消收藏' : '收藏'" @click.stop="toggleFav(h.thread, h.m)"><Icon name="star" :size="17" /></button></div>
                <p>{{ openHit[h.m.id] ? h.text : snippet(h.text, q) }}</p>
                <button v-if="openHit[h.m.id]" class="btn soft small" @click.stop="emit('go', h.thread.id, h.m.id)">去这段对话</button>
              </article>
            </div>
            <p v-if="searching" class="hint">在找……</p>
            <p v-else-if="q.trim() && !hits.length" class="hint">没有找到，换个词试试</p>
            <p v-else-if="!q.trim()" class="hint">{{ groupThread ? '输入关键词，查找本群聊记录。' : '输入一个词，在你们所有的聊天里找。' }}点一条看全文，点 ☆ 收藏。</p>
          </template>

          <template v-else>
            <div class="hits">
              <article v-for="f in favs" :key="f.id" class="hit" :class="{ mine: f.from === 'user' }" @click="openHit[f.id] = !openHit[f.id]">
                <div class="meta"><span>{{ when(f.ts) }} · {{ whoName(f, me) }}</span>
                  <button class="star on" aria-label="取消收藏" @click.stop="unfav(f)"><Icon name="star" :size="17" /></button></div>
                <button v-if="f.pages?.length" class="btn soft small" @click.stop="openHit[f.id] = !openHit[f.id]">{{ openHit[f.id] ? "收起卡片" : "打开互动卡片" }}</button>
                <div v-if="openHit[f.id] && f.pages?.length" @click.stop>
                  <HtmlBlock v-for="(block, i) in f.pages" :key="i" :block="block" />
                </div>
                <p :class="{ clamp: !openHit[f.id] }">{{ f.text }}</p>
                <button v-if="openHit[f.id] && store.threads.some(t => t.id === f.threadId)" class="btn soft small" @click.stop="emit('go', f.threadId, f.msgId)">去这段对话</button>
              </article>
            </div>
            <p v-if="!favs.length" class="hint">还没有收藏。在聊天里长按一条消息点「收藏」，或者搜到以后点 ☆。</p>
          </template>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sp-mask { position: fixed; inset: 0; z-index: 810; background: rgba(30, 30, 40, .18); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.sp {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(86vw, 420px); overflow-y: auto;
  padding: calc(var(--safe-top) + 16px) 14px calc(var(--safe-bottom) + 24px);
  background: rgba(var(--glass-rgb), .9); -webkit-backdrop-filter: blur(22px); backdrop-filter: blur(22px);
  border-radius: 26px 0 0 26px; box-shadow: -10px 0 40px rgba(30, 30, 50, .14);
}
.sp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.tabs { display: flex; gap: 6px; background: rgba(var(--glass-rgb), .7); padding: 4px; border-radius: 999px; }
.tabs button { border: 0; background: none; padding: 6px 14px; border-radius: 999px; font-size: .85rem; color: var(--text-2); }
.tabs button.on { background: var(--ink); color: var(--on-ink); font-weight: 600; }
.x { border: 0; background: rgba(var(--glass-rgb), .8); width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; color: var(--text-2); }
.search { display: flex; align-items: center; gap: 8px; background: var(--card); border-radius: 999px; padding: 9px 14px; margin-bottom: 12px; color: var(--text-3); box-shadow: var(--shadow-soft); }
.search input { flex: 1; border: 0; outline: none; background: none; font-size: .9rem; color: var(--text); min-width: 0; }
.hits { display: flex; flex-direction: column; gap: 10px; }
.hit { background: var(--card); border-radius: 16px; padding: 11px 13px; box-shadow: var(--shadow-soft); cursor: pointer; border-left: 4px solid var(--blue); }
.hit.mine { border-left-color: var(--pink); }
.meta { display: flex; justify-content: space-between; align-items: center; font-size: .72rem; color: var(--text-3); }
.hit p { margin: 4px 0 0; font-size: .88rem; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.hit p.clamp { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.hit .btn { margin-top: 8px; }
.star { border: 0; background: none; color: var(--text-3); padding: 2px; }
.star.on { color: #e0a53a; }
.star.on :deep(path) { fill: currentColor; }
.hint { text-align: center; color: var(--text-3); font-size: .82rem; margin: 24px 8px; }
.sp-enter-active, .sp-leave-active { transition: opacity .25s; }
.sp-enter-active .sp, .sp-leave-active .sp { transition: transform .3s cubic-bezier(.2, .8, .2, 1); }
.sp-enter-from, .sp-leave-to { opacity: 0; }
.sp-enter-from .sp, .sp-leave-to .sp { transform: translateX(100%); }
.sp-mask.embedded{position:static;background:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
.embedded .sp{position:static;width:100%;height:auto;padding:0;background:none;backdrop-filter:none;-webkit-backdrop-filter:none;border-radius:0;box-shadow:none;}
.embedded .tabs{gap:0;}.embedded .tabs button{padding:6px 10px;}.embedded .search{padding:9px 10px;}
</style>
