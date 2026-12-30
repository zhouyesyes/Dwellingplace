<script setup>
const props = defineProps({ embedded: Boolean }); // 嵌在「数据」页里时不要自己的标题和外框
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';
import { syncState, syncNow, startSync, enableSync, disableSync, hasMigrationBackup, restoreMigrationBackup } from '../lib/sync.js';
import { binding, saveAccount, createBindingCode, listDevices, revokeDevice, renameDevice } from '../lib/deviceSync.js';
import { toast } from '../lib/toast.js';
import Icon from '../components/Icon.vue';
import SubHeader from '../components/SubHeader.vue';
import FirstLogin from '../components/FirstLogin.vue';
import { createBindingPayload, qrSvg } from '../lib/bindingQr.js';
const loginOpen = ref(false), pairing = ref(false), url = ref(''), busy = ref(false);
async function finishLogin() {
  loginOpen.value = false;
  if (bound.value) await act(listDevices);
}
function togglePairing() {
  pairing.value = !pairing.value;
  if (pairing.value && !shownCode.value) act(createBindingCode);
}
const username = ref(''), password = ref(''), current = ref(''), repeat = ref('');
const editing = ref(false);
function clearPasswords() { password.value = current.value = repeat.value = ''; }
const accountAction = () => act(async () => {
  const secret = password.value, old = current.value;
  if (bound.value && secret !== repeat.value) throw new Error('两次输入的新密码不一致');
  clearPasswords();
  if (bound.value) {
    await saveAccount(username.value.trim(), secret, old);
    editing.value = false;
    toast('账号已保存，新设备可以登录了');
  }
});
const clock = ref(Date.now());
const bound = computed(() => !!binding.device && !syncState.revoked);
const activeCount = computed(() => binding.devices.filter(d => !d.revokedAt).length);
const status = computed(() => {
  if (syncState.revoked) return '设备已撤销';
  if (syncState.busy) return '正在同步';
  if (syncState.error) return '同步未完成';
  if (!bound.value && !syncState.on) return '仅保存在本机';
  if (syncState.pending) return `${syncState.pending} 项待同步`;
  if (syncState.deferred) return '等待同步';
  return syncState.lastAt ? '已同步' : '等待同步';
});
const lastSync = computed(() => {
  if (!syncState.lastAt) return '联网后自动同步';
  const time = new Date(syncState.lastAt);
  const day = time.toDateString() === new Date(clock.value).toDateString() ? '今天' : time.toLocaleDateString('zh-CN');
  return '上次同步 · ' + day + ' ' + time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
});
// 只复制服务器首页，不携带设备凭证、绑定码或旧同步路径。
const loginUrl = computed(() => binding.server ? new URL('/', binding.server).href : '');
async function copyLoginUrl() {
  try {
    await navigator.clipboard.writeText(loginUrl.value);
    toast('已复制登录网址，请保存到书签');
  } catch { toast('请长按上方网址复制'); }
}
const remaining = computed(() => Math.max(0, Math.ceil((binding.expiresAt - clock.value) / 1000)));
const shownCode = computed(() => remaining.value ? binding.code : '');
const qrResult = computed(() => {
  if (!shownCode.value) return { src: '', error: '' };
  try {
    const text = createBindingPayload({code: shownCode.value, origin: binding.server, expiresAt: binding.expiresAt});
    return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrSvg(text)), error: '' };
  } catch (e) { return { src: '', error: e.message }; }
});
const qrImage = computed(() => qrResult.value.src);
const qrError = computed(() => qrResult.value.error);
const backupAt = ref(false);
const restore = () => act(async () => {
  if (!confirm('把这台设备的数据恢复成同步升级之前的样子？升级之后新写的内容会被换掉。')) return;
  await restoreMigrationBackup(); toast('已恢复'); location.reload();
});
let tick;
onMounted(async () => {
  hasMigrationBackup().then(v => { backupAt.value = v; }).catch(() => {});
  tick = setInterval(() => { clock.value = Date.now(); }, 1000);
  await startSync();
  if (bound.value) await listDevices().catch(e => { binding.error = e.message; });
});
onBeforeUnmount(() => { clearInterval(tick); binding.code = ''; binding.expiresAt = 0; });
async function act(fn) {
  busy.value = true; binding.error = '';
  try { await fn(); } catch (e) { binding.error = e.message || '暂时没连上，请稍后重试'; }
  finally { busy.value = false; }
}
const migrate = () => act(async () => {
  await enableSync(url.value); url.value = '';
  if (binding.device) await listDevices();
});
async function rename(d) {
  const n = prompt('给这台设备改个名字', d.name)?.trim();
  if (!n || n === d.name) return;
  await act(async () => { await renameDevice(d.id, n); toast('已改名，别的设备刷新后会看到'); });
}
async function revoke(d) {
  const self = d.id === binding.device?.id;
  if (!confirm(self ? '撤销这台设备？本地内容会保留，再次访问云端需重新登录。' : `撤销「${d.name}」？它将不能再读取或修改云端数据，已下载的本地副本无法远程删除。`)) return;
  await act(async () => {
    await revokeDevice(d.id);
    if (self) await disableSync();
  });
}
</script>

