# BEFORE — 제품·설계·엔지니어링 명세 (단일 기준 문서)

> 모든 빌드 작업은 이 문서를 계약으로 삼는다. 문서와 다르게 구현해야 하면 이유를 이 문서에 기록한다.
> 제품명 **BEFORE** · 부제 *Human-Centered Cyber Defense* · 슬로건 **클릭하기 전에, 이해할 권리.**
> 브랜드 메시지: *Protecting human judgment in the age of AI.*

## 0. 절대 규칙 (어기면 출시 준비 미완료)
1. 구현·검증하지 않은 기능, 보안, 성능, 효과를 있는 것처럼 쓰지 않는다. 화면·문서·발표 모두. "계획/구현/검증"을 구분해 표기.
2. 실제 비밀번호, 인증번호, 주민등록번호, 계좌·카드번호를 **입력받지도 저장하지도 않는다**. 노출 정보는 "유형"만 고른다. 자유 입력란에는 "개인정보를 지우세요" 안내 + 클라이언트 패턴 마스킹(전화·주민번호·카드·이메일 형태 → `●●●`)을 저장 전에 적용.
3. 비공개 키(service_role, sb_secret_, DB 비밀번호)는 저장소·프런트엔드에 절대 없음. 클라이언트에는 publishable 키만.
4. 역할(직원/보안 담당자)은 **서버의 memberships 테이블만** 근거. 클라이언트가 보낸 role 값을 믿지 않는다.
5. "안전합니다/정상입니다" 같은 판정 금지. 위험 신호를 못 찾아도 "찾지 못했다"고만 말한다. AI/규칙 결과를 최종 보안 판정으로 표현하지 않는다.
6. 시연 데이터는 모두 가상(훈련)이며 화면에 "훈련 시나리오 · 가상 데이터"로 표시. 실존 기업·인물 이름 금지(가상 쇼핑몰 "하루마켓").
7. 서버가 받지 않은 요청을 "전송 완료"로 표시하지 않는다(오프라인이면 "전송 대기").
8. 측정하지 않은 성능 수치, 검증 안 된 WCAG 전체 준수를 주장하지 않는다.
9. 기존 버전은 지우지 않는다: 한번더 v1(`app/` → `/v1/`), Netlify BEFORE 발표 스냅샷(`legacy/netlify-before-deck/`), BEFORE 프로토타입 아티팩트 스냅샷(`legacy/before-prototype/`).

## 1. 제품 구조와 주소
| 산출물 | 소스 | 배포 경로 (GitHub Pages: `https://ovisofficial.github.io/before-security`) |
|---|---|---|
| 제품 소개 웹사이트 + 시연 진입 | `apps/web/` | `/` (루트). `?join=CODE`는 `/v1/?join=CODE`로 이동(구 초대 링크 호환), `/about/`은 `/`로 이동 |
| BEFORE Mobile (직원용 PWA) | `apps/mobile/` | `/m/` (서비스워커 scope `/m/`) |
| BEFORE Command (보안 담당자용 PC) | `apps/command/` | `/command/` |
| 시연 진입 화면 | `apps/web/start/` | `/start/` (Command 열기, 휴대폰 QR, 백업 모드) |
| 공용 디자인 시스템·엔진·데이터 계층 | `shared/` | `/shared/` |
| HTML 발표 | `deck/` | `/deck/` (기존 경로 유지) |
| 최종 PRD (DOCX·PDF + 읽기 페이지) | `prd/` | `/prd/` |
| 한번더 v1 (보존) | `app/` | `/v1/` |
| 레거시 스냅샷 | `legacy/` | `/legacy/…` |
| Netlify (`thriving-buttercream-0cd4a5.netlify.app`) | 같은 저장소의 `docs/`를 publish (`netlify.toml`), 루트 `/` → `/deck/` 302 (Netlify에 제출된 것이 발표였으므로) | 사용자 작업: Netlify에서 기존 사이트에 저장소 연결 |

모든 내부 링크는 **상대 경로**(GitHub Pages 하위 경로와 Netlify 루트 모두에서 동작).
루트 `sw.js`는 구 한번더 서비스워커를 퇴역시키는 "kill switch"(캐시 `ib-*` 삭제 후 unregister). v1 앱은 `/v1/sw.js`로 자체 등록.

