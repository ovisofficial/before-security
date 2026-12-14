#!/usr/bin/env python3
"""BEFORE v3 데이터베이스 보안 규칙(RLS + RPC) 테스트 — 로컬 PostgreSQL.

무엇을 하나
  1) 새 데이터베이스를 만들고 Supabase 흉내(app/tests/supabase_stub.sql) + pgcrypto(extensions 스키마, 실제 Supabase 배치)
  2) v2 스키마(app/supabase/schema.sql + patch_v2_1 + patch_v2_2)를 올린 뒤
  3) supabase/before_v3.sql을 두 번 적용(공존 + 멱등성 증명)
  4) 사용자별로 접근을 시도: adminA(조직1), employeeB(조직1), employeeC(조직1), adminX(조직2), anon,
     그리고 보조 사용자(adminE: 조직1 두 번째 보안 담당자, guessD: 추측 제한, makerF: 조직 생성 제한, newG: 재발급 코드)
  5) 끝에서 supabase/before_v3_rollback.sql로 v3만 지우고 v2가 그대로인지 확인한 뒤 v3를 다시 적용

실행: python3 tests/db/rls_v3_test.py
  - root로 실행하면 `su postgres -c psql …`을 씁니다(이 저장소의 v2 테스트와 같은 방식).
  - 다른 환경에서는 BEFORE_PSQL="psql -h localhost -U postgres" 처럼 psql 명령을 지정하세요.
결과: PASS/FAIL 줄과 'N / M 통과'. 하나라도 실패하면 종료 코드 1.
"""
import json
import os
import pathlib
import re
import shlex
import subprocess
import sys
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
DB = os.environ.get('BEFORE_TEST_DB', 'before_v3_test')
V3 = ROOT / 'supabase' / 'before_v3.sql'
V3_ROLLBACK = ROOT / 'supabase' / 'before_v3_rollback.sql'

V3_TABLES = ['organizations', 'org_invites', 'profiles', 'memberships', 'incidents', 'incident_events',
             'exposure_types', 'incident_exposures', 'response_tasks', 'audit_events', 'org_join_attempts']
V3_READABLE = [t for t in V3_TABLES if t != 'org_join_attempts']
V2_TABLES = ['teams', 'members', 'items', 'join_attempts']
V2_FUNCS = ['is_member', 'my_role', 'create_team', 'join_team', 'items_before_insert', 'items_guard']
# 클라이언트가 실행할 수 있는 함수(정확한 시그니처)
RPCS = {
    'before_create_org': '(text, text)',
    'before_join_org': '(text, text)',
    'before_rotate_invite': '(uuid, text)',
    'before_remove_member': '(uuid, uuid)',
    'before_set_display_name': '(text)',
    'before_report_incident': '(uuid, uuid, text, text, text, text, text, jsonb, jsonb, text[])',
    'before_acknowledge': '(uuid, integer)',
    'before_send_plan': '(uuid, integer, jsonb, text)',
    'before_report_task': '(uuid, integer, boolean, text)',
    'before_verify_task': '(uuid, integer, text, text)',
    'before_set_exposures': '(uuid, integer, text[], text)',
    'before_add_note': '(uuid, text)',
    'before_close_incident': '(uuid, integer, text)',
}
HELPERS = {'before_is_member': '(uuid)', 'before_is_admin': '(uuid)',
           'before_can_view_incident': '(uuid)', 'before_can_view_profile': '(uuid)'}

# ---------------------------------------------------------------------------
# psql 실행
# ---------------------------------------------------------------------------
if os.environ.get('BEFORE_PSQL'):
    PSQL = shlex.split(os.environ['BEFORE_PSQL']) + ['-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1']
    def _cmd(db):
        return PSQL + ['-d', db]
elif hasattr(os, 'geteuid') and os.geteuid() == 0:
    def _cmd(db):
        return ['su', 'postgres', '-c', f'psql -X -q -tA -v ON_ERROR_STOP=1 -d {db}']
else:
    def _cmd(db):
        return ['psql', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db]


def psql(sql, db=DB):
    r = subprocess.run(_cmd(db), input=sql, capture_output=True, text=True)
    return r.returncode, [l for l in r.stdout.splitlines() if l.strip() != ''], r.stderr.strip()


def as_user(uid, sql):
    """uid=None → anon, uid='nosub' → authenticated인데 sub 없음, 그 외 → 그 사용자로 로그인한 요청."""
    if uid is None:
        pre = 'set role anon;\n'
    elif uid == 'nosub':
        pre = 'set role authenticated;\n'
    else:
        pre = f"set role authenticated;\nset request.jwt.claim.sub = '{uid}';\n"
    return psql(pre + sql)


def err_msg(err):
    m = re.search(r'ERROR:\s+(.+)', err)
    return m.group(1).strip() if m else err.strip()


class J:   # jsonb 값
    def __init__(self, v): self.v = v
class TA:  # text[] 값
    def __init__(self, v): self.v = v


def lit(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, int):
        return str(v)
    if isinstance(v, J):
        return "'" + json.dumps(v.v, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    if isinstance(v, TA):
        return 'array[' + ','.join(lit(x) for x in v.v) + ']::text[]' if v.v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"


def rpc(uid, fn, **kw):
    """PostgREST의 /rpc/fn 호출과 같은 효과: 한 요청 = 한 트랜잭션. (값, 오류메시지) 반환."""
    args = ', '.join(f'{k} => {lit(v)}' for k, v in kw.items())
    code, lines, err = as_user(uid, f"select coalesce(to_jsonb(r)::text, 'null') from public.{fn}({args}) as r;")
    if code:
        return None, err_msg(err)
    return (json.loads(lines[-1]) if lines else None), None


def rows(uid, sql):
    code, lines, err = as_user(uid, sql)
    return lines if code == 0 else ['ERR: ' + err_msg(err)]


def count(uid, table, where='true'):
    r = rows(uid, f'select count(*) from public.{table} where {where};')
    return int(r[0]) if r and r[0].isdigit() else r


# ---------------------------------------------------------------------------
# 결과 기록
# ---------------------------------------------------------------------------
results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'   → {detail}'))
    return bool(ok)


def expect_ok(name, res):
    val, err = res
    check(name, err is None, err)
    return val


def expect_err(name, res, needle):
    val, err = res
    return check(name, err is not None and needle in err, f'value={str(val)[:160]} err={err}')


def must(ok, msg):
    if not ok:
        print('준비 단계 실패:', msg)
        print(f'\n{sum(results)} / {len(results) + 1} 통과')
        sys.exit(1)


# ---------------------------------------------------------------------------
# 카탈로그 지문(공존·멱등성 확인용)
# ---------------------------------------------------------------------------
def fingerprint_v2():
    tl = ','.join(f"'{t}'" for t in V2_TABLES)
    fl = ','.join(f"'{f}'" for f in V2_FUNCS)
    sql = f"""
    select md5(string_agg(x, E'\\n' order by x)) from (
      select 'pol:'||tablename||':'||policyname||':'||cmd||':'||coalesce(qual,'')||':'||coalesce(with_check,'')||':'||array_to_string(roles, ',') as x
        from pg_policies where schemaname='public' and tablename in ({tl})
      union all select 'grant:'||table_name||':'||grantee||':'||privilege_type
        from information_schema.role_table_grants where table_schema='public' and table_name in ({tl})
      union all select 'fn:'||p.oid::regprocedure::text||':'||md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')
        from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ({fl})
      union all select 'col:'||table_name||':'||column_name||':'||data_type||':'||coalesce(column_default,'')||':'||is_nullable
        from information_schema.columns where table_schema='public' and table_name in ({tl})
      union all select 'con:'||conrelid::regclass::text||':'||conname||':'||pg_get_constraintdef(oid)
        from pg_constraint where conrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relname in ({tl}))
      union all select 'pub:'||tablename from pg_publication_tables where pubname='supabase_realtime' and tablename in ({tl})
      union all select 'trg:'||tgrelid::regclass::text||':'||tgname||':'||tgenabled
        from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relname in ({tl}))
      union all select 'rls:'||relname||':'||relrowsecurity||':'||relreplident
        from pg_class where relnamespace='public'::regnamespace and relname in ({tl})
    ) s;"""
    code, lines, err = psql(sql)
    return lines[0] if code == 0 and lines else 'ERR ' + err


