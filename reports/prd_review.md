# PRD 적대적 검토 기록 (prd/build_prd.js → prd/dist/BEFORE_PRD.pdf)

- 검토일: 2026-12-14 · 검토 대상: 동료가 만든 생성기와 산출물(50쪽) · 수정 범위: `prd/`만. 다른 팀 폴더와 `reports/results.json`은 읽기만 했다.
- 최종 산출물: `prd/dist/BEFORE_PRD.pdf` **51쪽**(A4), `BEFORE_PRD.docx`, `index.html`. `bash prd/build.sh`로 실제 `reports/results.json`을 넣어 다시 빌드했다.
- 원래 생성기 백업(비교용, 저장소 밖): 스크래치 폴더의 `build_prd.orig.js`.

## 1. 30개 장의 존재·순서·내용
- 지시문 PART VI §27의 30개 장이 순서대로 모두 있다(01 Executive Summary … 30 References). 장마다 표·결정·근거가 있고, 제목만 채운 장은 없다.
- 연결 사슬: P1–P5 → E1–E27 → N1–N10 → D1–D10 → FR-1–27 / NFR-1–13 → AC-1–26 → T1–T12 → 실제 결과. 2장(문제→요구→원칙→기능 요약), 13·14장(요구별 N·D·AC), 24장(요구 한 줄당 한 행의 추적성 매트릭스)에서 데이터로 자동 생성된다. 매트릭스의 마지막 열은 results.json에서 온다.
- 지시문 참조(§16 기술 아키텍처, §19 Security by Design, §20 AI·MCP, §28 우선순위, §29 평가표, §30 시험, 가속 지시문 §6 축소 순서)를 원문과 대조했다. 모두 맞다.

## 2. 과장 점검과 수정
| # | 발견 | 판단 | 수정 |
|---|---|---|---|
| 1 | 18장 아키텍처 표가 `shared/graph.js`·`data.js`·`mock.js`를 있는 구성처럼 적음(검토 시작 시 세 파일 모두 없음. 지금은 data.js·mock.js가 생겼고 graph.js는 아직 없음) | 미구현을 구현처럼 읽힐 수 있음 | 빌드할 때 파일이 있는지 확인해 없으면 `[빌드 시 없음]`을 붙이고 설명을 단다 |
| 2 | 13장 구현 근거 파일 표에 outbox·errors·config 모듈, T1·T4·T5 시험 파일이 빠짐 | 근거 누락 | 6개 행 추가(`tests/unit/engine.test.mjs`는 현재 없음으로 표시됨) |
| 3 | FR-27(요약 복사)이 일반 요구처럼 적힘. Command 코드에 클립보드 복사가 없음 | 미구현 | 빌드 시 코드에 없으면 요구 이름 뒤에 "빌드 시 코드에서 확인 안 됨: 향후 계획"을 자동으로 붙인다 |
| 4 | NFR-5·20장 "사건 이벤트는 누구도 수정·삭제 불가" | SQL과 다름. `incident_events`는 사건·조직이 지워질 때 연쇄 삭제를 허용함 | audit_events(수정·삭제·비우기 모두 차단, DB 소유자 포함)와 incident_events(수정 차단, 삭제는 연쇄 삭제만)를 나눠서 적었다 |
| 5 | 22장: T4·T5가 통과하면 포커스(육안)·모션 감소·"모든 조작" 키보드까지 "충족"으로 표시될 구조 | 시험 범위를 넘는 과장. mobile_mock.js는 axe와 일부 키보드 흐름만 확인함 | 키보드 → "시험한 흐름만 확인", 포커스·모션 감소 → "미검증(시험 항목 없음)"으로 고정 |
| 6 | 20장 데이터 목록 "위치·기기 정보 수집 안 함" | 요청 내용(request)에 승인 화면의 위치·기기 문구가 들어갈 수 있음 | "기기 위치·연락처·식별자는 수집 안 함. 단, 승인 화면에 보인 위치·기기 문구는 요청 내용으로 저장"으로 고쳤다 |
| 7 | 26장 "제출 버전은 release/v1.0-submit 브랜치로 보존" | 이 작업 사본에 그 브랜치가 없음(GUIDE.md도 미확인이라고 적음) | "README 기준, 원격 존재는 확인하지 못함"을 덧붙였다 |
| 8 | 5장 경쟁 표가 research/competitors.md §5와 다름: 안심차단과 엠세이퍼를 한 행으로 합치면서 값이 바뀌었고(UNDERSTAND ◐), Cofense·시티즌코난·후후·에이닷 행이 빠짐 | 출처 왜곡 | 빌드할 때 competitors.md §5 표를 그대로 읽어 온다(읽지 못하면 기존 요약표 사용). 좁은 열 때문에 PREVENT·UNDERSTAND 머리글이 잘리던 문제도 열 폭을 넓혀 고쳤다 |
| 9 | 알려진 한계가 문서에 없었음: Realtime DELETE 이벤트의 기본키 노출, 속도 제한이 익명 uid 기준이라는 점, 서버 마스킹이 형태 기반이라는 점, 마지막 담당자 삭제, Mobile에 노출 수정 UI 없음, axe의 범위 | 한계 누락 | 29장에 "알려진 기술적 한계" 표를 추가. `supabase/README_v3.md`, `apps/mobile/DESIGN.md`, `apps/command/DESIGN.md`의 한계 절을 빌드할 때마다 읽는다 |
| 10 | `index.html` 요약이 현재형("실시간으로 나타납니다")으로만 적힘 | 검증 전 기능을 된 것처럼 읽힐 수 있음 | "설계된 일이며, 구현·검증 범위는 13·24·25장"이라는 문장을 앞에 넣었다 |

