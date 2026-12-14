#!/usr/bin/env python3
"""BEFORE v3 보안 시나리오 — 실제 Supabase(REST/RPC)에 대한 검증.

* 공개 publishable 키(app/config.js)만 사용합니다. service_role·secret 키는 쓰지 않습니다(있으면 즉시 중단).
* 익명 로그인 사용자 4명: adminA(조직1), employeeB(조직1), employeeC(조직1), adminX(조직2).
* 만든 조직 이름은 모두 '[자동테스트]'로 시작합니다. 사건 제목도 '[자동테스트]'로 표시합니다.
* 실제 DB에 훈련 데이터가 남습니다(조직·사건 삭제 RPC는 일부러 없음). 정리 방법은 supabase/README_v3.md 참고.
* supabase/before_v3.sql을 SQL Editor에서 먼저 적용해야 합니다. 적용 전이면 "v3 미적용"으로 알리고 종료 코드 2.

실행:  python3 tests/db/live_v3_security.py               (속도 제한 확인 포함: 사건 약 20건·조직 5개 생성)
       python3 tests/db/live_v3_security.py --skip-limits  (사건 보고 20건/시간·조직 5개/일 제한 확인은 건너뜀)
결과: PASS/FAIL 줄과 'N / M 통과'. 하나라도 실패하면 종료 코드 1.
"""
import json
import os
import pathlib
import re
import sys
import urllib.error
import urllib.request
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[2]
cfg = (ROOT / 'app' / 'config.js').read_text(encoding='utf-8')
# BEFORE_SUPABASE_URL: 스테이징 등 다른 프로젝트 주소로 바꿔 실행할 때만(키는 항상 config.js의 publishable 키)
URL = (os.environ.get('BEFORE_SUPABASE_URL') or re.search(r"supabaseUrl:\s*'([^']+)'", cfg).group(1)).rstrip('/')
KEY = re.search(r"supabaseAnonKey:\s*'([^']+)'", cfg).group(1)
if KEY.startswith('sb_secret_') or 'service_role' in KEY:
    sys.exit('비공개 키는 사용할 수 없습니다. publishable 키만 허용합니다.')
SKIP_LIMITS = '--skip-limits' in sys.argv[1:]
TAG = '[자동테스트]'

results = []


def check(name, ok, detail=''):
    results.append(bool(ok))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'   → {str(detail)[:300]}'))
    return bool(ok)


