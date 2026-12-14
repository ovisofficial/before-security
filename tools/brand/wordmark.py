# Pretendard Variable에서 'BEFORE' 글자 윤곽을 뽑아 SVG path로 (굵기 800, 자간 0.04em)
import sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.varLib.instancer import instantiateVariableFont

src = sys.argv[1]
f = TTFont(src)
inst = instantiateVariableFont(f, {"wght": 800}, inplace=False)
gs = inst.getGlyphSet()
cmap = inst.getBestCmap()
upm = inst['head'].unitsPerEm
text = "BEFORE"
size = 40.0           # 글자 크기(px, 결과 SVG 단위)
scale = size / upm
track = 0.04 * size
asc = inst['hhea'].ascent
x = 0.0
paths = []
for ch in text:
    gname = cmap[ord(ch)]
    pen = SVGPathPen(gs)
    # y 뒤집기 + 기준선 위치
    tp = TransformPen(pen, (scale, 0, 0, -scale, x, 0))
    gs[gname].draw(tp)
    paths.append(pen.getCommands())
    x += gs[gname].width * scale + track
x -= track
# 대문자 높이
capH = getattr(inst['OS/2'], 'sCapHeight', 0) * scale
print(f"{x:.2f} {capH:.2f}")
print(" ".join(paths))
