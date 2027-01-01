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
  const moving = canvas.querySelector(`[data-node="${source.id}"]`)?.parentElement;
  const movingBox = moving && rect(moving);
  const topics = [...canvas.querySelectorAll(".topic")];
  const flat = root?.hasAttribute("data-end");
  const bounds = flat ? new Map(topics.map(el => [Number(el.dataset.node),rect(el)])) : null;
  for (const el of topics) {
    const id = Number(el.dataset.node);
    if (id >= source.id && id < source.end) continue;
    const branch = el.parentElement;
    const box = rect(el), group = rect(branch);
    if (flat) {
      const next = bounds.get(Number(branch.dataset.end));
      group.bottom = next?.top ?? bounds.get(Number(topics.at(-1).dataset.node)).bottom;
    }
    const column = horizontal && branch.parentElement.parentElement === root;
    const last = branch.lastElementChild.matches(".children") && branch.lastElementChild.lastElementChild;
    const childBox = last && rect(last.firstElementChild);
    const line = (left,top,vertical=false) => ({left,top,vertical});
    const sibling = after => column
      ? line(after ? group.right : group.left, box.top, true)
      : line(box.left, after ? group.bottom : group.top);
    const after = sibling(true);
    if (flat) {
      const start = box.left, step = parseFloat(getComputedStyle(branch).paddingLeft);
      const depth = Number(branch.style.getPropertyValue("--level"));
      const pad = depth ? step/depth : Math.min(23,Math.max(17,innerWidth*.04));
      targets.push({id,element:el,box,child:line(start+(id<0?0:pad),group.bottom),
        ...(id<0 ? {} : {before:sibling(false),after})});
      continue;
    }
    if (!column && id !== scope) {
      // 最后一个子树被提到上级时，末尾就在原子树开始处，无需拖过自己。
      if (stacked && moving && branch.contains(moving) && Math.abs(group.bottom-movingBox.bottom)<1) {
        after.top = movingBox.top;
      }
      const anchor = horizontal ? box.top+19*scale : (box.top+box.bottom)/2;
      after.inset = (horizontal ? 16 : 20)*scale;
      after.stem = Math.max(0,after.top-anchor);
      after.tail = !branch.nextElementSibling || branch.nextElementSibling === moving;
    }
    let child;
    if (horizontal && id === scope) {
      child = line(last ? rect(last).right : box.left, childBox ? childBox.top : box.bottom+12, true);
    } else if (stacked) {
      child = line(childBox ? childBox.left : box.left+32*scale, group.bottom);
    } else {
      child = line(childBox ? childBox.left : box.right+40*scale, childBox ? group.bottom : (box.top+box.bottom)/2);
    }
    targets.push({ id, element:el, box, column, child, ...(id === scope ? {} : {before:sibling(false), after}) });
  }
  return targets;
}

// 文字中部作为父节点。空隙处按各层插入线的起点选层，向左可退到上级。
export function chooseDrop(targets,x,y) {
  let best = null, score = 32;
  // 末项下方即使没有下一条，也能从左侧同级连线拖入。优先匹配最近的竖线。
  let tail = null, nearest = Infinity;
  for (const t of targets) {
    const line = t.after;
    if (!line?.tail || !line.stem) continue;
    const distance = Math.abs(x-(line.left-line.inset));
    const atEnd = y >= line.top && x >= line.left-line.inset && x <= line.left+line.inset*.75;
    if ((!atEnd && distance > Math.min(14,line.inset*.85)) || distance >= nearest) continue;
    if (y < line.top-line.stem || y > line.top+48) continue;
    nearest = distance;
    tail = {id:t.id,element:t.element,position:"after",line};
  }
  if (tail) return tail;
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
      const distance = Math.abs(across) + (position === "child" ? 0.5 : 0) + (along < 0 ? -along : Math.min(16,along*.22));
      if (distance < score) {
        score = distance;
        best = {id:t.id,element:t.element,position,line};
      }
    }
  }
  return best;
}
