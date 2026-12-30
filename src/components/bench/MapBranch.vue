<script setup>
defineProps({ node: Object, selected: Number, choose: Function });
</script>

<template>
  <div class="branch">
    <button :class="{ root: node.id === -1 }" :aria-pressed="selected === node.id" @click="choose(node.id)">{{ node.label }}</button>
    <div v-if="node.children.length" class="children">
      <MapBranch v-for="child in node.children" :key="child.id" :node="child" :selected="selected" :choose="choose" />
    </div>
  </div>
</template>

<style scoped>
.branch { display: flex; align-items: center; position: relative; padding: 9px 0; }
.children { padding-left: 36px; position: relative; }
.children::before, .children > .branch::before, .children > .branch::after {
  content: ""; position: absolute; left: -18px; width: 18px; top: 50%; border-top: 1.5px solid var(--accent);
}
.children::before { left: 0; }
.children > .branch::after { top: 0; bottom: 0; border: none; border-left: 1.5px solid var(--accent); pointer-events: none; }
.children > .branch:first-child::after { top: 50%; }
.children > .branch:last-child::after { bottom: 50%; }
button { border: 0; box-shadow: var(--shadow-soft); flex: none; width: max-content; max-width: 145px; overflow-wrap: anywhere; padding: 11px 16px; border-radius: 15px; background: var(--blue); line-height: 1.45; }
.branch:nth-child(3n+2) > button { background: var(--green); }
.branch:nth-child(3n) > button { background: var(--lilac); }
.root { background: var(--ink); color: var(--on-ink); font-weight: 600; }
button[aria-pressed=true] { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
