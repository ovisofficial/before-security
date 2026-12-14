"""실제 Supabase 프로젝트에 대한 보안·기능 검증(공개 publishable 키만 사용, service_role 사용 안 함).
테스트 데이터는 '[자동테스트]'로 표시하고 끝나면 항목을 지웁니다(팀 행은 삭제 정책이 없어 남습니다).
실행: python3 tests/live_supabase_test.py
"""
import json, re, sys, uuid, urllib.request, urllib.error, pathlib

cfg = pathlib.Path(__file__).resolve().parent.parent.joinpath('config.js').read_text()
URL = re.search(r"supabaseUrl:\s*'([^']+)'", cfg).group(1)
KEY = re.search(r"supabaseAnonKey:\s*'([^']+)'", cfg).group(1)
assert not KEY.startswith('sb_secret_'), 'secret 키 금지'

ok = fail = 0
def check(name, cond, extra=''):
    global ok, fail
    if cond: ok += 1; print('PASS', name)
    else: fail += 1; print('FAIL', name, extra)

def req(method, path, token=None, body=None, prefer=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    if prefer: h['Prefer'] = prefer
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(URL + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=20) as res:
            t = res.read().decode(); return res.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try: return e.code, json.loads(t)
        except Exception: return e.code, t

def anon_user():
    s, d = req('POST', '/auth/v1/signup', body={})
    assert s == 200 and d.get('access_token'), (s, d)
    return d['access_token'], d['user']['id']

# 1. 익명 로그인
A, a_id = anon_user(); B, b_id = anon_user(); X, x_id = anon_user()
check('익명 로그인: 사용자 3명 각각 다른 ID 발급', len({a_id, b_id, x_id}) == 3)

# 2. 로그인 전(키만) 접근 차단
for t in ('teams', 'members', 'items', 'join_attempts'):
    s, d = req('GET', f'/rest/v1/{t}?select=*&limit=5')
    check(f'로그인 없이 {t} 읽기 차단', s in (401, 403) or (s == 200 and d == []), f'{s} {str(d)[:120]}')
s, d = req('POST', '/rest/v1/rpc/create_team', body={'p_name': 'x', 'p_nickname': 'x'})
check('로그인 없이 팀 만들기 차단', s in (401, 403), f'{s} {str(d)[:120]}')

# 3. 팀 생성·초대 코드 참여
s, d = req('POST', '/rest/v1/rpc/create_team', A, {'p_name': '[자동테스트] 우리반', 'p_nickname': '팀장A'})
check('팀장 A: 팀 생성 + 초대 코드 발급', s == 200 and d and len(d[0]['invite_code']) == 6, f'{s} {d}')
team, code = d[0]['id'], d[0]['invite_code']
s, d = req('POST', '/rest/v1/rpc/join_team', B, {'p_code': code.lower(), 'p_nickname': '팀원B'})
check('팀원 B: 초대 코드(소문자 입력)로 참여', s == 200 and d and d[0]['id'] == team, f'{s} {d}')
s, d = req('POST', '/rest/v1/rpc/join_team', X, {'p_code': 'ZZZZZ9' if code != 'ZZZZZ9' else 'ZZZZZ8', 'p_nickname': '외부X'})
check('외부 X: 틀린 코드는 참여 실패(빈 결과)', s == 200 and d == [], f'{s} {d}')
s, d = req('GET', f'/rest/v1/members?team_id=eq.{team}&select=user_id,role', B)
check('팀원 B: 팀원 목록 2명 보임', s == 200 and len(d) == 2, f'{s} {d}')

# 4. 등록(서버가 상태·확실도·대응 안내·작성자 이름을 강제)
iid = str(uuid.uuid4())
s, d = req('POST', '/rest/v1/items?select=*', B, {'id': iid, 'team_id': team, 'type': 'sms', 'title': '[자동테스트] 택배 주소 확인 문자',
        'body': '[Web발신] 택배 주소 불일치. 오늘까지 확인 bit.ly/xx', 'status': 'resolved', 'confidence': 'confirmed', 'response': '위조', 'created_by_name': '사칭이름'},
        'return=representation')
r = d[0] if s == 201 and d else {}
check('팀원 B: 의심 메시지 등록', s == 201, f'{s} {d}')
check('서버 강제: 팀원이 보낸 status=resolved → new', r.get('status') == 'new', r.get('status'))
check('서버 강제: 팀원이 보낸 confirmed → likely(확인됨은 팀장만)', r.get('confidence') == 'likely', r.get('confidence'))
check('서버 강제: response 위조 → 빈 값', r.get('response') == '', r.get('response'))
check('서버 강제: 작성자 이름은 멤버 닉네임', r.get('created_by_name') == '팀원B', r.get('created_by_name'))
check('서버 강제: version=1', r.get('version') == 1, r.get('version'))

# 5. 외부인 차단
s, d = req('GET', f'/rest/v1/items?team_id=eq.{team}&select=id', X)
check('외부 X: 남의 팀 메시지 읽기 불가(빈 목록)', s == 200 and d == [], f'{s} {d}')
s, d = req('GET', f'/rest/v1/teams?id=eq.{team}&select=invite_code', X)
check('외부 X: 남의 팀 초대 코드 읽기 불가', s == 200 and d == [], f'{s} {d}')
s, d = req('POST', '/rest/v1/items', X, {'team_id': team, 'type': 'sms', 'title': '침입'})
check('외부 X: 남의 팀에 글쓰기 거부', s in (401, 403), f'{s} {str(d)[:120]}')
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}', X, {'title': '변조'}, 'return=representation')
check('외부 X: 남의 글 수정 불가(0행)', s in (200, 403) and not d, f'{s} {d}')
s, d = req('DELETE', f'/rest/v1/items?id=eq.{iid}', X, prefer='return=representation')
check('외부 X: 남의 글 삭제 불가(0행)', s in (200, 403) and not d, f'{s} {d}')
s, d = req('POST', '/rest/v1/members', X, {'team_id': team, 'user_id': x_id, 'nickname': '몰래', 'role': 'owner'})
check('외부 X: members에 직접 넣어 팀장 되기 불가', s in (401, 403), f'{s} {str(d)[:120]}')

