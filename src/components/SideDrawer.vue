<script setup>
import { ref, watch, nextTick, onBeforeUnmount, useId } from 'vue';
import Icon from './Icon.vue';
const props = defineProps({ open: Boolean, title: String });
const emit = defineEmits(['close']);
const panel = ref(null), titleId = useId();
let previousFocus;
const restore = () => { if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true }); };
watch(() => props.open, async on => {
  if (on) {
    previousFocus = document.activeElement;
    await nextTick();
    if (props.open) panel.value?.focus({ preventScroll: true });
  } else restore();
});
onBeforeUnmount(restore);
function keydown(event) {
  if (event.key === 'Escape') { event.stopPropagation(); emit('close'); return; }
  if (event.key !== 'Tab') return;
  const nodes = [...panel.value.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href]')].filter(n => n.getClientRects().length);
  const first = nodes[0], last = nodes.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.value)) { event.preventDefault(); first?.focus(); }
}
</script>
<template>
  <Teleport to="body"><Transition name="right-drawer"><div v-if="open" class="right-drawer-mask" @click.self="emit('close')" @keydown="keydown"><aside ref="panel" class="right-drawer-panel" :class="{ 'has-footer': !!$slots.footer }" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1"><header><h2 :id="titleId">{{ title }}</h2><button class="icon-btn" aria-label="关闭聊天抽屉" @click="emit('close')"><Icon name="close" :size="18" /></button></header><slot /><footer v-if="$slots.footer" class="right-drawer-footer"><slot name="footer" /></footer></aside></div></Transition></Teleport>
</template>
<style scoped>
.right-drawer-mask{position:fixed;inset:0;z-index:810;background:rgb(55 44 37 / 18%);}
.right-drawer-panel{position:absolute;inset:0 0 0 auto;width:min(84vw,340px);height:100dvh;overflow-y:auto;overscroll-behavior:contain;padding:calc(var(--safe-top) + 16px) 18px max(24px,var(--safe-bottom));border-radius:23px 0 0 23px;background:var(--shell-paper);color:var(--shell-ink);box-shadow:-12px 0 35px rgb(65 45 30 / 12%);outline:none;}
.right-drawer-panel>header{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;gap:10px;}
.right-drawer-panel.has-footer{display:flex;flex-direction:column;}
.right-drawer-panel.has-footer>*{flex-shrink:0;}
.right-drawer-footer{margin-top:auto;padding-top:28px;}
h2{font:500 13px var(--font);margin:0;}
.right-drawer-enter-active,.right-drawer-leave-active{transition:opacity .22s;}
.right-drawer-enter-active .right-drawer-panel,.right-drawer-leave-active .right-drawer-panel{transition:transform .26s ease;}
.right-drawer-enter-from,.right-drawer-leave-to{opacity:0;}
.right-drawer-enter-from .right-drawer-panel,.right-drawer-leave-to .right-drawer-panel{transform:translateX(100%);}
@media(prefers-reduced-motion:reduce){.right-drawer-enter-active,.right-drawer-leave-active,.right-drawer-panel{transition:none!important;}}
</style>
