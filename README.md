# 한번더 — 누르기 전에, 같이 한 번 더

의심 문자·메신저를 혼자 판단하지 않고, 팀(가족·학급)이 함께 확인하는 PWA입니다. 고등학교 안보 해커톤 출품작입니다.
이 저장소 하나로 **앱 · 소개 웹사이트 · 발표**를 함께 관리하고, `main`에 push하면 테스트 후 자동 배포됩니다.

## 접속 주소 (고정)
| 무엇 | 주소 | 소스 폴더 |
|---|---|---|
| 앱 (PC 웹 + 휴대폰 설치형 PWA) | https://ovisofficial.github.io/before-security/ | `app/` |
| 소개 웹사이트 | https://ovisofficial.github.io/before-security/about/ | `web/` |
| 발표 (방향키로 넘김, `?presenter` 발표자 창) | https://ovisofficial.github.io/before-security/deck/ | `deck/` |
| 발표 PDF | https://ovisofficial.github.io/before-security/deck/한번더_발표.pdf | 자동 생성 |
| 지금 배포된 커밋 | https://ovisofficial.github.io/before-security/version.json | 자동 생성 |

기획서와 제출용 PDF는 [`docs-plan/`](docs-plan/)에 있습니다.

## 수정하고 배포하는 방법
1. 고칠 폴더만 수정합니다. 세 폴더는 서로 독립적입니다.
   - 앱: `app/` (화면 `index.html`·`app.css`, 동작 `app.js`, 위험 신호 규칙 `risk.js`, 이름·분류 `config.js`)
   - 소개 웹사이트: `web/index.html` 한 파일
   - 발표: `deck/src/deck.html` (위쪽 `CONFIG`에 문구·숫자·장면 순서)
2. 커밋하고 `main`에 push합니다. GitHub 웹에서 파일을 직접 고쳐 **Commit changes** 해도 됩니다.
3. **Actions → 테스트 후 자동 배포**가 돌아갑니다(약 5~8분).
   - 배포 전 테스트: 비밀 정보 검사, DB 권한(RLS) 41개, 화면·접근성 27개, 새 기능 9개, 끊김·재연결 16개
   - 하나라도 실패하면 **배포하지 않습니다**(기존 사이트 그대로 유지).
   - 통과하면 `docs/`를 새로 빌드해 커밋 → GitHub Pages가 같은 주소로 배포 → 실제 주소에서 새 버전 확인
4. `docs/`는 자동 생성 폴더입니다. **직접 고치지 마세요**(다음 배포 때 덮어씁니다).

로컬에서 미리 확인하려면:
```bash
npm install && npx playwright install chromium
bash tools/build_all.sh /tmp/preview && python3 -m http.server 8000 --directory /tmp/preview
```

## 이전 버전으로 되돌리기
- **소스까지 되돌리기(권장)**: 문제 커밋을 `git revert <커밋>` 후 push → 자동으로 테스트·재배포.
- **배포만 잠깐 예전 버전으로**: Actions → 테스트 후 자동 배포 → **Run workflow** → `ref`에 예전 커밋 SHA나 태그·브랜치(예: `release/v1.0-submit`) 입력. 소스 기록은 그대로 두고 그 버전으로 빌드해 배포합니다.
- 제출 시점은 브랜치 `release/v1.0-submit`로 고정해 두었습니다. 큰 변경 전에는 `git branch release/v1.1 && git push origin release/v1.1`처럼 표시를 남기세요(GitHub의 Releases에서 태그를 만들어도 됩니다).
- 모든 배포는 `docs/`의 커밋으로 남으므로 어느 시점이 배포됐는지 `git log -- docs`로 확인할 수 있습니다.

## Supabase(데이터) 운영
- 배포는 정적 파일(`docs/`)만 바꿉니다. **DB의 팀·제보 데이터는 배포와 상관없이 그대로 유지**됩니다.
- 연결 정보는 `app/config.js`의 URL과 **publishable(공개) 키**뿐입니다. 브라우저에 공개되는 키이며 데이터 범위는 RLS 정책이 제한합니다.
- DB 구조를 바꿀 때:
  1. `app/supabase/schema.sql`(새 프로젝트용 전체본)을 고치고, 기존 DB용 변경분을 `app/supabase/patch_vX_Y.sql`로 추가합니다(여러 번 실행해도 안전하게).
  2. push하면 CI가 로컬 PostgreSQL에서 전체본으로 권한 테스트를 돌립니다.
  3. 테스트 통과 후 패치를 **Supabase SQL Editor에 직접** 실행합니다. DB 비밀번호·service_role 키는 GitHub에 두지 않으므로 DB 변경은 자동화하지 않습니다.
- 적용된 패치: `patch_v2_1.sql`(팀 코드 난수 함수 위치), `patch_v2_2.sql`(authenticated 최소 권한).
- 실제 서버 점검: Actions → **실서버 점검(수동)** → Run workflow. 실제 DB에 `[자동테스트]` 팀이 생기며 다음 SQL로 지울 수 있습니다.
  ```sql
  delete from public.teams where name like '[자동테스트]%';
  ```

## 보안 원칙
- 저장소에 service_role/secret 키, DB 비밀번호, 토큰을 넣지 않습니다. `tools/check_secrets.sh`가 push마다 검사하고, 걸리면 배포를 멈춥니다.
- 위험 신호 자동 점검은 **규칙 기반 표시**이며 사기 여부를 판정하지 않습니다.
- 개인정보를 수집하지 않습니다(익명 로그인 + 닉네임). 예시 문자는 모두 가상입니다.

## 폴더 구조
| 경로 | 내용 |
|---|---|
| `app/` | 앱 소스(바닐라 JS + Supabase). 자세한 설명은 [`app/README.md`](app/README.md) |
| `app/supabase/` | 스키마 전체본과 패치 |
| `app/tests/` | 권한(RLS)·화면·기능·모의 서버·실서버 테스트 |
| `web/` | 소개 웹사이트 |
| `deck/` | 발표 원본(three.js) — `build.py`가 단일 HTML로 묶음 |
| `tools/` | `build_all.sh`(통합 빌드), `check_secrets.sh`(비밀 정보 검사) |
| `.github/workflows/` | `deploy.yml`(테스트 후 자동 배포), `live-check.yml`(실서버 점검) |
| `docs/` | **자동 생성** 배포본(GitHub Pages: main 브랜치 /docs) |
