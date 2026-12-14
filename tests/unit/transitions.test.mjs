// BEFORE 상태 전이(순수 함수) 단위 테스트 — supabase/before_v3.sql 규칙과 같아야 한다
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from '../../shared/transitions.js';

const ADMIN = { uid: 'a1', role: 'security_admin' };
const EMP = { uid: 'e1', role: 'employee' };
const OTHER_EMP = { uid: 'e2', role: 'employee' };
const OUTSIDER = { uid: 'x1', role: null };
const inc = (patch = {}) => ({ id: 'i1', org_id: 'o1', reporter_id: 'e1', status: 'reported', version: 3, assigned_to: null, ...patch });
const task = (patch = {}) => ({ id: 't1', incident_id: 'i1', owner_role: 'employee', status: 'todo', version: 1, ...patch });
const validTask = (patch = {}) => ({ title: '비밀번호 바꾸기', why: '이유', how: '방법', where_label: '공식 앱', where_url: 'https://example.com/a', source_label: '', source_url: null, owner_role: 'employee', rule_id: 'change_password', ...patch });
const code = r => (r.ok ? 'ok' : r.code);

describe('SQL과 같은 값 목록(드리프트 방지)', () => {
  test('상태·과제 상태·이벤트·유형·노출 코드·초대 알파벳이 before_v3.sql과 같음', async () => {
    const sql = await readFile(new URL('../../supabase/before_v3.sql', import.meta.url), 'utf8');
    const listAfter = re => { const m = sql.match(re); assert.ok(m, String(re)); return m[1].split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean); };
    assert.deepEqual(listAfter(/status\s+text not null default 'reported'\s*\n?\s*check \(status in \(([^)]*)\)\)/), T.INCIDENT_STATUSES);
    assert.deepEqual(listAfter(/status\s+text not null default 'todo' check \(status in \(([^)]*)\)\)/), T.TASK_STATUSES);
    assert.deepEqual(listAfter(/type\s+text not null check \(type in \(([^)]*)\)\)/s).map(s => s.replace(/\s+/g, '')), Object.keys(T.EVENT_TYPES));
    const seeded = [...sql.matchAll(/\('([a-z_]+)',\s+'[^']+',\s+'[^']*',\s+\d+\)/g)].map(m => m[1]);
    assert.deepEqual(seeded, T.EXPOSURE_CODES);
    assert.ok(sql.includes(`'${T.INVITE_ALPHABET}'`), '초대 코드 알파벳');
    assert.ok(sql.includes("role in ('employee','security_admin')"));
  });
});

describe('사건: 확인(acknowledge)', () => {
  test('보안 담당자만, reported에서만, 버전이 맞을 때만', () => {
    assert.equal(code(T.checkAcknowledge(ADMIN, inc(), 3)), 'ok');
    assert.equal(T.checkAcknowledge(ADMIN, inc(), 3).status, 'acknowledged');
    assert.equal(code(T.checkAcknowledge(EMP, inc(), 3)), 'forbidden');
    assert.equal(code(T.checkAcknowledge(null, inc(), 3)), 'auth');
    assert.equal(code(T.checkAcknowledge(ADMIN, null, 3)), 'forbidden', '대상이 없어도 forbidden');
    assert.equal(code(T.checkAcknowledge(ADMIN, inc(), 2)), 'stale_version');
    assert.equal(code(T.checkAcknowledge(ADMIN, inc(), null)), 'invalid_input');
    assert.equal(code(T.checkAcknowledge(ADMIN, inc({ status: 'acknowledged' }), 3)), 'invalid_transition');
  });
  test('검사 순서: 권한 → 입력 → 버전 → 전이 (서버와 같음)', () => {
    assert.equal(code(T.checkAcknowledge(EMP, inc({ status: 'verified' }), 1)), 'forbidden');
    assert.equal(code(T.checkAcknowledge(ADMIN, inc({ status: 'verified' }), 1)), 'stale_version');
  });
});

