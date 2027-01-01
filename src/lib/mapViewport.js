// 键盘可能已从 visualViewport 中扣除。两个边界取较小值，避免重复扣高。
export function mapViewport(view, keyboard) {
  const { height, width, offsetTop:top, offsetLeft:left } = view;
  const bottom = top + height;
  const docked = keyboard?.height > 0 && keyboard.width >= width * .8 &&
    keyboard.top > top && keyboard.bottom >= bottom - 2;
  const usable = docked ? Math.min(bottom,keyboard.top) - top : height;
  return { top,left,width,height:usable };
}
