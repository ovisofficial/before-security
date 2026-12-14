#!/usr/bin/env python3
"""데이터베이스 보안 규칙(RLS) 테스트.
로컬 PostgreSQL에 Supabase 흉내 환경 + schema.sql을 올리고,
팀장(A), 팀원(B), 외부인(X), 비로그인(anon) 네 사람으로 접근을 시도해 봅니다.
실행: python3 tests/rls_test.py   (postgres 사용자로 psql을 실행할 수 있어야 함)
"""
import subprocess, sys, pathlib, uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
DB = 'ibtest'
A, B, X = (str(uuid.uuid4()) for _ in range(3))

def psql(sql, db=DB):
    r = subprocess.run(['su', 'postgres', '-c', f'psql -X -q -tA -v ON_ERROR_STOP=1 -d {db}'], input=sql, capture_output=True, text=True)
    return r.returncode, (r.stdout.strip(), r.stderr.strip())

def as_user(uid, sql):
    pre = "set role authenticated; select set_config('request.jwt.claim.sub', '%s', false);\n" % uid if uid else "set role anon;\n"
    code, (out, err) = psql(pre + sql)
    lines = [l for l in out.splitlines() if l and l != uid]
    return code, lines, err

results = []
def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'   → {detail}'))

# ---------- 준비 ----------
psql(f'drop database if exists {DB};', db='postgres'); psql(f'create database {DB};', db='postgres')
for f in ['tests/supabase_stub.sql', 'supabase/schema.sql']:
    code, (out, err) = psql((ROOT / f).read_text())
    if code: print('스키마 적용 실패:', f, err); sys.exit(1)
psql(f"insert into auth.users(id) values ('{A}'),('{B}'),('{X}');")
code, rows, err = as_user(A, "select invite_code from public.create_team('테스트팀', '팀장A');")
check('팀장 A가 팀을 만든다', code == 0 and len(rows) == 1, err)
CODE = rows[-1] if rows else ''
code, rows, _ = as_user(A, 'select id from public.teams;'); TEAM = rows[0] if rows else ''

# ---------- 비인가 접근 차단 ----------
code, rows, err = as_user(X, 'select count(*) from public.teams;'); check('외부인 X는 팀 목록을 볼 수 없다', rows == ['0'], rows or err)
code, rows, err = as_user(X, 'select count(*) from public.members;'); check('외부인 X는 팀원 목록을 볼 수 없다', rows == ['0'], rows or err)
code, rows, err = as_user(None, 'select count(*) from public.items;'); check('로그인하지 않은 사용자는 항목을 볼 수 없다', rows == ['0'] or code != 0, rows or err)
code, rows, err = as_user(None, "select * from public.create_team('해킹팀','anon');"); check('로그인하지 않은 사용자는 팀을 만들 수 없다', code != 0, rows)
code, rows, err = as_user(X, "select * from public.join_team('ZZZZZZ', '외부인');"); check('틀린 초대 코드로는 참여할 수 없다(빈 결과)', code == 0 and rows == [], rows or err)
code, rows, err = as_user(X, 'select count(*) from public.members;'); check('틀린 코드 뒤에도 X는 어떤 팀의 멤버도 아니다', rows == ['0'], rows or err)
code, rows, err = as_user(None, 'select count(*) from public.teams;'); check('로그인하지 않은 요청은 표에 접근 권한 자체가 없다(anon 권한 회수)', code != 0 and 'permission denied' in err, rows or err)
code, rows, err = as_user(X, 'select count(*) from public.join_attempts;'); check('실패 기록 표는 로그인 사용자도 읽을 수 없다', code != 0, rows or err)
code, rows, err = as_user(X, f"insert into public.teams(name, invite_code, created_by) values ('가짜', 'AAAAAA', '{X}');"); check('teams 테이블에 직접 쓸 수 없다(함수로만 생성)', code != 0, rows)

