<script setup>
import { useImage } from "../../lib/images.js";
const props = defineProps({ img: String });
const url = useImage(() => props.img);
</script>
<template><img v-if="url" :src="url" alt="" /></template>