def fingerprint_v3():
    tl = ','.join(f"'{t}'" for t in V3_TABLES)
    sql = f"""
    select md5(string_agg(x, E'\\n' order by x)) from (
      select 'pol:'||tablename||':'||policyname||':'||cmd||':'||coalesce(qual,'')||':'||array_to_string(roles, ',') as x
        from pg_policies where schemaname='public' and tablename in ({tl})
      union all select 'grant:'||table_name||':'||grantee||':'||privilege_type
        from information_schema.role_table_grants where table_schema='public' and table_name in ({tl})
      union all select 'fn:'||p.oid::regprocedure::text||':'||md5(pg_get_functiondef(p.oid))||':'||coalesce(p.proacl::text,'')
        from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'before\\_%'
      union all select 'con:'||conrelid::regclass::text||':'||conname||':'||pg_get_constraintdef(oid)
        from pg_constraint where conrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relname in ({tl}))
      union all select 'trg:'||tgrelid::regclass::text||':'||tgname from pg_trigger
        where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relname in ({tl}))
      union all select 'pub:'||tablename from pg_publication_tables where pubname='supabase_realtime' and tablename in ({tl})
      union all select 'seed:'||code||':'||label||':'||description||':'||sort from public.exposure_types
      union all select 'rls:'||relname||':'||relrowsecurity||':'||relreplident
        from pg_class where relnamespace='public'::regnamespace and relname in ({tl})
    ) s;"""
    code, lines, err = psql(sql)
    return lines[0] if code == 0 and lines else 'ERR ' + err


def apply_file(path):
    code, _, err = psql(path.read_text())
    return code == 0, err


# =====================================================================
# 0. 준비: 새 DB → 스텁 → pgcrypto(extensions) → v2 → v3 ×2
# =====================================================================
print('== 준비 ==')
psql(f'drop database if exists {DB};', db='postgres')
code, _, err = psql(f'create database {DB};', db='postgres')
must(code == 0, err)
for f in ['app/tests/supabase_stub.sql']:
    ok, err = apply_file(ROOT / f)
    must(ok, f'{f}: {err}')
# 실제 Supabase처럼 pgcrypto를 extensions 스키마에 둡니다(v3 함수의 search_path = public, extensions 검증).
code, _, err = psql('create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions; '
                    'grant usage on schema extensions to anon, authenticated;')
must(code == 0, err)
for f in ['app/supabase/schema.sql', 'app/supabase/patch_v2_1.sql', 'app/supabase/patch_v2_2.sql']:
    ok, err = apply_file(ROOT / f)
    must(ok, f'{f}: {err}')

v2_before = fingerprint_v2()
ok, err = apply_file(V3)
check('v2가 올라간 DB에 before_v3.sql 1회차 적용 성공(공존)', ok, err[-400:])
must(ok, 'v3 적용 실패')
v3_first = fingerprint_v3()
ok, err = apply_file(V3)
check('before_v3.sql 2회차 적용도 성공(멱등)', ok, err[-400:])
check('2회 적용 뒤 v3 정의(정책·권한·함수·제약·트리거·시드·publication)가 1회차와 같다', fingerprint_v3() == v3_first)
check('v3 적용 전후 v2 객체(정책·권한·함수·열·제약·트리거·publication·RLS)가 그대로다', fingerprint_v2() == v2_before,
      'v2 fingerprint changed')

# 사용자
A, B, C, X, D, E, F, G = (str(uuid.uuid4()) for _ in range(8))
NAMES = {A: 'adminA', B: 'employeeB', C: 'employeeC', X: 'adminX', D: 'guessD', E: 'adminE', F: 'makerF', G: 'newG'}
psql('insert into auth.users(id) values ' + ','.join(f"('{u}')" for u in NAMES) + ';')

# =====================================================================
# 1. 스키마 수준 점검(권한·RLS·publication·SECURITY DEFINER)
# =====================================================================
print('\n== 스키마 점검 ==')
tl = ','.join(f"'{t}'" for t in V3_TABLES)
r = rows(None, '') if False else psql(f"select relname from pg_class where relnamespace='public'::regnamespace and relname in ({tl}) and relrowsecurity order by 1;")[1]
check('v3 테이블 11개 모두 RLS 켜짐', sorted(r) == sorted(V3_TABLES), r)
r = psql(f"select table_name||':'||grantee||':'||privilege_type from information_schema.role_table_grants "
         f"where table_schema='public' and table_name in ({tl}) and grantee in ('anon','authenticated','PUBLIC') order by 1;")[1]
check('authenticated는 v3 테이블 10개에 SELECT만, anon·PUBLIC은 권한 없음, org_join_attempts는 아무도 없음',
      sorted(r) == sorted(f'{t}:authenticated:SELECT' for t in V3_READABLE), r)
r = psql(f"select tablename from pg_publication_tables where pubname='supabase_realtime' and tablename in ({tl}) order by 1;")[1]
check('Realtime publication: incidents·incident_events·incident_exposures·response_tasks·memberships만(초대 코드·감사 기록 제외)',
      r == sorted(['incidents', 'incident_events', 'incident_exposures', 'response_tasks', 'memberships']), r)
r = psql("select count(*) from public.exposure_types;")[1]
check('exposure_types 시드 6종', r == ['6'], r)
r = psql("select string_agg(code, ',' order by sort) from public.exposure_types;")[1]
check('exposure_types 코드·순서', r == ['name_phone,email,password,id_card,financial,account_id'], r)
r = psql("select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'before\\_%' "
         "and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'));")[1]
check('anon·PUBLIC은 before_* 함수를 하나도 실행할 수 없다', r == [], r)
r = psql("select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'before\\_%' "
         "and has_function_privilege('authenticated', p.oid, 'execute') order by 1;")[1]
check('authenticated가 실행할 수 있는 함수 = RPC 13개 + RLS 도우미 4개뿐(내부 도우미 차단)',
      r == sorted(list(RPCS) + list(HELPERS)), r)
names = ','.join(f"'{n}'" for n in list(RPCS) + list(HELPERS))
r = psql(f"select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ({names}) "
         f"and not (p.prosecdef and 'search_path=public, extensions' = any(p.proconfig)) order by 1;")[1]
check('RPC·도우미는 모두 SECURITY DEFINER + search_path = public, extensions', r == [], r)
r = psql(f"select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in "
         f"({','.join(repr(h) for h in HELPERS)}) and p.provolatile <> 's';".replace('"', "'"))[1]
check('RLS 도우미 4개는 STABLE', r == [], r)
r = psql(f"select count(*) from pg_proc where oid in ({','.join(repr('public.' + k + v) + '::regprocedure' for k, v in RPCS.items())});".replace('"', "'"))[1]
check('계약의 RPC 13개가 정확한 시그니처로 존재', r == ['13'], r)
# supabase/README_v3.md의 확인 쿼리(운영자가 SQL Editor에서 실행할 것)를 그대로 실행해 10행 모두 ok인지 확인
readme = (ROOT / 'supabase' / 'README_v3.md').read_text(encoding='utf-8')
m = re.search(r'```sql\n(-- VERIFY_V3\n.*?)```', readme, re.S)
code, lines, err = psql(m.group(1)) if m else (1, [], 'README에 VERIFY_V3 블록 없음')
check('README_v3.md 확인 쿼리: 10행 모두 ok = true', code == 0 and len(lines) == 10 and all(l.endswith('|t') for l in lines),
      lines or err)

# =====================================================================
# 2. 비로그인(anon) 차단
# =====================================================================
print('\n== 비로그인(anon) 차단 ==')
for t in V3_TABLES:
    code, lines, err = as_user(None, f'select count(*) from public.{t};')
    check(f'anon: {t} 읽기 권한 없음', code != 0 and 'permission denied' in err, lines or err)
anon_args = {
    'before_create_org': dict(p_org_name='해킹', p_display_name='anon'),
    'before_join_org': dict(p_code='AAAAAAAA', p_display_name='anon'),
    'before_rotate_invite': dict(p_org_id=str(uuid.uuid4()), p_role='employee'),
    'before_remove_member': dict(p_org_id=str(uuid.uuid4()), p_user_id=str(uuid.uuid4())),
    'before_set_display_name': dict(p_display_name='anon'),
    'before_report_incident': dict(p_org_id=str(uuid.uuid4()), p_client_request_id=str(uuid.uuid4()), p_kind='other',
                                   p_title='x', p_summary='', p_intent='unsure', p_level='unknown'),
    'before_acknowledge': dict(p_incident_id=str(uuid.uuid4()), p_expected_version=1),
    'before_send_plan': dict(p_incident_id=str(uuid.uuid4()), p_expected_version=1, p_tasks=J([])),
    'before_report_task': dict(p_task_id=str(uuid.uuid4()), p_expected_version=1, p_done=True),
    'before_verify_task': dict(p_task_id=str(uuid.uuid4()), p_expected_version=1, p_result='verified'),
    'before_set_exposures': dict(p_incident_id=str(uuid.uuid4()), p_expected_version=1, p_codes=TA([]), p_certainty='suspected'),
    'before_add_note': dict(p_incident_id=str(uuid.uuid4()), p_body='x'),
    'before_close_incident': dict(p_incident_id=str(uuid.uuid4()), p_expected_version=1),
    'before_is_member': dict(p_org_id=str(uuid.uuid4())),
    'before_is_admin': dict(p_org_id=str(uuid.uuid4())),
    'before_can_view_incident': dict(p_incident_id=str(uuid.uuid4())),
    'before_can_view_profile': dict(p_user_id=str(uuid.uuid4())),
}
for fn, kw in anon_args.items():
    expect_err(f'anon: {fn} 실행 불가', rpc(None, fn, **kw), 'permission denied')
