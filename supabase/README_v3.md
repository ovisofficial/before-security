# BEFORE v3 데이터베이스 (Supabase)

`before_v3.sql` 한 파일로 BEFORE v3의 테이블·보안 규칙(RLS)·서버 함수(RPC)·실시간 설정을 추가합니다.
기준 문서는 저장소 루트의 `ARCHITECTURE.md` §4이며, 계약과 다른 점은 그 문서 끝 `## 변경 기록`에 적어 두었습니다.

| 파일 | 용도 |
|---|---|
| `supabase/before_v3.sql` | v3 적용(여러 번 실행해도 안전, 한 트랜잭션) |
| `supabase/before_v3_rollback.sql` | v3 객체만 삭제(되돌리기) |
| `tests/db/rls_v3_test.py` | 로컬 PostgreSQL에서 보안·전이 규칙 자동 검증 |
| `tests/db/live_v3_security.py` | 실제 Supabase에서 publishable 키로 보안 시나리오 검증(수동 실행) |

## 현재 상태 (구현 / 검증 구분)

- **구현**: 테이블 11개, RLS 정책 10개, RPC 13개, RLS 도우미 4개, 감사 기록 보호 트리거, Realtime 등록.
- **검증(로컬)**: PostgreSQL 16 + Supabase 흉내(`app/tests/supabase_stub.sql`) + pgcrypto를 `extensions` 스키마에 둔 실제 Supabase 배치에서
  v2 위에 v3를 두 번 적용 → 사용자 8명 시나리오 → 롤백 → 재적용까지 `tests/db/rls_v3_test.py`로 확인.
- **미검증**: 실제 Supabase 프로젝트에는 아직 적용하지 않았습니다. 적용 후 `tests/db/live_v3_security.py`를 실행해야 실제 환경 검증이 됩니다.
  PostgREST·Realtime 동작(응답 코드, 구독 필터)은 실제 프로젝트에서만 확인할 수 있습니다.

## v3가 추가하는 것

v2(한번더: `teams`·`members`·`items`·`join_attempts`와 그 함수·정책·권한)는 **건드리지 않습니다**. 테스트가 적용 전후 v2 정의의 지문(정책·권한·함수 본문·열·제약·트리거·publication)을 비교해 같음을 확인합니다.

| 테이블 | 내용 | 누가 읽나 (RLS) |
|---|---|---|
| `organizations` | 조직(훈련 조직) | 그 조직 구성원 |
| `org_invites` | 역할별 초대 코드(8자, 0/O/1/I 제외, 암호학적 난수) | 그 조직 보안 담당자만 |
| `profiles` | 표시 이름 | 본인, 같은 조직의 보안 담당자, (직원은) 자기 조직 보안 담당자 이름만 |
| `memberships` | 조직·사용자·역할 — **역할의 유일한 근거** | 본인 행, 보안 담당자는 조직 전체, 직원은 보안 담당자 행만 추가 |
| `incidents` | 사건(상태·버전·시각 4종) | 보안 담당자는 조직 전체, 직원은 **자기가 보고한 사건만**(구성원일 때만) |
| `incident_events` | 타임라인(append-only) | 사건을 볼 수 있는 사람 |
| `exposure_types` | 노출 정보 유형 6종(참조 데이터) | 로그인 사용자 전체 |
| `incident_exposures` | 사건별 노출 유형(suspected/confirmed) | 사건을 볼 수 있는 사람 |
| `response_tasks` | 대응 과제(URL은 https만) | 사건을 볼 수 있는 사람 |
| `audit_events` | 감사 기록 — **누구도 수정·삭제 불가** | 그 조직 보안 담당자만 |
| `org_join_attempts` | 초대 코드 실패 기록 | 아무도(함수만 기록) |

보안 원칙
- `anon`(로그인 안 한 요청): v3 테이블·함수 권한이 아예 없습니다(RLS 이전 단계에서 차단).
- `authenticated`: v3 테이블 **SELECT만**. INSERT/UPDATE/DELETE/TRUNCATE 권한이 없으므로 모든 쓰기는 RPC로만 합니다.
- RPC는 모두 `SECURITY DEFINER` + `set search_path = public, extensions`이며, 안에서 `auth.uid()`와 멤버십·역할을 다시 확인합니다.
- 클라이언트가 역할을 보낼 방법이 없습니다. 역할은 초대 코드(직원 코드/보안 담당자 코드)로만 정해지고, 이미 구성원이면 바뀌지 않습니다.
- `audit_events`는 트리거로 UPDATE·DELETE·TRUNCATE를 막습니다(DB 소유자 포함). 조직을 지워도 감사 기록은 남습니다(FK 없음).
- 자유 입력란(사건 제목·요약·요청/분석 jsonb의 문자열·메모·과제 메모·계획 메시지·종결 요약·이름)은 서버에서도
  전화번호·주민등록번호·카드번호·이메일 형태를 `●●●`로 가립니다(클라이언트 마스킹의 2중 방어). 비밀번호·인증번호 값은 받는 칸 자체가 없습니다.