<template>
  <div :class="{ page: !props.embedded }">
    <SubHeader v-if="!props.embedded" title="设备与同步" />
    <Teleport to="body"><FirstLogin v-if="loginOpen" @enter="finishLogin" /></Teleport>
    <section class="card body overview">
      <div class="status-line">
        <span class="symbol" :class="{ problem: syncState.error || syncState.revoked, muted: !syncState.on }">
          <Icon name="refresh" :size="24" />
        </span>
        <div class="grow" role="status">
          <h2>{{ status }}</h2>
          <small>{{ bound || syncState.on ? lastSync : '登录后可在其他设备上继续使用' }}</small>
        </div>
      </div>
      <p v-if="syncState.error" role="alert" class="warn">{{ syncState.error }}</p>
      <div v-if="syncState.progress?.total" class="desc">
        正在处理 {{ syncState.progress.done }} / {{ syncState.progress.total }} 项
        <progress aria-label="同步进度" :max="syncState.progress.total" :value="syncState.progress.done"></progress>
      </div>
      <button v-if="bound || syncState.on" class="btn wide" :disabled="busy || syncState.busy" @click="syncNow(true)">{{ syncState.busy ? '同步中…' : '现在同步' }}</button>
      <button v-else class="btn wide" :disabled="busy" @click="loginOpen = true">打开登录卡片</button>
    </section>
    <p v-if="binding.error" role="alert" class="warn">{{ binding.error }}</p>
    <div class="card options">
      <details v-if="bound" class="account" name="sync-options" @toggle="if (!$event.target.open) { editing=false; clearPasswords() }">
        <summary>登录账号<span>{{ binding.username || '设置账号和密码' }}</span><Icon name="right" :size="16" /></summary>
        <div class="panel">
      <form v-if="editing" @submit.prevent="accountAction">
        <label>账号<input v-model.trim="username" class="input" required maxlength="64" autocapitalize="none" spellcheck="false" autocomplete="username" /></label>
        <label v-if="binding.username">当前密码<input v-model="current" class="input" required type="password" maxlength="128" autocomplete="current-password" /></label>
        <label>新密码<input v-model="password" class="input" type="password" required minlength="12" maxlength="128" autocomplete="new-password" placeholder="至少 12 位" /></label>
        <label v-if="bound">确认新密码<input v-model="repeat" class="input" type="password" required minlength="12" maxlength="128" autocomplete="new-password" /></label>
        <p class="desc">修改密码后，已绑定的设备仍可同步。</p>
        <button class="btn wide" :disabled="busy">保存账号</button>
        <button v-if="bound" type="button" class="btn soft wide" :disabled="busy" @click="editing = false; clearPasswords()">取消</button>
      </form>

        <template v-if="!editing">
          <div v-if="binding.username && loginUrl" class="recovery">

            <p>换设备时，在这个网址登录即可找回已同步的内容。</p>
            <a :href="loginUrl" target="_blank" rel="noreferrer">{{ loginUrl }}</a>
            <button class="btn soft wide" @click="copyLoginUrl">复制登录网址</button>
          </div>
          <button class="btn soft wide" :disabled="busy" @click="username = binding.username; clearPasswords(); editing = true">{{ binding.username ? '修改账号或密码' : '设置账号和密码' }}</button>
        </template>
        </div>
      </details>
      <details v-if="bound" class="devices" name="sync-options" @toggle="pairing = $event.target.open && pairing">
        <summary>已绑定设备<span>{{ activeCount ? activeCount + ' 台' : '管理' }}</span><Icon name="right" :size="16" /></summary>
        <div class="panel">
          <div class="actions">
            <button class="btn soft small" :disabled="busy" :aria-expanded="pairing" @click="togglePairing">{{ pairing ? '收起' : '添加设备' }}</button>
            <button class="btn soft small" :disabled="busy" @click="act(listDevices)">刷新</button>
          </div>
      <div v-if="pairing" class="pair">
        <p class="desc">新设备在登录卡片上扫码或输入下方绑定码，5 分钟内限用一次。</p>
        <template v-if="shownCode">
          <output class="pair-code" aria-label="一次性绑定码">{{ shownCode }}</output>
          <p class="desc">{{ remaining }} 秒后失效 · 只给你自己的新设备</p>
        </template>
        <img v-if="qrImage" :src="qrImage" class="binding-qr" alt="5 分钟有效的一次性栖所设备绑定二维码" />
        <p v-if="qrError" class="warn" role="status">{{ qrError }}</p>
        <button v-if="!busy" class="btn soft wide" @click="act(createBindingCode)">重新生成绑定码</button>
      </div>

        <div v-for="d in binding.devices" :key="d.id" class="device">
          <div class="grow"><b :class="{ namebtn: !d.revokedAt }" @click="!d.revokedAt && !busy && rename(d)">{{ d.name }}<template v-if="!d.revokedAt"> ✎</template></b><small>{{ d.id === binding.device.id ? '这台设备 · ' : '' }}{{ d.revokedAt ? '已撤销' : '可同步' }}<br />绑定于 {{ new Date(d.createdAt).toLocaleDateString() }}</small></div>
          <button v-if="!d.revokedAt" class="btn soft danger" :disabled="busy" @click="revoke(d)">撤销</button>
        </div>
        <p class="tip">撤销会阻止后续云端访问，无法抹掉设备已经下载的内容。</p>
      </div>
      </details>
      <details name="sync-options">
        <summary>迁移与恢复<span></span><Icon name="right" :size="16" /></summary>
        <div class="panel">
          <template v-if="bound && backupAt">
            <p class="desc">恢复旧快照会替换本机在同步升级后写入的内容。</p>
            <button class="btn soft wide danger" :disabled="busy || syncState.busy" @click="restore">恢复到同步升级之前</button>
          </template>
          <p class="desc">只在首次迁移旧版同步配置时填写。已有账号可直接登录。</p>
      <label>旧同步地址（仅用于首次迁移或恢复）<input v-model="url" type="password" class="input" autocomplete="off" placeholder="旧服务器同步地址" /></label>
      <button class="btn soft wide" :disabled="busy || !url.trim()" @click="migrate">无损迁移旧配置</button>
        </div>
      </details>
    </div>
  </div>
