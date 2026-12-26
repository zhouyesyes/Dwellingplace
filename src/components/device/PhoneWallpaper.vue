<script setup>
// 用固定坐标排山脊与树影，换应用和调整大小时壁纸保持不动。
defineProps({ winter: Boolean });
const trees = Array.from({length: 54}, (_, i) => ({
  x: i * 6 - 6, y: 392 + Math.sin(i * .09) * 32 - i * .48,
  scale: .35 + (i * 41 % 17) / 16,
}));
</script>
<template>
  <svg class="wallpaper" viewBox="0 0 300 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="phone-sky" x2="0" y2="1">
        <stop stop-color="var(--sky)"/><stop offset=".38" stop-color="var(--device-tint)"/>
        <stop offset=".56" stop-color="#ffdda7"/><stop offset="1" stop-color="#854456"/>
      </linearGradient>
      <radialGradient id="phone-glow">
        <stop stop-color="#fff4c6" stop-opacity=".9"/><stop offset="1" stop-color="#ffcb96" stop-opacity="0"/>
      </radialGradient>
      <path id="phone-fir" d="M0 -50L-6 -30L-3 -32L-9 -18L-5 -20L-12 -3L0 -6L12 -3L5 -20L9 -18L3 -32L6 -30Z"/>
    </defs>
    <rect width="300" height="600" fill="url(#phone-sky)"/>
    <circle cx="204" cy="274" r="136" fill="url(#phone-glow)"/>
    <circle cx="204" cy="274" r="28" fill="#fff6d5"/>
    <g fill="white">
      <circle v-for="i in (winter ? 86 : 28)" :key="i" :cx="i*137%300" :cy="i*i*71%283" :r="(i%4+1)*(winter ? .42 : .22)" :opacity=".35+i%6*.11"/>
      <path d="M50 174l1 5 4 1-4 1-1 5-1-5-4-1 4-1zM251 89l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>
    </g>
    <path fill="#915564" opacity=".36" d="M0 266L38 283L63 273L82 289L112 302L162 287L211 313L272 282L300 287V428H0Z"/>
    <path fill="var(--ridge)" opacity=".58" d="M0 329Q42 306 79 326T172 316L205 303L237 300L300 259V470H0Z"/>
    <path fill="var(--ridge)" d="M0 299Q91 326 132 357T300 325V600H0Z"/>
    <g fill="var(--forest)">
      <use v-for="(tree,i) in trees" :key="i" href="#phone-fir" :transform="'translate('+tree.x+' '+tree.y+') scale('+tree.scale+')'"/>
      <path d="M0 381Q75 417 150 388T300 323V600H0Z"/>
    </g>
    <path d="M0 391Q68 385 157 418T300 428V600H0Z" fill="#101526" opacity=".36"/>
  </svg>
</template>
<style scoped>
.wallpaper{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;--sky:color-mix(in srgb,var(--device-tint) 28%,#383252);--ridge:color-mix(in srgb,var(--device-tint) 36%,#332940);--forest:color-mix(in srgb,var(--device-tint) 12%,#1e2036)}
.festive .wallpaper{--sky:#183f39;--ridge:#45584b;--forest:#15352f}
:root[data-theme="dark"] .wallpaper{--sky:#111831;filter:brightness(.78)}
</style>