## 2. 기술 선택과 이유
- **바닐라 ES 모듈, 빌드 단계 없음**: 기존 한번더 코드가 안정적이고 CI·Pages 배포가 이미 검증됨. React/Vite 이전은 이득 대비 위험이 큼(지시문 16항). 공용 코드는 `shared/*.js` ES 모듈로 재사용.
- **Supabase(Postgres + RLS + RPC + Realtime + 익명 인증)**: 이미 운영 중, 실기기 동기화 검증 완료(v2). 쓰기는 전부 SECURITY DEFINER RPC로만 → 상태 전이 규칙을 서버가 강제.
- **SVG** 관계망(결정적 레이아웃, 접근성 트리 제공), **Canvas/three.js는 발표에서만**(실패 시 2D 대체).
- **규칙 기반 엔진**(설명 가능, 오프라인 동작, 민감정보 외부 전송 없음). 외부 AI 호출 없음. MCP는 동기화 기술이 아님.
- 폰트: Pretendard Variable(로컬 `vendor/`), 외부 CDN 의존 금지(CSP `'self'`).

## 3. 디자인 시스템 — "Quiet Intelligence"
감정 곡선: **혼란 → 이해 → 판단 → 통제 → 안도**. 공포 대신 명료함. 붉은색 남용·네온·해커 이미지·무의미한 그라데이션·과도한 라운드/카드 반복·글래스모피즘 금지.

### 3.1 토큰 (`shared/tokens.css`, CSS 변수)
- 색(라이트 기본, 다크는 `prefers-color-scheme`와 `[data-theme]`):
  - 잉크: `--ink-900 #121417` `--ink-700 #2B2F36` `--ink-500 #5A616B` `--ink-300 #A3AAB3` `--ink-200 #D3D8DE` `--ink-100 #ECEEF1`
  - 바탕: 모바일 `--paper #F7F5F0`(따뜻한 종이), Command `--paper-cool #F4F5F7`, 표면 `--surface #FFFFFF`
  - 브랜드 강조(명료함): `--clarity-600 #2F54D9` `--clarity-100 #E8EDFF`
  - 의미 상태(반드시 아이콘+문구와 함께, 색만으로 구분 금지):
    - 확인 필요/모름 `--state-unknown #5A616B` (점선 테두리)
    - 주의/불일치 `--state-caution #9A5B00` 배경 `#FFF3DF` (삼각형)
    - 확인된 위험 `--state-critical #B42318` 배경 `#FDECEA` (느낌표, 아껴 씀)
    - 진행/통제 `--state-active #2F54D9`
    - 해결/안도 `--state-resolved #1E7A4C` 배경 `#E7F4EC` (체크)
  - 다크: 바탕 `#0F1114` 표면 `#171A1F` 선 `#272B32` 본문 `#E9ECEF`, 강조 `#7D98FF`, 상태색은 밝기 보정(대비 4.5:1 이상).
- 타이포: `Pretendard Variable`, 스케일 12/14/16/18/22/28/36/48/64(px), 본문 16(모바일 17), 행간 1.55, 제목 자간 -0.01~-0.02em. 숫자는 `font-variant-numeric: tabular-nums`. 영문은 꼭 필요할 때만.
- 간격 4pt: 4/8/12/16/24/32/48/64. 반경: 컨트롤 6px, 패널 10px(그 이상 금지). 그림자 거의 없음, 1px 선과 여백으로 구분.
- 모션: `--dur-1 120ms`(피드백) `--dur-2 200ms`(상태) `--dur-3 320ms`(패널), `--ease cubic-bezier(.2,.8,.2,1)`. `prefers-reduced-motion`이면 0.01ms. 점멸 금지.
- 터치 타깃 최소 44px, 모바일 주 버튼 56px(엄지 영역 하단 고정).

### 3.2 브랜드
- 심볼 "The Pause": 세로 막대 하나(멈춤) 뒤에 원 하나(클릭 지점). `shared/brand/symbol.svg`, 워드마크 `BEFORE`(굵게, 자간 0.04em). 의미: 클릭 직전의 한 박자.
- 파비콘·PWA 아이콘은 심볼에서 생성.

### 3.3 컴포넌트 (`shared/components.css` + `shared/ui.js`)
버튼(primary/secondary/quiet/danger-quiet), 입력·선택칩·세그먼트, 정보 패널, 상태 배지(아이콘+문구), 상태 파이프라인 표시(5단계), 타임라인, 드로어/모달(`<dialog>`), 토스트(aria-live, 최대 2개), 빈 상태/로딩(스켈레톤)/오류/오프라인 상태, 연결 상태 표시(“실시간 연결됨 · 마지막 동기화 14:02:11”), 저장 상태(“저장 중… / 서버에 저장됨 / 전송 대기 / 실패·다시 시도”). 같은 컴포넌트를 모바일·Command 모두 사용.

## 4. 데이터 모델 (Supabase, `supabase/before_v3.sql`)
v2 테이블(teams/members/items/join_attempts)은 **건드리지 않는다**. v3는 새 테이블만 추가. 롤백: `supabase/before_v3_rollback.sql`(v3 객체만 삭제).