expect_err('authenticated이지만 auth.uid()가 없으면 거부(not authenticated)',
           rpc('nosub', 'before_create_org', p_org_name='x', p_display_name='x'), 'not authenticated')

# =====================================================================
# 3. 조직 만들기·참여·역할
# =====================================================================
print('\n== 조직·초대 코드·역할 ==')
org1 = expect_ok('adminA: 조직1 생성', rpc(A, 'before_create_org', p_org_name='  하루마켓 훈련 ', p_display_name='관리자A'))
must(org1, 'org1 생성 실패')
ORG1, EMP1, ADM1 = org1['org_id'], org1['employee_code'], org1['admin_code']
check('조직 이름은 앞뒤 공백 제거', org1['name'] == '하루마켓 훈련', org1)
CODE_RE = re.compile(r'^[A-HJ-NP-Z2-9]{8}$')
check('초대 코드: 8자, 헷갈리는 글자(0/O/1/I) 없음, 직원≠관리자 코드',
      bool(CODE_RE.match(EMP1)) and bool(CODE_RE.match(ADM1)) and EMP1 != ADM1, org1)
org2 = expect_ok('adminX: 조직2 생성', rpc(X, 'before_create_org', p_org_name='다른 회사 훈련', p_display_name='관리자X'))
must(org2, 'org2 생성 실패')
ORG2, EMP2 = org2['org_id'], org2['employee_code']
r = rows(A, f"select role from public.memberships where org_id='{ORG1}' and user_id='{A}';")
check('만든 사람은 security_admin', r == ['security_admin'], r)
expect_err('조직 이름 61자는 거부', rpc(A, 'before_create_org', p_org_name='가' * 61, p_display_name='A'), 'invalid_input: org_name')
expect_err('표시 이름 21자는 거부', rpc(A, 'before_create_org', p_org_name='x', p_display_name='가' * 21), 'invalid_input: display_name')
expect_err('조직 이름에 제어 문자는 거부', rpc(A, 'before_create_org', p_org_name='a\u0007b', p_display_name='A'), 'invalid_input: org_name')

j = expect_ok('employeeB: 직원 코드(소문자·하이픈 섞어 입력)로 참여', rpc(B, 'before_join_org', p_code=EMP1[:4].lower() + '-' + EMP1[4:].lower(), p_display_name='직원B'))
check('employeeB 결과: 조직1, role=employee', j and j.get('org_id') == ORG1 and j.get('role') == 'employee', j)
j = expect_ok('employeeC: 직원 코드로 참여', rpc(C, 'before_join_org', p_code=EMP1, p_display_name='직원C'))
check('employeeC 결과 role=employee', j and j.get('role') == 'employee', j)
j = expect_ok('adminE: 관리자 코드로 참여', rpc(E, 'before_join_org', p_code=ADM1, p_display_name='관리자E'))
check('관리자 코드는 security_admin으로 매핑', j and j.get('role') == 'security_admin', j)

# 역할 위조 불가
expect_err('role 인자를 보낼 방법이 없다(p_role 붙이면 함수 없음)',
           rpc(B, 'before_join_org', p_code=ADM1, p_display_name='직원B', p_role='security_admin'), 'does not exist')
j = expect_ok('employeeB가 관리자 코드로 다시 참여 시도', rpc(B, 'before_join_org', p_code=ADM1, p_display_name='직원B2'))
check('이미 구성원이면 역할 유지(승격 없음): B는 여전히 employee', j and j.get('role') == 'employee', j)
r = rows(A, f"select m.role||'|'||p.display_name from public.memberships m join public.profiles p using (user_id) where m.org_id='{ORG1}' and m.user_id='{B}';")
check('재참여 시 이름만 갱신(직원B2), 역할 employee', r == ['employee|직원B2'], r)
j = expect_ok('adminE가 직원 코드로 다시 참여', rpc(E, 'before_join_org', p_code=EMP1, p_display_name='관리자E'))
check('이미 구성원이면 역할 유지(강등 없음): E는 security_admin', j and j.get('role') == 'security_admin', j)
code, lines, err = as_user(B, f"update public.memberships set role='security_admin' where user_id='{B}';")
check('employeeB: memberships 직접 UPDATE로 역할 올리기 거부', code != 0 and 'permission denied' in err, lines or err)
code, lines, err = as_user(X, f"insert into public.memberships(org_id, user_id, role) values ('{ORG1}', '{X}', 'security_admin');")
check('adminX: 조직1 memberships에 직접 INSERT 거부', code != 0 and 'permission denied' in err, lines or err)
check('B의 is_admin(조직1) = false', rpc(B, 'before_is_admin', p_org_id=ORG1)[0] is False)
check('E의 is_admin(조직1) = true', rpc(E, 'before_is_admin', p_org_id=ORG1)[0] is True)

# =====================================================================
# 4. authenticated의 직접 쓰기 차단(모든 v3 테이블 × INSERT/UPDATE/DELETE/TRUNCATE)
# =====================================================================
print('\n== 직접 쓰기 차단 ==')
UPD_COL = {'organizations': 'name', 'org_invites': 'code', 'profiles': 'display_name', 'memberships': 'role',
           'incidents': 'status', 'incident_events': 'type', 'exposure_types': 'label', 'incident_exposures': 'certainty',
           'response_tasks': 'status', 'audit_events': 'action', 'org_join_attempts': 'at'}
for t in V3_TABLES:
    for op, sql in [('INSERT', f'insert into public.{t} default values;'),
                    ('UPDATE', f'update public.{t} set {UPD_COL[t]} = {UPD_COL[t]};'),
                    ('DELETE', f'delete from public.{t};'),
                    ('TRUNCATE', f'truncate public.{t};')]:
        code, lines, err = as_user(A, sql)
        check(f'adminA: {t} 직접 {op} 거부', code != 0 and 'permission denied' in err, lines or err)

# =====================================================================
# 5. 사건 보고(멱등·검증·마스킹)
# =====================================================================
print('\n== 사건 보고 ==')
REQ1 = str(uuid.uuid4())
report_b = dict(p_org_id=ORG1, p_client_request_id=REQ1, p_kind='login_approval', p_title='새벽 로그인 승인 요청',
                p_summary='연락처 010-1234-5678, 주민 900101-1234567, 메일 minji@example.com 로 문의 왔음\n두 번째 줄',
                p_intent='not_initiated', p_level='mismatch',
                p_request=J({'service': '사내 메일', 'time': '02:14', 'repeatCount': 3, 'text': '카드 1234-5678-9012-3456 입력 요구',
                             'nested': {'list': ['010 9876 5432', 'ok']}}),
                p_analysis=J({'engine_version': 'before-rules-1', 'level': 'mismatch', 'signals': [{'id': 'mfa_fatigue'}]}),
                p_exposures=TA(['password', 'email', 'password']))
I1 = expect_ok('employeeB: 사건 보고', rpc(B, 'before_report_incident', **report_b))
must(I1, '사건 보고 실패')
check('보고 직후: status=reported, version=1, reporter=B, assigned_to 없음',
      I1['status'] == 'reported' and I1['version'] == 1 and I1['reporter_id'] == B and I1['assigned_to'] is None, I1)
check('서버 마스킹: summary의 전화·주민번호·이메일 → ●●● (줄바꿈은 유지)',
      '010-1234' not in I1['summary'] and '1234567' not in I1['summary'] and '@' not in I1['summary']
      and I1['summary'].count('●●●') == 3 and '\n' in I1['summary'], I1['summary'])
check('서버 마스킹: request jsonb 안의 문자열(중첩 포함)도 가림, 숫자·키는 그대로',
      '1234-5678' not in json.dumps(I1['request']) and '9876' not in json.dumps(I1['request'])
      and I1['request']['repeatCount'] == 3 and I1['request']['nested']['list'][1] == 'ok', I1['request'])
r = rows(B, f"select string_agg(code||':'||certainty, ',' order by code) from public.incident_exposures where incident_id='{I1['id']}';")
check('보고 시 노출 유형은 suspected로, 중복 제거', r == ['email:suspected,password:suspected'], r)
r = rows(B, f"select type from public.incident_events where incident_id='{I1['id']}' order by id;")
check("이벤트 'reported' 1건", r == ['reported'], r)
dup = expect_ok('같은 client_request_id로 다시 보고(outbox 재전송)', rpc(B, 'before_report_incident', **{**report_b, 'p_title': '다른 제목'}))
check('멱등: 같은 사건 id·원래 제목 그대로 반환', dup and dup['id'] == I1['id'] and dup['title'] == '새벽 로그인 승인 요청', dup)
check('멱등: 사건이 1건만 존재', count(B, 'incidents') == 1, count(B, 'incidents'))
check('멱등: reported 이벤트도 1건만', count(B, 'incident_events', f"incident_id='{I1['id']}'") == 1)

def bad_report(**over):
    return rpc(B, 'before_report_incident', **{**report_b, 'p_client_request_id': str(uuid.uuid4()), **over})
