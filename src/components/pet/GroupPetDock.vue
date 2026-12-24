<script setup>
import {computed} from 'vue';
import PetDock from './PetDock.vue';
const props=defineProps({members:{type:Array,default:()=>[]},work:String,workRole:String});
const visible=computed(()=>{const list=props.members.slice(0,4),active=props.members.find(m=>m.id===props.workRole);return active&&!list.includes(active)?[...list.slice(0,3),active]:list});
</script>
<template><div class="group-pet-dock" aria-label="群聊桌宠"><div v-for="(m,i) in visible" :key="m.id" class="group-pet-slot" :style="{right:8+i*64+'px'}" :aria-label="m.name"><PetDock :role-id="m.id" :kind="m.kind" :work="workRole===m.id?work:null" :scale="2" :roam="false"/></div></div></template>
<style scoped>.group-pet-dock{position:absolute;left:0;right:0;top:0;height:0;pointer-events:none;z-index:3}.group-pet-slot{position:absolute;bottom:0;width:64px;height:0}.group-pet-slot :deep(.pet-dock){right:0!important}</style>
