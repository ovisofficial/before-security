#!/usr/bin/env bash
# 저장소/배포 폴더에 비밀 정보가 섞였는지 검사합니다. 하나라도 걸리면 실패(배포 중단).
# 브라우저 공개용 publishable(anon) 키는 허용, secret·service_role·토큰·비밀번호는 차단.
set -uo pipefail
DIR="${1:-.}"
EXC=(--exclude-dir=.git --exclude-dir=node_modules --exclude-dir=vendor --exclude=axe.min.js --exclude=check_secrets.sh --exclude=build_site.sh --exclude=live_supabase_test.py)
PAT='sb_secret_[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|pst-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?://[^ :]+:[^ @]+@'
HITS=$(grep -rIlE "${EXC[@]}" "$PAT" "$DIR" 2>/dev/null)
# service_role JWT: eyJ... 토큰을 풀어 role 확인
JWT=$(grep -rIohE "${EXC[@]}" 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}' "$DIR" 2>/dev/null | sort -u)
for t in $JWT; do
  role=$(python3 -c "import base64,json,sys;p=sys.argv[1].split('.')[1];p+='='*(-len(p)%4);print(json.loads(base64.urlsafe_b64decode(p)).get('role',''))" "$t" 2>/dev/null)
  [ "$role" = "service_role" ] && HITS="$HITS"$'\n'"service_role JWT 발견"
done
if [ -n "$(echo "$HITS" | tr -d '[:space:]')" ]; then echo "비밀 정보 의심 — 배포를 멈춥니다:"; echo "$HITS"; exit 1; fi
echo "비밀 정보 검사 통과: $DIR"