# ---------- 팀원 참여와 데이터 공유 ----------
code, rows, err = as_user(B, f"select name from public.join_team('{CODE.lower()}', '팀원B');"); check('맞는 초대 코드(소문자도 허용)로 팀원 B가 참여한다', code == 0 and rows == ['테스트팀'], err)
code, rows, err = as_user(A, f"insert into public.items(team_id, type, title) values ('{TEAM}', 'phishing', '택배 사칭 문자') returning id;"); ITEM_A = rows[-1] if rows else ''
check('팀장 A가 항목을 올린다', code == 0 and ITEM_A, err)
code, rows, err = as_user(B, 'select title from public.items;'); check('팀원 B는 팀 항목을 본다', rows == ['택배 사칭 문자'], rows or err)
code, rows, err = as_user(X, 'select count(*) from public.items;'); check('외부인 X는 팀 항목을 볼 수 없다', rows == ['0'], rows or err)

# ---------- 쓰기 권한 ----------
code, rows, err = as_user(X, f"insert into public.items(team_id, type, title) values ('{TEAM}', 'other', '침입');"); check('외부인 X는 팀에 항목을 올릴 수 없다', code != 0, rows)
code, rows, err = as_user(B, f"insert into public.items(team_id, type, title, created_by, created_by_name) values ('{TEAM}', 'other', '위장', '{A}', '팀장A') returning created_by || '|' || created_by_name;")
check('B가 A의 ID·이름을 넣어도 서버가 B로 기록한다(작성자 위장 불가)', code == 0 and rows == [f'{B}|팀원B'], rows or err)
code, rows, err = as_user(B, f"insert into public.items(team_id, type, title, status, confidence, response) values ('{TEAM}', 'other', '셀프 판정', 'resolved', 'confirmed', '안전함') returning status || '|' || confidence || '|' || response || '|' || version;")
check('팀원이 올릴 때 처리 상태·확실도·대응 안내를 미리 정할 수 없다(접수|추정|빈칸으로 저장)', code == 0 and rows == ['new|likely||1'], rows or err)
code, rows, err = as_user(B, f"insert into public.items(team_id, type, title) values ('{TEAM}', 'deepfake', '딥페이크 영상 유포') returning id;"); ITEM_B = rows[-1] if rows else ''
check('팀원 B는 자기 이름으로 항목을 올린다', code == 0 and ITEM_B, err)
code, rows, err = as_user(B, f"update public.items set title = '딥페이크 영상 유포(수정)' where id = '{ITEM_B}' returning id;"); check('B는 자기 항목의 내용을 고칠 수 있다', code == 0 and rows == [ITEM_B], err)
code, rows, err = as_user(B, f"update public.items set status = 'resolved' where id = '{ITEM_B}';"); check('B는 처리 상태를 바꿀 수 없다(팀장만)', code != 0 and 'only the team owner' in err, err)
code, rows, err = as_user(B, f"update public.items set confidence = 'confirmed' where id = '{ITEM_B}';"); check('B는 확실도를 바꿀 수 없다(팀장만)', code != 0, err)
code, rows, err = as_user(B, f"update public.items set title = '변조' where id = '{ITEM_A}' returning id;"); check('B는 A의 항목을 고칠 수 없다', code == 0 and rows == [], rows or err)
code, rows, err = as_user(B, f"delete from public.items where id = '{ITEM_A}' returning id;"); check('B는 A의 항목을 지울 수 없다', code == 0 and rows == [], rows or err)
code, rows, err = as_user(B, f"update public.items set response = '무시하세요' where id = '{ITEM_B}';"); check('B는 대응 안내를 쓸 수 없다(팀장만)', code != 0 and 'only the team owner' in err, err)
code, rows, err = as_user(B, 'select version from public.items where id = ' + f"'{ITEM_B}';"); VB = int(rows[0]) if rows else 0
code, rows, err = as_user(A, f"update public.items set status = 'review', confidence = 'likely', response = '링크를 누르지 말고 118에 신고하세요.', version = 999 where id = '{ITEM_B}' returning status || '|' || response || '|' || version || '|' || updated_by;")
check('팀장 A는 상태·확실도·대응 안내를 바꾸고, 버전은 클라이언트 값이 아니라 1 증가한다', code == 0 and rows == [f'review|링크를 누르지 말고 118에 신고하세요.|{VB + 1}|{A}'], rows or err)
code, rows, err = as_user(B, f"update public.items set title = '새 제목' where id = '{ITEM_B}' and version = {VB} returning id;"); check('오래된 버전으로 고치면 아무 행도 바뀌지 않는다(동시 수정 감지)', code == 0 and rows == [], rows or err)
code, rows, err = as_user(X, f"update public.items set title = '변조' where id = '{ITEM_A}' returning id;"); check('외부인 X는 고칠 수 없다', rows == [], rows or err)
code, rows, err = as_user(X, f"delete from public.items where id = '{ITEM_A}' returning id;"); check('외부인 X는 지울 수 없다', rows == [], rows or err)
code, rows, err = as_user(B, f"update public.members set role = 'owner' where user_id = '{B}' returning role;"); check('B는 자기 권한을 팀장으로 올릴 수 없다', rows == [], rows or err)
code, rows, err = as_user(X, f"insert into public.members(team_id, user_id, nickname, role) values ('{TEAM}', '{X}', 'X', 'owner');"); check('X는 멤버 테이블에 자기를 직접 넣을 수 없다', code != 0, rows)
code, rows, err = as_user(A, f"select id from public.create_team('다른팀','A');"); OTHER = rows[-1] if rows else ''
code, rows, err = as_user(A, f"update public.items set team_id = '{OTHER}' where id = '{ITEM_A}';"); check('항목을 다른 팀으로 옮길 수 없다', code != 0, err)