describe('사건: 계획 보내기(send_plan)', () => {
  test('reported·acknowledged·action_assigned·employee_reported → action_assigned', () => {
    for (const st of ['reported', 'acknowledged', 'action_assigned', 'employee_reported']) {
      const r = T.checkSendPlan(ADMIN, inc({ status: st }), 3, [validTask()], '메시지');
      assert.equal(code(r), 'ok', st); assert.equal(r.status, 'action_assigned');
    }
    assert.equal(code(T.checkSendPlan(ADMIN, inc({ status: 'verified' }), 3, [validTask()])), 'invalid_transition');
    assert.equal(code(T.checkSendPlan(EMP, inc(), 3, [validTask()])), 'forbidden');
  });
  test('과제 검증: 개수·https·owner_role·길이·사건당 50개', () => {
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, Array.from({ length: 21 }, () => validTask()))), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ where_url: 'http://example.com' })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ source_url: 'javascript:alert(1)' })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ owner_role: 'boss' })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ title: '' })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ where_label: 'x'.repeat(81) })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask({ title: 7 })])), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask()], '', 50)), 'invalid_input');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [], '')), 'ok', '빈 계획(메시지만)도 허용');
    assert.equal(code(T.checkSendPlan(ADMIN, inc(), 3, [validTask()], 'x'.repeat(1001))), 'invalid_input');
  });
});

describe('과제: 직원 보고(report_task)', () => {
  const assigned = inc({ status: 'action_assigned' });
  test('보고자만, 직원 과제만', () => {
    assert.equal(code(T.checkReportTask(EMP, assigned, task(), true, 1, [task()])), 'ok');
    assert.equal(code(T.checkReportTask(OTHER_EMP, assigned, task(), true, 1)), 'forbidden');
    assert.equal(code(T.checkReportTask(ADMIN, assigned, task(), true, 1)), 'forbidden', '보안 담당자는 직원 과제를 대신 보고 못함');
    assert.equal(code(T.checkReportTask(EMP, assigned, task({ owner_role: 'security_admin' }), true, 1)), 'forbidden');
    assert.equal(code(T.checkReportTask({ uid: 'e1', role: null }, assigned, task(), true, 1)), 'forbidden', '내보낸 직원');
  });
  test('마지막 직원 과제를 하면 employee_reported, 되돌리면 action_assigned', () => {
    const tasks = [task({ id: 't1' }), task({ id: 't2', status: 'employee_done' }), task({ id: 't3', owner_role: 'security_admin' })];
    const r = T.checkReportTask(EMP, assigned, tasks[0], true, 1, tasks);
    assert.equal(r.taskStatus, 'employee_done'); assert.equal(r.status, 'employee_reported');
    const partial = T.checkReportTask(EMP, assigned, tasks[0], true, 1, [...tasks, task({ id: 't4' })]);
    assert.equal(partial.status, 'action_assigned', '남은 직원 과제가 있으면 그대로');
    const undo = T.checkReportTask(EMP, inc({ status: 'employee_reported' }), task({ status: 'employee_done' }), false, 1, tasks);
    assert.equal(undo.taskStatus, 'todo'); assert.equal(undo.status, 'action_assigned');
  });
  test('허용되지 않은 전이·버전', () => {
    assert.equal(code(T.checkReportTask(EMP, inc({ status: 'reported' }), task(), true, 1)), 'invalid_transition', '계획 전');
    assert.equal(code(T.checkReportTask(EMP, inc({ status: 'verified' }), task(), true, 1)), 'invalid_transition', '종결 후');
    assert.equal(code(T.checkReportTask(EMP, assigned, task({ status: 'verified' }), false, 1)), 'invalid_transition', 'verified는 못 바꿈');
    assert.equal(code(T.checkReportTask(EMP, assigned, task({ status: 'employee_done' }), true, 1)), 'invalid_transition');
    assert.equal(code(T.checkReportTask(EMP, assigned, task(), true, 0)), 'stale_version');
    assert.equal(code(T.checkReportTask(EMP, assigned, task(), 'yes', 1)), 'invalid_input');
  });
});

