-- =====================================================================
-- 안보 정보 보드: Supabase 스키마 + 행 단위 보안(RLS)   v2
-- 사용법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여넣고 Run
-- 여러 번 실행해도 안전합니다(이미 있는 것은 건너뛰거나 새 정의로 바꿉니다).
--
-- 누가 무엇을 할 수 있나
--  * 로그인 안 한 요청(anon 역할): 아무것도 못 합니다. 표 권한 자체를 회수합니다.
--  * 익명 로그인한 사용자(authenticated 역할, is_anonymous=true):
--      - 이 앱은 가입 없이 쓰도록 설계되어 모든 사용자가 익명 로그인입니다.
--      - 그래서 "익명이냐"가 아니라 "그 팀의 멤버이냐, 역할이 무엇이냐"로 권한을 나눕니다.
--      - 팀 만들기·참여는 함수로만 가능하고, 참여는 초대 코드가 맞아야 합니다.
--  * 팀 멤버(member): 팀 정보 읽기, 제보 올리기, 자기 제보 수정·삭제
--      - 올릴 때 처리 상태는 항상 '접수', 확실도 '확인됨'은 쓸 수 없고, 대응 안내는 비워 둡니다(서버가 강제).
--  * 팀장(owner): 위 + 처리 상태·확실도·대응 안내 변경, 모든 제보 수정·삭제, 멤버 내보내기
--  * 입력 길이·형식은 CHECK 제약으로 한 번 더 검사합니다(화면 검사 + 서버 검사).
--  * 작성자 이름·작성자 ID·버전·수정자는 서버가 정합니다(클라이언트 값 무시).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- 테이블 ----------
create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique,
  created_by  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.members (
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  nickname   text not null check (char_length(nickname) between 1 and 20),
  role       text not null default 'member' check (role in ('owner','member','viewer')),
  joined_at  timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table if not exists public.items (
  id              uuid primary key default gen_random_uuid(),
  team_id         uuid not null references public.teams(id) on delete cascade,
  type            text not null check (char_length(type) between 1 and 30),
  title           text not null check (char_length(title) between 1 and 120),
  body            text not null default '' check (char_length(body) <= 2000),
  source_name     text not null default '' check (char_length(source_name) <= 80),
  source_url      text check (source_url is null or (source_url ~ '^https?://' and char_length(source_url) <= 500)),
  observed_at     date,
  confidence      text not null default 'unverified' check (confidence in ('confirmed','likely','unverified')),
  severity        smallint not null default 2 check (severity between 1 and 3),
  status          text not null default 'new' check (status in ('new','review','resolved')),
  tags            text[] not null default '{}' check (cardinality(tags) <= 8),
  created_by      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_by_name text not null default '' check (char_length(created_by_name) <= 20),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
-- v2에서 추가한 열(이미 만든 프로젝트에도 안전하게 추가)
alter table public.items add column if not exists response   text not null default '' check (char_length(response) <= 1000); -- 팀장이 쓰는 대응 안내
alter table public.items add column if not exists version    integer not null default 1 check (version >= 1);                -- 수정할 때마다 1씩 증가(동시 수정 감지)
alter table public.items add column if not exists updated_by uuid references auth.users(id) on delete set null;               -- 마지막 수정자
create index if not exists items_team_created on public.items(team_id, created_at desc);

-- 초대 코드 실패 기록(무차별 대입 제한용). 클라이언트는 읽지도 쓰지도 못합니다.
create table if not exists public.join_attempts (
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists join_attempts_user_at on public.join_attempts(user_id, at desc);

-- ---------- 도우미 함수 ----------
-- RLS 정책 안에서 members를 다시 조회하면 무한 재귀가 생기므로 SECURITY DEFINER로 분리합니다.
create or replace function public.is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where team_id = t and user_id = auth.uid());
$$;

create or replace function public.my_role(t uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where team_id = t and user_id = auth.uid();
$$;

-- 팀 만들기: 팀과 owner 멤버십을 한 번에 만듭니다.
create or replace function public.create_team(p_name text, p_nickname text)
returns table (id uuid, name text, invite_code text)
language plpgsql security definer set search_path = public, extensions as $$
declare t public.teams; code text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  loop
    -- 헷갈리는 글자(0/O, 1/I)를 뺀 6자리 코드. 암호학적 난수 사용
    code := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1), '') from generate_series(1,6));
    exit when not exists (select 1 from public.teams where teams.invite_code = code);
  end loop;
  insert into public.teams(name, invite_code, created_by) values (trim(p_name), code, auth.uid()) returning * into t;
  insert into public.members(team_id, user_id, nickname, role) values (t.id, auth.uid(), trim(p_nickname), 'owner');
  return query select t.id, t.name, t.invite_code;
end $$;

-- 초대 코드로 참여: 코드가 맞을 때만 member로 추가합니다.
--  * 틀린 코드는 오류 대신 "빈 결과"를 돌려줍니다(그래야 실패 기록이 취소되지 않고 남습니다).
--  * 한 사용자가 1시간에 10번 넘게 틀리면 잠시 막습니다.
create or replace function public.join_team(p_code text, p_nickname text)
returns table (id uuid, name text, invite_code text)
language plpgsql security definer set search_path = public as $$
declare t public.teams;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if (select count(*) from public.join_attempts a where a.user_id = auth.uid() and a.at > now() - interval '1 hour') >= 10 then
    raise exception 'too many attempts';
  end if;
  select * into t from public.teams where teams.invite_code = upper(trim(p_code));
  if not found then
    insert into public.join_attempts(user_id) values (auth.uid());
    return; -- 빈 결과 = 코드가 맞지 않음
  end if;
  insert into public.members(team_id, user_id, nickname, role) values (t.id, auth.uid(), trim(p_nickname), 'member')
    on conflict (team_id, user_id) do update set nickname = excluded.nickname;
  return query select t.id, t.name, t.invite_code;
