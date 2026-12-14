// BEFORE 데이터 계층(Supabase 백엔드) 단위 테스트 — 가짜 Supabase 클라이언트로
// 확인: RPC 이름·매개변수 이름이 SQL과 정확히 같음, 오류 표준화, outbox(멱등 키 유지·서버 확인 전 대기),
//       실시간 채널(테이블 5개·org 필터·상태 live/connecting/offline·지난 채널 무시), 보내기 전 가리기.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSupabaseBackend, REALTIME_TABLES } from '../../shared/data.js';
import { toBeforeError, BeforeError } from '../../shared/errors.js';
import { memoryStorage } from '../../shared/outbox.js';
import { backendMode, setBackendMode, CONFIG } from '../../shared/config.js';

/* ----- 가짜 클라이언트 ----- */
function fakeClient({ rpcImpl, tables = {} } = {}) {
  const calls = [];
  const channels = [];
  const query = table => {
    const q = { table, ops: [] };
    const chain = new Proxy(q, {
      get(target, prop) {
        if (prop === 'then') {
          const data = typeof tables[table] === 'function' ? tables[table](q.ops) : (tables[table] ?? []);
          const single = q.ops.some(o => o[0] === 'maybeSingle');
          const res = data instanceof Error ? { data: null, error: { message: data.message, code: data.code }, status: data.status || 400 } : { data: single ? (data[0] ?? null) : data, error: null, status: 200 };
          return (ok, ko) => Promise.resolve(res).then(ok, ko);
        }
        return (...args) => { q.ops.push([prop, ...args]); return chain; };
      },
    });
    return chain;
  };
  const client = {
    calls, channels,
    auth: {
      session: null,
      async getSession() { return { data: { session: this.session } }; },
      async signInAnonymously() { this.session = { user: { id: 'u-anon-1' } }; calls.push(['signInAnonymously']); return { data: { session: this.session }, error: null }; },
    },
    async rpc(name, params) {
      calls.push(['rpc', name, params]);
      if (rpcImpl) return rpcImpl(name, params);
      return { data: { id: 'row-1', version: 2 }, error: null, status: 200 };
    },
    from: table => query(table),
    channel(name) {
      const ch = { name, regs: [], cb: null, removed: false,
        on(type, filter, cb) { this.regs.push({ type, filter, cb }); return this; },
        subscribe(cb) { this.cb = cb; return this; } };
      channels.push(ch); return ch;
    },
    removeChannel(ch) { ch.removed = true; },
  };
  return client;
}
function fakeWindow() {
  const listeners = {};
  return {
    navigator: { onLine: true },
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
    removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter(x => x !== f); },
    fire: t => (listeners[t] || []).forEach(f => f({})),
  };
}
const mk = (opts = {}) => {
  const client = fakeClient(opts);
  const win = fakeWindow();
  const be = createSupabaseBackend({ client, window: win, storage: opts.storage || memoryStorage(), config: { ...CONFIG, retryBaseMs: 10, retryMaxMs: 40, realtimeTimeoutMs: 200 } });
  return { client, win, be };
};
const errOf = async p => { try { await p; return null; } catch (e) { return e; } };

