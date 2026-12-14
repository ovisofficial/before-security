#!/usr/bin/env bash
# BEFORE 최종 기획서 빌드: DOCX 생성(결과 파일 자동 반영) → ZIP 폴더 항목 제거 → PDF 변환
# 사용: bash prd/build.sh   (reports/results.json을 갱신한 뒤 다시 실행하면 24·25·26·29장이 바뀐다)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/prd/dist"
DOCX="$DIST/BEFORE_PRD.docx"

node "$ROOT/prd/build_prd.js"

# Word가 클라우드 공동 편집에서 폴더 항목이 있는 파일을 거부한 적이 있어 제거
if command -v zip >/dev/null 2>&1; then zip -d "$DOCX" '*/' >/dev/null 2>&1 || true; fi

SKILL_SOFFICE="/root/.claude/skills/synced/9d24aa3f-d38c-4076-9695-a37e0506509d_7ff59d7c-882d-43f1-acb0-8c2f0572c118/docx/scripts/office/soffice.py"
if [ -f "$SKILL_SOFFICE" ]; then
  python3 "$SKILL_SOFFICE" --headless --convert-to pdf --outdir "$DIST" "$DOCX"
elif command -v soffice >/dev/null 2>&1; then
  soffice --headless --convert-to pdf --outdir "$DIST" "$DOCX"
else
  echo "LibreOffice(soffice)가 없어 PDF를 만들지 못했습니다. 기존 PDF는 결과 파일과 다를 수 있습니다." >&2
  exit 2
fi

if command -v pdfinfo >/dev/null 2>&1; then
  echo "PDF: $(pdfinfo "$DIST/BEFORE_PRD.pdf" | awk '/^Pages:/{print $2}') pages"
fi