end $$;

-- 올릴 때: 서버가 작성자·이름·버전을 정하고, 팀장이 아니면 검토 결과를 미리 정할 수 없게 합니다.
create or replace function public.items_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.my_role(new.team_id);
begin
  new.created_by := auth.uid();
  new.created_by_name := coalesce((select m.nickname from public.members m where m.team_id = new.team_id and m.user_id = auth.uid()), '');
  new.version := 1; new.updated_by := auth.uid();
  new.created_at := now(); new.updated_at := now();
  if coalesce(r, '') <> 'owner' then
    new.status := 'new';
    if new.confidence = 'confirmed' then new.confidence := 'likely'; end if;
    new.response := '';
  end if;
  return new;
end $$;
drop trigger if exists items_before_insert on public.items;
create trigger items_before_insert before insert on public.items for each row execute function public.items_before_insert();

-- 고칠 때: 팀·작성자는 바꿀 수 없고, 검토 결과(상태·확실도·대응 안내)는 팀장만. 버전·수정자는 서버가 기록.
create or replace function public.items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.team_id <> old.team_id or new.created_by <> old.created_by then
    raise exception 'team_id and created_by are immutable';
  end if;
  if (new.status <> old.status or new.confidence <> old.confidence or new.response <> old.response)
     and coalesce(public.my_role(old.team_id), '') <> 'owner' then
    raise exception 'only the team owner can change status, confidence or response';
  end if;
  new.created_by_name := old.created_by_name;
  new.created_at := old.created_at;
  new.version := old.version + 1;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists items_guard on public.items;
create trigger items_guard before update on public.items for each row execute function public.items_guard();

-- ---------- RLS ----------
alter table public.teams         enable row level security;
alter table public.members       enable row level security;
alter table public.items         enable row level security;
alter table public.join_attempts enable row level security; -- 정책 없음 = 클라이언트 접근 전부 거부

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select to authenticated using (public.is_member(id));
-- teams에 대한 insert/update/delete 정책은 일부러 만들지 않습니다(함수로만 생성).

drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated using (public.is_member(team_id));
-- members insert/update 정책 없음: 참여는 join_team 함수로만, 역할 변경은 불가
drop policy if exists members_delete_self on public.members;
create policy members_delete_self on public.members for delete to authenticated using (user_id = auth.uid() and role <> 'owner');
drop policy if exists members_delete_owner on public.members;
create policy members_delete_owner on public.members for delete to authenticated using (public.my_role(team_id) = 'owner' and role <> 'owner');

drop policy if exists items_select on public.items;
create policy items_select on public.items for select to authenticated using (public.is_member(team_id));

drop policy if exists items_insert on public.items;
create policy items_insert on public.items for insert to authenticated
  with check (public.my_role(team_id) in ('owner','member') and created_by = auth.uid());

drop policy if exists items_update on public.items;
create policy items_update on public.items for update to authenticated
  using (public.my_role(team_id) = 'owner' or (created_by = auth.uid() and public.my_role(team_id) = 'member'))
  with check (public.is_member(team_id));

drop policy if exists items_delete on public.items;
create policy items_delete on public.items for delete to authenticated
  using (public.my_role(team_id) = 'owner' or (created_by = auth.uid() and public.my_role(team_id) = 'member'));

-- ---------- 권한 정리(심층 방어) ----------
-- 로그인 안 한 요청(anon)은 표에 아예 접근하지 못하게 합니다(RLS 이전 단계에서 차단).
revoke all on public.teams, public.members, public.items, public.join_attempts from anon;
revoke all on public.join_attempts from authenticated;
-- 최근 Supabase 프로젝트는 새 테이블에 기본 권한을 자동으로 주지 않습니다. 정책이 쓰는 권한만 명시적으로 줍니다(최소 권한).
--   teams/members INSERT·UPDATE는 주지 않습니다: 팀 생성과 참여는 create_team/join_team 함수로만 합니다.
revoke all on public.teams, public.members, public.items from authenticated;
grant select                         on public.teams   to authenticated;
grant select, delete                 on public.members to authenticated;
grant select, insert, update, delete on public.items   to authenticated;
-- 함수 실행 권한: 로그인한 사용자만
revoke all on function public.create_team(text, text) from public, anon;
revoke all on function public.join_team(text, text)   from public, anon;
revoke all on function public.is_member(uuid)         from public, anon;
revoke all on function public.my_role(uuid)           from public, anon;
grant execute on function public.create_team(text, text) to authenticated;
grant execute on function public.join_team(text, text)   to authenticated;
grant execute on function public.is_member(uuid)         to authenticated;
grant execute on function public.my_role(uuid)           to authenticated;

-- ---------- 실시간 동기화 ----------
-- items, members 변경을 실시간으로 보냅니다(RLS가 적용되어 팀원에게만 전달됩니다).
do $$ begin
  begin alter publication supabase_realtime add table public.items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.members; exception when duplicate_object then null; end;
end $$;
alter table public.items replica identity full;
