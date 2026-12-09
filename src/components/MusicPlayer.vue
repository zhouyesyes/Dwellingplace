<script setup>
import { computed, nextTick, ref, watch, onMounted, onBeforeUnmount } from "vue";
import Icon from "./Icon.vue";
import quietCover from "../assets/music/quiet-hours.svg";
import { getMusicPlayer, activePlaylist, playingPlaylist, playFromPlaylist, musicLibrary, musicRevision, musicStatus, addPlaylist, savedPosition } from "../lib/musicPlayer.js";
import { searchSongs, resolveCover, lyricOf, lineAt } from "../lib/music/music.mjs";
import { toast } from "../lib/toast.js";
import { lyricsWindowState, openLyricsWindow, closeLyricsWindow, attachLyricsPreview, releaseLyricsPreview } from "../lib/musicLyricsWindow.js";
defineProps({ compact: Boolean, carousel: Boolean });
const player = getMusicPlayer();
const pipPreview=ref(null);
watch(()=>lyricsWindowState.ready,()=>nextTick(()=>{if(lyricsWindowState.ready)attachLyricsPreview(pipPreview.value);else releaseLyricsPreview(pipPreview.value);}));
onMounted(()=>{if(lyricsWindowState.ready)attachLyricsPreview(pipPreview.value);});
onBeforeUnmount(()=>{if(!lyricsWindowState.open&&(lyricsWindowState.ready||lyricsWindowState.busy))closeLyricsWindow();else releaseLyricsPreview(pipPreview.value);});
const queueOpen = ref(false), query = ref(""), results = ref([]), searching = ref(false), error = ref("");
let searchVersion = 0;
const searchPanel = ref(null), searchScroll = ref(null), source = ref("auto"), page = ref(0), hasNext = ref(false);
let searchedQuery = "", searchedSource = "";
const playlist = computed(() => { musicRevision.value; return activePlaylist(); });
const playback = computed(() => { musicRevision.value; return playingPlaylist(); });
const library = computed(musicLibrary);
const current = computed(() => { musicRevision.value; return player.current(); });
const playing = computed(() => { musicRevision.value; return player.playing(); });
// 封面固定尺寸；抽屉变宽只增加可见卡片，不改变卡片大小。
const coverCards = computed(() => {
  const list = playback.value.list;
  if (!list.length) return [];
  const index = Math.max(0, list.indexOf(current.value));
  const count = Math.min(5, list.length);
  const start = -Math.floor(count / 2);
  return Array.from({ length: count }, (_, n) => {
    const offset = start + n, i = (index + offset + list.length) % list.length;
    return { song: list[i], index: i, offset };
  });
});
function chooseCover(card) { player.play(card.index, { playlist: playback.value }); }
const swipeStart = ref(null);
function endCoverSwipe(event) {
  if (!swipeStart.value) return;
  const dx = event.changedTouches[0].clientX - swipeStart.value.x;
  const dy = event.changedTouches[0].clientY - swipeStart.value.y;
  swipeStart.value = null;
  if (Math.abs(dx) > 35 && Math.abs(dx) > Math.abs(dy) * 1.5) dx < 0 ? player.next() : player.prev();
}
watch(coverCards, cards => loadCovers(cards.map(card => card.song)), { immediate: true });
const elapsed = computed(() => { musicRevision.value; return player.audio.readyState ? player.audio.currentTime : savedPosition(current.value); });
const duration = computed(() => { musicRevision.value; return Number.isFinite(player.audio.duration) ? player.audio.duration : 0; });
const previewLyrics = ref([]);
const loadingLyrics = ref(false);
watch(current, async (song, _, onCleanup) => {
  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  previewLyrics.value = [];
  loadingLyrics.value = !!song;
  if (!song) return;
  try {
    const lines = await lyricOf(song);
    if (!cancelled) previewLyrics.value = lines;
  } catch { /* 音源没返回歌词 */ }
  finally { if (!cancelled) loadingLyrics.value = false; }
}, { immediate: true });
const lyrics = computed(() => {
  musicRevision.value;
  const live = player.lyric();
  return live.length ? live : previewLyrics.value;
});
const currentLine = computed(() => Math.max(0, lineAt(lyrics.value, elapsed.value)));
function loadCovers(songs) {
  for (const song of songs) resolveCover(song).catch(() => {});
}
watch(() => [current.value, ...(queueOpen.value ? playlist.value.list : [])],
  songs => loadCovers(songs.filter(Boolean)), { immediate: true });
