#!/usr/bin/env python3
"""발표 HTML 한 파일로 묶기: python3 build.py
src/deck.html + vendor/(three.min.js, qrcode.js, PretendardVariable.woff2) → dist/안보발표.html
"""
import base64, pathlib
root = pathlib.Path(__file__).parent
src = (root / 'src/deck.html').read_text(encoding='utf-8')
v = root / 'vendor'
three = (v / 'three.min.js').read_text(encoding='utf-8')
qr = (v / 'qrcode.js').read_text(encoding='utf-8')
font = base64.b64encode((v / 'PretendardVariable.woff2').read_bytes()).decode()
out = (src.replace('/*__THREE__*/', three.replace('</script', '<\\/script'))
          .replace('/*__QR__*/', qr.replace('</script', '<\\/script'))
          .replace('__FONT_B64__', font))
(root / 'dist').mkdir(exist_ok=True)
dst = root / 'dist/안보발표.html'
dst.write_text(out, encoding='utf-8')
print(f'{dst}  {dst.stat().st_size/1e6:.1f} MB')