- 속도 제한: 조직 생성 **하루 5개/사용자**, 초대 코드 실패 **1시간 10회/사용자**(틀리면 빈 결과, 11번째부터 맞는 코드도 거부), 사건 보고 **1시간 20건/사용자**.

## 적용 방법 (Supabase SQL Editor)

1. Supabase 대시보드 → **Authentication → Sign In / Providers → Anonymous sign-ins**가 켜져 있는지 확인(v2와 같음).
2. **SQL Editor → New query** → `supabase/before_v3.sql` 전체를 붙여넣고 **Run**.
   - 전체가 `begin … commit` 한 트랜잭션이라 중간에 실패하면 아무것도 바뀌지 않습니다.
   - 같은 이름의 다른 테이블(예: 다른 앱의 `profiles`)이 있으면 첫 단계에서 멈추고 이유를 알려 줍니다.
   - 끝에서 `notify pgrst, 'reload schema'`로 API가 새 함수를 바로 알게 합니다.
3. 아래 **확인 쿼리**를 실행해 `ok` 열이 모두 `true`인지 봅니다.
4. 터미널에서 실제 환경 검증: `python3 tests/db/live_v3_security.py`
   (사건 약 20건·조직 5개를 만드는 속도 제한 확인을 빼려면 `--skip-limits`)

## 확인 쿼리

SQL Editor에서 그대로 실행하세요. 10행 모두 `ok = true`여야 합니다. (`tests/db/rls_v3_test.py`가 이 블록을 그대로 실행해 검사합니다.)

```sql
-- VERIFY_V3
with t(name) as (values ('organizations'),('org_invites'),('profiles'),('memberships'),('incidents'),('incident_events'),
                        ('exposure_types'),('incident_exposures'),('response_tasks'),('audit_events'),('org_join_attempts')),
f as (select p.oid, p.proname, p.prosecdef from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname like 'before\_%'),
checks(n, check_name, expected, actual) as (
  select 1, 'RLS 켜진 v3 테이블 수', '11',
         (select count(*) from pg_class c join t on c.relname = t.name
           where c.relnamespace = 'public'::regnamespace and c.relrowsecurity)::text
  union all
  select 2, 'authenticated 테이블 권한: SELECT 수 / 그 밖의 권한 수', '10 / 0',
         (select count(*) filter (where privilege_type = 'SELECT') || ' / ' || count(*) filter (where privilege_type <> 'SELECT')
            from information_schema.role_table_grants g join t on g.table_name = t.name
           where g.table_schema = 'public' and g.grantee = 'authenticated')
  union all
  select 3, 'anon 테이블 권한 수', '0',
         (select count(*) from information_schema.role_table_grants g join t on g.table_name = t.name
           where g.table_schema = 'public' and g.grantee = 'anon')::text
  union all
  select 4, 'v3 정책 수 / 그중 SELECT·authenticated 전용', '10 / 10',
         (select count(*) || ' / ' || count(*) filter (where cmd = 'SELECT' and roles = '{authenticated}'::name[])
            from pg_policies p join t on p.tablename = t.name where p.schemaname = 'public')
  union all
  select 5, 'anon이 실행할 수 있는 before_* 함수 수', '0',
         (select count(*) from f where has_function_privilege('anon', f.oid, 'execute'))::text
  union all
  select 6, 'authenticated가 실행할 수 있는 before_* 함수 수(RPC 13 + 도우미 4)', '17',
         (select count(*) from f where has_function_privilege('authenticated', f.oid, 'execute'))::text
  union all
  select 7, 'SECURITY DEFINER before_* 함수 수(= 6번과 같은 17개)', '17',
         (select count(*) from f where f.prosecdef and has_function_privilege('authenticated', f.oid, 'execute'))::text
  union all
  select 8, 'Realtime에 등록된 v3 테이블', 'incident_events, incident_exposures, incidents, memberships, response_tasks',
         (select string_agg(tablename::text, ', ' order by tablename) from pg_publication_tables
           where pubname = 'supabase_realtime' and schemaname = 'public' and tablename in (select name from t))
  union all
  select 9, '노출 유형 시드 수', '6', (select count(*) from public.exposure_types)::text
  union all
  select 10, 'audit_events 보호 트리거 수', '2',
         (select count(*) from pg_trigger where tgrelid = 'public.audit_events'::regclass and not tgisinternal)::text
)
select n, check_name, expected, actual, expected = actual as ok from checks order by n;
```