- 숫자 점검: 1·3·4장의 통계 36개(1조 2,578억, 3,367만 3,817, 41.6%, 54.4%, 6,000건, 241일 등)를 모두 `research/before_evidence.md`에서 찾았다. E15의 "중견·중소 열람률이 대기업보다 높음"도 원문 세부(대기업 35.4%, 중견 47%, 중소 46%)와 맞다. 출처 없는 시장 규모나 성능 수치는 없다. 성능 표는 모두 "미측정"이다.
- 금지 표현: "안전합니다", "준수합니다", 인증 취득 주장은 본문에 없다. "WCAG", "ASVS", "인증"은 모두 부정문에만 나온다("전체를 충족한다고 말하지 않는다", "참고 기준일 뿐"). 상용 출시는 표지, 1장, 25장, 28장 관문, 29장에서 "준비 미완료"로 명시되어 있다.

## 3. 데이터 모델·RPC 이름 대조 (`supabase/before_v3.sql`, ARCHITECTURE.md §4)
- 테이블 11개(organizations, org_invites, profiles, memberships, incidents, incident_events, exposure_types, incident_exposures, response_tasks, audit_events, org_join_attempts)가 SQL과 이름까지 같다.
- 공개 RPC 13개(before_create_org, before_join_org, before_rotate_invite, before_remove_member, before_set_display_name, before_report_incident, before_acknowledge, before_send_plan, before_report_task, before_verify_task, before_set_exposures, before_add_note, before_close_incident)도 같다. 상태 5단계, 오류 코드(forbidden, invalid_transition, stale_version, invalid_input), 제한값(조직 5/일, 초대 실패 10/시간, 보고 20/시간)도 SQL과 맞다.
- 고친 점: 19장 접근 범위를 실제 RLS 정책에 맞췄다.
  - profiles: 본인, 담당자에게는 조직 전원, 직원에게는 담당자
  - memberships: 본인 행, 담당자에게는 전체, 직원에게는 담당자 행
  - incidents: 보고자는 그 조직 구성원인 동안만 볼 수 있음(ARCHITECTURE 변경 기록 반영)
  - exposure_types: 로그인 사용자 누구나
  - incident_exposures: org_id 열 추가
  - audit_events: target_type·target_id 열 이름

