// 用本地日历划分日期，跨夏令时也按自然日回退。
export function calendarDays(now = new Date()) {
  return Array.from({length:14}, (_,i) => {
    const d = new Date(now.getFullYear(),now.getMonth(),now.getDate()-i);
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  });
}

// 只读已保存的回复。每条回复里的工具往返已合计在 usage，不能再加到 API 请求表。
export function replyCounter(days) {
  const buckets = new Map(days.map(day=>[day,{day,count:0,models:new Map()}]));
  const seen = new Set();
  function add(messages) {
    for (const m of messages) {
      if (m.from !== "ai" || m.pending || m.error || m.incomplete || m.wakeId || !m.ts || !m.id || seen.has(m.id)) continue;
      if (!m.rounds && !m.codexSharedReply && !m.usage) continue;
      const d = new Date(m.ts);
      const day = buckets.get([d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-"));
      if (!day) continue;
      seen.add(m.id);
      const codex = m.codexSharedReply || m.codexJob || m.model === "Codex";
      const channel = codex ? "Codex" : m.model === "DSH" ? "DSH" : "API";
      const name = m.actualModel || (codex || channel==="DSH" ? "" : m.model) || "型号未记录";
      const key = channel + " · " + name;
      const row = day.models.get(key) || {key,count:0,input:0,output:0};
      row.count++;
      row.input += Number(m.usage?.input) || 0;
      row.output += Number(m.usage?.output) || 0;
      day.count++;
      day.models.set(key,row);
    }
  }
  return {add, rows:()=>[...buckets.values()].filter(d=>d.count).map(d=>({...d,models:[...d.models.values()]}))};
}
