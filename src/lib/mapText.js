// 只生成白名单内的元素，粘贴的 HTML 始终按纯文本处理。
const tags = { "**": "strong", "*": "em", "~~": "del", "==": "mark" };
const marks = Object.fromEntries(Object.entries(tags).map(([m,t]) => [t,m]));
export function markdown(el) {
  if (el.nodeType === 3) return el.data;
  const text = Array.from(el.childNodes, markdown).join("");
  const m = marks[el.localName] || "";
  return text ? m + text + m : "";
}
export function offsets(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !el.contains(sel.anchorNode) || !el.contains(sel.focusNode)) return [0,0];
  const range = sel.getRangeAt(0);
  const prefix = document.createRange();
  prefix.selectNodeContents(el);
  prefix.setEnd(range.startContainer,range.startOffset);
  const start = prefix.toString().length;
  return [start,start+range.toString().length];
}
export function selectText(el,a,b=a) {
  const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  range.selectNodeContents(el);
  let pos = 0, started = false;
  while (walker.nextNode()) {
    const node = walker.currentNode, end = pos+node.length;
    if (!started && a <= end) { range.setStart(node,a-pos); started = true; }
    if (b <= end) { range.setEnd(node,b-pos); break; }
    pos = end;
  }
  if (!started) range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}
export function render(el, value) {
  const focused = document.activeElement === el;
  const [a,b] = offsets(el);
  const nodes = [];
  let at = 0;
  for (const m of value.matchAll(/(\*\*|~~|==|\*)(.+?)\1/g)) {
    if (m.index > at) nodes.push(value.slice(at,m.index));
    const tag = document.createElement(tags[m[1]]);
    tag.textContent = m[2];
    nodes.push(tag);
    at = m.index+m[0].length;
  }
  if (at < value.length) nodes.push(value.slice(at));
  el.replaceChildren(...nodes);
  if (focused) selectText(el,a,b);
}
export const vMapText = {
  mounted(el,{value}) { render(el,value); },
  updated(el,{value,oldValue}) {
    if (value !== oldValue && !el.composing && markdown(el) !== value) render(el,value);
  },
};
export function splitText(el) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !el.contains(sel.anchorNode)) return [markdown(el),""];
  const r = sel.getRangeAt(0), left = document.createRange(), right = document.createRange();
  left.selectNodeContents(el);
  right.selectNodeContents(el);
  left.setEnd(r.startContainer,r.startOffset);
  right.setStart(r.endContainer,r.endOffset);
  return [markdown(left.cloneContents()),markdown(right.cloneContents())];
}
