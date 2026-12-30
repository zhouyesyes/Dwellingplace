<script setup>
import { computed, inject } from "vue";
const props = defineProps({ node: Object });
const { active, folded, drop, keys, input, startDrag, toggle, save, paste, before } = inject("map");
const parts = computed(() => props.node.label.split(/(\*\*[^*]+\*\*|~~[^~]+~~|==[^=]+==|\*[^*]+\*)/g));
</script>

<template>
  <div class="branch" :class="{ root: node.id === -1 }">
    <div class="topic" :data-node="node.id" :class="drop?.id === node.id ? drop.position : ''">
      <button v-if="node.id >= 0" class="handle" aria-label="拖动分支" @pointerdown.stop.prevent="startDrag($event,node)">•</button>
      <div class="node-text">
        <div class="mirror" aria-hidden="true"><template v-for="(part,i) in parts" :key="i"><span v-if="i % 2 === 0">{{ part }}</span><strong v-else-if="part.startsWith('**')">{{ part.slice(2,-2) }}</strong><del v-else-if="part.startsWith('~~')">{{ part.slice(2,-2) }}</del><mark v-else-if="part.startsWith('==')">{{ part.slice(2,-2) }}</mark><em v-else>{{ part.slice(1,-1) }}</em></template></div>
        <div class="measure" aria-hidden="true">{{ node.label || " " }}</div>
        <textarea rows="1" :aria-label="node.id < 0 ? '中心主题' : '分支 ' + (node.id+1)" :value="node.label"
          :placeholder="node.id < 0 ? '标题' : '输入内容'" @focus="active = node.id"
          @blur="node.id < 0 && save()" @input="input($event,node)" @paste="paste($event,node)"
          @keydown="keys($event,node)" @beforeinput="before($event,node)" />
      </div>
      <button v-if="node.children.length" class="fold" :aria-label="folded.has(node.id) ? '展开' : '折叠'" @click="toggle(node)">{{ folded.has(node.id) ? '›' : '⌄' }}</button>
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
.node-text { position: relative; display: grid; min-width: 2em; max-width: min(420px,65vw); }
.measure,.mirror,textarea { grid-area: 1/1; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; letter-spacing: inherit; text-align: left; }
.measure { visibility: hidden; }
.mirror { pointer-events: none; }
.node-text:focus-within .mirror { visibility: hidden; }
textarea { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: none; outline: none; resize: none; background: transparent; color: inherit; overflow: hidden; appearance: none; }
textarea:not(:focus):not(:placeholder-shown) { color: transparent; -webkit-text-fill-color: transparent; }
.node-text:has(textarea:placeholder-shown) { min-width: 5em; }
mark { background: #f4dc86; color: #30270d; border-radius: 3px; }
.branch .topic .handle,.branch .topic .fold { width: 24px; height: 28px; flex: none; color: var(--muted); }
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
.down .branch { flex-direction: column; padding: 0 12px; }
.down .children { display: flex; padding: 40px 0 0; }
.down .children::before,.down .children > .branch::before { left: 50%; top: -20px; height: 20px; width: 0; border: none; border-left: 1px solid var(--rail); }
.down .children::before { top: 0; }
.down .children > .branch::after { top: -20px; left: 0; right: 0; width: auto; height: 0; border: none; border-top: 1px solid var(--rail); }
.down .children > .branch:first-child::after { left: 50%; }
.down .children > .branch:last-child::after { right: 50%; }
.outline .branch { display: block; padding: 0; }
.outline .children { border-left: 1px solid var(--rail); padding: 0 0 0 clamp(10px,2vw,24px); margin-left: 12px; }
.outline .root > .children { padding: 0; margin: 0; border: none; }
.outline .children::before,.outline .branch::before,.outline .branch::after { display: none; }
.outline .branch > .topic, .outline .root > .children > .branch > .topic { padding: 3px 0; background: transparent; color: inherit; align-items: flex-start; }
.outline .root > .topic { font-size: 23px; margin-bottom: 10px; }
.outline .node-text { flex: 1; max-width: none; }
.outline .topic:focus-within { outline: none; }
.outline .topic.child { background: var(--soft); }
.outline .branch.root { width: 100%; }
</style>