| 테이블 | 핵심 열 | 비고 |
|---|---|---|
| organizations | id uuid pk default gen_random_uuid(), name 1..60, created_by, created_at | |
| org_invites | org_id, role ('employee'/'security_admin'), code(8자, 헷갈리는 글자 제외, 암호학적 난수), created_at, pk(org_id, role) | **보안 담당자만** 조회 |
| profiles | user_id pk → auth.users, display_name 1..20, created_at, updated_at | 본인 + 같은 조직의 보안 담당자 + (직원은) 자기 조직 보안 담당자 이름만 조회 |
| memberships | org_id, user_id, role ('employee','security_admin'), joined_at, pk(org_id,user_id) | 클라이언트 쓰기 금지. 본인 행 + 같은 조직 보안 담당자는 전체 조회, 직원은 보안 담당자 행만 추가 조회 |
| incidents | id uuid pk default gen_random_uuid(), org_id, reporter_id, client_request_id uuid, kind, title 1..120, summary ≤2000, intent, request jsonb ≤4KB, analysis jsonb ≤8KB, level ('mismatch','caution','consistent','unknown'), status, assigned_to, version int ≥1, created_at, updated_at, acknowledged_at, plan_sent_at, employee_reported_at, verified_at, unique(reporter_id, client_request_id) | 직원은 **자기가 보고한 사건만**, 보안 담당자는 자기 조직 전체 |
| incident_events | id bigserial, incident_id, org_id, actor_id, type, payload jsonb, created_at | 타임라인. append-only |
| exposure_types | code pk, label, description, sort | 참조 데이터(시드 6종) |
| incident_exposures | incident_id, code, certainty ('suspected','confirmed'), set_by, updated_at, pk(incident_id, code) | confirmed는 보안 담당자만 |
| response_tasks | id uuid pk default gen_random_uuid(), incident_id, org_id, rule_id, title, why, how, where_label, where_url(https만), source_label, source_url(https만), owner_role ('employee','security_admin'), status ('todo','employee_done','verified','not_applicable'), sort, note ≤500, version, created_by, created_at, updated_at | |
| audit_events | id bigserial, org_id, actor_id, action, target_type, target_id, detail jsonb, created_at | 보안 담당자만 조회, **누구도 수정·삭제 불가** |
| org_join_attempts | user_id, at | 초대 코드 추측 제한(1시간 10회) |
| report_attempts | (incidents에서 계산해도 됨) | 사건 보고 제한 1시간 20건 |

- kind: `login_approval`(로그인 승인 요청) `mfa_code`(인증번호 요구) `app_permission`(앱 권한) `consent`(개인정보 제공 동의) `message`(의심 메시지) `other`
- intent: `initiated`(내가 직접 하던 중) `not_initiated`(하지 않았음) `unsure`(모르겠음)
- status 파이프라인: `reported`(보고됨) → `acknowledged`(확인함) → `action_assigned`(조치 안내됨) → `employee_reported`(직원 조치 보고) → `verified`(검증 완료)
- exposure_types 시드: `name_phone` 이름·전화번호 / `email` 이메일 / `password` 계정 비밀번호 / `id_card` 신분증 정보 / `financial` 금융정보(계좌·카드) / `account_id` 기타 계정 식별 정보

### 4.1 권한(RLS + 권한 부여)
- `anon`: v3 모든 테이블 권한 없음, RPC 실행 불가.
- `authenticated`: v3 테이블 **SELECT만**(RLS로 범위 제한). INSERT/UPDATE/DELETE 권한 없음 → 모든 쓰기는 RPC.
- 도우미(SECURITY DEFINER, STABLE): `before_is_member(org)`, `before_is_admin(org)`, `before_can_view_incident(incident)` (= 보안 담당자 of org OR reporter).
- Realtime publication: incidents, incident_events, incident_exposures, response_tasks, memberships (RLS가 구독자별 필터).