describe('과제: 검증(verify_task)', () => {
  const er = inc({ status: 'employee_reported' });
  test('verified / not_applicable / reopen', () => {
    assert.equal(T.checkVerifyTask(ADMIN, er, task({ status: 'employee_done' }), 'verified', 1).taskStatus, 'verified');
    assert.equal(T.checkVerifyTask(ADMIN, er, task({ owner_role: 'security_admin' }), 'verified', 1).taskStatus, 'verified');
    assert.equal(code(T.checkVerifyTask(ADMIN, er, task({ status: 'todo' }), 'verified', 1)), 'invalid_transition', '직원이 안 한 과제는 검증 못함');
    assert.equal(T.checkVerifyTask(ADMIN, er, task(), 'not_applicable', 1).taskStatus, 'not_applicable');
    const re = T.checkVerifyTask(ADMIN, er, task({ status: 'employee_done' }), 'reopen', 1);
    assert.equal(re.taskStatus, 'todo'); assert.equal(re.status, 'action_assigned'); assert.equal(re.event, 'task_reopened');
    assert.equal(code(T.checkVerifyTask(ADMIN, er, task({ status: 'verified' }), 'reopen', 1)), 'invalid_transition');
    assert.equal(code(T.checkVerifyTask(EMP, er, task({ status: 'employee_done' }), 'verified', 1)), 'forbidden');
    assert.equal(code(T.checkVerifyTask(ADMIN, inc({ status: 'verified' }), task({ status: 'employee_done' }), 'verified', 1)), 'invalid_transition');
    assert.equal(code(T.checkVerifyTask(ADMIN, er, task(), 'approve', 1)), 'invalid_input');
  });
});

describe('노출 정보(set_exposures) — 확실도 단계 안에서 교체', () => {
  const cur = [{ code: 'password', certainty: 'confirmed' }, { code: 'email', certainty: 'suspected' }];
  test('보고자: suspected 목록만 교체, confirmed는 못 건드림', () => {
    const r = T.checkSetExposures(EMP, inc(), ['name_phone', 'password'], 'suspected', 3, cur);
    assert.deepEqual(r.exposures, [{ code: 'name_phone', certainty: 'suspected' }, { code: 'password', certainty: 'confirmed' }]);
    assert.equal(code(T.checkSetExposures(EMP, inc(), ['password'], 'confirmed', 3, cur)), 'forbidden');
    assert.equal(code(T.checkSetExposures(EMP, inc({ status: 'verified' }), [], 'suspected', 3, cur)), 'invalid_transition');
    assert.equal(code(T.checkSetExposures(OTHER_EMP, inc(), [], 'suspected', 3, cur)), 'forbidden');
  });
  test('보안 담당자: suspected 목록의 confirmed를 낮추고, confirmed 목록은 교체(빠진 것은 suspected로)', () => {
    const down = T.checkSetExposures(ADMIN, inc(), ['password'], 'suspected', 3, cur);
    assert.deepEqual(down.exposures, [{ code: 'password', certainty: 'suspected' }]);
    const conf = T.checkSetExposures(ADMIN, inc(), ['email'], 'confirmed', 3, cur);
    assert.deepEqual(conf.exposures, [{ code: 'email', certainty: 'confirmed' }, { code: 'password', certainty: 'suspected' }]);
    assert.equal(code(T.checkSetExposures(ADMIN, inc({ status: 'verified' }), ['email'], 'confirmed', 3, cur)), 'ok', '종결 후에도 보안 담당자는 가능');
    assert.equal(code(T.checkSetExposures(ADMIN, inc(), ['ssn'], 'confirmed', 3, cur)), 'invalid_input');
    assert.equal(code(T.checkSetExposures(ADMIN, inc(), ['email'], 'maybe', 3, cur)), 'invalid_input');
    assert.equal(code(T.checkSetExposures(ADMIN, inc(), ['email'], 'confirmed', 1, cur)), 'stale_version');
  });
});

