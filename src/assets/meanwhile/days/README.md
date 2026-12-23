# 日常的素材

holiday-and-moods.png 是她确认的第二组素材转成透明底后的原图（1024×1536）：上方为无五官姜饼人、丝绒蝴蝶结、松枝、金属铃铛、玻璃挂球等，下方为16个彩色线条表情。由图像生成工具制作，没有调用外部图片地址。

src/lib/daysArt.mjs 保存各素材的视窗坐标。DaySticker.vue 用内层SVG窗口裁出对应区域，透明边缘和实物质感保持原样；多个位置共用同一张图片，避免重复下载。内层窗口不能去掉，否则方形显示框的上下留白会露出相邻素材。

日历花体使用 fonts/christmas/days-script.woff，来自 Pinyon Script，覆盖全部英文字母及数字，与旁边的 SIL OFL.txt 同许可证。
