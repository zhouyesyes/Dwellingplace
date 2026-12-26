<script setup>
import BackgroundThumb from "./BackgroundThumb.vue";
import ColorSwatches from "./ColorSwatches.vue";
import Icon from "./Icon.vue";

defineProps({
  backgrounds: Array,
  background: String,
  bubbles: Array,
  colors: Array,
  removable: Array,
});
const emit = defineEmits(["background", "add-background", "remove-background", "color", "custom", "remove-color"]);
</script>

<template>
  <div class="chat-appearance">
    <details class="appearance-section">
      <summary><span>换背景</span><Icon name="chevronDown" :size="12" /></summary>
      <div class="appearance-body">
        <div v-for="(id, index) in backgrounds" :key="id" class="background-option">
          <button type="button" :aria-pressed="background === id" @click="emit('background', id)">
            <BackgroundThumb :id="id" />背景 {{ index + 1 }}
            <Icon v-if="background === id" name="check" :size="12" />
          </button>
          <button type="button" :aria-label="'删除背景 ' + (index + 1)" @click="emit('remove-background', id)">×</button>
        </div>
        <button type="button" :aria-pressed="!background" @click="emit('background', null)">无背景<Icon v-if="!background" name="check" :size="12" /></button>
        <button type="button" @click="emit('add-background')">添加背景</button>
      </div>
    </details>
    <details class="appearance-section">
      <summary><span>换气泡</span><Icon name="chevronDown" :size="12" /></summary>
      <div class="appearance-body">
        <div v-for="bubble in bubbles" :key="bubble.id" class="bubble-option" @selectstart.prevent @contextmenu.prevent>
          <span>{{ bubble.label }}</span>
          <ColorSwatches :model-value="bubble.color" :colors="colors" :removable="removable" compact manage
            @update:model-value="emit('color', bubble.roleId, $event)" @custom="emit('custom', $event)" @remove="emit('remove-color', $event)" />
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.chat-appearance { min-width: 0; }
.appearance-section { margin-top: 10px; }
.appearance-section > summary { display: flex; align-items: center; justify-content: space-between; min-height: 34px; font-size: .86rem; font-weight: 600; list-style: none; cursor: pointer; }
.appearance-section > summary::-webkit-details-marker { display: none; }
.appearance-body { display: grid; gap: 8px; padding: 8px 0; }
.appearance-body button { display: flex; align-items: center; gap: 8px; border: 0; background: none; color: var(--text); padding: 7px 6px; text-align: left; font: inherit; }
.background-option { display: flex; gap: 6px; align-items: center; }
.background-option > button:first-child { flex: 1; }
.bubble-option { display: grid; gap: 8px; padding: 5px 0; }
.bubble-option > span { font-size: .83rem; color: var(--text-2); }
</style>
