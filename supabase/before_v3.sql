-- =====================================================================
-- BEFORE v3 — Human-Centered Cyber Defense: Supabase 스키마 + 행 단위 보안(RLS) + RPC
-- 기준 문서: ARCHITECTURE.md §4 (이 파일은 그 계약을 그대로 구현합니다)
--
-- 사용법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여넣고 Run.
--   * 여러 번 실행해도 안전합니다(있으면 건너뛰거나 같은 정의로 바꿉니다).
--   * 전체가 한 트랜잭션(begin … commit)이라 중간에 실패하면 아무것도 바뀌지 않습니다.
--   * v2(한번더) 객체 teams / members / items / join_attempts 와 그 함수는 건드리지 않습니다.
--   * 되돌리기: supabase/before_v3_rollback.sql (v3 객체만 삭제)
--
-- 보안 원칙 요약
--   * anon(로그인 안 한 요청): v3 테이블·함수 권한 없음.
--   * authenticated: v3 테이블 SELECT만(RLS가 범위를 제한). INSERT/UPDATE/DELETE 권한 없음.
--     → 모든 쓰기는 SECURITY DEFINER RPC(before_*)로만. RPC 안에서 auth.uid()와 멤버십·역할을 다시 확인.
--   * 역할(employee / security_admin)의 근거는 서버의 memberships 테이블뿐. 클라이언트가 role을 보낼 방법이 없음.
--   * audit_events는 누구도(관리자·DB 소유자 포함) 수정·삭제할 수 없음(트리거로 차단).
--   * 자유 입력란은 서버에서도 전화·주민번호·카드·이메일 형태를 ●●●로 가립니다(클라이언트 마스킹의 2중 방어).
--
-- 오류 메시지(클라이언트는 message 문자열로 분류):
--   'not authenticated'      로그인 필요
--   'forbidden'              권한 없음(존재하지 않는 대상도 같은 메시지 → 존재 여부 노출 방지)
--   'invalid_input: <필드>'  입력 오류
--   'stale_version'          다른 곳에서 먼저 바뀜(최신 데이터로 갱신 후 다시)
--   'invalid_transition'     지금 상태에서 허용되지 않는 전이
--   'too many attempts'      속도 제한(조직 생성 5/일, 초대 코드 실패 10/시간, 사건 보고 20/시간)
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. 사전 점검: 같은 이름의 "다른" 테이블이 이미 있으면 아무것도 바꾸지 않고 중단
--    (예: 다른 앱이 만든 public.profiles). v3가 이미 적용된 경우는 통과합니다.
-- ---------------------------------------------------------------------
do $$
declare
  spec constant jsonb := '{
    "organizations":      ["id","name","created_by","created_at"],
    "org_invites":        ["org_id","role","code","created_at"],
    "profiles":           ["user_id","display_name","created_at","updated_at"],
    "memberships":        ["org_id","user_id","role","joined_at"],
    "incidents":          ["id","org_id","reporter_id","client_request_id","kind","title","status","version"],
    "incident_events":    ["id","incident_id","org_id","actor_id","type","payload","created_at"],
    "exposure_types":     ["code","label","description","sort"],
    "incident_exposures": ["incident_id","org_id","code","certainty","set_by","updated_at"],
    "response_tasks":     ["id","incident_id","org_id","owner_role","status","version"],
    "audit_events":       ["id","org_id","actor_id","action","target_type","target_id","detail","created_at"],
    "org_join_attempts":  ["user_id","at"]
  }';
  t text; c text;
begin
  for t in select jsonb_object_keys(spec) loop
    if to_regclass('public.' || t) is not null then
      for c in select jsonb_array_elements_text(spec -> t) loop
        if not exists (select 1 from information_schema.columns
                       where table_schema = 'public' and table_name = t and column_name = c) then
          raise exception 'BEFORE v3: public.% 테이블이 이미 있지만 구조가 다릅니다(열 "%" 없음). 다른 앱의 테이블인지 먼저 확인하세요.', t, c;
        end if;
      end loop;
    end if;
  end loop;
end $$;

-- pgcrypto(gen_random_bytes): Supabase에서는 extensions 스키마에 이미 있습니다. 없을 때만 만듭니다.
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pgcrypto') then
    create schema if not exists extensions;
    create extension pgcrypto with schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1. 순수 도우미(테이블보다 먼저: CHECK 제약에서 사용)
-- ---------------------------------------------------------------------

-- https 주소만 허용. 사용자 정보(user@host) 트릭, 공백·따옴표·꺾쇠, javascript: 등은 모두 거부.
create or replace function public.before_is_https_url(p text) returns boolean
language sql immutable set search_path = public, extensions as $$
  select p is not null
     and char_length(p) <= 500
     and p ~ '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]<>"''`\\]*)?$';
$$;

-- 개인정보 형태 가리기(서버 측 2중 방어). 클라이언트와 같은 표시 '●●●'.
--  순서: 이메일 → 주민등록번호(6-7) → 카드번호(13~16자리) → 전화번호(0으로 시작)
--  112·118·1332 같은 짧은 공공 번호는 건드리지 않습니다.
create or replace function public.before_mask_pii(p text) returns text
language sql immutable set search_path = public, extensions as $$
  select case when p is null then null else
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(p,
            '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}', '●●●', 'g'),
          '\d{6}[ -]?[1-8]\d{6}', '●●●', 'g'),
        '\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,4}', '●●●', 'g'),
      '0\d{1,2}[ .-]?\d{3,4}[ .-]?\d{4}', '●●●', 'g')
  end;
$$;

-- 텍스트 입력 검증: 제어 문자 거부(여러 줄 입력은 줄바꿈·탭 허용) → 앞뒤 공백 제거 → 마스킹 → 길이 확인
create or replace function public.before_text(p_value text, p_field text, p_min integer, p_max integer,
                                              p_multiline boolean default false, p_mask boolean default true)
returns text language plpgsql immutable set search_path = public, extensions as $$
declare v text := coalesce(p_value, '');
begin
  if char_length(v) > p_max * 4 + 64 then
    raise exception 'invalid_input: %', p_field using detail = 'too long';
  end if;
  if (case when p_multiline then regexp_replace(v, '[\n\r\t]', '', 'g') else v end) ~ '[[:cntrl:]]' then
    raise exception 'invalid_input: %', p_field using detail = 'control characters are not allowed';
  end if;
  v := btrim(v, E' \t\r\n');
  if p_mask then v := public.before_mask_pii(v); end if;
  if char_length(v) < p_min or char_length(v) > p_max then
    raise exception 'invalid_input: %', p_field using detail = format('length must be %s..%s', p_min, p_max);
  end if;
  return v;
end $$;

