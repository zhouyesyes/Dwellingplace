<script setup>
import { computed, ref, nextTick, watch } from "vue";
import MapBranch from "./MapBranch.vue";

const props = defineProps({ title: String, modelValue: String });
const emit = defineEmits(["update:modelValue", "rename"]);
const selected = ref(-1), canvas = ref(null), zoom = ref(1);
const lines = computed(() => props.modelValue ? props.modelValue.split("\n") : []);
// 用原文行号定位，只修改选中的行，保留其余缩进和空行。
const tree = computed(() => {
  const root = { id: -1, label: props.title, depth: -1, children: [], end: lines.value.length };
  const stack = [root], nodes = new Map([[-1, root]]);
  lines.value.forEach((line, id) => {
    if (!line.trim()) return;
    const depth = line.match(/^\s*/)[0].replaceAll("\t", "  ").length;
    while (stack.at(-1).depth >= depth) stack.pop().end = id;
    const node = { id, depth, label: line.trim(), children: [], end: lines.value.length };
    stack.at(-1).children.push(node);
    stack.push(node);
    nodes.set(id, node);
  });
  return { root, nodes };
});
const current = computed(() => tree.value.nodes.get(selected.value) || tree.value.root);
watch(() => props.modelValue, () => { selected.value = -1; });
async function choose(id) {
  selected.value = id;
  await nextTick();
  canvas.value?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
async function change(action) {
  const node = current.value, rows = lines.value.slice();
  let id = node.id;
  if (action === "remove") {
    if (!confirm("删除「" + node.label + "」和它下面的所有分支？")) return;
    rows.splice(id, node.end - id);
    id = -1;
  } else if (action === "rename") {
    if (id === -1) return emit("rename");
    const name = prompt("分支名称", node.label)?.trim();
    if (!name) return;
    rows[id] = rows[id].replace(/\S.*$/, () => name);
  } else {
    const name = prompt("新分支叫什么？")?.trim();
    if (!name) return;
    id = node.end;
    const depth = action === "peer" ? node.depth : node.children[0]?.depth ?? (node.id === -1 ? 0 : node.depth + 2);
    rows.splice(id, 0, " ".repeat(depth) + name);
  }
  emit("update:modelValue", rows.join("\n"));
  await nextTick();
  choose(id);
}
</script>

<template>
  <div class="actions">
    <button class="add" @click="change('child')">＋ 子分支</button>
    <button :disabled="selected === -1" @click="change('peer')">＋ 同级</button>
    <button @click="change('rename')">改名</button>
    <button :disabled="selected === -1" @click="change('remove')">删除</button>
  </div>
  <div ref="canvas" class="canvas">
    <div class="drawing" :style="{ zoom }">
      <MapBranch :node="tree.root" :selected="selected" :choose="choose" />
    </div>
  </div>
  <div class="actions">
    <small>点选主题后添加分支</small>
    <button aria-label="缩小" :disabled="zoom <= .5" @click="zoom -= .25">−</button>
    <button @click="zoom = 1; choose(-1)">{{ zoom * 100 }}%</button>
    <button aria-label="放大" :disabled="zoom >= 2" @click="zoom += .25">＋</button>
  </div>
</template>

<style scoped>
.canvas { overflow: auto; height: 52dvh; border-radius: var(--radius); background: radial-gradient(var(--line) 1px, transparent 1px) 0 0 / 18px 18px var(--card); }
.drawing { display: flex; width: max-content; min-width: 100%; min-height: 100%; justify-content: center; padding: 22px; box-sizing: border-box; }
.actions { display: flex; align-items: center; gap: 6px; margin: 12px 0; flex-wrap: wrap; }
small { margin-right: auto; color: var(--text-2); }
button { border: 0; box-shadow: var(--shadow-soft); padding: 10px; border-radius: 12px; background: var(--card); font-size: .87rem; }
.add { background: var(--ink); color: var(--on-ink); }
button:disabled { opacity: .42; }
</style>
