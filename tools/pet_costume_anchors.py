# 只读取原帧条的身体颜色，导出帽子/围巾跟随用的坐标，不修改图片。
from pathlib import Path
from PIL import Image
import json
root=Path(__file__).resolve().parents[1]
result={}
for kind,folder,colors in [('octopus','pet',[(74,99,135),(60,82,114)]),('crab','pet/crab',[(217,119,87)])]:
 result[kind]={}
 for path in sorted((root/'public'/folder).glob('*.png')):
  im=Image.open(path).convert('RGBA')
  if im.height!=20 or im.width%32:continue
  frames=[]
  for offset in range(0,im.width,32):
   rows=[]
   for y in range(20):
    xs=[x for x in range(32) if im.getpixel((offset+x,y))[3] and im.getpixel((offset+x,y))[:3] in colors]
    if len(xs)>=4:rows.append((y,xs))
   if not rows:raise ValueError(str(path))
   y,xs=rows[0];frames.append([round((min(xs)+max(xs)+1)/2,2),y,min(y+(6 if kind=='crab' else 8),13)])
  result[kind][path.stem]=frames
out=root/'src/lib/petCostumeAnchors.js'
out.write_text('// 原始像素身体的逐帧锚点；由 tools/pet_costume_anchors.py 读取图片生成。\nexport const PET_COSTUME_ANCHORS = '+json.dumps(result,separators=(',',':'))+';\n')
