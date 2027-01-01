import test from "node:test";
import assert from "node:assert/strict";
import { mapStats } from "../src/lib/mapText.js";
import { chooseDrop } from "../src/lib/mapDrop.js";
import { parseOutline, relocate, markdownOutline, joinPrevious } from "../src/lib/mapOutline.js";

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

test("同一空隙按横向位置切换上下级，预览与整支移动结果一致", () => {
  const t = parseOutline("甲\n  一\n乙\n丙\n  二","根");
  const targets = [
    { id:0, box:{left:10,right:80,top:0,bottom:30}, after:{left:10,top:80}, child:{left:42,top:80} },
    { id:1, box:{left:42,right:100,top:40,bottom:80}, after:{left:42,top:80} }
  ];
  for (const x of [10,42]) {
    const d = chooseDrop(targets,x+3,84);
    assert.equal(d.line.left,x);
    const moved = relocate(t,t.nodes[4],t.nodes[d.id+1],d.position);
    assert.deepEqual(moved.lines,x===10 ? ["甲","  一","丙","  二","乙"] : ["甲","  一","  丙","    二","乙"]);
  }
  assert.equal(chooseDrop(targets,200,200),null);
});

test("横向首层的列间空隙给出竖向插入线", () => {
  const target = { id:4, column:true, box:{left:100,right:180,top:10,bottom:50},
    before:{left:90,top:10,vertical:true}, after:{left:190,top:10,vertical:true}, child:{left:132,top:70} };
  assert.equal(chooseDrop([target],92,34).line,target.before);
  assert.equal(chooseDrop([target],140,34).position,"child");
  assert.equal(chooseDrop([target],185,34).line,target.after);
});

test("末项从同级竖线接出，可将最后一支连同子树提升一级", () => {
  const t = parseOutline("章节\n  礼仪\n    正文\n    内隐特征\n      人格","根");
  const after = {left:140,top:500,inset:16,stem:400,tail:true};
  const targets = [{id:1, box:{left:140,top:80,right:200,bottom:120}, after}];
  for (const [x,y] of [[124,300],[142,533]]) {
    const d = chooseDrop(targets,x,y);
    assert.equal(d.line,after);
    const result = relocate(t,t.nodes[4],t.nodes[d.id+1],d.position);
    assert.deepEqual(result.lines,["章节","  礼仪","    正文","  内隐特征","    人格"]);
  }
  assert.equal(chooseDrop(targets,124,600),null);
});

test("统计全部非空条目和可见文字，忽略缩进、空白与嵌套格式", () => {
  assert.deepEqual(mapStats("甲\n  **乙==丙==**\n    ~~丁~~ 𠮷\n  \n"), { chars: 5, items: 3 });
  assert.deepEqual(mapStats(""), { chars: 0, items: 0 });
  assert.deepEqual(mapStats("字".repeat(70000)), { chars: 70000, items: 1 });
});

test("行首退格只合并相邻同级，保留下级、原格式和撤销前正文", () => {
  const body = "甲\n  **乙**\n  丙\n    丁\n戊";
  const tree = parseOutline(body,"标题");
  const [root,a,b,c,d,e] = tree.nodes;
  for (const n of [root,a,b,d,e]) assert.equal(joinPrevious(tree,n),undefined);
  assert.deepEqual(joinPrevious(tree,c),["甲","  **乙**丙","    丁","戊"]);
  assert.equal(tree.lines.join("\n"),body);
});
