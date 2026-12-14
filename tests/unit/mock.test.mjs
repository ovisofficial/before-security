// BEFORE Mock 백엔드 단위 테스트 — 같은 API·같은 전이 규칙·같은 오류(서버 흉내)
// 두 "탭"(보안 담당자·직원)은 같은 저장소와 메모리 BroadcastChannel을 공유한다.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createBackend } from '../../shared/data.js';
import { uidFromName } from '../../shared/mock.js';
import { memoryStorage } from '../../shared/outbox.js';
import * as E from '../../shared/engine.js';

/** 같은 저장소·버스를 쓰는 사용자(탭) 만들기 */
function world() {
  const storage = memoryStorage();
  const chans = new Set();
  const channel = () => {
    const ch = { onmessage: null, postMessage(m) { for (const c of chans) if (c !== ch && c.onmessage) { const data = structuredClone(m); queueMicrotask(() => c.onmessage({ data })); } }, close() { chans.delete(ch); } };
    chans.add(ch); return ch;
  };
  let online = true;
  const made = [];
  const user = name => {
    const be = createBackend({ mode: 'mock', storage, session: memoryStorage(), as: name, channel, window: {}, online: () => online });
    made.push(be); return be;
  };
  return { user, setOnline: v => { online = v; }, storage, destroy: () => made.forEach(b => b.destroy()) };
}
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };
const scenario = E.scenarioById('login-0214');
const reportPayload = (orgId, extra = {}) => {
  const a = E.analyzeRequest(scenario);
  return { org_id: orgId, kind: scenario.kind, intent: scenario.intent, level: a.level, title: `로그인 승인 요청 · ${scenario.request.service}`, summary: a.meaning, request: scenario.request, analysis: a, exposures: ['password'], ...extra };
};

