<script setup>
import { computed } from 'vue';
import sheet from '../../assets/meanwhile/days/holiday-and-moods.png';
import { daysArt, DAYS_ART_SIZE } from '../../lib/daysArt.mjs';
const props = defineProps({ name: String, label: String });
const crop = computed(() => daysArt[props.name]);
</script>

<template>
  <svg v-if="crop" class="day-sticker" :viewBox="crop.join(' ')" :role="label ? 'img' : undefined" :aria-label="label || undefined" :aria-hidden="label ? undefined : true" focusable="false" :style="name === 'pine' ? { clipPath: 'polygon(0 0, 100% 0, 100% 86%, 32% 86%, 12% 100%, 0 100%)' } : name === 'bauble' ? { clipPath: 'polygon(20% 0, 100% 0, 100% 100%, 0 100%, 0 25%)' } : undefined">
    <svg :x="crop[0]" :y="crop[1]" :width="crop[2]" :height="crop[3]" overflow="hidden">
      <image :href="sheet" :x="-crop[0]" :y="-crop[1]" :width="DAYS_ART_SIZE[0]" :height="DAYS_ART_SIZE[1]" />
    </svg>
  </svg>
</template>

<style scoped>
.day-sticker { display: inline-block; width: 1em; height: auto; aspect-ratio: 1; overflow: hidden; flex: none; vertical-align: middle; }
.day-sticker image { pointer-events: none; }
</style>