-- jsonb 안의 모든 문자열 값을 마스킹(키는 그대로). 깊이 8단계 초과는 거부.
create or replace function public.before_mask_jsonb(p jsonb, p_field text, p_depth integer default 0)
returns jsonb language plpgsql immutable set search_path = public, extensions as $$
declare r jsonb;
begin
  if p is null then return null; end if;
  if p_depth > 8 then
    raise exception 'invalid_input: %', p_field using detail = 'nested too deeply';
  end if;
  case jsonb_typeof(p)
    when 'string' then
      return to_jsonb(public.before_mask_pii(p #>> '{}'));
    when 'array' then
      select coalesce(jsonb_agg(public.before_mask_jsonb(e, p_field, p_depth + 1) order by n), '[]'::jsonb)
        into r from jsonb_array_elements(p) with ordinality as t(e, n);
      return r;
    when 'object' then
      select coalesce(jsonb_object_agg(k, public.before_mask_jsonb(v, p_field, p_depth + 1)), '{}'::jsonb)
        into r from jsonb_each(p) as t(k, v);
      return r;
    else
      return p;
  end case;
end $$;

-- jsonb 객체 입력 검증: 객체인지, 마스킹 후 크기(바이트) 제한
create or replace function public.before_json_object(p jsonb, p_field text, p_max_bytes integer)
returns jsonb language plpgsql immutable set search_path = public, extensions as $$
declare v jsonb := coalesce(p, '{}'::jsonb);
begin
  if jsonb_typeof(v) <> 'object' then
    raise exception 'invalid_input: %', p_field using detail = 'must be a JSON object';
  end if;
  if octet_length(v::text) > p_max_bytes * 4 then
    raise exception 'invalid_input: %', p_field using detail = format('max %s bytes', p_max_bytes);
  end if;
  v := public.before_mask_jsonb(v, p_field);
  if octet_length(v::text) > p_max_bytes then
    raise exception 'invalid_input: %', p_field using detail = format('max %s bytes', p_max_bytes);
  end if;
  return v;
end $$;

-- 과제 jsonb에서 문자열 필드 꺼내기(없거나 null이면 '', 문자열이 아니면 거부)
create or replace function public.before_json_str(p jsonb, p_key text)
returns text language plpgsql immutable set search_path = public, extensions as $$
begin
  if p is null or not (p ? p_key) or jsonb_typeof(p -> p_key) = 'null' then return ''; end if;
  if jsonb_typeof(p -> p_key) <> 'string' then
    raise exception 'invalid_input: tasks.%', p_key using detail = 'must be a string';
  end if;
  return p ->> p_key;
end $$;

-- ---------------------------------------------------------------------
-- 2. 테이블
-- ---------------------------------------------------------------------

-- 조직(훈련 조직 포함)
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists organizations_created_by_at on public.organizations(created_by, created_at desc);

-- 초대 코드: 조직×역할마다 1개. 8자, 헷갈리는 글자(0/O/1/I) 제외, 암호학적 난수. 보안 담당자만 조회.
create table if not exists public.org_invites (
  org_id     uuid not null references public.organizations(id) on delete cascade,
  role       text not null check (role in ('employee','security_admin')),
  code       text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz not null default now(),
  primary key (org_id, role)
);

-- 표시 이름(전역 1개). 실제 이름일 필요 없음.
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 20),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- 역할의 유일한 근거. 클라이언트 쓰기 금지(RPC만).
-- user_id → profiles: PostgREST에서 memberships?select=*,profiles(display_name) 처럼 이름을 함께 읽을 수 있게.
create table if not exists public.memberships (
  org_id    uuid not null references public.organizations(id) on delete cascade,
  user_id   uuid not null references public.profiles(user_id) on delete cascade,
  role      text not null check (role in ('employee','security_admin')),
  joined_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists memberships_user on public.memberships(user_id);

-- 사건. 직원은 자기가 보고한 사건만, 보안 담당자는 자기 조직 전체.
create table if not exists public.incidents (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations(id) on delete cascade,
  reporter_id          uuid references public.profiles(user_id) on delete set null,
  client_request_id    uuid not null,
  kind                 text not null check (kind in ('login_approval','mfa_code','app_permission','consent','message','other')),
  title                text not null check (char_length(title) between 1 and 120),
  summary              text not null default '' check (char_length(summary) <= 2000),
  intent               text not null check (intent in ('initiated','not_initiated','unsure')),
  request              jsonb not null default '{}'::jsonb
                         check (jsonb_typeof(request) = 'object' and octet_length(request::text) <= 4096),
  analysis             jsonb not null default '{}'::jsonb
                         check (jsonb_typeof(analysis) = 'object' and octet_length(analysis::text) <= 8192),
  level                text not null check (level in ('mismatch','caution','consistent','unknown')),
  status               text not null default 'reported'
                         check (status in ('reported','acknowledged','action_assigned','employee_reported','verified')),
  assigned_to          uuid references public.profiles(user_id) on delete set null,
  version              integer not null default 1 check (version >= 1),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  acknowledged_at      timestamptz,   -- 처음 확인한 시각(확인 또는 첫 계획 전송)
  plan_sent_at         timestamptz,   -- 처음 대응 계획을 보낸 시각
  employee_reported_at timestamptz,   -- 마지막으로 직원 조치 보고 상태가 된 시각
  verified_at          timestamptz,   -- 종결(검증 완료) 시각
  constraint incidents_reporter_request_key unique (reporter_id, client_request_id),
  constraint incidents_id_org_key unique (id, org_id)   -- 하위 테이블의 (incident_id, org_id) 일치 보장용
);
create index if not exists incidents_org_created on public.incidents(org_id, created_at desc);
create index if not exists incidents_reporter_created on public.incidents(reporter_id, created_at desc);

-- 타임라인(append-only). org_id는 실시간 필터용이며 사건의 org_id와 항상 같습니다(복합 FK).
create table if not exists public.incident_events (
  id          bigserial primary key,
  incident_id uuid not null,
  org_id      uuid not null,
  actor_id    uuid,                -- 기록이므로 FK 없음(사용자가 지워져도 남음)
  type        text not null check (type in ('reported','acknowledged','plan_sent','task_reported','task_verified',
                                            'task_reopened','exposure_updated','note','verified')),
  payload     jsonb not null default '{}'::jsonb
                check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 16384),
  created_at  timestamptz not null default now(),
  constraint incident_events_incident_fkey foreign key (incident_id, org_id)
    references public.incidents(id, org_id) on delete cascade
);
create index if not exists incident_events_incident on public.incident_events(incident_id, id);
create index if not exists incident_events_org on public.incident_events(org_id, id);

-- 노출 정보 "유형"(참조 데이터). 실제 값은 받지도 저장하지도 않습니다.
create table if not exists public.exposure_types (
  code        text primary key check (code ~ '^[a-z_]{1,32}$'),
  label       text not null check (char_length(label) between 1 and 40),
  description text not null default '' check (char_length(description) <= 200),
  sort        integer not null default 0
);

-- 사건별 노출 유형. confirmed는 보안 담당자만.
create table if not exists public.incident_exposures (
  incident_id uuid not null,
  org_id      uuid not null,
  code        text not null references public.exposure_types(code),
  certainty   text not null check (certainty in ('suspected','confirmed')),
  set_by      uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (incident_id, code),
  constraint incident_exposures_incident_fkey foreign key (incident_id, org_id)
    references public.incidents(id, org_id) on delete cascade
);
create index if not exists incident_exposures_org on public.incident_exposures(org_id);

-- 대응 과제. URL은 https만.
create table if not exists public.response_tasks (
  id           uuid primary key default gen_random_uuid(),
  incident_id  uuid not null,
  org_id       uuid not null,
  rule_id      text check (rule_id is null or char_length(rule_id) between 1 and 64),
  title        text not null check (char_length(title) between 1 and 120),
  why          text not null default '' check (char_length(why) <= 500),
  how          text not null default '' check (char_length(how) <= 1000),
  where_label  text not null default '' check (char_length(where_label) <= 80),
  where_url    text check (where_url is null or public.before_is_https_url(where_url)),
  source_label text not null default '' check (char_length(source_label) <= 80),
  source_url   text check (source_url is null or public.before_is_https_url(source_url)),
  owner_role   text not null check (owner_role in ('employee','security_admin')),
  status       text not null default 'todo' check (status in ('todo','employee_done','verified','not_applicable')),
  sort         integer not null default 0,
  note         text not null default '' check (char_length(note) <= 500),
  version      integer not null default 1 check (version >= 1),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint response_tasks_incident_fkey foreign key (incident_id, org_id)
    references public.incidents(id, org_id) on delete cascade
);
create index if not exists response_tasks_incident on public.response_tasks(incident_id, sort);
create index if not exists response_tasks_org on public.response_tasks(org_id);

-- 감사 기록: 보안 담당자만 조회, 누구도 수정·삭제 불가.
-- org_id에 FK를 걸지 않습니다: 조직이 지워져도 감사 기록은 남아야 하기 때문입니다.
create table if not exists public.audit_events (
  id          bigserial primary key,
  org_id      uuid,
  actor_id    uuid,
  action      text not null check (char_length(action) between 1 and 64),
  target_type text not null default '' check (char_length(target_type) <= 32),
  target_id   uuid,
  detail      jsonb not null default '{}'::jsonb
                check (jsonb_typeof(detail) = 'object' and octet_length(detail::text) <= 4096),
  created_at  timestamptz not null default now()
);
create index if not exists audit_events_org on public.audit_events(org_id, id desc);

-- 초대 코드 실패 기록(추측 제한). 클라이언트는 읽지도 쓰지도 못합니다.
create table if not exists public.org_join_attempts (
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists org_join_attempts_user_at on public.org_join_attempts(user_id, at desc);

-- 사건 보고 제한(1시간 20건)은 incidents(reporter_id, created_at)에서 계산합니다(별도 표 없음).

comment on table public.organizations      is 'BEFORE v3: 조직';
comment on table public.org_invites        is 'BEFORE v3: 초대 코드(보안 담당자만 조회)';
comment on table public.profiles           is 'BEFORE v3: 표시 이름';
comment on table public.memberships        is 'BEFORE v3: 조직 구성원과 역할(역할의 유일한 근거)';
comment on table public.incidents          is 'BEFORE v3: 사건';
comment on table public.incident_events    is 'BEFORE v3: 사건 타임라인(append-only)';
comment on table public.exposure_types     is 'BEFORE v3: 노출 정보 유형(참조 데이터)';
comment on table public.incident_exposures is 'BEFORE v3: 사건별 노출 유형';
comment on table public.response_tasks     is 'BEFORE v3: 대응 과제';
comment on table public.audit_events       is 'BEFORE v3: 감사 기록(수정·삭제 불가)';
comment on table public.org_join_attempts  is 'BEFORE v3: 초대 코드 실패 기록';

-- ---------------------------------------------------------------------
-- 3. append-only 보호 트리거
-- ---------------------------------------------------------------------

-- audit_events: UPDATE·DELETE·TRUNCATE 모두 거부(DB 소유자 포함).
create or replace function public.before_audit_immutable() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  raise exception 'audit_events is append-only (수정·삭제 불가)';
end $$;
drop trigger if exists audit_events_immutable on public.audit_events;
create trigger audit_events_immutable before update or delete on public.audit_events
  for each row execute function public.before_audit_immutable();
drop trigger if exists audit_events_no_truncate on public.audit_events;
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function public.before_audit_immutable();

-- incident_events: UPDATE·TRUNCATE 거부. DELETE는 사건/조직 삭제에 따른 연쇄 삭제(FK cascade)만 허용.
create or replace function public.before_events_append_only() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;  -- 상위 행 삭제로 인한 FK 연쇄 삭제
  end if;
  raise exception 'incident_events is append-only';
end $$;
drop trigger if exists incident_events_append_only on public.incident_events;
create trigger incident_events_append_only before update or delete on public.incident_events
  for each row execute function public.before_events_append_only();
drop trigger if exists incident_events_no_truncate on public.incident_events;
create trigger incident_events_no_truncate before truncate on public.incident_events
  for each statement execute function public.before_events_append_only();

-- ---------------------------------------------------------------------
-- 4. 권한 도우미(SECURITY DEFINER, STABLE) — RLS 정책 안에서 memberships를 다시 조회할 때
--    무한 재귀를 피하려고 분리합니다. 모두 "호출한 사용자 자신"에 대한 사실만 돌려줍니다.
-- ---------------------------------------------------------------------
create or replace function public.before_is_member(p_org_id uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org_id and m.user_id = auth.uid());
$$;

create or replace function public.before_is_admin(p_org_id uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.memberships m
                 where m.org_id = p_org_id and m.user_id = auth.uid() and m.role = 'security_admin');
$$;

-- 사건을 볼 수 있나: 그 조직의 보안 담당자, 또는 (보고자이면서 아직 그 조직의 구성원)
-- 구성원 조건 때문에 내보낸 직원은 즉시 자기 사건도 볼 수 없습니다.
create or replace function public.before_can_view_incident(p_incident_id uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1 from public.incidents i
    where i.id = p_incident_id
      and (public.before_is_admin(i.org_id)
           or (i.reporter_id = auth.uid() and public.before_is_member(i.org_id))));
$$;

-- 표시 이름을 볼 수 있나: 본인 / 내가 보안 담당자인 조직의 구성원 / 내가 속한 조직의 보안 담당자
create or replace function public.before_can_view_profile(p_user_id uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select auth.uid() is not null and (
    p_user_id = auth.uid()
    or exists (
      select 1
      from public.memberships me
      join public.memberships them on them.org_id = me.org_id
      where me.user_id = auth.uid() and them.user_id = p_user_id
        and (me.role = 'security_admin' or them.role = 'security_admin')));
$$;

-- ---------------------------------------------------------------------
-- 5. 내부 도우미(클라이언트 실행 불가)
-- ---------------------------------------------------------------------

-- 초대 코드: 32자 알파벳(256 % 32 = 0 → 치우침 없음) × 8자 = 40비트, gen_random_bytes(암호학적 난수)
create or replace function public.before_new_invite_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare c text;
begin
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 32), 1), '' order by i)
      into c
      from (select gen_random_bytes(8) as b) s, generate_series(0, 7) as i;
    exit when not exists (select 1 from public.org_invites where code = c);
  end loop;
  return c;
