import { reactive } from 'vue';
import { store, MAIN, roleById, latestThreadOf, loadMessages, recordUsage } from '../store/index.js';
import { todayYmd } from './dates.js';
import { ensureMeanwhile, moodOf, moodByKey, postsOn, planItemsOn } from './meanwhile.js';
import { relayCall } from './search.js';
import { normalizeSpecial, parseSpecial, specialDueDate, specialLocalParts, SPECIAL_BRIEF } from './dailySpecialCore.mjs';

export const specialStatus = reactive({ busy: false, error: '', errorDate: '', latest: 0, remote: false, remoteConfig: null, remoteState: null });
export const specialRelayReady = () => !!(store.tools.relay?.url && store.tools.relay?.token);
export function specialSettings() {
  return store.settings.dailySpecial ??= { enabled: false, roleId: MAIN, time: '23:59', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai', since: 0 };
}
export const specials = () => (ensureMeanwhile().specials ??= []);
export const specialOn = date => specials().find(x => x.id === date) || null;
export function saveSpecial(record) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record?.date || '') || !record.roleId) throw new Error('小单日期或作者不完整');
  const spec = normalizeSpecial(record.spec), list = specials(), old = specialOn(record.date);
  if (old) return old;
  const card = { id: record.date, date: record.date, roleId: record.roleId, roleName: String(record.roleName || '').slice(0, 50), ts: Number(record.ts) || Date.now(), spec, source: record.source || 'local' };
  list.push(card);
  if (record.source === 'relay' && record.usage && record.apiId) recordUsage(record.apiId, record.model, record.usage.input, record.usage.output);
  return card;
}
export function ingestSpecials(remote) {
  if (!remote?.available) { specialStatus.remote = false; return; }
  specialStatus.remote = true; specialStatus.latest = Math.max(specialStatus.latest, Number(remote.latest) || 0); specialStatus.remoteConfig = remote.config; specialStatus.remoteState = remote.state;
  if (!specialStatus.errorDate && remote.config?.revision === specialSettings().revision) specialStatus.error = '';
  for (const card of remote.cards || []) { try { saveSpecial(card); if (card.date === specialStatus.errorDate) { specialStatus.error = ''; specialStatus.errorDate = ''; } } catch { /* 无效回复不显示成已完成的小单。 */ } }
}
export async function specialContext(role, date) {
  const mood = moodOf(role.id, date), lines = [`小单归属日期：${date}`, `作者：${role.name}`, `外观主题：${store.settings.appearance?.theme === 'christmas' ? '圣诞' : '日常'}`];
  lines.push(mood ? `你当天的心情：${moodByKey(mood.key)?.feel || mood.key}。${mood.text || ''}` : '你还没有记录这一天的心情。');
  const notes = postsOn(date).slice(0, 12).map(p => `${p.who === role.id ? '你' : '同住的人'}：${p.text || ''}`);
  if (notes.length) lines.push('这一天的便笺：\n' + notes.join('\n'));
  const plans = planItemsOn(date).slice(0, 8).map(p => `${p.doneAt ? '已做完' : '计划中（不代表已经发生）'}：${p.text}`);
  if (plans.length) lines.push(plans.join('\n'));
  const thread = latestThreadOf(role.id);
  if (thread) {
    const { pathOf } = await import('./chat.js');
    const messages = pathOf(thread, await loadMessages(thread.id)).filter(m => !m.pending && !m.error && ['ai', 'user'].includes(m.from) && specialLocalParts(m.ts, specialSettings().timeZone).date === date).slice(-24);
    if (messages.length) lines.push('这一天的聊天摘录：\n' + messages.map(m => `${m.from === 'ai' ? '你' : '对方'}：${String(m.text || '').slice(0, 450)}`).join('\n'));
  }
  return lines.join('\n').slice(0, 13000);
}
export async function generateSpecial(date = todayYmd()) {
  if (specialOn(date)) return specialOn(date);
  if (specialStatus.busy) return null;
  const cfg = specialSettings(), role = roleById(cfg.roleId);
  if (!role) throw new Error('先选一位小机来做小单');
  specialStatus.busy = true; specialStatus.error = ''; specialStatus.errorDate = date;
  try {
    if (specialRelayReady()) {
      const { syncNow, checkInbox, wakeStatus } = await import('./wake.js');
      await syncNow(); if (wakeStatus.error) throw new Error('后台设置还没同步成功，请稍后再试');
      await checkInbox(true);
      if (wakeStatus.error) throw new Error('暂时连不上后台，请稍后再试');
    }
    if (specialRelayReady() && specialStatus.remote) {
      if (specialStatus.remoteConfig?.revision !== cfg.revision) throw new Error('小单设置正在同步，请稍后再试');
      const result = await relayCall('/wake/special', { date, revision: cfg.revision }, 180000);
      ingestSpecials(result.dailySpecial);
      if (result.pending) return null;
      const saved = specialOn(date); if (!saved) throw new Error(result.error || '小单尚未完成，请稍后再看');
      return saved;
    }
    const { oneShot } = await import('./chat.js');
    const context = await specialContext(role, date);
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 120000);
    let text;
    try { text = await oneShot(role, `${role.persona || ''}\n${role.style || ''}\n\n${SPECIAL_BRIEF}\n\n${context}`, { raw: true, requireComplete: true, signal: controller.signal }); }
    finally { clearTimeout(timeout); }
    return saveSpecial({ date, roleId: role.id, roleName: role.name, spec: parseSpecial(text), ts: Date.now() });
  } catch (e) { const message = e.name === 'AbortError' ? '小单生成超时，请稍后再试' : e.message; specialStatus.error = message; specialStatus.errorDate = date; throw new Error(message); }
  finally { specialStatus.busy = false; }
}
export async function fetchSpecial(date) {
  if (specialOn(date) || !specialRelayReady() || !specialStatus.remote) return;
  const result = await relayCall('/wake/special?date=' + encodeURIComponent(date));
  if (result.card) saveSpecial(result.card);
}
export function startSpecialScheduler() {
  const check = async () => {
    const cfg = specialSettings();
    if (!cfg.enabled || specialRelayReady() || document.visibilityState !== 'visible') return;
    const date = specialDueDate(cfg); if (!date || specialOn(date) || specialStatus.busy) return;
    // 本地失败后本次前台不反复调用，手动按钮仍可重试。
    if (check.tried === date) return; check.tried = date;
    await generateSpecial(date).catch(() => {});
  };
  setInterval(check, 30000); document.addEventListener('visibilitychange', check); check();
}