def req(method, path, token=None, body=None, prefer=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json', 'Accept': 'application/json'}
    if token:
        h['Authorization'] = 'Bearer ' + token
    if prefer:
        h['Prefer'] = prefer
    data = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else None
    r = urllib.request.Request(URL + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as res:
            t = res.read().decode('utf-8')
            return res.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode('utf-8')
        try:
            return e.code, json.loads(t)
        except Exception:
            return e.code, t


def rpc(token, fn, **args):
    return req('POST', f'/rest/v1/rpc/{fn}', token, args)


def msg(d):
    return d.get('message', '') if isinstance(d, dict) else str(d)


def ok_rpc(name, res):
    s, d = res
    check(name, s in (200, 204), f'{s} {d}')
    return d if s in (200, 204) else None


def err_rpc(name, res, needle):
    s, d = res
    return check(name, s >= 400 and needle in msg(d), f'{s} {d}')


def get(token, path):
    s, d = req('GET', '/rest/v1/' + path, token)
    return d if s == 200 else {'status': s, 'body': d}


def denied(s):
    return s in (401, 403)


def anon_user():
    s, d = req('POST', '/auth/v1/signup', body={})
    if s != 200 or not isinstance(d, dict) or not d.get('access_token'):
        sys.exit(f'익명 로그인 실패({s}): Supabase Authentication에서 Anonymous sign-ins가 켜져 있는지 확인하세요. {d}')
    return d['access_token'], d['user']['id']


# ---------------------------------------------------------------------------
# 0. v3 적용 여부
# ---------------------------------------------------------------------------
A, a_id = anon_user()
s, d = req('GET', '/rest/v1/exposure_types?select=code', A)
if s == 404 or (isinstance(d, dict) and d.get('code') in ('PGRST205', 'PGRST202', '42P01')):
    print('v3 미적용: supabase/before_v3.sql을 SQL Editor에서 먼저 실행하세요.', s, d)
    sys.exit(2)
B, b_id = anon_user()
C, c_id = anon_user()
X, x_id = anon_user()
check('익명 로그인: 사용자 4명 각각 다른 ID', len({a_id, b_id, c_id, x_id}) == 4)
check('exposure_types 시드 6종(로그인 사용자 조회)', s == 200 and isinstance(d, list) and
      sorted(r['code'] for r in d) == sorted(['name_phone', 'email', 'password', 'id_card', 'financial', 'account_id']), f'{s} {d}')

# ---------------------------------------------------------------------------
# 1. 비로그인(키만) 차단
# ---------------------------------------------------------------------------
V3_TABLES = ['organizations', 'org_invites', 'profiles', 'memberships', 'incidents', 'incident_events',
             'exposure_types', 'incident_exposures', 'response_tasks', 'audit_events', 'org_join_attempts']
for t in V3_TABLES:
    s, d = req('GET', f'/rest/v1/{t}?select=*&limit=1')
    check(f'비로그인: {t} 읽기 거부', denied(s) or (s == 200 and d == []), f'{s} {d}')
z = str(uuid.uuid4())
for fn, body in [('before_create_org', {'p_org_name': 'x', 'p_display_name': 'x'}),
                 ('before_join_org', {'p_code': 'AAAAAAAA', 'p_display_name': 'x'}),
                 ('before_rotate_invite', {'p_org_id': z, 'p_role': 'employee'}),
                 ('before_remove_member', {'p_org_id': z, 'p_user_id': z}),
                 ('before_set_display_name', {'p_display_name': 'x'}),
                 ('before_report_incident', {'p_org_id': z, 'p_client_request_id': z, 'p_kind': 'other', 'p_title': 'x',
                                             'p_summary': '', 'p_intent': 'unsure', 'p_level': 'unknown'}),
                 ('before_acknowledge', {'p_incident_id': z, 'p_expected_version': 1}),
                 ('before_send_plan', {'p_incident_id': z, 'p_expected_version': 1, 'p_tasks': []}),
                 ('before_report_task', {'p_task_id': z, 'p_expected_version': 1, 'p_done': True}),
                 ('before_verify_task', {'p_task_id': z, 'p_expected_version': 1, 'p_result': 'verified'}),
                 ('before_set_exposures', {'p_incident_id': z, 'p_expected_version': 1, 'p_codes': [], 'p_certainty': 'suspected'}),
                 ('before_add_note', {'p_incident_id': z, 'p_body': 'x'}),
                 ('before_close_incident', {'p_incident_id': z, 'p_expected_version': 1}),
                 ('before_is_admin', {'p_org_id': z})]:
    s, d = req('POST', f'/rest/v1/rpc/{fn}', None, body)
    check(f'비로그인: {fn} 실행 거부', denied(s), f'{s} {d}')

# ---------------------------------------------------------------------------
# 2. 조직·초대 코드·역할
# ---------------------------------------------------------------------------
o1 = ok_rpc('adminA: 조직1 생성', rpc(A, 'before_create_org', p_org_name=f'{TAG} 하루마켓 훈련', p_display_name='관리자A'))
o2 = ok_rpc('adminX: 조직2 생성', rpc(X, 'before_create_org', p_org_name=f'{TAG} 다른 회사', p_display_name='관리자X'))
if not (o1 and o2):
    sys.exit('조직 생성 실패 — 이후 시나리오를 진행할 수 없습니다.')
ORG1, EMP1, ADM1, ORG2 = o1['org_id'], o1['employee_code'], o1['admin_code'], o2['org_id']
CODE_RE = re.compile(r'^[A-HJ-NP-Z2-9]{8}$')
check('초대 코드 8자·헷갈리는 글자 없음·직원≠관리자', bool(CODE_RE.match(EMP1)) and bool(CODE_RE.match(ADM1)) and EMP1 != ADM1, o1)
j = ok_rpc('employeeB: 직원 코드(소문자·하이픈)로 참여', rpc(B, 'before_join_org', p_code=EMP1[:4].lower() + '-' + EMP1[4:].lower(), p_display_name='직원B'))
check('B role=employee', isinstance(j, dict) and j.get('role') == 'employee', j)
j = ok_rpc('employeeC: 직원 코드로 참여', rpc(C, 'before_join_org', p_code=EMP1, p_display_name='직원C'))
check('C role=employee', isinstance(j, dict) and j.get('role') == 'employee', j)
s, d = rpc(B, 'before_join_org', p_code=ADM1, p_display_name='직원B', p_role='security_admin')
check('role 인자를 보낼 방법이 없다(p_role 추가 시 함수 없음)', s >= 400, f'{s} {d}')
j = ok_rpc('employeeB가 관리자 코드로 재참여 시도', rpc(B, 'before_join_org', p_code=ADM1, p_display_name='직원B'))
check('이미 구성원이면 역할 유지(승격 없음)', isinstance(j, dict) and j.get('role') == 'employee', j)
s, d = req('PATCH', f'/rest/v1/memberships?user_id=eq.{b_id}', B, {'role': 'security_admin'}, 'return=representation')
check('B: memberships 직접 수정으로 역할 올리기 거부', denied(s) or (s == 200 and not d), f'{s} {d}')
s, d = req('POST', '/rest/v1/memberships', X, {'org_id': ORG1, 'user_id': x_id, 'role': 'security_admin'})
check('X: 조직1 memberships 직접 INSERT 거부', denied(s), f'{s} {d}')
s, d = rpc(X, 'before_join_org', p_code='ZZZZZZZ9' if EMP1 != 'ZZZZZZZ9' else 'ZZZZZZZ8', p_display_name='외부X')
check('틀린 코드는 빈 결과(null)', s == 200 and d is None, f'{s} {d}')

# 직접 쓰기 차단
for t, body in [('organizations', {'name': 'x'}), ('org_invites', {'org_id': ORG1, 'role': 'employee', 'code': 'AAAAAAAA'}),
                ('profiles', {'user_id': a_id, 'display_name': 'x'}), ('incidents', {'org_id': ORG1}),
                ('incident_events', {'org_id': ORG1}), ('exposure_types', {'code': 'zz', 'label': 'x'}),
                ('incident_exposures', {'org_id': ORG1}), ('response_tasks', {'org_id': ORG1}),
                ('audit_events', {'action': 'x'}), ('org_join_attempts', {'user_id': a_id})]:
    s, d = req('POST', f'/rest/v1/{t}', A, body)
    check(f'adminA: {t} 직접 INSERT 거부', denied(s), f'{s} {d}')
    k, val = next(iter(body.items()))
    s, d = req('PATCH', f'/rest/v1/{t}?{k}=eq.{val}', A, {k: val}, 'return=representation')
    check(f'adminA: {t} 직접 UPDATE 거부', denied(s) or (s == 200 and not d), f'{s} {d}')
    s, d = req('DELETE', f'/rest/v1/{t}?{k}=eq.{val}', A, prefer='return=representation')
    check(f'adminA: {t} 직접 DELETE 거부', denied(s) or (s == 200 and not d), f'{s} {d}')

# ---------------------------------------------------------------------------
# 3. 사건 보고(멱등·검증·마스킹)
# ---------------------------------------------------------------------------
REQ1 = str(uuid.uuid4())
rep = {'p_org_id': ORG1, 'p_client_request_id': REQ1, 'p_kind': 'login_approval', 'p_title': f'{TAG} 새벽 로그인 승인 요청',
       'p_summary': '연락처 010-1234-5678, 메일 minji@example.com', 'p_intent': 'not_initiated', 'p_level': 'mismatch',
       'p_request': {'service': '사내 메일', 'time': '02:14', 'repeatCount': 3}, 'p_analysis': {'engine_version': 'before-rules-1'},
       'p_exposures': ['password', 'email']}
I1 = ok_rpc('employeeB: 사건 보고', rpc(B, 'before_report_incident', **rep))
if not isinstance(I1, dict):
    sys.exit('사건 보고 실패 — 이후 시나리오를 진행할 수 없습니다.')
check('보고 직후 status=reported, version=1', I1.get('status') == 'reported' and I1.get('version') == 1, I1)
check('서버 마스킹(전화·이메일 → ●●●)', '010-1234' not in I1['summary'] and '@' not in I1['summary'], I1['summary'])
d2 = ok_rpc('같은 client_request_id 재전송', rpc(B, 'before_report_incident', **{**rep, 'p_title': f'{TAG} 다른 제목'}))
check('멱등: 같은 사건 id 반환', isinstance(d2, dict) and d2.get('id') == I1['id'], d2)
check('멱등: B가 보는 사건 1건', len(get(B, 'incidents?select=id')) == 1)
err_rpc('request 4KB 초과 거부', rpc(B, 'before_report_incident', **{**rep, 'p_client_request_id': str(uuid.uuid4()),
        'p_request': {'text': 'a' * 5000}}), 'invalid_input: request')
err_rpc('analysis 8KB 초과 거부', rpc(B, 'before_report_incident', **{**rep, 'p_client_request_id': str(uuid.uuid4()),
        'p_analysis': {'x': 'b' * 9000}}), 'invalid_input: analysis')
err_rpc('모르는 kind 거부', rpc(B, 'before_report_incident', **{**rep, 'p_client_request_id': str(uuid.uuid4()), 'p_kind': 'hack'}),
        'invalid_input: kind')
err_rpc('adminX: 조직1에 보고 불가', rpc(X, 'before_report_incident', **{**rep, 'p_client_request_id': str(uuid.uuid4())}), 'forbidden')
I2 = ok_rpc('employeeC: 사건 보고', rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=str(uuid.uuid4()),
            p_kind='mfa_code', p_title=f'{TAG} 인증번호 요구 전화', p_summary='', p_intent='not_initiated', p_level='mismatch'))
I3 = ok_rpc('adminX: 조직2 사건 보고', rpc(X, 'before_report_incident', p_org_id=ORG2, p_client_request_id=str(uuid.uuid4()),
            p_kind='consent', p_title=f'{TAG} 조직2 사건', p_summary='', p_intent='initiated', p_level='caution', p_exposures=['email']))
if isinstance(I3, dict):
    ok_rpc('adminX: 조직2 계획 전송', rpc(X, 'before_send_plan', p_incident_id=I3['id'], p_expected_version=1,
           p_tasks=[{'title': '조직2 과제', 'owner_role': 'employee'}], p_message='조직2'))

# ---------------------------------------------------------------------------
# 4. 조회 범위·격리
# ---------------------------------------------------------------------------
ids = lambda tok, path: sorted(r['id'] for r in get(tok, path)) if isinstance(get(tok, path), list) else get(tok, path)
check('employeeB: 자기 사건만', ids(B, 'incidents?select=id') == [I1['id']], ids(B, 'incidents?select=id'))
check('employeeC: B 사건 안 보임(자기 것만)', isinstance(I2, dict) and ids(C, 'incidents?select=id') == [I2['id']], ids(C, 'incidents?select=id'))
check('adminA: 조직1 사건 2건', isinstance(I2, dict) and ids(A, 'incidents?select=id') == sorted([I1['id'], I2['id']]))
for who, wname, other, oname in [(A, 'adminA', ORG2, '조직2'), (X, 'adminX', ORG1, '조직1')]:
    for t in ['incidents', 'incident_events', 'incident_exposures', 'response_tasks', 'org_invites', 'audit_events', 'memberships']:
        d = get(who, f'{t}?org_id=eq.{other}&select=org_id')
        check(f'격리: {wname}는 {oname}의 {t} 0건', d == [], d)
    d = get(who, f'organizations?id=eq.{other}&select=id')
    check(f'격리: {wname}는 {oname} 조직 행 0건', d == [], d)
check('격리: adminA는 adminX 프로필 못 봄', get(A, f'profiles?user_id=eq.{x_id}&select=user_id') == [])
check('격리: adminX는 조직1 프로필 못 봄', get(X, f'profiles?user_id=in.({a_id},{b_id},{c_id})&select=user_id') == [])
check('employeeB: 초대 코드 0건', get(B, 'org_invites?select=code') == [])
check('employeeB: 감사 기록 0건', get(B, 'audit_events?select=id') == [])
check('adminA: 초대 코드 2건', len(get(A, 'org_invites?select=code')) == 2)
d = get(B, 'memberships?select=user_id,role')
check('employeeB의 memberships: 본인 + 보안 담당자만', isinstance(d, list) and sorted(r['user_id'] for r in d) == sorted([a_id, b_id]), d)
d = get(B, 'profiles?select=user_id')
check('employeeB의 profiles: 본인 + 보안 담당자(직원C 안 보임)', isinstance(d, list) and sorted(r['user_id'] for r in d) == sorted([a_id, b_id]), d)
d = get(A, 'memberships?select=user_id,role,profiles(display_name)&order=joined_at')
check('adminA: memberships + 이름(profiles 임베드) 3명', isinstance(d, list) and len(d) == 3 and all(r.get('profiles') for r in d), d)
check('org_join_attempts는 로그인 사용자도 못 읽음', not isinstance(get(B, 'org_join_attempts?select=*'), list)
      or get(B, 'org_join_attempts?select=*') == [])

# ---------------------------------------------------------------------------
# 5. 전이 규칙 + 전체 흐름
# ---------------------------------------------------------------------------
err_rpc('employeeB: acknowledge 불가', rpc(B, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1), 'forbidden')
err_rpc('adminX: 조직1 사건 acknowledge 불가', rpc(X, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1), 'forbidden')
ack = ok_rpc('adminA: 확인', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1))
check('acknowledged, version 2, 담당자 A', isinstance(ack, dict) and ack.get('status') == 'acknowledged' and ack.get('version') == 2
      and ack.get('assigned_to') == a_id, ack)
