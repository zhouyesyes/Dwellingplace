<script setup>
import MusicPlayer from './MusicPlayer.vue';
import { homeDrawerOpen } from '../lib/homeShell.js';
import { startMusicResize } from '../lib/musicDock.js';
defineProps({ tablet: Boolean });
</script>
<template>
  <section class="music-dock" aria-label="音乐区">
    <div class="music-dock-scroll"><header><span>SOUNDTRACK</span><button v-if="!tablet" class="icon-btn" aria-label="关闭音乐抽屉" @click="homeDrawerOpen = false">×</button></header>
    <MusicPlayer compact carousel /></div>
    <button class="music-resize" aria-label="左右拖动调整音乐区宽度" @pointerdown="startMusicResize" @keydown.left.prevent="$emit('resize', -20)" @keydown.right.prevent="$emit('resize', 20)"></button>
  </section>
</template>
