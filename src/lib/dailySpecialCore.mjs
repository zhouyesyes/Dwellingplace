// 小单协议：只接收插画参数与文字，模型不能提供可执行代码、HTML或外部图片。
export const SPECIAL_GLASSES = ['tumbler', 'tall', 'coupe', 'goblet', 'mug', 'teacup'];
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
    drink: { name: specialText(d.name, 40), description: specialText(d.description, 180), glass: d.glass,
      color: specialColor(d.color, '#e5b868'), topColor: specialColor(d.topColor, '#fae8bb'),
      fill: Math.max(.35, Math.min(.85, Number(d.fill) || .7)), ice: d.ice === true, foam: d.foam === true, bubbles: d.bubbles === true,
      garnish: specialChoice(d.garnish, ['none', 'lemon', 'orange', 'cherry', 'strawberry', 'mint'], 'none'), straw: d.straw === true },
    dessert: { name: specialText(s.name, 40), description: specialText(s.description, 180), kind: s.kind,
      color: specialColor(s.color, '#e4c69b'), creamColor: specialColor(s.creamColor, '#fff4df'),
      topping: specialChoice(s.topping, ['none', 'strawberry', 'cherry', 'lemon', 'chocolate', 'mint'], 'none') },
  };
}
export function parseSpecial(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let data; try { data = JSON.parse(raw); } catch { throw new Error('小单格式不完整，请重试'); }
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
export const SPECIAL_BRIEF = `为这一天做一张专属小单：一杯饮品配一份甜点，借搭配解释你自己的心情和当天的情况。饮品用茶、果汁、牛奶、咖啡、气泡水或可可来创作。你自主选择杯型、颜色、分层、冰块、泡沫和点缀，甜点也由你搭配。只依据给出的当天记录；没有的事不要编成真实经历，没有心情记录可以坦诚写此刻感受。语气自然，是你给对方留的一张小单，不是营养建议或教程。只返回一个JSON对象，不要代码块、标签或其它文字。必须包含：
{"title":"小单标题","mood":"当天心情","story":"用第一人称写120到250字：今天的情况、为什么选这杯饮品和甜点","drink":{"name":"饮品名","description":"口味与搭配说明","glass":"tumbler|tall|coupe|goblet|mug|teacup 中选一个","color":"#六位十六进制","topColor":"#六位十六进制","fill":0.7,"ice":true,"foam":false,"bubbles":false,"garnish":"none|lemon|orange|cherry|strawberry|mint 中选一个","straw":false},"dessert":{"name":"甜点名","description":"甜点口味与搭配说明","kind":"cake|pudding|tart|cookie|roll|cupcake|macaron 中选一个","color":"#六位十六进制","creamColor":"#六位十六进制","topping":"none|strawberry|cherry|lemon|chocolate|mint 中选一个"}}。`;