err_rpc('다시 확인 → invalid_transition', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=2), 'invalid_transition')
err_rpc('오래된 버전 → stale_version', rpc(A, 'before_acknowledge', p_incident_id=I1['id'], p_expected_version=1), 'stale_version')
T_EMP1 = {'rule_id': 'deny_and_report', 'title': '로그인 승인 거부하기', 'where_label': '메일 보안 설정',
          'where_url': 'https://mail.example.com/security', 'owner_role': 'employee'}
T_EMP2 = {'title': '비밀번호 바꾸기', 'owner_role': 'employee'}
T_ADM = {'title': '세션 강제 종료', 'owner_role': 'security_admin'}
plan = lambda tasks, v=2, who=A: rpc(who, 'before_send_plan', p_incident_id=I1['id'], p_expected_version=v, p_tasks=tasks, p_message='지금 해 주세요')
err_rpc('http:// URL 거부', plan([{**T_EMP1, 'where_url': 'http://mail.example.com'}]), 'invalid_input: tasks.where_url')
err_rpc('javascript: URL 거부', plan([{**T_EMP1, 'where_url': 'javascript:alert(1)'}]), 'invalid_input: tasks.where_url')
err_rpc('https://user@host 트릭 거부', plan([{**T_EMP1, 'where_url': 'https://real.com@evil.com/'}]), 'invalid_input: tasks.where_url')
err_rpc('owner_role 임의 값 거부', plan([{'title': 'x', 'owner_role': 'admin'}]), 'invalid_input: tasks.owner_role')
err_rpc('employeeB: 계획 보내기 불가', plan([T_EMP2], who=B), 'forbidden')
P = ok_rpc('adminA: 계획 전송(직원 2 + 담당자 1)', plan([T_EMP1, T_EMP2, T_ADM]))
check('action_assigned, version 3', isinstance(P, dict) and P.get('status') == 'action_assigned' and P.get('version') == 3, P)
tasks = get(B, f'response_tasks?incident_id=eq.{I1["id"]}&select=id,title,owner_role,status,version&order=sort')
check('B가 과제 3개를 본다', isinstance(tasks, list) and len(tasks) == 3, tasks)
check('C는 B 사건 과제를 못 본다', get(C, f'response_tasks?incident_id=eq.{I1["id"]}&select=id') == [])
t1, t2, t3 = tasks if isinstance(tasks, list) and len(tasks) == 3 else ({'id': z}, {'id': z}, {'id': z})
err_rpc('B: 보안 담당자 과제 보고 불가', rpc(B, 'before_report_task', p_task_id=t3['id'], p_expected_version=1, p_done=True), 'forbidden')
err_rpc('C: 남의 사건 과제 보고 불가', rpc(C, 'before_report_task', p_task_id=t1['id'], p_expected_version=1, p_done=True), 'forbidden')
err_rpc('과제 stale_version', rpc(B, 'before_report_task', p_task_id=t1['id'], p_expected_version=9, p_done=True), 'stale_version')
ok_rpc('B: 과제1 했어요', rpc(B, 'before_report_task', p_task_id=t1['id'], p_expected_version=1, p_done=True, p_note='거부함'))
err_rpc('B: 과제 검증 불가', rpc(B, 'before_verify_task', p_task_id=t1['id'], p_expected_version=2, p_result='verified'), 'forbidden')
err_rpc('todo 직원 과제 바로 verified 불가', rpc(A, 'before_verify_task', p_task_id=t2['id'], p_expected_version=1, p_result='verified'), 'invalid_transition')
ok_rpc('B: 과제2 했어요', rpc(B, 'before_report_task', p_task_id=t2['id'], p_expected_version=1, p_done=True))
d = get(B, f'incidents?id=eq.{I1["id"]}&select=status,version')
check('직원 과제 완료 → employee_reported(version 5)', d == [{'status': 'employee_reported', 'version': 5}], d)
err_rpc('담당자 과제 todo면 종결 불가', rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=5), 'invalid_transition')
ok_rpc('A: 과제1 검증', rpc(A, 'before_verify_task', p_task_id=t1['id'], p_expected_version=2, p_result='verified'))
ok_rpc('A: 과제2 검증', rpc(A, 'before_verify_task', p_task_id=t2['id'], p_expected_version=2, p_result='verified'))
ok_rpc('A: 담당자 과제 검증', rpc(A, 'before_verify_task', p_task_id=t3['id'], p_expected_version=1, p_result='verified'))
err_rpc('verified 과제는 직원이 되돌릴 수 없음', rpc(B, 'before_report_task', p_task_id=t1['id'], p_expected_version=3, p_done=False), 'invalid_transition')
v = (get(A, f'incidents?id=eq.{I1["id"]}&select=version') or [{'version': 0}])[0]['version']
err_rpc('B: confirmed 지정 불가', rpc(B, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=v, p_codes=['password'], p_certainty='confirmed'), 'forbidden')
ok_rpc('A: password confirmed', rpc(A, 'before_set_exposures', p_incident_id=I1['id'], p_expected_version=v, p_codes=['password'], p_certainty='confirmed'))
ok_rpc('B: 메모', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='조치 완료했습니다'))
err_rpc('C: 남의 사건 메모 불가', rpc(C, 'before_add_note', p_incident_id=I1['id'], p_body='끼어들기'), 'forbidden')
cl = ok_rpc('A: 종결', rpc(A, 'before_close_incident', p_incident_id=I1['id'], p_expected_version=v + 1, p_summary='확인 완료'))
check('종결: verified + 시각 4종 기록', isinstance(cl, dict) and cl.get('status') == 'verified'
      and all(cl.get(k) for k in ('acknowledged_at', 'plan_sent_at', 'employee_reported_at', 'verified_at')), cl)
