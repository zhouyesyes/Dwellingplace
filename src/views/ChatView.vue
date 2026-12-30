<script setup>
import { makeQuote } from "../lib/chatQuote.js";
import { reactionsByMessage, reactionChoices, toggleUserReaction } from "../lib/messageReaction.js";
import { memoryActivity } from "../lib/memoryActivity.js";
import { chatSummary, summaryOwner, summaryProgress } from "../lib/chatSummary.js";
import MirrorDraft from "../components/MirrorDraft.vue";
import { mirrorOf } from "../lib/mirrorDraft.js";
import DeviceActivityCard from "../components/device/DeviceActivityCard.vue";
import { openDevice, deviceWindow } from "../lib/deviceActivity.js";
import { LETTER_RE, applyLetterTags } from "../lib/letters.js";
import { bridgeState, bridgeThread, externalThread, syncBridge, inviteBridgeGroup, removeBridgeRoom, createBridgeTest } from "../lib/musiBridge.js";
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import { store, MAIN, CRAB, GROUP, GROUP_TID, solo, roleById, threadsOf, createThread, deleteThread, loadMessages, messageCache, saveMessages, flushStore, setRoleModelSettings, replySettingsFor, apiFor, modelFor, BUBBLE_COLORS, fmtTokens } from "../store/index.js";
import { generating, following, generate, sendMessage, resumeCodexChat, regenerate, editAndResend, deleteMessage, deleteAllVersions, selectVersion, pathOf, splitBubbles, isCodeBubble, fileToAttachment, CODEX_FILE_EXT, CODEX_FILE_LIMIT, summarizeThread, describeError, afterSummary, visibleText } from "../lib/chat.js";
import { chatRepoSelections, loadRepos, repoState } from "../lib/repos.js";
import { visibleNote } from "../lib/codexProgress.js";
import { codexBase } from "../lib/codexJobs.js";
import { dshApi } from "../lib/dsh.js";
import { pokeText } from "../lib/poke.js";
import { stopGroup, GROUP_TAIL,groupRuns } from "../lib/groupChat.js";
import GroupAvatar from "../components/GroupAvatar.vue";
import { tailFrom, chatTokens, fmtTok, snapshotSum } from "../lib/budget.js";
import PetDock from "../components/pet/PetDock.vue";
import {sendSnowEvent} from '../lib/snowDelivery.js';
import GroupPetDock from "../components/pet/GroupPetDock.vue";
import UserFigureDock from "../components/pet/UserFigureDock.vue";
import WinterPlayground from "../components/pet/WinterPlayground.vue";
import { petForThread } from "../lib/pet.js";
import SumVersions from "../components/memory/SumVersions.vue";
import { hasXinchao, dashToken, refreshMind, snapOf } from "../lib/xinchao.js";
import { faceGrid } from "../lib/pixel.js";
import PixelArt from "../components/PixelArt.vue";
import { versionsOf } from "../lib/tree.js";
import { saveImage, CHAT_IMAGE, deleteImage, pickFile, pickAndCrop, useImage } from "../lib/images.js";
import { stamp, shortTime, chatStamp, sameChatRun } from "../lib/time.js";
import { toast } from "../lib/toast.js";
import { isFav, toggleFav } from "../lib/recall.js";
import { blockMd as parseBlockMd } from "../lib/inlineMd.js";
// 正文没变的历史气泡不随流式增量重复解析。
const markdownCache = new Map();
function blockMd(text) {
  if (markdownCache.has(text)) return markdownCache.get(text);
  const html = parseBlockMd(text);
  if (markdownCache.size >= 300) markdownCache.clear();
  markdownCache.set(text, html);
  return html;
}
import { onlySticker, stickerUrl, withStickers, stickersOf } from "../lib/stickers.js";
import { startRecording, voiceAttachment, speak, ttsReady } from "../lib/media.js";
import DailySpecialReceipt from "../components/meanwhile/DailySpecialReceipt.vue";
import VoiceBubble from "../components/VoiceBubble.vue";
import { WHERE } from "../lib/crabBook.js";
import HomeShell from "../components/HomeShell.vue";
import SideDrawer from "../components/SideDrawer.vue";
const chatControlsOpen = ref(false), chatPanelTab = ref("settings");
import { homeDrawerOpen } from "../lib/homeShell.js";
import { unreadMessages } from "../lib/inbox.js";

import SummaryInfo from "../components/memory/SummaryInfo.vue";
import SearchPanel from "../components/SearchPanel.vue";
import LinkCard from "../components/LinkCard.vue";
import JobCard from "../components/JobCard.vue";
import AskCard from "../components/AskCard.vue";
import GardenRoomCard from "../components/GardenRoomCard.vue";
import { askAnswerText } from "../lib/ask.js";
import { cardOf, urlsIn, onlyUrl } from "../lib/linkcard.js";
import { goHome } from "../lib/nav.js";
import Avatar from "../components/Avatar.vue";
import Icon from "../components/Icon.vue";
import HtmlBlock from "../components/HtmlBlock.vue";
import Sheet from "../components/Sheet.vue";
import UsageSheet from "../components/UsageSheet.vue";
import ImgThumb from "../components/ImgThumb.vue";
import ImageViewer from "../components/ImageViewer.vue";
import VideoViewer from "../components/VideoViewer.vue";
import { isVideoFile, videoAttachment } from "../lib/video.js";
import { del } from "../lib/kv.js";
import ChatAppearance from "../components/ChatAppearance.vue";
import BigTextarea from "../components/BigTextarea.vue";
import { openEditor } from "../lib/editor.js";
import { runCalendarOp, opButton } from "../lib/calendarTags.js";
import { wakeStatus } from "../lib/wake.js";
import ShareCard from "../components/share/ShareCard.vue";
import ShareFlow from "../components/share/ShareFlow.vue";
import { makeShare, shareItem, SHARE_MAX } from "../lib/share.js";

const route = useRoute();
const router = useRouter();
// 群聊（/group）：同一个聊天页，role 换成「群」这个假角色（群名、群头像），每条 AI 消息的头像、名字、气泡颜色按 m.who 找真正说话的人
const props = defineProps({ group: Boolean });
const isGroup = props.group;
const activeGroup = computed(() => route.params.groupId ? store.threads.find(t => t.id === route.params.groupId && t.group) : store.group);
const groupRole = computed(() => ({ id: GROUP, name: activeGroup.value?.name || activeGroup.value?.title || store.group.name, avatar: activeGroup.value?.avatar, color: "#b9a2ef", signature: (activeGroup.value?.members || [MAIN, CRAB]).map(id => roleById(id)?.name).filter(Boolean).join(" · "), me: roleById(MAIN)?.me || {} }));
const role = computed(() => (isGroup ? groupRole.value : roleById(route.params.roleId)));
const speakerOf = who => (isGroup ? roleById(who) || role.value : role.value);
const nameOfQuote = q => (q.from === "ai" ? (isGroup && q.who ? roleById(q.who)?.name : null) || role.value.name : "我");
const aiBubble = who => {
 if(!isGroup)return null;
 const r=speakerOf(who);
 const chosen = groupBubbleColor(who);
 if (chosen) return bubbleVars(chosen, 'their');
 return winterEnabled.value ? (r.christmasBubbleColor ? bubbleVars(r.christmasBubbleColor,'their') : {'--their':'var(--holiday-bubble-ai)','--their-text':'var(--holiday-bubble-ai-ink)'}) : bubbleVars(r.bubbleColor||'#fffaf6','their');
};
// 群聊需要模型辅助整理时，从本群成员中选择。
const realRole = computed(() => isGroup ? groupMembers.value.find(member => !member.externalAgent) || groupMembers.value[0] : role.value);
// ta正被叫醒、在中转那边行动（比如花园说游戏轮到ta了）
const wakeBusy = computed(() => role.value && wakeStatus.busy?.[role.value.id]);

// ---------- 当前对话 ----------
const modeOpen = ref(false);
const mentionMusi = ref(false);
const firstUnreadId = ref(null);
const openingThread = ref(false);
const threadId = ref(null);
const thread = computed(() => store.threads.find(t => t.id === threadId.value));
const showRepoPicker = computed(() => modeOpen.value && thread.value?.replyBackend === "codex"
  && !thread.value.group && !thread.value.mail && !thread.value.studio);
const repoChoices = computed(() => (repoState.list || []).filter(repo => repo.enabled));
const repoOptions = computed(() => repoChoices.value.length ? repoChoices.value : [{ full: "", isDefault: true }]);
const repoKey = repo => repo.isDefault ? "" : repo.full;
const selectedRepos = computed(() => chatRepoSelections(thread.value, repoChoices.value));
const canAttachArchive = computed(() => !isGroup && thread.value?.replyBackend === "codex" && selectedRepos.value.length > 0);
function toggleChatRepo(repo) {
  const key = repoKey(repo);
  const selected = selectedRepos.value;
  const next = selected.includes(key) ? selected.filter(name => name !== key) : [...selected, key];
  thread.value.codexRepos = next;
  thread.value.codexWorkspace = next.length > 0;
  thread.value.codexRepo = next[0] || "";
}
watch(showRepoPicker, open => { if (open) loadRepos(); });
// 这个对话的所有消息（包括其他版本），以及当前显示的这一条路径
const allMessages = computed(() => messageCache[threadId.value] || []);
const messages = computed(() => (thread.value ? pathOf(thread.value, allMessages.value) : []));
const reactions = computed(() => reactionsByMessage(messages.value));

// 同一位置有几个版本
function vers(m) {
  return versionsOf(allMessages.value, m);
}
function switchVersion(m, step) {
  const { list, index } = vers(m);
  const next = list[index + step];
  if (next && !busy.value) selectVersion(thread.value, next);
}
const draftMessage = ref(null);
const privateChatTools = computed(() => !isGroup && thread.value && !thread.value.mail && !thread.value.studio && !role.value?.externalAgent);

const busy = computed(() => !!generating[threadId.value]);
const memoryStatus = computed(() => {
  const activity = memoryActivity[isGroup ? `group-${threadId.value}` : realRole.value?.id];
  if (!activity) return "";
  const name = isGroup ? "群聊" : realRole.value?.name || "ta";
  return activity.phase === "running" ? `${name}正在整理记忆…` : activity.phase === "done" ? `${name}整理好记忆了` : `${name}这次没能整理好记忆，可以稍后再试`;
});
// 桌宠现在在干什么：还没开口在想；在用工具；回复短的两条敲、长的四条敲；最后一条出错了就着急
const petWork = computed(() => {
  const last = messages.value[messages.value.length - 1];
  if (busy.value) {
    const m = last?.from === "ai" && last.pending ? last : null;
    if (m?.waiting) return null; // 续发前真的在停：不敲键盘
    if (m?.notes?.some(n => n.before && /…$/.test(n.text || ""))) return "tool";
    if (!m || !m.text) return "think";
    return m.text.length > 500 ? "type4" : "type2";
  }
  return last?.from === "ai" && last.error ? "error" : null;
});
const snowRecipientOpen=ref(false),snowSending=ref(false),snowBallId=ref(null);
const groupMembers=computed(()=>(thread.value?.members||activeGroup.value?.members||[MAIN,CRAB]).map(roleById).filter(Boolean));
const groupCompanions = computed(() => groupMembers.value.filter(member => !member.externalAgent).map(member => ({
  id: member.id, name: member.name,
  kind: petForThread(replySettingsFor(thread.value, member), member.id, { requireConfigured: true }),
})).filter(member => member.kind));
const groupWorkRole=computed(()=>{const last=messages.value.findLast(m=>m.from==='ai');return last?.who||null});
function requestSnowThrow(payload={}){if(snowSending.value)return;snowBallId.value=payload.ballId||null;if(!isGroup)return chooseSnowRecipient(role.value);const recipient=groupMembers.value.find(r=>r.id===payload.targetId);if(recipient)return chooseSnowRecipient(recipient);snowRecipientOpen.value=true;}
const snowRecipients=groupMembers;
function saveWinterState(value){if(thread.value){thread.value.snowPlay=value;}}
async function chooseSnowRecipient(recipient){
 if(snowSending.value)return;snowSending.value=true;
 try{
  const source=thread.value;
  const target=thread.value;
  await loadMessages(target.id);snowRecipientOpen.value=false;
  await sendSnowEvent(target,{kind:'throw',targetId:recipient.id,name:recipient.name,sourceThreadId:source.id,ballId:snowBallId.value});toast(`雪球已送到${recipient.name}的对话里`);
 }catch(e){toast('雪球没有发出去：'+(e.message||'请稍后重试'));}finally{snowSending.value=false;snowBallId.value=null;}
}
async function recordSnowman(layers=3){if(!thread.value)return;try{await sendSnowEvent(thread.value,{kind:'assembled',layers},false);}catch(e){toast('雪人已保留，聊天提示保存失败，请稍后重试');}}
async function recordCollapsedSnowman(reason){if(thread.value)try{await sendSnowEvent(thread.value,{kind:'collapse',reason},false)}catch{toast('雪已散开，聊天提示稍后再试')}}
const winterActive = ref(false);
const winterEnabled = computed(() => store.settings.appearance?.theme === 'christmas');
watch(winterEnabled,on=>{if(!on)snowRecipientOpen.value=false});
const selectedPet = computed(() => role.value?.externalAgent ? null : petForThread(thread.value, role.value?.id, { requireConfigured: true }));
const bgUrl = useImage(() => thread.value?.bg);

async function openThread(id) {
  openingThread.value = true;
  if (threadId.value !== id) quoting.value = null;
  threadId.value = id;
  if (!isGroup) role.value.lastThreadId = id;
  showCount.value = PAGE;
  await loadMessages(id);
  if (threadId.value !== id) return;
  const unread = unreadMessages(thread.value);
  firstUnreadId.value = unread[0]?.id || null;
  thread.value.readThrough = Math.max(thread.value.readThrough || 0, ...messages.value.map(m => m.ts || 0));
  resumeCodexChat(thread.value).catch(console.error);
  await nextTick();
  if (firstUnreadId.value) {
    showCount.value = items.value.length;
    await nextTick();
    scroller.value?.querySelector(".new-message-divider")?.scrollIntoView({ block: "start" });
  } else {
    scrollToBottom(true);
    settleAtBottom();
  }
  if(thread.value.winterDraft){const saved=thread.value.winterDraft;draft.value=saved.text||'';attachments.value=saved.attachments||[];quoting.value=saved.quote||null;delete thread.value.winterDraft;nextTick(autoGrow);}
  openingThread.value = false;
}

onMounted(async () => {
  if (!role.value) return router.replace("/");
  if (isGroup) { const id = route.params.groupId || GROUP_TID; if (!store.threads.some(t => t.id === id && t.group)) return router.replace("/"); await openThread(id); return; }
  const list = threadsOf(role.value.id);
  const pick =
    store.threads.find(t => t.id === route.params.threadId && t.roleId === role.value.id && !t.mail) || // 工作室不在列表里，但能直接打开
    list.find(t => t.id === role.value.lastThreadId) ||
    list[0] ||
    createThread(role.value.id);
  await openThread(pick.id);
  refreshMood();
});