`org_join_attempts`는 정책이 없고 권한도 없어(=전부 거부) 2·4번 개수에서 빠집니다.

## RPC 참조 (클라이언트용)

모두 `supabase.rpc('<이름>', { p_…: … })`로 호출합니다. 인자 이름이 정확히 같아야 합니다.
`p_expected_version`: 사건 RPC는 `incidents.version`, 과제 RPC(`report_task`·`verify_task`)는 `response_tasks.version`.
상태·과제·노출 정보를 바꾸는 RPC는 모두 `incidents.version`을 1 올리고 `updated_at`을 갱신합니다(`add_note`는 바꾸지 않음).

| 함수 | 인자 | 반환 | 호출자 |
|---|---|---|---|
| `before_create_org` | `p_org_name` text(1..60), `p_display_name` text(1..20) | jsonb `{org_id, name, employee_code, admin_code}` | 로그인 사용자(만든 사람 = security_admin) |
| `before_join_org` | `p_code` text, `p_display_name` text | jsonb `{org_id, name, role}` 또는 **null**(코드 틀림) | 로그인 사용자 |
| `before_rotate_invite` | `p_org_id` uuid, `p_role` 'employee'\|'security_admin' | text(새 코드) | 보안 담당자 |
| `before_remove_member` | `p_org_id` uuid, `p_user_id` uuid | 없음(void) | 보안 담당자 |
| `before_set_display_name` | `p_display_name` text(1..20) | 없음(void) | 본인 |
| `before_report_incident` | `p_org_id` uuid, `p_client_request_id` uuid, `p_kind`, `p_title`(1..120), `p_summary`(≤2000), `p_intent`, `p_level`, `p_request` jsonb 객체(≤4KB, 기본 `{}`), `p_analysis` jsonb 객체(≤8KB, 기본 `{}`), `p_exposures` text[](기본 `{}`) | `incidents` 행 | 조직 구성원 |
| `before_acknowledge` | `p_incident_id` uuid, `p_expected_version` int | `incidents` 행 | 보안 담당자 |
| `before_send_plan` | `p_incident_id`, `p_expected_version`, `p_tasks` jsonb 배열(0..20개), `p_message` text(≤1000, 기본 null) | `incidents` 행 | 보안 담당자 |
| `before_report_task` | `p_task_id` uuid, `p_expected_version` int(과제), `p_done` boolean, `p_note` text(≤500, 기본 null) | `response_tasks` 행 | 사건 보고자(구성원) |
| `before_verify_task` | `p_task_id`, `p_expected_version`(과제), `p_result` 'verified'\|'not_applicable'\|'reopen', `p_note`(기본 null) | `response_tasks` 행 | 보안 담당자 |
| `before_set_exposures` | `p_incident_id`, `p_expected_version`, `p_codes` text[], `p_certainty` 'suspected'\|'confirmed' | `incidents` 행 | 보고자(suspected만, 종결 전) / 보안 담당자 |
| `before_add_note` | `p_incident_id` uuid, `p_body` text(1..500) | `incident_events` 행(type `note`) | 보고자(구성원) 또는 보안 담당자 |
| `before_close_incident` | `p_incident_id`, `p_expected_version`, `p_summary` text(≤1000, 기본 null) | `incidents` 행 | 보안 담당자 |

`p_tasks` 원소: `{title(필수 1..120), owner_role(필수 'employee'|'security_admin'), rule_id?(≤64), why?(≤500), how?(≤1000), where_label?(≤80), where_url?(https만), source_label?(≤80), source_url?(https만)}`.
그 밖의 키(예: `priority`)는 무시합니다. 배열 순서대로 `sort`가 매겨집니다. 사건당 과제는 최대 50개.

RLS 도우미(정책용이지만 로그인 사용자가 호출 가능, 호출자 자신에 대한 사실만 반환): `before_is_member(p_org_id)`, `before_is_admin(p_org_id)`, `before_can_view_incident(p_incident_id)`, `before_can_view_profile(p_user_id)` → boolean.

### 오류 메시지 (`error.message`로 분류)