err_rpc('종결 후 계획 → invalid_transition', plan([T_EMP2], v=v + 2), 'invalid_transition')
ev = get(B, f'incident_events?incident_id=eq.{I1["id"]}&select=type&order=id')
check('타임라인 이벤트(보고자 조회)', isinstance(ev, list) and [e['type'] for e in ev] ==
      ['reported', 'acknowledged', 'plan_sent', 'task_reported', 'task_reported', 'task_verified', 'task_verified', 'task_verified',
       'exposure_updated', 'note', 'verified'], ev)
au = get(A, f'audit_events?target_id=eq.{I1["id"]}&select=action&order=id')
check('감사 기록(사건) 기록됨', isinstance(au, list) and [r['action'] for r in au][:3] == ['incident.reported', 'incident.acknowledged', 'incident.plan_sent']
      and au[-1]['action'] == 'incident.closed', au)

# 감사 기록 불변
s, d = req('PATCH', f'/rest/v1/audit_events?org_id=eq.{ORG1}', A, {'action': 'tampered'}, 'return=representation')
check('adminA: audit_events 수정 거부', denied(s) or (s == 200 and not d), f'{s} {d}')
s, d = req('DELETE', f'/rest/v1/audit_events?org_id=eq.{ORG1}', A, prefer='return=representation')
check('adminA: audit_events 삭제 거부', denied(s) or (s == 200 and not d), f'{s} {d}')

