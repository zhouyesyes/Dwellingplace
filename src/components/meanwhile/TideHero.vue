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
const menu = ref(false);
async function changeCover() {
  menu.value = false;
  const id = await pickAndCrop({ aspect: 2, title: "朋友圈头图" });
  if (id) store.profile.daysCover = id;
}
</script>

<template>
  <header class="moments-hero" :class="{ blank: !cover }">
    <button class="cover" :aria-label="cover ? '更换朋友圈头图' : '添加朋友圈头图'" @click="menu = true">
      <img v-if="cover" :src="cover" alt="" />
      <Icon name="image" :size="17" class="change" />
    </button>
    <div class="profile">
      <strong>{{ me.name }}</strong>
      <Avatar :img="me.avatar" :name="me.name" :color="me.color" :size="66" class="portrait" />
    </div>
  </header>
  <Sheet :open="menu" title="朋友圈头图" @close="menu = false">
    <button class="list-row" @click="changeCover">从相册选择</button>
    <button class="list-row" v-if="store.profile.daysCover" @click="store.profile.daysCover = null; menu = false">移除头图</button>
  </Sheet>
</template>

<style scoped>
.moments-hero { position:relative; margin-bottom:34px; }
.cover { display:block; width:100%; aspect-ratio:2; position:relative; overflow:hidden; border:0; padding:0; background:var(--bg); }
.cover img { display:block; width:100%; height:100%; object-fit:cover; }
.blank .cover { aspect-ratio:auto; height:100px; }
.blank .change { color:var(--text-2); filter:none; }
.blank .profile strong { color:var(--text); text-shadow:none; }
.cover:has(img)::after { content:""; position:absolute; inset:0; background:linear-gradient(transparent 52%, #1c10076b); }
.change { position:absolute; right:14px; top:14px; color:white; filter:drop-shadow(0 1px 3px #35231299); }
.profile { position:absolute; bottom:-19px; right:20px; left:20px; display:flex; align-items:center; justify-content:flex-end; gap:14px; pointer-events:none; }
.profile strong { color:white; text-shadow:0 1px 5px #201206bc; margin-bottom:12px; font-size:1.18rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.portrait { border-radius:14px; box-shadow:0 0 0 3px var(--card),0 5px 12px #20120624; }
</style>
