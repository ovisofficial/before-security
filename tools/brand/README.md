# 브랜드 자산 생성기

`shared/brand/`의 심볼·워드마크·파비콘·PNG 아이콘을 다시 만들 때 씁니다(배포에는 포함되지 않음).

```bash
pip install fonttools pillow
python3 tools/brand/wordmark.py shared/vendor/PretendardVariable.woff2 > /tmp/word.txt   # 'BEFORE' 윤곽(굵기 800, 자간 0.04em)
python3 tools/brand/make_brand.py shared/brand /tmp/word.txt                              # SVG + PNG 생성
```

- 심볼: 64 격자, 막대(x13 y12 w9 h40 rx2.5, 잉크 #121417) + 점(cx42 cy32 r10, Clarity Blue #2F54D9).
- `symbol.svg`·`wordmark.svg`는 밝은 배경용(색 고정), `*-inverse.svg`는 어두운 배경용. `favicon.svg`만 `prefers-color-scheme`를 따릅니다.
- `icon-maskable-512.png`는 안전 영역(가운데 80%) 안에 심볼이 62% 크기로 들어갑니다.