// ---------- 消息排版：气泡各自成行，时间放在连续消息的最后一行 ----------
// ta一边说话一边用工具：提示条（带 at）插在说到一半的地方，前后的话都留着
// at 是流式时记下的位置；后面标记被去掉、文字变短，位置会偏。只在段落边界上切，不切进 [网址卡片:…] 这类方括号指令里面
function safeCut(text, at) {
  at = Math.max(0, Math.min(at, text.length));
  const bounds = [0, text.length];
  for (const m of text.matchAll(/\n[ \t]*\n\s*/g)) bounds.push(m.index, m.index + m[0].length);
  const near = bounds.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
  const line = text.lastIndexOf("\n", near - 1) + 1;
  const open = text.lastIndexOf("[", near - 1);
  // 落在 [ … ] 中间（括号里没有换行）：退到这一行的开头
  if (open >= line && open < near && text.indexOf("]", open) >= near) return line;
  return near;
}
// ---------- 多选（分享聊天记录）----------
const selecting = ref(false);
const selIds = ref([]); // 勾选的消息 id（按点的先后，分享时按聊天顺序排）
const items = computed(() => {
  const out = [];
  let previousRow = null;
  let run = null;
  const event = (m, n, i) => { out.push({ type: "event", m: n, key: `${m.id}:${i}` }); };
  const addSingle = m => {
    const row = { type: "group", from: m.from, who: m.who, msgs: [m], key: m._key || m.id };
    if (previousRow && sameChatRun(previousRow.msgs[0], m)) {
      previousRow.stampRun = null;
    } else {
      run = { from: m.from, msgs: [], places: new Set() };
    }
    run.msgs.push(m);
    if (WHERE[m.where]) run.places.add(WHERE[m.where]);
    run.lastTs = m.ts;
    row.stampRun = run;
    out.push(row);
    previousRow = row;
  };
  const add = m => {
    if (m.dailySpecial) return addSingle(m);
    const parts = m.from === "ai" && !m._src && !m.error ? splitBubbles(m.text || "") : [];
    if (parts.length < 2) return addSingle(m);
    parts.forEach((text, i) => addSingle({ ...m, text, _src: m, _bubbleStart: i, _key: m.id + "~bubble" + i, _first: i === 0, _last: i === parts.length - 1 }));
  };
  for (const m of messages.value) {
    if (m.poke) { event(m, m, "poke"); continue; }
    const all = (m.notes || []).map((n, i) => [n, i]).filter(([n]) => visibleNote(n));
    const mid = m.from === "ai" && !m.error ? all.filter(([n]) => n.before && n.at > 0) : [];
    all.filter(([n]) => n.before && !mid.some(([x]) => x === n)).forEach(([n, i]) => event(m, n, i));
    if (!mid.length) {
      // 只有 emoji 时不另起气泡。若这条有多个版本，仍要能切回原回复。
      if (m.from !== "ai" || m.pending || splitBubbles(m.text || "").length || m.attachments?.length || (m.reaction && vers(m).list.length > 1)) add(m);
    }
    else {
      const text = m.text || "";
      let from = 0, bubbleStart = 0;
      mid.forEach(([n, i], k) => {
        const at = Math.max(from, safeCut(text, n.at));
        const part = text.slice(from, at);
        if (part.trim()) add({ ...m, text: part, pending: false, _src: m, _bubbleStart: bubbleStart, _key: `${m.id}~${k}`, _first: from === 0 });
        event(m, n, i);
        bubbleStart += splitBubbles(part).length;
        from = at;
      });
      add({ ...m, text: text.slice(from), _src: m, _bubbleStart: bubbleStart, _key: `${m.id}~end`, _last: true, _first: from === 0 });
    }
    all.filter(([n]) => !n.before).forEach(([n, i]) => event(m, n, i));
  }
  return out;
});
const src = m => m._src || m;
// 一次只画最近的一段：聊得久了上千条全画出来，第一次打开要好几秒，老消息里的图片后到还会把画面往上顶
// 往上滑到顶附近再多画一段（画面停在原处不跳）
const PAGE = 40;
const showCount = ref(PAGE);
// 跳到很早的一条（搜索、点引用）：只画那一条前后的一段（win = { start, end }），往上往下滑再接着画；滑到底就回到平常
const win = ref(null);
const hiddenCount = computed(() => (win.value ? win.value.start : Math.max(0, items.value.length - showCount.value)));
const shownItems = computed(() => (win.value ? items.value.slice(win.value.start, win.value.end) : hiddenCount.value ? items.value.slice(hiddenCount.value) : items.value));
let growing = false;
function showMore() {
  const el = scroller.value;
  if (!el || growing || !hiddenCount.value) return;
  growing = true;
  settleStop?.(); // 她在往上翻：别再把她拽回底下
  const fromBottom = el.scrollHeight - el.scrollTop;
  if (win.value) win.value = { ...win.value, start: Math.max(0, win.value.start - PAGE) };
  else showCount.value += PAGE;
  nextTick(() => { el.scrollTop = el.scrollHeight - fromBottom; growing = false; });
}
// 看着很早的那一段、往下滑到底：接着往下画一段；画到最新的了就回到平常
function showLater() {
  if (!win.value || growing) return;
  const end = win.value.end + PAGE;
  if (end >= items.value.length) { showCount.value = items.value.length - win.value.start; win.value = null; }
  else win.value = { ...win.value, end };
}
const onScroll = () => {
  const el = scroller.value;
  if (!el) return;
  if (el.scrollTop < 400) showMore();
  else if (win.value && el.scrollHeight - el.scrollTop - el.clientHeight < 400) showLater();
};
// 「回到最新」
function backToLatest() {
  win.value = null;
  showCount.value = PAGE;
  nextTick(() => scrollToBottom(true));
}

// ---------- 滚动 ----------
const scroller = ref(null);
// 输入框浮在最下面，聊天从它后面滑过去：量一下它多高，聊天底下留出这么多
const dock = ref(null);
const dockH = ref(120);
let dockRO = null;
onMounted(() => {
  dockRO = new ResizeObserver(() => {
    if (!dock.value?.offsetHeight) return;
    const stick = nearBottom();
    dockH.value = dock.value.offsetHeight;
    if (stick) nextTick(() => { if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight; });
  });
  if (dock.value) dockRO.observe(dock.value);
});
onBeforeUnmount(() => dockRO?.disconnect());
function nearBottom() {
  const el = scroller.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 140;
}
function scrollToBottom(force = false) {
  if (force && win.value) { win.value = null; showCount.value = PAGE; } // 正看着很早的那一段：回到最新
  const el = scroller.value;
  if (el && (force || nearBottom())) el.scrollTop = el.scrollHeight;
}
// 刚打开时图片、表情、字体还在陆续加载，内容会一点点变高：一直贴着底，你一动手指就不管了（最多 10 秒）
// （第一次打开图片要从手机存储里慢慢读，以前只贴 2.5 秒，图片后到就把画面顶到上面去了）
let settleStop = null;
function settleAtBottom() {
  settleStop?.();
  const el = scroller.value;
  if (!el) return;
  const stick = () => { el.scrollTop = el.scrollHeight; };
  const ro = new ResizeObserver(stick);
  ro.observe(el);
  for (const c of el.children) ro.observe(c);
  const onImg = e => e.target.tagName === "IMG" && stick();
  el.addEventListener("load", onImg, true);
  const stop = () => {
    ro.disconnect();
    el.removeEventListener("load", onImg, true);
    ["touchstart", "wheel"].forEach(t => el.removeEventListener(t, stop));
    clearTimeout(timer);
    settleStop = null;
  };
  ["touchstart", "wheel"].forEach(t => el.addEventListener(t, stop, { passive: true }));
  const timer = setTimeout(stop, 10_000);
  settleStop = stop;
  requestAnimationFrame(stick);
}
watch(
  () => { const l = messages.value; return l.length + ":" + (l[l.length - 1]?.text?.length ?? 0); },
  () => { const stick = nearBottom(); nextTick(() => stick && scrollToBottom(true)); },
);

watch(() => messages.value.filter(m => !m.pending).map(m => m.ts || 0).join(","), () => {
  if (!openingThread.value && thread.value && !document.hidden) thread.value.readThrough = Math.max(thread.value.readThrough || 0, ...messages.value.filter(m => !m.pending).map(m => m.ts || 0));
});

// ---------- 输入 ----------
const draft = ref("");
const attachments = ref([]);
const inputEl = ref(null);
const coarse = matchMedia("(pointer: coarse)").matches;

function autoGrow() {
  const el = inputEl.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 140) + "px";
}

// 字多的时候出现「展开」按钮
const draftLong = computed(() => draft.value.length > 40 || draft.value.includes("\n"));
async function expandDraft() {
  const t = await openEditor(draft.value, { title: `写给 ${role.value.name}`, placeholder: "What do you want to share?" });
  if (t !== null) {
    draft.value = t;
    nextTick(autoGrow);
  }
}

function onKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !coarse) {
    e.preventDefault();
    send(false);
  }
}

const browserPanel = computed(() => privateChatTools.value && deviceWindow.open &&
  deviceWindow.panel === "browser" && deviceWindow.roleId === role.value.id);
async function send(reply = true) {
  const enqueue = busy.value && !following[threadId.value] && (thread.value?.replyBackend === "codex" || browserPanel.value) && !isGroup;
  if (busy.value && !following[threadId.value] && !enqueue) return; // ta在续发的时候可以插话
  const text = draft.value.trim();
  if (attachments.value.some(a => a.kind === "binary") && !canAttachArchive.value) {
    return toast("请在当前对话开启一个 Codex 仓库后再发送文件。");
  }
  if (enqueue) {
    if (!text && !attachments.value.length) return;
    if ((thread.value.codexQueue?.length || 0) >= 8) return toast("这条聊天的发送队列已满");
    (thread.value.codexQueue ??= []).push({ ...(browserPanel.value ? { browsing:true } : {}), text, attachments: attachments.value, quote: quoting.value });
    attachments.value = [];
    draft.value = "";
    quoting.value = null;
    nextTick(autoGrow);
    await flushStore();
    return;
  }
  if (!text && !attachments.value.length) return;
  // ta正被叫醒、在行动：先只把话放过去，不另外叫ta回（不然两边一起动，就重复了）
  if (reply && wakeBusy.value) {
    reply = false;
    toast(`${role.value.name} 正在行动，话先放在这儿；等ta做完，需要的话再让ta回你`, 4000);
  }
  if((externalThread(thread.value)||mentionMusi.value)&&attachments.value.length)return toast("慕斯桥接一期仅支持文字，请先移除附件或取消@慕斯");
  const atts = attachments.value;
  const quote = quoting.value;
  draft.value = "";
  attachments.value = [];
  quoting.value = null;
  nextTick(autoGrow);
  scrollToBottom(true);
  try{await sendMessage(thread.value, text, atts, { reply, quote, mentions: mentionMusi.value ? ["musi"] : [] });mentionMusi.value=false;}catch(e){toast(e.message,5000);}
}
// 提问卡答完点「好了」：卡片记下选了什么（变淡、不能再点），答案作为她的一条消息发出去，ta接着回
async function answerAsk(msg, { picks, others }) {
  if (msg.ask.done) return;
  const text = askAnswerText(msg.ask, picks, others);
  msg.ask.done = { picks, others };
  saveMessages(thread.value.id);
  scrollToBottom(true);
  await sendMessage(thread.value, text, [], { reply: !wakeBusy.value });
}
// 表情包：发出去就是一条 [表情:名字]
const stickerOpen = ref(false);
async function sendSticker(s) {
  stickerOpen.value = false;
  if (busy.value && !following[threadId.value]) return;
  scrollToBottom(true);
  const quote = quoting.value;
  quoting.value = null;
  await sendMessage(thread.value, `[表情:${s.name}]`, [], { reply: false, quote });
}
// 最后一条是自己的、ta还没回：可以让ta回复
const needReply = computed(() => {
  const ready = isGroup ? groupMembers.value.some(member => {
    if (member.externalAgent) return false;
    const settings = replySettingsFor(thread.value, member);
    if (settings?.replyBackend === "codex") return !!codexBase(member, settings);
    if (settings?.replyBackend === "dsh") return !!codexBase(member, settings) && !!dshApi(member, settings);
    return !!apiFor(settings, member);
  }) : dshMode.value ? dshReady.value : codexUsage.value ? canPickMode.value : currentApi.value;
  if (busy.value || !ready) return false;
  const last = messages.value[messages.value.length - 1];
  return !!last && last.from === "user";
});
// 让ta回复：输入框里有字就先发出去
async function askReply() {
  if (busy.value) return;
  if (draft.value.trim() || attachments.value.length) return send(true);
  if (!needReply.value) return;
  scrollToBottom(true);
  await generate(thread.value);
}

// 心潮：名字旁边显示ta此刻的心情小脸
const mind = computed(() => snapOf(role.value));
const moodFace = computed(() => {
  const s = mind.value;
  if (!s) return null;
  const asleep = /sleep|asleep|dream|睡/i.test(s.runtime?.consciousness || "");
  return { grid: faceGrid(asleep ? "睡着" : s.emotion?.shown || s.emotion?.label, s.emotion?.valence), word: asleep ? "睡着了" : s.emotion?.shown || s.emotion?.label };
});
function refreshMood() {
  if (role.value && hasXinchao(role.value) && dashToken(role.value)) refreshMind(role.value);
}
watch(() => messages.value.length, () => setTimeout(refreshMood, 4000));

// 多张图片：缩成一格，点开看全部
const imgsOf = m => (m.attachments || []).filter(a => a.kind === "image");
const videosOf = m => (m.attachments || []).filter(a => a.kind === "video");
const filesOf = m => (m.attachments || []).filter(a => a.kind !== "image" && a.kind !== "audio" && a.kind !== "video");
const voicesOf = m => (m.attachments || []).filter(a => a.kind === "audio");
const VOICE_ONLY = /^\s*\[语音[:：]\s*([^\]\n]{1,500})\]\s*$/;
const voiceText = b => b.match(VOICE_ONLY)?.[1]?.trim() || "";

// ---------- 你的语音消息 ----------
const recording = ref(null); // { ctl, secs }
let recTimer = 0;
async function startRec() {
  if (recording.value || busy.value) return;
  try {
    const ctl = await startRecording();
    recording.value = { ctl, secs: 0 };
    recTimer = setInterval(() => { if (recording.value) recording.value.secs = Math.round((Date.now() - ctl.startedAt) / 1000); }, 300);
  } catch (e) {
    toast(/denied|NotAllowed/i.test(e?.name + e?.message) ? "没有麦克风权限：在系统设置里允许栖所（或浏览器）用麦克风" : (e?.message || String(e)), 4000);
  }
}
function cancelRec() {
  clearInterval(recTimer);
  recording.value?.ctl.cancel();
  recording.value = null;
}
async function sendRec() {
  const r = recording.value;
  if (!r) return;
  clearInterval(recTimer);
  recording.value = null;
  const res = await r.ctl.stop();
  if (res.dur < 1 || !res.blob.size) return toast("太短了");
  const att = await voiceAttachment(res);
  if (att.sttError) toast("语音发出去了，但没转成文字：" + att.sttError.slice(0, 60), 4000);
  scrollToBottom(true);
  const quote = quoting.value;
  quoting.value = null;
  await sendMessage(thread.value, "", [att], { reply: false, quote });
}
// 朗读ta的一条回复
async function readAloud() {
  const m = actionMsg.value;
  actionMsg.value = null;
  const speaker = speakerOf(m.who);
  if (!ttsReady(speaker)) return toast("先在「设置 → 语音和画画」里设置ta的声音", 3500);
  try {
    const a = new Audio(await speak(splitBubbles(m.text).map(b => voiceText(b) || b).join("\n"), speaker));
    await a.play();
  } catch (e) { toast((e?.message || String(e)).slice(0, 100), 4000); }
}
const videoOpen = ref(null); // 正在看的视频附件
const gallery = ref(null); // { m, start }：全屏看图，左右滑
const viewImgs = (m, start = 0) => (gallery.value = { m, start });