describe('Mock: 전체 흐름(보고 → 확인 → 계획 → 조치 보고 → 검증 → 종결)', () => {
  let W; beforeEach(() => { W = world(); }); afterEach(() => W.destroy());

  test('두 사용자, 실시간 전달, 이벤트 순서, 반환 모양', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    assert.equal((await admin.ready()).uid, uidFromName('admin'));
    const org = await admin.createOrg('하루마켓 보안팀 (훈련)', '보안팀 지은');
    assert.match(org.employee_code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.match(org.admin_code, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.notEqual(org.employee_code, org.admin_code);

    const seen = [];
    const unsub = admin.subscribe(org.org_id, {
      incident: p => seen.push(`incident:${p.type}`), event: p => seen.push(`event:${p.new.type}`),
      task: p => seen.push(`task:${p.type}`), exposure: p => seen.push(`exposure:${p.type}`), membership: p => seen.push(`membership:${p.type}`),
    });

    assert.equal(await minji.joinOrg('ZZZZ-ZZZZ', '민지'), null, '틀린 코드는 null');
    const j = await minji.joinOrg(org.employee_code.toLowerCase().replace(/(.{4})/, '$1 '), '민지');
    assert.deepEqual(j, { org_id: org.org_id, name: '하루마켓 보안팀 (훈련)', role: 'employee' });
    const ms = await minji.myMemberships();
    assert.equal(ms.length, 1); assert.equal(ms[0].role, 'employee'); assert.equal(ms[0].name, '하루마켓 보안팀 (훈련)'); assert.equal(ms[0].display_name, '민지');

    const r = await minji.reportIncident(reportPayload(org.org_id));
    assert.equal(r.state, 'sent'); assert.equal(r.pending, false);
    const inc = r.incident;
    assert.equal(inc.status, 'reported'); assert.equal(inc.version, 1); assert.equal(inc.reporter_id, uidFromName('minji'));
    for (const k of ['id', 'org_id', 'client_request_id', 'kind', 'title', 'summary', 'intent', 'request', 'analysis', 'level', 'created_at', 'updated_at', 'acknowledged_at', 'plan_sent_at', 'employee_reported_at', 'verified_at', 'assigned_to']) assert.ok(k in inc, k);
    assert.deepEqual((await minji.listExposures(inc.id)).map(e => [e.code, e.certainty]), [['password', 'suspected']]);

    await tick();
    assert.ok(seen.includes('membership:INSERT') && seen.includes('incident:INSERT') && seen.includes('exposure:INSERT') && seen.includes('event:reported'), seen.join(' '));

    let cur = await admin.acknowledge(inc.id, inc.version);
    assert.equal(cur.status, 'acknowledged'); assert.equal(cur.assigned_to, uidFromName('admin')); assert.equal(cur.version, 2); assert.ok(cur.acknowledged_at);

    const plan = E.planFor({ kind: inc.kind, intent: inc.intent, level: inc.level, exposures: [{ code: 'password', certainty: 'suspected' }], context: { request: inc.request, analysis: inc.analysis } });
    cur = await admin.sendPlan(inc.id, cur.version, plan, '비밀번호부터 바꿔 주세요');
    assert.equal(cur.status, 'action_assigned'); assert.ok(cur.plan_sent_at);
    const tasks = await minji.listTasks(inc.id);
    assert.equal(tasks.length, plan.length);
    assert.deepEqual(tasks.map(t => t.sort), tasks.map((_, i) => i + 1));
    assert.ok(tasks.every(t => t.status === 'todo' && t.version === 1 && t.org_id === org.org_id));

    const emp = tasks.filter(t => t.owner_role === 'employee');
    for (const t of emp) await minji.reportTask(t.id, t.version, true, null);
    assert.equal((await minji.getIncident(inc.id)).status, 'employee_reported');
    // 되돌리기 → action_assigned, 다시 했어요 → employee_reported
    const t0 = (await minji.listTasks(inc.id)).find(t => t.id === emp[0].id);
    await minji.reportTask(t0.id, t0.version, false, null);
    assert.equal((await minji.getIncident(inc.id)).status, 'action_assigned');
    const t0b = (await minji.listTasks(inc.id)).find(t => t.id === emp[0].id);
    await minji.reportTask(t0b.id, t0b.version, true, '바꿨어요');
    assert.equal((await minji.getIncident(inc.id)).status, 'employee_reported');

    for (const t of await admin.listTasks(inc.id)) await admin.verifyTask(t.id, t.version, 'verified', null);
    cur = await admin.getIncident(inc.id);
    const closed = await admin.closeIncident(inc.id, cur.version, '비밀번호 변경과 세션 종료를 확인했어요.');
    assert.equal(closed.status, 'verified'); assert.ok(closed.verified_at);

    const types = (await admin.listEvents(inc.id)).map(e => e.type);
    assert.equal(types[0], 'reported'); assert.equal(types[1], 'acknowledged'); assert.equal(types[2], 'plan_sent'); assert.equal(types.at(-1), 'verified');
    assert.ok(types.includes('task_reported') && types.includes('task_verified'));
    const note = await minji.addNote(inc.id, '고마워요');
    assert.equal(note.type, 'note'); assert.equal((await minji.getIncident(inc.id)).version, closed.version, '메모는 버전을 올리지 않음');
    unsub();
  });

  test('멱등: 같은 client_request_id로 다시 보내면 같은 사건(중복 없음)', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    const org = await admin.createOrg('조직', '관리자'); await minji.joinOrg(org.employee_code, '민지');
    const crid = '11111111-2222-4333-8444-555555555555';
    const a = await minji.reportIncident(reportPayload(org.org_id, { client_request_id: crid }));
    const b = await minji.reportIncident(reportPayload(org.org_id, { clientRequestId: crid, title: '다른 제목' }));
    assert.equal(a.incident.id, b.incident.id);
    assert.equal(b.incident.title, a.incident.title, '처음 저장된 그대로');
    assert.equal((await admin.listIncidents(org.org_id)).length, 1);
  });
});