describe('종결·메모·구성원·보고 입력', () => {
  test('종결: 모든 과제가 verified/not_applicable일 때만(과제 0개 허용)', () => {
    assert.equal(code(T.checkCloseIncident(ADMIN, inc({ status: 'employee_reported' }), [task({ status: 'verified' }), task({ status: 'not_applicable' })], 3)), 'ok');
    assert.equal(code(T.checkCloseIncident(ADMIN, inc(), [], 3)), 'ok', 'reported에서 과제 없이 종결');
    assert.equal(code(T.checkCloseIncident(ADMIN, inc({ status: 'action_assigned' }), [task({ status: 'employee_done' })], 3)), 'invalid_transition');
    assert.equal(code(T.checkCloseIncident(ADMIN, inc({ status: 'verified' }), [], 3)), 'invalid_transition');
    assert.equal(code(T.checkCloseIncident(EMP, inc(), [], 3)), 'forbidden');
  });
  test('메모: 보고자 또는 보안 담당자, 1~500자', () => {
    assert.equal(code(T.checkAddNote(EMP, inc(), '했어요')), 'ok');
    assert.equal(code(T.checkAddNote(ADMIN, inc(), '확인')), 'ok');
    assert.equal(code(T.checkAddNote(OTHER_EMP, inc(), '남의 사건')), 'forbidden');
    assert.equal(code(T.checkAddNote(EMP, inc(), '   ')), 'invalid_input');
    assert.equal(code(T.checkAddNote(EMP, inc(), 'x'.repeat(501))), 'invalid_input');
    assert.equal(code(T.checkAddNote(EMP, inc(), '줄\n바꿈 허용')), 'ok');
  });
  test('구성원 내보내기: 마지막 보안 담당자 불가, 구성원이 아니면 invalid_input', () => {
    const ms = [{ user_id: 'a1', role: 'security_admin' }, { user_id: 'e1', role: 'employee' }];
    assert.equal(code(T.checkRemoveMember(ADMIN, ms, 'e1')), 'ok');
    assert.equal(code(T.checkRemoveMember(ADMIN, ms, 'a1')), 'invalid_transition');
    assert.equal(code(T.checkRemoveMember(ADMIN, [...ms, { user_id: 'a2', role: 'security_admin' }], 'a1')), 'ok');
    assert.equal(code(T.checkRemoveMember(ADMIN, ms, 'zz')), 'invalid_input');
    assert.equal(code(T.checkRemoveMember(EMP, ms, 'a1')), 'forbidden');
    assert.equal(code(T.checkRotateInvite(ADMIN, 'employee')), 'ok');
    assert.equal(code(T.checkRotateInvite(EMP, 'employee')), 'forbidden');
    assert.equal(code(T.checkRotateInvite(ADMIN, 'owner')), 'invalid_input');
  });
  test('보고 입력: 유형·의도·수준·제목·크기·노출 코드', () => {
    const ok = { client_request_id: 'c1', kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', title: '로그인 승인 요청', summary: '', request: {}, analysis: {}, exposures: ['password'] };
    assert.equal(code(T.checkReportInput(ok)), 'ok');
    for (const bad of [{ kind: 'sms' }, { intent: 'maybe' }, { level: 'safe' }, { title: '' }, { exposures: ['ssn'] }, { request: [] }, { analysis: { x: 'ㄱ'.repeat(3000) } }, { client_request_id: '' }, { title: '제목\u0007' }]) {
      assert.equal(code(T.checkReportInput({ ...ok, ...bad })), 'invalid_input', JSON.stringify(bad).slice(0, 40));
    }
  });
});

describe('화면용 버튼 상태(incidentActions·taskActions)', () => {
  test('직원과 보안 담당자가 볼 수 있는 버튼이 다름', () => {
    const i = inc({ status: 'reported' });
    assert.deepEqual(T.incidentActions(ADMIN, i, []), { acknowledge: true, sendPlan: true, close: true, addNote: true, setSuspected: true, setConfirmed: true });
    assert.deepEqual(T.incidentActions(EMP, i, []), { acknowledge: false, sendPlan: false, close: false, addNote: true, setSuspected: true, setConfirmed: false });
    assert.deepEqual(T.incidentActions(OUTSIDER, i, []).addNote, false);
    const a = inc({ status: 'action_assigned' });
    assert.deepEqual(T.taskActions(EMP, a, task()), { markDone: true, undoDone: false, verify: false, notApplicable: false, reopen: false });
    assert.deepEqual(T.taskActions(ADMIN, a, task({ status: 'employee_done' })), { markDone: false, undoDone: false, verify: true, notApplicable: true, reopen: true });
  });
  test('employeeTasksSettled·allTasksFinal·pipelineTimes', () => {
    assert.equal(T.employeeTasksSettled([task({ status: 'employee_done' }), task({ owner_role: 'security_admin' })]), true);
    assert.equal(T.allTasksFinal([task({ status: 'employee_done' })]), false);
    assert.deepEqual(Object.keys(T.pipelineTimes(inc({ created_at: 'x' }))), T.INCIDENT_STATUSES);
  });
});
