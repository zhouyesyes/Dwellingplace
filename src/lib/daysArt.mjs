// 采用她确认的素材表；SVG视窗只显示对应区域，原图透明度和实物质感保持不变。
export const DAYS_ART_SIZE = [1024, 1536];
const face = (col, row) => [[103, 315, 525, 738][col], [900, 1064, 1222, 1378][row], 184, [160, 157, 155, 156][row]];
export const daysArt = Object.freeze({
  gingerbread: [75, 8, 253, 297],
  'gingerbread-bow': [385, 8, 255, 295],
  velvet: [676, 0, 307, 317],
  pine: [42, 295, 348, 280],
  bell: [414, 309, 233, 257],
  bauble: [695, 310, 222, 262],
  candy: [105, 548, 203, 313],
  star: [402, 572, 207, 269],
  'mood-sunny': face(0, 0), 'mood-storm': face(1, 0),
  'mood-nervous': face(2, 0), 'mood-fog': face(3, 0),
  'mood-night': face(0, 1), 'mood-worried': face(1, 1),
  'mood-surprised': face(2, 1), 'mood-content': face(3, 1),
  'mood-rain': face(0, 2), 'mood-calm': face(1, 2),
  'mood-bottle': face(2, 2), 'mood-hungry': face(3, 2),
  'mood-puzzled': face(0, 3), 'mood-splash': face(1, 3),
  'mood-ebb': face(2, 3), 'mood-bright': face(3, 3),
});
