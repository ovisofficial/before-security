#!/usr/bin/env bash
# BEFORE 통합 빌드: 각 산출물을 독립 폴더에서 가져와 배포 폴더(기본 docs/)를 만든다.
#   apps/web/      → /            소개 웹사이트 (+ /start/ 시연 진입)
#   apps/mobile/   → /m/          BEFORE Mobile (PWA)
#   apps/command/  → /command/    BEFORE Command (PC)
#   shared/        → /shared/     디자인 시스템·엔진·데이터 계층
#   deck/          → /deck/       HTML 발표 (+ PDF)
#   prd/           → /prd/        최종 기획서
#   app/           → /v1/         한번더 v1 (보존)
#   legacy/        → /legacy/     이전 버전 스냅샷 (보존)
# 사용: bash tools/build_all.sh [출력폴더]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${1:-$ROOT/docs}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
need() { [ -e "$ROOT/$1" ] || { echo "빌드 중단: $1 이(가) 없습니다"; exit 1; }; }

# 1) 소개 웹사이트(루트)
need apps/web/index.html
cp -r "$ROOT/apps/web/." "$TMP/"
#   - 시험 결과(있으면): 웹사이트 '검증' 섹션이 ./results.json으로 읽는다
if [ -f "$ROOT/reports/results.json" ]; then cp "$ROOT/reports/results.json" "$TMP/results.json"; fi

# 2) 앱과 공용 계층
need apps/mobile/index.html; need apps/command/index.html; need shared/engine.js
mkdir -p "$TMP/m" "$TMP/command" "$TMP/shared"
cp -r "$ROOT/apps/mobile/." "$TMP/m/"
cp -r "$ROOT/apps/command/." "$TMP/command/"
( cd "$ROOT/shared" && tar --exclude='README.md' --exclude='*.stub.js' -cf - . ) | ( cd "$TMP/shared" && tar -xf - )

# 3) 발표 (단일 HTML) + PDF가 있으면 함께
if [ -f "$ROOT/deck/build.py" ]; then (cd "$ROOT/deck" && python3 build.py >/dev/null); fi
need deck/dist/index.html
mkdir -p "$TMP/deck" && cp -r "$ROOT/deck/dist/." "$TMP/deck/"

# 4) 기획서
if [ -d "$ROOT/prd/dist" ]; then mkdir -p "$TMP/prd" && cp -r "$ROOT/prd/dist/." "$TMP/prd/"; fi

# 5) 한번더 v1 (보존): 기존 빌드 스크립트 사용(비밀 키 검사 포함)
(cd "$ROOT/app" && bash tools/build_site.sh >/dev/null)
mkdir -p "$TMP/v1" && cp -r "$ROOT/app/site/." "$TMP/v1/"
rm -f "$TMP/v1/.nojekyll"

# 6) 레거시 스냅샷
mkdir -p "$TMP/legacy" && cp -r "$ROOT/legacy/." "$TMP/legacy/"

# 7) 호환 경로
#   - 구 /about/ → 루트
mkdir -p "$TMP/about"
cat > "$TMP/about/index.html" <<'EOF'
<!DOCTYPE html><html lang="ko"><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=../"><link rel="canonical" href="../"><title>BEFORE</title><p><a href="../">BEFORE 소개 페이지로 이동</a></p></html>
EOF
#   - 루트의 구 서비스워커(한번더 v1, 캐시 ib-*)를 퇴역시키는 kill switch
cat > "$TMP/sw.js" <<'EOF'
// 이 경로(/sw.js)에는 예전 한번더 앱의 서비스워커가 등록돼 있었습니다.
// 새 버전에서는 루트에 서비스워커가 필요 없으므로, 예전 캐시를 지우고 스스로 등록을 해제합니다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ib-')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
EOF

# 8) 배포 정보(비밀 정보 없음)
SHA="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null || echo local)"
printf '{"commit":"%s","built_at":"%s"}\n' "$SHA" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$TMP/version.json"
touch "$TMP/.nojekyll"

# 9) 최종 비밀 정보 검사(배포 폴더 전체)
bash "$ROOT/tools/check_secrets.sh" "$TMP"

# 10) 교체
rm -rf "$OUT" && mkdir -p "$OUT" && cp -r "$TMP/." "$OUT/"
echo "빌드 완료 → $OUT ($SHA)"
