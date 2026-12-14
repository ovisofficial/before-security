# AGENTS.md — BEFORE 작업 인수인계 (Codex 등 다른 코딩 에이전트용)

이 파일은 Claude Code에서 진행하던 작업을 다른 에이전트가 그대로 이어받기 위한 문서입니다.
작업 전에 이 파일 → `ARCHITECTURE.md`(계약·규칙) → `GUIDE.md`(운영·배포) 순서로 읽으세요.

## 0. 절대 규칙 (어기면 안 됨)
- `service_role`, `sb_secret_…`, DB 비밀번호 등 비공개 키를 코드·저장소·로그에 절대 넣지 않는다. 클라이언트는 `app/config.js`의 publishable 키만 쓴다.
- 실제 비밀번호·인증번호·주민등록번호·금융정보를 요청·저장하지 않는다. 노출은 "유형"만 기록한다.
- 클라이언트가 보낸 role 값으로 관리자 권한을 인정하지 않는다(역할은 서버 memberships에서만).
- 측정·실행하지 않은 숫자(성능, 테스트 통과 수 등)를 만들지 않는다. 결과는 `reports/results.json`에만 기록하고, 기록은 `python3 tools/set_result.py <suite_id> <passed> <total>`로 실제 실행 결과만 옮긴다.
- "안전합니다", WCAG 준수·보안 인증 주장 금지. 실제 배포·접속 확인 전에는 "완료"라고 쓰지 않는다.
- 시연은 가상 데이터("하루마켓", '훈련 시나리오 · 가상 데이터' 표시)만 쓴다.
- v2(한번더) 테이블 `teams/members/items/join_attempts`와 `app/`(=/v1/)는 건드리지 않는다. `legacy/`는 보존본이라 수정 금지.
- 커밋 전 항상 `bash tools/check_secrets.sh .` 통과 확인.

## 1. 현재 상태 (2026-12-14 18:45 KST 기준, 브랜치 `work/before-mvp`)
| 영역 | 상태 | 근거 |
|---|---|---|
| DB v3 (`supabase/before_v3.sql`) | 작성 완료, 로컬 시험 358/358 통과 | `python3 tests/db/rls_v3_test.py` |
| **실제 Supabase에 v3 적용** | **아직 안 됨 (사용자가 SQL Editor에서 실행해야 함)** | `/rest/v1/exposure_types` → PGRST205 |
| 공통 코어 `shared/` (엔진·그래프·데이터층·디자인 시스템) | 완료, 단위 시험 115/115 | `node --test tests/unit/` |
| BEFORE Mobile `apps/mobile` (/m/) | 완료(백업 모드 기준) 65/65 | `node tests/e2e/mobile_mock.js` |
| BEFORE Command `apps/command` (/command/) | 완료(백업 모드 기준) 41/41 | `node tests/e2e/command_mock.js` |
| PC↔휴대폰 통합(백업 모드) | 66/66 | `node tests/e2e/before_mock.js` |
| 웹사이트 `apps/web` (/), 시연 진입 `apps/web/start` (/start/) | 완료, axe 0 | `BASE=http://127.0.0.1:8092/ node tests/e2e/web_site.js` |
| 발표 자료 `deck/` (/deck/) | 완료, 13쪽 PDF, 대본 132초/180초 | `python3 deck/build.py && node deck/export-pdf.js && node deck/test-deck.js` |
| 기획서 PRD `prd/` (/prd/) | 30개 절, 51쪽 DOCX+PDF, results.json에서 결과 자동 반영 | `bash prd/build.sh` |
| 운영 가이드 | `GUIDE.md` | — |
| 실서버 시험 스크립트 | 작성됨, **미실행**(v3 미적용) | `tests/e2e/before_live.js`, `tests/db/live_v3_security.py` |
| 배포 | `main`을 3bfd706으로 올려 CI 배포 실행 중이었음(run 49257228639). 결과 확인 필요 | `gh run list` |

중단된 작업(사용량 부족으로 멈춤 — 파일 변경 없이 중단됨):
- DB/공통 코어 적대적 검증(SQL 공격 시나리오 추가, `shared/data.js` RPC 인자 ↔ SQL 계약 대조)
- `tests/e2e/before_live_ui.js`(실제 앱 화면으로 실서버 PC↔휴대폰 시험) 작성
- 성능·접근성 측정 보고서(`tools/measure.js`, `reports/perf_a11y.md`)
- 발표 대본(`deck/SCRIPT.md`)의 버튼 이름 ↔ 실제 앱 화면 이름 대조

## 2. 남은 일 (우선순위 순)
1. **배포 확인**: `gh run list --repo ovisofficial/before-security --limit 3`. 실패면 로그(`gh run view <id> --log-failed`)를 보고 고친다. 성공이면 아래 주소가 200인지 확인:
   `https://ovisofficial.github.io/before-security/` + `""`, `start/`, `m/`, `command/`, `deck/`, `prd/`, `v1/`, `version.json`
