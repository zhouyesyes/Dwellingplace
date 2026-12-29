<script setup>
import { computed, ref } from "vue";
import { referenceEntries } from "../lib/referenceLibrary.js";
import { stickerUrl } from "../lib/stickers.js";

const props = defineProps({ role: Object });
defineEmits(["edit", "create"]);
const query = ref("");
const category = ref("全部");
const entries = computed(() => referenceEntries(props.role));
const categories = computed(() => ["全部", ...new Set(entries.value.map(r => r.category))]);
const filtered = computed(() => entries.value.filter(r =>
  (category.value === "全部" || r.category === category.value) &&
  [r.title, r.content].join(" ").toLowerCase().includes(query.value.trim().toLowerCase())));
</script>

<template>
  <section class="library">
    <header><span>需要时，{{ role.name }} 会自己来翻。</span><button class="btn small soft" @click="$emit('create')">＋ 添加资料</button></header>
    <input v-model="query" class="input" type="search" placeholder="搜索名称、读后感或资料内容" aria-label="搜索资料库">
    <nav><button v-for="c in categories" :key="c" :aria-pressed="category === c" @click="category = c">{{ c }}</button></nav>
    <p v-if="!filtered.length">没有找到相符的资料</p>
    <details v-for="row in filtered" :key="row.id">
      <summary>
        <img v-if="row.img && stickerUrl(row)" :src="stickerUrl(row)" alt="">
        <small>{{ row.category }}</small><span>{{ row.title }}</span>
      </summary>
      <img v-if="row.img && stickerUrl(row)" class="picture" :src="stickerUrl(row)" :alt="row.title">
      <p v-if="row.content">{{ row.content }}</p>
      <button v-if="row.card?.referenceKind || row.card?.orientationCard" class="btn small soft" @click="$emit('edit', row.card)">编辑</button>
    </details>
  </section>
</template>

<style scoped>
.library {margin: 0 6px; color: var(--text); font-size: .88rem;}
header, nav, summary {display:flex; align-items:center; gap:8px;}
header {justify-content:space-between; margin:18px 0 12px; color:var(--text-2);font-size:.8rem;}
nav {flex-wrap:wrap; margin:14px 0;}
nav button {border:1px solid var(--line);border-radius:20px;padding:6px 10px;background:transparent;color:var(--text-2);}
nav [aria-pressed=true] {color:var(--card);background:var(--text);}
details {margin:8px 0;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:0 14px;overflow-wrap:anywhere;}
summary {padding:14px 0;cursor:pointer;}
summary::-webkit-details-marker {display:none;}
summary img {width:36px;height:36px;object-fit:contain;border-radius:9px;}
summary::after {content:'＋';margin-left:auto;color:var(--text-3);}
details[open] summary::after {content:'−';}
small {color:var(--text-2);flex:none;}
p {white-space:pre-wrap;line-height:1.75;margin:0 0 16px;color:var(--text-2);}
.picture {display:block;max-width:100%;max-height:300px;margin:0 auto 16px;}
details button {margin-bottom:12px;}
</style>
