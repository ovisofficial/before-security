# BEFORE 운영 가이드

> 팀이 **시연하고, 고치고, 배포하고, 되돌리고, 서버를 준비할 때** 보는 문서입니다.
> 기준 문서는 [`ARCHITECTURE.md`](ARCHITECTURE.md)이며, 이 문서와 다르면 ARCHITECTURE.md가 우선입니다.

**현재 상태:** BEFORE는 **MVP(시연용 프로토타입)** 입니다. 상용 출시에 필요한 **외부 보안 감사, 개인정보 관련 법률 검토, 실제 사용자 실증, 운영 준비(장애 대응·지원 체계)는 하지 않았습니다.** 출시 준비가 끝난 제품으로 소개하지 마세요.
시연 데이터는 모두 **가상(훈련)** 입니다. 가상 쇼핑몰 "하루마켓"과 가상 직원 "민지"만 쓰고, 실제 사람·회사 이름이나 실제 개인정보(비밀번호·인증번호·주민등록번호·계좌·카드번호)는 어떤 입력란에도 넣지 마세요.

목차
1. [접속 주소](#1-접속-주소)
2. [시연 사용법](#2-시연-사용법)
3. [수정·배포 방법](#3-수정배포-방법)
4. [Supabase v3 적용 절차](#4-supabase-v3-적용-절차)
5. [Netlify 연결 절차](#5-netlify-연결-절차-기존-사이트-유지)
6. [문제 해결](#6-문제-해결)
7. [실서버 점검(수동 워크플로)](#7-실서버-점검수동-워크플로)
8. [이 문서가 확인한 것과 확인하지 못한 것](#8-이-문서가-확인한-것과-확인하지-못한-것)

---

## 1. 접속 주소

> **실제로 접속되는지는 이 문서가 보증하지 않습니다.** 주소별 실제 접속 확인 결과(날짜·HTTP 응답·확인한 사람)는 [`reports/`](reports/)에 기록합니다. 기록이 없거나 오래됐으면 "확인 안 됨"으로 취급하고 [7장](#7-실서버-점검수동-워크플로)의 점검을 돌리세요.

**GitHub Pages 기본 주소:** `https://ovisofficial.github.io/before-security/`

| 경로 | 무엇 | 소스 폴더 | 참고 |
|---|---|---|---|
| [`/`](https://ovisofficial.github.io/before-security/) | 제품 소개 웹사이트 | `apps/web/` | 예전 초대 링크 `/?join=CODE`는 `/v1/?join=CODE`로, 예전 `/about/`은 `/`로 이동 |
| [`/start/`](https://ovisofficial.github.io/before-security/start/) | **시연 진입 화면** (Command 열기 · 휴대폰 QR · 백업 모드) | `apps/web/start/` | 시연은 여기서 시작 |
| [`/m/`](https://ovisofficial.github.io/before-security/m/) | BEFORE Mobile — 직원용 설치형 웹앱(PWA) | `apps/mobile/` | 서비스워커 범위 `/m/` |
| [`/command/`](https://ovisofficial.github.io/before-security/command/) | BEFORE Command — 보안 담당자용 PC 웹앱 | `apps/command/` | |
| [`/deck/`](https://ovisofficial.github.io/before-security/deck/) | HTML 발표자료 (+ PDF가 만들어진 경우 함께) | `deck/` | 기존 제출 경로 유지 |
| [`/prd/`](https://ovisofficial.github.io/before-security/prd/) | 최종 기획서(PRD) 읽기 페이지·DOCX·PDF | `prd/` → `prd/dist/` | `prd/dist/`가 커밋돼 있어야 배포됨(3.5) |
| [`/v1/`](https://ovisofficial.github.io/before-security/v1/) | 이전 버전 **'한번더'** (보존) | `app/` | 자체 서비스워커 `/v1/sw.js` |
| `/legacy/…` | 이전 버전 스냅샷(보존) | `legacy/` | 작성 시점에는 `/legacy/` 자체의 목록 페이지가 없습니다. 아래 하위 경로로 여세요 |
| [`/version.json`](https://ovisofficial.github.io/before-security/version.json) | 지금 배포된 커밋과 빌드 시각 | 자동 생성 | 6장 "버전 확인" 참고 |

`/legacy/` 하위 경로: `legacy/before-prototype/`(BEFORE 프로토타입) · `legacy/netlify-before-deck/`(Netlify에 냈던 BEFORE 발표) · `legacy/hanbeonde-deck/`(한번더 발표) · `legacy/hanbeonde-about/`(한번더 소개 페이지).

**Netlify 주소:** `https://thriving-buttercream-0cd4a5.netlify.app/`
- 기존 사이트에 이 저장소를 연결하면([5장](#5-netlify-연결-절차-기존-사이트-유지)) GitHub Pages와 **같은 `docs/`** 를 게시하고, 루트 `/`는 `/deck/`으로 이동합니다(302, `netlify.toml`). Netlify에 제출했던 것이 발표자료였기 때문입니다. 나머지 경로(`/m/`, `/command/` …)는 같은 이름으로 열립니다.
- **연결은 계정 소유자가 해야 하는 작업**이며, 연결되기 전에는 이 저장소의 변경이 Netlify에 반영되지 않습니다. 연결 여부도 `reports/`에 기록합니다.

모든 내부 링크는 상대 경로라서 GitHub Pages(하위 경로 `/before-security/`)와 Netlify(루트) 양쪽에서 같은 파일이 동작하도록 만들어져 있습니다.

---

## 2. 시연 사용법

### 2.1 준비물
- PC 1대(보안 담당자 역할 — BEFORE Command), 휴대폰 1대(직원 역할 — BEFORE Mobile).
- 두 기기 모두 인터넷 연결. 같은 와이파이일 필요는 없습니다(서버는 Supabase 클라우드). 회사·학교 와이파이가 실시간 연결(WebSocket)을 막으면 휴대폰은 모바일 데이터로 바꾸세요.
- 발표자료 `/deck/`를 같은 PC의 다른 창/탭에 열어 둡니다.
- 시연 전에 `/version.json`으로 배포된 버전이 마지막으로 리허설한 버전과 같은지 확인합니다(6.6).

### 2.2 기기 연결 (실제 서버 모드)
1. **PC**에서 `/start/`를 엽니다 → **Command 열기**.
2. Command 시작 화면에서 **훈련 조직 만들기**(조직 이름만 입력, 예: "하루마켓 보안팀(훈련)").
3. 화면에 **직원 초대 코드와 QR**이 나옵니다(QR 주소 형식: `../m/?join=CODE`). 보안 담당자 코드는 다른 PC를 담당자로 추가할 때만 씁니다 — 발표 화면에 크게 띄우지 마세요.
4. **휴대폰** 카메라로 QR을 찍어 Mobile(`/m/?join=CODE`)을 엽니다 → 표시 이름만 입력(예: "민지") → 참여.
5. 양쪽 화면 위쪽의 **연결 상태**가 "실시간 연결됨"인지 확인합니다. "서버 준비 중"이 보이면 [6.1](#61-서버-준비-중--not_ready)로.

> 처음 쓰는 휴대폰이면 리허설 때 미리 QR로 한 번 참여해 두세요. Mobile은 설치형 웹앱이라 홈 화면에 추가할 수 있지만, 시연에 설치는 필요하지 않습니다.

### 2.3 시연 시나리오 (ARCHITECTURE.md §9 — 가상 훈련)
가상 쇼핑몰 "하루마켓" 직원 "민지"에게 **본인이 요청하지 않은 로그인 승인 요청**(새벽 2:14, 해외 위치, 3번째)이 도착한 상황입니다.

| # | 기기 | 하는 일 | 보여 줄 것 |
|---|---|---|---|
| 1 | 휴대폰 | **검토하기** → 훈련 시나리오 "로그인 승인 요청" 선택(내용 미리 채워짐) | 화면의 "훈련 시나리오 · 가상 데이터" 표시 |
| 2 | 휴대폰 | "지금 하려던 일은?" → **안 했어요** | 의도를 먼저 묻는 구조 |
| 3 | 휴대폰 | 결과 확인 | 불일치 · 핵심 의미 한 문장 · 질문 하나 · 권장 행동 하나("승인하지 말고 거부한 뒤, 보안팀에 알리기"), 반복 요청 신호 |
| 4 | 휴대폰 | 노출 정보 선택(예: 없음 또는 "계정 비밀번호") → **보안팀에 보고** | 저장 상태 "서버에 저장됨" (오프라인이면 "전송 대기") |
| 5 | PC | 사건 목록에 새 사건이 **실시간으로 등장** | 새로고침 없이 나타남 |
| 6 | PC | 사건 상세 → **관계망** | 요청→의도→신호→노출 정보→잠재 피해(가능성)→조치→담당자. 확인됨=실선, 의심=점선 |
| 7 | PC | 확인함 → 엔진이 제안한 **대응 계획** 검토·수정 → **직원에게 보내기** | 노출 유형에 따라 과제 목록이 달라짐 |
| 8 | 휴대폰 | 사건 화면에 **대응 계획 도착** | 과제별 이유·방법·출처 |
| 9 | 휴대폰 → PC | 과제를 직접 한 뒤 **했어요** → PC 타임라인·집계 갱신 | 직원 보고와 담당자 검증이 구분됨 |
| (10) | PC | 과제 검증 → 종결 | 상태 파이프라인 "검증 완료" |

말할 때 주의: 결과는 **규칙 기반 안내**이지 최종 보안 판정이 아닙니다. "안전합니다"라고 말하지 말고, 신호를 못 찾았으면 "찾지 못했다"고 말합니다. 앱에서 "했어요"를 눌러도 외부 조치(비밀번호 변경 등)가 실제로 수행되는 것은 아닙니다.

### 2.4 백업 모드 `?backend=mock` (서버·네트워크 문제 시)
- 주소 끝에 `?backend=mock`을 붙이거나 `/start/`의 **백업 모드**를 누릅니다. 예: `/command/?backend=mock`, `/m/?backend=mock`.
- 화면에 **"백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만"** 이 표시됩니다. 데이터는 그 브라우저의 저장소(localStorage)에만 있고, 같은 브라우저의 탭끼리만 BroadcastChannel로 바뀐 내용이 전달됩니다.
- 그래서 **백업 모드에서는 PC와 휴대폰이 서로 연결되지 않습니다.** 같은 PC의 같은 브라우저에서 Command 창과 Mobile 창(창 폭을 좁히거나 개발자 도구의 기기 화면)을 나란히 띄워 흐름을 보여 주고, 청중에게 "지금은 백업 모드"라고 밝히세요.
- 상태 전이 규칙은 실제 서버와 같은 규칙(`shared/transitions.js`)을 씁니다. 다만 서버의 권한 검사(RLS)는 백업 모드에 없습니다.

### 2.5 시연 후
- 실제 서버 모드로 만든 훈련 조직·사건은 Supabase DB에 남습니다. 감사 기록(audit_events)은 설계상 누구도 수정·삭제할 수 없게 막혀 있습니다. 훈련 데이터 정리 절차는 **아직 정하지 않았습니다(향후 계획)**.
- 리허설을 여러 번 하면 **조직 만들기 제한(사용자당 하루 5개)** 에 걸릴 수 있습니다. 같은 브라우저 = 같은 익명 사용자이므로, 리허설 때 만든 조직을 다시 쓰거나 다른 브라우저 프로필을 쓰세요(6.4).

---

## 3. 수정·배포 방법

### 3.1 저장소 구조
| 폴더 | 내용 | 배포 경로 |
|---|---|---|
| `apps/web/` | 제품 소개 웹사이트, `start/` 시연 진입 화면 | `/`, `/start/` |
| `apps/mobile/` | BEFORE Mobile (PWA: `manifest.webmanifest`, `sw.js`) | `/m/` |
| `apps/command/` | BEFORE Command | `/command/` |
| `shared/` | 디자인 토큰·컴포넌트, 엔진(`engine.js`), 상태 전이, 데이터 계층(`data.js`·`mock.js`), 설정(`config.js`), 출처(`sources.js`) | `/shared/` (`README.md`, `*.stub.js`는 배포 제외) |
| `deck/` | 발표 원본 `deck/src/`, 묶기 스크립트 `build.py`, PDF 스크립트 `export-pdf.js` (`deck/dist/`는 자동 생성·커밋하지 않음) | `/deck/` |
| `prd/` | 최종 기획서 원본과 `build.sh`, 결과물 `prd/dist/` | `/prd/` |
| `app/` | 이전 버전 '한번더' v1 (보존, 자체 테스트 `app/tests/`) | `/v1/` |
| `legacy/` | 이전 버전 스냅샷 (지우지 않음) | `/legacy/…` |
| `supabase/` | `before_v3.sql`(적용), `before_v3_rollback.sql`(되돌리기) | 배포 안 함 — SQL Editor에서 수동 적용(4장) |
| `tests/` | `unit/`(엔진·전이·백업 모드), `db/`(권한 RLS), `e2e/`(화면·동기화) | 배포 안 함 |
| `tools/` | `build_all.sh`(통합 빌드), `dev_server.sh`(로컬 미리보기), `check_secrets.sh`(비밀 정보 검사) | 배포 안 함 |
| `docs/` | **자동 생성 배포본.** 직접 고치지 마세요(다음 배포 때 덮어씀) | GitHub Pages가 그대로 게시 |
| `reports/` | 테스트·접속 확인 결과 기록 | 배포 안 함 |

### 3.2 로컬에서 미리 보기
```bash
# 배포와 같은 경로 구조(/, /start/, /m/, /command/, /shared/, /deck/, /prd/, /v1/, /legacy/)를 심볼릭 링크로 만들어 띄움
bash tools/dev_server.sh 8090
# → http://127.0.0.1:8090/start/ , /m/ , /command/ , /m/?backend=mock
```
- `dev_server.sh`는 저장소 파일을 **링크**하므로 파일을 저장하고 새로고침하면 바로 반영됩니다(빌드 불필요).
- `/deck/`과 `/prd/`는 `deck/dist/`, `prd/dist/`가 있을 때만 열립니다. 발표를 미리 보려면 먼저 `python3 deck/build.py`를 실행하세요.
- 서버는 `127.0.0.1`에만 열리므로 **휴대폰에서는 접속할 수 없습니다.** 휴대폰 확인은 배포된 주소에서 하거나, PC에서 개발자 도구의 기기 화면 + 백업 모드로 하세요.
- Mobile의 서비스워커가 예전 파일을 보여 주면 개발자 도구 → Application → Service Workers에서 "Update on reload"를 켜세요.

배포본과 똑같이 만들어 확인하려면(비밀 정보 검사 포함):
```bash
bash tools/build_all.sh /tmp/before-preview && python3 -m http.server 8000 --bind 127.0.0.1 --directory /tmp/before-preview
```

로컬 테스트(배포 전 CI와 같은 것):
```bash
node --test tests/unit/                      # 엔진·상태 전이·백업 모드 단위 테스트
sudo python3 tests/db/rls_v3_test.py         # 로컬 PostgreSQL에서 v3 권한(RLS)·RPC 테스트
npm install && npx playwright install chromium
(DEV_ROOT=/tmp/before-devroot bash tools/dev_server.sh 8090 &) ; for t in tests/e2e/*_mock.js; do node "$t"; done
bash tools/check_secrets.sh .                # 비밀 정보 검사
```

### 3.3 배포 흐름 (main에 push → 테스트 → 빌드 → docs/ → GitHub Pages)
워크플로: `.github/workflows/deploy.yml` — Actions 화면 이름 **"테스트 후 자동 배포"**.

1. **`main`에 push**합니다(GitHub 웹에서 파일을 고쳐 Commit 해도 같음).
   - 다음 경로가 바뀐 push만 배포를 시작합니다: `apps/`, `shared/`, `deck/`, `prd/`, `app/`, `legacy/`, `supabase/`, `tests/`, `tools/`, `package.json`, `deploy.yml`. 이 문서(`GUIDE.md`), `README.md`, `reports/`, `research/`만 바꾼 push는 배포를 시작하지 않습니다.
   - 작업 브랜치(예: `work/before-mvp`)에 push해도 배포되지 않습니다. `main`에 병합해야 배포됩니다.
2. **배포 전 테스트**(job "배포 전 테스트"): 비밀 정보 검사 → 단위 테스트(`tests/unit/*.mjs`가 있으면) → 로컬 PostgreSQL 권한 테스트(v1 `app/tests/rls_test.py` + v3 `tests/db/rls_v3_test.py`가 있으면) → Playwright 화면·기능 테스트(v1 테스트 + `tests/e2e/*_mock.js`).
   - **하나라도 실패하면 배포하지 않습니다.** 기존 사이트가 그대로 유지됩니다.
3. **빌드 후 배포**(job "빌드 후 배포"):
   - 발표 PDF 만들기(`deck/build.py` + `deck/export-pdf.js`). PDF가 실패해도 HTML 발표는 배포됩니다.
   - `bash tools/build_all.sh docs` — 위 표대로 각 폴더를 모아 `docs/`를 새로 만들고, 루트 `sw.js`(kill switch)·`version.json`·`.nojekyll`을 생성한 뒤 **배포 폴더 전체를 다시 비밀 정보 검사**합니다. 필수 파일(`apps/web/index.html`, `apps/mobile/index.html`, `apps/command/index.html`, `shared/engine.js`, `deck/dist/index.html`)이 없으면 빌드가 멈추고 배포하지 않습니다.
   - `github-actions[bot]`이 `docs/`만 커밋해 `main`에 push → **GitHub Pages(main 브랜치 `/docs`)** 가 그 커밋을 게시합니다.
4. **배포 확인**: 실제 주소의 `version.json`이 새 커밋으로 바뀔 때까지 최대 10분 기다립니다. 10분 안에 안 바뀌면 경고만 남깁니다(실패 처리 안 함). 바뀌면 `/`, `/m/`, `/command/`, `/start/`, `/deck/`, `/prd/`, `/v1/`, `/shared/engine.js`, `/m/manifest.webmanifest`가 HTTP 200인지 확인하고, 하나라도 아니면 실패로 표시합니다(이미 게시된 뒤이므로 사이트는 바뀐 상태 — 원인을 고쳐 다시 push하거나 3.6으로 되돌리세요).
5. Netlify가 연결돼 있으면 Netlify도 같은 `main`의 `docs/`를 게시합니다.

배포에 걸리는 시간은 이 구조에서 측정하지 않았습니다. Actions 실행 화면에서 직접 확인하세요.

### 3.4 발표자료 수정
- **발표 화면 안의 편집 기능(있는 경우)으로 고친 내용은 배포가 아닙니다.** 그 브라우저의 화면만 바뀌고 저장소와 배포 주소에는 반영되지 않습니다. 편집 기능으로 내려받은 HTML 파일도 그대로는 배포되지 않습니다.
- 배포하려면:
  1. `deck/src/`의 원본을 고칩니다(편집 기능에서 바꾼 문구가 있으면 원본으로 옮겨 적습니다).
  2. 로컬 확인: `python3 deck/build.py` → `bash tools/dev_server.sh 8090` → `http://127.0.0.1:8090/deck/`.
  3. `deck/src/`의 변경을 커밋해 `main`에 push → 3.3 흐름으로 테스트·빌드·배포. CI가 `deck/dist/`를 다시 만들므로 **`deck/dist/`는 커밋하지 않습니다**(`.gitignore`에 들어 있음).
- PDF는 배포 때 자동으로 만들어 `/deck/` 폴더에 함께 올라갑니다(실패하면 HTML만 배포).

### 3.5 기획서(PRD) 다시 만들기
- CI는 PRD를 다시 만들지 않습니다. `tools/build_all.sh`는 커밋된 **`prd/dist/`를 그대로 복사**만 합니다.
- 순서: `prd/`의 원본 수정 → `bash prd/build.sh`(DOCX·PDF·읽기 페이지를 `prd/dist/`에 생성) → 결과를 열어 확인 → **원본과 `prd/dist/`를 함께 커밋**해 `main`에 push.
- `prd/dist/`가 없으면 `/prd/`가 배포되지 않고, 배포 확인 단계의 `/prd/` 200 검사가 실패합니다.
- `prd/build.sh`의 필요 도구와 옵션은 그 스크립트 머리말을 따르세요.

### 3.6 되돌리기
1. **소스까지 되돌리기(권장):** `git revert <문제 커밋>` 후 `main`에 push → 테스트·재배포가 자동으로 돕니다.
2. **배포만 잠깐 예전 버전으로:** Actions → **테스트 후 자동 배포** → **Run workflow** → `ref`에 커밋 SHA·태그·브랜치 입력 → 실행.
   - "배포 전 테스트"는 그 `ref`의 코드로 돌고, 통과하면 `main`을 기준으로 `apps/ shared/ deck/ prd/ app/ legacy/` 폴더만 그 `ref`의 것으로 바꿔 빌드합니다. 그 `ref`에 없는 폴더는 현재 것을 쓰고, `tools/`(빌드 스크립트)는 항상 현재 `main`의 것을 씁니다.
   - 소스 기록은 바뀌지 않습니다. `docs/`에 "배포: <ref> 빌드 결과 갱신" 커밋만 남습니다. **다음에 누가 `main`에 push하면 다시 최신 버전이 배포**되므로, 오래 유지하려면 1번(revert)을 하세요.
   - **BEFORE 재편 이전 버전**(예: 제출 보존 브랜치 `release/v1.0-submit`)을 `ref`로 넣으면 맞지 않습니다: 예전 `deck/build.py`는 `deck/dist/안보발표.html`을 만들고, 현재 `tools/build_all.sh`는 `deck/dist/index.html`을 요구하므로 빌드가 멈춥니다(이 경우 배포되지 않고 기존 사이트 유지). 제출 당시 한번더 앱과 발표는 이미 `/v1/`과 `/legacy/hanbeonde-deck/`에 보존돼 있습니다.
3. **보존 브랜치:** 제출 시점 소스는 브랜치 **`release/v1.0-submit`** 에 고정해 두었습니다(기존 README 기준 — 원격 존재 여부는 GitHub의 Branches 화면에서 확인). 지우거나 덮어쓰지 마세요. 큰 변경 전에는 표시를 남기세요:
   ```bash
   git branch release/v2.0-mvp && git push origin release/v2.0-mvp   # 이름은 예시
   ```
4. 어느 시점이 배포됐는지는 `git log -- docs`(배포 커밋 메시지에 빌드한 커밋 SHA가 들어 있음)와 `/version.json`으로 확인합니다.
5. Netlify가 연결된 뒤에는 Netlify 화면의 Deploys 목록에서 이전 게시본을 다시 게시하는 방법도 있습니다(Netlify 쪽만 바뀜).

---

## 4. Supabase v3 적용 절차

> `supabase/README_v3.md`가 있으면 **그 문서가 우선**입니다. 아래는 `supabase/before_v3.sql`·`before_v3_rollback.sql`의 머리말과 ARCHITECTURE.md §4를 요약한 것입니다.

### 4.1 무엇이 바뀌나
- 한번더 v2 객체(`teams`, `members`, `items`, `join_attempts`와 그 함수)는 **건드리지 않습니다.** v3는 새 테이블 11개와 `before_*` 함수, 권한(RLS) 정책, 실시간(Realtime) 등록, 노출 정보 유형 6종 시드만 추가합니다.
- 파일 전체가 **한 트랜잭션**이라 중간에 실패하면 아무것도 바뀌지 않습니다. **여러 번 실행해도 결과가 같도록**(이미 있으면 건너뛰거나 같은 정의로 교체) 만들어져 있습니다. 로컬 테스트(`tests/db/rls_v3_test.py`)가 2회 적용을 검사합니다.
- 같은 이름의 "다른" 테이블(예: 다른 앱이 만든 `public.profiles`)이 이미 있으면 아무것도 바꾸지 않고 멈춥니다.

### 4.2 적용 전
1. 로컬 테스트가 통과했는지 확인: `sudo python3 tests/db/rls_v3_test.py` (CI의 "배포 전 테스트"에서도 실행됩니다).
2. Supabase 대시보드에 **프로젝트 소유자(또는 SQL 실행 권한이 있는 사람)** 로 로그인합니다.
3. Authentication 설정에서 **익명 로그인(Anonymous sign-ins)** 이 켜져 있는지 확인합니다(BEFORE는 이메일·비밀번호 없이 익명 로그인 + 표시 이름만 씁니다. 한번더 v1도 같은 방식).

### 4.3 적용
1. Supabase 대시보드 → 해당 프로젝트 → **SQL Editor** → 새 쿼리.
2. `supabase/before_v3.sql` **전체**를 붙여넣고 **Run**.
3. 오류 없이 끝났는지 확인합니다. 오류가 나면 아무것도 바뀌지 않았으므로, 오류 메시지를 그대로 기록해 개발 담당에게 전달합니다.
4. **확인 쿼리**를 실행합니다(`supabase/README_v3.md`에 공식 확인 쿼리가 있으면 그것을 쓰세요):
   ```sql
   select
     (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and obj_description(c.oid, 'pg_class') like 'BEFORE v3:%')                     as v3_tables,
     (select bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r'
         and obj_description(c.oid, 'pg_class') like 'BEFORE v3:%')                     as rls_on_all,
     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'before\_%')                      as before_functions,
     (select count(*) from public.exposure_types)                                       as exposure_types,
     (select count(*) from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename in ('incidents','incident_events','incident_exposures','response_tasks','memberships')) as realtime_tables,
     (select count(*) from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon','authenticated')
         and privilege_type in ('INSERT','UPDATE','DELETE')
         and table_name in ('organizations','org_invites','profiles','memberships','incidents','incident_events',
                            'exposure_types','incident_exposures','response_tasks','audit_events','org_join_attempts')) as client_write_grants;
   ```
   기대값:
   | 열 | 기대값 | 의미 |
   |---|---|---|
   | `v3_tables` | 11 | v3 테이블이 모두 있음 |
   | `rls_on_all` | true | 모든 v3 테이블에 행 단위 보안(RLS)이 켜짐 |
   | `before_functions` | 0보다 큼 (작성 시점 파일 기준 31) | `before_*` 함수가 만들어짐. 파일이 바뀌면 숫자가 달라질 수 있음 |
   | `exposure_types` | 6 | 노출 정보 유형 시드 |
   | `realtime_tables` | 5 | 실시간 동기화 대상 테이블 등록 |
   | `client_write_grants` | 0 | 클라이언트(anon·authenticated)에 직접 쓰기 권한 없음 — 쓰기는 RPC로만 |

   이 쿼리와 기대값은 로컬 PostgreSQL 16 + Supabase 흉내(`app/tests/supabase_stub.sql`)에서 확인했습니다. 실제 Supabase에서의 결과는 적용한 사람이 `reports/`에 기록하세요.
5. 앱 확인: `/command/`를 새로고침해 "서버 준비 중"이 사라지는지 봅니다. 1분이 지나도 그대로면 SQL Editor에서 `notify pgrst, 'reload schema';`를 한 번 실행해 API 스키마 캐시를 새로 읽게 합니다.
6. [7장](#7-실서버-점검수동-워크플로)의 실서버 점검을 실행해 결과를 `reports/`에 남깁니다.

### 4.4 되돌리기
- SQL Editor에서 `supabase/before_v3_rollback.sql` 전체를 붙여넣고 Run. 이미 지워진 상태에서 다시 실행해도 오류 없이 끝나도록 만들어져 있습니다.
- **v3 데이터(조직·사건·감사 기록 등)가 모두 사라집니다.** 필요하면 먼저 테이블별로 CSV로 내보내세요.
- v2(한번더) 객체, `pgcrypto` 확장, `supabase_realtime` publication 자체는 지우지 않습니다. CASCADE를 쓰지 않으므로 다른 객체가 v3에 의존하면 오류로 멈추고 아무것도 지우지 않습니다. v3가 만들지 않은 같은 이름의 테이블이 있어도 멈춥니다.
- 롤백 후 앱은 "서버 준비 중"을 표시합니다. 그동안은 백업 모드(`?backend=mock`)로 시연합니다.

### 4.5 키 관리 (반드시)
- 클라이언트(브라우저)와 저장소에는 **publishable(공개) 키만** 둡니다: BEFORE는 `shared/config.js`, 한번더 v1은 `app/config.js`. 이 키는 공개돼도 되는 키이며, 데이터 범위는 서버의 RLS와 RPC 검사가 제한합니다.
- **service_role 키, `sb_secret_…` 비밀 키, DB 비밀번호, 접속 문자열(`postgres://…`)은 저장소·프런트엔드·이슈·채팅 어디에도 넣지 않습니다.** `tools/check_secrets.sh`가 push마다, 그리고 배포 폴더 전체를 다시 검사해 발견하면 배포를 멈춥니다.
- 그래서 DB 변경은 자동화하지 않고 SQL Editor에서 사람이 직접 적용합니다.
- 비밀 키가 한 번이라도 노출됐다면 커밋을 지우는 것만으로는 부족합니다. Supabase 대시보드의 API 키 설정에서 **즉시 키를 교체(재발급)** 하세요.

---

## 5. Netlify 연결 절차 (기존 사이트 유지)

> **새 사이트를 만들지 마세요.** 새로 만들면 주소가 바뀌어 이미 제출한 `thriving-buttercream-0cd4a5.netlify.app` 링크가 새 버전을 보여 주지 못합니다.
> 이 작업은 **Netlify 계정 소유자**가 해야 합니다(GitHub 조직 `ovisofficial` 저장소 접근 승인이 필요할 수 있음).

1. Netlify에 로그인 → 사이트 목록에서 **thriving-buttercream-0cd4a5** 선택.
2. **Site settings → Build & deploy → Link repository**(화면 이름은 Netlify 개편에 따라 "Site configuration → Build & deploy → Continuous deployment"처럼 조금 다를 수 있습니다).
3. GitHub 선택 → 저장소 **`ovisofficial/before-security`** 선택(목록에 없으면 Netlify GitHub 앱에 이 저장소 접근을 허용).
4. 설정값:
   | 항목 | 값 |
   |---|---|
   | Branch to deploy | `main` |
   | Base directory | 비움 |
   | Build command | **비움** — 저장소의 `netlify.toml`이 지정(빌드는 GitHub Actions가 이미 테스트 후 `docs/`에 해 둠) |
   | Publish directory | `docs` |
5. 저장 후 Deploys 화면에서 첫 게시가 끝나는지 확인합니다.
6. 확인할 것(결과는 `reports/`에 기록):
   - `https://thriving-buttercream-0cd4a5.netlify.app/` → `/deck/`로 이동(302)하고 발표가 열리는지.
   - `/m/`, `/command/`, `/start/`, `/prd/`, `/v1/`이 열리는지.
   - Netlify에서는 `netlify.toml`의 보안 헤더(`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy: frame-ancestors 'self'`)가 추가로 붙습니다. GitHub Pages는 헤더를 설정할 수 없어 이 헤더가 없습니다.

연결 후에는 `main`에 새 커밋이 생길 때마다(봇의 `docs/` 커밋 포함) Netlify도 자동으로 다시 게시합니다.

---

## 6. 문제 해결

### 6.1 "서버 준비 중" — `not_ready`
- 뜻: 앱이 Supabase에서 v3 함수(RPC)를 찾지 못했습니다(서버 미적용).
- 할 일: [4장](#4-supabase-v3-적용-절차) 절차로 `before_v3.sql`을 적용하고 확인 쿼리를 실행합니다. 이미 적용했다면 `notify pgrst, 'reload schema';`를 실행하고 1분 뒤 새로고침합니다.
- 시연 직전이라면: 바로 **백업 모드**(`?backend=mock`, 2.4)로 전환하고 청중에게 백업 모드임을 밝힙니다.

### 6.2 오프라인·연결 끊김
- Mobile에서 **사건 보고**는 연결이 없으면 기기 안의 보관함(outbox)에 두고 **"전송 대기"** 로 표시합니다. 연결이 돌아오면 자동으로 다시 보내며, 같은 요청 번호로 보내므로 두 번 보고되지 않습니다. 서버가 받기 전에는 "전송 완료"로 표시하지 않습니다.
- 보고 외의 조작(계획 보내기, "했어요" 등)은 연결이 없으면 실행하지 않고 "연결되면 다시 시도" 안내를 보여 줍니다.
- 연결 상태 표시가 "연결 중"에서 넘어가지 않으면: 다른 네트워크(휴대폰 데이터)로 바꾸기 → 새로고침 → 그래도 안 되면 백업 모드.
- Mobile 화면 자체는 한 번 열어 둔 적이 있으면 오프라인에서도 열립니다(서비스워커가 화면 파일만 저장). 서버 데이터는 저장하지 않으므로 오프라인에서는 최신 상태를 볼 수 없습니다.

### 6.3 "다른 곳에서 먼저 바뀌었어요" — `stale_version`
- 다른 기기·창에서 같은 사건을 먼저 바꿨다는 뜻입니다. 최신 내용이 다시 불러와지면 확인 후 다시 시도합니다.

### 6.4 "너무 많이 시도했어요" — `too many attempts`
- 서버의 속도 제한입니다: 조직 만들기 **사용자당 하루 5개**, 초대 코드 실패 **1시간 10회**, 사건 보고 **1시간 20건**.
- 리허설 중 걸리면 시간을 기다리거나, 이미 만든 훈련 조직을 다시 쓰거나, 다른 브라우저 프로필(다른 익명 사용자)을 씁니다.

### 6.5 예전 화면이 계속 보임 (캐시)
- **루트 `sw.js` = kill switch:** 예전 한번더 앱은 루트(`/before-security/sw.js`)에 서비스워커를 등록했었습니다. 새 배포의 루트 `sw.js`는 예전 캐시(`ib-`로 시작)를 지우고 **스스로 등록을 해제**한 뒤 열린 창을 새로고침합니다. 예전에 한번더를 열었던 기기는 루트를 한 번 열고 1~2번 새로고침하면 정리됩니다.
- 한번더 v1은 이제 `/v1/sw.js`로 따로 등록됩니다.
- **Mobile(`/m/`)** 의 서비스워커는 화면·JS·CSS를 **네트워크 우선**으로 받아 새 버전이 바로 반영되도록 만들어져 있고, 저장본(캐시 이름 `before-m-`로 시작)은 연결이 없을 때만 씁니다.
- 그래도 예전 화면이면: 새로고침 2번 → 홈 화면에 설치한 앱이면 완전히 닫았다 다시 열기 → 브라우저 설정에서 이 사이트의 데이터 삭제(백업 모드 데이터도 함께 지워짐).

### 6.6 지금 배포된 버전 확인 — `/version.json`
- `https://ovisofficial.github.io/before-security/version.json` → `{"commit":"<커밋 SHA>","built_at":"<UTC 시각>"}`.
- 이 `commit`이 GitHub의 `main`에서 기대한 커밋(또는 `docs/` 배포 커밋 메시지 "배포: <SHA> …"의 SHA)과 같은지 비교합니다. 다르면 아직 배포 중이거나 배포가 실패한 것입니다 → 6.7.

### 6.7 push했는데 사이트가 안 바뀜
1. Actions → **테스트 후 자동 배포** 실행 기록 확인. 빨간색이면 어느 단계에서 실패했는지 봅니다. 테스트가 실패하면 배포하지 않는 것이 정상 동작입니다.
2. 바꾼 파일이 배포를 시작하는 경로(3.3의 목록)에 있는지, `main`에 push했는지 확인.
3. "비밀 정보 의심 — 배포를 멈춥니다"가 나오면 해당 값을 지우고, 실제 비밀 키였다면 즉시 재발급(4.5).
4. "빌드 중단: … 이(가) 없습니다"가 나오면 그 필수 파일이 커밋됐는지 확인(3.3의 필수 파일 목록).
5. Actions가 성공했는데 화면이 그대로면 6.5(캐시)와 6.6(버전)을 확인. GitHub Pages 게시가 늦으면 배포 확인 단계에 경고가 남습니다.

### 6.8 예전 초대 링크
- 한번더 v1의 팀 초대 링크(`/?join=CODE`)는 루트가 `/v1/?join=CODE`로 넘겨 줍니다. BEFORE의 직원 초대 링크는 `/m/?join=CODE` 형식입니다.

---

## 7. 실서버 점검(수동 워크플로)

워크플로: `.github/workflows/live-check.yml` — Actions 화면 이름 **"실서버 점검(수동)"** → **Run workflow**. 입력 `base`를 비우면 GitHub Pages 기본 주소를 점검합니다.

| 순서 | 단계 | 실제 DB에 데이터 생성 |
|---|---|---|
| 1 | 배포 주소 HTTP 200 확인: `/`, `/start/`, `/m/`, `/command/`, `/deck/`, `/prd/`, `/v1/` (+ `version.json` 출력) | 아니요 |
| 2 | Netlify 루트가 `/deck/` 200으로 이어지는지(연결 전에는 **경고만**) | 아니요 |
| 3 | 한번더 v1 실서버 보안 테스트 `app/tests/live_supabase_test.py` | 예(`[자동테스트]` 팀) |
| 4 | 한번더 v1 2기기 실시간 동기화 `app/tests/live_realtime_e2e.js` — 주소 `/v1/` | 예 |
| 5 | BEFORE v3 실서버 보안 테스트 `tests/db/live_v3_security.py` (**파일이 있을 때만**) | 예 |
| 6 | BEFORE v3 PC·휴대폰 양방향 동기화 `tests/e2e/before_live.js` (**파일이 있을 때만**) | 예(`[자동테스트]` 조직) |
| 7 | 스크린샷·`reports/live_sync.json`을 실행 결과의 Artifacts로 보관 | — |

- 각 단계는 앞 단계가 실패해도 계속 돌고, 하나라도 실패하면 전체가 실패로 표시됩니다.
- 실제 DB에 테스트 데이터가 생기므로 **필요할 때만** 실행하세요(자동 예약 실행은 일부러 넣지 않았습니다).
- 공개 publishable 키만 사용합니다.
- 결과(통과/실패/미검증, 날짜, 실행 링크)는 `reports/`에 옮겨 적습니다. 실행하지 않은 항목은 "미검증"으로 둡니다.

---

## 8. 이 문서가 확인한 것과 확인하지 못한 것

작성 시점(2026-12-14)에 이 문서가 **직접 확인한 것**:
- `tools/build_all.sh`, `tools/dev_server.sh`, `tools/check_secrets.sh`, `.github/workflows/deploy.yml`, `netlify.toml`, `supabase/before_v3.sql`, `supabase/before_v3_rollback.sql`의 내용(3·4·5·6장의 동작 설명은 이 파일들을 읽고 쓴 것입니다).
- 4.3의 확인 쿼리와 기대값: 로컬 PostgreSQL 16 + Supabase 흉내 스텁에 v2 → v3를 적용해 실행(11 / true / 31 / 6 / 5 / 0), `before_v3_rollback.sql` 적용 후 v3 테이블이 사라지고, 롤백을 두 번 연속 실행해도 오류 없이 끝남. **실제 Supabase에서 실행한 것은 아닙니다.**
- `.github/workflows/live-check.yml`의 YAML 문법(파이썬 yaml 파서).

**확인하지 못한 것**(각 항목은 `reports/`에 결과가 기록될 때까지 미검증):
- 1장의 각 주소가 실제로 열리는지, Netlify 기존 사이트에 저장소가 연결됐는지.
- 실제 Supabase 프로젝트에 v3가 적용됐는지, 실서버 점검 결과.
- 2장(시연)과 6.1~6.4(오프라인 보관함·충돌·제한 안내 등)의 화면 동작·문구는 ARCHITECTURE.md의 계약과 SQL 파일을 기준으로 썼고, 이 문서가 화면에서 직접 확인하지는 않았습니다. 동작 검증 결과는 `reports/`의 테스트 기록을 보세요. 실제 화면과 다르면 화면을 기준으로 이 문서를 고쳐 주세요.
- `supabase/README_v3.md`, `prd/build.sh`는 작성 시점에 저장소에 없었습니다. 생기면 그 문서·스크립트의 안내가 우선입니다.
- 원격 저장소에 `release/v1.0-submit` 브랜치가 실제로 있는지(이 작업 사본에는 내려받혀 있지 않았음).
- 배포·동기화에 걸리는 시간 등 성능 수치(측정하지 않았습니다).
