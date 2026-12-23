<script setup>
// 页面叫「日常」，保留组件路径以兼容原来的记录入口。
</script>

<template>
  <header class="days-hero">
    <span class="eyebrow">OUR LITTLE DAYS</span>
    <h1>日常<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v16M3 6l14 8M3 14 14 6"/></svg></h1>
    <p>一起过的小日子。</p>
  </header>
</template>

<style scoped>
.days-hero { padding: 37px 24px 25px; color: var(--days-ink); }
.eyebrow { margin-left: 46px; font-size: 10px; letter-spacing: .23em; color: var(--days-muted); }
h1 { margin: 10px 0 6px; font-size: 29px; line-height: 1.3; font-weight: 500; letter-spacing: 3px; }
h1 svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: 1.6; fill: none; display: inline-block; margin-left: 12px; font-size: 18px; color: var(--days-accent); vertical-align: top; transform: rotate(12deg); }
p { margin: 0; font-size: 12px; letter-spacing: 1px; color: var(--days-muted); }
:root[data-appearance='christmas'] .days-hero h1 svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: 1.6; fill: none; color: #bd6654; }
@media(min-width: 700px) { .days-hero { padding: 42px 32px 30px; } }
</style>
