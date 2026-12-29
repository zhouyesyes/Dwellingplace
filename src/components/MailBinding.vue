<script setup>
import { computed, ref, onBeforeUnmount } from "vue";
import Sheet from "./Sheet.vue";
import Icon from "./Icon.vue";
import { toast } from "../lib/toast.js";
import { boundMail, mailRequest, bindMail, unbindMail } from "../lib/mailBinding.js";

const props = defineProps({role:Object, connected:Boolean, busy:Boolean});
const providers = [
  {id:"outlook",name:"Outlook",detail:"Microsoft 登录 · 支持 Hotmail"},
  {id:"gmail",name:"Gmail",detail:"Google 登录"},
  {id:"qq",name:"QQ 邮箱",detail:"邮箱地址和客户端授权码",domain:"qq.com",site:"https://mail.qq.com/"},
  {id:"163",name:"163 邮箱",detail:"邮箱地址和客户端授权码",domain:"163.com",site:"https://mail.163.com/"},
];
const binding = computed(() => boundMail(props.role.id)?.mailBinding);
const opened = ref(false), stage = ref("choose"), choice = ref(null), error = ref("");
const email = ref(""), code = ref(""), working = ref(false);
const role = props.role.id;
let popup, timer, ticket, version = 0;
function clear() {
  version++;
  clearTimeout(timer);
  if (ticket) mailRequest("cancel", {role,ticket}).catch(()=>{});
  ticket = null;
  try { popup?.close(); } catch {}
  popup = null;
  choice.value = null;
  stage.value = "choose";
  email.value = code.value = error.value = "";
  working.value = false;
}
function close(){
  if (working.value && ["confirm","unlink"].includes(stage.value)) return;
  clear();
  opened.value=false;
}
onBeforeUnmount(clear);
async function poll(v) {
  if (version !== v) return;
  try {
    const result = await mailRequest("status", {role,ticket});
    if (version !== v) return;
    if (result.phase === "ready") {
      email.value = result.email;
      stage.value = "confirm";
      return;
    }
    if (result.phase === "failed") throw Error(result.error);
    timer = setTimeout(()=>poll(v), 1800);
  } catch(e) {
    if (version === v) { clear(); error.value=e.message; }
  }
}
function choose(p) {
  choice.value=p;
  error.value="";
  if (p.domain) stage.value="code";
  else start();
}
async function start() {
  if (working.value) return;
  const p=choice.value, v=version;
  error.value="";
  working.value=true;
  try {
    if (!p.domain) {
      popup=window.open("about:blank","_blank","popup,width=520,height=720");
      if (!popup) throw Error("浏览器拦截了登录窗口，请允许本站弹窗后重试。");
      popup.opener=null;
      popup.document.body.textContent="正在准备 "+p.name+" 登录…";
    }
    const result=await mailRequest("start",{role,provider:p.id,...(p.domain?{email:email.value.trim().toLowerCase(),code:code.value.trim()}:{})});
    if (version!==v) {
      mailRequest("cancel",{role,ticket:result.ticket}).catch(()=>{});
      return;
    }
    ticket=result.ticket;
    if (p.domain) {
      email.value=result.email;
      stage.value="confirm";
    } else {
      if (popup.closed) throw Error("登录窗口已关闭，请重试。");
      popup.location.replace(result.base+"authorize?state="+encodeURIComponent(ticket));
      stage.value="waiting";
      poll(v);
    }
  } catch(e) {
    if (version===v) {
      if (!p.domain) clear();
      error.value=e.message;
    }
  } finally {
    if (version===v) { working.value=false; code.value=""; }
  }
}
async function finish() {
  if (working.value || props.busy) return;
  working.value=true;error.value="";
  const unlink=stage.value==="unlink";
  try {
    if (unlink) await unbindMail(role);
    else await bindMail(role,ticket);
    toast(unlink?"已解除绑定":"邮箱已绑定");
    opened.value=false;
    clear();
  } catch(e) {error.value=e.message;}
  finally {working.value=false;}
}
</script>