### 4.2 RPC 계약 (모두 SECURITY DEFINER, `set search_path = public, extensions`, `auth.uid()` 없으면 거부, 입력 검증, audit_events 기록, 변경 시 incidents.version+1 & updated_at)
| 함수 | 호출자 | 동작 |
|---|---|---|
| `before_create_org(p_org_name, p_display_name) → jsonb{org_id,name,employee_code,admin_code}` | 로그인 사용자 | 생성자는 security_admin. 사용자당 하루 5개 제한 |
| `before_join_org(p_code, p_display_name) → jsonb{org_id,name,role}` 또는 빈 결과 | 로그인 사용자 | 코드가 맞는 초대의 role로 가입(이미 가입이면 역할 유지·이름만 갱신, 강등/승격 없음). 틀리면 실패 기록 후 **빈 결과**(raise 하면 기록이 롤백됨). 1시간 10회 넘으면 `raise 'too many attempts'` |
| `before_rotate_invite(p_org_id, p_role) → text` | 보안 담당자 | 새 코드 |
| `before_remove_member(p_org_id, p_user_id)` | 보안 담당자 | 마지막 보안 담당자 제거 불가 |
| `before_set_display_name(p_display_name)` | 본인 | profiles upsert |
| `before_report_incident(p_org_id, p_client_request_id, p_kind, p_title, p_summary, p_intent, p_level, p_request, p_analysis, p_exposures text[]) → incidents row` | 조직 구성원 | **멱등**: 같은 (reporter, client_request_id)면 기존 행 반환. 상태 reported. exposures는 suspected로. 이벤트 `reported` |
| `before_acknowledge(p_incident_id, p_expected_version)` | 보안 담당자 | reported → acknowledged, assigned_to=호출자 |
| `before_send_plan(p_incident_id, p_expected_version, p_tasks jsonb, p_message text)` | 보안 담당자 | reported/acknowledged/action_assigned/employee_reported → action_assigned. 과제 검증(필드 길이, https URL, owner_role) 후 추가. 이벤트 `plan_sent`(message 포함) |
| `before_report_task(p_task_id, p_expected_version, p_done bool, p_note)` | 사건 보고자(직원) | owner_role=employee 과제만. todo↔employee_done(verified는 변경 불가). 직원 과제가 모두 employee_done/verified/not_applicable이고 사건이 action_assigned이면 → employee_reported. 이벤트 `task_reported` |
| `before_verify_task(p_task_id, p_expected_version, p_result, p_note)` | 보안 담당자 | p_result: `verified`(employee_done→verified, 또는 보안 담당자 과제 todo→verified), `not_applicable`, `reopen`(employee_done→todo, 사건이 employee_reported면 action_assigned로). 이벤트 `task_verified`/`task_reopened` |
| `before_set_exposures(p_incident_id, p_expected_version, p_codes text[], p_certainty)` | 보고자(suspected만, verified 전까지) / 보안 담당자(suspected·confirmed) | 교체 방식. 이벤트 `exposure_updated` |
| `before_add_note(p_incident_id, p_body ≤500)` | 보고자 또는 보안 담당자 | 이벤트 `note` (협업 메시지) |
| `before_close_incident(p_incident_id, p_expected_version, p_summary)` | 보안 담당자 | 모든 과제가 verified/not_applicable일 때만 → verified. 이벤트 `verified` |
- 동시 수정: `p_expected_version`이 현재와 다르면 `raise exception 'stale_version'` → 클라이언트는 "다른 곳에서 먼저 바뀌었어요" 안내 후 최신 데이터로 갱신.
- 허용되지 않은 전이: `raise exception 'invalid_transition'`. 권한 없음: `raise exception 'forbidden'`. 입력 오류: `raise exception 'invalid_input: …'`.

## 5. 엔진 (`shared/engine.js`, 순수 함수, Node에서 단위 테스트)
`ENGINE_VERSION = 'before-rules-1'`. 결과는 사람이 읽는 근거와 함께 반환. 외부 전송 없음.

### 5.1 PREVENT — `analyzeRequest({kind, intent, request})`
request 필드(모두 선택): `service`, `location`, `device`, `time`, `repeatCount`(최근 10분 수신 횟수), `numberMatch`('shown_match','shown_mismatch','none'), `permissions[]`(app_permission: accessibility, device_admin, read_sms, contacts, overlay, install_unknown, camera, location), `appPurpose`(앱이 하는 일 한 줄), `consentItems[]`({label, required:boolean, thirdParty:boolean, marketing:boolean, preChecked:boolean}), `text`(붙여넣은 문구 — 마스킹 후), `askedFor`(mfa_code: 'code','password','remote_app','transfer').
반환:
```
{ engine_version, kind, intent, level: 'mismatch'|'caution'|'consistent'|'unknown',
  meaning: '핵심 의미 한 문장', question: '판단 질문 한 개', action: {code, label} /*권장 행동 한 개*/,
  signals: [{id, label, evidence, basis:'observed'|'inferred'}], uncertainty: '이 결과가 확실하지 않은 이유',
  harms: [{id, label, certainty:'potential'}] }
```
규칙 예(최소 구현 범위):
- login_approval + not_initiated → mismatch. meaning "누군가 당신의 비밀번호로 {service}에 로그인하려는 중일 수 있어요." question "최근 이 비밀번호를 다른 사이트나 링크에 입력한 적이 있나요?" action `deny_and_report` "승인하지 말고 거부한 뒤, 보안팀에 알리기". repeatCount≥3 → signal `mfa_fatigue`(반복 요청은 승인을 지치게 만드는 공격 수법). harms: account_takeover(potential), internal_data_access(potential).
- login_approval + unsure → caution, action "승인하지 마세요. 직접 로그인할 때 다시 요청할 수 있어요."
- login_approval + initiated → location/device 불일치 신호나 numberMatch mismatch 있으면 caution, 없으면 consistent. consistent도 question "화면에 보이는 위치와 기기가 지금 쓰는 것과 같나요?"를 남기고 "안전"이라 하지 않음.
- mfa_code: 누군가 코드/비밀번호를 알려달라 함 → 항상 mismatch(정상 기관은 인증번호를 묻지 않음), action "알려주지 말고 대화를 끊기".
- app_permission: appPurpose와 무관한 강한 권한(접근성, 기기 관리자, SMS 읽기, 알 수 없는 앱 설치, 화면 위 표시) → mismatch/caution(조합에 따라). 
- consent: 필수 아닌 항목이 미리 체크/전체 동의에 포함, 제3자 제공·마케팅 포함 → caution, action "필수 항목만 선택하기".
- message: 한번더 `app/risk.js` 신호(링크·서두름·사칭·설치 요구·송금/인증번호 요구) 재사용 + intent.
- 정보 부족(필수 입력 없음) → unknown, question으로 필요한 정보 1개만 요청.
- 레거시 프로토타입(`legacy/before-prototype/`)의 시나리오·규칙(회원가입 동의, 가짜 닫기 버튼, MFA 피로)을 이식하고 출처를 주석으로 남김.