function stop() {
  if (isGroup) return stopGroup(thread.value);
  generating[threadId.value]?.abort();
}

// ---------- ＋ 附件 ----------
const plusOpen = ref(false);
async function addMedia(accept) {
  plusOpen.value = false;
  const files = await pickFile(accept, true);
  for (const f of files) {
    if (isVideoFile(f)) {
      try {
        toast("正在压视频，请稍等……", 60000);
        attachments.value.push(await videoAttachment(f));
        toast("视频准备好了", 1500);
      } catch (e) { toast(e?.message || "这段视频读不了：" + f.name, 4000); }
      continue;
    }
    try { attachments.value.push({ kind: "image", img: await saveImage(f, CHAT_IMAGE), name: f.name }); }
    catch { toast("这张图片读不了：" + f.name); }
  }
}
async function addFiles() {
  plusOpen.value = false;
  const target = threadId.value;
  const accept = ".pdf,.txt,.md,.json,.csv,.html,.js,.py,text/*,application/pdf";
  // iOS 可能不认识 .bdi 的文件类型，放开系统选择，由 fileToAttachment 检查格式。
  const files = await pickFile(canAttachArchive.value ? "" : accept, true);
  for (const f of files) {
    if (target !== threadId.value) break;
    try {
      if (CODEX_FILE_EXT.test(f.name)) {
        const archives = attachments.value.filter(a => a.kind === "binary");
        if (archives.length >= 10 || archives.reduce((size, a) => size + a.size, f.size) > CODEX_FILE_LIMIT) {
          throw new Error("一次最多发送 10 个 BDI 或 ZIP 文件，合计最多 5 MB。");
        }
      }
      const attachment = await fileToAttachment(f, { codexArchive: canAttachArchive.value });
      if (target !== threadId.value) {
        if (attachment.file) await del("file:" + attachment.file);
        break;
      }
      attachments.value.push(attachment);
    } catch (e) { toast(e.message, 3000); }
  }
}
function removeAttachment(i) {
  const [a] = attachments.value.splice(i, 1);
  if (a.kind === "image") deleteImage(a.img);
  else if (a.kind === "video") { deleteImage(a.img); (a.frames || []).forEach(deleteImage); del("file:" + a.file); }
  else if (a.file) del("file:" + a.file);
}

// ---------- 对话切换 ----------
const threadsOpen = ref(false);
const threadList = computed(() => (role.value ? threadsOf(role.value.id) : []));
async function newThread() {
  threadsOpen.value = false;
  if(role.value?.externalAgent){try{const t=await createBridgeTest();return openThread(t.id);}catch(e){return toast(e.message,5000);}}
  // 换窗：这个对话的摘要记忆跟着走
  const t = createThread(role.value.id, thread.value);
  await openThread(t.id);
}
async function switchThread(id) {
  threadsOpen.value = false;
  if (id !== threadId.value) await openThread(id);
}
function renameThread(t) {
  const name = prompt("给这个对话起个名字", t.title);
  if (name?.trim()) t.title = name.trim().slice(0, 30);
}
const deletingGroup = ref(false);
async function removeThread(t) {
  if (!t || deletingGroup.value) return;
  const name = t.group ? (t.id === GROUP_TID ? store.group.name : t.name || t.title) : t.title;
  if (!confirm(`删除${t.group ? "群聊" : "对话"}「${name}」？里面的消息会全部删除。`)) return;
  const wasCurrent = t.id === threadId.value;
  if (t.group) deletingGroup.value = true;
  try {
    if (t.group) await stopGroup(t);
    await deleteThread(t.id);
    for (const id of backgroundsOf(t)) deleteImage(id);
    if (wasCurrent) {
      if (t.group) {
        chatControlsOpen.value = false;
        await flushStore();
        return goHome(router);
      }
      if(role.value?.externalAgent&&!threadsOf(role.value.id).length)return router.replace("/settings/musi");
      const next = threadsOf(role.value.id)[0] || createThread(role.value.id);
      await openThread(next.id);
    }
  } catch (e) {
    toast(e.message, 5000);
  } finally {
    deletingGroup.value = false;
  }
}
function backgroundsOf(t) {
  return [...new Set([...(t?.backgrounds || []), t?.bg].filter(Boolean))];
}
const backgrounds = computed(() => backgroundsOf(thread.value));
async function changeBg() {
  const targetId = thread.value?.id;
  if (!targetId) return;
  const id = await pickAndCrop({ aspect: innerWidth / innerHeight, title: "调整背景", maxSize: 1800 });
  if (!id) return;
  const target = store.threads.find(t => t.id === targetId);
  if (!target) {
    await deleteImage(id);
    return;
  }
  target.backgrounds = [...backgroundsOf(target), id];
  target.bg = id;
}
function selectBg(id) {
  thread.value.backgrounds = backgrounds.value;
  thread.value.bg = id;
}
function removeBg(id) {
  if (!confirm("删除这张聊天背景？")) return;
  thread.value.backgrounds = backgrounds.value.filter(saved => saved !== id);
  if (thread.value.bg === id) thread.value.bg = null;
  deleteImage(id);
}
const currentApi = computed(() => apiFor(thread.value, realRole.value));
const currentModel = computed(() => modelFor(thread.value, realRole.value));
// 表情包：群里用小章鱼和小螃蟹的合在一起（同名的只留一张）
const stickerList = computed(() => (isGroup ? [...new Map(groupMembers.value.flatMap(member => stickersOf(member.id)).map(s => [s.id, s])).values()] : stickersOf(role.value.id)));

// ---------- 模型切换（只列出每个 API 的默认模型 + 星标模型） ----------
const modelOpen = ref(false);
const modelGroups = computed(() =>
  store.apis.map(a => ({ api: a, models: [...new Set([a.model, ...(a.favModels || [])].filter(Boolean))] })),
);
function pickModel(api, model) {
  modelOpen.value = false;
  setRoleModelSettings(realRole.value, { apiId: api?.id || null, model: model || null });
}
const isPicked = (api, m) => currentApi.value?.id === api.id && currentModel.value === m;

// 气泡颜色：颜色深的话文字用白色
function bubbleVars(c, k) {
  const hex = c.replace("#", "");
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // 浅色的气泡在深色模式下混进卡片色（只留一点颜色），字跟着主题；深色的气泡照旧，配白字
  return lum < 0.55 ? { [`--${k}`]: c, [`--${k}-text`]: "#ffffff" } : { [`--${k}`]: `color-mix(in srgb, ${c} var(--pastel), var(--card))`, [`--${k}-text`]: "var(--text)" };
}
// ta的气泡 + 你自己的（没选过就是卡片色）
const defaultTheirColor = "#fffaf6";
const defaultMineColor = "#ffe9dd";
const normalizeBubbleColor = color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color.trim()) ? color.trim().toLowerCase() : "";
// 旧版把两颗额外的浅色色点混在内置色里，保留原来的色点并让它们可删除。
const customColors = computed(() => [...new Set([
  ...(store.settings.chatBubbleColorsMigrated ? [] : [defaultTheirColor, defaultMineColor]),
  ...(store.settings.chatBubbleColors || []),
  ...store.roles.flatMap(r => [r.bubbleColor,r.christmasBubbleColor]),
  store.profile.christmasBubbleColor,
  store.profile.bubbleColor,
  ...store.threads.flatMap(t => [...Object.values(t.bubbleColors || {}), ...Object.values(t.christmasBubbleColors || {})]),
].map(normalizeBubbleColor).filter(color => color && !BUBBLE_COLORS.includes(color)))]);
const bubblePalette = computed(() => [...BUBBLE_COLORS, ...customColors.value]);
const theirColor = computed(() => (winterEnabled.value ? normalizeBubbleColor(role.value?.christmasBubbleColor)||'#fff8eb' : normalizeBubbleColor(role.value?.bubbleColor)) || (customColors.value.includes(defaultTheirColor) ? defaultTheirColor : BUBBLE_COLORS[3]));
const mineColor = computed(() => (isGroup && groupBubbleColor("mine")) || (winterEnabled.value ? normalizeBubbleColor(store.profile.christmasBubbleColor)||'#b64d45' : normalizeBubbleColor(store.profile.bubbleColor)) || (customColors.value.includes(defaultMineColor) ? defaultMineColor : BUBBLE_COLORS[6]));
function groupBubbleColor(id) {
  return normalizeBubbleColor(thread.value?.[winterEnabled.value ? "christmasBubbleColors" : "bubbleColors"]?.[id]);
}
const appearanceBubbles = computed(() => [
  ...(isGroup ? groupMembers.value : [role.value]).filter(Boolean).map(member => ({
    id: member.id, roleId: member.id, label: member.name + " 的气泡颜色",
    color: isGroup ? groupBubbleColor(member.id) || (winterEnabled.value ? member.christmasBubbleColor || '#fff8eb' : member.bubbleColor || defaultTheirColor) : theirColor.value,
  })),
  { id: "mine", roleId: null, label: "我的气泡颜色", color: mineColor.value },
]);
function setAppearanceColor(roleId, color) {
  if (isGroup) {
    if (!thread.value) return;
    const key = winterEnabled.value ? "christmasBubbleColors" : "bubbleColors";
    (thread.value[key] ??= {})[roleId || "mine"] = color;
    return;
  }
  const target = roleId ? role.value : store.profile;
  target[winterEnabled.value ? "christmasBubbleColor" : "bubbleColor"] = color;
}
function saveBubbleColor(color) {
  color = normalizeBubbleColor(color);
  if (color && !BUBBLE_COLORS.includes(color)) store.settings.chatBubbleColors = [...new Set([...customColors.value, color])];
}
function removeBubbleColor(color) {
  if (!customColors.value.includes(color)) return;
  if (!confirm("删除自定义颜色 " + color + "？正在用这个颜色的气泡会换成内置颜色。")) return;
  store.settings.chatBubbleColors = customColors.value.filter(saved => saved !== color);
  store.settings.chatBubbleColorsMigrated = true;
  for (const r of store.roles) {
    if (normalizeBubbleColor(r.christmasBubbleColor) === color) r.christmasBubbleColor = null;
    if (normalizeBubbleColor(r.bubbleColor) === color) r.bubbleColor = r.id === MAIN ? BUBBLE_COLORS[3] : BUBBLE_COLORS[6];
  }
  for (const t of store.threads) {
    for (const key of ["bubbleColors", "christmasBubbleColors"]) {
      for (const id of Object.keys(t[key] || {})) if (normalizeBubbleColor(t[key][id]) === color) delete t[key][id];
    }
  }
  if (normalizeBubbleColor(store.profile.christmasBubbleColor) === color) store.profile.christmasBubbleColor = null;
  if (normalizeBubbleColor(store.profile.bubbleColor) === color) store.profile.bubbleColor = BUBBLE_COLORS[6];
}
watch(modeOpen, open => {
  if (open && customColors.value.some(color => !store.settings.chatBubbleColors?.includes(color))) {
    store.settings.chatBubbleColors = customColors.value;
  }
});
const bubbleColors = computed(() => ({
  ...bubbleVars(theirColor.value, "their"),
  ...(winterEnabled.value && !normalizeBubbleColor(role.value?.christmasBubbleColor) ? {"--their":"var(--holiday-bubble-ai)","--their-text":"var(--holiday-bubble-ai-ink)"}:{}),
  ...bubbleVars(mineColor.value, "mine"),
  ...(winterEnabled.value && !(isGroup && groupBubbleColor("mine")) && !normalizeBubbleColor(store.profile.christmasBubbleColor) ? {"--mine":"var(--holiday-bubble-me)","--mine-text":"var(--holiday-bubble-me-ink)"}:{}),
}));

const openSources = reactive({});
const openThink = reactive({});

// 超出整理次数的日历操作：你点了才执行
function confirmCal(ev) {
  ev.text = runCalendarOp(role.value, ev.calAction) + "（你帮ta记的）";
  ev.calAction.done = true;
  saveMessages(thread.value.id);
}

// ---------- 上下文 / 累计用量 ----------
const ctxOpen = ref(false);
const codexUsage = computed(() => !isGroup && thread.value?.replyBackend === "codex");
const dshMode = computed(() => !isGroup && thread.value?.replyBackend === "dsh");
const canPickMode = computed(() => {
  const t = thread.value;
  return !!role.value && t && !t.group && !t.mail && !t.studio
    && !!codexBase(role.value, t);
});
const replyMode = computed(() => codexUsage.value || dshMode.value ? "cli" : "chat");
const cliProduct = computed(() => {
  if (replyMode.value === "cli") return thread.value.replyBackend;
  return thread.value?.cliProduct === "dsh" ? "dsh" : "codex";
});
function setReplyMode(mode) {
  const t = thread.value;
  if (!t || busy.value) return;
  setRoleModelSettings(realRole.value, { cliProduct: cliProduct.value, replyBackend: mode === "cli" ? cliProduct.value : "chat" });
}
function setCliProduct(product) {
  const t = thread.value;
  if (!t || busy.value || replyMode.value !== "cli") return;
  setRoleModelSettings(realRole.value, { cliProduct: product, replyBackend: product });
}
const dshReady = computed(() => dshMode.value && !!dshApi(realRole.value, thread.value));
const ctxInfo = computed(() => {
  if (dshMode.value) return null;
  const last = [...messages.value].reverse().find(m => m.from === "ai" && !m.error && m.model !== "DSH" && (m.model === "Codex") === codexUsage.value && (m.ctx || m.usage?.input));
  if (!last) return null;
  const ctx = last.ctx || last.usage.input;
  const limit = codexUsage.value ? last.codexContextLimit || 0 : Number(currentApi.value?.contextLimit) || 200000;
  const pct = limit ? Math.min(100, Math.round((ctx / limit) * 100)) : 0;
  return { ctx, limit, pct, level: pct >= 85 ? "high" : pct >= 60 ? "mid" : "" };
});
// 上一次大约带了几条：摘要后面的，从后往前凑够「每次带多少原文」
const shownCount = computed(() => {
  const rest = afterSummary(thread.value, messages.value.filter(m => m.from !== "event" && !m.pending && !m.error));
  return rest.length - tailFrom(rest, chatTokens());
});

// 一组 AI 消息用了多少 tokens
function tokensOf(group) {
  if (group.from !== "ai") return "";
  let i = 0, o = 0, c = 0, r = 0, f = 0;
  for (const m of group.msgs) if (!m._src || m._last) { i += m.usage?.input || 0; o += m.usage?.output || 0; c += m.usage?.cached || 0; r += m.rounds || 0; f += m.sends || 0; }
  // 请求了几次：用工具、翻记忆、续发，每多一步都要再请求一次（每次都带着前面的全部内容）
  const req = r > 1 ? ` · 请求 ${r} 次${f ? `（续发 ${f} 条）` : ""}` : "";
  return i || o ? `入 ${fmtTokens(i)}（命中${fmtTokens(c)}） · 出 ${fmtTokens(o)}` : "";
}