| message | 뜻 | 권장 처리 |
|---|---|---|
| `not authenticated` | 로그인(익명 포함) 안 됨 | 로그인 다시 |
| `forbidden` | 권한 없음. **대상이 없을 때도 같은 메시지**(존재 여부 노출 방지) | 권한 안내 |
| `invalid_input: <필드>` | 입력 오류(예: `invalid_input: tasks.where_url`), `details`에 이유 | 입력 수정 |
| `stale_version` | 다른 곳에서 먼저 바뀜 | "다른 곳에서 먼저 바뀌었어요" → 최신 데이터 다시 읽기 |
| `invalid_transition` | 지금 상태에서 허용되지 않는 전이(마지막 보안 담당자 내보내기 포함) | 최신 상태 표시 |
| `too many attempts` | 속도 제한. `details`: `organization limit…` / `invite code…` / `incident reports…` | 잠시 뒤 |

권한이 아예 없는 호출(anon 등)은 PostgREST가 `42501 permission denied`(HTTP 401/403)로 돌려줍니다. 함수가 없으면 `PGRST202`(→ "서버 준비 중").

### 상태 전이

| RPC | 사건 상태 | 과제 상태 |
|---|---|---|
| report_incident | (새로) `reported` | — |
| acknowledge | `reported` → `acknowledged` (담당자 = 호출자, `acknowledged_at`) | — |
| send_plan | `reported`/`acknowledged`/`action_assigned`/`employee_reported` → `action_assigned` (`plan_sent_at`은 첫 계획 시각, 담당자·`acknowledged_at`이 비어 있으면 채움) | 새 과제 `todo` |
| report_task(done=true) | 직원 과제에 `todo`가 하나도 안 남고 사건이 `action_assigned`면 → `employee_reported` (`employee_reported_at`) | 직원 과제 `todo` → `employee_done` |
| report_task(done=false) | 사건이 `employee_reported`면 → `action_assigned` | `employee_done` → `todo` |
| verify_task('verified') | 그대로 | 직원 과제 `employee_done` → `verified`, 보안 담당자 과제 `todo` → `verified` |
| verify_task('not_applicable') | 그대로 | `todo`/`employee_done` → `not_applicable` |
| verify_task('reopen') | 사건이 `employee_reported`면 → `action_assigned` | `employee_done` → `todo` |
| close_incident | 모든 과제가 `verified`/`not_applicable`이면 → `verified` (`verified_at`) | — |

- 과제 변경(report/verify)은 사건이 `action_assigned`/`employee_reported`일 때만. 종결(`verified`)된 사건은 계획·확인·과제·종결 모두 `invalid_transition`.
- `verified` 과제는 되돌릴 수 없습니다.

### 노출 정보 교체 규칙 (`before_set_exposures`)

`p_certainty` **단계 안에서** 교체합니다.
- `suspected`: 호출 뒤 suspected 목록 = `p_codes`. 목록에 없는 suspected 행은 삭제. 보안 담당자는 목록에 든 confirmed를 suspected로 낮출 수 있고, 보고자는 confirmed를 건드리지 못합니다.
- `confirmed`(보안 담당자만): 호출 뒤 confirmed 목록 = `p_codes`. 목록에 없던 confirmed는 suspected로 낮춥니다.
- 예) 한 유형만 확인으로: `confirmed`에 (기존 confirmed + 그 코드). 한 유형 삭제: `confirmed`에서 빼서 낮춘 뒤 `suspected`에서도 뺌.

### 타임라인 이벤트 `payload`

| type | payload |
|---|---|
| `reported` | `{kind, intent, level, exposures: [code]}` |
| `acknowledged` | `{from, to}` |
| `plan_sent` | `{from, to, message, tasks: [{id, title, owner_role}]}` |
| `task_reported` | `{task_id, title, done, task_status, note, from, to}` (`from`/`to`는 사건 상태) |
| `task_verified` / `task_reopened` | `{task_id, title, result, task_status, note, from, to}` (`not_applicable`도 `task_verified`, `result`로 구분) |
| `exposure_updated` | `{certainty, codes, exposures: [{code, certainty}]}` |
| `note` | `{body}` |
| `verified` | `{from, to, summary}` |

감사 기록 `action`: `org.created`, `member.joined`, `member.rejoined`, `invite.rotated`, `member.removed`, `profile.renamed`(조직 무관 → 운영자만 조회), `incident.reported`, `incident.acknowledged`, `incident.plan_sent`, `task.reported`, `task.verified`, `task.not_applicable`, `task.reopened`, `incident.exposures_set`, `incident.note_added`, `incident.closed`. 초대 코드·메모 본문은 감사 기록에 남기지 않습니다.

