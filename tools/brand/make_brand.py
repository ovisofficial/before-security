# BEFORE 브랜드 자산 생성: symbol.svg, wordmark.svg, favicon.svg, PNG 아이콘(192·512·maskable 512·apple 180)
import re, sys, os
from PIL import Image, ImageDraw

out = sys.argv[1]
word_w, cap_h, word_path = None, None, None
with open(sys.argv[2], encoding='utf-8') as f:
    first = f.readline().split()
    word_w, cap_h = float(first[0]), float(first[1])
    word_path = f.read().strip()
# 소수 둘째 자리로
word_path = re.sub(r'-?\d+\.\d+', lambda m: f"{float(m.group()):.2f}".rstrip('0').rstrip('.'), word_path)

INK, CLARITY, PAPER = '#121417', '#2F54D9', '#F7F5F0'
INK_D, CLARITY_D = '#E9ECEF', '#7D98FF'
# 64 격자: 막대(멈춤) + 원(클릭 지점)
BAR = dict(x=13, y=12, w=9, h=40, rx=2.5)
DOT = dict(cx=42, cy=32, r=10)

style = (f"<style>.b{{fill:{INK}}}.d{{fill:{CLARITY}}}"
         f"@media (prefers-color-scheme:dark){{.b{{fill:{INK_D}}}.d{{fill:{CLARITY_D}}}}}</style>")

symbol = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-labelledby="t">
<title id="t">BEFORE 심볼 — The Pause: 멈춤(막대) 뒤의 클릭 지점(원)</title>
{style}
<rect class="b" x="{BAR['x']}" y="{BAR['y']}" width="{BAR['w']}" height="{BAR['h']}" rx="{BAR['rx']}"/>
<circle class="d" cx="{DOT['cx']}" cy="{DOT['cy']}" r="{DOT['r']}"/>
</svg>
'''
# 파비콘: 작은 크기에서 잘 보이게 조금 더 굵게
favicon = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
{style}
<rect class="b" x="10" y="9" width="12" height="46" rx="3"/>
<circle class="d" cx="43" cy="32" r="12.5"/>
</svg>
'''
# 워드마크: 막대 높이 = 대문자 높이
k = cap_h / BAR['h']
bar_w, dot_r = BAR['w'] * k, DOT['r'] * k
dot_cx = (DOT['cx'] - BAR['x']) * k
sym_w = (DOT['cx'] + DOT['r'] - BAR['x']) * k
gap = 0.42 * cap_h
tx = sym_w + gap
W = tx + word_w
pad = 2
def f2(v): return f"{v:.2f}".rstrip('0').rstrip('.')
wordmark = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="{f2(-pad)} {f2(-pad)} {f2(W + 2*pad)} {f2(cap_h + 2*pad)}" width="{f2((W + 2*pad) * 2)}" height="{f2((cap_h + 2*pad) * 2)}" role="img" aria-labelledby="t">
<title id="t">BEFORE</title>
{style}
<rect class="b" x="0" y="0" width="{f2(bar_w)}" height="{f2(cap_h)}" rx="{f2(BAR['rx'] * k)}"/>
<circle class="d" cx="{f2(dot_cx)}" cy="{f2(cap_h / 2)}" r="{f2(dot_r)}"/>
<path class="b" transform="translate({f2(tx)} {f2(cap_h)})" d="{word_path}"/>
</svg>
'''
# 페이지 안에 쓰는 심볼·워드마크는 색을 고정(페이지 배경이 시스템 설정을 따르지 않을 수 있음).
# 어두운 배경용은 *-inverse.svg. 파비콘만 브라우저 탭 색에 맞춰 prefers-color-scheme을 따른다.
fixed = f"<style>.b{{fill:{INK}}}.d{{fill:{CLARITY}}}</style>"
inverse = f"<style>.b{{fill:{INK_D}}}.d{{fill:{CLARITY_D}}}</style>"
files = [('symbol.svg', symbol.replace(style, fixed)), ('symbol-inverse.svg', symbol.replace(style, inverse)),
         ('favicon.svg', favicon), ('wordmark.svg', wordmark.replace(style, fixed)), ('wordmark-inverse.svg', wordmark.replace(style, inverse))]
for name, body in files:
    with open(os.path.join(out, name), 'w', encoding='utf-8') as fh:
        fh.write(body)

def hexrgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
def icon(size, *, full_bleed, scale, radius_ratio=0.0):
    S = 4  # 4배로 그린 뒤 줄여서 가장자리를 부드럽게
    big = size * S
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if full_bleed:
        d.rectangle([0, 0, big, big], fill=hexrgb(PAPER) + (255,))
    else:
        d.rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * radius_ratio), fill=hexrgb(PAPER) + (255,))
    # 64 격자의 심볼을 가운데에 scale 비율로
    u = big * scale / 64.0
    ox = (big - 64 * u) / 2
    oy = (big - 64 * u) / 2
    bx, by = ox + BAR['x'] * u, oy + BAR['y'] * u
    d.rounded_rectangle([bx, by, bx + BAR['w'] * u, by + BAR['h'] * u], radius=BAR['rx'] * u, fill=hexrgb(INK) + (255,))
    cx, cy, r = ox + DOT['cx'] * u, oy + DOT['cy'] * u, DOT['r'] * u
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hexrgb(CLARITY) + (255,))
    return img.resize((size, size), Image.LANCZOS)

icon(192, full_bleed=False, scale=0.92, radius_ratio=0.22).save(os.path.join(out, 'icon-192.png'), optimize=True)
icon(512, full_bleed=False, scale=0.92, radius_ratio=0.22).save(os.path.join(out, 'icon-512.png'), optimize=True)
# maskable: 안전 영역(가운데 80% 원) 안에 들어가게 심볼을 작게
icon(512, full_bleed=True, scale=0.62).save(os.path.join(out, 'icon-maskable-512.png'), optimize=True)
icon(180, full_bleed=True, scale=0.78).convert('RGB').save(os.path.join(out, 'apple-touch-icon.png'), optimize=True)
print('ok', f2(W), f2(cap_h))