expect_err('kind가 정해진 값이 아니면 거부', bad_report(p_kind='hack'), 'invalid_input: kind')
expect_err('intent가 정해진 값이 아니면 거부', bad_report(p_intent='maybe'), 'invalid_input: intent')
expect_err('level이 정해진 값이 아니면 거부', bad_report(p_level='safe'), 'invalid_input: level')
expect_err('제목 121자 거부', bad_report(p_title='가' * 121), 'invalid_input: title')
expect_err('빈 제목 거부', bad_report(p_title='   '), 'invalid_input: title')
expect_err('summary 2001자 거부', bad_report(p_summary='a' * 2001), 'invalid_input: summary')
expect_err('request 4KB 초과 거부', bad_report(p_request=J({'text': 'a' * 5000})), 'invalid_input: request')
expect_err('analysis 8KB 초과 거부', bad_report(p_analysis=J({'x': 'b' * 9000})), 'invalid_input: analysis')
expect_err('request가 객체가 아니면(배열) 거부', bad_report(p_request=J(['a'])), 'invalid_input: request')
deep = {}
cur = deep
for _ in range(12):
    cur['d'] = {}
    cur = cur['d']
expect_err('너무 깊게 중첩된 jsonb 거부', bad_report(p_request=J(deep)), 'invalid_input: request')
expect_err('모르는 노출 유형 코드 거부', bad_report(p_exposures=TA(['password', 'ssn'])), 'invalid_input: exposures')
expect_err('client_request_id 없으면 거부', bad_report(p_client_request_id=None), 'invalid_input: client_request_id')
check('검증 실패한 보고는 아무것도 남기지 않음', count(B, 'incidents') == 1, count(B, 'incidents'))
expect_err('adminX: 구성원이 아닌 조직1에 보고 불가', rpc(X, 'before_report_incident', **{**report_b, 'p_org_id': ORG1,
           'p_client_request_id': str(uuid.uuid4())}), 'forbidden')

I2 = expect_ok('employeeC: 사건 보고', rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=str(uuid.uuid4()),
               p_kind='mfa_code', p_title='인증번호 알려달라는 전화', p_summary='', p_intent='not_initiated', p_level='mismatch',
               p_request=J({}), p_analysis=J({}), p_exposures=TA([])))
I3 = expect_ok('adminX: 조직2에 사건 보고(보안 담당자도 구성원)', rpc(X, 'before_report_incident', p_org_id=ORG2,
               p_client_request_id=str(uuid.uuid4()), p_kind='consent', p_title='회원가입 전체 동의', p_summary='조직2 사건',
               p_intent='initiated', p_level='caution', p_exposures=TA(['email'])))
must(I2 and I3, 'I2/I3 보고 실패')
x_plan = expect_ok('adminX: 조직2 사건에 계획 전송', rpc(X, 'before_send_plan', p_incident_id=I3['id'], p_expected_version=1,
                   p_tasks=J([{'title': '조직2 과제', 'owner_role': 'employee'}]), p_message='조직2 메시지'))
rpc(X, 'before_add_note', p_incident_id=I3['id'], p_body='조직2 메모')

# =====================================================================
# 6. 대응 계획 입력 검증(https만, 필드 길이, owner_role)
# =====================================================================
print('\n== 대응 계획 검증 ==')
ack = expect_ok('adminA: 사건 확인(acknowledge)', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1))
check('확인 후: acknowledged, version 2, 담당자=A, acknowledged_at 기록',
      ack and ack['status'] == 'acknowledged' and ack['version'] == 2 and ack['assigned_to'] == A and ack['acknowledged_at'], ack)
expect_err('이미 확인한 사건을 다시 확인 → invalid_transition', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=2), 'invalid_transition')
expect_err('오래된 버전으로 확인 → stale_version', rpc(E, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1), 'stale_version')

GOOD_T1 = {'rule_id': 'deny_and_report', 'title': '로그인 승인 거부하기', 'why': '본인이 하지 않은 로그인입니다.',
           'how': '알림에서 거부를 누르세요.', 'where_label': '사내 메일 보안 설정', 'where_url': 'https://mail.example.com/security',
           'source_label': 'KISA 보호나라', 'source_url': 'https://www.boho.or.kr/', 'owner_role': 'employee', 'priority': 1}
GOOD_T2 = {'title': '비밀번호 바꾸기', 'how': '다른 곳에서 같은 비밀번호를 썼다면 그곳도 바꾸세요.', 'owner_role': 'employee'}
GOOD_T3 = {'rule_id': 'admin_session_reset', 'title': '계정 세션 강제 종료', 'owner_role': 'security_admin'}

def plan(tasks, version=2, who=A, msg='지금 바로 해 주세요'):
    return rpc(who, 'before_send_plan', p_incident_id=I1['id'], p_expected_version=version, p_tasks=J(tasks), p_message=msg)
expect_err('where_url이 http:// 이면 거부', plan([{**GOOD_T1, 'where_url': 'http://mail.example.com'}]), 'invalid_input: tasks.where_url')
expect_err('source_url이 javascript: 이면 거부', plan([{**GOOD_T1, 'source_url': 'javascript:alert(1)'}]), 'invalid_input: tasks.source_url')
expect_err('https://user@evil.com 형태(사용자 정보 트릭) 거부', plan([{**GOOD_T1, 'where_url': 'https://real.com@evil.com/'}]), 'invalid_input: tasks.where_url')
expect_err('URL 안 공백·따옴표 거부', plan([{**GOOD_T1, 'where_url': 'https://a.com/"><script>'}]), 'invalid_input: tasks.where_url')
expect_err('owner_role 없으면 거부', plan([{'title': 'x'}]), 'invalid_input: tasks.owner_role')
expect_err("owner_role='admin' 같은 임의 값 거부", plan([{'title': 'x', 'owner_role': 'admin'}]), 'invalid_input: tasks.owner_role')
expect_err('과제 제목 121자 거부', plan([{'title': '가' * 121, 'owner_role': 'employee'}]), 'invalid_input: tasks.title')
expect_err('why 501자 거부', plan([{**GOOD_T2, 'why': 'a' * 501}]), 'invalid_input: tasks.why')
expect_err('제목이 문자열이 아니면 거부', plan([{'title': 123, 'owner_role': 'employee'}]), 'invalid_input: tasks.title')
expect_err('tasks가 배열이 아니면 거부', rpc(A, 'before_send_plan', p_incident_id=I1['id'], p_expected_version=2, p_tasks=J({'a': 1})), 'invalid_input: tasks')
expect_err('한 번에 과제 21개 거부', plan([GOOD_T2] * 21), 'invalid_input: tasks')
expect_err('메시지 1001자 거부', plan([GOOD_T2], msg='a' * 1001), 'invalid_input: message')
r = rows(A, f"select version||'|'||status from public.incidents where id='{I1['id']}';")
check('검증 실패한 계획은 사건을 바꾸지 않음(version 2, acknowledged)', r == ['2|acknowledged'], r)
check('검증 실패한 계획은 과제를 남기지 않음', count(A, 'response_tasks', f"incident_id='{I1['id']}'") == 0)
expect_err('employeeB: 계획 보내기 불가(forbidden)', plan([GOOD_T2], who=B), 'forbidden')
expect_err('adminX(다른 조직): 계획 보내기 불가(forbidden)', plan([GOOD_T2], who=X), 'forbidden')
expect_err('오래된 버전으로 계획 → stale_version', plan([GOOD_T2], version=1), 'stale_version')

P = expect_ok('adminA: 계획 전송(직원 과제 2 + 보안 담당자 과제 1, 메시지에 이메일)',
              plan([GOOD_T1, GOOD_T2, GOOD_T3], msg='확인 후 회신: soc@example.com'))
check('계획 후: action_assigned, version 3, plan_sent_at 기록', P and P['status'] == 'action_assigned' and P['version'] == 3
      and P['plan_sent_at'], P)
tasks = [json.loads(l) for l in rows(B, f"select row_to_json(t) from public.response_tasks t where incident_id='{I1['id']}' order by sort;")]
check('보고자 B는 과제 3개를 본다(순서 유지, org_id 일치)', len(tasks) == 3 and [t['title'] for t in tasks] ==
      ['로그인 승인 거부하기', '비밀번호 바꾸기', '계정 세션 강제 종료'] and all(t['org_id'] == ORG1 for t in tasks), tasks)
T1, T2, T3 = tasks if len(tasks) == 3 else ({}, {}, {})
check('과제 필드 저장(https URL·rule_id·status todo·version 1)', T1.get('where_url') == 'https://mail.example.com/security'
      and T1.get('rule_id') == 'deny_and_report' and T1.get('status') == 'todo' and T1.get('version') == 1 and T2.get('rule_id') is None, T1)
ev = rows(B, f"select payload->>'message' from public.incident_events where incident_id='{I1['id']}' and type='plan_sent';")
check("이벤트 'plan_sent'에 메시지 포함(이메일은 마스킹)", ev == ['확인 후 회신: ●●●'], ev)
check('employeeC는 B 사건의 과제를 못 본다', count(C, 'response_tasks', f"incident_id='{I1['id']}'") == 0)

