#!/usr/bin/env bash
# 개발·테스트용 서버: 배포와 같은 경로 구조(/m/, /command/, /shared/, /deck/, /v1/ …)를 심볼릭 링크로 만들어 띄웁니다.
# 사용: bash tools/dev_server.sh [포트=8090]   → http://127.0.0.1:8090/m/ , /command/ , /start/
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; PORT="${1:-8090}"
DEV="${DEV_ROOT:-${TMPDIR:-/tmp}/before-devroot}"
rm -rf "$DEV" && mkdir -p "$DEV"
[ -d "$ROOT/apps/web" ] && for f in "$ROOT"/apps/web/* ; do ln -s "$f" "$DEV/$(basename "$f")"; done
ln -s "$ROOT/apps/mobile" "$DEV/m"; ln -s "$ROOT/apps/command" "$DEV/command"; ln -s "$ROOT/shared" "$DEV/shared"
[ -d "$ROOT/deck/dist" ] && ln -s "$ROOT/deck/dist" "$DEV/deck"
[ -d "$ROOT/prd/dist" ] && ln -s "$ROOT/prd/dist" "$DEV/prd"
ln -s "$ROOT/app" "$DEV/v1"; ln -s "$ROOT/legacy" "$DEV/legacy"
echo "devroot: $DEV  →  http://127.0.0.1:$PORT/"
exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DEV"
