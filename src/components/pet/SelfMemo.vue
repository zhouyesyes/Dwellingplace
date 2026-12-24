<script setup>
import { computed } from 'vue';
import { selfMemosOf, SELF_MEMO_MAX } from '../../lib/selfMemo.js';
const props=defineProps({role:Object});const entries=computed(()=>selfMemosOf(props.role?.id));
</script>
<template><section class="self-memo" :aria-label="role.name+'给自己的备忘录'"><header><span>MEMO</span><small>{{ entries.length }} / {{ SELF_MEMO_MAX }}</small></header><ol v-if="entries.length"><li v-for="(memo,i) in entries" :key="memo.id+memo.token"><span class="memo-number" aria-hidden="true">{{ String(i+1).padStart(2,'0') }}</span><p>{{ memo.text }}</p></li></ol><p v-else class="memo-empty">给自己留的小记，会放在这里。</p></section></template>
<style scoped>
.self-memo {margin-top:12px;padding:13px 14px 15px;border:1px solid var(--shell-line);border-radius:12px;background:color-mix(in srgb,var(--card) 64%,var(--shell-paper));}
.self-memo header {display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--shell-muted);}
.self-memo header > span {font-size:9px;letter-spacing:1.5px;}
.self-memo header small {font-size:10px;}
.self-memo ol {list-style:none;margin:10px 0 0;padding:0;}
.self-memo li {display:flex;align-items:baseline;gap:10px;padding:9px 0;border-bottom:1px dashed var(--shell-line);}
.self-memo li:last-child {border-bottom:0;padding-bottom:0;}
.memo-number {flex:none;color:var(--shell-muted);font-size:9px;}
.self-memo li p {margin:0;min-width:0;font-size:11px;line-height:1.9;color:var(--shell-ink);overflow-wrap:anywhere;white-space:pre-wrap;}
.memo-empty {margin:12px 0 0;font-size:10px;line-height:1.8;color:var(--shell-muted);}
</style>
