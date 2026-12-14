-- 한번더 v2.2 패치 (SQL Editor에 전체를 붙여넣고 Run). 여러 번 실행해도 안전합니다.
-- 원인: 이 프로젝트는 새 테이블에 authenticated 역할의 기본 권한이 없어 "permission denied for table ..."(42501)가 납니다.
-- 해결: RLS 정책이 실제로 쓰는 권한만 명시적으로 부여합니다(최소 권한). 데이터 범위는 여전히 RLS가 제한합니다.
begin;

-- 1) 익명 키(anon)는 테이블에 아무 권한도 없음
revoke all on public.teams, public.members, public.items, public.join_attempts from anon;

-- 2) 로그인 사용자(익명 로그인 포함 = authenticated): 정책에 맞는 권한만
revoke all on public.teams, public.members, public.items, public.join_attempts from authenticated;
grant select                         on public.teams   to authenticated;  -- 팀 생성은 create_team 함수로만
grant select, delete                 on public.members to authenticated;  -- 참여는 join_team 함수로만, 역할 변경 불가
grant select, insert, update, delete on public.items   to authenticated;  -- 어느 행인지는 RLS 정책이 결정
-- join_attempts: 권한 없음(함수만 기록)

-- 3) 함수 실행 권한
revoke all on function public.create_team(text, text) from public, anon;
revoke all on function public.join_team(text, text)   from public, anon;
revoke all on function public.is_member(uuid)         from public, anon;
revoke all on function public.my_role(uuid)           from public, anon;
grant execute on function public.create_team(text, text) to authenticated;
grant execute on function public.join_team(text, text)   to authenticated;
grant execute on function public.is_member(uuid)         to authenticated;
grant execute on function public.my_role(uuid)           to authenticated;

-- 4) (v2.1) 팀 만들기 난수 함수 위치
create extension if not exists pgcrypto with schema extensions;
alter function public.create_team(text, text) set search_path = public, extensions;

commit;

-- 확인용: 아래 결과에 authenticated 행이 teams(SELECT), members(SELECT, DELETE), items(4개)만 보여야 합니다.
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated')
group by 1, 2 order by 1, 2;
