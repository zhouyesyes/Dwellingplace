<script setup>
// 饮品和甜点全由SVG几何绘制，AI只决定配色、杯型和配料，没有远程图片。
import { computed, useId } from 'vue';
const props = defineProps({ drink: Object, dessert: Object });
const id = 'daily-' + useId().replace(/:/g, '-');
// 杯身只画两侧与底部，杯口由唯一一条椭圆构成，避免重复套圈。
const shapes = {
 tumbler: { path:'M49 63L54 153Q93 166 130 153L135 63',x:49,w:86,top:63,bottom:155,ground:9,stem:'' },
 tall: { path:'M63 39L67 155Q93 164 119 155L123 39',x:63,w:60,top:39,bottom:156,ground:9,stem:'' },
 coupe: { path:'M43 76Q49 122 96 126Q143 120 143 76',x:43,w:100,top:76,bottom:126,ground:-2,stem:'M93 127Q91 143 93 158M93 158C88 163 70 163 70 167C76 172 110 172 116 167C115 164 98 163 93 158' },
 goblet: { path:'M58 39L52 84Q52 124 93 129Q134 123 134 84L128 39',x:58,w:70,top:39,bottom:128,ground:-2,stem:'M93 130V158M93 158C85 163 70 163 70 167C77 173 108 173 116 167C114 163 101 163 93 158' },
 mug: { path:'M52 65L56 150Q91 164 127 150L131 65',x:52,w:79,top:65,bottom:152,ground:12,stem:'M131 83C166 69 170 120 130 128M133 92C151 84 157 113 131 118' },
 teacup: { path:'M42 95Q49 142 95 146Q140 140 142 95',x:42,w:100,top:95,bottom:145,ground:6,stem:'M141 101C172 87 171 128 136 131M147 106C158 100 160 120 143 122M72 150Q93 155 115 150M47 156Q94 170 141 156' },
 flute: { path:'M75 31L77 104Q79 122 93 124Q107 122 109 104L111 31',x:75,w:36,top:31,bottom:124,ground:-2,stem:'M93 125V158M93 158C85 163 73 163 73 167C80 171 106 171 113 167C111 164 101 163 93 158' },
 martini: { path:'M40 62L88 119Q93 125 98 119L146 62',x:40,w:106,top:62,bottom:123,ground:-2,stem:'M93 124V158M93 158C85 163 70 163 70 167C77 172 109 172 116 167C114 164 101 163 93 158' },
 balloon: { path:'M62 42C46 62 40 90 56 109Q69 126 93 128Q117 126 130 109C146 90 140 62 124 42',x:62,w:62,top:42,bottom:128,ground:-2,stem:'M93 129V158M93 158C85 163 70 163 70 167C77 172 109 172 116 167C114 164 101 163 93 158' },
};
const cup = computed(() => shapes[props.drink.glass] || shapes.tumbler);
const liquid = computed(() => cup.value.bottom - (cup.value.bottom-cup.value.top)*props.drink.fill);
const garnish = computed(() => `translate(${cup.value.x+cup.value.w*.88} ${cup.value.top+2})`);
const dessertTop = computed(() => ({cake:92,pudding:104,tart:131,cookie:137,roll:110,cupcake:92,macaron:127}[props.dessert.kind] || 100));
// 按实际杯型与点缀收掉画布上沿空白，保留高脚杯/吸管的完整空间。
const artTop = computed(() => Math.min(
 cup.value.top + cup.value.ground - (['cherry','mint'].includes(props.drink.garnish) ? 18 : 8),
 props.drink.straw ? 27 + cup.value.ground : Infinity, 72,
) - 6);
</script>