# ---------------------------------------------------------------------------
# 6. 관리자 RPC·구성원 관리
# ---------------------------------------------------------------------------
err_rpc('employeeB: 초대 코드 재발급 불가', rpc(B, 'before_rotate_invite', p_org_id=ORG1, p_role='employee'), 'forbidden')
err_rpc('employeeB: 구성원 내보내기 불가', rpc(B, 'before_remove_member', p_org_id=ORG1, p_user_id=c_id), 'forbidden')
err_rpc('adminA: 다른 조직 재발급 불가', rpc(A, 'before_rotate_invite', p_org_id=ORG2, p_role='employee'), 'forbidden')
err_rpc('adminX: 유일한 보안 담당자 자기 자신 내보내기 불가', rpc(X, 'before_remove_member', p_org_id=ORG2, p_user_id=x_id), 'invalid_transition')
s, d = rpc(A, 'before_rotate_invite', p_org_id=ORG1, p_role='employee')
check('adminA: 직원 코드 재발급(새 코드)', s == 200 and isinstance(d, str) and CODE_RE.match(d) and d != EMP1, f'{s} {d}')
before_b = len(get(B, 'incidents?select=id'))
ok_rpc('adminA: employeeB 내보내기', rpc(A, 'before_remove_member', p_org_id=ORG1, p_user_id=b_id))
for t in ['incidents', 'response_tasks', 'incident_events', 'incident_exposures', 'organizations', 'memberships']:
    d = get(B, f'{t}?select=org_id' if t != 'organizations' else 'organizations?select=id')
    check(f'내보낸 B는 즉시 {t} 0건(이전 사건 {before_b}건)', d == [], d)
