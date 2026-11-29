<script setup>
import { useRouter } from "vue-router";
import GlobalMenu from "./GlobalMenu.vue";
import Icon from "./Icon.vue";
import { goBack } from "../lib/nav.js";
const props = defineProps({ title: String, home: { type: String, default: "/settings" } });
const router = useRouter();
const back = () => goBack(router, props.home);
</script>

<template>
  <header class="sub-header">
    <GlobalMenu />
    <button class="icon-btn" @click="back"><Icon name="back" /></button>
    <h1>{{ title }}</h1>
    <div class="right"><slot /></div>
  </header>
</template>

<style scoped>
.sub-header { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
h1 { flex: 1; margin: 0; font-size: 1.2rem; font-weight: 600; }
.right { display: flex; gap: 8px; }
</style>