// ---------- 消息操作 ----------
const actionMsg = ref(null);
const actionTrace = computed(() => privateChatTools.value && mirrorOf(actionMsg.value));
watch(threadId, () => { actionMsg.value = draftMessage.value = null; });
watch(messages, list => {
  if (draftMessage.value && !list.includes(draftMessage.value)) draftMessage.value = null;
});
function showDraft(message) {
  draftMessage.value = message;
  actionMsg.value = null;
}
const actionBubble = ref(""); // 点的是ta回复里的哪一段（引用就引这一段）
const editing = ref(null); // { msg, text }
// 引用：选一条（ta的就是点的那一段），输入框上面出现，发出去时挂在你的消息上
const quoting = ref(null);
function quoteMsg() {
  const m = actionMsg.value;
  actionMsg.value = null;
  beginQuote(m, actionBubble.value);
}
function beginQuote(m, bubble) {
  const quote = makeQuote(m, bubble || (m.from === "ai" ? splitBubbles(m.text || "")[0] : ""));
  if (!quote) return;
  quoting.value = quote;
  inputEl.value?.focus();
}
// 同一条回复可能有多个气泡，先按引用预览定位，再回退到该消息的第一段。
async function jumpTo(id, preview = "") {
  const matches = it => it.msgs?.some(m => m.id === id);
  const snippet = preview.replace(/^…/, "");
  let i = snippet ? items.value.findIndex(it => matches(it) && it.msgs.some(m => m.text?.replace(/\s+/g, " ").includes(snippet))) : -1;
  if (i < 0) i = items.value.findIndex(matches);
  if (i < 0) return toast("那条消息不在这里了");
  const selector = `[data-chat-key="${CSS.escape(items.value[i].key)}"]`;
  settleStop?.();
  if (!document.querySelector(selector)) {
    const len = items.value.length;
    win.value = i >= len - showCount.value ? null : { start: Math.max(0, i - 20), end: Math.min(len, i + 21) };
    await nextTick();
  }
  const row = document.querySelector(selector);
  const el = row?.querySelector(".bubble, .sticker, .att") || row;
  if (!el) return toast("那条消息不在这里了");
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1600);
}

// 搜索里点「去这段对话」：换到那个对话（不在就打开），再滚到那一条、闪一下
async function goFound(id, mid) {
  chatControlsOpen.value = false;
  if (id !== threadId.value) { await openThread(id); router.replace(`/chat/${role.value.id}/${id}`); }
  settleStop?.(); // 别再把画面拽回最底下
  await nextTick();
  setTimeout(() => mid && jumpTo(mid), 350); // 等搜索面板收起来
}

// 点哪条，就在手指旁边弹出一列小选项
if (!window.__tapAt) { // 只挂一次
  window.__tapAt = { x: innerWidth / 2, y: innerHeight / 2 };
  addEventListener("pointerdown", e => { window.__tapAt.x = e.clientX; window.__tapAt.y = e.clientY; }, { passive: true });
}
const lastPt = window.__tapAt;
const menuPos = ref({});
let messageHold, messageDown;
function stopMessageHold() {
  clearTimeout(messageHold);
  messageDown?.node.style.removeProperty("translate");
  messageDown = null;
}
function startMessageHold(event, item) {
  const node = event.target.closest(".bubble, .sticker, .att, .img-grid");
  if (selecting.value || !event.isPrimary || event.pointerType === "mouse" || !node || event.target.closest("a, button, pre, table")) return;
  const part = item.msgs[0], m = src(part);
  if (m.pending || m.error) return;
  const index = Number(node.dataset.bubbleIndex || 0);
  const bubble = part._src ? splitBubbles(part.text)[index] || part.text : "";
  messageDown = { x: event.clientX, y: event.clientY, id: event.pointerId, node, m, bubble };
  if (node.matches(".bubble")) messageHold = setTimeout(() => {
    stopMessageHold();
    openActions(m, bubble, (part._bubbleStart || 0) + index);
  }, 500);
}
function moveMessageHold(event) {
  const d = messageDown;
  if (!d || d.id !== event.pointerId) return;
  const dx = d.x - event.clientX, dy = Math.abs(event.clientY - d.y);
  if ((dy > 16 && dy > dx / 2) || dx < -10) return stopMessageHold();
  if (Math.hypot(dx, dy) > 10) clearTimeout(messageHold);
  if (dx > 10) d.node.style.translate = -Math.min(36, dx / 2) + "px";
}
function finishMessageHold(event) {
  const d = messageDown;
  if (!d || d.id !== event.pointerId) return;
  stopMessageHold();
  const dx = d.x - event.clientX;
  if (dx < 52 || dx < 2 * Math.abs(event.clientY - d.y)) return;
  // 拦下滑动后合成的点击，避免又弹出菜单或图片预览。
  const row = event.currentTarget;
  const suppress = e => { e.preventDefault(); e.stopPropagation(); };
  row.addEventListener("click", suppress, { capture: true, once: true });
  setTimeout(() => row.removeEventListener("click", suppress, true), 350);
  beginQuote(d.m, d.bubble);
}
function onBubbleContext(event) {
  if (event.pointerType === "mouse" || (event.type === "selectstart" && !coarse)) return;
  if (!event.target.closest("a, button")) event.preventDefault();
}
onBeforeUnmount(stopMessageHold);
const reactionIndex = ref(0);
const expandedEmoji = ref(false);
const canReact = m => m.from === "ai" && !m.error && !m.pending;
const selectedEmoji = computed(() => actionMsg.value?.userReactions?.[reactionIndex.value]);
const emojiList = computed(() => {
  const selected = selectedEmoji.value;
  if (expandedEmoji.value) return reactionChoices;
  const quick = reactionChoices.slice(0, 5);
  if (selected && !quick.includes(selected)) quick[4] = selected;
  return quick;
});
function reactToReply(icon) {
  toggleUserReaction(actionMsg.value, reactionIndex.value, icon);
  saveMessages(thread.value.id);
  actionMsg.value = null;
}
function openActions(m, bubble = "", index = 0) {
  if (actionMsg.value || String(getSelection?.() || "").trim()) return;
  if (m.pending && (!privateChatTools.value || !mirrorOf(m))) return;
  if (m.pending) return showDraft(m);
  actionBubble.value = bubble;
  reactionIndex.value = index;
  expandedEmoji.value = false;
  const w = canReact(m) ? Math.min(264, innerWidth - 24) : 188, x = Math.min(Math.max(lastPt.x - w / 2, 12), innerWidth - w - 12);
  menuPos.value = lastPt.y > innerHeight * 0.55
    ? { left: x + "px", bottom: innerHeight - lastPt.y + 10 + "px", maxHeight: lastPt.y - 22 + "px" }
    : { left: x + "px", top: lastPt.y + 10 + "px", maxHeight: innerHeight - lastPt.y - 22 + "px" };
  menuPos.value.width = w + "px";
  actionMsg.value = m;
}
function canSaveLetter(m) {
  return m.from === "ai" && !m.error && !m.streaming && m.text?.match(LETTER_RE)?.length;
}
function saveLetter() {
  const m = actionMsg.value;
  actionMsg.value = null;
  const { notes } = applyLetterTags(speakerOf(m.who), m.text, m.ts || Date.now());
  toast(notes.join("、") || "没有找到完整的信");
}
async function copyMsg() {
  const m = actionMsg.value;
  actionMsg.value = null;
  const text = m.from === "ai" ? splitBubbles(m.text).join("\n\n") : m.text;
  try { await navigator.clipboard.writeText(text); toast("已复制"); }
  catch { toast("复制失败，浏览器不允许"); }
}
function saveCard(m) {
  if (!isFav(m)) toggleFav(thread.value, m);
  toast("已收藏，在聊天设置 → Search → 收藏里");
}
function favMsg() {
  const m = actionMsg.value;
  actionMsg.value = null;
  toast(toggleFav(thread.value, m) ? "收藏好了，在聊天设置 → Search → 收藏里" : "取消收藏了");
}
function startEdit() {
  const m = actionMsg.value;
  actionMsg.value = null;
  editing.value = { msg: m, text: m.text };
}
async function saveEdit(resend) {
  const { msg, text } = editing.value;
  editing.value = null;
  if (resend) {
    await editAndResend(thread.value, msg.id, text.trim());
  } else {
    // 编辑后气泡可能重排，只保留仍对应原文的表情。
    if (msg.userReactions) {
      const before = splitBubbles(msg.text), after = splitBubbles(text.trim());
      for (const k of Object.keys(msg.userReactions)) {
        if (k !== "image" && before[k] !== after[k]) delete msg.userReactions[k];
      }
    }
    msg.text = text.trim();
    msg.edited = true;
    saveMessages(thread.value.id);
  }
}
async function regen() {
  const m = actionMsg.value;
  actionMsg.value = null;
  if (busy.value) return;
  await regenerate(thread.value, m.id);
}
function canContinue(m) {
  return !bridgeThread(thread.value) && !isGroup && !thread.value?.mail && !thread.value?.studio && m.from === "ai"
    && !m.pending && !m.error && messages.value.at(-1)?.id === m.id && !!visibleText(m.text || "").trim();
}
function continueReply(m) {
  if (busy.value || !canContinue(m)) return;
  actionMsg.value = null;
  return generate(thread.value, m.id, { continueFrom: m.id });
}
async function removeAll() {
  const m = actionMsg.value;
  actionMsg.value = null;
  const n = vers(m).list.length;
  if (!confirm(`删除这里的全部 ${n} 个版本（以及它们后面的对话）？`)) return;
  await deleteAllVersions(thread.value, m.id);
}
async function removeMsg() {
  const m = actionMsg.value;
  actionMsg.value = null;
  if (!confirm(vers(m).list.length > 1 ? "删除这个版本（以及它后面的对话）？其他版本会保留。" : "删除这条消息（以及它后面的对话）？")) return;
  await deleteMessage(thread.value, m.id);
}

// CC 云端派活的卡片：开工以后，对话本里有了一条「云端干活」的报告，就算做完
const cloudDone = c => messages.value.some(m => m.where === "cloud" && m.from === "ai" && m.ts > c.at);

// ---------- 多选 / 分享聊天记录 ----------
// 点一下或长按气泡弹出小菜单，选「多选」进入多选：每条前面出现圈，勾几条，底下「分享」「取消」
const shareDraft = ref(null); // 做好的卡片，选目标 / 确认框用
const rowId = it => src(it.msgs[0]).id;
const pickable = it => { const m = src(it.msgs[0]); return !m.pending && !m.error; };
const rowOn = it => selIds.value.includes(rowId(it));
function enterSelect(m) {
  actionMsg.value = null;
  if (m.pending) return;
  document.activeElement?.blur?.(); // 键盘先收起，选择条才不会浮在键盘上
  selecting.value = true;
  selIds.value = [m.id];
  nextTick(() => document.querySelector(`[data-sid="${m.id}"]`)?.scrollIntoView({ block: "center" })); // 分开显示后，高度变了，把选的这条放回眼前
}
function toggleSel(id) {
  const i = selIds.value.indexOf(id);
  if (i >= 0) selIds.value.splice(i, 1);
  else if (selIds.value.length >= SHARE_MAX) toast(`一次最多分享 ${SHARE_MAX} 条`);
  else selIds.value.push(id);
}
watch(selecting, on => { if (on) { inputEl.value?.blur(); document.activeElement?.blur?.(); } }); // 多选时输入框不再弹键盘
function cancelSel() { selecting.value = false; selIds.value = []; }
watch(threadId, cancelSel);
// 卡片上的一行：谁说的、什么时候、说了什么（AI 的话去掉标签）
function toItem(m) {
  const user = m.from === "user";
  const name = user ? role.value.me?.name || store.profile.userName || store.profile.name || "我" : speakerOf(m.who).name;
  const text = user ? (m.hug ? `抱了抱 ${role.value.name}` : m.text || "") : splitBubbles(visibleText(m.text)).join("\n");
  return shareItem(m, { name, who: user ? null : isGroup ? m.who : role.value.id, text });
}
function startShare() {
  const picked = messages.value.filter(m => selIds.value.includes(m.id) && !m.pending && !m.error);
  if (!picked.length) return;
  shareDraft.value = makeShare(picked, { kind: isGroup ? "group" : "dm", role: role.value }, toItem);
}
const openShare = m => { if (!selecting.value) router.push(`/share/${threadId.value}/${m.id}`); };

// ---------- 摘要记忆 ----------
const sumOwner = computed(() => summaryOwner(thread.value));
const sharedSummary = computed(() => chatSummary(thread.value));
const sumEdit = ref(null);
const sumBusy = ref(false);
function openSummary() {
  const text = sharedSummary.value?.text || "";
  sumEdit.value = { text, base: text };
}
watch(() => sharedSummary.value?.text, () => {
  if (sumEdit.value && sumEdit.value.text === sumEdit.value.base) openSummary();
});
function saveSummary() {
  const t = sumOwner.value, text = sumEdit.value.text.trim();
  if (!t) return;
  if (sumEdit.value.base !== (t.summary?.text || "")) return toast("摘要已更新，请重新打开后编辑");
  if (text !== (t.summary?.text || "")) snapshotSum(t, "summary"); // 改之前的留一个版本
  if (!text) delete t.summary;
  else t.summary = { ...(t.summary || { upTo: null, count: 0 }), text, at: Date.now(), edited: true };
  sumEdit.value = null;
  toast("存好了");
}
async function compressNow() {
  sumBusy.value = true;
  try {
    const n = await summarizeThread(thread.value, realRole.value);
    if (sumEdit.value) openSummary();
    toast(n ? `把 ${n} 条聊天整理进去了` : sharedSummary.value?.text ? "摘要已重新汇总" : "没有新的聊天要整理");
  } catch (e) {
    toast(`没整理成：${describeError(e)}`, 4000);
  } finally {
    sumBusy.value = false;
  }
}

// 群设置：换头像 / 改群名（群名直接改 store.group.name）
const groupSetOpen = ref(false),groupMemberDraft=ref([]);
watch(groupSetOpen,on=>{if(on)groupMemberDraft.value=groupMembers.value.map(r=>r.id)});
async function saveGroupMembers(){const ids=[...new Set(groupMemberDraft.value)].filter(id=>roleById(id));if(!ids.length)return toast('至少保留一位伙伴');if(busy.value||groupRuns[threadId.value])return toast('等这轮回复结束再保存成员');try{if(thread.value.bridgeRoomId&&!ids.includes('musi'))await removeBridgeRoom({room_id:thread.value.bridgeRoomId});if(ids.includes('musi')){await inviteBridgeGroup(thread.value,ids);}thread.value.members=ids;if(activeGroup.value!==thread.value)activeGroup.value.members=ids;await flushStore();toast('群成员已更新');}catch(e){toast(e.message,5000);}}
async function changeGroupAvatar() {
  const id = await pickAndCrop({ aspect: 1, round: true, title: "群头像", maxSize: 500 });
  if (!id) return;
  const old = activeGroup.value.avatar;
  activeGroup.value.avatar = id;
  if (old) deleteImage(old);
}
function clearGroupAvatar() {
  if (activeGroup.value.avatar) deleteImage(activeGroup.value.avatar);
  activeGroup.value.avatar = null;
}
watch(homeDrawerOpen, on => { if (on) chatControlsOpen.value = false; });
watch(chatControlsOpen, on => {
  if (on) { homeDrawerOpen.value = false; modeOpen.value = false; chatPanelTab.value = 'settings'; }
});

