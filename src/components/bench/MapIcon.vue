<script setup>
defineProps({ name: String });
const paths = {
  undo: "M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2",
  redo: "M15 5l5 5-5 5m5-5H10a6 6 0 0 0-6 6v2",
  list: "M4 5h.1M4 12h.1M4 19h.1M9 5h11M9 12h11M9 19h11",
  map: "M3 12h7M16 5h-6v14h6M16 3h5v4h-5zM16 17h5v4h-5z",
  peer: "M4 6h1M10 6h10M4 17h1M10 17h10M15 12v10",
  child: "M3 5h8v5H3zM7 10v7h5m3 0h7m-3.5-3.5v7",
  in: "M3 5h18M3 19h18M13 10h8M13 14h8M3 9l4 3-4 3",
  out: "M3 5h18M3 19h18M13 10h8M13 14h8M7 9l-4 3 4 3",
  type: "M2 19 8 5l6 14M4 14h8M15 12q6-3 6 2v5m0-5q-7 0-6 4 1 3 6-1",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  fold: "m7 10 5 5 5-5",
  back: "M20 12H4m6-6-6 6 6 6",
};
</script>
<template>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" :stroke-width="name==='more' ? 3 : 1.7" />
  </svg>
</template>