end $$;

create or replace function public.before_audit(p_org_id uuid, p_action text, p_target_type text,
                                               p_target_id uuid, p_detail jsonb default '{}'::jsonb)
returns void language sql volatile set search_path = public, extensions as $$
  insert into public.audit_events(org_id, actor_id, action, target_type, target_id, detail)
  values (p_org_id, auth.uid(), p_action, coalesce(p_target_type, ''), p_target_id, coalesce(p_detail, '{}'::jsonb));
$$;

create or replace function public.before_add_event(p_incident_id uuid, p_org_id uuid, p_type text, p_payload jsonb)
returns public.incident_events language sql volatile set search_path = public, extensions as $$
  insert into public.incident_events(incident_id, org_id, actor_id, type, payload)
  values (p_incident_id, p_org_id, auth.uid(), p_type, coalesce(p_payload, '{}'::jsonb))
  returning *;
$$;

create or replace function public.before_upsert_profile(p_user_id uuid, p_display_name text) returns void
language sql volatile set search_path = public, extensions as $$
  insert into public.profiles(user_id, display_name) values (p_user_id, p_display_name)
  on conflict (user_id) do update set display_name = excluded.display_name, updated_at = now();
$$;

-- 노출 유형 코드 배열 검증: null → 빈 배열, 중복 제거, 모르는 코드는 거부
create or replace function public.before_exposure_codes(p_codes text[]) returns text[]
language plpgsql stable set search_path = public, extensions as $$
declare v text[];
begin
  select coalesce(array_agg(distinct c order by c), '{}') into v from unnest(coalesce(p_codes, '{}')) as c;
  if exists (select 1 from unnest(v) c where c is null or not exists (select 1 from public.exposure_types t where t.code = c)) then
    raise exception 'invalid_input: exposures' using detail = 'unknown exposure code';
  end if;
  return v;