2. **사용자가 v3 SQL 적용 후** (확인: `curl -s "https://nmfxgbdyqivvatbisadm.supabase.co/rest/v1/exposure_types?select=code" -H "apikey: <publishable key>"`가 PGRST205가 아니면 적용됨):
   - `node tests/e2e/before_live.js` → 실서버 두 기기 동기화·권한·지연 측정(결과 `reports/live_sync.json`) → `python3 tools/set_result.py e2e_live <통과> <전체>`
   - `python3 tests/db/live_v3_security.py --skip-limits` → `python3 tools/set_result.py db_live <통과> <전체>`
   - 실패하면 `shared/data.js`의 RPC 이름·인자(`p_*`)를 `supabase/before_v3.sql`과 대조해 고친다.
3. 실제 앱 화면으로 실서버 시험: `tests/e2e/before_mock.js`를 바탕으로 `tests/e2e/before_live_ui.js` 작성(브라우저 컨텍스트 2개, `?backend=mock` 없이). 실행 결과만 기록.
4. 이전 버전 회귀: `python3 app/tests/live_supabase_test.py`, `BASE=https://ovisofficial.github.io/before-security/v1/ node app/tests/live_realtime_e2e.js` → `set_result.py v1_live …`
5. `deck/SCRIPT.md`·발표 노트의 버튼 이름을 실제 앱 라벨과 맞추기(앱을 `?backend=mock`으로 직접 따라가며 확인).
6. 결과 반영 재생성: `python3 deck/build.py && node deck/export-pdf.js` (deck/dist는 gitignore, CI가 빌드), `bash prd/build.sh` (prd/dist는 커밋 필요).
7. 배포: 아래 4절 절차.
8. 최종 보고(`ARCHITECTURE.md` 바깥, 사용자 지시 형식): 실제 결과물, 발전한 점, 디자인 결정과 이유, 구현 기능, 테스트 결과와 증거, 접속 주소, 발견한 문제, 미구현, 상용화 전 필요한 검증, 다음 단계 + 100점 자체 평가(`reports/results.json`의 `rubric`에 기록하면 PRD에 반영됨). 인증·권한·실데이터 동기화에 중대한 문제가 있으면 점수와 무관하게 "출시 준비 미완료".

알려진 개선점(선택): Command 상세에서 과제가 많을 때 왼쪽 열 빈 공간, 관계망에서 열을 건너뛰는 선 정리, Mobile에 노출 정보 수정 화면 없음, 실제 기기·스크린리더 시험 없음, 발표 index.html이 스크린샷 내장으로 약 8MB.

## 3. 로컬 실행
```bash
bash tools/dev_server.sh 8090          # http://127.0.0.1:8090/ (/, /m/, /command/, /deck/, /prd/, /v1/, /shared/)
# 백업 모드(서버 없이 한 브라우저 안에서): /command/?backend=mock&as=admin , /m/?backend=mock&as=minji
node --test tests/unit/
python3 tests/db/rls_v3_test.py         # 로컬 PostgreSQL 16 필요 (pg_ctlcluster 16 main start)
node tests/e2e/mobile_mock.js && node tests/e2e/command_mock.js && node tests/e2e/before_mock.js
node tools/capture_screens.js           # 발표·웹사이트용 스크린샷 12장 → apps/web/assets/screens/
bash tools/build_all.sh /tmp/site/before-security   # 배포본과 같은 빌드
```

## 4. 배포 방법
- `main`에 push → `.github/workflows/deploy.yml`: 비밀 검사 → 단위·DB·화면 시험 → `tools/build_all.sh docs` → docs/ 커밋 → GitHub Pages(main /docs).
- CI 배포 봇이 `main`에 "배포: …" 커밋을 추가하므로, 작업 브랜치에서 올릴 때는:
  `git fetch origin main && git merge origin/main` (충돌 시 `docs/`는 `origin/main` 쪽 선택) → `git push origin HEAD:main`
- 배포가 진행 중일 때 main에 push하지 말 것(봇의 push가 거절될 수 있음).
- 되돌리기: Actions → "테스트 후 자동 배포" → Run workflow → ref에 예전 커밋.
- Netlify(https://thriving-buttercream-0cd4a5.netlify.app/): 기존 사이트에 이 저장소 연결 필요(사용자 계정 작업). `netlify.toml`이 docs/ 게시 + 루트 → /deck/ 이동을 설정함. 자세한 절차는 `GUIDE.md` 5절.

## 5. 저장소 구조
`apps/web`(/) · `apps/mobile`(/m/) · `apps/command`(/command/) · `shared/`(공통 디자인·엔진·데이터층) · `deck/`(/deck/) · `prd/`(/prd/) · `app/`(이전 버전 한번더 = /v1/) · `legacy/`(보존본) · `supabase/`(v3 SQL·롤백·README) · `tests/`(unit, db, e2e) · `tools/`(빌드·개발 서버·비밀 검사·결과 기록) · `reports/`(결과·검수 보고서·스크린샷) · `research/`(근거 자료)