### 5.2 UNDERSTAND — `buildGraph(incident, exposures, tasks, events)` (`shared/graph.js`)
객체: 요청(Request) → 의도(Intent) → 불일치/신호(Signal) → 노출 정보(Exposure: suspected/confirmed) → 잠재 피해(Harm: potential) → 대응 조치(Task: 상태) → 담당자(Owner) → 검증(Verification).
- 관계마다 의미 있는 라벨(예: "의도와 다름", "노출되면 가능", "막기 위한 조치", "확인함").
- 결정적 열 배치(왼→오, 인과 흐름). 시각 언어: **확인됨=실선+채움**, **의심=점선 테두리**, **잠재 피해=점 테두리+'가능성' 라벨**, 완료 조치=체크. 색만으로 구분하지 않음.
- 노드 선택 → 상세 패널(근거, 관련 조치). 키보드로 노드 순회, `role="list"` 대체 텍스트 목록 제공.
- 증거 없이 "고객 개인정보 유출"이라 쓰지 않음: 잠재 피해는 항상 "가능성"으로 표시.

### 5.3 RESPOND — `planFor({kind, intent, level, exposures:[{code,certainty}], context})`
노출 유형·사건 유형에 따라 **과제 목록이 실제로 달라진다**. 각 과제: `{rule_id, title, why, how, where_label, where_url, source_label, source_url, owner_role, priority}`. 출처는 `shared/sources.js`(검증일 포함)에서만 참조, 검증 안 된 링크는 링크 없이 "확인 필요"로. 공용 연락처(112, 1332, 118 등)는 검증된 것만.
- 앱에서 체크해도 외부 조치가 수행된 것처럼 표현하지 않음("직접 하신 뒤 '했어요'를 눌러 주세요").

## 6. 데이터 계층 (`shared/data.js`)
```
createBackend({mode:'supabase'|'mock'}) → {
  mode, ready() → {uid},
  onStatus(cb) /* {conn:'live'|'connecting'|'offline'|'error'|'not_ready', lastSyncAt, pending} */,
  setDisplayName, createOrg, joinOrg, myMemberships, invites(orgId), rotateInvite, members(orgId), removeMember,
  exposureTypes(),
  listIncidents(orgId), getIncident(id), listTasks(incidentId), listEvents(incidentId), listExposures(incidentId),
  reportIncident(payload) /* outbox + client_request_id 멱등 */, acknowledge, sendPlan, reportTask, verifyTask,
  setExposures, addNote, closeIncident,
  subscribe(orgId, {incident, event, task, exposure, membership}) → unsubscribe,
  outbox: {list(), retry(), onChange(cb)}
}
```
- 오류 표준화: `{code:'auth'|'forbidden'|'conflict'|'rate'|'validation'|'network'|'not_ready'|'server', message(한국어)}`. RPC가 없으면(PGRST202) `not_ready` → "서버 준비 중" 화면 + 백업 모드 안내.
- 오프라인: 보고(report)만 outbox에 보관(멱등 키 유지), 나머지 조작은 "연결되면 다시 시도" 안내. 재연결 시 자동 재전송, 서버 응답을 받기 전에는 "전송 대기".
- Mock 백엔드(`shared/mock.js`): 같은 API·같은 전이 규칙(`shared/transitions.js` 공용)을 localStorage + BroadcastChannel로 흉내. 화면에 **"백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만"** 표시. 테스트와 발표 백업용.
- 설정: `shared/config.js` (Supabase URL + publishable 키). `?backend=mock`이면 mock.