### 읽기 예 (PostgREST)

```js
// 내 조직과 역할
sb.from('memberships').select('org_id, role, organizations(name)').eq('user_id', uid)
// 구성원 + 이름 (보안 담당자: 전원, 직원: 보안 담당자만 보임)
sb.from('memberships').select('user_id, role, joined_at, profiles(display_name)').eq('org_id', orgId)
// 사건 + 보고자/담당자 이름 (FK가 둘이라 이름 지정)
sb.from('incidents').select('*, reporter:profiles!incidents_reporter_id_fkey(display_name), assignee:profiles!incidents_assigned_to_fkey(display_name)').eq('org_id', orgId)
// 실시간: org_id로 필터(incidents, incident_events, incident_exposures, response_tasks, memberships 모두 org_id 있음)
sb.channel('org:' + orgId).on('postgres_changes', { event: '*', schema: 'public', table: 'incidents', filter: 'org_id=eq.' + orgId }, onChange)
```

## 알려진 한계 (정직하게)

- **Realtime DELETE 이벤트**: Supabase Realtime은 DELETE 이벤트에 RLS·필터를 적용하지 못하고 기본키만 보냅니다.
  그래서 `incident_exposures` 행 삭제(노출 유형 교체 시)와 `memberships` 행 삭제(내보내기 시)의 **기본키**
  (`incident_id`+`code`, `org_id`+`user_id`)가 그 테이블을 구독한 다른 조직 사용자에게도 갈 수 있습니다. 내용(이름·사건 본문)은 가지 않습니다.
  클라이언트는 모르는 id의 DELETE 이벤트를 무시하고, 이벤트를 받으면 REST로 다시 읽는 방식으로 쓰세요.
- **익명 로그인과 사용자별 제한**: 속도 제한은 사용자(uid) 기준입니다. 익명 계정을 새로 만들면 제한이 초기화되므로
  Supabase의 익명 로그인 속도 제한(Authentication → Rate Limits)과 함께 동작합니다. 초대 코드는 32^8(약 1조) 경우라 추측 자체가 비현실적입니다.
- **서버 마스킹은 형태 기반**: 전화·주민번호·카드·이메일 "형태"만 가립니다. 이름·주소처럼 형태가 없는 개인정보는 화면 안내("개인정보를 지우세요")에 의존합니다.
- **사용자 삭제**: Supabase가 사용자를 지우면 프로필·멤버십은 함께 지워지고, 그 사람이 보고한 사건은 조직 기록으로 남습니다(`reporter_id`가 null).
  그 사람이 마지막 보안 담당자였다면 조직에 보안 담당자가 없어집니다(새 보안 담당자 코드는 운영자가 SQL로 확인).

## 테스트

```bash
# 로컬(PostgreSQL 16 필요, root면 su postgres로 실행)
pg_ctlcluster 16 main start
python3 tests/db/rls_v3_test.py          # 'N / M 통과', 실패 시 종료 코드 1
# 다른 환경: BEFORE_PSQL="psql -h localhost -U postgres" python3 tests/db/rls_v3_test.py

# 실제 Supabase(v3 적용 후, publishable 키만 사용, '[자동테스트]' 데이터가 남음)
python3 tests/db/live_v3_security.py [--skip-limits]
```

## 테스트 데이터 정리 (운영자, SQL Editor)

조직·사건 삭제 RPC는 일부러 없습니다. 실제 DB에 남은 자동 테스트 조직은 운영자가 SQL Editor에서 지웁니다.
사건·과제·노출·타임라인은 연쇄 삭제되고, **감사 기록은 남습니다**(설계상 삭제 불가).

```sql
delete from public.organizations where name like '[자동테스트]%';
```

## 되돌리기 (롤백)

SQL Editor에서 `supabase/before_v3_rollback.sql` 전체를 실행합니다(여러 번 실행해도 안전).
- v3 테이블 11개(데이터 포함, **감사 기록 포함**)와 `before_*` 함수만 지웁니다. v2·pgcrypto·publication 자체는 그대로입니다.
- 같은 이름이지만 v3가 만들지 않은 테이블(설명이 `BEFORE v3:`로 시작하지 않음)이 있으면 아무것도 지우지 않고 멈춥니다.
- `CASCADE`를 쓰지 않으므로 다른 객체가 v3에 의존하면 오류로 멈춥니다.
- 마지막 두 줄의 확인 결과(`v3_tables_left`, `v3_functions_left`)가 모두 0이면 완료입니다.
