-- =====================================================================
-- BEFORE v3 되돌리기 — v3가 만든 객체만 지웁니다.
-- 사용법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여넣고 Run. 여러 번 실행해도 안전합니다.
--
-- 지우는 것: v3 테이블 11개(데이터 포함!), before_* 함수, v3 정책·트리거·인덱스(테이블과 함께), Realtime 등록.
-- 지우지 않는 것: v2(teams / members / items / join_attempts, create_team / join_team / is_member / my_role,
--                items 트리거), pgcrypto 확장, supabase_realtime publication 자체.
--
-- 주의: incidents·audit_events 등 v3 데이터가 모두 사라집니다. 필요하면 먼저 내보내기(CSV) 하세요.
--       CASCADE를 쓰지 않습니다. 다른 객체가 v3에 의존하면 오류로 멈추고 아무것도 지우지 않습니다.
-- =====================================================================
begin;

-- 0) 안전장치: 같은 이름이지만 v3가 만들지 않은 테이블(예: 다른 앱의 profiles)이 있으면 아무것도 지우지 않고 중단.
--    v3 테이블에는 'BEFORE v3:'로 시작하는 설명(comment)이 붙어 있습니다.
do $$
declare t text;
begin
  foreach t in array array['organizations','org_invites','profiles','memberships','incidents','incident_events',
                           'exposure_types','incident_exposures','response_tasks','audit_events','org_join_attempts'] loop
    if to_regclass('public.' || t) is not null
       and coalesce(obj_description(to_regclass('public.' || t), 'pg_class'), '') not like 'BEFORE v3:%' then
      raise exception 'BEFORE v3 롤백 중단: public.% 은(는) v3가 만든 테이블이 아닙니다(설명 없음).', t;
    end if;
  end loop;
end $$;

-- 1) Realtime 등록 해제(테이블을 지우면 자동으로 빠지지만, 명시적으로 먼저 뺍니다)
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['incidents','incident_events','incident_exposures','response_tasks','memberships'] loop
      if exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime drop table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- 2) RPC(테이블 행 타입을 돌려주므로 테이블보다 먼저)
drop function if exists public.before_create_org(text, text);
drop function if exists public.before_join_org(text, text);
drop function if exists public.before_rotate_invite(uuid, text);
drop function if exists public.before_remove_member(uuid, uuid);
drop function if exists public.before_set_display_name(text);
drop function if exists public.before_report_incident(uuid, uuid, text, text, text, text, text, jsonb, jsonb, text[]);
drop function if exists public.before_acknowledge(uuid, integer);
drop function if exists public.before_send_plan(uuid, integer, jsonb, text);
drop function if exists public.before_report_task(uuid, integer, boolean, text);
drop function if exists public.before_verify_task(uuid, integer, text, text);
drop function if exists public.before_set_exposures(uuid, integer, text[], text);
drop function if exists public.before_add_note(uuid, text);
drop function if exists public.before_close_incident(uuid, integer, text);
drop function if exists public.before_add_event(uuid, uuid, text, jsonb);

-- 3) 테이블(정책·트리거·인덱스·제약도 함께 삭제). 하위 → 상위 순서.
drop table if exists public.incident_events;
drop table if exists public.incident_exposures;
drop table if exists public.response_tasks;
drop table if exists public.incidents;
drop table if exists public.org_invites;
drop table if exists public.memberships;
drop table if exists public.profiles;
drop table if exists public.organizations;
drop table if exists public.exposure_types;
drop table if exists public.audit_events;       -- 트리거는 UPDATE/DELETE/TRUNCATE만 막고 DROP은 막지 않습니다
drop table if exists public.org_join_attempts;

-- 4) 나머지 도우미 함수(정책·CHECK 제약이 쓰던 것이라 테이블 다음에)
drop function if exists public.before_is_member(uuid);
drop function if exists public.before_is_admin(uuid);
drop function if exists public.before_can_view_incident(uuid);
drop function if exists public.before_can_view_profile(uuid);
drop function if exists public.before_new_invite_code();
drop function if exists public.before_audit(uuid, text, text, uuid, jsonb);
drop function if exists public.before_upsert_profile(uuid, text);
drop function if exists public.before_exposure_codes(text[]);
drop function if exists public.before_exposure_list(uuid);
drop function if exists public.before_audit_immutable();
drop function if exists public.before_events_append_only();
drop function if exists public.before_json_object(jsonb, text, integer);
drop function if exists public.before_json_str(jsonb, text);
drop function if exists public.before_mask_jsonb(jsonb, text, integer);
drop function if exists public.before_text(text, text, integer, integer, boolean, boolean);
drop function if exists public.before_mask_pii(text);
drop function if exists public.before_is_https_url(text);

commit;

-- 확인용: 아래 두 결과가 모두 0이어야 합니다.
select count(*) as v3_tables_left from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('organizations','org_invites','profiles','memberships','incidents','incident_events',
                   'exposure_types','incident_exposures','response_tasks','audit_events','org_join_attempts');
select count(*) as v3_functions_left from pg_proc
 where pronamespace = 'public'::regnamespace and proname like 'before\_%';
