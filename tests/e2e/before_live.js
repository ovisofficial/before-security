// BEFORE v3 — 실제 Supabase 위에서 "PC(보안 담당자)"와 "휴대폰(직원)" 두 기기의 양방향 실시간 동기화를 검증합니다.
// - 서로 다른 브라우저 컨텍스트 2개(+다른 조직 1개) = 서로 다른 익명 로그인 세션(기기)
// - 쓰기는 모두 RPC, 읽기는 RLS, 변경 알림은 Realtime(postgres_changes)
// - 공개(publishable) 키만 사용합니다. service_role/비밀 키는 쓰지 않습니다.
// 실행: node tests/e2e/before_live.js        (결과 JSON: reports/live_sync.json)
// 생성되는 조직 이름은 '[자동테스트]'로 시작합니다. 개인정보는 쓰지 않습니다(가상 이름·가상 데이터).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const cfgSrc = fs.readFileSync(path.join(ROOT, 'app', 'config.js'), 'utf8');
const SUPABASE_URL = (cfgSrc.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
const KEY = (cfgSrc.match(/sb_publishable_[A-Za-z0-9_\-]+/) || [])[0];
if (!SUPABASE_URL || !KEY) { console.error('config.js에서 URL/publishable 키를 찾지 못했어요'); process.exit(2); }
const UMD = fs.readFileSync(path.join(ROOT, 'shared', 'vendor', 'supabase.js'), 'utf8');
const ORIGIN = 'http://before-live.test/';

let ok = 0, fail = 0; const lines = []; const latency = {};
const check = (name, cond, extra = '') => {
  cond ? ok++ : fail++;
  const l = `${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : '  → ' + extra}`;
  console.log(l); lines.push(l);
};

async function device(browser, label) {
  const ctx = await browser.newContext();
  await ctx.route(ORIGIN + '**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>live</title>' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log(`[${label}] pageerror`, e.message));
  await page.goto(ORIGIN);
  await page.addScriptTag({ content: UMD });
  await page.evaluate(async ({ url, key }) => {
    const sb = window.supabase.createClient(url, key, { auth: { persistSession: false, autoRefreshToken: true } });
    window.sb = sb; window.events = [];
    const { error } = await sb.auth.signInAnonymously();
    if (error) throw new Error('anon sign-in: ' + error.message);
    window.rpc = async (fn, args) => {
      const { data, error } = await sb.rpc(fn, args);
      return error ? { error: error.message || String(error.code) } : { data };
    };
    window.subscribe = (orgId) => new Promise((res) => {
      const ch = sb.channel('org-' + orgId);
      for (const table of ['incidents', 'response_tasks', 'incident_events']) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: 'org_id=eq.' + orgId },
          (p) => window.events.push({ at: Date.now(), table, type: p.eventType, row: p.new && Object.keys(p.new).length ? p.new : p.old }));
      }
      ch.subscribe((s) => { if (s === 'SUBSCRIBED') res('SUBSCRIBED'); if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') res(s); });
      window.channel = ch;
    });
  }, { url: SUPABASE_URL, key: KEY });
  return { ctx, page };
}

// 상대 기기에서 조건에 맞는 이벤트가 올 때까지 기다리고, 보낸 시각(t0)부터 걸린 ms를 돌려줍니다.
async function waitEvent(page, t0, pred, timeout = 15000) {
  const fnSrc = pred.toString();
  try {
    const at = await page.waitForFunction(({ fnSrc, t0 }) => {
      const f = eval('(' + fnSrc + ')');
      const e = window.events.find(x => x.at >= t0 - 50 && f(x));
      return e ? e.at : null;
    }, { fnSrc, t0 }, { timeout, polling: 50 });
    return (await at.jsonValue()) - t0;
  } catch { return null; }
}

