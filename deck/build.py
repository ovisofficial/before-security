#!/usr/bin/env python3
"""BEFORE 발표를 한 파일로 묶기:  python3 deck/build.py

src/deck.html + src/deck.css + src/deck.js
  + vendor/(three.min.js, qrcode.js, PretendardVariable.woff2)
  + reports/results.json            (검증 결과 — 빌드 시점에 읽음, 없으면 '측정 전')
  + apps/web/assets/screens/*.png   (백업 시연 캡처 — 있으면 base64로 넣고, 없으면 '화면 준비 중' 틀)
→ dist/index.html  (tools/build_all.sh 가 이 이름을 요구함)

- 인라인 스크립트는 sha256 해시를 계산해 CSP 메타 태그에 넣습니다(unsafe-inline 없이 실행).
- 발표자 노트의 말하기 분량을 계산해 출력합니다(한국어 약 6음절/초 + [침묵 N초]).
"""
import base64, hashlib, json, os, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent
repo = root.parent
src_dir, vendor, dist = root / 'src', root / 'vendor', root / 'dist'
screens_dir = pathlib.Path(os.environ.get('BEFORE_SCREENS_DIR') or (repo / 'apps' / 'web' / 'assets' / 'screens'))  # 환경변수는 시험용
results_path = repo / 'reports' / 'results.json'

html = (src_dir / 'deck.html').read_text(encoding='utf-8')
css = (src_dir / 'deck.css').read_text(encoding='utf-8')
js = (src_dir / 'deck.js').read_text(encoding='utf-8')
three = (vendor / 'three.min.js').read_text(encoding='utf-8')
qr = (vendor / 'qrcode.js').read_text(encoding='utf-8')
font_b64 = base64.b64encode((vendor / 'PretendardVariable.woff2').read_bytes()).decode()


def script_text(s):
    # HTML 파서는 CRLF를 LF로 바꾸므로 해시 전에 맞춰 둔다. </script 는 탈출.
    return s.replace('\r\n', '\n').replace('\r', '\n').replace('</script', '<\\/script')


hashes = []


def inline_script(code):
    code = script_text(code)
    hashes.append("'sha256-" + base64.b64encode(hashlib.sha256(code.encode('utf-8')).digest()).decode() + "'")
    return '<script>' + code + '</script>'


# 1) CSS + 글꼴
css = css.replace("url('../vendor/PretendardVariable.woff2')", f"url(data:font/woff2;base64,{font_b64})")
html = html.replace('<link rel="stylesheet" href="deck.css">', '<style>\n' + css + '\n</style>')

# 2) 검증 결과 (빌드 시점)
results = None
if results_path.exists():
    try:
        results = json.loads(results_path.read_text(encoding='utf-8'))
    except Exception as e:  # 깨진 파일이면 숫자를 보여 주지 않음
        print(f'경고: {results_path} 를 읽지 못했어요 ({e}) → "측정 전"으로 표시', file=sys.stderr)
        results = None
if results is not None:
    keep = {k: results.get(k) for k in ('updated_at', 'suites')}
    payload = json.dumps(keep, ensure_ascii=False).replace('</', '<\\/')
else:
    payload = 'null'
html = html.replace('<script type="application/json" id="results-json">null</script>',
                    f'<script type="application/json" id="results-json">{payload}</script>')

# 3) 백업 시연 캡처 (있으면 넣기)
inlined, missing = [], []


def put_shot(m):
    name = m.group(1)
    f = screens_dir / name
    if f.is_file() and f.suffix.lower() == '.png':
        inlined.append(name)
        return f'src="data:image/png;base64,{base64.b64encode(f.read_bytes()).decode()}" data-src="{name}" data-inlined="1"'
    missing.append(name)
    return m.group(0)


html = re.sub(r'data-src="([a-z0-9\-]+\.png)"', put_shot, html)

# 3-1) 파비콘: shared/brand/favicon.svg (있으면 data URI로 — 한 파일 유지)
icon = repo / 'shared' / 'brand' / 'favicon.svg'
icon_tag = (f'<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,{base64.b64encode(icon.read_bytes()).decode()}">'
            if icon.is_file() else '')
html = html.replace('<!--__ICON__-->', icon_tag)

# 4) 스크립트 인라인 + CSP
html = html.replace('<script src="../vendor/three.min.js"></script>', inline_script(three))
html = html.replace('<script src="../vendor/qrcode.js"></script>', inline_script(qr))
html = html.replace('<script src="deck.js"></script>', inline_script(js))
assert '<script src=' not in html, '인라인되지 않은 외부 스크립트가 남았어요'
csp = ("default-src 'none'; script-src " + ' '.join(hashes) +
       "; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'none';"
       " base-uri 'none'; form-action 'none'; object-src 'none'")
html = html.replace('<!--__CSP__-->', f'<meta http-equiv="Content-Security-Policy" content="{csp}">')

# 5) 쓰기 (+ 예전 산출물 정리)
dist.mkdir(exist_ok=True)
for old in [dist / '안보발표.html', dist / '안보발표.pdf']:
    if old.exists():
        old.unlink()
old_pages = dist / 'pages'
if old_pages.is_dir():
    for p in old_pages.iterdir():
        p.unlink()
    old_pages.rmdir()
out = dist / 'index.html'
out.write_text(html, encoding='utf-8')

# 6) 발표 대본 분량 (노트 기준)
total_syl, total_sil, rows = 0, 0.0, []
for m in re.finditer(r'<section class="scene[^"]*" id="([^"]+)"[^>]*data-title="([^"]*)"[\s\S]*?<aside class="notes">([\s\S]*?)</aside>', html):
    sid, title, note = m.groups()
    sil = sum(float(x) for x in re.findall(r'\[침묵\s*([\d.]+)초\]', note))
    spoken = re.sub(r'\[[^\]]*\]', ' ', note)
    syl = len(re.findall(r'[가-힣]', spoken)) + len(re.findall(r'[A-Za-z]+', spoken)) * 2 + len(re.findall(r'\d', spoken))
    total_syl += syl; total_sil += sil
    rows.append((sid, title, syl, sil))

print(f'{out}  {out.stat().st_size / 1e6:.1f} MB')
print(f'  결과: {"reports/results.json 읽음" if results is not None else "results.json 없음 → 측정 전 표시"}'
      + (f' (suites {len(results.get("suites") or [])}개)' if results else ''))
print(f'  캡처: 넣음 {len(inlined)}장, 없음 {len(missing)}장(화면 준비 중 틀로 표시)')
print('  대본 분량(약 6음절/초):')
for sid, title, syl, sil in rows:
    print(f'    {sid:12s} {syl:4d}음절 ≈ {syl / 6:5.1f}초 + 침묵 {sil:.0f}초  {title}')
print(f'  합계 {total_syl}음절 ≈ 말하기 {total_syl / 6:.0f}초 + 침묵 {total_sil:.0f}초 = {total_syl / 6 + total_sil:.0f}초 / 180초')