</template>

<style scoped>
.recovery { overflow-wrap: anywhere; }
.recovery p { margin: 8px 0; font-size: .92rem; line-height: 1.6; }
.recovery a { color: var(--text); user-select: text; -webkit-user-select: text; }
progress { display: block; width: 100%; accent-color: var(--text); }

.binding-qr { display: block; width: min(100%, 300px); height: auto; margin: 16px auto; background: white; }
.scan-confirm { border: 1px solid var(--line); padding: 12px; margin-top: 12px; border-radius: 12px; overflow-wrap: anywhere; }
.body { padding: 16px 18px; }
h2 { margin: 0 0 4px; font-size: 1.28rem; }
.desc { margin: 8px 0 12px; color: var(--text-2); line-height: 1.7; font-size: .93rem; }
label { display: block; margin-top: 12px; font-size: .85rem; color: var(--text-2); }
.input { margin-top: 6px; width: 100%; font-size: 16px; }
.btn:not(.soft) { color: var(--on-ink); }
.wide { width: 100%; margin-top: 10px; }
.warn { color: var(--danger); font-size: .85rem; overflow-wrap: anywhere; }
.pair-code { display: block; text-align: center; margin-top: 16px; font: 600 1.5rem ui-monospace, monospace; letter-spacing: .08em; user-select: all; overflow-wrap: anywhere; }
.pairing-input { text-transform: uppercase; letter-spacing: .08em; }
.device { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.grow { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.device small { display: block; color: var(--text-3); font-size: .75rem; }
.namebtn { border: 0; background: none; padding: 0; font: inherit; font-weight: 600; color: var(--text); cursor: pointer; text-align: left; }
.danger { color: var(--danger); }
.tip { color: var(--text-3); font-size: .8rem; line-height: 1.7; margin: 12px 6px; }
.status-line, .actions, summary { display:flex; align-items:center; gap:12px; }
.status-line { margin: 4px 0 9px; }
.status-line small, summary span { color: var(--text-2); font-size: .9rem; }
.symbol { background: color-mix(in srgb, #71b397 18%, var(--card)); color: color-mix(in srgb, #459572 75%, var(--text)); width:46px; height:46px; flex:none; border-radius:50%; display:grid; place-items:center; }
.symbol.muted { background:var(--bg-deep); color:var(--text-2); }
.symbol.problem { background:var(--pink); color:var(--danger); }
.overview .btn { min-height:44px; }
.options { margin-top:14px; padding:0 18px; }
details + details { border-top:1px solid var(--line); }
summary { cursor:pointer; min-height:54px; list-style:none; font-weight:500; }
summary::-webkit-details-marker { display:none; }
summary span { flex:1; min-width:0; text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:400; }
summary :deep(svg) { color:var(--text-2); }
details[open] > summary :deep(svg) { transform:rotate(90deg); }
.panel { padding-bottom:16px; }
.actions { justify-content:space-between; }
.pair { text-align:center; margin:16px 0; }
</style>
