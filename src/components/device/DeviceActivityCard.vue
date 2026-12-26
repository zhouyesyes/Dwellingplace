<script setup>
import { computed } from 'vue';
import { deviceActivities, deviceFrames, openDevice } from '../../lib/deviceActivity.js';
import Icon from '../Icon.vue';
const props = defineProps({ activity: Object });
const current = computed(() => deviceActivities.find(a => a.id === props.activity.id) || { ...props.activity, status: props.activity.status === "running" ? "interrupted" : props.activity.status });
const frame = computed(() => { const f = deviceFrames[current.value.roleId]; return f?.activityId === current.value.id ? f : null; });
</script>
<template>
  <button class="device-activity-card" @click="openDevice(current.roleId, 'browser', current)">
    <img v-if="frame" :src="frame.src" alt="这次操作返回的浏览器截图" />
    <span class="device-card-icon" v-else><Icon name="globe" :size="24" /></span>
    <span class="device-card-copy"><small>小设备 · 浏览器</small><strong>{{ current.action }}</strong><span>{{ current.origin || '浏览器页面' }}</span><em>{{ current.status === 'running' ? '正在操作' : current.status === 'error' || current.status === 'interrupted' ? '操作未完成' : '已完成' }} · 点开查看</em></span><span aria-hidden="true">↗</span>
  </button>
</template>
<style scoped>
.device-activity-card{display:flex;align-items:center;gap:13px;width:min(100%,360px);margin:8px auto;padding:14px;text-align:left;color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:18px;font:inherit;cursor:pointer;box-shadow:0 4px 18px #00000005}.device-activity-card>img{width:88px;height:74px;object-fit:contain;border-radius:8px;background:var(--bg-deep)}.device-card-icon{width:50px;height:58px;display:grid;place-items:center;background:var(--bg-deep);border-radius:12px}.device-card-copy{display:flex;flex:1;min-width:0;gap:4px;flex-direction:column}.device-card-copy small,.device-card-copy em{font-size:10px;color:var(--text-2);font-style:normal}.device-card-copy strong{font-size:14px;font-weight:500}.device-card-copy>span{font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-2)}
</style>