const lyricBox = ref(null);
let browseTimer;
function followLyric() {
  const box = lyricBox.value;
  const line = box?.querySelector(".current");
  if (line) box.scrollTop = line.offsetTop + (line.offsetHeight - box.clientHeight) / 2;
}
function browseLyrics() {
  clearTimeout(browseTimer);
  browseTimer = setTimeout(() => { browseTimer = null; followLyric(); }, 6000);
}
watch(lyrics, () => { clearTimeout(browseTimer); browseTimer = null; followLyric(); }, { flush: "post" });
watch(currentLine, () => { if (!browseTimer) followLyric(); }, { flush: "post" });
onMounted(followLyric);
onBeforeUnmount(() => clearTimeout(browseTimer));
const modeName = computed(() => ({ all: "列表循环", one: "单曲循环", shuffle: "随机播放" })[playback.value.mode || "all"]);
const sleepUntil = computed(() => { musicRevision.value; return player.sleepUntil(); });
const sleepLabel = computed(() => sleepUntil.value
  ? new Date(sleepUntil.value).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) + " 暂停"
  : "定时暂停");
function setSleepTimer(event) {
  player.setSleepTimer(Number(event.target.value));
  event.target.value = "";
}
const time = n => Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
function search() {
  searchedQuery = query.value.trim();
  searchedSource = source.value;
  results.value = [];
  page.value = 0;
  hasNext.value = false;
  return loadPage(1);
}
async function loadPage(target) {
  const version = ++searchVersion;
  error.value = "";
  searching.value = !!searchedQuery;
  if (!searchedQuery) return;
  try {
    const songs = await searchSongs(searchedQuery, target, { source: searchedSource });
    if (version !== searchVersion) return;
    if (!songs.length && target > 1) {
      hasNext.value = false;
      return;
    }
    results.value = songs.map(song => ({ ...song }));
    page.value = target;
    hasNext.value = songs.length > 0;
    loadCovers(results.value);
    await nextTick();
    if (version === searchVersion && searchScroll.value) searchScroll.value.scrollTop = 0;
  }
  catch (err) {
    if (version === searchVersion) {
      error.value = err.message?.includes("重复返回同一页")
        ? "这个音源没有返回下一页，可以换个音源重搜。"
        : "搜歌失败，请稍后重试";
    }
  }
  finally { if (version === searchVersion) searching.value = false; }
}
function newList() { const name = prompt("新歌单的名字"); if (name?.trim()) addPlaylist(name.trim()); }
function addSong(song, play) {
  const index = player.add({ ...song }, false, playlist.value);
  if (play) playFromPlaylist(index);
}
function removeSong(song) {
  const list = playlist.value;
  if (confirm("从「" + list.name + "」移除《" + song.title + "》？")) player.remove(list.list.indexOf(song), list);
}
function copySong(song, event) {
  const dest = library.value.playlists.find(p => p.id === event.target.value);
  event.target.value = "";
  if (!dest) return;
  player.add({ ...song }, false, dest);
  toast("已加入「" + dest.name + "」");
}
</script>
<template>
  <section class="music-surface" :class="{ compact, 'song-carousel': carousel, 'is-playing': playing }" aria-label="公共音乐播放器">
    <p class="music-eyebrow">OUR LITTLE SOUNDTRACK</p>
    <div class="music-heading" @touchstart.passive="e => swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY }" @touchend.passive="endCoverSwipe" @touchcancel="swipeStart = null">
      <div v-if="carousel" class="music-cover-deck">
        <!-- 两侧各自裁切，中间留出真实空区；不只依赖旋转图层的 z-index 遮挡。 -->
        <div v-for="side in [-1, 1]" :key="side" class="music-deck-side" :class="side < 0 ? 'deck-left' : 'deck-right'">
          <button v-for="card in coverCards.filter(c => c.offset * side > 0)" :key="card.offset" class="music-neighbor" :style="{ '--song-offset': card.offset, '--song-distance': Math.abs(card.offset) }" :aria-label="'播放：' + card.song.title" @click="chooseCover(card)"><img :src="card.song.cover || quietCover" alt="" referrerpolicy="no-referrer" @error="$event.target.src = quietCover"></button>
        </div>
      </div>
      <button class="music-album" :class="{ playing }" :aria-pressed="playing" :aria-label="(playing ? '暂停' : '播放') + '：' + (current?.title || '音乐')" :disabled="!playback.list.length" @click="player.toggle()">
        <span class="album-info">
          <span class="album-equalizer" aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <span class="song-info"><strong>{{ current?.title || "A little music" }}</strong><small>{{ current?.artist || "Your shared soundtrack" }}</small></span>
          <span class="album-time">{{ time(elapsed) }} / {{ time(duration) }}</span>
        </span>
        <span class="album-sleeve" v-memo="[current?.cover]">
          <img class="album-art" :src="current?.cover || quietCover" alt="" referrerpolicy="no-referrer" @error="$event.target.src = quietCover">
          <span class="album-hub" aria-hidden="true" />
        </span>
      </button>
      <p class="music-caption">{{ current?.title || '选首歌，在这里慢慢听。' }}<small v-if="carousel && !playing">{{ current?.artist }}</small></p>
    </div>
    <div ref="lyricBox" class="music-lyrics" tabindex="0" aria-label="歌词" @wheel.passive="browseLyrics" @touchmove.passive="browseLyrics" @pointerdown="browseLyrics" @keydown="browseLyrics">
      <p v-for="(line, i) in lyrics" :key="i" :class="{ current: i === currentLine }" :aria-current="i === currentLine ? 'true' : undefined">{{ line.text }}</p>
      <p v-if="!lyrics.length" class="lyric-empty">{{ loadingLyrics ? "正在加载歌词…" : current ? "暂无歌词" : "选首歌，在这里慢慢听。" }}</p>
    </div>
    <label class="music-seek" :class="{ disabled: !duration }" :style="{ '--music-progress': (duration ? Math.max(0, Math.min(100, elapsed / duration * 100)) : 0) + '%', '--music-ratio': duration ? Math.max(0, Math.min(1, elapsed / duration)) : 0 }">
      <span class="sr-only">播放进度</span>
      <input type="range" min="0" max="1000" :value="duration ? elapsed / duration * 1000 : 0" :disabled="!duration" @input="player.seek(Number($event.target.value) / 1000)">
      <span class="music-progress-star" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 2v12M2.8 5l10.4 6m0-6L2.8 11" /></svg></span>
    </label>
    <div class="music-time"><span>{{ time(elapsed) }}</span><span>{{ time(duration) }}</span></div>
    <div class="music-controls">
      <button :aria-label="modeName + '，点击切换'" :title="modeName" @click="player.mode()"><span aria-hidden="true">{{ playback.mode === 'shuffle' ? '⤨' : playback.mode === 'one' ? '↻₁' : '↻' }}</span></button>
      <button aria-label="上一首" :disabled="!playback.list.length" @click="player.prev()">‹</button>
      <button class="music-play" :aria-label="playing ? '暂停' : '播放'" :disabled="!playback.list.length" @click="player.toggle()">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path v-if="playing" d="M4 3h2.5v10H4zm5.5 0H12v10H9.5z" />
          <path v-else d="M4 2.5 13 8l-9 5.5z" />
        </svg>
      </button>
      <button aria-label="下一首" :disabled="!playback.list.length" @click="player.next()">›</button>
      <button aria-label="展开或收起歌单" :aria-expanded="queueOpen" @click="queueOpen = !queueOpen"><Icon name="menu" :size="18" /></button>
    </div>
    <div class="music-float-entry"><button type="button" :aria-pressed="lyricsWindowState.open" :disabled="lyricsWindowState.busy" @click="openLyricsWindow">{{ lyricsWindowState.busy ? '正在准备…' : lyricsWindowState.open ? '关闭悬浮歌词' : lyricsWindowState.ready ? '打开系统悬浮窗' : '悬浮歌词 · 试验' }}</button><div ref="pipPreview" v-show="lyricsWindowState.ready" class="pip-preview"></div><p v-if="lyricsWindowState.ready">画面已准备好。再点一次上方按钮打开系统小窗，也可以尝试预览视频自带的画中画入口。</p><button v-if="lyricsWindowState.ready" type="button" @click="closeLyricsWindow">取消准备</button><p v-if="lyricsWindowState.error" role="status">{{ lyricsWindowState.error }}</p><p v-else-if="lyricsWindowState.open">已打开系统小窗，可切换到其他 App 试试。后台歌词更新以设备实际表现为准。</p></div>
    <div v-if="current" class="music-source">
      <p v-if="musicStatus" class="music-status" role="status">{{ musicStatus }}</p>
      <button type="button" @click="player.skipSource()">切换音源</button>
      <select class="music-sleep" aria-label="定时暂停" @change="setSleepTimer">
        <option value="" disabled selected>{{ sleepLabel }}</option>
        <option v-for="minutes in [15, 30, 45, 60, 90]" :key="minutes" :value="minutes">{{ minutes }} 分钟后暂停</option>
        <option v-if="sleepUntil" value="0">取消定时</option>
      </select>
    </div>
    <div v-if="queueOpen || (carousel && !current)" class="music-queue">
      <div class="queue-tracks">
        <div v-for="(song, i) in playlist.list" :key="song.src + ':' + song.id" class="queue-track" :class="{ active: song === current }">
          <button @click="playFromPlaylist(i)">
            <span class="track-cover"><Icon name="music" :size="15" /><img v-if="song.cover" :key="song.cover" :src="song.cover" alt="" referrerpolicy="no-referrer" @error="$event.target.hidden = true"></span>
            <span class="track-copy"><strong>{{ song.title }}</strong><small>{{ song.artist }}</small></span>
          </button>
          <label v-if="library.playlists.length > 1" class="track-add">
            <span aria-hidden="true">+</span>
            <select :aria-label="'将《' + song.title + '》加入其他歌单'" @change="copySong(song, $event)">
              <option value="" disabled selected>加入其他歌单</option>
              <option v-for="dest in library.playlists.filter(p => p.id !== playlist.id)" :key="dest.id" :value="dest.id">{{ dest.name }}</option>
            </select>
          </label>
          <button class="track-remove" :aria-label="'从歌单移除' + song.title" @click="removeSong(song)">×</button>
        </div>
        <p v-if="!playlist.list.length">歌单还是空的，搜一首喜欢的歌。</p>
      </div>
      <div class="playlist-switch"><select v-model="library.active" aria-label="切换歌单"><option v-for="p in library.playlists" :key="p.id" :value="p.id">{{ p.name }}</option></select><button aria-label="新建歌单" @click="newList">+</button></div>
    </div>
    <button class="music-open-search" type="button" @click="searchPanel.showModal()">搜歌</button>
    <dialog ref="searchPanel" class="music-search-panel" aria-label="搜歌" @keydown.stop>
      <header class="music-search-header">
        <form class="music-search" @submit.prevent="search"><input v-model="query" aria-label="搜歌" placeholder="Search songs"><select v-model="source" aria-label="搜索音源"><option value="auto">自动</option><option value="netease">网易云</option><option value="qq">QQ 音乐</option></select><button :disabled="searching">{{ searching ? "…" : "Search" }}</button></form>
        <button class="music-close-search" type="button" autofocus @click="searchPanel.close()">关闭</button>
      </header>
      <div ref="searchScroll" class="music-search-scroll">
        <div class="music-results">
          <div v-for="song in results" :key="song.src + ':' + song.id" class="queue-track">
            <button @click="addSong(song, true)">
              <span class="track-cover"><Icon name="music" :size="15" /><img v-if="song.cover" :key="song.cover" :src="song.cover" alt="" referrerpolicy="no-referrer" @error="$event.target.hidden = true"></span>
              <span class="track-copy"><strong>{{ song.title }}</strong><small>{{ song.artist }}</small></span>
            </button>
            <button :aria-label="'加入歌单' + song.title" @click="addSong(song, false)">+</button>
          </div>
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="page && !results.length">没搜到歌曲，可以换个关键词或音源。</p>
        <div v-if="results.length" class="music-pages">
          <button type="button" :disabled="searching || page === 1" @click="loadPage(page - 1)">上一页</button>
          <span role="status">{{ searching ? "加载中…" : "第 " + page + " 页" + (hasNext ? "" : " · 已到底") }}</span>
          <button type="button" :disabled="searching || !hasNext" @click="loadPage(page + 1)">下一页</button>
        </div>
      </div>
    </dialog>
  </section>
</template>