# 6. 팀원 권한 경계
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}&select=title,version', B, {'title': '[자동테스트] 택배 문자(수정)'}, 'return=representation')
check('팀원 B: 자기 글 제목 수정 + version 증가', s == 200 and d and d[0]['version'] == 2, f'{s} {d}')
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}', B, {'status': 'resolved'}, 'return=representation')
check('팀원 B: 처리 상태 변경 거부', s >= 400 or not d, f'{s} {d}')
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}', B, {'response': '셀프 안내'}, 'return=representation')
check('팀원 B: 대응 안내 작성 거부', s >= 400 or not d, f'{s} {d}')
s, d = req('PATCH', f'/rest/v1/members?team_id=eq.{team}&user_id=eq.{b_id}', B, {'role': 'owner'}, 'return=representation')
check('팀원 B: 자기 역할을 owner로 올리기 불가', s >= 400 or not d, f'{s} {d}')
s, d = req('GET', '/rest/v1/join_attempts?select=*', X)
check('join_attempts는 클라이언트가 못 읽음', s in (401, 403) or d == [], f'{s} {d}')

# 7. 팀장 검토·대응
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}&select=status,confidence,response,version,updated_by', A,
           {'status': 'resolved', 'confidence': 'confirmed', 'response': '링크 누르지 말고 삭제. 택배는 공식 앱에서 직접 조회.'}, 'return=representation')
check('팀장 A: 상태·확실도·대응 안내 저장', s == 200 and d and d[0]['status'] == 'resolved' and d[0]['response'].startswith('링크'), f'{s} {d}')
check('updated_by는 서버가 팀장 ID로 기록', d and d[0]['updated_by'] == a_id, d)
s, d = req('GET', f'/rest/v1/items?id=eq.{iid}&select=status,response', B)
check('팀원 B: 팀장 안내 결과를 읽음', s == 200 and d and d[0]['status'] == 'resolved', f'{s} {d}')
s, d = req('PATCH', f'/rest/v1/items?id=eq.{iid}&version=eq.1', A, {'title': '오래된 버전'}, 'return=representation')
check('동시 수정 감지: 오래된 version으로 수정하면 0행', s == 200 and d == [], f'{s} {d}')

# 8. 삭제
s, d = req('DELETE', f'/rest/v1/items?id=eq.{iid}', A, prefer='return=representation')
check('팀장 A: 삭제', s == 200 and d and len(d) == 1, f'{s} {d}')
s, d = req('GET', f'/rest/v1/items?id=eq.{iid}&select=id', B)
check('삭제 후 팀원에게도 없음', s == 200 and d == [], f'{s} {d}')

