<script setup>
// SnowTale 雪人装饰适配实际雪球半径，许可见 docs/licenses/SnowTale-MIT.txt。
import {useId,computed} from 'vue';
import {snowFigureLayout} from '../../lib/snowFigure.mjs';
const props=defineProps({balls:{type:Number,default:3},sizes:Array});
const id=useId().replace(/:/g,'')+'snow';
const layout=computed(()=>snowFigureLayout(props.sizes||[34,24,20].slice(0,props.balls)));
</script>
<template>
<svg :viewBox="`0 0 ${layout.width} ${layout.height}`" aria-hidden="true">
 <defs><radialGradient :id="id" cx="38%" cy="36%" r="60%"><stop stop-color="#fff"/><stop offset=".55" stop-color="#f0f5ff"/><stop offset="1" stop-color="#adbfe0"/></radialGradient><pattern :id="id+'grain'" width="13" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r=".7" fill="#a8badb" opacity=".38"/><circle cx="10" cy="9" r=".45" fill="#a8badb" opacity=".3"/></pattern></defs>
 <ellipse :cx="layout.width/2" :cy="layout.height-4" :rx="(layout.body?.r||10)+3" ry="2" fill="#58706b" opacity=".16"/>
 <g v-if="layout.circles.length>=2&&layout.body" :transform="`translate(${layout.body.cx} ${layout.body.cy}) scale(${layout.body.r/12})`" fill="none" stroke="#6b4729" stroke-width="1.4" stroke-linecap="round"><path d="M-10-1-23-9m5 3-2-7M10-1l13-8m-5 3 2-7"/></g>
 <g v-for="c in layout.circles" :key="c.index"><circle :cx="c.cx" :cy="c.cy" :r="c.r" :data-ball-size="c.size" :fill="`url(#${id})`"/><circle :cx="c.cx" :cy="c.cy" :r="c.r-.5" :fill="`url(#${id}grain)`"/></g>
 <g v-if="layout.circles.length>=2&&layout.head" :transform="`translate(${layout.head.cx} ${layout.head.cy}) scale(${layout.head.r/10})`"><g fill="#151515"><circle cx="-3" cy="-2" r="1"/><circle cx="3" cy="-2" r="1"/><circle v-for="(p,i) in [[-4,3],[-2,4],[0,4.5],[2,4],[4,3]]" :key="i" :cx="p[0]" :cy="p[1]" r=".7"/></g><path d="m.2-.6 7.3 1L.2 2.2Z" fill="#f58521"/><g fill="#d1292e"><rect x="-8.5" y="7" width="17" height="3" rx="1.2"/><rect x="3" y="9" width="2.8" height="7" rx=".8" transform="rotate(9 3 9)"/></g><g fill="#242424"><rect x="-8" y="-10" width="16" height="2.5" rx=".8"/><rect x="-5" y="-17" width="10" height="8.5" rx="1"/></g><path d="M-5-11H5v1.8H-5Z" fill="#d1292e"/></g>
</svg>
</template>