describe('Mock: 권한(서버처럼 거절)', () => {
  let W, admin, minji, jisu, other, org, inc;
  beforeEach(async () => {
    W = world();
    admin = W.user('admin'); minji = W.user('minji'); jisu = W.user('jisu'); other = W.user('other-admin');
    org = await admin.createOrg('하루마켓', '관리자');
    await minji.joinOrg(org.employee_code, '민지'); await jisu.joinOrg(org.employee_code, '지수');
    await other.createOrg('다른 회사', '남');
    inc = (await minji.reportIncident(reportPayload(org.org_id))).incident;
  });
  afterEach(() => W.destroy());

  test('직원은 보안 담당자 작업을 못함 → forbidden', async () => {
    for (const p of [
      minji.acknowledge(inc.id, inc.version), minji.sendPlan(inc.id, inc.version, [], ''), minji.closeIncident(inc.id, inc.version, ''),
      minji.rotateInvite(org.org_id, 'employee'), minji.removeMember(org.org_id, uidFromName('jisu')),
      minji.setExposures(inc.id, inc.version, ['password'], 'confirmed'),
    ]) assert.equal((await errOf(p))?.code, 'forbidden');
    assert.deepEqual(await minji.invites(org.org_id), [], '초대 코드는 보안 담당자만 봄');
  });
  test('다른 직원·다른 조직은 사건을 볼 수 없음', async () => {
    assert.equal(await jisu.getIncident(inc.id), null);
    assert.deepEqual(await jisu.listIncidents(org.org_id), []);
    assert.deepEqual(await jisu.listTasks(inc.id), []);
    assert.equal(await other.getIncident(inc.id), null);
    assert.equal((await errOf(other.acknowledge(inc.id, inc.version)))?.code, 'forbidden');
    assert.equal((await errOf(jisu.addNote(inc.id, '보여요?')))?.code, 'forbidden');
    assert.equal((await errOf(other.reportIncident(reportPayload(org.org_id))))?.code, 'forbidden', '구성원이 아니면 보고 불가');
  });
  test('보안 담당자는 직원 과제를 대신 보고할 수 없음, 직원은 검증할 수 없음', async () => {
    const a = await admin.acknowledge(inc.id, inc.version);
    await admin.sendPlan(inc.id, a.version, E.planFor({ kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', exposures: [] }), '');
    const ts = await minji.listTasks(inc.id);
    const emp = ts.find(t => t.owner_role === 'employee'), adm = ts.find(t => t.owner_role === 'security_admin');
    assert.equal((await errOf(admin.reportTask(emp.id, emp.version, true)))?.code, 'forbidden');
    assert.equal((await errOf(minji.reportTask(adm.id, adm.version, true)))?.code, 'forbidden');
    assert.equal((await errOf(minji.verifyTask(emp.id, emp.version, 'verified')))?.code, 'forbidden');
    assert.equal((await errOf(minji.reportTask('00000000-0000-4000-8000-000000000000', 1, true)))?.code, 'forbidden', '없는 과제도 forbidden');
  });
  test('내보낸 직원은 즉시 자기 사건도 못 봄, 마지막 보안 담당자는 못 내보냄', async () => {
    await admin.removeMember(org.org_id, uidFromName('minji'));
    assert.equal(await minji.getIncident(inc.id), null);
    const e = await errOf(admin.removeMember(org.org_id, uidFromName('admin')));
    assert.equal(e.code, 'conflict'); assert.equal(e.reason, 'last_admin');
  });
  test('역할은 서버(저장된 memberships)에서만: 관리자 코드로 들어오면 보안 담당자, 다시 들어와도 강등·승격 없음', async () => {
    const lee = W.user('lee');
    assert.equal((await lee.joinOrg(org.admin_code, '이')).role, 'security_admin');
    assert.equal((await lee.joinOrg(org.employee_code, '이')).role, 'security_admin');
    assert.equal((await minji.joinOrg(org.admin_code, '민지')).role, 'employee');
  });
});

describe('Mock: 동시 수정·전이·제한', () => {
  let W; beforeEach(() => { W = world(); }); afterEach(() => W.destroy());

  test('오래된 버전 → conflict(stale_version), 허용되지 않은 전이 → conflict(invalid_transition)', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    const org = await admin.createOrg('조직', '관리자'); await minji.joinOrg(org.employee_code, '민지');
    const inc = (await minji.reportIncident(reportPayload(org.org_id))).incident;
    const a = await admin.acknowledge(inc.id, inc.version);
    let e = await errOf(admin.acknowledge(inc.id, inc.version));
    assert.equal(e.code, 'conflict'); assert.equal(e.reason, 'stale_version');
    assert.match(e.message, /먼저 바뀌었어요/);
    e = await errOf(admin.acknowledge(inc.id, a.version));
    assert.equal(e.code, 'conflict'); assert.equal(e.reason, 'invalid_transition');
    await admin.sendPlan(inc.id, a.version, E.planFor({ kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', exposures: [] }), '');
    const cur = await admin.getIncident(inc.id);
    e = await errOf(admin.closeIncident(inc.id, cur.version, ''));
    assert.equal(e.reason, 'invalid_transition', '열린 과제가 있으면 종결 불가');
    const t = (await minji.listTasks(inc.id)).find(x => x.owner_role === 'employee');
    await minji.reportTask(t.id, t.version, true);
    e = await errOf(minji.reportTask(t.id, t.version, false));
    assert.equal(e.reason, 'stale_version', '과제 버전도 확인');
    e = await errOf(admin.acknowledge(inc.id));
    assert.equal(e.code, 'validation', '버전을 안 보내면 입력 오류');
  });

  test('초대 코드 추측 제한(1시간 10번) → rate', async () => {
    const admin = W.user('admin'), guess = W.user('guess');
    const org = await admin.createOrg('조직', '관리자');
    for (let i = 0; i < 10; i++) assert.equal(await guess.joinOrg(`AAAA${String(i).padStart(4, '2')}`.slice(0, 8), '추측'), null);
    const e = await errOf(guess.joinOrg(org.employee_code, '추측'));
    assert.equal(e.code, 'rate'); assert.equal(e.reason, 'join_rate');
  });

  test('입력 검사(서버와 같은 한도) → validation', async () => {
    const admin = W.user('admin');
    assert.equal((await errOf(admin.createOrg('', '이름')))?.code, 'validation');
    assert.equal((await errOf(admin.createOrg('조직', 'x'.repeat(21))))?.code, 'validation');
    const org = await admin.createOrg('조직', '관리자');
    assert.equal((await errOf(admin.reportIncident({ ...reportPayload(org.org_id), kind: 'sms' })))?.code, 'validation');
    assert.equal((await errOf(admin.reportIncident({ ...reportPayload(org.org_id), org_id: null })))?.code, 'validation');
  });

  test('노출 정보: 보고자는 의심만, 확인은 보안 담당자, 이벤트에 목록', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    const org = await admin.createOrg('조직', '관리자'); await minji.joinOrg(org.employee_code, '민지');
    let inc = (await minji.reportIncident(reportPayload(org.org_id, { exposures: ['password', 'email'] }))).incident;
    inc = await admin.setExposures(inc.id, inc.version, ['password'], 'confirmed');
    inc = await minji.setExposures(inc.id, inc.version, ['name_phone'], 'suspected');
    const list = (await admin.listExposures(inc.id)).map(e => `${e.code}:${e.certainty}`).sort();
    assert.deepEqual(list, ['name_phone:suspected', 'password:confirmed']);
    const ev = (await admin.listEvents(inc.id)).filter(e => e.type === 'exposure_updated').at(-1);
    assert.deepEqual(ev.payload.exposures, [{ code: 'name_phone', certainty: 'suspected' }, { code: 'password', certainty: 'confirmed' }]);
  });

  test('자유 텍스트는 저장 전에 가림(규칙 0.2)', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    const org = await admin.createOrg('조직', '관리자'); await minji.joinOrg(org.employee_code, '민지');
    const inc = (await minji.reportIncident(reportPayload(org.org_id, { summary: '010-1234-5678로 전화 옴', request: { text: '카드 1234-5678-9012-3456' } }))).incident;
    assert.ok(!JSON.stringify(inc).includes('010-1234-5678') && !JSON.stringify(inc).includes('9012-3456'));
    const n = await minji.addNote(inc.id, '제 번호는 010-2222-3333 이에요');
    assert.ok(!n.payload.body.includes('2222-3333'));
  });
});

describe('Mock: 오프라인 보고(outbox) — 서버 응답 전에는 전송 대기', () => {
  let W; beforeEach(() => { W = world(); }); afterEach(() => W.destroy());

  test('오프라인 → pending(전송 대기), 쓰기는 network, 다시 연결 → 1건만 저장', async () => {
    const admin = W.user('admin'), minji = W.user('minji');
    const org = await admin.createOrg('조직', '관리자'); await minji.joinOrg(org.employee_code, '민지');
    const statuses = []; minji.onStatus(s => statuses.push(s));
    W.setOnline(false);
    const crid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const r = await minji.reportIncident(reportPayload(org.org_id, { client_request_id: crid }));
    assert.equal(r.state, 'pending'); assert.equal(r.pending, true); assert.equal(r.client_request_id, crid);
    assert.equal(r.incident, undefined, '서버 행이 없으니 사건도 없음');
    const box = minji.outbox.list();
    assert.equal(box.length, 1); assert.equal(box[0].client_request_id, crid); assert.notEqual(box[0].state, 'sent');
    assert.equal(statuses.at(-1).conn, 'offline'); assert.equal(statuses.at(-1).pending, 1);
    assert.equal((await errOf(minji.addNote('x', '메모')))?.code, 'network', '보고 말고는 보관하지 않음');
    // 같은 보고를 또 눌러도 대기열에는 하나
    await minji.reportIncident(reportPayload(org.org_id, { client_request_id: crid }));
    assert.equal(minji.outbox.list().length, 1);
    assert.equal((await admin.listIncidents(org.org_id)).length, 0);

    W.setOnline(true);
    const changes = []; const off = minji.outbox.onChange(l => changes.push(l.length));
    await minji.outbox.retry();
    off();
    assert.equal(minji.outbox.list().length, 0);
    assert.ok(changes.includes(0));
    const incs = await admin.listIncidents(org.org_id);
    assert.equal(incs.length, 1); assert.equal(incs[0].client_request_id, crid);
    await minji.outbox.retry();
    assert.equal((await admin.listIncidents(org.org_id)).length, 1, '다시 보내도 1건');
    assert.equal(minji.status().pending, 0); assert.equal(minji.status().conn, 'mock');
  });

  test('처음부터 권한 오류면 보관하지 않고 바로 알림', async () => {
    const admin = W.user('admin'), stranger = W.user('stranger');
    const org = await admin.createOrg('조직', '관리자');
    const e = await errOf(stranger.reportIncident(reportPayload(org.org_id)));
    assert.equal(e.code, 'forbidden');
    assert.equal(stranger.outbox.list().length, 0);
  });
});

describe('Mock: 탭별 사용자', () => {
  test('?as=이름 → 항상 같은 uid(UUID 모양), 이름이 다르면 다름', () => {
    const a = uidFromName('minji'), b = uidFromName('minji'), c = uidFromName('admin');
    assert.equal(a, b); assert.notEqual(a, c);
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  test('as가 없으면 탭 저장소(sessionStorage)에 uid를 만들어 유지', async () => {
    const session = memoryStorage();
    const s = { storage: memoryStorage(), session, window: {}, channel: () => null };
    const a = createBackend({ mode: 'mock', ...s }); const b = createBackend({ mode: 'mock', ...s });
    assert.equal((await a.ready()).uid, (await b.ready()).uid);
    assert.equal(a.status().conn, 'mock');
    assert.match(a.status().notice, /백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만/);
    a.destroy(); b.destroy();
  });
});
