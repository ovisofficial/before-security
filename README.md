# 한번더 — 누르기 전에, 같이 한 번 더

의심 문자·메신저를 혼자 판단하지 않고, 팀(가족·학급)이 함께 확인하는 PWA입니다. 고등학교 안보 해커톤 출품작입니다.

- **앱**: https://ovisofficial.github.io/before-security/ (PC 웹 + 휴대폰 설치형 PWA, 같은 DB 실시간 동기화)
- **발표**: https://ovisofficial.github.io/before-security/deck/ (방향키로 넘김, `?presenter` 발표자 창)
- **기획서·발표 PDF**: [`docs-plan/`](docs-plan/)

## 구조
| 경로 | 내용 |
|---|---|
| `app/` | 앱 소스(바닐라 JS, Supabase). 자세한 설명은 [`app/README.md`](app/README.md) |
| `app/supabase/schema.sql` | 테이블·RLS·함수 전체(SQL Editor에 붙여넣기). `patch_*.sql`은 기존 프로젝트용 패치 |
| `app/tests/` | 보안·E2E 테스트(로컬 DB, 모의 서버, 실제 Supabase) |
| `docs/` | GitHub Pages 배포본(`app/tools/build_site.sh`로 생성) + `docs/deck/` 발표 |
| `deck/` | 발표 원본(three.js), `build.py`로 단일 HTML 생성 |

## 보안 메모
- `app/config.js`에는 **공개용 publishable(anon) 키만** 있습니다. 브라우저에 공개되는 키이며 데이터는 RLS 정책이 지킵니다.
- service_role / secret 키, DB 비밀번호는 저장소에 없습니다. `build_site.sh`가 배포 전에 secret 키를 검사해 막습니다.
- 위험 신호 자동 점검은 **규칙 기반 표시**이며 사기 여부를 판정하지 않습니다.
- 개인정보는 수집하지 않습니다(익명 로그인 + 닉네임). 예시 문자는 모두 가상입니다.

## 다시 배포하기
```bash
(cd app && bash tools/build_site.sh) && cp -r app/site/. docs/
```
