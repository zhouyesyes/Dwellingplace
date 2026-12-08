<script setup>
import { useRoute } from "vue-router";
import { homeDrawerOpen } from "../lib/homeShell.js";
import { tabletLayout } from "../lib/layout.js";
import Icon from "./Icon.vue";
const route = useRoute();
</script>
<template><button v-if="!route.meta.tab && !tabletLayout" class="icon-btn global-menu" aria-label="打开全局抽屉" @click="homeDrawerOpen = true"><Icon name="menu" /></button></template>
<style scoped>.global-menu { flex: none; }</style>
