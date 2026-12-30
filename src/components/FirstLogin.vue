<script setup>
import { ref, computed } from "vue";
import BindingScanner from "./BindingScanner.vue";
import { parseBindingPayload } from "../lib/bindingQr.js";
import { bindDevice, signInDevice, syncState } from "../lib/sync.js";
import { binding } from "../lib/deviceSync.js";

const emit = defineEmits(["enter"]);
const method = ref('账号密码'), scanner = ref(false), scanned = ref(null), code = ref('');
const connected = computed(() => binding.device && !syncState.revoked);
function choose(value) {
  method.value = value;
  password.value = code.value = error.value = '';
  scanned.value = null;
  scanner.value = value === '扫码';
}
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
    const device = name.value || defaultName;
    if (method.value === '账号密码') await signInDevice(username.value, secret, device, origin.value);
    else if (method.value === '绑定码') await bindDevice(code.value, device, origin.value);
    else {
      const result = parseBindingPayload(JSON.stringify(scanned.value));
      await bindDevice(result.code, device, result.origin);
    }
    if (syncState.error) error.value = "已登录，同步还没完成。进入后可在设置的「数据」里重试。";
    else emit("enter");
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
      <h1 id="welcome-title">{{ connected ? '欢迎回家' : '登录栖所' }}</h1>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="connected">
        <p v-if="busy" role="status">正在同步你的栖所…</p>
        <template v-if="syncState.progress?.total">
          <progress aria-label="同步进度" :max="syncState.progress.total" :value="syncState.progress.done"></progress>
          <p>{{ syncState.progress.done }} / {{ syncState.progress.total }}</p>
        </template>
        <button class="btn" @click="emit('enter')">{{ busy ? '先进入，继续同步' : '进入栖所' }}</button>
      </template>
      <form v-else @submit.prevent="login">
        <div class="methods" aria-label="登录方式">
          <button v-for="option in ['账号密码','扫码','绑定码']" :key="option" type="button" :disabled="busy" :aria-pressed="method===option" @click="choose(option)">{{ option }}</button>
        </div>
        <template v-if="method==='账号密码'">
        <label>账号<input class="input" v-model.trim="username" required maxlength="64" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
        <label>密码<input class="input" v-model="password" required type="password" minlength="12" maxlength="128" autocomplete="current-password" /></label>
        </template>
        <template v-else>
          <p>在已登录设备的「设置 → 数据 → 已绑定设备」点「添加设备」。</p>
          <label v-if="method==='绑定码'">绑定码<input class="input" v-model.trim="code" required maxlength="32" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX-XXXX" /></label>
          <template v-else>
            <BindingScanner v-if="scanner" @result="scanned=$event; scanner=false" @close="scanner=false" />
            <button type="button" class="btn soft" :disabled="busy" @click="choose('扫码')">扫码或识别二维码图片</button>
            <div v-if="scanned" role="region" aria-label="确认二维码服务器">
              <p>请确认这是自己的服务器</p>
              <strong>{{ scanned.origin }}</strong>
              <button type="button" class="btn soft" :disabled="busy" @click="scanned=null">取消二维码绑定</button>
            </div>
          </template>
        </template>
        <details v-if="method!=='扫码'" :open="separate">
          <summary>{{ separate ? '设备与服务器' : '设备名称（选填）' }}</summary>
          <label>设备名称<input class="input" v-model.trim="name" maxlength="60" :placeholder="defaultName" autocomplete="off" /></label>
          <label v-if="separate">数据服务器地址<input class="input" v-model.trim="origin" inputmode="url" autocapitalize="none" autocomplete="off" :required="separate" :placeholder="separate ? 'https://你的服务器域名' : '默认使用当前网址'" /></label>
          <small v-if="separate">只填自己的服务器域名，不含口令或路径。</small>
        </details>
        <button v-if="method!=='扫码' || scanned" class="btn" :disabled="busy">{{ busy ? '正在登录…' : method==='扫码' ? '确认此服务器并绑定' : '登录并同步' }}</button>
        <footer>

          <button type="button" :disabled="busy" @click="emit('enter')">暂时跳过</button>
        </footer>
      </form>
    </section>
  </main>
</template>

<style scoped>
.welcome { position: fixed; inset:0; z-index:900; height: 100%; overflow-y: auto; display: flex; background: var(--bg); padding: calc(20px + var(--safe-top)) 20px calc(20px + var(--safe-bottom)); }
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
footer { text-align:center; }
.methods { display:flex; padding:4px; background:var(--bg-deep); border-radius:24px; margin-bottom:16px; }
.methods button { flex:1; border:0; background:none; color:var(--text-2); padding:10px 0; font-size:14px; border-radius:20px; }
.methods button[aria-pressed=true] { background:var(--card); color:var(--text); box-shadow:var(--shadow-soft); }
.btn.soft { color:var(--text); }
strong { display:block; overflow-wrap:anywhere; text-align:center; }
footer button { background: none; border: 0; padding: 12px 0; }
[role="alert"] { color: var(--danger); overflow-wrap: anywhere; }
</style>
