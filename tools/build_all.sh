#!/usr/bin/env bash
# 앱 + 웹사이트 + 발표를 한 번에 빌드해 배포 폴더(기본: docs/)를 만듭니다.
#   app/  → /before-security/        (PWA 앱, 기존 제출 주소)
#   web/  → /before-security/about/  (소개 웹사이트)
#   deck/ → /before-security/deck/   (발표)
# 사용: bash tools/build_all.sh [출력폴더]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${1:-$ROOT/docs}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1) 앱: build_site.sh가 비밀 키 검사 후 app/site 생성
(cd "$ROOT/app" && bash tools/build_site.sh >/dev/null)
cp -r "$ROOT/app/site/." "$TMP/"

# 2) 소개 웹사이트
mkdir -p "$TMP/about" && cp -r "$ROOT/web/." "$TMP/about/"

# 3) 발표: 단일 HTML로 묶기
(cd "$ROOT/deck" && python3 build.py >/dev/null)
mkdir -p "$TMP/deck" && cp "$ROOT/deck/dist/안보발표.html" "$TMP/deck/index.html"
[ -f "$ROOT/deck/dist/안보발표.pdf" ] && cp "$ROOT/deck/dist/안보발표.pdf" "$TMP/deck/한번더_발표.pdf" || true

# 4) 배포 정보(어떤 커밋이 배포됐는지 확인용, 비밀 정보 없음)
SHA="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo local)"
printf '{"commit":"%s","built_at":"%s"}\n' "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$TMP/version.json"
touch "$TMP/.nojekyll"

# 5) 최종 비밀 정보 검사(배포 폴더 전체)
bash "$ROOT/tools/check_secrets.sh" "$TMP"

# 6) 교체(오래된 파일이 남지 않도록 통째로 바꿈)
rm -rf "$OUT" && mkdir -p "$OUT" && cp -r "$TMP/." "$OUT/"
echo "빌드 완료 → $OUT ($SHA)"
