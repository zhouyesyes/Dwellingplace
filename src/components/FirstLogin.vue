<script setup>
import { ref } from "vue";
import { signInDevice, syncState } from "../lib/sync.js";
import { binding } from "../lib/deviceSync.js";

const emit = defineEmits(["enter"]);
const username = ref(""), password = ref(""), name = ref("");
const origin = ref(import.meta.env.VITE_SYNC_ORIGIN || "");
const separate = !origin.value && location.hostname.endsWith(".github.io");
const busy = ref(false), error = ref("");
const defaultName = /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0] || "我的设备";

async function login() {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  const secret = password.value;
  password.value = "";
  try {
    await signInDevice(username.value, secret, name.value || defaultName, origin.value);
    if (syncState.error) error.value = "已登录，同步还没完成。进入后可在设置的「数据」里重试。";
    else emit("enter", false);
  } catch (e) {
    error.value = e.message || "登录失败，请稍后重试";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="welcome">
    <section role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div class="face" aria-hidden="true">( °ω° )</div>
      <h1 id="welcome-title">{{ binding.device ? '欢迎回家' : '登录栖所' }}</h1>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="binding.device">
        <p v-if="busy" role="status">正在同步你的栖所…</p>
        <template v-if="syncState.progress?.total">
          <progress aria-label="同步进度" :max="syncState.progress.total" :value="syncState.progress.done"></progress>
          <p>{{ syncState.progress.done }} / {{ syncState.progress.total }}</p>
        </template>
        <button class="btn" @click="emit('enter', false)">{{ busy ? '先进入，继续同步' : '进入栖所' }}</button>
      </template>
      <form v-else @submit.prevent="login">
        <label>账号<input class="input" v-model.trim="username" required maxlength="64" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
        <label>密码<input class="input" v-model="password" required type="password" minlength="12" maxlength="128" autocomplete="current-password" /></label>
        <details :open="separate">
          <summary>{{ separate ? '设备与服务器' : '设备名称（选填）' }}</summary>
          <label>设备名称<input class="input" v-model.trim="name" maxlength="60" :placeholder="defaultName" autocomplete="off" /></label>
          <label v-if="separate">数据服务器地址<input class="input" v-model.trim="origin" inputmode="url" autocapitalize="none" autocomplete="off" :required="separate" :placeholder="separate ? 'https://你的服务器域名' : '默认使用当前网址'" /></label>
          <small v-if="separate">只填自己的服务器域名，不含口令或路径。</small>
        </details>
        <button class="btn" :disabled="busy">{{ busy ? '正在登录…' : '登录并同步' }}</button>
        <footer>
          <button type="button" :disabled="busy" @click="emit('enter', true)">扫码或用绑定码</button>
          <button type="button" :disabled="busy" @click="emit('enter', false)">暂时跳过</button>
        </footer>
      </form>
    </section>
  </main>
</template>

<style scoped>
.welcome { height: 100%; overflow-y: auto; display: flex; background: var(--bg); padding: calc(20px + var(--safe-top)) 20px calc(20px + var(--safe-bottom)); }
section { margin: auto; width: min(100%, 370px); padding: 30px 24px 18px; background: var(--card); border-radius: 28px; box-shadow: var(--shadow); color: var(--text); }
.face, h1, p { text-align: center; }
.face { font: 400 28px/1.4 system-ui, sans-serif; }
h1 { margin: 8px 0 24px; font-size: 21px; font-weight: 600; }
label { display: block; margin: 14px 0; font-size: 14px; }
.input { display: block; margin-top: 7px; font-size: 16px; background: var(--card-2); color: var(--text); }
summary, small, footer button, p { color: var(--text-2); font-size: 14px; line-height: 1.6; }
summary { cursor: pointer; }
small { font-size: 12px; }
.btn, progress { width: 100%; margin: 18px 0 6px; }
.btn { min-height: 46px; color: var(--on-ink); }
footer { display: flex; justify-content: space-between; }
footer button { background: none; border: 0; padding: 12px 0; }
[role="alert"] { color: var(--danger); overflow-wrap: anywhere; }
</style>