# =====================================================================
# 7. 상태 전이(직원 보고 ↔ 검증) + 허용되지 않은 전이
# =====================================================================
print('\n== 상태 전이 ==')
expect_err('employeeB: 보안 담당자 과제(T3)는 보고 불가', rpc(B, 'before_report_task', p_task_id=T3['id'], p_expected_version=1, p_done=True), 'forbidden')
expect_err('employeeC: 남이 보고한 사건의 과제 보고 불가', rpc(C, 'before_report_task', p_task_id=T1['id'], p_expected_version=1, p_done=True), 'forbidden')
expect_err('adminA: 보고자가 아니면 직원 과제 보고 불가', rpc(A, 'before_report_task', p_task_id=T1['id'], p_expected_version=1, p_done=True), 'forbidden')
expect_err('adminX(다른 조직): 과제 보고 불가', rpc(X, 'before_report_task', p_task_id=T1['id'], p_expected_version=1, p_done=True), 'forbidden')
expect_err('과제 버전이 다르면 stale_version', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=9, p_done=True), 'stale_version')
expect_err('todo인 과제를 "안 했어요"로 → invalid_transition', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=1, p_done=False), 'invalid_transition')
t1 = expect_ok('employeeB: T1 했어요(메모에 카드번호)', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=1, p_done=True,
               p_note='거부함. 카드 1234 5678 9012 3456 은 안 알려줌'))
check('T1: employee_done, version 2, 메모 마스킹', t1 and t1['status'] == 'employee_done' and t1['version'] == 2
      and '1234' not in t1['note'] and '●●●' in t1['note'], t1)
r = rows(B, f"select status||'|'||version from public.incidents where id='{I1['id']}';")
check('직원 과제가 남아 있으면 사건은 action_assigned 유지(version 4)', r == ['action_assigned|4'], r)
expect_err('이미 employee_done인 과제를 다시 했어요 → invalid_transition', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=2, p_done=True), 'invalid_transition')
expect_err('보안 담당자가 todo인 직원 과제를 바로 verified → invalid_transition', rpc(A, 'before_verify_task', p_task_id=T2['id'], p_expected_version=1, p_result='verified'), 'invalid_transition')
expect_err('employeeB: 과제 검증 불가(forbidden)', rpc(B, 'before_verify_task', p_task_id=T1['id'], p_expected_version=2, p_result='verified'), 'forbidden')
expect_err('verify p_result 임의 값 거부', rpc(A, 'before_verify_task', p_task_id=T1['id'], p_expected_version=2, p_result='ok'), 'invalid_input: result')
t2 = expect_ok('employeeB: T2 했어요', rpc(B, 'before_report_task', p_task_id=T2['id'], p_expected_version=1, p_done=True))
r = rows(B, f"select status||'|'||version||'|'||(employee_reported_at is not null) from public.incidents where id='{I1['id']}';")
check('직원 과제가 모두 끝나면 → employee_reported(version 5, employee_reported_at 기록)', r == ['employee_reported|5|true'], r)
expect_err('보안 담당자 과제(T3)가 todo면 종결 불가 → invalid_transition',
           rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=5), 'invalid_transition')
t2b = expect_ok('employeeB: T2를 다시 todo로(실수 정정)', rpc(B, 'before_report_task', p_task_id=T2['id'], p_expected_version=2, p_done=False))
r = rows(B, f"select status||'|'||version from public.incidents where id='{I1['id']}';")
check('직원이 되돌리면 사건도 action_assigned로(version 6)', t2b and t2b['status'] == 'todo' and r == ['action_assigned|6'], r)
expect_ok('employeeB: T2 다시 했어요', rpc(B, 'before_report_task', p_task_id=T2['id'], p_expected_version=3, p_done=True))
re1 = expect_ok('adminA: T1 다시 하기(reopen)', rpc(A, 'before_verify_task', p_task_id=T1['id'], p_expected_version=2, p_result='reopen', p_note='증빙 부족'))
r = rows(A, f"select status||'|'||version from public.incidents where id='{I1['id']}';")
check('reopen: T1 todo, 사건 employee_reported → action_assigned(version 8)', re1 and re1['status'] == 'todo' and r == ['action_assigned|8'], (re1, r))
expect_ok('employeeB: T1 다시 했어요', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=3, p_done=True))
v1 = expect_ok('adminA: T1 검증(verified)', rpc(A, 'before_verify_task', p_task_id=T1['id'], p_expected_version=4, p_result='verified'))
expect_ok('adminA: T2 검증(verified)', rpc(A, 'before_verify_task', p_task_id=T2['id'], p_expected_version=4, p_result='verified'))
expect_err('verified 과제는 직원이 되돌릴 수 없음 → invalid_transition', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=5, p_done=False), 'invalid_transition')
expect_err('verified 과제 reopen → invalid_transition', rpc(A, 'before_verify_task', p_task_id=T1['id'], p_expected_version=5, p_result='reopen'), 'invalid_transition')
expect_err('과제 검증도 stale_version 확인', rpc(A, 'before_verify_task', p_task_id=T3['id'], p_expected_version=7, p_result='verified'), 'stale_version')
v3t = expect_ok('adminA: 보안 담당자 과제 T3 todo → verified', rpc(A, 'before_verify_task', p_task_id=T3['id'], p_expected_version=1, p_result='verified'))
check('T3 verified', v3t and v3t['status'] == 'verified', v3t)

# 노출 정보
print('\n== 노출 정보 ==')
cur = lambda: int(rows(A, f"select version from public.incidents where id='{I1['id']}';")[0])
expect_err('employeeB: confirmed 지정 불가(forbidden)', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='confirmed'), 'forbidden')
expect_err('employeeC: 남의 사건 노출 정보 변경 불가', rpc(C, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='suspected'), 'forbidden')
expect_err('노출 정보도 stale_version 확인', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=1, p_codes=TA(['password']), p_certainty='suspected'), 'stale_version')
expect_err('certainty 임의 값 거부', rpc(A, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='maybe'), 'invalid_input: certainty')
expect_err('모르는 코드 거부', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['card_number']), p_certainty='suspected'), 'invalid_input: exposures')
expect_ok('employeeB: suspected를 [password]로 교체', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='suspected'))
expo = lambda: rows(A, f"select string_agg(code||':'||certainty, ',' order by code) from public.incident_exposures where incident_id='{I1['id']}';")
check('교체 결과: password:suspected (email 삭제)', expo() == ['password:suspected'], expo())
expect_ok('adminA: confirmed를 [password]로', rpc(A, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='confirmed'))
check('password:confirmed', expo() == ['password:confirmed'], expo())
expect_ok('employeeB: suspected를 [email]로 교체', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['email']), p_certainty='suspected'))
check('보고자는 confirmed를 지우거나 낮추지 못함: email:suspected, password:confirmed 유지', expo() == ['email:suspected,password:confirmed'], expo())
expect_ok('adminA: confirmed를 []로(→ password는 suspected로 낮춤)', rpc(A, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA([]), p_certainty='confirmed'))
check('email:suspected, password:suspected', expo() == ['email:suspected,password:suspected'], expo())
expect_ok('adminA: confirmed를 [password]로 다시', rpc(A, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=cur(), p_codes=TA(['password']), p_certainty='confirmed'))
ev = rows(A, f"select payload->'exposures' from public.incident_events where incident_id='{I1['id']}' and type='exposure_updated' order by id desc limit 1;")
check("이벤트 'exposure_updated'에 결과 목록 포함", ev and json.loads(ev[0]) == [{'code': 'email', 'certainty': 'suspected'}, {'code': 'password', 'certainty': 'confirmed'}], ev)

# 메모
print('\n== 메모 ==')
n1 = expect_ok('employeeB: 메모(전화번호 포함)', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='방금 010-2222-3333 에서 또 전화 왔어요'))
check('메모 저장: type note, 전화번호 마스킹', n1 and n1['type'] == 'note' and '2222' not in n1['payload']['body'], n1)
expect_ok('adminA: 메모', rpc(A, 'before_add_note', p_incident_id=I1['id'], p_body='받지 마세요. 확인 중입니다.'))
expect_err('employeeC: 남의 사건에 메모 불가', rpc(C, 'before_add_note', p_incident_id=I1['id'], p_body='끼어들기'), 'forbidden')
expect_err('adminX(다른 조직): 메모 불가', rpc(X, 'before_add_note', p_incident_id=I1['id'], p_body='끼어들기'), 'forbidden')
expect_err('메모 501자 거부', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='a' * 501), 'invalid_input: body')
expect_err('빈 메모 거부', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='  '), 'invalid_input: body')
vb = cur()
check('메모는 사건 version을 바꾸지 않음', rows(A, f"select count(*) from public.incidents where id='{I1['id']}' and version={vb};") == ['1'])