// 只在头像内记录短点按；移动、长按和取消都不算双击，不拦截滚动。
let avatarTap = null, avatarDown = null;
const pokeAnimation = ref("");
let pokeTimer;
function animatePoke(target) {
  pokeAnimation.value = "";
  nextTick(() => {
    pokeAnimation.value = target;
    clearTimeout(pokeTimer);
    pokeTimer = setTimeout(() => { pokeAnimation.value = ""; }, 420);
  });
}
function avatarStart(e) {
  if (!e.isPrimary || e.button !== 0) return;
  avatarDown = { x: e.clientX, y: e.clientY, at: Date.now(), el: e.currentTarget };
}
function avatarMove(e) {
  if (avatarDown && Math.hypot(e.clientX - avatarDown.x, e.clientY - avatarDown.y) > 10) { avatarDown = null; avatarTap = null; }
}
async function avatarEnd(e, who) {
  const down = avatarDown; avatarDown = null;
  if (!down || down.el !== e.currentTarget || Date.now() - down.at > 300 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) { avatarTap = null; return; }
  const now = Date.now();
  if (!avatarTap || avatarTap.el !== e.currentTarget || now - avatarTap.at > 330) { avatarTap = { el: e.currentTarget, at: now }; return; }
  avatarTap = null;
  if (!thread.value) return;
  if (busy.value) { toast("等ta说完再戳一戳吧", 2000); return; }
  animatePoke("ai");
  const target = speakerOf(who);
  await sendMessage(thread.value, pokeText(target, "user"), [], { poke: true, speaker: isGroup ? target : null }); // 群里戳了谁，谁回
}
watch(() => messages.value.flatMap(m => m.notes || []).filter(n => n.poke === "ai").at(-1), (n, old) => {
  if (n && n !== old && Date.now() - n.ts < 2000) animatePoke("user");
});
onBeforeUnmount(() => clearTimeout(pokeTimer));
</script>