# ---------- 공유 해제(팀장이 멤버 내보내기) ----------
code, rows, err = as_user(B, f"delete from public.members where team_id = '{TEAM}' and user_id = '{A}' returning user_id;"); check('팀원 B는 팀장을 내보낼 수 없다', rows == [], rows or err)
code, rows, err = as_user(A, f"delete from public.members where team_id = '{TEAM}' and user_id = '{B}' returning user_id;"); check('팀장 A는 팀원 B를 내보낼 수 있다', code == 0 and rows == [B], rows or err)
code, rows, err = as_user(B, 'select count(*) from public.items;'); check('내보낸 뒤 B는 팀 항목을 더 이상 읽을 수 없다', rows == ['0'], rows or err)
code, rows, err = as_user(B, f"update public.items set title = '복수' where id = '{ITEM_B}' returning id;"); check('내보낸 뒤 B는 자기가 쓴 항목도 고칠 수 없다', rows == [], rows or err)

# ---------- 초대 코드 무차별 대입 제한 ----------
code, rows, err = as_user(X, ' '.join("select * from public.join_team('WRONG%d', 'X');" % i for i in range(8)))  # 앞의 'ZZZZZZ' 1번 + 8번 = 실패 9번
code, rows, err = as_user(X, f"select name from public.join_team('{CODE}', '외부인');"); check('10번째 시도는 실패 9번 뒤라 아직 허용된다', code == 0 and rows == ['테스트팀'], rows or err)
code, rows, err = as_user(A, f"delete from public.members where team_id = '{TEAM}' and user_id = '{X}';")
code, rows, err = as_user(X, "select * from public.join_team('WRONGX', 'X');")
code, rows, err = as_user(X, f"select name from public.join_team('{CODE}', '외부인');"); check('1시간에 10번 틀리면 맞는 코드여도 잠시 막힌다', code != 0 and 'too many attempts' in err, rows or err)

# ---------- 입력 검증(심층 방어) ----------
code, rows, err = as_user(A, f"insert into public.items(team_id, type, title) values ('{TEAM}', 'x', '{'가' * 121}');"); check('제목 121자는 거부된다', code != 0, rows)
code, rows, err = as_user(A, f"insert into public.items(team_id, type, title, source_url) values ('{TEAM}', 'x', '링크', 'javascript:alert(1)');"); check('javascript: 링크는 거부된다', code != 0, rows)
code, rows, err = as_user(A, f"insert into public.items(team_id, type, title, status) values ('{TEAM}', 'x', '상태', 'hacked');"); check('정해지지 않은 상태 값은 거부된다', code != 0, rows)
code, rows, err = as_user(A, f"insert into public.items(team_id, type, title, tags) values ('{TEAM}', 'x', '태그', array['1','2','3','4','5','6','7','8','9']);"); check('태그 9개는 거부된다', code != 0, rows)

print(f"\n{sum(results)} / {len(results)} 통과")
sys.exit(0 if all(results) else 1)