# 종결
print('\n== 종결 ==')
expect_err('employeeB: 종결 불가(forbidden)', rpc(B, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=vb), 'forbidden')
expect_err('adminX(다른 조직): 종결 불가', rpc(X, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=vb), 'forbidden')
expect_err('종결도 stale_version 확인', rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=vb - 1), 'stale_version')
cl = expect_ok('adminA: 종결(모든 과제 verified)', rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=vb, p_summary='비밀번호 변경 확인. 세션 종료 완료.'))
check('종결: status verified, verified_at 기록, version+1', cl and cl['status'] == 'verified' and cl['verified_at'] and cl['version'] == vb + 1, cl)
check('종결 사건의 시각 4종 모두 기록(acknowledged·plan_sent·employee_reported·verified)',
      cl and all(cl[k] for k in ('acknowledged_at', 'plan_sent_at', 'employee_reported_at', 'verified_at')), cl)
VF = vb + 1
expect_err('종결 후 다시 종결 → invalid_transition', rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=VF), 'invalid_transition')
expect_err('종결 후 계획 보내기 → invalid_transition', plan([GOOD_T2], version=VF), 'invalid_transition')
expect_err('종결 후 확인 → invalid_transition', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=VF), 'invalid_transition')
expect_err('종결 후 과제 검증 → invalid_transition', rpc(A, 'before_verify_task', p_task_id=T2['id'], p_expected_version=5, p_result='not_applicable'), 'invalid_transition')
expect_err('종결 후 보고자는 노출 정보 변경 불가 → invalid_transition', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=VF, p_codes=TA([]), p_certainty='suspected'), 'invalid_transition')
ev = rows(B, f"select string_agg(type, ',' order by id) from public.incident_events where incident_id='{I1['id']}';")
EXPECTED_EVENTS = ['reported', 'acknowledged', 'plan_sent', 'task_reported', 'task_reported', 'task_reported', 'task_reported',
                   'task_reopened', 'task_reported', 'task_verified', 'task_verified', 'task_verified',
                   'exposure_updated', 'exposure_updated', 'exposure_updated', 'exposure_updated', 'exposure_updated',
                   'note', 'note', 'verified']
check('타임라인 이벤트가 순서대로 모두 기록(보고자도 조회 가능)', ev == [','.join(EXPECTED_EVENTS)], ev)
ev = rows(B, f"select count(*) from public.incident_events where incident_id='{I1['id']}' and actor_id is null;")
check('모든 이벤트에 actor_id 기록', ev == ['0'], ev)
au = rows(A, f"select action from public.audit_events where target_id='{I1['id']}' order by id;")
check('감사 기록(사건): reported → acknowledged → plan_sent → exposures_set×5 → note_added×2 → closed',
      au == ['incident.reported', 'incident.acknowledged', 'incident.plan_sent'] + ['incident.exposures_set'] * 5
      + ['incident.note_added'] * 2 + ['incident.closed'], au)
au = rows(A, f"select action from public.audit_events where target_type='task' and detail->>'incident_id'='{I1['id']}' order by id;")
check('감사 기록(과제): reported×5, reopened, verified×3', sorted(au) == sorted(['task.reported'] * 5 + ['task.reopened'] + ['task.verified'] * 3), au)
au = rows(A, f"select count(*) from public.audit_events where org_id='{ORG1}' and action in ('org.created','member.joined','member.rejoined');")
check('감사 기록(조직): 생성·참여·재참여 기록', au == ['6'], au)
au = rows(A, "select count(*) from public.audit_events where detail::text ~ '[A-HJ-NP-Z2-9]{8}' and action like 'invite%';")
check('감사 기록에 초대 코드 자체는 남기지 않음', au == ['0'], au)

# not_applicable + 과제 없는 종결 경로
print('\n== not_applicable 경로 ==')
pc = expect_ok('adminA: C의 사건 계획(직원 과제 1)', rpc(A, 'before_send_plan', p_incident_id=I2['id'], p_expected_version=1,
               p_tasks=J([{'title': '통화 기록 확인', 'owner_role': 'employee'}])))
check('reported에서 바로 계획 → action_assigned, acknowledged_at·담당자 자동 기록', pc and pc['status'] == 'action_assigned'
      and pc['acknowledged_at'] and pc['assigned_to'] == A, pc)
tc = json.loads(rows(C, f"select row_to_json(t) from public.response_tasks t where incident_id='{I2['id']}';")[0])
na = expect_ok('adminA: 과제 not_applicable', rpc(A, 'before_verify_task', p_task_id=tc['id'], p_expected_version=1, p_result='not_applicable'))
expect_err('not_applicable 과제는 직원이 보고할 수 없음', rpc(C, 'before_report_task', p_task_id=tc['id'], p_expected_version=2, p_done=True), 'invalid_transition')
cc = expect_ok('adminA: 과제가 모두 not_applicable이면 종결 가능', rpc(A, 'before_close_incident', p_incident_id=I2['id'], p_expected_version=pc['version'] + 1))
check('C 사건 verified', cc and cc['status'] == 'verified', cc)

# =====================================================================
# 8. 조회 범위: 직원은 자기 사건만, 조직 간 격리(양방향)
# =====================================================================
print('\n== 조회 범위·격리 ==')
check('employeeB는 자기 사건 1건만', rows(B, 'select id from public.incidents;') == [I1['id']], rows(B, 'select id from public.incidents;'))
check('employeeC는 B의 사건을 못 본다(자기 1건만)', rows(C, 'select id from public.incidents;') == [I2['id']], rows(C, 'select id from public.incidents;'))
for t in ['incident_events', 'incident_exposures', 'response_tasks']:
    check(f'employeeC: B 사건의 {t} 0건', count(C, t, f"incident_id='{I1['id']}'") == 0, count(C, t, f"incident_id='{I1['id']}'"))
check('adminA는 조직1 사건 2건 모두', sorted(rows(A, 'select id from public.incidents;')) == sorted([I1['id'], I2['id']]))
check('adminE(두 번째 보안 담당자)도 조직1 사건 2건', count(E, 'incidents') == 2)
check('can_view_incident: C→I1 false, A→I1 true', rpc(C, 'before_can_view_incident', p_incident_id=I1['id'])[0] is False
      and rpc(A, 'before_can_view_incident', p_incident_id=I1['id'])[0] is True)

for (who, wname, other_org, oname) in [(A, 'adminA', ORG2, '조직2'), (X, 'adminX', ORG1, '조직1')]:
    for t in ['incidents', 'incident_events', 'incident_exposures', 'response_tasks', 'org_invites', 'audit_events', 'memberships']:
        n = count(who, t, f"org_id='{other_org}'")
        check(f'격리: {wname}는 {oname}의 {t}를 못 본다', n == 0, n)
    n = count(who, 'organizations', f"id='{other_org}'")
    check(f'격리: {wname}는 {oname} 조직 행을 못 본다', n == 0, n)
check('격리: adminA는 adminX의 프로필을 못 본다', count(A, 'profiles', f"user_id='{X}'") == 0)
check('격리: adminX는 조직1 사람들의 프로필을 못 본다', count(X, 'profiles', f"user_id in ('{A}','{B}','{C}','{E}')") == 0)
check('격리: adminX는 자기 조직 데이터는 본다(사건·과제·이벤트·노출 각 1건 이상)',
      all(isinstance(count(X, t), int) and count(X, t) >= 1 for t in ['incidents', 'response_tasks', 'incident_events', 'incident_exposures']))
check('격리: adminA의 감사 기록은 조직1 것만', rows(A, "select distinct org_id from public.audit_events;") == [ORG1],
      rows(A, "select distinct org_id from public.audit_events;"))

# 초대·감사·구성원·프로필 가시성
check('employeeB: 초대 코드 0건(보안 담당자만)', count(B, 'org_invites') == 0)
check('adminA: 조직1 초대 코드 2건', count(A, 'org_invites') == 2)
check('employeeB: 감사 기록 0건(보안 담당자만)', count(B, 'audit_events') == 0)
r = sorted(rows(B, 'select user_id from public.memberships;'))
check('employeeB의 memberships: 본인 + 보안 담당자(A,E)만, 직원 C는 안 보임', r == sorted([A, B, E]), r)
r = sorted(rows(A, 'select user_id from public.memberships;'))
check('adminA의 memberships: 조직1 전원(A,B,C,E)', r == sorted([A, B, C, E]), r)
r = sorted(rows(B, 'select display_name from public.profiles;'))
check('employeeB의 profiles: 본인 + 보안 담당자 이름만(직원C 안 보임)', r == sorted(['직원B2', '관리자A', '관리자E']), r)
r = sorted(rows(A, 'select display_name from public.profiles;'))
check('adminA의 profiles: 조직1 전원', r == sorted(['관리자A', '직원B2', '직원C', '관리자E']), r)
r = rows(B, 'select name from public.organizations;')
check('employeeB의 organizations: 조직1만', r == ['하루마켓 훈련'], r)
check('authenticated는 exposure_types 6종 조회', count(B, 'exposure_types') == 6)
code, lines, err = as_user(B, 'select count(*) from public.org_join_attempts;')
check('org_join_attempts는 로그인 사용자도 읽을 수 없다', code != 0 and 'permission denied' in err, lines or err)
expect_ok('employeeB: 표시 이름 바꾸기', rpc(B, 'before_set_display_name', p_display_name='민지'))
check('adminA가 바뀐 이름을 본다', rows(A, f"select display_name from public.profiles where user_id='{B}';") == ['민지'])
expect_err('표시 이름 빈 값 거부', rpc(B, 'before_set_display_name', p_display_name=' '), 'invalid_input: display_name')

