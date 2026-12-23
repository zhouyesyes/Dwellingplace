<template>
  <header class="days-hero"><h1>OUR LITTLE DAYS</h1></header>
</template>

<style scoped>
/* 与公共返回按钮共用顶距和36px高度，日夜和平板都按同一条中线对齐。 */
.days-hero { padding: calc(var(--safe-top) + 18px) 24px 30px 74px; color: var(--days-muted); }
h1 { margin: 0; height: 36px; display: flex; align-items: center; font: 400 10px/1.4 var(--font); letter-spacing: .22em; }
</style>