<template>
  <div v-if="role" class="chat" :class="{ 'has-bg': bgUrl }" :style="{ ...bubbleColors, '--dock': selecting ? '58px' : dockH + 'px' }">
    <div class="bg" :style="bgUrl ? { backgroundImage: `url(${bgUrl})` } : {}" />

    <header class="top" :class="{ grp: isGroup }">
      <button class="icon-btn" aria-label="回主页" @click="goHome(router)"><Icon name="back" /></button>
      <div class="who">
        <div v-if="thread?.studio" class="name">Studio</div>
        <div v-if="thread?.studio" class="sig">{{ role.name }} 的工作室 · 连着栖所的仓库</div>
        <div v-if="!thread?.studio" class="name">{{ role.name }}<span v-if="moodFace && !isGroup" class="mood" :title="moodFace.word"><PixelArt :grid="moodFace.grid" :size="20" /></span></div>
        <div v-if="role.signature && !thread?.studio" class="sig">{{ role.signature }}</div>
      </div>
      <div class="top-actions">
        <button v-if="!isGroup && !role.externalAgent" class="mode-toggle" :aria-expanded="modeOpen" @click="modeOpen = !modeOpen"><span class="mode-label">{{ replyMode === 'cli' ? 'CLI' : 'Chat' }}</span><Icon name="chevronDown" :size="12" /></button>
        <button class="icon-btn" aria-label="聊天设置与搜索" :aria-expanded="chatControlsOpen" @click="chatControlsOpen = true"><Icon name="settings" :size="19" /></button>
      </div>
      <div v-if="!isGroup && modeOpen && !role.externalAgent" class="mode-panel">
        <button v-if="ctxInfo" class="ctx" :class="ctxInfo.level" @click="ctxOpen = true">
          <span>{{ fmtTokens(ctxInfo.ctx) }}<template v-if="ctxInfo.limit"> / {{ fmtTokens(ctxInfo.limit) }}</template><template v-else> tokens</template></span>
          <i v-if="ctxInfo.limit" class="bar"><b :style="{ width: ctxInfo.pct + '%' }" /></i>
        </button>
        <button v-else-if="!dshMode" class="ctx" @click="ctxOpen = true">用量</button>
        <select v-if="canPickMode" class="ctx" aria-label="回复模式" :value="replyMode" :disabled="busy" @change="setReplyMode($event.target.value)">
          <option value="chat">Chat</option>
          <option value="cli">CLI</option>
        </select>
        <label v-if="canPickMode && replyMode === 'cli'" class="mode-setting">
          <span>CLI 工具</span>
          <select class="ctx cli-product" :value="cliProduct" :disabled="busy" @change="setCliProduct($event.target.value)">
            <option value="codex">Codex</option>
            <option value="dsh">DSH</option>
          </select>
        </label>
        <span v-if="dshMode && !dshReady" class="ctx">请先添加 DeepSeek 官方 API</span>
        <details v-if="showRepoPicker" class="shell-section mode-fold" :class="{ 'repo-off': !selectedRepos.length }">
          <summary><svg class="star" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2.8 5l10.4 6m0-6L2.8 11" /></svg><span>{{ selectedRepos.length ? "仓库已开启" : "仓库未开启" }}</span></summary>
          <div class="mode-fold-body">
            <button v-for="repo in repoOptions" :key="repoKey(repo)" class="mode-row" type="button"
              :aria-pressed="selectedRepos.includes(repoKey(repo))" :disabled="busy" @click="toggleChatRepo(repo)">
              <span>{{ repo.isDefault ? "栖所（默认）" : repo.full }}</span>
              <Icon v-if="selectedRepos.includes(repoKey(repo))" name="check" :size="12" />
            </button>
            <button v-for="repo in selectedRepos.filter(name => name && !repoChoices.some(option => option.full === name))"
              :key="repo" class="mode-row" type="button" aria-pressed="true" :disabled="busy"
              @click="toggleChatRepo({ full: repo })"><span>{{ repo }}（待确认）</span><Icon name="check" :size="12" /></button>
            <small v-if="repoState.loading" role="status">正在读取仓库…</small>
            <small v-else-if="repoState.error" role="alert">{{ repoState.error }}</small>
            <button v-if="repoState.error" class="mode-row" @click="loadRepos(true)">重新读取</button>
          </div>
        </details>
        <button v-if="draftLong" class="expand-btn" aria-label="展开编辑" @click="expandDraft"><Icon name="expand" :size="15" /> 展开</button>
        <button v-if="thread && replyMode === 'chat'" class="ctx mode-setting" @click="modeOpen = false; modelOpen = true">
          <span>聊天模型</span><span>{{ currentModel || "选择模型" }}</span><Icon name="right" :size="14" />
        </button>
        <ChatAppearance v-if="thread" :backgrounds="backgrounds" :background="thread.bg" :bubbles="appearanceBubbles" :colors="bubblePalette" :removable="customColors"
          @background="selectBg" @add-background="changeBg" @remove-background="removeBg" @color="setAppearanceColor" @custom="saveBubbleColor" @remove-color="removeBubbleColor" />
      </div>
    </header>

    <main ref="scroller" class="scroll" @scroll.passive="onScroll">
      <div class="inner">
        <div v-if="!messages.length && isGroup" class="hello">
          <GroupAvatar :group="activeGroup" :size="72" />
          <p>三个人的小房间：你说一句，{{ roleById(MAIN)?.name }}和{{ roleById(CRAB)?.name }}轮流回；点名谁，谁先说</p>
          <p v-if="!currentApi" class="warn">还没有 API，先去「设置 → API」添加一个</p>
        </div>
        <div v-else-if="!messages.length" class="hello">
          <Avatar :img="role.avatar" :name="role.name" :color="role.color" :size="64" class="poke-target" :class="{ poked: pokeAnimation === 'ai' }" title="双击戳一戳" @pointerdown="avatarStart" @pointerup="avatarEnd" @pointermove="avatarMove" @pointercancel="avatarTap = null; avatarDown = null" @dblclick.prevent />
          <p>{{ thread?.studio ? `这里是工作室：可以让 ${role.name} 去翻栖所的施工日志和提交记录，把值得记住的写进它的记忆` : `和 ${role.name} 说点什么吧` }}</p>
          <p v-if="dshMode ? !dshReady : codexUsage ? !canPickMode : !currentApi" class="warn">{{ dshMode ? "请先在「设置 → API」添加 DeepSeek 官方 API" : codexUsage ? "找不到栖所服务器的地址" : "还没有 API，先去「设置 → API」添加一个" }}</p>
        </div>

        <button v-if="hiddenCount && !selecting" class="more-hint" @click="showMore">往上滑（或点这里）看更早的</button>
        <template v-for="it in shownItems" :key="it.key">
          <div v-if="it.type === 'event'" class="event">
            <span :class="{ link: it.m.sources?.length || it.m.detail }" @click="(it.m.sources?.length || it.m.detail) && (openSources[it.key] = !openSources[it.key])">
              {{ it.m.text }}<template v-if="it.m.sources?.length || it.m.detail"> {{ openSources[it.key] ? "▴" : "▾" }}</template>
            </span>
            <DeviceActivityCard v-if="it.m.deviceActivity" :activity="it.m.deviceActivity" />
            <JobCard v-if="it.m.job" :id="it.m.job" />
            <JobCard v-else-if="it.m.cloud" :cloud="{ url: it.m.cloud.url, done: cloudDone(it.m.cloud) }" />
            <button v-if="it.m.href" class="cal-btn" @click="router.push(it.m.href)">去看 ›</button>
            <button v-if="it.m.calAction && !it.m.calAction.done" class="cal-btn" @click="confirmCal(it.m)">{{ opButton(it.m.calAction) }}</button>
            <div v-if="it.m.imgs?.length" class="note-imgs"><ImgThumb v-for="id in it.m.imgs" :key="id" :id="id" /></div>
            <pre v-if="openSources[it.key] && it.m.detail" class="detail">{{ it.m.detail }}</pre>
            <div v-if="openSources[it.key] && it.m.sources?.length" class="sources">
              <a v-for="s in it.m.sources" :key="s.url" :href="s.url" target="_blank" rel="noopener">{{ s.title || s.url }}</a>
            </div>
          </div>

          <div v-else class="group" :class="[it.from === 'user' ? 'mine' : 'theirs', { selecting, picked: selecting && rowOn(it) }]" :data-sid="selecting ? rowId(it) : null" @pointerdown="startMessageHold($event, it)" @pointermove="moveMessageHold" @pointerup="finishMessageHold" @pointercancel="stopMessageHold" @selectstart="onBubbleContext" @contextmenu="onBubbleContext" :style="it.from === 'user' ? null : aiBubble(it.who)">
            <template v-if="selecting">
              <span v-if="pickable(it)" class="sel-box" :class="{ on: rowOn(it) }"><Icon v-if="rowOn(it)" name="check" :size="15" /></span>
              <div v-if="pickable(it)" class="sel-hit" @click.stop="toggleSel(rowId(it))" />
            </template>
            <div class="ava" :class="{ poked: pokeAnimation === it.from }">
              <Avatar v-if="it.from === 'user'" :img="store.profile.avatar" :name="role.me?.name || store.profile.name" :color="store.profile.color" :size="42" />
              <Avatar v-else :img="speakerOf(it.who).avatar" :name="speakerOf(it.who).name" :color="speakerOf(it.who).color" :size="42" class="poke-target" title="双击戳一戳" @pointerdown="avatarStart" @pointerup="avatarEnd($event, it.who)" @pointermove="avatarMove" @pointercancel="avatarTap = null; avatarDown = null" @dblclick.prevent />
            </div>
            <div class="col" :data-chat-key="it.key">
              <div v-if="firstUnreadId && it.msgs.some(m => (m._src || m).id === firstUnreadId && (!m._src || m._first))" class="new-message-divider">新消息</div>
              <div v-if="isGroup && it.from === 'ai'" class="who-name">{{ speakerOf(it.who).name }}</div>
              <template v-for="m in it.msgs" :key="m._key || m.id">
                <template v-if="m.from === 'user'">
                  <div v-if="imgsOf(m).length > 1" class="img-grid" :class="'n' + Math.min(4, imgsOf(m).length)">
                    <div v-for="(a, i) in imgsOf(m).slice(0, 4)" :key="i" class="cell" @click="viewImgs(m, i)">
                      <ImgThumb :id="a.img" />
                      <span v-if="i === 3 && imgsOf(m).length > 4" class="more">+{{ imgsOf(m).length - 4 }}</span>
                    </div>
                  </div>
                  <div v-else-if="imgsOf(m).length" class="att one" @click="viewImgs(m)"><ImgThumb :id="imgsOf(m)[0].img" /></div>
                  <div v-for="a in videosOf(m)" :key="'v' + a.file" class="att one vthumb" @click="videoOpen = a"><ImgThumb :id="a.img" /><i class="vplay" /><em>{{ a.dur }}″</em></div>
                  <VoiceBubble v-for="a in voicesOf(m)" :key="a.file" :file="a.file" :dur="a.dur" :transcript="a.text" mine @transcribed="t => { a.text = t; saveMessages(thread.id); }" @more="openActions(m)" />
                  <div v-for="(a, i) in filesOf(m)" :key="'f' + i" class="att" @click="openActions(m)">
                    <div class="file-chip"><Icon name="file" :size="18" />{{ a.name }}</div>
                  </div>
                  <div v-if="m.quote" class="quote mine" @click="jumpTo(m.quote.id, m.quote.text)"><b>{{ nameOfQuote(m.quote) }}</b>{{ m.quote.text }}</div>
                  <ShareCard v-if="m.share" :data-mid="m.id" :share="m.share" @click="openShare(m)" />
                  <div v-if="m.hug" class="bubble hug" @click="openActions(m)"><Icon name="heart" :size="16" />抱了抱 {{ role.name }}</div>
                  <img v-else-if="onlySticker(m.text)" :src="stickerUrl(onlySticker(m.text))" :alt="onlySticker(m.text).name" class="sticker" @click="openActions(m)" />
                  <template v-else-if="m.text"><div v-if="!onlyUrl(m.text)" class="bubble" :data-mid="m.id" @click="openActions(m)">{{ m.text }}</div><LinkCard v-for="u in urlsIn(m.text)" :key="u" :url="u" /></template>
                  <div v-if="reactions.has(m.id)" class="message-reactions">
                    <span v-for="r in reactions.get(m.id).values()" :key="r.id" class="message-reaction"
                      role="img" :aria-label="speakerOf(r.who).name + ' 回应了 ' + r.reaction.emoji">
                      {{ r.reaction.emoji }}<small v-if="isGroup">{{ speakerOf(r.who).name }}</small>
                    </span>
                  </div>
                  <div v-if="vers(m).list.length > 1" class="ver">
                    <button :disabled="vers(m).index === 0" aria-label="上一个版本" @click="switchVersion(m, -1)">‹</button>
                    {{ vers(m).index + 1 }} / {{ vers(m).list.length }}
                    <button :disabled="vers(m).index === vers(m).list.length - 1" aria-label="下一个版本" @click="switchVersion(m, 1)">›</button>
                  </div>
                </template>
                <template v-else>
                  <div v-if="src(m).quote && (!m._src || m._first)" class="quote" @click="jumpTo(src(m).quote.id, src(m).quote.text)"><b>{{ nameOfQuote(src(m).quote) }}</b>{{ src(m).quote.text }}</div>
                  <div v-if="m.thinking && (!m._src || m._first)" class="think" @click="openThink[m.id] = !openThink[m.id]">
                    <Icon name="bulb" :size="14" />
                    {{ m.pending && !splitBubbles(m.text).length ? "思考中…" : "思考过程" }}
                    <span class="arrow">{{ openThink[m.id] ? "▴" : "▾" }}</span>
                  </div>
                  <div v-if="m.thinking && openThink[m.id] && (!m._src || m._first)" class="think-body">{{ m.thinking.trim() }}</div>
                  <div v-if="m.error" class="bubble error" @click="openActions(m)">{{ m.text }}</div>
                  <DailySpecialReceipt v-else-if="m.dailySpecial" :card="m.dailySpecial" compact/>
                  <div v-else-if="m.pending && !splitBubbles(m.text).length" class="bubble typing" @click="openActions(src(m))"><i /><i /><i /></div>
                  <template v-for="(b, i) in splitBubbles(m.text)" v-else :key="i"><HtmlBlock v-if="isCodeBubble(b)" :block="b" :can-save="!src(m).pending" :favorite="isFav(src(m))" @save="saveCard(src(m))" @click="openActions(src(m), b, (m._bubbleStart || 0) + i)" /><img v-else-if="onlySticker(b)" :src="stickerUrl(onlySticker(b))" :alt="onlySticker(b).name" class="sticker" @click="openActions(src(m), b, (m._bubbleStart || 0) + i)" /><VoiceBubble v-else-if="voiceText(b) && ttsReady(speakerOf(src(m).who))" :text="voiceText(b)" :role="speakerOf(src(m).who)" /><div v-else-if="voiceText(b)" class="bubble" :data-bubble-index="i" @click="openActions(src(m), b, (m._bubbleStart || 0) + i)">{{ voiceText(b) }}</div><LinkCard v-else-if="cardOf(b)" v-bind="cardOf(b)" /><template v-else><div v-if="!onlyUrl(b)" class="bubble" :data-bubble-index="i" :data-mid="src(m).id" @click="openActions(src(m), b, (m._bubbleStart || 0) + i)" v-html="withStickers(blockMd(b))" /><LinkCard v-for="u in urlsIn(b)" :key="u" :url="u" /></template>
                    <button v-if="src(m).userReactions?.[(m._bubbleStart || 0) + i]" class="message-reaction my-reaction"
                      aria-label="更改我的回应" @click="openActions(src(m), b, (m._bubbleStart || 0) + i)">{{ src(m).userReactions[(m._bubbleStart || 0) + i] }}</button>
                  </template>
                  <template v-if="!m._src || m._last">
                    <div v-if="src(m).pending && (src(m).paused || src(m).typing) && splitBubbles(m.text).length" class="bubble typing" @click="openActions(src(m))"><i /><i /><i /></div>
                    <div v-if="src(m).incomplete" class="reply-incomplete">
                      <span>回复未完 · {{ src(m).incomplete }}</span>
                      <button v-if="canContinue(src(m))" type="button" :disabled="busy" @click="continueReply(src(m))">接着写</button>
                    </div>
                    <AskCard v-if="src(m).ask && !src(m).pending" :ask="src(m).ask" :disabled="busy" @submit="a => answerAsk(src(m), a)" />
                    <GardenRoomCard v-if="src(m).rooms?.length && !src(m).pending" :rooms="src(m).rooms" :run="src(m).roomRun" :role="speakerOf(src(m).who)" />
                    <div v-if="src(m).drawing" class="bubble drawing">正在画：{{ src(m).drawing.slice(0, 40) }}…</div>
                    <div v-if="imgsOf(src(m)).length" class="att one" @click="viewImgs(src(m))"><ImgThumb :id="imgsOf(src(m))[0].img" /></div>
                    <button v-if="src(m).userReactions?.image" class="message-reaction my-reaction" aria-label="更改我的回应" @click="openActions(src(m), '', 'image')">{{ src(m).userReactions.image }}</button>
                  </template>
                  <div v-if="(!m._src || m._last) && vers(src(m)).list.length > 1" class="ver">
                    <button :disabled="vers(src(m)).index === 0" aria-label="上一个版本" @click="switchVersion(src(m), -1)">‹</button>
                    {{ vers(src(m)).index + 1 }} / {{ vers(src(m)).list.length }}
                    <button :disabled="vers(src(m)).index === vers(src(m)).list.length - 1" aria-label="下一个版本" @click="switchVersion(src(m), 1)">›</button>
                  </div>
                </template>
              </template>
              <div v-if="it.stampRun" class="stamp">{{ [chatStamp(it.stampRun.lastTs), ...it.stampRun.places, tokensOf(it.stampRun)].filter(Boolean).join(' · ') }}</div>
            </div>
          </div>
        </template>
        <div v-if="wakeBusy" class="event wake-busy"><span>{{ role.name }} 刚被叫醒，正在行动（{{ wakeBusy.text.length > 40 ? wakeBusy.text.slice(0, 40) + "…" : wakeBusy.text }}）…做完会出现在这里</span></div>
      </div>
    </main>
    <button v-if="win" class="latest-btn" @click="backToLatest">回到最新 ↓</button>

    <div ref="dock" v-show="!selecting" class="chat-dock">
      <p v-if="memoryStatus" class="memory-status" role="status" aria-live="polite">{{ memoryStatus }}</p>
      <MirrorDraft v-if="draftMessage && privateChatTools" :key="draftMessage.id" :trace="mirrorOf(draftMessage)" :role="role"
        :class="{ 'above-pets': !winterEnabled && (selectedPet || thread.showUserFigure) }" @close="draftMessage = null" />
      <WinterPlayground v-if="winterEnabled" :state="thread?.snowPlay" @state="saveWinterState" @request-throw="requestSnowThrow" @assembled="recordSnowman" @collapsed="recordCollapsedSnowman" @hint="toast" :group="isGroup" :show-user="thread?.showUserFigure === true" :companions="groupCompanions" :work-role="groupWorkRole" :work="petWork" :thread-id="threadId" :ready="!!thread && !openingThread" :busy="busy" :messages="messages" :kind="selectedPet" @active="winterActive=$event" />
      <footer class="composer">
      <UserFigureDock v-if="!winterEnabled && thread?.showUserFigure === true" :key="threadId" :typing="!!draft.trim()" />
        <div v-if="isGroup && thread?.bridgeRoomId" class="bridge-mention"><button :aria-pressed="mentionMusi" @click="mentionMusi=!mentionMusi">{{ mentionMusi ? '✓ @慕斯' : '@慕斯' }}</button></div>
        <p v-if="externalThread(thread) && bridgeState.error" class="bridge-chat-status">{{ bridgeState.error }} · 消息保留，可到慕斯桥接重试</p>
        <p v-else-if="externalThread(thread)" class="bridge-chat-status">{{ bridgeState.presence?.status==='thinking' && (!bridgeState.presence.room_id || bridgeState.presence.room_id===thread?.bridgeRoomId) && bridgeState.presence.until>Date.now() ? '慕斯正在想…' : '消息会留给慕斯，收到后在这里回复' }}</p>
      <GroupPetDock v-if="isGroup && !winterActive && groupCompanions.length" :members="groupCompanions" :work="petWork" :work-role="groupWorkRole"/>
      <PetDock v-else-if="selectedPet && !winterActive" :key="selectedPet" :kind="selectedPet" :role-id="role.id" :work="petWork" />
      <div v-if="attachments.length" class="pending-atts">
        <div v-for="(a, i) in attachments" :key="i" class="patt">
          <ImgThumb v-if="a.kind === 'image'" :id="a.img" class="mini" />
          <span v-else-if="a.kind === 'video'" class="vthumb mini"><ImgThumb :id="a.img" class="mini" /><i class="vplay" /><em>{{ a.dur }}″</em></span>
          <span v-else class="file-chip"><Icon name="file" :size="16" />{{ a.name }}</span>
          <button class="x" @click="removeAttachment(i)"><Icon name="close" :size="14" /></button>
        </div>
      </div>
      <div v-if="quoting" class="quoting"><span><b>引用{{ nameOfQuote(quoting) }}：</b>{{ quoting.text }}</span><button aria-label="不引用了" @click="quoting = null"><Icon name="close" :size="14" /></button></div>
      <div v-if="thread?.codexQueue?.length" class="ctx">有 {{ thread.codexQueue.length }} 条消息等待回复</div>
      <div v-if="recording" class="rec-bar">
        <span class="rec-dot" /> 录音中 {{ Math.floor(recording.secs / 60) }}:{{ String(recording.secs % 60).padStart(2, "0") }}
        <span class="grow" />
        <button class="btn soft small" @click="cancelRec">取消</button>
        <button class="btn small" @click="sendRec">发送</button>
      </div>
      <div v-else class="row">
        <button class="tool" aria-label="添加图片或文件" @click="plusOpen = true"><Icon name="plus" :size="26" /></button>
        <button class="tool" aria-label="发语音" @click="startRec"><Icon name="mic" :size="22" /></button>
        <button v-if="!role.externalAgent" class="tool" aria-label="打开小设备" @click="openDevice(role.id)"><Icon name="phone" :size="21" /></button>
        <textarea ref="inputEl" v-model="draft" :readonly="selecting" :inputmode="selecting ? 'none' : null" rows="1" placeholder="What do you want to share?"
          :enterkeyhint="coarse ? 'enter' : 'send'" @input="autoGrow" @keydown="onKeydown" />
        <div class="sends">
          <button class="send small" :class="{ on: draft.trim() || attachments.length }" :aria-label="busy && (thread?.replyBackend === 'codex' || browserPanel) ? '排队发送' : '分段发送'" @click="send(false)"><Icon name="send" :size="20" /></button>
          <button v-if="busy" class="send reply on" aria-label="停止" @click="stop"><Icon name="stop" :size="20" /></button>
          <button v-else class="send reply" :class="{ on: needReply || draft.trim() || attachments.length }" :aria-label="`让 ${role.name} 回复`" @click="askReply"><Icon name="chat" :size="20" /></button>
        </div>
      </div>
    </footer>
    </div>

    <Sheet :open="snowRecipientOpen" title="把雪球扔给谁？" @close="snowRecipientOpen=false">
      <button v-for="recipient in snowRecipients" :key="recipient.id" class="list-row snow-recipient" :disabled="snowSending" @click="chooseSnowRecipient(recipient)"><Avatar :img="recipient.avatar" :name="recipient.name" :color="recipient.color" :size="32"/>{{recipient.name}}</button>
    </Sheet>
    <!-- 多选：底下换成「取消 / 分享」 -->
    <div v-if="selecting" class="sel-bar">
      <button class="btn soft" @click="cancelSel">取消</button>
      <span class="n">{{ selIds.length ? `已选 ${selIds.length} 条` : "点消息前面的圈来选" }}</span>
      <button class="btn" :disabled="!selIds.length" @click="startShare">分享</button>
    </div>
    <ShareFlow :open="!!shareDraft" :share="shareDraft" :here="isGroup ? 'group' : role.id" @close="shareDraft = null" @done="shareDraft = null; cancelSel()" />

    <!-- ＋ -->
    <Sheet :open="plusOpen" @close="plusOpen = false">
      <div class="grid-actions">
        <button @click="addMedia('image/*')"><span><Icon name="image" :size="26" /></span>图片</button>
        <button @click="addMedia('video/*')"><span><Icon name="image" :size="26" /></span>视频</button>
        <button @click="addFiles"><span><Icon name="file" :size="26" /></span>文件</button>
        <button @click="plusOpen = false; stickerOpen = true"><span><Icon name="smile" :size="26" /></span>表情</button>
      </div>
    </Sheet>

    <!-- 表情包 -->
    <Sheet :open="stickerOpen" title="表情包" @close="stickerOpen = false">
      <div v-if="stickerList.length" class="st-grid">
        <button v-for="s in stickerList" :key="s.id" @click="sendSticker(s)"><img v-if="stickerUrl(s)" :src="stickerUrl(s)" :alt="s.name" /><span>{{ s.name }}</span></button>
      </div>
      <p v-else class="tip">还没有表情包。去「设置 → 表情包」上传几张。</p>
      <button class="btn soft small st-manage" @click="stickerOpen = false; router.push(`/settings/stickers?owner=${isGroup ? 'both' : role.id}`)">管理表情包</button>
    </Sheet>

    <!-- 对话切换 -->
    <Sheet :open="threadsOpen" :title="`和 ${role.name} 的对话`" @close="threadsOpen = false">
      <div class="list-card flat">
        <div v-for="t in threadList" :key="t.id" class="list-row thread" :class="{ cur: t.id === threadId }" @click="switchThread(t.id)">
          <span class="grow">
            {{ t.title }}
            <span class="sub">{{ t.preview || "空对话" }}</span>
          </span>
          <span class="t-time">{{ shortTime(t.updatedAt) }}</span>
          <button class="mini-btn" aria-label="重命名" @click.stop="renameThread(t)"><Icon name="edit" :size="16" /></button>
          <button class="mini-btn" aria-label="删除" @click.stop="removeThread(t)"><Icon name="trash" :size="16" /></button>
        </div>
      </div>
      <button class="btn soft new-btn" @click="newThread"><Icon name="plus" :size="16" /> 新对话</button>
    </Sheet>

    <!-- 上下文 -->
    <UsageSheet :open="ctxOpen" :all="allMessages" :path="messages" :limit="ctxInfo?.limit ?? (codexUsage ? 0 : 200000)" :codex="codexUsage" :shown-count="shownCount" :summary="{ ...sharedSummary, ...summaryProgress(thread) }" @close="ctxOpen = false">
      对话不会「用满」：摘要后面的聊天原文快到 {{ fmtTok(chatTokens()) }} token 的八成，ta就把前面的整理进摘要（记忆卡片里的事ta一直记得）。想让ta记得更细、或者想省一点，往左滑就能改这个数；模型的上限在「设置 → API」里改。
    </UsageSheet>

    <!-- 模型切换 -->
    <Sheet v-if="!isGroup" :open="modelOpen" title="切换模型" @close="modelOpen = false">
      <div class="list-card flat">
        <button class="list-row" :class="{ cur: !thread?.apiId }" @click="pickModel(null)">
          <span class="grow">跟随默认<span class="sub">使用全局默认的 API</span></span>
          <Icon v-if="!thread?.apiId" name="check" :size="18" />
        </button>
      </div>
      <template v-for="g in modelGroups" :key="g.api.id">
        <div class="section-label">{{ g.api.name }}</div>
        <div class="list-card flat">
          <button v-for="m in g.models" :key="m" class="list-row" :class="{ cur: thread?.apiId && isPicked(g.api, m) }" @click="pickModel(g.api, m)">
            <span class="grow">{{ m }}</span>
            <Icon v-if="thread?.apiId && isPicked(g.api, m)" name="check" :size="18" />
          </button>
        </div>
      </template>
      <p v-if="!store.apis.length" class="empty-hint">还没有 API，先去「设置 → API」添加</p>
      <p v-else class="tip">切换后，这个小机的所有窗口和共写一起使用。星标模型会出现在这里</p>
    </Sheet>

    <SideDrawer :open="chatControlsOpen" :title="isGroup ? 'Settings' : 'Chat'" @close="chatControlsOpen = false">
      <nav class="chat-drawer-tabs" aria-label="聊天抽屉内容"><button :aria-pressed="chatPanelTab === 'settings'" @click="chatPanelTab = 'settings'">Chat settings</button><button :aria-pressed="chatPanelTab === 'search'" @click="chatPanelTab = 'search'">Search</button></nav>
      <template v-if="chatPanelTab === 'settings'">
        <button v-if="isGroup" class="chat-group-settings" @click="chatControlsOpen = false; groupSetOpen = true">Group settings <Icon name="right" :size="14" /></button>
        <div v-if="isGroup" class="list-card flat">
          <button class="list-row" @click="chatControlsOpen = false; openSummary()">
            <Icon name="book" :size="20" /><span class="grow">群聊摘要</span><Icon name="right" :size="16" />
          </button>
          <button class="list-row" @click="chatControlsOpen = false; stickerOpen = true">
            <Icon name="smile" :size="20" /><span class="grow">表情包</span><Icon name="right" :size="16" />
          </button>
        </div>
        <HomeShell v-else compact controls-only :pet-work="petWork" :pet-working="busy" :role="role" :thread="thread" @threads="chatControlsOpen = false; threadsOpen = true" @summary="chatControlsOpen = false; openSummary()" />
        <ChatAppearance v-if="thread && (isGroup || role.externalAgent)" :backgrounds="backgrounds" :background="thread.bg" :bubbles="appearanceBubbles" :colors="bubblePalette" :removable="customColors"
          @background="selectBg" @add-background="changeBg" @remove-background="removeBg" @color="setAppearanceColor" @custom="saveBubbleColor" @remove-color="removeBubbleColor" />
        <label v-if="thread" class="user-figure-toggle"><input v-model="thread.showUserFigure" type="checkbox" />显示我的形象</label>
      </template>
      <SearchPanel v-else embedded :open="chatControlsOpen" :role-id="role.id" :thread-id="isGroup ? threadId : undefined" @close="chatPanelTab = 'settings'" @go="goFound" />
      <template v-if="isGroup" #footer>
        <button class="delete-group" :disabled="deletingGroup || !thread" @click="removeThread(thread)">
          <Icon name="trash" :size="18" />{{ deletingGroup ? "正在删除…" : "删除群聊" }}
        </button>
      </template>
    </SideDrawer>

    <!-- 群设置：群名、群头像、背景、摘要记忆 -->
    <Sheet v-if="isGroup" :open="groupSetOpen" title="群设置" @close="groupSetOpen = false">
      <div class="g-set">
        <button class="g-ava-pick" aria-label="换群头像" @click="changeGroupAvatar"><GroupAvatar :group="activeGroup" :size="76" /></button>
        <div class="g-btns">
          <button class="btn soft small" @click="changeGroupAvatar">换群头像</button>
          <button v-if="activeGroup.avatar" class="btn soft small" @click="clearGroupAvatar">使用成员头像</button>
        </div>
        <label class="g-name"><span>群名</span><input v-model="activeGroup.name" class="input" maxlength="20" placeholder="栖所小屋" @blur="activeGroup.name = activeGroup.name.trim() || '栖所小屋'" /></label>
      </div>
      <div class="list-card flat">
        <button class="list-row" @click="groupSetOpen = false; openSummary()">
          <Icon name="book" :size="20" />
          <span class="grow">群聊摘要<span class="sub">{{ thread?.summary?.text ? `已整理 ${thread.summary.count} 条` : "还没有，聊久了会自己整理" }}</span></span>
          <Icon name="right" :size="16" />
        </button>
      </div>
      <fieldset class="group-members-editor"><legend>群成员</legend><label v-for="member in store.roles" :key="member.id"><input v-model="groupMemberDraft" type="checkbox" :value="member.id" :aria-label="'群成员：'+member.name"/><Avatar :img="member.avatar" :name="member.name" :color="member.color" :size="28"/>{{member.name}}</label><button class="btn soft small" :disabled="!groupMemberDraft.length||busy||!!groupRuns[threadId]" @click="saveGroupMembers">保存群成员</button></fieldset>
      <p class="tip">进群时，每个人都会先看到群摘要和最近 {{ GROUP_TAIL }} 句；群里说的话会按时间记进你们各自主聊天的记录，标「群聊」。</p>
    </Sheet>

    <!-- 摘要记忆：这个对话前面的聊天整理成的，自动追加，定期合并 -->
    <Sheet :open="!!sumEdit" :title="isGroup ? '群聊摘要' : '摘要记忆'" @close="sumEdit = null">
      <template v-if="sumEdit">
        <SummaryInfo :thread="thread" />
        <BigTextarea v-model="sumEdit.text" rows="10" :title="isGroup ? '群聊摘要' : '摘要记忆'" placeholder="还没有摘要：点下面「现在整理」，或者聊久了会自己整理" />
        <p v-if="isGroup" class="sum-tip">只整理本群聊记录，保存后供本群成员回复时参考。</p>
        <p v-else class="sum-tip">小机会从聊天中挑出值得长期记住的事，放进记忆页「待确认」。</p>
        <div class="edit-actions">
          <button class="btn soft" :disabled="sumBusy" @click="compressNow">{{ sumBusy ? "在整理……" : "现在整理" }}</button>
          <button class="btn" :disabled="sumBusy" @click="saveSummary">保存</button>
        </div>
        <SumVersions :owner="sumOwner" @restored="openSummary" />
      </template>
    </Sheet>

    <!-- 消息操作：手指旁边一列小选项 -->
    <Teleport to="body">
      <div v-if="actionMsg" class="ctx-mask" @click="actionMsg = null" @contextmenu.prevent>
        <div class="ctx-menu" :style="menuPos" style="overflow-y:auto" @click.stop>
          <div v-if="canReact(actionMsg)" class="emoji-list" role="group" aria-label="表情回应">
            <button v-for="icon in emojiList" :key="icon" :aria-label="'回应 ' + icon" :aria-pressed="selectedEmoji === icon" @click="reactToReply(icon)">{{ icon }}</button>
            <button :aria-label="expandedEmoji ? '收起表情' : '更多表情'" :aria-expanded="expandedEmoji" @click="expandedEmoji = !expandedEmoji"><Icon :name="expandedEmoji ? 'chevronDown' : 'plus'" :size="18" /></button>
          </div>
          <button v-if="actionTrace?.lines?.length" @click="showDraft(actionMsg)"><Icon name="edit" :size="17" />查看草稿</button>
          <button v-if="!actionMsg.error && !actionMsg.share" @click="copyMsg"><Icon name="copy" :size="17" />复制</button>
          <button v-if="!actionMsg.error && !actionMsg.share" @click="quoteMsg"><Icon name="chat" :size="17" />引用</button>
          <button v-if="canSaveLetter(actionMsg)" @click="saveLetter"><Icon name="mail" :size="17" />存入信箱</button>
          <button @click="enterSelect(actionMsg)"><Icon name="check" :size="17" />多选</button>
          <button v-if="actionMsg.from === 'ai' && !actionMsg.error && ttsReady(speakerOf(actionMsg.who))" @click="readAloud"><Icon name="volume" :size="17" />朗读</button>
          <button v-if="!actionMsg.error && !actionMsg.share" @click="favMsg"><Icon name="star" :size="17" />{{ isFav(actionMsg) ? "取消收藏" : "收藏" }}</button>
          <button v-if="!bridgeThread(thread) && !actionMsg.error && !actionMsg.share" @click="startEdit"><Icon name="edit" :size="17" />修改</button>
          <button v-if="!bridgeThread(thread) && actionMsg.from === 'ai'" :disabled="busy" @click="regen"><Icon name="refresh" :size="17" />重新生成</button>
          <button v-if="!bridgeThread(thread)" class="danger" @click="removeMsg"><Icon name="trash" :size="17" />{{ vers(actionMsg).list.length > 1 ? "删除这个版本" : "删除" }}</button>
          <button v-if="!bridgeThread(thread) && vers(actionMsg).list.length > 1" class="danger" @click="removeAll"><Icon name="trash" :size="17" />删除全部 {{ vers(actionMsg).list.length }} 个</button>
        </div>
      </div>
    </Teleport>

    <!-- 一组图片 -->
    <VideoViewer :open="!!videoOpen" :file="videoOpen?.file" :mime="videoOpen?.mime" @close="videoOpen = null" />
    <ImageViewer :open="!!gallery" :images="gallery ? imgsOf(gallery.m).map(a => a.img) : []" :start="gallery?.start || 0"
      @close="gallery = null" @more="openActions(gallery.m, '', 'image'); gallery = null" />

    <!-- 修改 -->
    <Sheet :open="!!editing" title="修改消息" @close="editing = null">
      <template v-if="editing">
        <BigTextarea v-model="editing.text" rows="7" title="修改消息" />
        <div class="edit-actions">
          <button class="btn soft" @click="saveEdit(false)">仅保存</button>
          <button v-if="editing.msg.from === 'user'" class="btn" :disabled="busy" @click="saveEdit(true)">保存并重新回答</button>
        </div>
      </template>
    </Sheet>
  </div>
