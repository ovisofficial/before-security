#!/usr/bin/env bash
# 배포용 폴더(site/)를 만듭니다. 개발용 tests/, tools/, README는 빼고 앱에 필요한 파일만 담습니다.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf site && mkdir -p site
cp -r index.html app.js risk.js app.css config.js sw.js manifest.webmanifest icons vendor site/
touch site/.nojekyll
# 안전장치: config.js에 든 키(JWT)를 풀어 보고 관리자 키(service_role)나 비밀 키(sb_secret_)면 중단
python3 - site/config.js <<'PY'
import sys, re, base64, json
t = open(sys.argv[1], encoding='utf-8').read()
if re.search(r"sb_secret_[A-Za-z0-9_-]+", t): sys.exit("config.js에 비밀 키(sb_secret_)가 있습니다. 배포를 멈춥니다.")
for tok in re.findall(r"eyJ[\w-]+\.([\w-]+)\.[\w-]+", t):
    role = json.loads(base64.urlsafe_b64decode(tok + '=' * (-len(tok) % 4))).get('role')
    if role == 'service_role': sys.exit("config.js에 service_role 키가 있습니다. 배포를 멈춥니다.")
PY
echo "site/ 준비 완료:"; du -sh site; find site -type f | sort