end $$;

create or replace function public.before_exposure_list(p_incident_id uuid) returns jsonb
language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'certainty', e.certainty) order by t.sort, e.code), '[]'::jsonb)
  from public.incident_exposures e join public.exposure_types t on t.code = e.code
  where e.incident_id = p_incident_id;
$$;

-- ---------------------------------------------------------------------
-- 6. RPC (모두 SECURITY DEFINER, auth.uid() 확인 → 권한 → 입력 → 버전 → 전이 순서로 검사)
-- ---------------------------------------------------------------------

-- 조직 만들기: 만든 사람은 security_admin. 사용자당 하루 5개.
create or replace function public.before_create_org(p_org_name text, p_display_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_name text; v_display text; v_org public.organizations; v_emp text; v_adm text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_name    := public.before_text(p_org_name, 'org_name', 1, 60);
  v_display := public.before_text(p_display_name, 'display_name', 1, 20);

  perform pg_advisory_xact_lock(hashtextextended('before_v3:create_org:' || v_uid::text, 0));
  if (select count(*) from public.organizations o
      where o.created_by = v_uid and o.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many attempts' using detail = 'organization limit: 5 per day';
  end if;

  perform public.before_upsert_profile(v_uid, v_display);
  insert into public.organizations(name, created_by) values (v_name, v_uid) returning * into v_org;
  insert into public.memberships(org_id, user_id, role) values (v_org.id, v_uid, 'security_admin');
  v_emp := public.before_new_invite_code();
  insert into public.org_invites(org_id, role, code) values (v_org.id, 'employee', v_emp);
  v_adm := public.before_new_invite_code();
  insert into public.org_invites(org_id, role, code) values (v_org.id, 'security_admin', v_adm);

  perform public.before_audit(v_org.id, 'org.created', 'organization', v_org.id, jsonb_build_object('name', v_org.name));
  return jsonb_build_object('org_id', v_org.id, 'name', v_org.name, 'employee_code', v_emp, 'admin_code', v_adm);
end $$;

-- 초대 코드로 참여: 코드가 가리키는 초대의 role로 가입. 이미 구성원이면 역할 유지(강등·승격 없음), 이름만 갱신.
--  * 틀린 코드는 실패를 기록하고 "빈 결과(null)"를 돌려줍니다(raise 하면 기록이 롤백되므로).
--  * 최근 1시간 실패가 10번 이상이면 맞는 코드여도 'too many attempts'.
create or replace function public.before_join_org(p_code text, p_display_name text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_code text; v_display text; v_inv public.org_invites; v_role text; v_name text; v_new integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended('before_v3:join:' || v_uid::text, 0));
  if (select count(*) from public.org_join_attempts a
      where a.user_id = v_uid and a.at > now() - interval '1 hour') >= 10 then
    raise exception 'too many attempts' using detail = 'invite code: 10 failures per hour';
  end if;
  v_display := public.before_text(p_display_name, 'display_name', 1, 20);

  -- 소문자·공백·하이픈 입력 허용(ABCD-EFGH, abcd efgh)
  v_code := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select * into v_inv from public.org_invites i where i.code = v_code;
  if not found then
    delete from public.org_join_attempts where user_id = v_uid and at < now() - interval '1 day'; -- 오래된 기록 정리
    insert into public.org_join_attempts(user_id) values (v_uid);
    return null;  -- 빈 결과 = 코드가 맞지 않음
  end if;

  perform public.before_upsert_profile(v_uid, v_display);
  insert into public.memberships(org_id, user_id, role) values (v_inv.org_id, v_uid, v_inv.role)
    on conflict (org_id, user_id) do nothing;
  get diagnostics v_new = row_count;
  select m.role into v_role from public.memberships m where m.org_id = v_inv.org_id and m.user_id = v_uid;
  select o.name into v_name from public.organizations o where o.id = v_inv.org_id;

  perform public.before_audit(v_inv.org_id, case when v_new > 0 then 'member.joined' else 'member.rejoined' end,
                              'membership', v_uid, jsonb_build_object('role', v_role, 'invite_role', v_inv.role));
  return jsonb_build_object('org_id', v_inv.org_id, 'name', v_name, 'role', v_role);
end $$;

-- 초대 코드 재발급(보안 담당자). 이전 코드는 즉시 무효.
create or replace function public.before_rotate_invite(p_org_id uuid, p_role text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_code text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.before_is_admin(p_org_id) then raise exception 'forbidden'; end if;
  if p_role is null or p_role not in ('employee','security_admin') then raise exception 'invalid_input: role'; end if;
  v_code := public.before_new_invite_code();
  insert into public.org_invites(org_id, role, code) values (p_org_id, p_role, v_code)
    on conflict (org_id, role) do update set code = excluded.code, created_at = now();
  perform public.before_audit(p_org_id, 'invite.rotated', 'organization', p_org_id, jsonb_build_object('role', p_role));
  return v_code;  -- 감사 기록에는 코드를 남기지 않습니다
end $$;

-- 구성원 내보내기(보안 담당자). 마지막 보안 담당자는 내보낼 수 없음(자기 자신 포함).
create or replace function public.before_remove_member(p_org_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_role text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.before_is_admin(p_org_id) then raise exception 'forbidden'; end if;
  perform 1 from public.organizations where id = p_org_id for no key update;  -- 동시 내보내기 직렬화(보안 담당자 0명 방지)
  if not public.before_is_admin(p_org_id) then raise exception 'forbidden'; end if;  -- 잠금을 기다리는 동안 내가 내보내졌을 수 있음
  select m.role into v_role from public.memberships m where m.org_id = p_org_id and m.user_id = p_user_id;
  if not found then raise exception 'invalid_input: user_id' using detail = 'not a member'; end if;
  if v_role = 'security_admin' and (select count(*) from public.memberships m
                                    where m.org_id = p_org_id and m.role = 'security_admin') <= 1 then
    raise exception 'invalid_transition' using detail = 'cannot remove the last security_admin';
  end if;
  delete from public.memberships where org_id = p_org_id and user_id = p_user_id;
  perform public.before_audit(p_org_id, 'member.removed', 'membership', p_user_id, jsonb_build_object('role', v_role));
end $$;

-- 표시 이름 바꾸기(본인)
create or replace function public.before_set_display_name(p_display_name text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_display text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_display := public.before_text(p_display_name, 'display_name', 1, 20);
  perform public.before_upsert_profile(v_uid, v_display);
  perform public.before_audit(null, 'profile.renamed', 'profile', v_uid, '{}'::jsonb);  -- 조직 무관 → 운영자만 조회
end $$;

-- 사건 보고(조직 구성원). 같은 (보고자, client_request_id)면 기존 행을 그대로 돌려줍니다(멱등).
create or replace function public.before_report_incident(
  p_org_id uuid, p_client_request_id uuid, p_kind text, p_title text, p_summary text,
  p_intent text, p_level text, p_request jsonb default '{}'::jsonb, p_analysis jsonb default '{}'::jsonb,
  p_exposures text[] default '{}'::text[])
returns public.incidents language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_inc public.incidents; v_title text; v_summary text; v_request jsonb; v_analysis jsonb; v_codes text[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_org_id is null or not public.before_is_member(p_org_id) then raise exception 'forbidden'; end if;
  if p_client_request_id is null then raise exception 'invalid_input: client_request_id'; end if;

  perform pg_advisory_xact_lock(hashtextextended('before_v3:report:' || v_uid::text, 0));
  -- 멱등: 제한·검증보다 먼저 확인 → 오프라인 outbox 재전송은 항상 같은 결과
  select * into v_inc from public.incidents i where i.reporter_id = v_uid and i.client_request_id = p_client_request_id;
  if found then
    if v_inc.org_id <> p_org_id then
      raise exception 'invalid_input: client_request_id' using detail = 'already used for another organization';
    end if;
    return v_inc;
  end if;

  if p_kind is null or p_kind not in ('login_approval','mfa_code','app_permission','consent','message','other') then
    raise exception 'invalid_input: kind'; end if;
  if p_intent is null or p_intent not in ('initiated','not_initiated','unsure') then
    raise exception 'invalid_input: intent'; end if;
  if p_level is null or p_level not in ('mismatch','caution','consistent','unknown') then
    raise exception 'invalid_input: level'; end if;
  v_title    := public.before_text(p_title, 'title', 1, 120);
  v_summary  := public.before_text(p_summary, 'summary', 0, 2000, true);
  v_request  := public.before_json_object(p_request, 'request', 4096);
  v_analysis := public.before_json_object(p_analysis, 'analysis', 8192);
  v_codes    := public.before_exposure_codes(p_exposures);

  if (select count(*) from public.incidents i
      where i.reporter_id = v_uid and i.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too many attempts' using detail = 'incident reports: 20 per hour';
  end if;

  insert into public.incidents(org_id, reporter_id, client_request_id, kind, title, summary, intent,
                               request, analysis, level, status, version)
  values (p_org_id, v_uid, p_client_request_id, p_kind, v_title, v_summary, p_intent,
          v_request, v_analysis, p_level, 'reported', 1)
  on conflict (reporter_id, client_request_id) do nothing
  returning * into v_inc;
  if not found then  -- (잠금 때문에 사실상 없지만) 동시에 같은 요청이 먼저 저장된 경우
    select * into v_inc from public.incidents i where i.reporter_id = v_uid and i.client_request_id = p_client_request_id;
    return v_inc;
  end if;

  insert into public.incident_exposures(incident_id, org_id, code, certainty, set_by)
  select v_inc.id, v_inc.org_id, c, 'suspected', v_uid from unnest(v_codes) as c;

  perform public.before_add_event(v_inc.id, v_inc.org_id, 'reported',
    jsonb_build_object('kind', v_inc.kind, 'intent', v_inc.intent, 'level', v_inc.level, 'exposures', to_jsonb(v_codes)));
  perform public.before_audit(v_inc.org_id, 'incident.reported', 'incident', v_inc.id,
    jsonb_build_object('kind', v_inc.kind, 'level', v_inc.level));
  return v_inc;
end $$;

-- 확인(보안 담당자): reported → acknowledged, 담당자 = 호출자
create or replace function public.before_acknowledge(p_incident_id uuid, p_expected_version integer)
returns public.incidents language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_inc public.incidents;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_inc from public.incidents where id = p_incident_id for update;
  if not found or not public.before_is_admin(v_inc.org_id) then raise exception 'forbidden'; end if;
  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  if v_inc.version <> p_expected_version then raise exception 'stale_version'; end if;
  if v_inc.status <> 'reported' then raise exception 'invalid_transition'; end if;

  update public.incidents
     set status = 'acknowledged', assigned_to = v_uid, acknowledged_at = coalesce(acknowledged_at, now()),
         version = version + 1, updated_at = now()
   where id = p_incident_id returning * into v_inc;
  perform public.before_add_event(v_inc.id, v_inc.org_id, 'acknowledged',
    jsonb_build_object('from', 'reported', 'to', 'acknowledged'));
  perform public.before_audit(v_inc.org_id, 'incident.acknowledged', 'incident', v_inc.id, '{}'::jsonb);
  return v_inc;
end $$;

-- 대응 계획 보내기(보안 담당자): reported/acknowledged/action_assigned/employee_reported → action_assigned
-- p_tasks: [{rule_id?, title, why?, how?, where_label?, where_url?, source_label?, source_url?, owner_role}, ...]
--          (0~20개, 사건당 합계 50개 이하, 배열 순서대로 정렬, 그 밖의 키는 무시)
create or replace function public.before_send_plan(p_incident_id uuid, p_expected_version integer,
                                                   p_tasks jsonb, p_message text default null)
returns public.incidents language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_inc public.incidents; v_from text; v_message text; v_t jsonb; v_n bigint; v_base integer;
  v_title text; v_owner text; v_where_url text; v_source_url text; v_rule text;
  v_task public.response_tasks; v_summary jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_inc from public.incidents where id = p_incident_id for update;
  if not found or not public.before_is_admin(v_inc.org_id) then raise exception 'forbidden'; end if;

  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    raise exception 'invalid_input: tasks' using detail = 'must be a JSON array'; end if;
  if jsonb_array_length(p_tasks) > 20 then
    raise exception 'invalid_input: tasks' using detail = 'max 20 tasks per plan'; end if;
  v_message := public.before_text(p_message, 'message', 0, 1000, true);

  if v_inc.version <> p_expected_version then raise exception 'stale_version'; end if;
  if v_inc.status not in ('reported','acknowledged','action_assigned','employee_reported') then
    raise exception 'invalid_transition'; end if;
  if (select count(*) from public.response_tasks where incident_id = v_inc.id) + jsonb_array_length(p_tasks) > 50 then
    raise exception 'invalid_input: tasks' using detail = 'max 50 tasks per incident'; end if;

  select coalesce(max(sort), 0) into v_base from public.response_tasks where incident_id = v_inc.id;
  for v_t, v_n in select e, n from jsonb_array_elements(p_tasks) with ordinality as t(e, n) loop
    if jsonb_typeof(v_t) <> 'object' then
      raise exception 'invalid_input: tasks' using detail = 'each task must be an object'; end if;
    v_owner := public.before_json_str(v_t, 'owner_role');
    if v_owner not in ('employee','security_admin') then raise exception 'invalid_input: tasks.owner_role'; end if;
    v_title := public.before_text(public.before_json_str(v_t, 'title'), 'tasks.title', 1, 120, false, false);
    v_rule  := nullif(public.before_text(public.before_json_str(v_t, 'rule_id'), 'tasks.rule_id', 0, 64, false, false), '');
    v_where_url  := nullif(btrim(public.before_json_str(v_t, 'where_url')), '');
    v_source_url := nullif(btrim(public.before_json_str(v_t, 'source_url')), '');
    if v_where_url is not null and not public.before_is_https_url(v_where_url) then
      raise exception 'invalid_input: tasks.where_url' using detail = 'https only'; end if;
    if v_source_url is not null and not public.before_is_https_url(v_source_url) then
      raise exception 'invalid_input: tasks.source_url' using detail = 'https only'; end if;

    insert into public.response_tasks(incident_id, org_id, rule_id, title, why, how, where_label, where_url,
                                      source_label, source_url, owner_role, status, sort, created_by)
    values (v_inc.id, v_inc.org_id, v_rule, v_title,
            public.before_text(public.before_json_str(v_t, 'why'), 'tasks.why', 0, 500, true, false),
            public.before_text(public.before_json_str(v_t, 'how'), 'tasks.how', 0, 1000, true, false),
            public.before_text(public.before_json_str(v_t, 'where_label'), 'tasks.where_label', 0, 80, false, false),
            v_where_url,
            public.before_text(public.before_json_str(v_t, 'source_label'), 'tasks.source_label', 0, 80, false, false),
            v_source_url, v_owner, 'todo', v_base + v_n::integer, v_uid)
    returning * into v_task;
    v_summary := v_summary || jsonb_build_array(jsonb_build_object('id', v_task.id, 'title', v_task.title, 'owner_role', v_task.owner_role));
  end loop;

  v_from := v_inc.status;
  update public.incidents
     set status = 'action_assigned', assigned_to = coalesce(assigned_to, v_uid),
         acknowledged_at = coalesce(acknowledged_at, now()), plan_sent_at = coalesce(plan_sent_at, now()),
         version = version + 1, updated_at = now()
   where id = v_inc.id returning * into v_inc;
  perform public.before_add_event(v_inc.id, v_inc.org_id, 'plan_sent',
    jsonb_build_object('from', v_from, 'to', 'action_assigned', 'message', v_message, 'tasks', v_summary));
  perform public.before_audit(v_inc.org_id, 'incident.plan_sent', 'incident', v_inc.id,
    jsonb_build_object('task_count', jsonb_array_length(v_summary)));
  return v_inc;
end $$;

-- 직원 과제 보고(사건 보고자): owner_role=employee 과제만 todo ↔ employee_done.
--  * 직원 과제가 모두 employee_done/verified/not_applicable이 되고 사건이 action_assigned면 → employee_reported
--  * employee_done → todo로 되돌리고 사건이 employee_reported면 → action_assigned
--  * p_expected_version은 과제(response_tasks.version)의 버전
create or replace function public.before_report_task(p_task_id uuid, p_expected_version integer,
                                                     p_done boolean, p_note text default null)
returns public.response_tasks language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_incident_id uuid; v_inc public.incidents; v_task public.response_tasks;
  v_note text; v_from text; v_to text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select incident_id into v_incident_id from public.response_tasks where id = p_task_id;
  if not found then raise exception 'forbidden'; end if;
  -- 잠금 순서: 사건 → 과제(모든 RPC 공통, 교착 방지)
  select * into v_inc from public.incidents where id = v_incident_id for update;
  select * into v_task from public.response_tasks where id = p_task_id for update;
  if v_inc.reporter_id is distinct from v_uid or not public.before_is_member(v_inc.org_id) then
    raise exception 'forbidden'; end if;
  if v_task.owner_role <> 'employee' then
    raise exception 'forbidden' using detail = 'only employee-owned tasks can be reported'; end if;

  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  if p_done is null then raise exception 'invalid_input: done'; end if;
  if p_note is not null then v_note := public.before_text(p_note, 'note', 0, 500, true); end if;

  if v_task.version <> p_expected_version then raise exception 'stale_version'; end if;
  if v_inc.status not in ('action_assigned','employee_reported') then raise exception 'invalid_transition'; end if;
  if not ((p_done and v_task.status = 'todo') or (not p_done and v_task.status = 'employee_done')) then
    raise exception 'invalid_transition'; end if;

  update public.response_tasks
     set status = case when p_done then 'employee_done' else 'todo' end,
         note = coalesce(v_note, note), version = version + 1, updated_at = now()
   where id = p_task_id returning * into v_task;

  v_from := v_inc.status; v_to := v_from;
  if p_done and v_from = 'action_assigned'
     and not exists (select 1 from public.response_tasks t
                     where t.incident_id = v_inc.id and t.owner_role = 'employee' and t.status = 'todo') then
    v_to := 'employee_reported';
  elsif not p_done and v_from = 'employee_reported' then
    v_to := 'action_assigned';
  end if;
  update public.incidents
     set status = v_to,
         employee_reported_at = case when v_to = 'employee_reported' and v_from <> v_to then now() else employee_reported_at end,
         version = version + 1, updated_at = now()
   where id = v_inc.id returning * into v_inc;

  perform public.before_add_event(v_inc.id, v_inc.org_id, 'task_reported',
    jsonb_build_object('task_id', v_task.id, 'title', v_task.title, 'done', p_done, 'task_status', v_task.status,
                       'note', v_note, 'from', v_from, 'to', v_to));
  perform public.before_audit(v_inc.org_id, 'task.reported', 'task', v_task.id,
    jsonb_build_object('incident_id', v_inc.id, 'done', p_done, 'incident_status', v_to));
  return v_task;
end $$;

-- 과제 검증(보안 담당자). p_result:
--  'verified'       employee_done → verified (직원 과제) / todo → verified (보안 담당자 과제)
--  'not_applicable' todo 또는 employee_done → not_applicable
--  'reopen'         employee_done → todo (사건이 employee_reported면 action_assigned로)
--  * p_expected_version은 과제의 버전. 종결된 사건(verified)의 과제는 바꿀 수 없음.
create or replace function public.before_verify_task(p_task_id uuid, p_expected_version integer,
                                                     p_result text, p_note text default null)
returns public.response_tasks language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_incident_id uuid; v_inc public.incidents; v_task public.response_tasks;
  v_note text; v_new text; v_from text; v_to text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select incident_id into v_incident_id from public.response_tasks where id = p_task_id;
  if not found then raise exception 'forbidden'; end if;
  select * into v_inc from public.incidents where id = v_incident_id for update;
  select * into v_task from public.response_tasks where id = p_task_id for update;
  if not public.before_is_admin(v_inc.org_id) then raise exception 'forbidden'; end if;

  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  if p_result is null or p_result not in ('verified','not_applicable','reopen') then
    raise exception 'invalid_input: result'; end if;
  if p_note is not null then v_note := public.before_text(p_note, 'note', 0, 500, true); end if;

  if v_task.version <> p_expected_version then raise exception 'stale_version'; end if;
  if v_inc.status not in ('action_assigned','employee_reported') then raise exception 'invalid_transition'; end if;
  v_new := case
    when p_result = 'verified' and ((v_task.owner_role = 'employee' and v_task.status = 'employee_done')
                                 or (v_task.owner_role = 'security_admin' and v_task.status = 'todo')) then 'verified'
    when p_result = 'not_applicable' and v_task.status in ('todo','employee_done') then 'not_applicable'
    when p_result = 'reopen' and v_task.status = 'employee_done' then 'todo'
  end;
  if v_new is null then raise exception 'invalid_transition'; end if;

  update public.response_tasks
     set status = v_new, note = coalesce(v_note, note), version = version + 1, updated_at = now()
   where id = p_task_id returning * into v_task;

  v_from := v_inc.status;
  v_to := case when p_result = 'reopen' and v_from = 'employee_reported' then 'action_assigned' else v_from end;
  update public.incidents set status = v_to, version = version + 1, updated_at = now()
   where id = v_inc.id returning * into v_inc;

  perform public.before_add_event(v_inc.id, v_inc.org_id,
    case when p_result = 'reopen' then 'task_reopened' else 'task_verified' end,
    jsonb_build_object('task_id', v_task.id, 'title', v_task.title, 'result', p_result, 'task_status', v_task.status,
                       'note', v_note, 'from', v_from, 'to', v_to));
  perform public.before_audit(v_inc.org_id,
    case p_result when 'reopen' then 'task.reopened' when 'not_applicable' then 'task.not_applicable' else 'task.verified' end,
    'task', v_task.id, jsonb_build_object('incident_id', v_inc.id));
  return v_task;
end $$;

-- 노출 유형 설정(교체 방식, p_certainty 단계 안에서 교체):
--  'suspected': 호출 뒤 suspected 목록 = p_codes. 목록에 없는 suspected 행은 삭제.
--               보안 담당자는 목록의 confirmed를 suspected로 낮출 수 있고, 보고자는 confirmed를 건드리지 못함.
--  'confirmed': (보안 담당자만) 호출 뒤 confirmed 목록 = p_codes. 목록에 없던 confirmed는 suspected로 낮춤.
--  보고자는 suspected만, 사건이 verified(종결)되기 전까지.
create or replace function public.before_set_exposures(p_incident_id uuid, p_expected_version integer,
                                                       p_codes text[], p_certainty text)
returns public.incidents language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_inc public.incidents; v_admin boolean; v_reporter boolean; v_codes text[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_inc from public.incidents where id = p_incident_id for update;
  if not found then raise exception 'forbidden'; end if;
  v_admin    := public.before_is_admin(v_inc.org_id);
  v_reporter := v_inc.reporter_id = v_uid and public.before_is_member(v_inc.org_id);
  if not (v_admin or v_reporter) then raise exception 'forbidden'; end if;
  if p_certainty is null or p_certainty not in ('suspected','confirmed') then
    raise exception 'invalid_input: certainty'; end if;
  if p_certainty = 'confirmed' and not v_admin then
    raise exception 'forbidden' using detail = 'only security_admin can confirm exposures'; end if;
  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  v_codes := public.before_exposure_codes(p_codes);

  if v_inc.version <> p_expected_version then raise exception 'stale_version'; end if;
  if not v_admin and v_inc.status = 'verified' then raise exception 'invalid_transition'; end if;

  if p_certainty = 'suspected' then
    delete from public.incident_exposures
     where incident_id = v_inc.id and certainty = 'suspected' and code <> all(v_codes);
    if v_admin then
      insert into public.incident_exposures(incident_id, org_id, code, certainty, set_by)
      select v_inc.id, v_inc.org_id, c, 'suspected', v_uid from unnest(v_codes) as c
      on conflict (incident_id, code) do update
        set certainty = 'suspected', set_by = excluded.set_by, updated_at = now()
        where incident_exposures.certainty <> 'suspected';
    else
      insert into public.incident_exposures(incident_id, org_id, code, certainty, set_by)
      select v_inc.id, v_inc.org_id, c, 'suspected', v_uid from unnest(v_codes) as c
      on conflict (incident_id, code) do nothing;  -- confirmed는 보고자가 바꿀 수 없음
    end if;
  else
    update public.incident_exposures
       set certainty = 'suspected', set_by = v_uid, updated_at = now()
     where incident_id = v_inc.id and certainty = 'confirmed' and code <> all(v_codes);
    insert into public.incident_exposures(incident_id, org_id, code, certainty, set_by)
    select v_inc.id, v_inc.org_id, c, 'confirmed', v_uid from unnest(v_codes) as c
    on conflict (incident_id, code) do update
      set certainty = 'confirmed', set_by = excluded.set_by, updated_at = now()
      where incident_exposures.certainty <> 'confirmed';
  end if;

  update public.incidents set version = version + 1, updated_at = now()
   where id = v_inc.id returning * into v_inc;
  perform public.before_add_event(v_inc.id, v_inc.org_id, 'exposure_updated',
    jsonb_build_object('certainty', p_certainty, 'codes', to_jsonb(v_codes),
                       'exposures', public.before_exposure_list(v_inc.id)));
  perform public.before_audit(v_inc.org_id, 'incident.exposures_set', 'incident', v_inc.id,
    jsonb_build_object('certainty', p_certainty, 'codes', to_jsonb(v_codes)));
  return v_inc;
end $$;

-- 메모(협업 메시지): 보고자(구성원) 또는 보안 담당자. 사건 상태·버전은 바뀌지 않습니다.
create or replace function public.before_add_note(p_incident_id uuid, p_body text)
returns public.incident_events language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_inc public.incidents; v_body text; v_ev public.incident_events;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_inc from public.incidents where id = p_incident_id;
  if not found or not (public.before_is_admin(v_inc.org_id)
                       or (v_inc.reporter_id = v_uid and public.before_is_member(v_inc.org_id))) then
    raise exception 'forbidden'; end if;
  v_body := public.before_text(p_body, 'body', 1, 500, true);
  v_ev := public.before_add_event(v_inc.id, v_inc.org_id, 'note', jsonb_build_object('body', v_body));
  perform public.before_audit(v_inc.org_id, 'incident.note_added', 'incident', v_inc.id,
    jsonb_build_object('event_id', v_ev.id, 'length', char_length(v_body)));
  return v_ev;
end $$;

-- 종결(보안 담당자): 모든 과제가 verified/not_applicable일 때만 → verified
create or replace function public.before_close_incident(p_incident_id uuid, p_expected_version integer,
                                                        p_summary text default null)
returns public.incidents language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid(); v_inc public.incidents; v_summary text; v_from text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_inc from public.incidents where id = p_incident_id for update;
  if not found or not public.before_is_admin(v_inc.org_id) then raise exception 'forbidden'; end if;
  if p_expected_version is null then raise exception 'invalid_input: expected_version'; end if;
  v_summary := public.before_text(p_summary, 'summary', 0, 1000, true);

  if v_inc.version <> p_expected_version then raise exception 'stale_version'; end if;
  if v_inc.status = 'verified' then raise exception 'invalid_transition'; end if;
  if exists (select 1 from public.response_tasks t
             where t.incident_id = v_inc.id and t.status not in ('verified','not_applicable')) then
    raise exception 'invalid_transition' using detail = 'all tasks must be verified or not_applicable';
  end if;

  v_from := v_inc.status;
  update public.incidents
     set status = 'verified', verified_at = now(), version = version + 1, updated_at = now()
   where id = v_inc.id returning * into v_inc;
  perform public.before_add_event(v_inc.id, v_inc.org_id, 'verified',
    jsonb_build_object('from', v_from, 'to', 'verified', 'summary', v_summary));
  perform public.before_audit(v_inc.org_id, 'incident.closed', 'incident', v_inc.id, jsonb_build_object('from', v_from));
  return v_inc;
end $$;

-- ---------------------------------------------------------------------
-- 7. 행 단위 보안(RLS): authenticated에 SELECT 정책만. 쓰기 정책은 일부러 없음(RPC만).
-- ---------------------------------------------------------------------
alter table public.organizations      enable row level security;
alter table public.org_invites        enable row level security;
alter table public.profiles           enable row level security;
alter table public.memberships        enable row level security;
alter table public.incidents          enable row level security;
alter table public.incident_events    enable row level security;
alter table public.exposure_types     enable row level security;
alter table public.incident_exposures enable row level security;
alter table public.response_tasks     enable row level security;
alter table public.audit_events       enable row level security;
alter table public.org_join_attempts  enable row level security;  -- 정책 없음 = 전부 거부

drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations for select to authenticated
  using (public.before_is_member(id));

drop policy if exists org_invites_select on public.org_invites;
create policy org_invites_select on public.org_invites for select to authenticated
  using (public.before_is_admin(org_id));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.before_can_view_profile(user_id));

-- 본인 행 + (보안 담당자) 조직 전체 + (직원) 자기 조직의 보안 담당자 행
drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid())
         or public.before_is_admin(org_id)
         or (role = 'security_admin' and public.before_is_member(org_id)));

-- 보안 담당자: 조직 전체 / 직원: 자기가 보고한 사건(아직 구성원일 때)
drop policy if exists incidents_select on public.incidents;
create policy incidents_select on public.incidents for select to authenticated
  using (public.before_is_admin(org_id)
         or (reporter_id = (select auth.uid()) and public.before_is_member(org_id)));

drop policy if exists incident_events_select on public.incident_events;
create policy incident_events_select on public.incident_events for select to authenticated
  using (public.before_can_view_incident(incident_id));

drop policy if exists exposure_types_select on public.exposure_types;
create policy exposure_types_select on public.exposure_types for select to authenticated
  using (true);

drop policy if exists incident_exposures_select on public.incident_exposures;
create policy incident_exposures_select on public.incident_exposures for select to authenticated
  using (public.before_can_view_incident(incident_id));

drop policy if exists response_tasks_select on public.response_tasks;
create policy response_tasks_select on public.response_tasks for select to authenticated
  using (public.before_can_view_incident(incident_id));

drop policy if exists audit_events_select on public.audit_events;
create policy audit_events_select on public.audit_events for select to authenticated
  using (public.before_is_admin(org_id));

-- ---------------------------------------------------------------------
-- 8. 권한(심층 방어): RLS 이전 단계에서 막습니다.
--    Supabase 기본값은 public 스키마의 새 테이블·함수·시퀀스에 anon/authenticated 권한을 줄 수 있으므로 모두 회수.
-- ---------------------------------------------------------------------
revoke all on table public.organizations, public.org_invites, public.profiles, public.memberships,
                    public.incidents, public.incident_events, public.exposure_types, public.incident_exposures,
                    public.response_tasks, public.audit_events, public.org_join_attempts
  from public, anon, authenticated;
grant select on table public.organizations, public.org_invites, public.profiles, public.memberships,
                      public.incidents, public.incident_events, public.exposure_types, public.incident_exposures,
                      public.response_tasks, public.audit_events
  to authenticated;
-- org_join_attempts: 아무 권한 없음(함수만 기록)
revoke all on sequence public.incident_events_id_seq, public.audit_events_id_seq from public, anon, authenticated;

-- 함수: 일단 전부 회수
revoke all on function
  public.before_is_https_url(text),
  public.before_mask_pii(text),
  public.before_text(text, text, integer, integer, boolean, boolean),
  public.before_mask_jsonb(jsonb, text, integer),
  public.before_json_object(jsonb, text, integer),
  public.before_json_str(jsonb, text),
  public.before_audit_immutable(),
  public.before_events_append_only(),
  public.before_is_member(uuid),
  public.before_is_admin(uuid),
  public.before_can_view_incident(uuid),
  public.before_can_view_profile(uuid),
  public.before_new_invite_code(),
  public.before_audit(uuid, text, text, uuid, jsonb),
  public.before_add_event(uuid, uuid, text, jsonb),
  public.before_upsert_profile(uuid, text),
  public.before_exposure_codes(text[]),
  public.before_exposure_list(uuid),
  public.before_create_org(text, text),
  public.before_join_org(text, text),
  public.before_rotate_invite(uuid, text),
  public.before_remove_member(uuid, uuid),
  public.before_set_display_name(text),
  public.before_report_incident(uuid, uuid, text, text, text, text, text, jsonb, jsonb, text[]),
  public.before_acknowledge(uuid, integer),
  public.before_send_plan(uuid, integer, jsonb, text),
  public.before_report_task(uuid, integer, boolean, text),
  public.before_verify_task(uuid, integer, text, text),
  public.before_set_exposures(uuid, integer, text[], text),
  public.before_add_note(uuid, text),
  public.before_close_incident(uuid, integer, text)
  from public, anon, authenticated;

-- 로그인 사용자에게만: RLS 도우미(정책 평가에 필요) + RPC
grant execute on function
  public.before_is_member(uuid),
  public.before_is_admin(uuid),
  public.before_can_view_incident(uuid),
  public.before_can_view_profile(uuid),
  public.before_create_org(text, text),
  public.before_join_org(text, text),
  public.before_rotate_invite(uuid, text),
  public.before_remove_member(uuid, uuid),
  public.before_set_display_name(text),
  public.before_report_incident(uuid, uuid, text, text, text, text, text, jsonb, jsonb, text[]),
  public.before_acknowledge(uuid, integer),
  public.before_send_plan(uuid, integer, jsonb, text),
  public.before_report_task(uuid, integer, boolean, text),
  public.before_verify_task(uuid, integer, text, text),
  public.before_set_exposures(uuid, integer, text[], text),
  public.before_add_note(uuid, text),
  public.before_close_incident(uuid, integer, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- 9. 참조 데이터: 노출 정보 유형 6종(있으면 갱신)
-- ---------------------------------------------------------------------
insert into public.exposure_types(code, label, description, sort) values
  ('name_phone', '이름·전화번호',       '이름이나 휴대폰 번호를 알려 주거나 입력했어요.',                  10),
  ('email',      '이메일',              '이메일 주소를 알려 주거나 입력했어요.',                           20),
  ('password',   '계정 비밀번호',       '어떤 계정의 비밀번호를 입력하거나 알려 줬어요.',                  30),
  ('id_card',    '신분증 정보',         '신분증 사진이나 신분증에 적힌 정보를 보냈어요.',                  40),
  ('financial',  '금융정보(계좌·카드)', '계좌나 카드 정보를 입력하거나 알려 줬어요.',                      50),
  ('account_id', '기타 계정 식별 정보', '아이디·사번처럼 계정을 알아볼 수 있는 정보를 알려 줬어요.',       60)
on conflict (code) do update
  set label = excluded.label, description = excluded.description, sort = excluded.sort;

-- ---------------------------------------------------------------------
-- 10. 실시간(Realtime): RLS가 구독자별로 걸러서 보냅니다.
--     org_invites·audit_events·profiles는 일부러 넣지 않습니다(코드·감사 기록 비공개).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['incidents','incident_events','incident_exposures','response_tasks','memberships'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
-- UPDATE 이벤트에 큰 jsonb/텍스트 열도 온전히 담기도록(v2 items와 같은 설정)
alter table public.incidents      replica identity full;
alter table public.response_tasks replica identity full;

-- API(PostgREST)가 새 함수·테이블을 바로 알도록 스키마 캐시 새로고침 요청(커밋 시 전달)
notify pgrst, 'reload schema';

commit;
