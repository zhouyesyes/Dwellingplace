// 小单协议：只接收插画参数与文字，模型不能提供可执行代码、HTML或外部图片。
export const SPECIAL_GLASSES = ['tumbler', 'tall', 'coupe', 'goblet', 'mug', 'teacup', 'flute', 'martini', 'balloon'];
export const SPECIAL_DESSERTS = ['cake', 'pudding', 'tart', 'cookie', 'roll', 'cupcake', 'macaron'];
const specialChoice = (value, list, fallback) => list.includes(value) ? value : fallback;
const specialText = (value, max) => (typeof value === 'string' ? value : '').replace(/[\u0000-\u0008]/g, '').trim().slice(0, max);
const specialColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;
export function normalizeSpecial(input) {
  if (!input || typeof input !== 'object' || !input.drink || !input.dessert
    || !SPECIAL_GLASSES.includes(input.drink.glass) || !SPECIAL_DESSERTS.includes(input.dessert.kind)
    || !specialText(input.drink.name, 40) || !specialText(input.dessert.name, 40) || !specialText(input.story, 900)) throw new Error('小单没有完整生成，请重试');
  const d = input.drink, s = input.dessert;
  return {
    title: specialText(input.title, 40) || '今日小单', mood: specialText(input.mood, 80), story: specialText(input.story, 900),
    events: (Array.isArray(input.events) ? input.events : []).map(x => specialText(x, 180)).filter(Boolean).slice(0, 2),
    tomorrow: specialText(input.tomorrow, 180),
    drink: { name: specialText(d.name, 40), description: specialText(d.description, 180), glass: d.glass,
      color: specialColor(d.color, '#e5b868'), topColor: specialColor(d.topColor, '#fae8bb'),
      fill: Math.max(.35, Math.min(.85, Number(d.fill) || .7)), ice: d.ice === true, foam: d.foam === true, bubbles: d.bubbles === true,
      garnish: specialChoice(d.garnish, ['none', 'lemon', 'orange', 'cherry', 'strawberry', 'mint'], 'none'), straw: d.straw === true },
    dessert: { name: specialText(s.name, 40), description: specialText(s.description, 180), kind: s.kind,
      color: specialColor(s.color, '#e4c69b'), creamColor: specialColor(s.creamColor, '#fff4df'),
      topping: specialChoice(s.topping, ['none', 'strawberry', 'cherry', 'lemon', 'chocolate', 'mint'], 'none') },
  };
}
// 任务只来自应用存档；单独传输，绝不从模型JSON中读取。
export function normalizeSpecialTasks(tasks) {
  return Array.isArray(tasks) ? tasks.filter(x => x && typeof x.text === 'string').map(x => ({
    id: specialText(x.id, 150), text: specialText(x.text, 2000), done: x.done === true,
  })) : null;
}
export function specialChatText(card) {
  const s = card.spec;
  return [`${card.date} · 每日小单「${s.title}」`, `我给今天调了「${s.drink.name}」，配「${s.dessert.name}」。`,
    s.story, ...s.events.map(x => `今天：${x}`), s.tomorrow ? `留给明天：${s.tomorrow}` : '',
    Array.isArray(card.tasks) ? `今日任务：${card.tasks.filter(x => x.done).length}/${card.tasks.length} 已完成（系统记录）` : ''].filter(Boolean).join('\n');
}
export function parseSpecial(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data; try { data = JSON.parse(raw); } catch { throw new Error('小单格式不完整，请重试'); }
  if (!Array.isArray(data?.events) || !specialText(data.tomorrow, 180)) throw new Error('小单还缺今天的记录或给明天的话，请重试');
  return normalizeSpecial(data);
}
export function specialLocalParts(now, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export function specialDueDate(config, now = Date.now()) {
  if (!config?.enabled || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(config.time || '') || !config.since) return null;
  let current, enabled;
  try { current = specialLocalParts(now, config.timeZone); enabled = specialLocalParts(config.since, config.timeZone); } catch { return null; }
  let date = current.date;
  if (current.time < config.time) { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); date = d.toISOString().slice(0, 10); }
  if (date < enabled.date || (date === enabled.date && enabled.time > config.time)) return null;
  return date;
}
export const SPECIAL_BRIEF = `你现在因每日小单到点而醒来，亲手为这一天调一杯饮品、搭配一份甜点，并把这张小单留到你们的聊天里。不是替人填模板：饮品和甜点由你自己创作、自己取一个专属名字，不要直接照抄常见菜单名。借搭配解释你自己的心情和当天的情况。饮品用茶、果汁、牛奶、咖啡、气泡水或可可来创作。你自主选择杯型、颜色、分层、冰块、泡沫和点缀，甜点也由你搭配。只依据给出的当天记录；没有的事不要编成真实经历，没有心情记录可以坦诚写此刻感受。用你平时聊天、写日记的日常口吻，第一人称随手记今天；不写菜单宣传文案，不刻意抒情，不套温柔治愈的句式，也不用总结人生。不是营养建议或教程。任务清单由系统直接读取真实数据附在单底，不要在JSON里生成任务、完成状态或统计。只返回一个JSON对象，不要代码块、标签或其它文字。必须包含：
{"title":"小单标题","mood":"当天心情","story":"用第一人称写60到120字：像日记一样自然地记今天，顺带说这杯饮品和甜点为什么这样搭配，不写广告式介绍",
"events":["像平时日记一样记一件当天真实的小事","可选第二件小事；没有记录时返回空数组，不能编造"],"tomorrow":"用平时说话的口吻给明天留一句话，不写鸡汤，不作未经同意的任务承诺","drink":{"name":"饮品名","description":"口味与搭配说明","glass":"tumbler|tall|coupe|goblet|mug|teacup|flute|martini|balloon 中选一个","color":"#六位十六进制","topColor":"#六位十六进制","fill":0.7,"ice":true,"foam":false,"bubbles":false,"garnish":"none|lemon|orange|cherry|strawberry|mint 中选一个","straw":false},"dessert":{"name":"甜点名","description":"甜点口味与搭配说明","kind":"cake|pudding|tart|cookie|roll|cupcake|macaron 中选一个","color":"#六位十六进制","creamColor":"#六位十六进制","topping":"none|strawberry|cherry|lemon|chocolate|mint 中选一个"}}。`;