# 직원의 관리자 RPC 호출 거부
print('\n== 직원의 관리자 RPC 거부 ==')
expect_err('employeeB: rotate_invite 불가', rpc(B, 'before_rotate_invite', p_org_id=ORG1, p_role='employee'), 'forbidden')
expect_err('employeeB: remove_member 불가', rpc(B, 'before_remove_member', p_org_id=ORG1, p_user_id=C), 'forbidden')
expect_err('employeeB: acknowledge 불가', rpc(B, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=VF), 'forbidden')
expect_err('employeeC: 자기 사건이라도 close 불가', rpc(C, 'before_close_incident', p_incident_id=I2['id'], p_expected_version=1), 'forbidden')
expect_err('adminA: 다른 조직 rotate_invite 불가', rpc(A, 'before_rotate_invite', p_org_id=ORG2, p_role='employee'), 'forbidden')
expect_err('adminA: 다른 조직 remove_member 불가', rpc(A, 'before_remove_member', p_org_id=ORG2, p_user_id=X), 'forbidden')
expect_err('adminX: 조직1 사건 acknowledge 불가', rpc(X, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=VF), 'forbidden')
expect_err('존재하지 않는 사건도 같은 forbidden(존재 여부 노출 없음)', rpc(A, 'before_acknowledge', p_incident_id=str(uuid.uuid4()), p_expected_version=1), 'forbidden')

# =====================================================================
# 9. 속도 제한
# =====================================================================
print('\n== 속도 제한 ==')
# 초대 코드 추측: 10번 실패 → 11번째는 맞는 코드여도 차단
res = [rpc(D, 'before_join_org', p_code=f'WRONG{i:03d}', p_display_name='추측D') for i in range(10)]
check('틀린 코드 10번은 모두 빈 결과(null)', all(v is None and e is None for v, e in res), res[-1])
check('틀린 코드 뒤 D는 어떤 조직의 구성원도 아니다', count(D, 'memberships') == 0)
expect_err('11번째 시도는 맞는 코드여도 too many attempts', rpc(D, 'before_join_org', p_code=EMP1, p_display_name='추측D'), 'too many attempts')
check('차단된 D는 조직1에 들어가지 못함', psql(f"select count(*) from public.memberships where user_id='{D}';")[1] == ['0'])

# 사건 보고: 1시간 20건
already = int(psql(f"select count(*) from public.incidents where reporter_id='{C}';")[1][0])
last_req = None
okc = 0
for i in range(20 - already):
    last_req = str(uuid.uuid4())
    v, e = rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=last_req, p_kind='message',
               p_title=f'의심 메시지 {i}', p_summary='', p_intent='unsure', p_level='unknown')
    okc += e is None
check(f'employeeC: 1시간에 20건까지 보고 가능({okc + already}건)', okc == 20 - already, okc)
expect_err('21번째 보고는 too many attempts', rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=str(uuid.uuid4()),
           p_kind='message', p_title='21번째', p_summary='', p_intent='unsure', p_level='unknown'), 'too many attempts')
v, e = rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=last_req, p_kind='message', p_title='재전송',
           p_summary='', p_intent='unsure', p_level='unknown')
check('제한에 걸린 뒤에도 같은 client_request_id 재전송은 기존 행 반환(outbox 안전)', e is None and v and v['title'] == f'의심 메시지 {19 - already}', (v, e))

# 조직 만들기: 하루 5개
made = [rpc(F, 'before_create_org', p_org_name=f'한도 확인 {i}', p_display_name='메이커F') for i in range(5)]
check('makerF: 하루 5개까지 조직 생성 가능', all(e is None for _, e in made), [e for _, e in made])
expect_err('6번째 조직 생성은 too many attempts', rpc(F, 'before_create_org', p_org_name='한도 확인 6', p_display_name='메이커F'), 'too many attempts')
fo1, fo2 = made[0][0]['org_id'], made[1][0]['org_id']
rq = str(uuid.uuid4())
expect_ok('makerF: 조직 a에 보고', rpc(F, 'before_report_incident', p_org_id=fo1, p_client_request_id=rq, p_kind='other', p_title='a',
          p_summary='', p_intent='unsure', p_level='unknown'))
expect_err('같은 client_request_id를 다른 조직에 쓰면 거부', rpc(F, 'before_report_incident', p_org_id=fo2, p_client_request_id=rq,
           p_kind='other', p_title='b', p_summary='', p_intent='unsure', p_level='unknown'), 'invalid_input: client_request_id')

# 초대 코드 재발급
new_emp = expect_ok('adminA: 직원 코드 재발급', rpc(A, 'before_rotate_invite', p_org_id=ORG1, p_role='employee'))
check('새 코드는 형식이 맞고 이전과 다르다', isinstance(new_emp, str) and CODE_RE.match(new_emp) and new_emp != EMP1, new_emp)
expect_err("rotate p_role 임의 값 거부", rpc(A, 'before_rotate_invite', p_org_id=ORG1, p_role='owner'), 'invalid_input: role')
v, e = rpc(G, 'before_join_org', p_code=EMP1, p_display_name='새직원G')
check('이전 코드로는 참여 불가(빈 결과)', v is None and e is None, (v, e))
v, e = rpc(G, 'before_join_org', p_code=new_emp, p_display_name='새직원G')
check('새 코드로 참여 → employee', e is None and v and v['role'] == 'employee', (v, e))

# =====================================================================
# 9-1. 동시성: 트랜잭션을 실제로 겹치게 실행(첫 요청이 커밋 전 1초 대기하는 동안 두 번째 요청 도착)
# =====================================================================
print('\n== 동시성 ==')


def overlap(uid1, call1, uid2, call2, hold=1.0, gap=0.3):
    """call1을 begin … pg_sleep(hold) … commit 안에서 실행하고, gap초 뒤 call2를 실행. 두 결과(값, 오류) 반환."""
    import time

    def start(uid, body):
        pre = f"set role authenticated;\nset request.jwt.claim.sub = '{uid}';\n"
        return subprocess.Popen(_cmd(DB), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True), pre + body

    def sel(fn, kw):
        args = ', '.join(f'{k} => {lit(v)}' for k, v in kw.items())
        return f"select coalesce(to_jsonb(r)::text, 'null') from public.{fn}({args}) as r;\n"

    p1, s1 = start(uid1, 'begin;\n' + sel(*call1) + f'select pg_sleep({hold});\ncommit;\n')
    p1.stdin.write(s1)
    p1.stdin.close()
    time.sleep(gap)
    p2, s2 = start(uid2, sel(*call2))
    out2, err2 = p2.communicate(s2)
    out1, err1 = p1.stdout.read(), p1.stderr.read()
    p1.wait()

    def parse(out, err, code):
        lines = [l for l in out.splitlines() if l.strip()]
        if code:
            return None, err_msg(err)
        return (json.loads(lines[0]) if lines else None), None
    return parse(out1, err1, p1.returncode), parse(out2, err2, p2.returncode)


org3 = expect_ok('adminA: 동시성 확인용 조직3 생성', rpc(A, 'before_create_org', p_org_name='동시성 확인', p_display_name='관리자A'))
j = expect_ok('newG: 조직3에 관리자 코드로 참여', rpc(G, 'before_join_org', p_code=org3['admin_code'], p_display_name='새직원G'))
ORG3 = org3['org_id']
rq = str(uuid.uuid4())
rep_kw = dict(p_org_id=ORG3, p_client_request_id=rq, p_kind='other', p_title='동시 보고', p_summary='', p_intent='unsure', p_level='unknown')
r1, r2 = overlap(G, ('before_report_incident', rep_kw), G, ('before_report_incident', rep_kw))
check('같은 보고가 동시에 두 번 와도 둘 다 성공하고 같은 사건 id', r1[1] is None and r2[1] is None and r1[0] and r2[0]
      and r1[0]['id'] == r2[0]['id'], (r1, r2))
check('동시 중복 보고 뒤 사건은 1건', psql(f"select count(*) from public.incidents where client_request_id='{rq}';")[1] == ['1'])
INC3 = r1[0]['id'] if r1[0] else None
a1, a2 = overlap(A, ('before_acknowledge', dict(p_incident_id=INC3, p_expected_version=1)),
                 G, ('before_acknowledge', dict(p_incident_id=INC3, p_expected_version=1)))
check('두 보안 담당자가 동시에 확인: 먼저 온 쪽만 성공, 나중 쪽은 stale_version', a1[1] is None and a2[1] == 'stale_version', (a1, a2))
m1, m2 = overlap(A, ('before_remove_member', dict(p_org_id=ORG3, p_user_id=G)),
                 G, ('before_remove_member', dict(p_org_id=ORG3, p_user_id=A)))
