// 只收像素和色值，不执行模型发来的脚本。
export const pixelStickerRE = /\[画像素表情[:：]([^\]\n]{1,1400})\]/g;
export const pixelStickerHelp = "想自己创作新表情时，单独一行写 [画像素表情:名字|色板|像素图]，自动存入你的表情库并发出，每次最多一张。名字限20字以内的中英文或数字。色板用逗号分隔1至9个六位十六进制颜色（不带#）。像素图用1至9对应色板顺序，点号透明，斜杠换行，最多32行32列，建议16×16。例子（别照发） [画像素表情:红心|ef5265|.11.11./1111111/1111111/.11111./..111../...1...]";

export function parsePixels(data) {
  const [name, palette, picture, ...extra] = data.split("|").map(s => s.trim());
  if (extra.length || !/^[\p{L}\p{N}]{1,20}$/u.test(name) || name.length > 20 ||
      !/^[a-f\d]{6}(,[a-f\d]{6}){0,8}$/i.test(palette || "")) return null;
  const colors = palette.split(",");
  const rows = (picture || "").split("/").map(s => s.trim());
  if (rows.length > 32 || !/[1-9]/.test(picture) ||
      rows.some(row => !/^[.1-9]{1,32}$/.test(row) || [...row].some(p => Number(p) > colors.length))) return null;
  return { name, colors, rows };
}

export function drawPixels({ colors, rows }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext("2d");
  const width = Math.max(...rows.map(row => row.length));
  const size = Math.floor(360 / Math.max(width, rows.length));
  ctx.translate(Math.floor((384 - width * size) / 2), Math.floor((384 - rows.length * size) / 2));
  rows.forEach((row, y) => [...row].forEach((p, x) => {
    if (p === ".") return;
    ctx.fillStyle = "#" + colors[Number(p) - 1];
    ctx.fillRect(x * size, y * size, size, size);
  }));
  return new Promise(resolve => canvas.toBlob(resolve, "image/png"));
}