(async () => {
  const browser = await chromium.launch();
  const started = new Date().toISOString();
  try {
    const PC = await device(browser, 'PC');
    const PH = await device(browser, 'phone');
    const OUT = await device(browser, 'other-org');

    // 1) PC: 조직 생성 (서버가 초대 코드 발급)
    const org = await PC.page.evaluate(() => rpc('before_create_org', { p_org_name: '[자동테스트] 하루마켓 보안팀 (훈련)', p_display_name: '보안 담당자(훈련)' }));
    check('PC: 실제 서버에 훈련 조직 생성 + 초대 코드 발급', org.data && org.data.org_id && org.data.employee_code, JSON.stringify(org));
    const orgId = org.data.org_id;

    // 2) 휴대폰: 직원 코드로 참여 — 역할은 서버가 결정
    const join = await PH.page.evaluate((c) => rpc('before_join_org', { p_code: c, p_display_name: '민지(훈련)' }), org.data.employee_code);
    check('휴대폰: 초대 코드로 참여, 서버가 역할=employee 지정', join.data && join.data.role === 'employee', JSON.stringify(join));
    const wrong = await PH.page.evaluate(() => rpc('before_join_org', { p_code: 'ZZZZZZZZ', p_display_name: 'x' }));
    check('틀린 코드는 빈 결과(조직 존재 여부를 알려주지 않음)', !wrong.error && (wrong.data === null || wrong.data === undefined), JSON.stringify(wrong));

    // 3) 다른 조직
    const org2 = await OUT.page.evaluate(() => rpc('before_create_org', { p_org_name: '[자동테스트] 다른 조직', p_display_name: '타 조직 관리자' }));
    check('다른 조직 생성(격리 시험용)', !!(org2.data && org2.data.org_id), JSON.stringify(org2));

    const s1 = await PC.page.evaluate((o) => subscribe(o), orgId);
    const s2 = await PH.page.evaluate((o) => subscribe(o), orgId);
    check('두 기기 모두 실시간 채널 연결(SUBSCRIBED)', s1 === 'SUBSCRIBED' && s2 === 'SUBSCRIBED', `${s1}/${s2}`);
    await PC.page.waitForTimeout(1500); // 구독 안정화

    // 4) 휴대폰 → PC: 사건 보고
    const crid = crypto.randomUUID();
    const reportArgs = {
      p_org_id: orgId, p_client_request_id: crid, p_kind: 'login_approval',
      p_title: '[훈련] 요청하지 않은 로그인 승인 요청', p_summary: '새벽 02:14 해외 위치에서 세 번째 승인 요청(가상 데이터)',
      p_intent: 'not_initiated', p_level: 'mismatch',
      p_request: { service: '하루마켓 관리자(가상)', location: '해외(가상)', time: '02:14', count: 3 },
      p_analysis: { meaning: '내가 하지 않은 로그인을 승인하라는 요청이에요.', question: '지금 로그인하려던 게 맞나요?', action: '승인하지 말고 보안팀에 알려요.' },
      p_exposures: ['account_id'],
    };
    let t0 = Date.now();
    const rep = await PH.page.evaluate((a) => rpc('before_report_incident', a), reportArgs);
    check('휴대폰: 사건 보고 저장(서버 응답 확인)', rep.data && rep.data.id && rep.data.status === 'reported', JSON.stringify(rep));
    const inc = rep.data;
    latency.report_to_pc = await waitEvent(PC.page, t0, new Function('x', `return x.table==='incidents' && x.type==='INSERT' && x.row.id==='${inc.id}'`));
    check('PC: 새 사건이 새로고침 없이 도착 (Realtime)', latency.report_to_pc !== null, 'timeout');

    // 중복 전송(같은 client_request_id) → 같은 사건, 새 행 없음
    const dup = await PH.page.evaluate((a) => rpc('before_report_incident', a), reportArgs);
    check('중복 보고(같은 요청 ID)는 같은 사건을 돌려줌', dup.data && dup.data.id === inc.id, JSON.stringify(dup).slice(0, 200));
    await PC.page.waitForTimeout(1500);
    const inserts = await PC.page.evaluate((id) => window.events.filter(e => e.table === 'incidents' && e.type === 'INSERT' && e.row.id === id).length, inc.id);
    check('중복 보고가 PC에 두 번째 사건을 만들지 않음', inserts === 1, String(inserts));

    // 5) 격리·권한
    const otherSees = await OUT.page.evaluate(async (id) => { const r = await sb.from('incidents').select('id').eq('id', id); return r.data ? r.data.length : -1; }, inc.id);
    check('다른 조직은 이 사건을 볼 수 없음(RLS)', otherSees === 0, String(otherSees));
    const otherAck = await OUT.page.evaluate((id) => rpc('before_acknowledge', { p_incident_id: id, p_expected_version: 1 }), inc.id);
    check('다른 조직 관리자의 확인 시도 거부', !!otherAck.error, JSON.stringify(otherAck));
    const empAck = await PH.page.evaluate(({ id, v }) => rpc('before_acknowledge', { p_incident_id: id, p_expected_version: v }), { id: inc.id, v: inc.version });
    check('직원이 관리자 기능(확인) 호출 → 거부', !!empAck.error && /forbidden/.test(empAck.error), JSON.stringify(empAck));
    const direct = await PH.page.evaluate(async (id) => { const r = await sb.from('incidents').update({ status: 'verified' }).eq('id', id).select(); return { err: r.error && r.error.message, n: r.data ? r.data.length : 0 }; }, inc.id);
    check('직원이 테이블 직접 수정 시도 → 거부(쓰기는 RPC만)', !!direct.err || direct.n === 0, JSON.stringify(direct));
    const pcSees = await PC.page.evaluate(async (id) => { const r = await sb.from('incidents').select('id,status,version').eq('id', id); return r.data; }, inc.id);
    check('PC(같은 조직 보안 담당자)는 사건을 조회', Array.isArray(pcSees) && pcSees.length === 1, JSON.stringify(pcSees));

    // 6) PC → 휴대폰: 확인(acknowledge)
    t0 = Date.now();
    const ack = await PC.page.evaluate(({ id, v }) => rpc('before_acknowledge', { p_incident_id: id, p_expected_version: v }), { id: inc.id, v: inc.version });
    check('PC: 사건 확인 → acknowledged', ack.data && ack.data.status === 'acknowledged', JSON.stringify(ack).slice(0, 200));
    latency.ack_to_phone = await waitEvent(PH.page, t0, new Function('x', `return x.table==='incidents' && x.type==='UPDATE' && x.row.id==='${inc.id}' && x.row.status==='acknowledged'`));
    check('휴대폰: "확인됨" 상태가 새로고침 없이 도착', latency.ack_to_phone !== null, 'timeout');
    const stale = await PC.page.evaluate(({ id, v }) => rpc('before_acknowledge', { p_incident_id: id, p_expected_version: v }), { id: inc.id, v: inc.version });
    check('옛 버전으로 변경 시도 → stale_version 충돌', !!stale.error && /stale_version|invalid_transition/.test(stale.error), JSON.stringify(stale));

    // 7) PC → 휴대폰: 대응 계획 전달
    const tasks = [
      { owner_role: 'employee', title: '승인 요청 거절하고 그대로 두기', why: '내가 시작하지 않은 로그인이에요.', how: '알림에서 거절을 누르고 더 누르지 않아요.' },
      { owner_role: 'employee', title: '비밀번호 변경(공식 앱에서 직접)', why: '계정 정보가 노출됐을 수 있어요.', how: '받은 링크가 아니라 공식 앱에서 바꿔요.' },
      { owner_role: 'security_admin', title: '해당 계정 세션 강제 종료', why: '이미 열린 세션을 닫아요.', how: '관리 콘솔에서 세션 종료' },
      { owner_role: 'employee', title: '이상한 링크', why: 'x', how: 'x', where_url: 'javascript:alert(1)' },
    ];
    const badPlan = await PC.page.evaluate(({ id, v, t }) => rpc('before_send_plan', { p_incident_id: id, p_expected_version: v, p_tasks: t, p_message: 'x' }), { id: inc.id, v: ack.data.version, t: tasks });
    check('https가 아닌 링크가 든 계획은 서버가 거부', !!badPlan.error && /https|where_url|invalid_input/.test(badPlan.error), JSON.stringify(badPlan));
    t0 = Date.now();
    const plan = await PC.page.evaluate(({ id, v, t }) => rpc('before_send_plan', { p_incident_id: id, p_expected_version: v, p_tasks: t, p_message: '거절해 주셔서 고마워요. 아래 두 가지만 해 주세요.' }), { id: inc.id, v: ack.data.version, t: tasks.slice(0, 3) });
    check('PC: 대응 계획 전달 → action_assigned', plan.data && plan.data.status === 'action_assigned', JSON.stringify(plan).slice(0, 200));
    latency.plan_to_phone = await waitEvent(PH.page, t0, new Function('x', `return x.table==='incidents' && x.type==='UPDATE' && x.row.id==='${inc.id}' && x.row.status==='action_assigned'`));
    const taskArrive = await waitEvent(PH.page, t0, new Function('x', `return x.table==='response_tasks' && x.type==='INSERT' && x.row.incident_id==='${inc.id}'`));
    check('휴대폰: 대응 계획(상태+과제)이 새로고침 없이 도착', latency.plan_to_phone !== null && taskArrive !== null, `${latency.plan_to_phone}/${taskArrive}`);
    const phTasks = await PH.page.evaluate(async (id) => (await sb.from('response_tasks').select('id,owner_role,status,version,title').eq('incident_id', id).order('sort')).data, inc.id);
    check('휴대폰: 과제 3개 조회(직원 과제 2 + 보안 담당자 과제 1)', Array.isArray(phTasks) && phTasks.length === 3, JSON.stringify(phTasks));

    // 8) 휴대폰 → PC: 조치 보고 (직원 보고 ≠ 관리자 검증)
    const emp = phTasks.filter(t => t.owner_role === 'employee');
    const adminTask = phTasks.find(t => t.owner_role === 'security_admin');
    const empOnAdmin = await PH.page.evaluate(({ id, v }) => rpc('before_report_task', { p_task_id: id, p_expected_version: v, p_done: true }), { id: adminTask.id, v: adminTask.version });
    check('직원이 보안 담당자 과제를 완료 처리 시도 → 거부', !!empOnAdmin.error, JSON.stringify(empOnAdmin));
    const r1 = await PH.page.evaluate(({ id, v }) => rpc('before_report_task', { p_task_id: id, p_expected_version: v, p_done: true, p_note: '거절했어요' }), { id: emp[0].id, v: emp[0].version });
    check('휴대폰: 첫 과제 "했어요" 보고', r1.data && r1.data.status === 'employee_done', JSON.stringify(r1));
    t0 = Date.now();
    const r2 = await PH.page.evaluate(({ id, v }) => rpc('before_report_task', { p_task_id: id, p_expected_version: v, p_done: true }), { id: emp[1].id, v: emp[1].version });
    check('휴대폰: 둘째 과제 보고', r2.data && r2.data.status === 'employee_done', JSON.stringify(r2));
    latency.report_task_to_pc = await waitEvent(PC.page, t0, new Function('x', `return x.table==='incidents' && x.type==='UPDATE' && x.row.id==='${inc.id}' && x.row.status==='employee_reported'`));
    check('PC: 직원 조치 보고(employee_reported)가 새로고침 없이 도착', latency.report_task_to_pc !== null, 'timeout');
    const empVerify = await PH.page.evaluate(({ id }) => rpc('before_verify_task', { p_task_id: id, p_expected_version: 2, p_result: 'verified' }), { id: emp[0].id });
    check('직원이 스스로 검증 시도 → 거부', !!empVerify.error, JSON.stringify(empVerify));

    // 9) PC: 검증 → 종결(verified)
    const pcTasks = await PC.page.evaluate(async (id) => (await sb.from('response_tasks').select('id,owner_role,status,version').eq('incident_id', id)).data, inc.id);
    const cur = await PC.page.evaluate(async (id) => (await sb.from('incidents').select('version,status').eq('id', id)).data[0], inc.id);
    const earlyClose = await PC.page.evaluate(({ id, v }) => rpc('before_close_incident', { p_incident_id: id, p_expected_version: v }), { id: inc.id, v: cur.version });
    check('검증 전 종결 시도 → 거부(모든 과제 검증 필요)', !!earlyClose.error, JSON.stringify(earlyClose));
    let allOk = true;
    for (const t of pcTasks) {
      const r = await PC.page.evaluate(({ id, v }) => rpc('before_verify_task', { p_task_id: id, p_expected_version: v, p_result: 'verified' }), { id: t.id, v: t.version });
      if (!r.data || r.data.status !== 'verified') { allOk = false; console.log('verify fail', JSON.stringify(r)); }
    }
    check('PC: 과제 3개 검증', allOk);
    const cur2 = await PC.page.evaluate(async (id) => (await sb.from('incidents').select('version,status').eq('id', id)).data[0], inc.id);
    t0 = Date.now();
    const close = await PC.page.evaluate(({ id, v }) => rpc('before_close_incident', { p_incident_id: id, p_expected_version: v, p_summary: '훈련 종료: 승인 거절, 비밀번호 변경, 세션 종료 확인' }), { id: inc.id, v: cur2.version });
    check('PC: 사건 종결 → verified', close.data && close.data.status === 'verified', JSON.stringify(close).slice(0, 200));
    latency.verified_to_phone = await waitEvent(PH.page, t0, new Function('x', `return x.table==='incidents' && x.type==='UPDATE' && x.row.id==='${inc.id}' && x.row.status==='verified'`));
    check('휴대폰: "검증 완료"가 새로고침 없이 도착', latency.verified_to_phone !== null, 'timeout');

    const ev = await PH.page.evaluate(async (id) => (await sb.from('incident_events').select('type').eq('incident_id', id).order('created_at')).data, inc.id);
    check('휴대폰: 타임라인(사건 기록) 조회', Array.isArray(ev) && ev.length >= 5, JSON.stringify(ev));
    const audit = await PC.page.evaluate(async (o) => { const r = await sb.from('audit_events').select('id').eq('org_id', o).limit(5); return { n: r.data ? r.data.length : -1, err: r.error && r.error.message }; }, orgId);
    const auditDel = await PC.page.evaluate(async (o) => { const r = await sb.from('audit_events').delete().eq('org_id', o).select(); return { n: r.data ? r.data.length : 0, err: r.error && r.error.message }; }, orgId);
    check('감사 기록은 관리자도 삭제 불가', !!auditDel.err || auditDel.n === 0, JSON.stringify({ audit, auditDel }));

    // 10) 비로그인(anon) 접근
    const anon = await browser.newContext(); await anon.route(ORIGIN + '**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>a</title>' }));
    const AP = await anon.newPage(); await AP.goto(ORIGIN); await AP.addScriptTag({ content: UMD });
    const anonRes = await AP.evaluate(async ({ url, key, id }) => {
      const sb = window.supabase.createClient(url, key, { auth: { persistSession: false } });
      const a = await sb.from('incidents').select('id').eq('id', id);
      const b = await sb.rpc('before_create_org', { p_org_name: 'x', p_display_name: 'x' });
      return { rows: a.data ? a.data.length : -1, rpcErr: !!b.error };
    }, { url: SUPABASE_URL, key: KEY, id: inc.id });
    check('로그인하지 않은 접근: 조회 0건, RPC 거부', anonRes.rows <= 0 && anonRes.rpcErr, JSON.stringify(anonRes));

    // 11) 네트워크 단절 후 재연결: 놓친 변경을 다시 읽어 상태가 맞춰짐
    await PH.ctx.setOffline(true);
    const note = await PC.page.evaluate((id) => rpc('before_add_note', { p_incident_id: id, p_body: '[훈련] 재연결 시험 메모' }), inc.id);
    await PH.page.waitForTimeout(1500);
    await PH.ctx.setOffline(false);
    const after = await PH.page.waitForFunction(async (id) => {
      try { const r = await sb.from('incident_events').select('type').eq('incident_id', id); return r.data && r.data.some(e => e.type === 'note') ? true : null; } catch { return null; }
    }, inc.id, { timeout: 20000, polling: 500 }).then(() => true).catch(() => false);
    check('휴대폰: 오프라인 동안의 변경을 재연결 후 다시 읽어 반영', !note.error && after, JSON.stringify(note).slice(0, 160));
  } catch (e) {
    check('예외 없이 완료', false, e.stack || String(e));
  } finally {
    await browser.close();
  }
  const ms = Object.values(latency).filter(v => typeof v === 'number');
  console.log('\n지연(ms, 실서버, 이 컨테이너 → Supabase):', JSON.stringify(latency));
  console.log(`\n${ok} / ${ok + fail} 통과`);
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'reports', 'live_sync.json'), JSON.stringify({
    started, finished: new Date().toISOString(), passed: ok, total: ok + fail, latency_ms: latency,
    latency_max_ms: ms.length ? Math.max(...ms) : null, lines,
    note: '측정 환경: 클라우드 컨테이너의 Chromium 두 컨텍스트 → 실제 Supabase. 실제 휴대폰 네트워크 값이 아닙니다.',
  }, null, 2));
  process.exit(fail ? 1 : 0);
})();
