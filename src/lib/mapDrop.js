// 在拖动开始时记录布局。滚动只改变指针的内容坐标，不再逐帧测量整张图。
export function mapTargets(canvas, source, scope, horizontal, stacked, scale) {
  const view = canvas.getBoundingClientRect();
  const dx = canvas.scrollLeft - view.left, dy = canvas.scrollTop - view.top;
  function rect(el) {
    const r = el.getBoundingClientRect();
    return { left:r.left+dx, right:r.right+dx, top:r.top+dy, bottom:r.bottom+dy };
  }
  const targets = [];
  const root = canvas.querySelector(".drawing > .branch");
  for (const el of canvas.querySelectorAll(".topic")) {
    const id = Number(el.dataset.node);
    if (id >= source.id && id < source.end) continue;
    const branch = el.parentElement;
    const box = rect(el), group = rect(branch);
    const column = horizontal && branch.parentElement.parentElement === root;
    const last = branch.lastElementChild.matches(".children") && branch.lastElementChild.lastElementChild;
    const childBox = last && rect(last.firstElementChild);
    const line = (left,top,vertical=false) => ({left,top,vertical});
    const sibling = after => column
      ? line(after ? group.right : group.left, box.top, true)
      : line(box.left, after ? group.bottom : group.top);
    let child;
    if (horizontal && id === scope) {
      child = line(last ? rect(last).right : box.left, childBox ? childBox.top : box.bottom+12, true);
    } else if (stacked) {
      child = line(childBox ? childBox.left : box.left+32*scale, group.bottom);
    } else {
      child = line(childBox ? childBox.left : box.right+40*scale, childBox ? group.bottom : (box.top+box.bottom)/2);
    }
    targets.push({ id, element:el, box, column, child, ...(id === scope ? {} : {before:sibling(false), after:sibling(true)}) });
  }
  return targets;
}

// 文字中部作为父节点。空隙处按各层插入线的起点选层，向左可退到上级。
export function chooseDrop(targets,x,y) {
  let best = null, score = 32;
  for (const t of targets) {
    const b = t.box;
    if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) {
      const fraction = t.column ? (x-b.left)/(b.right-b.left) : (y-b.top)/(b.bottom-b.top);
      const position = !t.before ? "child" : fraction < .28 ? "before" : fraction > .72 ? "after" : "child";
      return { id:t.id, element:t.element, position, line:t[position] };
    }
    for (const position of ["before","after","child"]) {
      const line = t[position];
      if (!line) continue;
      const across = line.vertical ? x-line.left : y-line.top;
      const along = line.vertical ? y-line.top : x-line.left;
      const span = line.vertical ? 56 : Math.max(76,b.right-b.left);
      if (Math.abs(across)>30 || along < -22 || along > span+22) continue;
      const distance = Math.abs(across) + (along < 0 ? -along : Math.min(16,along*.22));
      if (distance < score) {
        score = distance;
        best = {id:t.id,element:t.element,position,line};
      }
    }
  }
  return best;
}