## 7. 화면
### 7.1 BEFORE Mobile (`/m/`, 직원, 한 손·짧은 집중)
하단 탭 3개(엄지 영역): **오늘**(보안 상태) · **검토하기**(가운데, 주 행동) · **기록**.
1. 시작: 초대 코드/QR(`?join=CODE`)로 조직 참여, 표시 이름만 입력.
2. 오늘: 내 진행 중 사건과 "지금 할 일" 1~3개, 연결 상태, 훈련 시나리오 버튼.
3. 검토하기(PREVENT): ① 무엇을 받았나요?(유형 큰 선택지) ② 요청 내용(시나리오면 미리 채움, 필드 최소) ③ 지금 하려던 일은?(직접 하던 중/안 했어요/모르겠어요) → **결과**: 핵심 의미 한 문장 · 질문 하나 · 권장 행동 하나(하단 고정 버튼) · "자세한 근거" 펼치기 · 불확실성 한 줄.
4. 노출 정보 선택(RESPOND): "혹시 이미 알려주거나 입력한 정보가 있나요?" 유형 칩(없음 포함) → 맞춤형 대응 미리보기(엔진).
5. 보안팀에 보고 → 저장 상태 표시 → 사건 화면(RECOVER): 상태 파이프라인, 담당자 확인 여부, 도착한 대응 계획(과제 체크 "했어요"), 메모, 타임라인.
6. 기록: 내 사건 목록.
훈련 시나리오(가상, 화면 표시): "로그인 승인 요청(새벽 2:14, 해외 위치, 3번째)", "인증번호 알려달라는 전화", "손전등 앱의 SMS 권한", "회원가입 전체 동의".
PWA: manifest(`/m/manifest.webmanifest`, scope `./`), 서비스워커(앱 셸 오프라인, 데이터는 네트워크 우선), 설치 안내. 햅틱: 지원 기기에서만 `navigator.vibrate` 짧게(계획 도착/저장 성공).

### 7.2 BEFORE Command (`/command/`, PC, 상황 인식→결정)
좌측 레일: **현황** · **사건** · **구성원**. 상단: 조직 이름, 연결 상태, 마지막 동기화, 훈련 배지.
1. 시작: 훈련 조직 만들기(이름) → 직원 초대 코드·QR(`../m/?join=CODE`), 보안 담당자 코드(다른 PC 추가용).
2. 현황: 실제 데이터에서 계산한 수치만(상태별 사건 수, 확인 대기, 직원 조치 대기, 확인까지 걸린 시간 — 이벤트 시각으로 계산). 데이터가 없으면 빈 상태(가짜 차트 금지).
3. 사건 목록(실시간): 새 사건은 위에서 부드럽게 등장 + aria-live 알림. 필터(상태).
4. 사건 상세(분할 화면): 요약(엔진 분석 스냅샷: 의미·신호·불확실성) · **관계망**(5.2) · 노출 정보(의심/확인 전환) · **대응 계획**(엔진 제안 → 담당자가 선택·수정·추가 → "직원에게 보내기") · 과제 검증(직원 보고 ↔ 검증 구분) · 타임라인 · 메모 · 요약 복사(공유용 텍스트, 개인정보 없음) · 종결.
5. 구성원: 초대 코드 재발급, 직원 내보내기.

### 7.3 소개 웹사이트 (`/`)
5막 서사의 축약: 상황 → 다섯 구조 문제(판단 피로·정보 비대칭·대응 파편화·협업 단절·피해 연쇄; 사실/분석/가설 구분, 출처) → PREVENT·UNDERSTAND·RESPOND·RECOVER(실제 화면 캡처) → 시연 진입(`/start/`) → 현재 상태(구현/검증/향후) → 발표·PRD·GitHub 링크. 

## 8. 테스트 (모두 저장소에 포함, CI에서 실행)
- `tests/unit/engine.test.mjs` (node:test): 유형·의도·노출 조합별 결과, 계획이 노출 유형에 따라 달라짐, "안전" 문구 부재, 마스킹.
- `tests/db/rls_v3_test.py`: 로컬 PostgreSQL + `app/tests/supabase_stub.sql`로 v3 적용 후 — 비로그인 차단, 조직 간 격리, 직원의 관리자 RPC 거부, 허용되지 않은 전이 거부, 멱등 보고, stale_version, 초대 추측 제한, 보고 속도 제한, audit 수정 불가, 클라이언트 직접 INSERT/UPDATE 불가, 직원이 남의 사건 못 봄.
- `tests/e2e/before_mock.js` (Playwright + axe): mock 백엔드로 휴대폰(390×844)·PC(1440×900) 페이지 — 6단계 흐름, 상태 표시, 오프라인 outbox, 접근성(WCAG 2.2 AA 태그) 0건 목표, 키보드 흐름.
- `tests/e2e/before_live.js`: **실제 Supabase**, 두 브라우저 컨텍스트(휴대폰 에뮬레이션 + PC)로 1~6단계 + 동기화 지연 측정 + 스크린샷(발표 백업·웹사이트 캡처용). 수동 실행(실DB에 훈련 데이터 생성).
- `tests/db/live_v3_security.py`: 실제 Supabase에 publishable 키로 보안 시나리오(조직 간 격리, 역할 위조, 전이 위반, 추측 제한).
- 결과는 `reports/`에 통과/실패/미검증으로 기록.

