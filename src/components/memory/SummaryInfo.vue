<script setup>
import { MERGE_ROUNDS, MERGE_TOKENS } from "../../lib/summaryBatches.js";
import { chatSummary, summaryProgress } from "../../lib/chatSummary.js";
// 摘要记忆现在是什么情况：整理了多少条、上一次是怎么整理的、下一次什么时候
import { ref, computed, watchEffect } from "vue";
import { store, loadMessages } from "../../store/index.js";
import { autoAt, SUM_WHY, pathOf } from "../../lib/chat.js";
import { sumTokens, chatTokens, fmtTok } from "../../lib/budget.js";

const props = defineProps({ thread: Object });
const s = computed(() => chatSummary(props.thread));
const limit = computed(() => (void store.settings.historyTokens, chatTokens()));
// 这个对话一共多少条（这一条线上的）、整理进摘要的占多少
const recentCards = computed(() => props.thread?.group ? [] : store.memories
  .filter(m => m.roleId === props.thread?.roleId && m.source?.label === "聊天摘要" && m.status !== "deleted")
  .sort((a, b) => b.createdAt - a.createdAt).slice(0, 5));
const counts = ref(null);
watchEffect(async () => {
  const t = props.thread, upTo = summaryProgress(t)?.upTo;
  if (!t?.id) return (counts.value = null);
  const real = pathOf(t, await loadMessages(t.id)).filter(m => m.from !== "event" && !m.pending && !m.error);
  const i = upTo ? real.findIndex(m => m.id === upTo) : -1;
  counts.value = { total: real.length, done: i + 1, rest: real.length - i - 1, restTok: sumTokens(real.slice(i + 1)) };
});
const when = ts => new Date(ts).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
</script>

<template>
  <div class="si">
    <p v-if="counts" class="cnt">这个对话一共 <b>{{ counts.total }}</b> 条；整理进摘要 <b>{{ counts.done }}</b> 条{{ counts.total ? `（${Math.round((counts.done / counts.total) * 100)}%）` : "" }}；摘要后面还有 <b>{{ counts.rest }}</b> 条，约 <b>{{ fmtTok(counts.restTok) }}</b> token。</p>
    <template v-if="s?.text">
      <p>{{ thread.group ? "本群" : "这个小机的所有窗口合计" }}已整理 <b>{{ s.count || 0 }}</b> 条聊天{{ s.from ? `（含从「${s.from}」带过来的）` : "" }}。</p>
      <p v-if="s.at">上一次：{{ when(s.at) }}，{{ s.edited && !s.why ? "你改过" : SUM_WHY[s.why] || "自动整理的" }}{{ s.last ? `，整理进去 ${s.last} 条` : "" }}{{ s.model ? `，用 ${s.model}` : "" }}{{ s.restoredAt ? "（退回来的版本）" : "" }}。</p>
    </template>
    <p v-else>还没有摘要。</p>
    <p v-if="thread.group" class="rule">群聊单独整理，保留最近的对话。</p>
    <template v-else>
      <p class="rule">未整理原文达到 {{ fmtTok(autoAt()) }} token，或上下文达到模型上限的七成，回复后由小机自己整理。通常保留最近约 {{ fmtTok(limit / 2) }} token。每次先追加一小段，累计 {{ MERGE_ROUNDS }} 次或新增约 {{ fmtTok(MERGE_TOKENS) }} token 后合并去重。点「现在整理」直接合并全文，旧版保留在历史里。</p>
      <p>待合并 · 已追加 <b>{{ s?.appendRounds || 0 }} / {{ MERGE_ROUNDS }}</b> 次，新增约 <b>{{ fmtTok(s?.appendTokens || 0) }}</b> token</p>
      <details class="cards">
        <summary>最近从聊天摘要提取的卡片（{{ recentCards.length }}）</summary>
        <p v-if="!recentCards.length">整理时有值得长期记住的事，会放进记忆页「待确认」。</p>
        <p v-for="m in recentCards" :key="m.id">{{ when(m.createdAt || m.ts) }} · {{ m.title }} · {{ m.status === 'pending' ? '待确认' : '已处理' }}</p>
      </details>
    </template>
  </div>
</template>

<style scoped>
.si { font-size: .76rem; line-height: 1.7; color: var(--text-2); margin: 0 2px 10px; }
.si p { margin: 0 0 2px; }
.cards { margin-top: 8px; overflow-wrap: anywhere; }
.cards summary { cursor: pointer; color: var(--text); }
.si b { color: var(--text); }
.rule { color: var(--text-3); margin-top: 4px !important; }
</style>