check('두 보안 담당자가 동시에 서로를 내보내도 한 명만 성공(나중 쪽은 이미 권한 없음)', m1[1] is None and m2[1] == 'forbidden', (m1, m2))
r = psql(f"select string_agg(user_id::text, ',') from public.memberships where org_id='{ORG3}' and role='security_admin';")[1]
check('조직3에 보안 담당자가 정확히 1명 남는다(A)', r == [A], r)

# =====================================================================
# 10. audit_events 수정·삭제 불가(관리자·DB 소유자 포함)
# =====================================================================
print('\n== 감사 기록 불변 ==')
code, lines, err = as_user(A, f"update public.audit_events set action='x' where org_id='{ORG1}';")
check('adminA: audit_events UPDATE 거부', code != 0 and 'permission denied' in err, lines or err)
code, lines, err = as_user(A, f"delete from public.audit_events where org_id='{ORG1}';")
check('adminA: audit_events DELETE 거부', code != 0 and 'permission denied' in err, lines or err)
n_audit = psql('select count(*) from public.audit_events;')[1]
code, lines, err = psql("update public.audit_events set action='tampered';")
check('DB 소유자(postgres)도 audit_events UPDATE 불가(트리거)', code != 0 and 'append-only' in err, lines or err)
code, lines, err = psql('delete from public.audit_events;')
check('DB 소유자(postgres)도 audit_events DELETE 불가(트리거)', code != 0 and 'append-only' in err, lines or err)
code, lines, err = psql('truncate public.audit_events;')
check('DB 소유자(postgres)도 audit_events TRUNCATE 불가(트리거)', code != 0 and 'append-only' in err, lines or err)
check('감사 기록 수 그대로', psql('select count(*) from public.audit_events;')[1] == n_audit)
code, lines, err = psql("update public.incident_events set type='note';")
check('incident_events도 UPDATE 불가(append-only, DB 소유자 포함)', code != 0 and 'append-only' in err, lines or err)
code, lines, err = psql(f"delete from public.incident_events where incident_id='{I1['id']}';")
check('incident_events 직접 DELETE 불가(DB 소유자 포함)', code != 0 and 'append-only' in err, lines or err)

# =====================================================================
# 11. 구성원 내보내기: 마지막 보안 담당자 보호, 내보낸 직원은 즉시 접근 상실
# =====================================================================
print('\n== 구성원 내보내기 ==')
expect_err('adminX: 조직2의 유일한 보안 담당자(자기 자신) 내보내기 불가', rpc(X, 'before_remove_member', p_org_id=ORG2, p_user_id=X), 'invalid_transition')
expect_err('구성원이 아닌 사람 내보내기 → invalid_input', rpc(A, 'before_remove_member', p_org_id=ORG1, p_user_id=X), 'invalid_input: user_id')
expect_ok('adminA: 다른 보안 담당자 E 내보내기(보안 담당자 2명일 때)', rpc(A, 'before_remove_member', p_org_id=ORG1, p_user_id=E))
check('내보낸 E는 즉시 조직1 사건을 못 본다', count(E, 'incidents') == 0)
expect_err('adminA: 이제 마지막 보안 담당자라 자기 자신 내보내기 불가', rpc(A, 'before_remove_member', p_org_id=ORG1, p_user_id=A), 'invalid_transition')

# B 접근 상실 확인 전: B가 볼 수 있던 것
before = {t: count(B, t) for t in ['incidents', 'response_tasks', 'incident_events', 'incident_exposures']}
check('내보내기 전 B는 자기 사건·과제·이벤트·노출을 본다', all(isinstance(v, int) and v > 0 for v in before.values()), before)
expect_ok('adminA: employeeB 내보내기', rpc(A, 'before_remove_member', p_org_id=ORG1, p_user_id=B))
for t in ['incidents', 'response_tasks', 'incident_events', 'incident_exposures', 'organizations', 'memberships']:
    n = count(B, t)
    check(f'내보낸 B는 즉시 {t} 0건', n == 0, n)
check('내보낸 B는 본인 프로필만 본다', rows(B, 'select user_id from public.profiles;') == [B])
expect_err('내보낸 B: 메모 불가', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='아직 있나요?'), 'forbidden')
expect_err('내보낸 B: 새 사건 보고 불가', rpc(B, 'before_report_incident', **{**report_b, 'p_client_request_id': str(uuid.uuid4())}), 'forbidden')
expect_err('내보낸 B: 과제 보고 불가', rpc(B, 'before_report_task', p_task_id=T1['id'], p_expected_version=5, p_done=False), 'forbidden')
expect_err('내보낸 B: 노출 정보 변경 불가', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=VF, p_codes=TA([]), p_certainty='suspected'), 'forbidden')
check('보안 담당자 A는 내보낸 직원의 사건을 계속 본다(조직 기록)', count(A, 'incidents', f"id='{I1['id']}'") == 1)
check('A는 내보낸 B의 프로필은 더 이상 못 본다', count(A, 'profiles', f"user_id='{B}'") == 0)
au = rows(A, f"select action from public.audit_events where org_id='{ORG1}' and action='member.removed';")
check("감사 기록 'member.removed' 2건(E, B)", au == ['member.removed', 'member.removed'], au)

# =====================================================================
# 12. 연쇄 삭제(DB 소유자 작업): 조직 삭제 시 사건·이벤트는 지워지고 감사 기록은 남는다
# =====================================================================
print('\n== 연쇄 삭제(운영자) ==')
n_audit2 = psql(f"select count(*) from public.audit_events where org_id='{ORG2}';")[1]
code, lines, err = psql(f"delete from public.organizations where id='{ORG2}';")
check('운영자가 조직2를 지우면 사건·이벤트·과제·노출까지 연쇄 삭제(append-only 트리거가 막지 않음)', code == 0
      and psql(f"select count(*) from public.incident_events where org_id='{ORG2}';")[1] == ['0'], err)
check('조직이 지워져도 감사 기록은 남는다', psql(f"select count(*) from public.audit_events where org_id='{ORG2}';")[1] == n_audit2
      and n_audit2 != ['0'], n_audit2)
# Supabase가 (익명) 사용자를 지워도 막히지 않아야 함: 프로필·멤버십은 지워지고 사건은 조직 기록으로 남음(보고자 null)
code, lines, err = psql(f"delete from auth.users where id='{C}';")
check('auth.users에서 사용자(employeeC) 삭제가 막히지 않는다', code == 0, err)
r = psql(f"select count(*)||'|'||count(*) filter (where reporter_id is null) from public.incidents where id='{I2['id']}';")[1]
check('삭제된 사용자의 사건은 남고 보고자만 비워진다', r == ['1|1'], r)
r = psql(f"select (select count(*) from public.memberships where user_id='{C}')||'|'||(select count(*) from public.profiles where user_id='{C}');")[1]
check('삭제된 사용자의 프로필·멤버십은 함께 삭제', r == ['0|0'], r)
r = psql(f"select count(*) from public.incident_events where actor_id='{C}';")[1]
check('삭제된 사용자가 남긴 타임라인 이벤트는 그대로(기록 보존)', r != ['0'], r)

# =====================================================================
# 13. v2가 여전히 동작 + 롤백 → v2 그대로 → 재적용
# =====================================================================
print('\n== v2 공존·롤백 ==')
code, lines, err = as_user(A, "select invite_code from public.create_team('v2 팀', '팀장');")
check('v3 적용 상태에서도 v2 create_team 동작', code == 0 and len(lines) == 1 and len(lines[0]) == 6, lines or err)
v2_mid = fingerprint_v2()
ok, err = apply_file(V3_ROLLBACK)
check('before_v3_rollback.sql 적용 성공', ok, err[-400:])
r = psql(f"select relname from pg_class where relnamespace='public'::regnamespace and relname in ({tl});")[1]
check('롤백 후 v3 테이블 0개', r == [], r)
r = psql("select proname from pg_proc where pronamespace='public'::regnamespace and proname like 'before\\_%';")[1]
check('롤백 후 before_* 함수 0개', r == [], r)
r = psql("select count(*) from pg_publication_tables where pubname='supabase_realtime' and tablename in ('items','members');")[1]
check('롤백 후에도 v2 실시간 테이블(items, members)은 publication에 남음', r == ['2'], r)
check('롤백 전후 v2 객체 그대로', fingerprint_v2() == v2_mid)
code, lines, err = as_user(A, "select invite_code from public.create_team('v2 팀2', '팀장');")
check('롤백 후 v2 create_team 동작', code == 0 and len(lines) == 1, lines or err)
ok, err = apply_file(V3_ROLLBACK)
check('롤백 2회 실행도 안전(멱등)', ok, err[-400:])
ok, err = apply_file(V3)
check('롤백 후 before_v3.sql 재적용 성공', ok, err[-400:])
check('재적용한 v3 정의가 처음과 같다', fingerprint_v3() == v3_first)

print(f'\n{sum(results)} / {len(results)} 통과')
sys.exit(0 if all(results) else 1)