err_rpc('내보낸 B: 메모 불가', rpc(B, 'before_add_note', p_incident_id=I1['id'], p_body='?'), 'forbidden')
err_rpc('내보낸 B: 새 보고 불가', rpc(B, 'before_report_incident', **{**rep, 'p_client_request_id': str(uuid.uuid4())}), 'forbidden')

# ---------------------------------------------------------------------------
# 7. 속도 제한
# ---------------------------------------------------------------------------
if SKIP_LIMITS:
    print('(--skip-limits: 사건 보고 20건/시간·조직 5개/일 제한 확인 건너뜀)')
else:
    okc = 0
    last = None
    for i in range(19):  # C는 앞에서 1건 보고 → 19건 더 = 20건
        last = str(uuid.uuid4())
        s, d = rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=last, p_kind='message',
                   p_title=f'{TAG} 한도 확인 {i}', p_summary='', p_intent='unsure', p_level='unknown')
        okc += s == 200
    check('employeeC: 1시간 20건까지 보고', okc == 19, okc)
    err_rpc('21번째 보고 → too many attempts', rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=str(uuid.uuid4()),
            p_kind='message', p_title=f'{TAG} 21번째', p_summary='', p_intent='unsure', p_level='unknown'), 'too many attempts')
    s, d = rpc(C, 'before_report_incident', p_org_id=ORG1, p_client_request_id=last, p_kind='message', p_title='재전송',
               p_summary='', p_intent='unsure', p_level='unknown')
    check('제한 뒤에도 같은 요청 재전송은 기존 행 반환', s == 200 and isinstance(d, dict) and d.get('title') == f'{TAG} 한도 확인 18', f'{s} {d}')
    made = [rpc(X, 'before_create_org', p_org_name=f'{TAG} 조직 한도 {i}', p_display_name='관리자X') for i in range(4)]
    check('adminX: 하루 5개까지 조직 생성(조직2 + 4개)', all(s == 200 for s, _ in made), made)
    err_rpc('6번째 조직 생성 → too many attempts', rpc(X, 'before_create_org', p_org_name=f'{TAG} 조직 한도 5', p_display_name='관리자X'),
            'too many attempts')

# 초대 코드 추측 제한(C는 이미 조직1 구성원이므로 영향 없음)
res = [rpc(C, 'before_join_org', p_code=f'WRNG{i:04d}', p_display_name='직원C') for i in range(10)]
check('틀린 코드 10번은 모두 빈 결과', all(s == 200 and d is None for s, d in res), res[-1])
err_rpc('11번째 시도는 맞는 코드여도 too many attempts', rpc(C, 'before_join_org', p_code=ADM1, p_display_name='직원C'), 'too many attempts')
d = get(C, f'memberships?user_id=eq.{c_id}&select=role')
check('차단 뒤에도 C의 역할은 employee 그대로', d == [{'role': 'employee'}], d)

print(f'\n{sum(results)} / {len(results)} 통과 (실제 Supabase: {URL.split("//")[1].split(".")[0][:6]}…)')
sys.exit(0 if all(results) else 1)