## 9. 시연 시나리오 (가상 훈련)
가상 쇼핑몰 "하루마켓" 직원 "민지"(가상)에게 본인이 요청하지 않은 로그인 승인 요청(새벽 2:14, 해외, 3번째)이 도착.
1. Mobile 검토 → 2. "안 했어요" → 3. 불일치·권장 행동 → 4. 보안팀 보고 → 5. Command에 실시간 등장 → 6. 관계망 → 7. 담당자 대응 계획 전달 → 8. Mobile 도착 → 9. 조치 보고로 Command 타임라인·집계 갱신 → (검증·종결).

## 변경 기록

### 데이터베이스 v3 (`supabase/before_v3.sql`) — 계약과 다르거나 계약이 정하지 않은 부분
- **org_id 추가**: `incident_exposures`에도 `org_id`를 두었다(실시간 필터용, 결정 사항). `response_tasks`·`incident_events`·`incident_exposures`의 `(incident_id, org_id)`는 `incidents(id, org_id)` 복합 FK라 사건의 조직과 항상 같다.
- **`before_can_view_incident` 강화**: "보안 담당자 OR 보고자" → "보안 담당자 OR (보고자 AND 아직 그 조직 구성원)". 내보낸 직원이 즉시 자기 사건(과제·이벤트·노출 포함)에도 접근하지 못하게 하기 위해서.
- **FK 대상**: `memberships.user_id`, `incidents.reporter_id/assigned_to` → `profiles(user_id)` (PostgREST에서 이름 임베드 가능). `audit_events.org_id/actor_id`, `incident_events.actor_id`는 FK 없음(조직·사용자가 지워져도 기록 보존). 사용자 삭제 시 사건은 남고 `reporter_id`만 null.
- **RPC 반환값**(계약에 없던 것): acknowledge·send_plan·set_exposures·close_incident → `incidents` 행, report_task·verify_task → `response_tasks` 행, add_note → `incident_events` 행, remove_member·set_display_name → void. `before_join_org`의 "빈 결과"는 jsonb `null`.
- **오류**: 로그인 없음 `not authenticated`, 대상이 없어도 `forbidden`(존재 여부 비노출), 마지막 보안 담당자 내보내기 `invalid_transition`, 속도 제한 3종 모두 `too many attempts`(details로 구분), 보고자 아닌 사람·보안 담당자 과제에 대한 report_task는 `forbidden`.
- **노출 정보 교체**: `p_certainty` 단계 안에서 교체(suspected 목록/confirmed 목록). 한 번에 한 확실도만 받는 시그니처로 유형별 의심/확인 전환을 하기 위해서. 보고자는 confirmed를 바꿀 수 없다.
- **전이 보완**: report_task(done=false)로 직원 과제를 되돌리면 `employee_reported` → `action_assigned`(reopen과 대칭). reported에서 바로 send_plan하면 비어 있는 `assigned_to`·`acknowledged_at`을 채운다. close는 `verified`가 아닌 어떤 상태에서도 "모든 과제 verified/not_applicable"(과제 0개 포함)이면 허용. 과제 변경은 사건이 action_assigned/employee_reported일 때만.
- **버전**: 과제·노출 정보 변경도 `incidents.version`을 올린다. add_note(협업 메시지)는 사건을 바꾸지 않으므로 올리지 않는다.
- **추가 도우미·보호**: `before_can_view_profile`(profiles RLS용), 서버 측 개인정보 형태 마스킹(전화·주민번호·카드·이메일 → `●●●`, 규칙 0.2의 2중 방어), audit_events UPDATE/DELETE/TRUNCATE 차단 트리거(DB 소유자 포함), incident_events는 FK 연쇄 삭제만 허용.
- **한계**: Supabase Realtime의 DELETE 이벤트는 RLS가 적용되지 않아 `incident_exposures`·`memberships` 삭제 시 기본키(uuid·코드)가 다른 조직 구독자에게 갈 수 있다(본문 없음). 자세한 내용은 `supabase/README_v3.md`.

