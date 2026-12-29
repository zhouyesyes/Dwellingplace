<script setup>
import { computed, ref } from "vue";
import { store } from "../../store/index.js";
import { useImage, pickAndCrop } from "../../lib/images.js";
import { ME, whoInfo } from "../../lib/meanwhile.js";
import Sheet from "../Sheet.vue";
import Avatar from "../Avatar.vue";
import Icon from "../Icon.vue";

const me = computed(() => whoInfo(ME));
const cover = useImage(() => store.profile.daysCover);
const room = import.meta.env.BASE_URL + "home/room.webp";
const menu = ref(false);
async function changeCover() {
  menu.value = false;
  const id = await pickAndCrop({ aspect: 2, title: "朋友圈头图" });
  if (id) store.profile.daysCover = id;
}
</script>

<template>
  <header class="moments-hero">
    <button class="cover" aria-label="更换朋友圈头图" @click="menu = true">
      <img :src="cover || room" :class="{ room: !cover }" alt="" />
      <Icon name="image" :size="17" class="change" />
    </button>
    <div class="profile">
      <strong>{{ me.name }}</strong>
      <Avatar :img="me.avatar" :name="me.name" :color="me.color" :size="66" class="portrait" />
    </div>
  </header>
  <Sheet :open="menu" title="朋友圈头图" @close="menu = false">
    <button class="list-row" @click="changeCover">从相册选择</button>
    <button class="list-row" :disabled="!store.profile.daysCover" @click="store.profile.daysCover = null; menu = false">恢复默认</button>
  </Sheet>
</template>

<style scoped>
.moments-hero { position:relative; margin-bottom:34px; }
.cover { display:block; width:100%; aspect-ratio:2; position:relative; overflow:hidden; border:0; padding:0; background:#e5cab0; }
.cover img { display:block; width:100%; height:100%; object-fit:cover; }
.cover img.room { transform:scale(1.24); object-position:50% 47%; }
.cover::after { content:""; position:absolute; inset:0; background:linear-gradient(transparent 52%, #1c10076b); }
.change { position:absolute; right:14px; top:14px; color:white; filter:drop-shadow(0 1px 3px #35231299); }
.profile { position:absolute; bottom:-19px; right:20px; left:20px; display:flex; align-items:center; justify-content:flex-end; gap:14px; pointer-events:none; }
.profile strong { color:white; text-shadow:0 1px 5px #201206bc; margin-bottom:12px; font-size:1.18rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.portrait { border-radius:14px; box-shadow:0 0 0 3px var(--card),0 5px 12px #20120624; }
</style>
