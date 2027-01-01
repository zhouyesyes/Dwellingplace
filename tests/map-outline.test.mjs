import test from "node:test";
import assert from "node:assert/strict";
import { parseOutline, relocate, markdownOutline } from "../src/lib/mapOutline.js";

const tree = parseOutline("甲\n  乙\n    丙\n丁\n  戊","标题");
const [root,a,b,c,d] = tree.nodes;
test("移动父分支时保留子树和顺序", () => {
  assert.deepEqual(relocate(tree,a,d,"child"),{lines:["丁","  戊","  甲","    乙","      丙"],at:2});
  assert.deepEqual(relocate(tree,d,a,"before").lines,["丁","  戊","甲","  乙","    丙"]);
});
test("向外缩进，不能把父项拖进自身", () => {
  assert.deepEqual(relocate(tree,b,a,"after").lines,["甲","乙","  丙","丁","  戊"]);
  assert.equal(relocate(tree,a,c,"child"),undefined);
  assert.equal(relocate(tree,root,a,"child"),undefined);
});
test("兼容制表符和空白节点", () => {
  const t = parseOutline("甲\n\t\n\t**乙**","标题");
  assert.equal(t.nodes[1].children.length,2);
  assert.equal(t.nodes[3].prev,1);
});

test("小标题下的平级列表归组，分隔空行不生成节点", () => {
  const body = markdownOutline(["", "第一节", "- 甲", "- **乙**", "", "第二节", "1. 丙", "  - 丁", ""]);
  assert.equal(body, "第一节\n  甲\n  **乙**\n第二节\n  丙\n    丁");
});
test("保留已有缩进、导出的空条目和 Markdown 标题层级", () => {
  assert.equal(markdownOutline(["- 甲", "  - ", "  - 乙", "- 丙"]), "甲\n  \n  乙\n丙");
  assert.equal(markdownOutline(["甲", "  - 乙", "丙", "\t丁"]), "甲\n  乙\n丙\n\t丁");
  assert.equal(markdownOutline(["## 甲", "- 乙", "### 丙", "- 丁", "## 戊"]), "甲\n  乙\n  丙\n    丁\n戊");
});
