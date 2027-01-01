// 正文仍是缩进大纲。每次调整层级都带着整棵子树移动。
export function parseOutline(body, title, empty = false) {
  const lines = body || empty ? body.split("\n") : [];
  const root = { id: -1, depth: -1, label: title, end: lines.length, children: [] };
  const stack = [root], nodes = [root];
  lines.forEach((line, id) => {
    const indent = line.match(/^[ \t]*/)[0];
    const depth = indent.replaceAll("\t", "  ").length;
    while (stack.at(-1).depth >= depth) stack.pop().end = id;
    const parent = stack.at(-1);
    const node = { id, depth, indent, label: line.slice(indent.length), parent: parent.id,
      prev: parent.children.at(-1)?.id, end: lines.length, children: [] };
    parent.children.push(node);
    stack.push(node);
    nodes.push(node);
  });
  return { root, nodes, lines };
}
export const childDepth = n => n.children[0]?.depth ?? (n.id < 0 ? 0 : n.depth + 2);

// 只接到紧邻的同级条目，不跨过子树，也不合并到标题。下级保留原缩进。
export function joinPrevious(tree, node) {
  if (node.id <= 0 || node.prev !== node.id - 1) return;
  const lines = tree.lines.slice();
  lines[node.prev] += node.label;
  lines.splice(node.id, 1);
  return lines;
}

export function relocate(tree, source, target, position) {
  if (!source || !target || source.id < 0 || (target.id >= source.id && target.id < source.end)) return;
  const lines = tree.lines.slice();
  const depth = position === "child" ? childDepth(target) : target.depth;
  let at = position === "before" ? target.id : target.end;
  if (depth < 0) return;
  const block = lines.splice(source.id, source.end - source.id).map((_, i) => {
    const n = tree.nodes[source.id + i + 1];
    return " ".repeat(n.depth - source.depth + depth) + n.label;
  });
  if (at >= source.end) at -= block.length;
  lines.splice(at, 0, ...block);
  return { lines, at };
}

// 文件标题由导入入口取出。普通小标题紧接同缩进列表时，也算列表的父节点。
export function markdownOutline(rows) {
  const lines = [], headings = [];
  let previousPlain, listOffset = 0;
  for (const row of rows) {
    if (!row.trim()) continue;
    const heading = row.match(/^(#{1,6})[ \t]+(.+)$/);
    if (heading) {
      while (headings.length && headings.at(-1) >= heading[1].length) headings.pop();
      lines.push("  ".repeat(headings.length) + heading[2]);
      headings.push(heading[1].length);
      previousPlain = undefined;
      listOffset = 0;
      continue;
    }
    const indent = row.match(/^[ \t]*/)[0];
    const depth = indent.replaceAll("\t", "  ").length;
    const text = row.slice(indent.length);
    const marker = text.match(/^(?:[-*+]|\d+[.)])[ \t]/);
    if (marker) {
      if (previousPlain !== undefined) listOffset = previousPlain === depth ? 2 : 0;
      previousPlain = undefined;
    } else {
      previousPlain = depth;
      listOffset = 0;
    }
    lines.push(" ".repeat(headings.length * 2 + listOffset) + indent + text.slice(marker?.[0].length ?? 0));
  }
  return lines.join("\n");
}