<template>
 <svg class="special-art" :viewBox="`0 ${artTop} 340 ${179-artTop}`" role="img" :aria-label="`${drink.name}与${dessert.name}的手绘插画`">
  <defs>
   <linearGradient :id="id+'-liquid'" x1="0" y1="0" x2=".15" y2="1"><stop :stop-color="drink.topColor"/><stop offset="1" :stop-color="drink.color"/></linearGradient>
   <linearGradient :id="id+'-glass'" x1="0" x2="1"><stop stop-color="#fffdf7" stop-opacity=".1"/><stop offset=".35" stop-color="#fff" stop-opacity=".4"/><stop offset="1" stop-color="#e7e4d5" stop-opacity=".14"/></linearGradient>
   <linearGradient :id="id+'-cake'" x1="0" y1="0" x2=".4" y2="1"><stop :stop-color="dessert.creamColor"/><stop offset="1" :stop-color="dessert.color"/></linearGradient>
   <clipPath :id="id+'-clip'"><path :d="cup.path"/></clipPath>
   <filter :id="id+'-grain'" x="-.1" y="-.1" width="1.2" height="1.2"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="2" seed="7" result="noise"/><feColorMatrix in="noise" type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".09"/></feComponentTransfer><feComposite in2="SourceGraphic" operator="in" result="grain"/><feBlend in="SourceGraphic" in2="grain" mode="multiply"/></filter>
  </defs>
  <ellipse cx="93" cy="169" rx="40" ry="2.5" fill="#ae9a76" opacity=".16"/>
  <ellipse cx="247" cy="171" rx="55" ry="2.5" fill="#ae9a76" opacity=".14"/>
  <g :filter="`url(#${id}-grain)`" stroke="#8e8170" stroke-width="1.05" stroke-linejoin="round" stroke-linecap="round">
   <g :transform="`translate(0 ${cup.ground})`">
   <path v-if="cup.stem" :d="cup.stem" fill="#fffef5" fill-opacity=".25"/>
   <path :d="cup.path" :fill="`url(#${id}-glass)`" stroke="none"/>
   <g :clip-path="`url(#${id}-clip)`" stroke="none">
    <path :d="`M${cup.x-10} ${liquid}H${cup.x+cup.w+10}V180H${cup.x-10}Z`" :fill="`url(#${id}-liquid)`" opacity=".86"/>
    <ellipse :cx="cup.x+cup.w/2" :cy="liquid" :rx="cup.w/2" ry="6" :fill="drink.topColor" opacity=".75"/>
    <g v-if="drink.ice" fill="#fffef6" fill-opacity=".5" stroke="#dcd9c6" stroke-opacity=".6" stroke-width=".7">
     <rect x="66" :y="liquid+5" width="23" height="20" rx="5" :transform="`rotate(-13 78 ${liquid+14})`"/><rect x="98" :y="liquid+9" width="22" height="21" rx="5" :transform="`rotate(17 109 ${liquid+18})`"/>
    </g>
    <g v-if="drink.bubbles" fill="none" stroke="#fffaf0" stroke-width=".8" opacity=".72"><circle v-for="i in 11" :key="i" :cx="65+(i*17)%53" :cy="liquid+10+(i*13)%65" :r="1+(i%3)*.55"/></g>
    <ellipse v-if="drink.foam" :cx="cup.x+cup.w/2" :cy="liquid+1" :rx="cup.w/2" ry="6" fill="#fffae8" opacity=".96"/>
    <path :d="`M${cup.x+8} ${cup.top+14}L${cup.x+12} ${cup.bottom-13}`" stroke="#fff" stroke-opacity=".58" stroke-width="3.5" fill="none"/>
   </g>
   <path :d="cup.path" fill="none" stroke-opacity=".8"/>
   <ellipse :cx="cup.x+cup.w/2" :cy="cup.top" :rx="cup.w/2" ry="5" fill="none" stroke-opacity=".8"/>
   <g v-if="drink.straw"><path d="M110 116L126 32L140 29" stroke="#d0b4a1" stroke-width="4" fill="none"/><path d="M110 116L126 32L140 29" stroke="#fef9ef" stroke-width="2" fill="none"/></g>
   <g :transform="garnish">
    <g v-if="drink.garnish==='lemon'||drink.garnish==='orange'" transform="rotate(-25)"><path d="M-12 0A13 13 0 0 0 14 0Z" :fill="drink.garnish==='orange'?'#e9b66b':'#e5d586'" stroke="#c5ad6b"/><path d="M-9 1A10 10 0 0 0 11 1Z" fill="#fff3bd"/><path d="m1 2-5 6m5-6 4 6m-4-6v8" stroke="#d3bc76" stroke-width=".7"/></g>
    <g v-if="drink.garnish==='cherry'"><path d="M0 6Q1-12 12-15M13 6Q9-7 12-15" fill="none" stroke="#83936b"/><circle cy="8" r="5" fill="#b76b63"/><circle cx="13" cy="9" r="5" fill="#bb7666"/></g>
    <g v-if="drink.garnish==='mint'" fill="#8b9c74" stroke="#788765"><path d="M0 10Q-19-6-7-13Q5-10 0 10Z"/><path d="M0 10Q3-14 15-10Q21 1 0 10Z"/><path d="M0 10 6-3" fill="none"/></g>
    <g v-if="drink.garnish==='strawberry'"><path d="M-8-2Q0-9 9-2Q11 6 0 16Q-11 6-8-2Z" fill="#d99582"/><path d="m-9-3 7 1 3-5 3 5 7-1-6 5-6-1Z" fill="#8b9e73"/><path d="M-3 4v1m7 1v1m-4 5v1" stroke="#f9e5af"/></g>
   </g>
   </g>
   <ellipse cx="245" cy="163" rx="56" ry="9" fill="#fffdf5" stroke="#b5a994" stroke-opacity=".5"/>
   <g v-if="dessert.kind==='cake'">
    <path d="M210 113L249 123L283 108V156L248 165L210 155Z" :fill="`url(#${id}-cake)`"/>
    <path d="M210 113L262 91L283 108L249 123Z" :fill="dessert.creamColor"/>
    <path d="M211 130L248 140L282 127M211 147L248 157L282 145" :stroke="dessert.creamColor" stroke-width="4" fill="none"/>
    <path d="M249 124V164" stroke-opacity=".35"/><path d="m217 139 6 2m35 11 5-2m-4-10 5-2m-35 14 6 2" stroke-opacity=".25"/>
   </g>
   <g v-else-if="dessert.kind==='pudding'">
    <path d="M221 112L211 155Q245 171 279 155L269 112" :fill="`url(#${id}-cake)`"/>
    <ellipse cx="245" cy="112" rx="24" ry="8" :fill="dessert.color"/><path d="M220 120Q225 119 223 146" stroke="#fff9e9" stroke-width="3" stroke-opacity=".6" fill="none"/>
   </g>
   <g v-else-if="dessert.kind==='tart'">
    <path d="M199 139L206 155Q247 171 286 154L291 139Z" :fill="dessert.color"/><ellipse cx="245" cy="138" rx="46" ry="17" :fill="dessert.creamColor"/>
    <path d="M201 140Q246 162 289 139" :stroke="dessert.color" stroke-width="4" fill="none"/><path d="M210 151v5m9-1v5m9-2v5m10-3v4m10-4v4m11-6v4m11-7v3m9-8v3" stroke-opacity=".4"/>
   </g>
   <g v-else-if="dessert.kind==='cookie'">
    <g v-for="(c,i) in [[220,149,-13],[261,145,9],[245,154,-5]]" :key="i" :transform="`translate(${c[0]} ${c[1]}) rotate(${c[2]})`"><ellipse rx="23" ry="10" :fill="dessert.color"/><path d="M-20 2Q0 12 20 1" stroke-opacity=".3" fill="none"/><g :fill="dessert.topping==='chocolate'?'#96715c':'#c5a278'" stroke="none"><circle cx="-8" cy="-5" r="1.7"/><circle cx="8" cy="3" r="1.8"/><circle cy="-6" r="1.2"/><circle cx="-12" cy="4" r="1.2"/></g></g>
   </g>
   <g v-else-if="dessert.kind==='roll'">
    <path d="M226 116L263 113C294 113 297 158 269 161L226 164Z" :fill="`url(#${id}-cake)`"/>
    <ellipse cx="226" cy="140" rx="23" ry="24" :fill="dessert.color"/>
    <ellipse cx="226" cy="140" rx="19" ry="20" :fill="dessert.creamColor" stroke="none"/>
    <path d="M226 155C202 152 211 120 229 125C248 131 231 155 220 144C213 136 231 130 231 140C231 144 226 146 223 141" :stroke="dessert.color" stroke-width="3" fill="none"/>
    <path d="M240 119Q265 113 277 123" fill="none" stroke="#fffaf0" stroke-opacity=".6" stroke-width="2"/>
   </g>
   <g v-else-if="dessert.kind==='cupcake'">
    <path d="M215 122L224 157Q244 166 265 157L274 122Z" :fill="dessert.color"/><path d="M215 123Q203 111 220 103Q217 88 235 88Q239 74 250 87Q271 88 269 103Q286 110 274 123Q247 132 215 123Z" :fill="dessert.creamColor"/><path d="m226 132 4 23m10-21 1 24m12-25-2 23m12-25-5 21" stroke-opacity=".4"/>
   </g>
   <g v-else-if="dessert.kind==='macaron'">
    <g v-for="(c,i) in [[261,141],[230,151]]" :key="i" :transform="`translate(${c[0]} ${c[1]}) rotate(${i?-7:9})`">
     <path d="M-25 0C-25-20 25-20 25 0L24 4H-24Z" :fill="dessert.color"/>
     <path d="M-24 6Q-23 17 0 17Q23 17 24 6Z" :fill="dessert.color"/>
     <path d="M-24 4Q0 7 24 4" :stroke="dessert.creamColor" stroke-width="5" fill="none"/>
     <path d="M-22 1q3-3 6 0t6 0t6 0t6 0t6 0t6 0t6 0" fill="none" stroke-opacity=".3" stroke-width=".7"/>
    </g>
   </g>
   <g :transform="`translate(${dessert.kind==='roll'?267:dessert.kind==='cake'?261:dessert.kind==='pudding'?245:249} ${dessertTop})`">
    <g v-if="dessert.topping==='strawberry'"><path d="M-9 0Q0-8 9 0Q12 7 0 19Q-12 7-9 0Z" fill="#d58b79"/><path d="m-9-1 8 2 2-6 3 5 7-1-5 5-7-1Z" fill="#8c9b70"/><path d="M-4 6v1m8 1v1m-3 5v1" stroke="#fae2ab"/></g>
    <g v-if="dessert.topping==='cherry'"><path d="M0 5Q2-10 11-12" fill="none" stroke="#83936b"/><circle cy="8" r="6" fill="#b76963"/></g>
    <g v-if="dessert.topping==='lemon'"><path d="M-12 2A13 13 0 0 0 14 2Z" fill="#ead78c"/><path d="M-8 3A9 9 0 0 0 10 3Z" fill="#fff0b4"/></g>
    <g v-if="dessert.topping==='mint'" transform="rotate(25)" fill="#8c9c76" stroke="#7d8d6c" stroke-width=".7"><path d="M-4 8L7-6" fill="none"/><path d="M1 2Q-10 0-9-6Q0-10 1 2Z"/><path d="M2 1Q12-1 13-8Q4-9 2 1Z"/><path d="M6-4Q0-12 6-16Q12-12 6-4Z"/><path d="m-5-4 6 6m5-3 4-5" fill="none" stroke-opacity=".5"/></g>
   </g>
   <path v-if="dessert.topping==='chocolate' && dessert.kind!=='cookie'" d="M217 113q32 5 57-3m-54 11q29 5 50-3m-46 11q20 3 37-2" stroke="#97725f" stroke-width="2" fill="none" opacity=".7"/>
  </g>
 </svg>
</template>

<style scoped>
.special-art { display: block; width: 100%; height: auto; overflow: visible; }
</style>