</template>

<style scoped>
.share-card { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
.group { position: relative; }
.group.selecting { padding-left: 34px; }
.sel-box { position: absolute; left: 4px; top: 12px; width: 22px; height: 22px; box-sizing: border-box; border-radius: 50%; border: 1.6px solid var(--text-3); background: var(--card); display: grid; place-items: center; color: var(--shell-ink); }
.sel-box.on { background: var(--shell-peach); border-color: var(--shell-orange); }
.sel-hit { position: absolute; inset: 0; z-index: 3; cursor: pointer; }
.group.picked .col { opacity: 1; }
.group.selecting:not(.picked) .col { opacity: .62; }
.sel-bar {
  position: absolute; left: 0; right: 0; bottom: var(--dock-bottom); z-index: 6;
  width: calc(100% - 28px); max-width: 800px; margin: 0 auto; box-sizing: border-box;
  display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  background: var(--card); border: 1px solid var(--shell-line);
  border-radius: 20px; box-shadow: var(--shadow); font: 400 13px/1.4 var(--shell-font);
}
.sel-bar .btn { min-height: 34px; padding: 5px 13px; font: inherit; border: 0; background: var(--shell-peach); color: var(--shell-ink); }
.sel-bar .btn.soft { background: var(--shell-pink); }
.sel-bar .n { flex: 1; text-align: center; font-size: .85rem; color: var(--text-2); }
.poke-target { touch-action: manipulation; user-select: none; cursor: pointer; }
.poked { animation: poke-wiggle .4s ease-out; }
@keyframes poke-wiggle { 25% { transform: rotate(-7deg) scale(1.04); } 60% { transform: rotate(5deg); } 85% { transform: rotate(-2deg); } }
@media (prefers-reduced-motion: reduce) { .poked { animation: none; } }
.event { overflow-wrap: anywhere; }

.chat {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  height: 100dvh;
}
.bg {
  position: absolute;
  inset: 0;
  bottom: auto;
  height: max(100%, 100lvh); /* 背景铺在外层到屏幕最底：iPhone 主屏幕打开时整页会短一截，别把底下露出来 */
  z-index: -1;
  background: var(--bg);
  background-size: cover;
  background-position: center;
}
.has-bg .bg { box-shadow: inset 0 0 0 100vmax rgba(10, 12, 18, var(--img-dim)); } /* 深色模式：背景图压暗一层 */

/* 顶部 */
.top {
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: calc(var(--safe-top) + 10px) 16px 10px;
}
.who { flex: 1; text-align: center; min-width: 0; }
.name { font-size: 1.13rem; font-weight: 700; letter-spacing: 1px; }
.top-actions { display: contents; }
.user-figure-toggle { display: flex; align-items: center; gap: 10px; margin-top: 16px; font-size: .86rem; }
.user-figure-toggle input { width: 18px; height: 18px; accent-color: var(--ink); }
.delete-group { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 44px; padding: 10px; border: 1px solid var(--danger); border-radius: 12px; background: none; color: var(--danger); font: inherit; }
.delete-group:disabled { opacity: .5; }
.top.grp { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 8px; }
.top.grp > .icon-btn { justify-self: start; }
.top.grp .who { position: static; transform: none; width: auto; text-align: center; }
.top.grp .top-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.top.grp .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who-name { font-size: .72rem; color: var(--text-2); padding: 0 6px; margin-bottom: -2px; }
.g-set { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 4px 0 14px; }
.g-ava-pick { border: 0; background: none; padding: 0; }
.g-btns { display: flex; gap: 8px; }
.g-name { width: 100%; display: flex; flex-direction: column; gap: 6px; font-size: .85rem; color: var(--text-2); }
.sig { font-size: 0.833rem; color: var(--text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* 消息区：输入框浮在上面，底下留出它的高度，最后一条能滑到它上方 */
.scroll { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; width: 0; height: 0; }
.inner { max-width: 760px; margin: 0 auto; padding: 12px 14px calc(var(--dock, 120px) + var(--safe-bottom) + 22px); display: flex; flex-direction: column; gap: 18px; }

.latest-btn { position: absolute; right: 16px; bottom: calc(var(--dock, 120px) + var(--dock-bottom) + 10px); z-index: 4; border: 0; border-radius: 999px; padding: 8px 14px; background: rgba(var(--glass-rgb), .95); color: var(--text); font-size: .8rem; box-shadow: var(--shadow); }
.more-hint { display: block; margin: 4px auto 8px; border: 0; background: none; font-size: .72rem; color: var(--text-3); }
.hello { text-align: center; color: var(--text-2); margin-top: 18vh; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.hello p { margin: 8px 0 0; }
.warn { color: var(--danger); font-size: 0.867rem; }

.event { text-align: center; }
.event span.link { cursor: pointer; }
.memory-status { margin: 0; padding: 5px 12px; text-align: center; font-size: .75rem; color: var(--text-3); }
.wake-busy span { animation: breathe 1.6s ease-in-out infinite; }
@keyframes breathe { 50% { opacity: .55; } }
.ver { display: inline-flex; align-items: center; gap: 2px; font-size: 0.8rem; color: var(--text-2); background: rgba(var(--glass-rgb), .85); border-radius: 999px; padding: 0 2px; box-shadow: 0 1px 3px rgba(40, 40, 60, .08); }
.ver button { border: 0; background: none; color: var(--ink); font-size: 1.4rem; font-weight: 600; line-height: 1; min-width: 44px; height: 38px; padding: 0 0 3px; }
.ver button:disabled { opacity: .2; }
.cal-btn { display: block; margin: 4px auto 0; border: 0; background: var(--ink); color: var(--on-ink); border-radius: 999px; padding: 3px 12px; font-size: 0.73rem; }
.detail { text-align: left; white-space: pre-wrap; word-break: break-all; font-size: 0.72rem; line-height: 1.6; color: var(--text-2); background: rgba(var(--glass-rgb), .85); border-radius: 12px; padding: 8px 10px; margin: 6px auto 0; max-width: 92%; max-height: 40vh; overflow-y: auto; font-family: ui-monospace, Menlo, monospace; }
.sources { display: flex; flex-direction: column; gap: 4px; align-items: center; margin-top: 6px; }
.sources a { font-size: 0.75rem; color: var(--accent); background: rgba(var(--glass-rgb), .8); padding: 2px 10px; border-radius: 999px; max-width: 90%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
.think {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  font-size: 0.73rem;
  color: var(--text-2);
  background: rgba(var(--glass-rgb), .78);
  padding: 3px 10px;
  border-radius: 999px;
  cursor: pointer;
}
.think .arrow { font-size: 0.7rem; }
.think-body {
  max-width: 100%;
  font-size: 0.78rem;
  line-height: 1.7;
  color: var(--text-2);
  background: rgba(var(--glass-rgb), .72);
  border-left: 3px solid var(--line);
  border-radius: 6px 14px 14px 6px;
  padding: 8px 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 45vh;
  overflow-y: auto;
}
.ctx { white-space: nowrap; display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; padding: 2px 4px; font-size: 0.7rem; color: var(--text-2); }
.bar { display: inline-block; width: 44px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.bar b { display: block; height: 100%; background: #9cc5a1; border-radius: 2px; }
.ctx.mid .bar b, .bar.mid b { background: #f0c36a; }
.ctx.high .bar b, .bar.high b { background: var(--danger); }
.ctx.high { color: var(--danger); }
.expand-btn { margin-left: auto; border: 0; background: var(--bg); color: var(--text-2); border-radius: 999px; padding: 2px 10px; font-size: 0.75rem; display: inline-flex; align-items: center; gap: 3px; }
/* 细细的一条；换行后每一行各自是一条两端圆角的细条 */
.event { padding: 0 6%; line-height: 2.1; overflow-wrap: anywhere; min-width: 0; }
.event span {
  font-size: 0.73rem;
  color: var(--text-2);
  background: rgba(var(--glass-rgb), .75);
  padding: 2px 10px;
  border-radius: 999px;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}

.group { display: flex; gap: 10px; align-items: flex-start; }
.group.mine { flex-direction: row-reverse; }
.ava { flex: none; padding-top: 2px; }
.col { display: flex; flex-direction: column; gap: 6px; min-width: 0; max-width: min(78%, 560px); }
.mine .col { align-items: flex-end; }
.ctx-menu .emoji-list { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); padding:7px 6px; border-bottom:1px solid var(--line); }
.ctx-menu .emoji-list button { justify-content:center; font-size:22px; padding:0; height:42px; border:0; border-radius:12px; }
.ctx-menu .emoji-list button[aria-pressed="true"], .ctx-menu .emoji-list button:active { background:var(--bg-deep); box-shadow:inset 0 0 0 1px var(--accent); }
.my-reaction { margin:-9px 0 0 6px; position:relative; }
.message-reactions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:4px; margin:-9px 5px 0 0; position:relative; }
.message-reaction { display:inline-flex; align-items:center; gap:4px; padding:3px 7px; border:1px solid var(--line); border-radius:999px; background:var(--card); box-shadow:var(--shadow-soft); font-size:1rem; line-height:1.2; }
.message-reaction small { color:var(--text-2); font-size:.72rem; overflow-wrap:anywhere; }
.theirs .col { align-items: flex-start; }

.bubble {
  border-radius: 16px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.65;
  font-size: 1rem;
  cursor: pointer;
}
@media (pointer: coarse) {
  .group, .group * { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
}
.theirs .bubble { background: var(--their); color: var(--their-text); border-bottom-left-radius: 3px; }
.mine .bubble { background: var(--mine, var(--card)); color: var(--mine-text, inherit); border-bottom-right-radius: 3px; filter: drop-shadow(0 1px 1.5px rgba(40, 40, 60, .08)); }
/* 小尖角：贴着气泡底边往外伸出一个尖，内侧一道弧（颜色跟着气泡走） */
.bubble { position: relative; }
/* ta回复里的标题、表格、列表、引用（Markdown） */
.bubble :deep(.md-h) { font-weight: 700; margin: 2px 0 4px; }
.bubble :deep(.md-h1) { font-size: 1.12em; }
.bubble :deep(.md-h2) { font-size: 1.05em; }
.bubble :deep(.md-h3) { font-size: 1em; }
.bubble :deep(.md-list) { margin: 2px 0; padding-left: 1.3em; white-space: normal; }
.bubble :deep(.md-list li) { margin: 2px 0; white-space: pre-wrap; }
.bubble :deep(.md-quote) { margin: 4px 0; padding: 2px 0 2px 10px; border-left: 3px solid var(--line); color: var(--text-2); white-space: normal; }
.bubble :deep(.md-hr) { border: 0; border-top: 1px solid var(--line); margin: 8px 0; }
.bubble :deep(.md-tbl) { overflow-x: auto; margin: 4px 0; white-space: normal; }
.bubble :deep(table) { border-collapse: collapse; font-size: .9em; min-width: 100%; }
.bubble :deep(th), .bubble :deep(td) { border: 1px solid var(--line); padding: 4px 8px; text-align: left; vertical-align: top; }
.bubble :deep(th) { background: rgba(var(--tint-rgb), .04); font-weight: 600; }
/* 引用：消息上面一小条灰的；输入框上面显示正在引用哪句 */
.quote { max-width: calc(100% - 8px); align-self: flex-start; margin: 0 4px -2px; padding: 5px 10px; border-left: 3px solid var(--line); border-radius: 4px 10px 10px 4px; background: rgba(var(--tint-rgb), .04); font-size: .76rem; line-height: 1.5; color: var(--text-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
.quote.mine { align-self: flex-end; }
.quote b { font-weight: 600; margin-right: 6px; color: var(--text-2); }
.quoting { display: flex; align-items: center; gap: 8px; margin: 0 4px 6px; padding: 6px 10px; border-radius: 12px; background: var(--bg); font-size: .78rem; color: var(--text-2); }
.quoting span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.quoting button { border: 0; background: none; color: var(--text-3); padding: 2px; display: grid; place-items: center; }
.col :is(.bubble, .sticker, .att, .img-grid) { touch-action: pan-y pinch-zoom; }
.flash { animation: qflash 1.6s ease; }
@keyframes qflash { 0%, 60% { box-shadow: 0 0 0 3px rgba(106, 167, 224, .45); } 100% { box-shadow: none; } }
.bubble::after {
  content: ""; position: absolute; bottom: 0; width: 24px; height: 17px; background: inherit; pointer-events: none;
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 17'%3E%3Cpath d='M24 0L24 17L0 17C8.5 15.2 13 10 14.2 0Z'/%3E%3C/svg%3E") no-repeat 0 0 / 100% 100%;
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 17'%3E%3Cpath d='M24 0L24 17L0 17C8.5 15.2 13 10 14.2 0Z'/%3E%3C/svg%3E") no-repeat 0 0 / 100% 100%;
}
.theirs .bubble::after { left: -11px; }
.mine .bubble::after { right: -11px; transform: scaleX(-1); }
.reply-incomplete { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; color: var(--danger); font-size: 0.85rem; }
.reply-incomplete button { background: var(--card); color: var(--ink); padding: 0.35em 0.7em; border-radius: 0.6em; }
.theirs .bubble.error { background: color-mix(in srgb, #fdecee var(--pastel), var(--card)); color: var(--danger); font-size: 0.9rem; }

.typing { display: flex; gap: 5px; padding: 15px 16px; }
.typing i { width: 7px; height: 7px; border-radius: 50%; background: var(--text-3); animation: hop 1.2s infinite; }
.typing i:nth-child(2) { animation-delay: .15s; }
.typing i:nth-child(3) { animation-delay: .3s; }
@keyframes hop { 0%, 60%, 100% { transform: none; opacity: .5; } 30% { transform: translateY(-4px); opacity: 1; } }

.stamp { font-size: 0.7rem; color: var(--text-2); padding: 0 6px; }
.att { cursor: pointer; }
.mood { display: inline-block; vertical-align: -3px; margin-left: 6px; }
.img-grid { display: grid; grid-template-columns: repeat(2, 84px); gap: 4px; border-radius: 16px; overflow: hidden; cursor: pointer; }
.img-grid.n2 { grid-template-columns: repeat(2, 96px); }
.img-grid .cell { position: relative; width: 100%; aspect-ratio: 1; overflow: hidden; background: var(--bg-deep); }
.img-grid .cell :deep(.thumb) { width: 100%; height: 100%; border-radius: 0; box-shadow: none; pointer-events: none; }
.img-grid .cell :deep(img) { width: 100%; height: 100%; object-fit: cover; }
.img-grid .more { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, .38); color: #fff; font-weight: 700; font-size: 1.1rem; }
.att.one :deep(.thumb) { pointer-events: none; } /* 点图片打开看图，不是在新窗口打开 */
.img-grid .cell { cursor: pointer; }
.sends { flex: none; display: flex; gap: 4px; align-items: flex-end; padding-bottom: 2px; }
.send.small { width: 34px; height: 34px; }
.send.reply { width: 40px; height: 40px; }
.send.small.on { background: #9aa0ad; }
.send.reply.on { background: var(--ink); }
.file-chip { display: inline-flex; align-items: center; gap: 6px; background: var(--card); border-radius: 12px; padding: 8px 12px; font-size: 0.867rem; color: var(--text-2); box-shadow: var(--shadow-soft); max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* 输入面板 */
/* 悬空的一张卡片（和共写一样）：聊天从它后面滑过去，不被切开 */
.chat-dock{position:absolute;left:0;right:0;bottom:var(--dock-bottom);z-index:5;width:calc(100% - 28px);max-width:800px;margin:0 auto;}
.chat-dock :deep(.winter-playground){margin:0 10px;z-index:2;background:none;}
.chat-dock .composer{position:relative;left:auto;right:auto;bottom:auto;width:100%;max-width:none;margin:0;}
.composer {
  position: absolute; left: 0; right: 0; bottom: var(--dock-bottom); z-index: 5;
  width: calc(100% - 28px); max-width: 800px; margin: 0 auto; box-sizing: border-box;
  background: rgba(var(--glass-rgb), .97); -webkit-backdrop-filter: blur(18px); backdrop-filter: blur(18px);
  border-radius: 28px; box-shadow: 0 8px 30px rgba(40, 40, 60, .12);
  padding: 8px 10px 8px;
}
.row { display: flex; align-items: flex-end; gap: 4px; max-width: 760px; margin: 0 auto; }
.tool { flex: none; width: 32px; height: 40px; border: 0; background: none; color: var(--text-3); display: grid; place-items: center; }
.tool:active { color: var(--ink); }
textarea {
  flex: 1;
  border: 0;
  outline: none;
  resize: none;
  background: none;
  padding: 10px 6px;
  line-height: 1.5;
  max-height: 140px;
  color: var(--text);
}
textarea::placeholder { color: var(--text-3); font-weight: 400; font-size: 0.93rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.send {
  flex: none;
  width: 38px; height: 38px;
  border-radius: 50%;
  border: 0;
  display: grid; place-items: center;
  background: var(--bg-deep);
  color: #ffffff;
  transition: background .2s;
}
.send.on { background: var(--ink); }

.pending-atts { display: flex; gap: 8px; overflow-x: auto; max-width: 760px; margin: 0 auto 10px; padding: 2px; }
.vthumb { position: relative; display: inline-block; }
.vthumb :deep(.thumb) { pointer-events: none; }
.vplay { position: absolute; left: 50%; top: 50%; width: 34px; height: 34px; margin: -17px 0 0 -17px; border-radius: 50%; background: rgba(0, 0, 0, 0.45); }
.vplay::after { content: ""; position: absolute; left: 13px; top: 9px; border: 8px solid transparent; border-left: 13px solid #fff; border-right: 0; }
.vthumb em { position: absolute; right: 6px; bottom: 5px; font-style: normal; font-size: 11px; color: #fff; background: rgba(0, 0, 0, 0.5); border-radius: 8px; padding: 0 6px; }
.vthumb.mini .vplay { width: 24px; height: 24px; margin: -12px 0 0 -12px; }
.vthumb.mini .vplay::after { left: 9px; top: 6px; border-width: 6px; border-left-width: 9px; }
.patt { position: relative; flex: none; }
.patt :deep(.thumb) { width: 64px; height: 64px; }
.patt :deep(.thumb img) { width: 64px; height: 64px; object-fit: cover; }
.patt .x { position: absolute; top: -6px; right: -6px; width: 22px; height: 22px; border-radius: 50%; border: 0; background: var(--ink); color: var(--on-ink); display: grid; place-items: center; padding: 0; }

/* 弹出面板 */
.note-imgs { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 6px auto 0; max-width: 92%; }
.note-imgs { flex-wrap: nowrap; overflow-x: auto; justify-content: flex-start; padding: 2px; }
.note-imgs :deep(.thumb) { flex: none; width: auto; height: 120px; max-width: 70vw; border-radius: 10px; }
.note-imgs :deep(.thumb img) { height: 100%; width: auto; }
.rec-bar { display: flex; align-items: center; gap: 8px; max-width: 760px; margin: 0 auto; padding: 6px 4px; font-size: 0.93rem; font-variant-numeric: tabular-nums; }
.rec-bar .grow { flex: 1; }
.rec-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--danger); animation: breathe 1.2s ease-in-out infinite; }
.bubble.drawing { color: var(--text-2); font-size: 0.85rem; animation: breathe 1.6s ease-in-out infinite; }
.sticker { display: block; max-width: 140px; max-height: 140px; object-fit: contain; border-radius: 10px; cursor: pointer; }
.st-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; max-height: 50vh; overflow-y: auto; }
.st-grid button { border: 0; background: var(--bg); border-radius: 14px; padding: 8px 4px 6px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.st-grid img { width: 56px; height: 56px; object-fit: contain; }
.st-grid span { font-size: 0.72rem; color: var(--text-2); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-manage { display: block; margin: 12px auto 0; }
.grid-actions { display: flex; flex-wrap: wrap; justify-content: space-around; gap: 12px 4px; padding: 6px 0 4px; }
.grid-actions button { display: flex; flex-direction: column; align-items: center; gap: 6px; border: 0; background: none; font-size: 0.867rem; color: var(--text-2); }
.grid-actions button:disabled { opacity: .4; }
.bubble.hug { display: inline-flex; align-items: center; gap: 6px; background: color-mix(in srgb, #fbe7ee var(--pastel), var(--card)) !important; color: #b4587a; }
.grid-actions span { display: grid; place-items: center; width: 58px; height: 58px; border-radius: 20px; background: var(--bg-deep); color: var(--ink); }

.list-card.flat { box-shadow: none; border: 1px solid var(--line); }
.thread { cursor: pointer; }
.thread.cur { background: var(--card-2); }
.thread.cur .grow { font-weight: 600; }
.thread.cur .sub { font-weight: 400; }
.t-time { font-size: 0.8rem; color: var(--text-3); }
.mini-btn { border: 0; background: none; color: var(--text-3); width: 30px; height: 30px; display: grid; place-items: center; padding: 0; }
.new-btn { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; margin-top: 10px; }
.pill-row { max-width: 760px; margin: 0 auto; padding: 2px 8px 0; display: flex; align-items: center; gap: 8px; }
.model-pill {
  border: 0; border-radius: 999px; padding: 2px 10px;
  background: var(--blue); color: var(--accent); font-size: 0.75rem;
  max-width: 70%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.list-row.cur { background: var(--card-2); font-weight: 600; }
.list-row.cur .sub, .t-time { font-weight: 400; }
.tip { font-size: 0.8rem; color: var(--text-3); text-align: center; margin: 14px 0 0; }
.edit-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px; }
.sum-meta { margin: 0 0 10px; font-size: .78rem; color: var(--text-3); }
.sum-tip { margin: 10px 2px 0; font-size: .74rem; line-height: 1.7; color: var(--text-3); }
</style>

<style scoped>
.group-members-editor{border:1px solid var(--line);border-radius:14px;padding:12px;margin:12px 0}.group-members-editor label{display:flex;align-items:center;gap:9px;padding:8px 0}.group-members-editor legend{font-size:.9rem;color:var(--text-2)}
.snow-recipient{display:flex;align-items:center;gap:10px}
</style>

<style scoped>.bridge-mention{margin-bottom:8px}.bridge-mention button{border:1px solid var(--line);border-radius:14px;padding:4px 10px;background:var(--card);color:var(--text-3);font:11px var(--font)}.bridge-mention button[aria-pressed="true"]{background:var(--accent);color:var(--card)}.bridge-chat-status{font-size:10px;color:var(--text-3);line-height:1.7;margin:0 0 8px}</style>
