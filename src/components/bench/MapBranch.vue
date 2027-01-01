<script setup>
import { inject } from "vue";
const props = defineProps({ node: Object });
import MapIcon from "./MapIcon.vue";
import { vMapText, markdown, render } from "../../lib/mapText.js";
const { active, folded, drop, keys, input, startDrag, toggle, save, paste, before, outline, editing, pick, selected, insert } = inject("map");
function finish(el) {
  render(el,markdown(el));
  editing.value = null;
  if (props.node.id < 0) save();
}
</script>

<template>
  <div class="branch" :class="{ root: node.id === -1 }">
    <div class="topic" @click="!outline && editing!==node.id && pick(node)" :data-drag="!outline && selected===node.id && node.id>=0 ? 'yes' : null"
      @pointerdown="!outline && selected===node.id && node.id>=0 && !$event.target.closest('button') && startDrag($event,node)" :data-node="node.id" :class="[drop?.id === node.id ? drop.position : '',{chosen:selected===node.id}]">
      <button v-if="outline && node.id >= 0" class="handle" aria-label="拖动分支" @pointerdown.stop.prevent="startDrag($event,node)" @click="pick(node)"></button>
      <div class="node-text" role="textbox" v-map-text="node.label" :contenteditable="outline || editing===node.id"
        :aria-label="node.id < 0 ? '中心主题' : '分支 ' + (node.id+1)"
        :data-placeholder="node.id < 0 ? '标题' : '输入内容'"


        @focus="active=node.id; editing=node.id; selected=null"
        @blur="finish($event.target)" @input="input($event,node)" @paste="paste($event,node)"
        @compositionstart="$event.target.composing=true" @compositionend="$event.target.composing=false; input($event,node)"
        @drop.prevent @keydown="keys($event,node)" @beforeinput="before($event,node)" />
      <button v-if="outline && node.children.length" class="fold" :aria-label="folded.has(node.id) ? '展开' : '折叠'" @click="toggle(node)"><MapIcon name="fold" :style="{transform:folded.has(node.id)?'rotate(-90deg)':''}"/></button>
      <button v-if="!outline && selected===node.id" class="branch-add" aria-label="添加下级" @click.stop="insert(true)"><MapIcon name="plus"/></button>
    </div>
    <div v-if="node.children.length && !folded.has(node.id)" class="children">
      <MapBranch v-for="child in node.children" :key="child.id" :node="child" />
    </div>
  </div>
</template>

<style scoped>
.branch,.children,.topic { position: relative; }
.branch { display: flex; align-items: center; padding: 9px 0; }
.topic { display: flex; align-items: center; flex: none; border-radius: 10px; padding: 6px 9px; font-size: 16px; line-height: 1.65; cursor: text; }
.root > .topic { background: var(--fg); color: var(--paper); font-weight: 600; padding: 8px 15px; }
.root > .children > .branch > .topic { background: var(--soft); }
.topic:focus-within,.topic.child { outline: 1.5px solid var(--focus); outline-offset: 2px; }
.topic.before { box-shadow: 0 -3px var(--focus); }
.topic.after { box-shadow: 0 3px var(--focus); }
.node-text { min-width: 1em; max-width: min(420px,65vw); white-space: pre-wrap; overflow-wrap: anywhere; outline: none; }
.node-text[contenteditable=false] { cursor: grab; user-select: none; -webkit-user-select: none; }
.node-text:empty::before { content: attr(data-placeholder); opacity: .5; }
.node-text :deep(mark) { background: #f4dc86; color: #30270d; border-radius: 3px; }
.topic.chosen { outline: 2px solid var(--rail); z-index: 2; }
.topic button.branch-add { position:absolute; left:calc(100% + 5px); top:calc(50% - 13px); width:26px; height:26px; border-radius:50%; color:var(--paper); background:var(--fg); }
.down .drawing > .branch > .topic button.branch-add { left:calc(50% - 13px); top:calc(100% + 5px); }
.branch .topic .handle,.branch .topic .fold { width: 24px; height: 28px; flex: none; color: var(--muted); }
.topic[data-drag] { -webkit-touch-callout:none; user-select:none; -webkit-user-select:none; touch-action:none; cursor:grab; }
.topic .handle::before { content:""; width:5px; height:5px; border-radius:50%; background:currentColor; }
.branch .topic .handle { height:1.65em; font-size:16px; }
.topic .handle { touch-action: none; cursor: grab; user-select: none; -webkit-touch-callout: none; font-size: 20px; }
.root > .topic .fold { color: inherit; }
.children { padding-left: 40px; }
.children::before,.children > .branch::before,.children > .branch::after {
  content: ""; position: absolute; left: -20px; width: 20px; top: 50%; border-top: 1px solid var(--rail); pointer-events: none;
}
.children::before { left: 0; }
.children > .branch::after { top: 0; bottom: 0; border: none; border-left: 1px solid var(--rail); }
.children > .branch:first-child::after { top: 50%; }
.children > .branch:last-child::after { bottom: 50%; }
.down .drawing > .branch { flex-direction:column; padding:0 12px; }
.down .drawing > .branch > .children { display:flex; padding:40px 0 0; }
.down .drawing > .branch > .children::before { top:0; left:50%; height:20px; width:0; border-left:1px solid var(--rail); }
.down .drawing > .branch > .children > .branch { flex-direction:column; align-items:flex-start; padding:0 20px; }
.down .drawing > .branch > .children > .branch::before { top:-20px; left:50%; height:20px; width:0; border-left:1px solid var(--rail); }
.down .drawing > .branch > .children > .branch::after { top:-20px; left:0; right:0; width:auto; height:0; border:none; border-top:1px solid var(--rail); }
.down .drawing > .branch > .children > .branch:first-child::after { left:50%; }
.down .drawing > .branch > .children > .branch:last-child::after { right:50%; }
.down .drawing > .branch > .children > .branch > .topic { width:100%; justify-content:center; background:var(--soft); }
.down .children .children { padding:0 0 0 32px; }
.down .children .children::before { display:none; }
.down .children .children > .branch { flex-direction:column; align-items:flex-start; padding:10px 0 0; }
.down .children .children > .branch::before { top:29px; left:-16px; width:16px; }
.down .children .children > .branch::after { top:0; left:-16px; }
.down .children .children > .branch:last-child::after { height:29px; }
.down .drawing > .branch > .children > .branch > .children { margin-left:0; }
.outline .branch { display: block; padding: 0; }
.outline .children { border-left: 1px solid var(--rail); padding: 0 0 0 clamp(4px,1vw,10px); margin-left: 12px; }
.outline .root > .children { padding: 0; margin: 0; border: none; }
.outline .children::before,.outline .branch::before,.outline .branch::after { display: none; }
.outline .branch > .topic, .outline .root > .children > .branch > .topic { padding: 3px 0; background: transparent; color: inherit; align-items: flex-start; }
.outline .root > .topic { font-size: 23px; margin-bottom: 10px; }
.outline .node-text { flex: 1; max-width: none; }
.outline .topic:focus-within { outline: none; }
.outline .topic.child { background: var(--soft); }
.outline .branch.root { width: 100%; }
</style>