describe('RPC 매개변수 이름 = supabase/before_v3.sql', () => {
  test('모든 쓰기 메서드가 SQL 함수의 p_* 이름을 그대로 보냄', async () => {
    const sql = await readFile(new URL('../../supabase/before_v3.sql', import.meta.url), 'utf8');
    const sig = {};
    for (const m of sql.matchAll(/create or replace function public\.(before_[a-z_]+)\(([^)]*)\)/g)) {
      const params = [...m[2].matchAll(/(p_[a-z_]+)\s/g)].map(x => x[1]);
      if (params.length) sig[m[1]] = params;
    }
    const { client, be } = mk();
    await be.ready();
    const T = { title: '조치', owner_role: 'employee' };
    await be.setDisplayName('민지');
    await be.createOrg('조직', '민지');
    await be.joinOrg('ABCD-EFGH', '민지');
    await be.rotateInvite('o1', 'employee');
    await be.removeMember('o1', 'u2');
    await be.reportIncident({ org_id: 'o1', kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', title: '로그인 승인 요청', summary: '', request: {}, analysis: {}, exposures: ['password'] });
    await be.acknowledge('i1', 1);
    await be.sendPlan('i1', 2, [T], '메시지');
    await be.reportTask('t1', 1, true, null);
    await be.verifyTask('t1', 2, 'verified', '확인');
    await be.setExposures('i1', 3, ['password'], 'confirmed');
    await be.addNote('i1', '메모');
    await be.closeIncident('i1', 4, '요약');
    const rpcs = client.calls.filter(c => c[0] === 'rpc');
    const called = new Set(rpcs.map(c => c[1]));
    for (const fn of ['before_set_display_name', 'before_create_org', 'before_join_org', 'before_rotate_invite', 'before_remove_member', 'before_report_incident', 'before_acknowledge', 'before_send_plan', 'before_report_task', 'before_verify_task', 'before_set_exposures', 'before_add_note', 'before_close_incident']) {
      assert.ok(called.has(fn), `${fn} 호출됨`);
      assert.ok(sig[fn], `${fn}가 SQL에 있음`);
    }
    for (const [, name, params] of rpcs) assert.deepEqual(Object.keys(params).sort(), [...sig[name]].sort(), name);
    const send = rpcs.find(c => c[1] === 'before_send_plan')[2];
    assert.deepEqual(Object.keys(send.p_tasks[0]).sort(), ['how', 'owner_role', 'rule_id', 'source_label', 'source_url', 'title', 'where_label', 'where_url', 'why'].sort(), '과제는 허용된 키만');
    assert.equal(typeof rpcs.find(c => c[1] === 'before_report_incident')[2].p_client_request_id, 'string');
    be.destroy();
  });

  test('익명 로그인은 세션이 없을 때만, 세션 저장 사용', async () => {
    const { client, be } = mk();
    await be.ready(); await be.ready();
    assert.equal(client.calls.filter(c => c[0] === 'signInAnonymously').length, 1);
    assert.equal(be.uid, 'u-anon-1');
    be.destroy();
  });
});

describe('오류 표준화(errors.js)', () => {
  const cases = [
    [{ message: 'stale_version', code: 'P0001' }, 'conflict', 'stale_version'],
    [{ message: 'invalid_transition', code: 'P0001' }, 'conflict', 'invalid_transition'],
    [{ message: 'invalid_transition', details: 'cannot remove the last security_admin' }, 'conflict', 'last_admin'],
    [{ message: 'forbidden', code: 'P0001' }, 'forbidden', null],
    [{ message: 'permission denied for table incidents', code: '42501' }, 'forbidden', null],
    [{ message: 'too many attempts', details: 'invite code: 10 failures per hour' }, 'rate', 'join_rate'],
    [{ message: 'too many attempts', details: 'incident reports: 20 per hour' }, 'rate', 'report_rate'],
    [{ message: 'too many attempts', details: 'organization limit: 5 per day' }, 'rate', 'org_rate'],
    [{ message: 'invalid_input: title', details: 'length must be 1..120' }, 'validation', 'title'],
    [{ message: 'invalid_input: tasks.where_url' }, 'validation', 'tasks.where_url'],
    [{ code: 'PGRST202', message: 'Could not find the function public.before_acknowledge' }, 'not_ready', 'PGRST202'],
    [{ code: 'PGRST205', message: 'Could not find the table' }, 'not_ready', 'PGRST205'],
    [{ message: 'not authenticated' }, 'auth', null],
    [new TypeError('Failed to fetch'), 'network', null],
    [{ message: 'something odd' }, 'server', null],
  ];
  for (const [input, codeExp, reason] of cases) {
    test(`${JSON.stringify(input.message || input.code)} → ${codeExp}`, () => {
      const e = toBeforeError(input);
      assert.ok(e instanceof BeforeError);
      assert.equal(e.code, codeExp);
      if (reason) assert.equal(e.reason, reason);
      assert.ok(/[가-힣]/.test(e.message), '한국어 안내');
    });
  }
  test('오프라인이면 무엇이든 network', () => assert.equal(toBeforeError({ message: 'forbidden' }, { online: false }).code, 'network'));

  test('RPC가 없으면(PGRST202) not_ready 상태를 알림', async () => {
    const { be } = mk({ rpcImpl: () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' }, status: 404 }) });
    const st = []; be.onStatus(s => st.push(s.conn));
    const e = await errOf(be.acknowledge('i1', 1));
    assert.equal(e.code, 'not_ready');
    assert.equal(st.at(-1), 'not_ready');
    be.destroy();
  });
  test('v3 테이블이 없으면 ready()가 not_ready', async () => {
    const err = Object.assign(new Error('Could not find the table public.exposure_types in the schema cache'), { code: 'PGRST205', status: 404 });
    const { be } = mk({ tables: { exposure_types: err } });
    const e = await errOf(be.ready());
    assert.equal(e.code, 'not_ready');
    assert.equal(be.status().conn, 'not_ready');
    be.destroy();
  });
  test('클라이언트 검사: http 링크·알 수 없는 노출 코드는 보내기 전에 validation', async () => {
    const { client, be } = mk();
    assert.equal((await errOf(be.sendPlan('i1', 1, [{ title: 'x', owner_role: 'employee', where_url: 'http://a.b' }])))?.code, 'validation');
    assert.equal((await errOf(be.setExposures('i1', 1, ['ssn'], 'suspected')))?.code, 'validation');
    assert.equal(client.calls.filter(c => c[0] === 'rpc').length, 0);
    be.destroy();
  });
});

describe('outbox(보고 전용)', () => {
  test('네트워크 실패 → 전송 대기(같은 client_request_id 보관) → 재시도 성공 시에만 목록에서 지움', async () => {
    let fail = true;
    const storage = memoryStorage();
    const { client, be } = mk({ storage, rpcImpl: (name, p) => (fail ? Promise.reject(new TypeError('Failed to fetch')) : { data: { id: 'inc-1', client_request_id: p.p_client_request_id, status: 'reported', version: 1 }, error: null }) });
    await be.ready();
    const r = await be.reportIncident({ org_id: 'o1', kind: 'message', intent: 'not_initiated', level: 'caution', title: '의심 문자', summary: '010-1234-5678 에서 옴', request: { text: '인증번호 123456' }, analysis: {}, exposures: [] });
    assert.equal(r.state, 'pending'); assert.equal(r.pending, true);
    const saved = JSON.parse(storage.getItem('before:outbox:v1'));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].client_request_id, r.client_request_id);
    assert.equal(saved[0].params.p_client_request_id, r.client_request_id);
    assert.ok(!JSON.stringify(saved).includes('010-1234-5678') && !JSON.stringify(saved).includes('123456'), '보관본도 가린 상태');
    assert.equal(saved[0].state, 'pending');
    assert.equal(be.status().pending, 1);

    fail = false;
    await be.outbox.retry();
    assert.equal(be.outbox.list().length, 0);
    assert.equal(be.status().pending, 0);
    const sent = client.calls.filter(c => c[0] === 'rpc' && c[1] === 'before_report_incident').map(c => c[2].p_client_request_id);
    assert.ok(sent.length >= 2 && sent.every(id => id === r.client_request_id), '재전송도 같은 멱등 키');
    be.destroy();
  });

  test('온라인 복귀 이벤트로 자동 재전송', async () => {
    let fail = true;
    const { win, be } = mk({ rpcImpl: () => (fail ? Promise.reject(new TypeError('Failed to fetch')) : { data: { id: 'inc-9' }, error: null }) });
    await be.ready();
    await be.reportIncident({ org_id: 'o1', kind: 'other', intent: 'unsure', level: 'unknown', title: '기타', exposures: [] });
    fail = false;
    win.fire('online');
    for (let i = 0; i < 50 && be.outbox.list().length; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(be.outbox.list().length, 0);
    be.destroy();
  });

  test('서버가 처음부터 거절(권한·입력)하면 보관하지 않고 오류', async () => {
    const { be } = mk({ rpcImpl: () => ({ data: null, error: { message: 'forbidden' } }) });
    const e = await errOf(be.reportIncident({ org_id: 'o1', kind: 'other', intent: 'unsure', level: 'unknown', title: '기타' }));
    assert.equal(e.code, 'forbidden');
    assert.equal(be.outbox.list().length, 0);
    be.destroy();
  });
});

describe('실시간', () => {
  test('조직 채널: 테이블 5개, org_id 필터, 상태 live/connecting/offline, lastSyncAt', async () => {
    const { client, win, be } = mk();
    await be.ready();
    const got = [];
    const statuses = []; be.onStatus(s => statuses.push(s.conn));
    let resync = 0;
    const off = be.subscribe('org-1', { incident: p => got.push(p), task: p => got.push(p), resync: () => { resync++; } });
    await new Promise(r => setTimeout(r, 5));
    const ch = client.channels[0];
    assert.deepEqual(ch.regs.map(r => r.filter.table).sort(), [...REALTIME_TABLES].sort());
    assert.ok(ch.regs.every(r => r.type === 'postgres_changes' && r.filter.filter === 'org_id=eq.org-1' && r.filter.schema === 'public'));
    assert.equal(be.status().conn, 'connecting');
    ch.cb('SUBSCRIBED');
    assert.equal(be.status().conn, 'live'); assert.ok(be.status().lastSyncAt);
    ch.regs.find(r => r.filter.table === 'incidents').cb({ table: 'incidents', eventType: 'UPDATE', new: { id: 'i1', org_id: 'org-1', version: 2 }, old: { id: 'i1' } });
    ch.regs.find(r => r.filter.table === 'response_tasks').cb({ table: 'response_tasks', eventType: 'DELETE', new: {}, old: { id: 't1' } });
    assert.equal(got[0].type, 'UPDATE'); assert.equal(got[0].new.id, 'i1'); assert.equal(got[0].record.id, 'i1');
    assert.equal(got[1].new, null, 'DELETE면 new=null'); assert.equal(got[1].record.id, 't1');
    ch.cb('CHANNEL_ERROR');
    assert.equal(be.status().conn, 'connecting');
    win.navigator.onLine = false; win.fire('offline');
    assert.equal(be.status().conn, 'offline');
    win.navigator.onLine = true; win.fire('online');
    await new Promise(r => setTimeout(r, 20));
    const ch2 = client.channels.at(-1);
    assert.notEqual(ch2, ch, '다시 연결하면 새 채널');
    ch.cb('CLOSED');                       // 지난 채널의 늦은 알림은 무시
    ch2.cb('SUBSCRIBED');
    assert.equal(be.status().conn, 'live');
    assert.equal(resync, 1, '다시 붙으면 놓친 변경을 다시 읽게 알림');
    off();
    assert.ok(ch2.removed);
    assert.equal(be.status().conn, 'ready', '구독이 없으면 서버 연결됨(실시간 구독 전)');
    assert.ok(statuses.includes('live') && statuses.includes('offline'));
    be.destroy();
  });

  test('읽기: 목록 정렬·필터 인자, 단건 없음은 null', async () => {
    const seenOps = {};
    const { be } = mk({ tables: {
      incidents: ops => { seenOps.incidents = ops; return ops.some(o => o[0] === 'maybeSingle') ? [] : [{ id: 'i1' }]; },
      memberships: () => [{ org_id: 'o1', user_id: 'u-anon-1', role: 'employee', joined_at: '2026-12-14T00:00:00Z' }],
      organizations: () => [{ id: 'o1', name: '하루마켓' }],
      profiles: () => [{ user_id: 'u-anon-1', display_name: '민지' }],
      exposure_types: () => [{ code: 'password', label: '계정 비밀번호', sort: 30 }],
    } });
    assert.deepEqual(await be.listIncidents('o1'), [{ id: 'i1' }]);
    assert.ok(seenOps.incidents.some(o => o[0] === 'eq' && o[1] === 'org_id' && o[2] === 'o1'));
    assert.ok(seenOps.incidents.some(o => o[0] === 'order' && o[1] === 'created_at'));
    assert.equal(await be.getIncident('nope'), null);
    const ms = await be.myMemberships();
    assert.deepEqual(ms.map(m => [m.org_id, m.role, m.name, m.display_name]), [['o1', 'employee', '하루마켓', '민지']]);
    assert.equal((await be.exposureTypes())[0].code, 'password');
    be.destroy();
  });
});

describe('설정(config.js)', () => {
  test('?backend=mock > localStorage 플래그 > supabase, publishable 키만', () => {
    const st = memoryStorage();
    assert.equal(backendMode({ search: '', storage: st }), 'supabase');
    setBackendMode('mock', { storage: st });
    assert.equal(backendMode({ search: '', storage: st }), 'mock');
    assert.equal(backendMode({ search: '?backend=supabase', storage: st }), 'supabase');
    assert.equal(backendMode({ search: '?backend=evil', storage: st }), 'mock');
    setBackendMode(null, { storage: st });
    assert.equal(backendMode({ search: '?backend=mock', storage: st }), 'mock');
    assert.match(CONFIG.supabasePublishableKey, /^sb_publishable_/);
    assert.ok(!/service_role|sb_secret_/.test(JSON.stringify(CONFIG)));
  });
});