# 9. 팀 간 데이터 격리: C가 만든 다른 팀
C, c_id = anon_user()
s, d = req('POST', '/rest/v1/rpc/create_team', C, {'p_name': '[자동테스트] 다른반', 'p_nickname': '팀장C'})
team2 = d[0]['id']
jid = str(uuid.uuid4())
s, d = req('POST', '/rest/v1/items', C, {'id': jid, 'team_id': team2, 'type': 'sms', 'title': '[자동테스트] 다른반 글'})
check('팀장 C: 자기 팀에 글 등록', s == 201, f'{s} {d}')
kid = str(uuid.uuid4())
req('POST', '/rest/v1/items', A, {'id': kid, 'team_id': team, 'type': 'sms', 'title': '[자동테스트] 우리반 글'})
s, d = req('GET', '/rest/v1/items?select=team_id', A)
check('격리: A 전체 조회에 다른 팀 글 0건', s == 200 and all(r['team_id'] == team for r in d) and len(d) >= 1, f'{s} {d}')
s, d = req('GET', '/rest/v1/items?select=team_id', C)
check('격리: C 전체 조회에 A 팀 글 0건', s == 200 and all(r['team_id'] == team2 for r in d), f'{s} {d}')
s, d = req('GET', '/rest/v1/teams?select=id', C)
check('격리: C는 자기 팀만 보임', s == 200 and [r['id'] for r in d] == [team2], f'{s} {d}')
s, d = req('GET', '/rest/v1/members?select=team_id', C)
check('격리: C는 다른 팀 명단 못 봄', s == 200 and all(r['team_id'] == team2 for r in d), f'{s} {d}')
s, d = req('POST', '/rest/v1/items', A, {'team_id': team2, 'type': 'sms', 'title': '침입'})
check('격리: 팀장 A도 남의 팀엔 글쓰기 거부', s in (401, 403), f'{s} {str(d)[:100]}')
s, d = req('PATCH', f'/rest/v1/items?id=eq.{kid}', A, {'team_id': team2}, 'return=representation')
check('격리: 글을 다른 팀으로 옮기기 거부', s >= 400 or not d, f'{s} {d}')
s, d = req('DELETE', f'/rest/v1/members?team_id=eq.{team}&user_id=eq.{a_id}', A, prefer='return=representation')
check('팀장 A: 자기 자신(owner) 탈퇴로 팀을 고아로 만들기 불가', not d, f'{s} {d}')
s, d = req('POST', '/rest/v1/rpc/join_team', B, {'p_code': code, 'p_nickname': '가짜팀장'})
s2, d2 = req('GET', f'/rest/v1/members?team_id=eq.{team}&user_id=eq.{b_id}&select=role', B)
check('재참여해도 역할은 member 유지', s2 == 200 and d2 and d2[0]['role'] == 'member', f'{s2} {d2}')
s, d = req('DELETE', f'/rest/v1/members?team_id=eq.{team}&user_id=eq.{b_id}', A, prefer='return=representation')
check('팀장 A: 팀원 B 내보내기', s == 200 and d and len(d) == 1, f'{s} {d}')
s, d = req('GET', f'/rest/v1/items?team_id=eq.{team}&select=id', B)
check('내보낸 B는 즉시 팀 글을 못 봄', s == 200 and d == [], f'{s} {d}')

# 10. 초대 코드 추측 제한(1시간에 10번 실패 → 차단)
Y, y_id = anon_user()
res = [req('POST', '/rest/v1/rpc/join_team', Y, {'p_code': f'QQQQ{i:02d}'[:6], 'p_nickname': '추측'}) for i in range(10)]
check('추측: 틀린 코드 10번은 빈 결과', all(s == 200 and d == [] for s, d in res), res[-1])
s, d = req('POST', '/rest/v1/rpc/join_team', Y, {'p_code': 'QQQQ99', 'p_nickname': '추측'})
check('추측: 11번째 시도는 차단(too many attempts)', s >= 400 and 'too many' in str(d).lower(), f'{s} {d}')
s, d = req('POST', '/rest/v1/rpc/join_team', Y, {'p_code': code, 'p_nickname': '추측'})
check('추측: 차단 중에는 맞는 코드도 거부', s >= 400 or d == [], f'{s} {d}')
s, d = req('GET', f'/rest/v1/items?team_id=eq.{team}&select=id', Y)
check('추측: 차단된 사용자는 팀 글 못 봄', s == 200 and d == [], f'{s} {d}')

req('DELETE', f'/rest/v1/items?id=eq.{kid}', A); req('DELETE', f'/rest/v1/items?id=eq.{jid}', C)
# 정리: 팀원 B 탈퇴
req('DELETE', f'/rest/v1/members?team_id=eq.{team}&user_id=eq.{b_id}', B)
print(f'\n{ok} / {ok + fail} 통과 (실제 Supabase: {URL.split("//")[1].split(".")[0][:6]}…)')
sys.exit(1 if fail else 0)