## 4. 결과 반영 시험
- `RESULTS_PATH` 환경변수를 추가했다(기존 `PRD_RESULTS`의 별칭). 시험용 파일로 빌드하면 표지에 "시험용 결과 파일로 빌드됨 — 배포본이 아님"이 찍힌다.
- 결과 파일 형식 관용 처리를 추가했다.
  - status 표기: `passed/failed/ok/error` 등을 pass/fail로 읽는다.
  - 숫자: 문자열 숫자도 숫자로 읽는다.
  - live: 배열이나 `{url: 코드}` 형태도 읽는다.
  - rubric: `{이름: 점수}`나 배열 형태도 읽는다.
  - 기록 형식을 25장 "결과 갱신 방법"에 적었다.
- 시험: results.json을 스크래치 폴더로 복사하고 다음 값을 넣었다.
  - unit = `passed` 41/41
  - db_local = pass 357/358
  - e2e_mobile = fail 10/12
  - live 200/404
  - 평가표 유용성 11, 총점 77
- `RESULTS_PATH=… PRD_OUT=…`로 빌드한 결과:
  - 1장: T1 "충족", T2 "실패 있음"
  - 22장: 자동 검사 "실패 있음"
  - 24장: AC-1·2·3·5 "T1 통과 41/41 → 충족", AC-4·7·11 등 "T2 실패 357/358 → 실패 있음"
  - 25장: 표 "✓ 통과 41/41 / ! 실패 357/358 / ! 실패 10/12", 평가표 "유용성 11 / 총점 77"
  - 26장: "접속됨 (HTTP 200)" / "실패 (HTTP 404)"
  - 28장 관문: "실패 357/358"
  - 29장: T1만 목록에서 빠짐
  - 이 장들이 모두 맞게 바뀌었다. passed가 total보다 적은데 pass로 적힌 경우는 실패로 표시됐다.
- 그 뒤 실제 `reports/results.json`(모든 묶음 not_run)으로 다시 빌드했다. 숫자는 없고 모두 "? 미검증"이다. 실제 파일은 고치지 않았다.

## 5. 레이아웃 (pdftoppm 렌더링으로 확인: 1, 12, 30, 32, 37, 40, 47쪽)
- 표 깨짐이나 넘침은 없다. 한글 글리프 빠짐도 없다. Malgun Gothic이 없는 빌드 환경이라 LibreOffice가 WenQuanYi Zen Hei로 대체했다. pdftotext의 `dngb_check` 경고는 이 글꼴의 글리프 이름 때문이고 무해하다.
- 5장 경쟁 표 머리글 잘림(PREVEN/T)을 고쳤다.
- 남은 문제(고치지 않음):
  - 장마다 새 쪽에서 시작하기 때문에 생기는 여백 쪽이 있다: 7, 10, 17, 28, 31, 35, 48쪽(7–15줄).
  - 목차에 쪽 번호가 없다.
  - Word에서 열면 쪽 수가 1–2쪽 달라질 수 있다.

## 6. 남은 일 (다른 팀·최종 빌드 담당)
- 커밋 메시지에는 "before_v3.sql 로컬 시험 358/358 통과"가 있지만 `reports/results.json`의 db_local은 아직 `not_run`이다. 그래서 PRD는 정책대로 "미검증"으로 표시한다. DB 팀이 결과 파일에 기록한 뒤 `bash prd/build.sh`를 다시 실행해야 숫자가 반영된다.
- `shared/graph.js`와 `tests/unit/engine.test.mjs`는 아직 없다. 생기면 다음 빌드에서 13·18장이 자동으로 바뀐다.
- `secrets`, `device_manual`, `usability` 묶음은 results.json에 없다. 그래서 T10·T11·T12와 AC-22·25·26은 "미검증"으로 남는다.
- 마지막 결과를 기록한 뒤 PRD를 한 번 더 빌드해야 한다(결정적 빌드라 다시 실행해도 안전).
