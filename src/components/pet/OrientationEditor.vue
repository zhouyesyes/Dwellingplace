<script setup>
import { ref, watch } from 'vue';
import { orientationFacts, saveOrientationNote } from '../../lib/roleOrientation.js';
import Sheet from '../Sheet.vue';
const props=defineProps({open:Boolean,role:Object});
const emit=defineEmits(['close']);const draft=ref('');
watch(()=>[props.open,props.role?.id],()=>{if(props.open&&props.role)draft.value=orientationFacts(props.role).note;},{immediate:true});
function save(){saveOrientationNote(props.role,draft.value);emit('close');}
</script>
<template><Sheet :open="open" :z="830" title="此刻 · 定位" @close="emit('close')"><div v-if="role" class="orientation-editor"><p>名字、模型和穿戴会跟着设置更新。这里可以补一句：希望 {{ role.name }} 怎样认识自己、你们的关系，或眼下想记着什么。</p><textarea v-model="draft" maxlength="400" rows="5" aria-label="给小机的此刻定位" placeholder="写一点想让它一直记着的定位……"/><div class="orientation-edit-footer"><small>{{ draft.length }} / 400</small><button class="btn" @click="save">保存</button></div><p class="orientation-note">定位会随每次聊天给它看；短期的小事仍记在原来的 24 小时「此刻」里。</p></div></Sheet></template>
<style scoped>
.orientation-editor p {font-size:12px;line-height:1.8;color:var(--text-2);}
.orientation-editor textarea {display:block;width:100%;resize:vertical;border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--card-2);color:var(--text);font:13px/1.8 var(--font);}
.orientation-edit-footer {display:flex;align-items:center;justify-content:space-between;margin-top:12px;gap:12px;}
.orientation-edit-footer small,.orientation-editor .orientation-note {font-size:10px;color:var(--text-3);}
</style>
