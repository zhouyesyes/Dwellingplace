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
// 选区两侧由 splitText 保留，选区内只开关指定样式。
export function toggleMark(el, mark) {
  const range = window.getSelection().getRangeAt(0);
  const part = range.cloneContents();
  // cloneContents 不包含选区共同祖先上的样式。
  let parent = range.commonAncestorContainer;
  if (parent.nodeType === 3) parent = parent.parentElement;
  while (parent && parent !== el) {
    if (marks[parent.localName]) {
      const wrapper = document.createElement(parent.localName);
      wrapper.append(...part.childNodes);
      part.append(wrapper);
    }
    parent = parent.parentElement;
  }
  const styled = [...part.querySelectorAll(tags[mark])];
  const remove = styled.length && styled.map(node=>node.textContent).join("") === part.textContent;
  for (const node of styled) node.replaceWith(...node.childNodes);
  const text = markdown(part);
  return remove ? text : mark + text + mark;
}
const inlineMarks = /(\*\*\*|\*\*|~~|==|\*)(.+?)\1/g;
function plainText(value, depth = 0) {
  if (depth >= 4) return value;
  return value.replace(inlineMarks, (_, mark, text) => plainText(text, depth + 1));
}

// 从完整正文统计，折叠与否不影响结果。
export function mapStats(body) {
  let chars = 0, items = 0;
  for (const line of body.split("\n")) {
    const text = plainText(line).replace(/\s/g, "");
    if (!text) continue;
    items++;
    chars += Array.from(text).length;
  }
  return { chars, items };
}

function fragments(value,depth = 0) {
  if (depth >= 4) return [value];
  const nodes = [];
  let at = 0;
  for (const m of value.matchAll(inlineMarks)) {
    if (m.index > at) nodes.push(value.slice(at,m.index));
    const both = m[1] === "***";
    const tag = document.createElement(both ? "strong" : tags[m[1]]);
    const inner = both ? tag.appendChild(document.createElement("em")) : tag;
    inner.append(...fragments(m[2],depth+1));
    nodes.push(tag);
    at = m.index+m[0].length;
  }
  if (at < value.length) nodes.push(value.slice(at));
  return nodes;
}
export function render(el, value) {
  const focused = document.activeElement === el;
  const [a,b] = offsets(el);
  el.replaceChildren(...fragments(value));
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