<template>
  <button v-if="connected || binding" class="btn soft small" :disabled="busy" @click="opened=true">管理邮箱</button>
  <div v-else class="card connect">
    <Icon name="mail" :size="32"/>
    <h2>给{{ props.role.name }}绑定邮箱</h2>
    <p>连接后，可以和 ta 一起看信、回信，整理最近来往的笔友。</p>
    <button class="btn wide" @click="opened=true">绑定邮箱</button>
    <button class="manual" @click="$router.push('/settings/tools')">使用已有的邮箱 MCP</button>
  </div>
  <Sheet :open="opened" :title="stage==='unlink'?'解除绑定':stage==='confirm'?'确认邮箱':choice?.name || '绑定邮箱'" @close="close">
    <section class="bind">
      <template v-if="stage==='choose'">
        <p v-if="binding">当前绑定 {{ binding.email }}</p>
        <p>{{ connected || binding ? '选择新账号，确认后切换。' : '为'+props.role.name+'选择邮箱服务。' }}</p>
        <button v-for="p in providers" :key="p.id" class="provider" :disabled="working" @click="choose(p)">
          <span>{{ p.name }}<small>{{ p.detail }}</small></span><Icon name="right" :size="16"/>
        </button>
        <button v-if="binding" class="manual danger" :disabled="working" @click="stage='unlink';error=''">解除绑定</button>
        <button v-else-if="connected" class="manual" @click="$router.push('/settings/tools')">管理原有 MCP</button>
      </template>
      <form v-else-if="stage==='code'" @submit.prevent="start">
        <p>在<a :href="choice.site" target="_blank" rel="noopener noreferrer">邮箱官网</a>的设置里开启 IMAP / SMTP，生成客户端授权码。请勿填写邮箱登录密码。</p>
        <label class="field"><span>邮箱地址</span><input v-model.trim="email" type="email" class="input" :placeholder="'账号@'+choice.domain" required autocapitalize="off" autocomplete="off" /></label>
        <label class="field"><span>客户端授权码</span><input v-model="code" type="password" class="input" required maxlength="128" autocomplete="new-password" placeholder="仅用于连接邮箱" /></label>
        <p>授权码加密保存在你的栖所服务器。验证时不会发送邮件。</p>
        <button class="btn wide" :disabled="working || !email || !code">{{ working?'正在验证…':'验证邮箱' }}</button>
      </form>
      <p v-else-if="stage==='waiting'" role="status">请在 {{ choice.name }} 的登录窗口完成授权，再回到这里确认。登录链接 10 分钟内有效。</p>
      <template v-else>
        <strong>{{ stage==='unlink'?binding?.email:email }}</strong>
        <p v-if="stage==='unlink'">解除后，{{ props.role.name }} 无法再通过此绑定收发邮件。原邮件和已有聊天都会保留。若曾配置手动邮箱，将恢复使用原配置。</p>
        <template v-else>
          <p>绑定后，{{ props.role.name }} 可以读取、发送、回复和归档邮件。查看的内容可能发给当前模型。如已开启自动醒来，中转也可能获得这个邮箱的访问权限。</p>
          <p v-if="connected || binding">将切换当前邮箱。原有的笔友备注和聊天记录会保留。</p>
        </template>
        <button class="btn wide" :disabled="working || busy" @click="finish">{{ working?'处理中…':stage==='unlink'?'确认解除绑定':'绑定给'+props.role.name }}</button>
      </template>
      <p v-if="error" class="danger" role="alert">{{ error }}</p>
      <button v-if="stage!=='choose'" class="manual" :disabled="working" @click="clear">返回选择</button>
    </section>
  </Sheet>
</template>

<style scoped>
.btn.wide {color:var(--on-ink);}
.connect {text-align:center;padding:34px 20px 18px;margin-top:32px;}
.connect h2 {font-size:1.1rem;margin:14px 0 0;}
.connect p,.bind p {font-size:.85rem;line-height:1.65;color:var(--text-2);margin:12px 0 18px;overflow-wrap:anywhere;}
.bind {padding:0 4px 8px;overflow-wrap:anywhere;}
.provider,.manual {background:none;color:var(--text);border:0;width:100%;padding:15px 0;font:inherit;}
.provider {display:flex;align-items:center;justify-content:space-between;text-align:left;border-top:1px solid var(--line);}
.provider small {display:block;color:var(--text-2);font-size:.77rem;margin-top:4px;}
.manual {font-size:.82rem;color:var(--text-2);margin-top:4px;}
.bind .danger {color:var(--danger);}
.bind a {color:inherit;text-decoration:underline;}
</style>