### 공용 코어(`shared/`) — 계약과 다르거나 계약이 정하지 않은 부분
- **모듈 추가**: `shared/errors.js`(BeforeError·오류 변환), `shared/outbox.js`(전송 대기함·`normalizeReport`), `shared/mask.js`(엔진·데이터 계층 공용 마스킹)로 나눴다. 계약의 이름·동작은 그대로이고 파일만 작게 쪼갰다. 앱 팀용 사용법은 `shared/README.md`.
- **연결 상태 값**: §6의 `conn`에 `ready`(서버 연결됨 · 구독한 실시간 채널 없음)와 `mock`(Mock 백엔드)을 더했다. 채널 오류·시간 초과는 `error` 대신 `connecting`(자동 재시도 중, 브라우저가 오프라인이면 `offline`)으로 알린다 — 사용자가 할 일이 없고 백오프로 다시 붙기 때문. `ui.connIndicator`는 `error`도 표시할 수 있다.
- **`reportIncident` 반환**: `{state:'sent', pending:false, queued:false, incident}` 또는 `{state:'pending', pending:true, queued:true, client_request_id, error}`. 다시 보내도 소용없는 오류(validation·forbidden·conflict)는 대기함에 넣지 않고 바로 throw. `outbox`에 `discard(id)`를 더했다. 재시도는 백오프(2초→60초) + `online` 이벤트 + 실시간 재연결 시 즉시.
- **보고 크기**: `p_request`는 4 KB, `p_analysis`는 8 KB 안에 들도록 긴 문자열부터 줄이고 `truncated:true`를 붙인다(서버 jsonb 크기 검사에 걸려 보고가 통째로 실패하는 것을 막기 위해).
- **실시간**: `subscribe(orgId, handlers)`에 `resync()` 핸들러를 더했다(재연결 직후 놓친 변경을 다시 읽게). 핸들러 인자는 `{type, eventType, table, new, old, record, row}`이고 DELETE면 `new`가 `null`. 실시간 메시지는 갱신 신호로만 쓴다(DB 기록의 DELETE 비필터 한계 참고).
- **오프라인 읽기 보조**: `myMemberships()`는 네트워크 오류 때 마지막으로 서버에서 받은 목록을 `cached:true`로 돌려준다(표시용, 권한 판단은 서버). `exposureTypes()`는 네트워크 오류 때 내장 목록(`fallback:true`).
- **analyzeRequest 입력 확장**: `request.locationMatch`/`deviceMatch`(`'same'|'different'`, 직원이 직접 비교한 답 — 표시 문구 추정보다 우선), `consentItems` 대신 쓸 수 있는 `allAgree:true`. login_approval + initiated에서 `repeatCount ≥ 3`(MFA 피로 신호)도 caution으로 올린다 — 레거시 프로토타입 규칙 이식.
- **planFor**: 옵션 `max`를 더했고 결과는 항상 `PLAN_MAX_TASKS = 20`개 이하(서버 send_plan 한도). 모든 kind·intent·노출 조합이 `checkPlanTasks`를 통과하는지 단위 테스트로 확인.
- **관계망 접근성 구조**: `role="img"`는 포커스 가능한 자식을 가질 수 없어서 SVG 루트를 `role="group"`(title·desc)로, 노드를 `role="button"`(roving tabindex, `aria-pressed`)으로, 연결선 층을 `role="img"`(관계 요약 라벨)로 만들었다. 대체 목록 보기(`renderGraphList`)는 버튼 목록(`aria-pressed`)이다.
- **브랜드**: `symbol.svg`·`wordmark.svg`는 색을 고정(밝은 배경용)하고 어두운 배경용 `*-inverse.svg`를 따로 뒀다. SVG 안의 `prefers-color-scheme`는 `<img>`에서 페이지 테마와 어긋날 수 있어서. `favicon.svg`만 다크 대응을 넣었다. 인라인용 `ui.brandMark()`는 CSS 토큰 색을 따른다.
- **Mock**: 브라우저에서는 `navigator.onLine`을 따라 쓰기를 `network` 오류로 막고 보고는 대기함에 넣는다(읽기는 그대로 — 같은 브라우저 저장소라서). `?as=<이름>`으로 탭마다 다른 사용자, `?mocknet=off`로 네트워크 흉내 끔.
- **테스트 실행**: Node 22의 `node --test tests/unit/`가 폴더를 모듈로 해석하므로 `tests/unit/package.json`(main) + `tests/unit/index.js`(모든 `*.test.mjs` 불러오기)를 뒀다. Node에서 `shared/*.js`를 ES 모듈로 불러오도록 `shared/package.json`(`"type":"module"`)을 뒀다. 브라우저 점검은 `tests/e2e/shared_ui_mock.js`(자체 정적 서버 + CSP 헤더, `tools/dev_server.sh`의 고정 경로를 쓰지 않음).
