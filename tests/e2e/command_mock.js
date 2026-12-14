// BEFORE Command — mock 백엔드 E2E (Playwright + axe-core)
// 실행: node tests/e2e/command_mock.js   (개발 서버가 없으면 tools/dev_server.sh 8090을 띄움)
// 범위: 조직 만들기 → 초대 코드 → 직원 보고(같은 브라우저 컨텍스트의 두 번째 탭) → 실시간 도착 →
//       확인(키보드) → 관계망 → 계획 보내기(키보드) → 직원 조치 보고 → 검증 → 종결 → 구성원(코드 재발급·내보내기)
//       + axe(wcag2a/aa/21aa/22aa) 0건 + CSP 위반·페이지 오류 0건 + not_ready/연결 오류 화면.
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PORT = Number(process.env.PORT || 8090);
const BASE = process.env.BASE || `http://127.0.0.1:${PORT}`;
const SHOTS = path.join(ROOT, 'reports/screens');
const AXE = fs.readFileSync(path.join(ROOT, 'app/tests/axe.min.js'), 'utf8');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  return !!ok;
}
async function step(name, fn) {
  try {
    const r = await fn();
    if (r && typeof r === 'object') return check(name, !!r.ok, r.detail || '');
    return check(name, r !== false && r != null, typeof r === 'string' ? r : '');
  }
  catch (e) { return check(name, false, String(e && e.message || e).split('\n')[0].slice(0, 300)); }
}

function ping(url) {
  return new Promise(res => { const r = http.get(url, x => { x.resume(); res(x.statusCode < 500); }); r.on('error', () => res(false)); r.setTimeout(1500, () => { r.destroy(); res(false); }); });
}
async function ensureServer() {
  if (await ping(`${BASE}/command/`)) return null;
  const p = spawn('bash', [path.join(ROOT, 'tools/dev_server.sh'), String(PORT)], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 250)); if (await ping(`${BASE}/command/`)) return p; }
  throw new Error('dev server did not start');
}

async function axeCheck(page, label) {
  await page.evaluate(AXE);
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return res.violations.map(v => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`);
  });
  return check(`axe 0건 · ${label}`, r.length === 0, r.join(' ; '));
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `command-${name}.png`), fullPage: false });

(async () => {
  const server = await ensureServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const cspErrors = []; const pageErrors = [];
  const watch = (p, tag) => {
    p.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) cspErrors.push(`${tag}: ${t.slice(0, 160)}`); });
    p.on('pageerror', e => pageErrors.push(`${tag}: ${String(e.message).slice(0, 200)}`));
  };
  const admin = await ctx.newPage(); watch(admin, 'admin');
  const URL_ADMIN = `${BASE}/command/?backend=mock&as=admin`;

  try {
    /* ---------- 1. 시작: 훈련 조직 만들기 ---------- */
    await admin.goto(URL_ADMIN, { waitUntil: 'domcontentloaded' });
    await step('시작 화면 표시(조직 없음 → #/setup)', async () => {
      await admin.waitForSelector('#setup-create', { timeout: 8000 });
      return (await admin.inputValue('#setup-org')) === '하루마켓 보안팀 (훈련)';
    });
    await step('훈련 배지·백업 모드 띠 표시', async () => {
      const t = await admin.textContent('.topbar');
      const b = await admin.textContent('.cmd-shell');
      return t.includes('훈련 시나리오 · 가상 데이터') && b.includes('백업 시연 모드');
    });
    await admin.fill('#setup-name', '보안팀 지은');
    await admin.click('#setup-create');
    let empCode = '', adminCode = '';
    await step('조직 생성 → 직원 코드·QR·관리자 코드', async () => {
      await admin.waitForSelector('[data-testid="code-employee"]', { timeout: 8000 });
      await admin.waitForFunction(() => /^[A-Z0-9]{6,}$/.test(document.querySelector('[data-testid="code-employee"]')?.textContent || ''), null, { timeout: 5000 });
      empCode = (await admin.textContent('[data-testid="code-employee"]')).trim();
      adminCode = (await admin.textContent('[data-testid="code-security_admin"]')).trim();
      const qrPaths = await admin.locator('.invite__qr svg.qr path').count();
      const url = await admin.textContent('.invite__url');
      return empCode.length >= 6 && adminCode.length >= 6 && empCode !== adminCode && qrPaths === 1 && url.includes(`/m/?join=${empCode}`) ? `직원 ${empCode} · 관리자 ${adminCode}` : false;
    });
    await step('상단 바: 조직 이름 + 사용자 + 연결 상태', async () => {
      const org = await admin.textContent('.topbar__org');
      const user = await admin.textContent('.topbar__user');
      const conn = await admin.locator('.topbar .conn').count();
      return org.includes('하루마켓 보안팀 (훈련)') && user.includes('보안팀 지은') && conn === 1;
    });
    await shot(admin, 'setup');

    /* ---------- 2. 현황(빈 상태) → 사건 목록에서 대기 ---------- */
    await admin.goto(`${URL_ADMIN}#/overview`);
    await step('현황 빈 상태(가짜 숫자 없음)', async () => {
      await admin.waitForSelector('h1', { timeout: 5000 });
      const txt = await admin.textContent('#main');
      return txt.includes('아직 보고된 사건이 없어요') && (await admin.locator('.kpi').count()) === 0;
    });
    await admin.goto(`${URL_ADMIN}#/incidents`);
    await admin.waitForSelector('h1');

    /* ---------- 3. 직원 보고(두 번째 탭, 같은 컨텍스트) ---------- */
    const emp = await ctx.newPage(); watch(emp, 'mobile');
    await emp.goto(`${BASE}/m/?backend=mock&as=minji&join=${empCode}`, { waitUntil: 'domcontentloaded' });
    await emp.waitForTimeout(800);
    const reported = await emp.evaluate(async code => {
      const data = await import('/shared/data.js');
      const engine = await import('/shared/engine.js');
      const be = await data.createBackend({ mode: 'mock' });
      await be.ready();
      const j = await be.joinOrg(code, '민지');
      const sc = engine.TRAINING_SCENARIOS.find(s => s.id === 'login-0214');
      const a = engine.analyzeRequest({ kind: sc.kind, intent: sc.intent, request: sc.request });
      const crid = crypto.randomUUID();
      const inc = await be.reportIncident({
        org_id: j.org_id, orgId: j.org_id, client_request_id: crid, clientRequestId: crid,
        kind: sc.kind, intent: sc.intent, level: a.level, title: `로그인 승인 요청 · ${sc.request.service}`,
        summary: a.meaning, request: sc.request, analysis: a, exposures: ['password'],
      });
      window.__be = be; window.__org = j.org_id;
      return { org: j.org_id, role: j.role, inc: inc && (inc.id || inc.incident?.id), level: a.level };
    }, empCode);
    check('직원 참여(직원 역할) + 보고 저장', reported.role === 'employee' && !!reported.inc, JSON.stringify(reported));

    /* ---------- 4. 실시간 도착 ---------- */
    await step('사건 목록에 실시간 등장(새로 고침 없이) + 강조 + aria-live', async () => {
      await admin.waitForSelector('.inc-row', { timeout: 6000 });
      const isNew = await admin.locator('.inc-row.inc-row--new').count();
      await admin.waitForFunction(() => [...document.querySelectorAll('[data-before-live]')].some(r => r.textContent.includes('새 사건')), null, { timeout: 3000 });
      const lvl = await admin.textContent('.inc-row .inc-row__level');
      return isNew === 1 && lvl.includes('의도와 다름');
    });
    await step('레일 확인 대기 건수 1', async () => (await admin.textContent('.rail__count')).trim() === '1');
    await step('움직임 줄이기: 새 사건 등장 애니메이션 없음(배경 강조만)', async () => {
      await admin.emulateMedia({ reducedMotion: 'reduce' });
      const r = await admin.evaluate(() => {
        const a = document.createElement('a'); a.className = 'inc-row inc-row--new'; document.body.append(a);
        const cs = getComputedStyle(a); const out = { name: cs.animationName, bg: cs.backgroundColor }; a.remove(); return out;
      });
      await admin.emulateMedia({ reducedMotion: 'no-preference' });
      return { ok: r.name === 'none' && r.bg !== 'rgba(0, 0, 0, 0)', detail: JSON.stringify(r) };
    });
    await shot(admin, 'incidents');
    await axeCheck(admin, '사건 목록');
    await step('필터: 종결 → 0건, 전체 → 1건', async () => {
      await admin.click('.filters .seg__opt[data-value="verified"]');
      const none = await admin.locator('.inc-row').count();
      await admin.click('.filters .seg__opt[data-value="all"]');
      return none === 0 && (await admin.locator('.inc-row').count()) === 1;
    });

    /* ---------- 5. 사건 상세 · 키보드로 확인 ---------- */
    await admin.focus('.inc-row');
    await admin.keyboard.press('Enter');
    await admin.waitForSelector('.compare', { timeout: 6000 });
    await step('상세: 의도 ↔ 요청 비교 + 의미 + 신호(근거 표시)', async () => {
      const c = await admin.textContent('.compare');
      const sig = await admin.locator('.signal').count();
      const basis = await admin.locator('.signal .basis').count();
      return c.includes('하지 않았어요') && c.includes('의도와 다름') && c.includes('로그인 승인 요청') && sig > 0 && basis === sig && (await admin.locator('.meaning').count()) === 1;
    });
    await step('상세: 파이프라인 + 버전 + 타임라인(보고됨)', async () => {
      const pipe = await admin.locator('.pipeline [aria-current="step"]').count();
      const ver = await admin.textContent('.det-head__ver');
      const tl = await admin.textContent('.timeline');
      return pipe === 1 && /버전 \d+/.test(ver) && tl.includes('보고했어요') && /전|방금/.test(tl);
    });
    await shot(admin, 'detail-reported');
    await axeCheck(admin, '사건 상세(보고됨)');

    await step('키보드만으로 확인(Tab → Enter)', async () => {
      await admin.focus('.back');
      for (let i = 0; i < 400; i++) {
        await admin.keyboard.press('Tab');
        if (await admin.evaluate(() => document.activeElement?.id === 'btn-ack')) break;
      }
      if (!(await admin.evaluate(() => document.activeElement?.id === 'btn-ack'))) return false;
      await admin.keyboard.press('Enter');
      await admin.waitForFunction(() => !document.getElementById('btn-ack') && /확인함/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 5000 });
      return true;
    });

    /* ---------- 6. 관계망 ---------- */
    const graphInfo = async () => admin.evaluate(() => {
      const nodes = [...document.querySelectorAll('.graph-canvas [data-node-id]')];
      const typeOf = n => n.dataset.type || n.dataset.kind || n.dataset.col || n.dataset.column || '';
      const dash = n => { const b = n.querySelector('.g-node__box') || n; return getComputedStyle(b).strokeDasharray; };
      return nodes.map(n => ({ id: n.dataset.nodeId, type: typeOf(n), cert: n.dataset.certainty || '', dash: dash(n), label: n.textContent.trim().slice(0, 40) }));
    });
    await step('관계망: 요청·의도·노출·피해 노드 + 선 모양(의심=점선, 가능성=점)', async () => {
      await admin.waitForSelector('.graph-canvas [data-node-id]', { timeout: 5000 });
      const g = await graphInfo();
      const has = re => g.some(n => re.test(n.type) || re.test(n.id));
      const expo = g.find(n => /expo/i.test(n.type + n.id));
      const harm = g.find(n => /harm/i.test(n.type + n.id));
      const req = g.find(n => /req/i.test(n.type + n.id));
      const ok = has(/req/i) && has(/intent/i) && expo && harm
        && expo.cert === 'suspected' && /6/.test(expo.dash)
        && harm.cert === 'potential' && /^1(px)?,? /.test(harm.dash)
        && req && (req.dash === 'none' || req.dash === '');
      return { ok, detail: ok ? `노드 ${g.length}개` : `노드: ${JSON.stringify(g.slice(0, 12))}` };
    });
    await step('관계망: 노드 선택 → 근거·관련 조치 패널, 목록 전환', async () => {
      const first = admin.locator('.graph-canvas [data-node-id]').first();
      await first.click();
      const side = await admin.textContent('.graph-side');
      await admin.click('.graph-toggle .seg__opt[data-value="list"]');
      const listItems = await admin.locator('.graph-canvas .graph-list [data-node-id], .graph-canvas [role="list"] button').count();
      await admin.click('.graph-toggle .seg__opt[data-value="graph"]');
      return side.includes('관련 조치') && listItems > 0;
    });
    await step('관계망 범례: 실선·점선·점 설명', async () => { const t = await admin.textContent('.legend'); return t.includes('실선') && t.includes('점선') && t.includes('가능성'); });

    /* ---------- 7. 대응 계획(엔진 제안) · 키보드로 보내기 ---------- */
    await step('계획 제안: 담당별 묶음 + 우선순위 1(지금 바로)만 미리 선택', async () => {
      const groups = await admin.locator('.plan-group').count();
      const items = await admin.locator('.plan-item').count();
      const checked = await admin.locator('.plan-item__check:checked').count();
      return { ok: groups === 2 && items >= 3 && checked >= 1 && checked < items, detail: `제안 ${items}개 · 선택 ${checked}개` };
    });
    await step('직접 조치 추가: http 주소 거절, https 허용', async () => {
      await admin.click('#btn-add-custom');
      await admin.fill('#custom-title', '판매자센터 관리자 로그 캡처 공유');
      await admin.fill('#custom-url', 'http://example.com');
      await admin.click('#custom-add');
      const err = await admin.locator('.custom-form .field__error:not([hidden])').count();
      await admin.fill('#custom-url', 'https://example.com/help');
      await admin.click('#custom-add');
      await admin.waitForSelector('.plan-item--custom');
      return err === 1;
    });
    await step('키보드로 “직원에게 보내기” → 서버에 저장됨', async () => {
      await admin.focus('#plan-message');
      for (let i = 0; i < 20; i++) {
        await admin.keyboard.press('Tab');
        if (await admin.evaluate(() => document.activeElement?.id === 'btn-send-plan')) break;
      }
      if (!(await admin.evaluate(() => document.activeElement?.id === 'btn-send-plan'))) return false;
      await admin.keyboard.press('Enter');
      await admin.waitForSelector('#sec-tasks', { timeout: 6000 });
      const head = await admin.textContent('.det-head');
      return head.includes('조치 안내됨');
    });
    await step('과제 검증 영역: 직원 보고 ↔ 검증 분리 표시', async () => {
      const n = await admin.locator('.task').count();
      const split = await admin.locator('.task .task__split').count();
      const t = await admin.textContent('#main');
      return n >= 2 && split === n && t.includes('직원 보고') && t.includes('아직 보고 없음');
    });
    await step('관계망: 계획 후 조치(task) 노드 표시', async () => {
      const g = await graphInfo();
      const ok = g.some(n => /task/i.test(n.type + n.id));
      return { ok, detail: ok ? `노드 ${g.length}개` : JSON.stringify(g.map(x => x.type || x.id)) };
    });
    await step('클릭 대상 44px 이상(본문의 버튼·라디오·행)', async () => {
      const small = await admin.evaluate(() => [...document.querySelectorAll('#main button, #main a.btn, #main [role="radio"], #main .inc-row, .rail__link')]
        .filter(el => el.offsetParent !== null && !el.closest('.graph-list, svg')).map(el => [el.textContent.trim().slice(0, 16), Math.round(el.getBoundingClientRect().height)]).filter(([, hgt]) => hgt < 44));
      return { ok: small.length === 0, detail: JSON.stringify(small.slice(0, 6)) };
    });
    await shot(admin, 'detail-plan');
    await admin.screenshot({ path: path.join(SHOTS, 'command-detail-plan-full.png'), fullPage: true });

    /* ---------- 8. 노출 정보: 의심 → 확인됨 ---------- */
    await step('노출 정보: 비밀번호 의심 → 확인됨(관계망 실선으로)', async () => {
      const row = admin.locator('.expo', { hasText: '계정 비밀번호' });
      await row.locator('.seg__opt[data-value="confirmed"]').click();
      await admin.waitForFunction(() => [...document.querySelectorAll('.expo')].some(r => r.textContent.includes('계정 비밀번호') && r.querySelector('.seg__opt[data-value="confirmed"][aria-checked="true"]')), null, { timeout: 5000 });
      const g = await graphInfo();
      const expo = g.find(n => /expo/i.test(n.type + n.id) && n.cert === 'confirmed');
      return !!expo && (expo.dash === 'none' || expo.dash === '');
    });

    /* ---------- 9. 직원이 조치 보고(두 번째 탭) → 실시간 갱신 ---------- */
    const empDone = await emp.evaluate(async incId => {
      const be = window.__be;
      const tasks = await be.listTasks(incId);
      let n = 0;
      for (const t of tasks.filter(x => x.owner_role === 'employee')) { await be.reportTask(t.id, t.version, true, n === 0 ? '비밀번호 바꿨어요' : null); n++; }
      return n;
    }, reported.inc);
    await step('직원 조치 보고 → Command 실시간 반영(직원 조치 보고 단계)', async () => {
      await admin.waitForFunction(() => /직원 조치 보고/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 6000 });
      const t = await admin.textContent('.tasks');
      const ok = empDone > 0 && t.includes('했다고 보고함') && t.includes('비밀번호 바꿨어요');
      return { ok, detail: ok ? `직원 과제 ${empDone}개` : t.slice(0, 300) };
    });
    await shot(admin, 'detail-verify');

    /* ---------- 10. 검증 · 다시 요청 · 종결 ---------- */
    await step('다시 요청(이유 입력) → 직원 과제가 todo로', async () => {
      const b = admin.locator('.task [data-task-action="reopen"]:not([disabled])').first();
      await b.click();
      await admin.fill('dialog textarea', '로그아웃까지 해 주세요.');
      await admin.click('dialog .modal__footer .btn--primary');
      await admin.waitForFunction(() => /조치 안내됨/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 5000 });
      return true;
    });
    await emp.evaluate(async incId => {
      const be = window.__be;
      for (const t of (await be.listTasks(incId)).filter(x => x.owner_role === 'employee' && x.status === 'todo')) await be.reportTask(t.id, t.version, true, null);
    }, reported.inc);
    await admin.waitForFunction(() => /직원 조치 보고/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 6000 });
    await step('검증 버튼으로 모든 과제 마무리(해당 없음 1개 포함)', async () => {
      const na = admin.locator('.task [data-task-action="not_applicable"]:not([disabled])').last();
      if (await na.count()) { await na.click(); await admin.click('dialog .modal__footer .btn--primary'); await admin.waitForTimeout(300); }
      for (let i = 0; i < 30; i++) {
        const b = admin.locator('.task [data-task-action="verified"]:not([disabled])').first();
        if (!(await b.count())) break;
        await b.click();
        await admin.waitForTimeout(250);
      }
      const left = await admin.locator('.task [data-task-action="verified"]:not([disabled])').count();
      return left === 0 && !(await admin.locator('#btn-close').isDisabled());
    });
    await step('종결 → 검증 완료 + 타임라인 종결 기록', async () => {
      await admin.click('#btn-close');
      await admin.click('dialog .modal__footer .btn--primary');
      await admin.waitForFunction(() => /종결한 사건이에요/.test(document.querySelector('.next')?.textContent || ''), null, { timeout: 6000 });
      const tl = await admin.textContent('.timeline');
      return tl.includes('종결했어요') && tl.includes('검증했어요');
    });
    await step('요약 복사: 훈련 표시 포함, 직원 이름·받은 문구 없음', async () => {
      await admin.click('#btn-copy-summary');
      const txt = await admin.evaluate(() => navigator.clipboard.readText());
      return txt.includes('훈련 시나리오 · 가상 데이터') && !txt.includes('민지') && txt.includes('대응 과제');
    });
    await shot(admin, 'detail-closed');
    await axeCheck(admin, '사건 상세(종결)');

    /* ---------- 11. 현황: 실제 데이터 계산 ---------- */
    await admin.goto(`${URL_ADMIN}#/overview`);
    await step('현황: 오늘 검증 완료 1 · 확인 대기 0 · 중앙값 표시(n=1)', async () => {
      await admin.waitForSelector('.kpi', { timeout: 5000 });
      const kpis = await admin.locator('.kpi').allTextContents();
      const vt = kpis.find(k => k.includes('오늘 검증 완료'));
      const wa = kpis.find(k => k.includes('확인 대기'));
      const met = await admin.textContent('.metrics');
      const ok = /1건/.test(vt) && /^확인대기0건/.test(wa.replace(/\s/g, '')) && met.includes('1건 기준');
      return { ok, detail: ok ? met.replace(/\s+/g, ' ') : `${kpis.join('|')} / ${met}` };
    });
    await shot(admin, 'overview');
    await axeCheck(admin, '현황');

    /* ---------- 12. 구성원: 코드 재발급 · 내보내기 ---------- */
    await admin.goto(`${URL_ADMIN}#/members`);
    await step('구성원: 민지(직원) + 나(보안 담당자)', async () => {
      await admin.waitForSelector('.member', { timeout: 5000 });
      const t = await admin.textContent('.members');
      return t.includes('민지') && t.includes('보안팀 지은 (나)');
    });
    await axeCheck(admin, '구성원');
    await shot(admin, 'members');
    await step('직원 코드 새로 만들기(확인 창)', async () => {
      const before = (await admin.textContent('[data-testid="code-employee"]')).trim();
      await admin.click('#rotate-employee');
      await admin.click('dialog .modal__footer .btn--primary');
      await admin.waitForFunction(b => (document.querySelector('[data-testid="code-employee"]')?.textContent || '').trim() !== b, before, { timeout: 5000 });
      const after = (await admin.textContent('[data-testid="code-employee"]')).trim();
      return after !== before && /^[A-Z0-9]{6,}$/.test(after) ? `${before} → ${after}` : false;
    });
    await step('직원 내보내기(확인 창) → 목록에서 사라짐', async () => {
      await admin.click('.member button.btn--danger-quiet');
      await admin.click('dialog .modal__footer .btn--danger-quiet');
      await admin.waitForFunction(() => !document.querySelector('.members')?.textContent.includes('민지'), null, { timeout: 5000 });
      return true;
    });

    /* ---------- 13. 관리자 코드로 다른 PC 참여 ---------- */
    await step('관리자 코드로 두 번째 PC 참여 → 같은 조직 사건 보임', async () => {
      const pc2 = await ctx.newPage(); watch(pc2, 'pc2');
      await pc2.goto(`${BASE}/command/?backend=mock&as=admin2#/setup`);
      await pc2.waitForSelector('#setup-code', { timeout: 6000 });
      await pc2.fill('#setup-code', adminCode);
      await pc2.fill('#setup-join-name', '보안팀 도윤');
      await pc2.click('#setup-join');
      await pc2.waitForFunction(() => /하루마켓 보안팀/.test(document.querySelector('.topbar__org')?.textContent || ''), null, { timeout: 6000 });
      await pc2.goto(`${BASE}/command/?backend=mock&as=admin2#/incidents`);
      await pc2.waitForSelector('.inc-row', { timeout: 6000 });
      await pc2.close();
      return true;
    });

    /* ---------- 14. 실서버(v3 미적용) → not_ready/오류 화면 ---------- */
    await step('실서버 모드: 서버 준비 중/연결 오류 안내 + 백업 모드 링크', async () => {
      const p = await ctx.newPage();
      await p.goto(`${BASE}/command/`, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => /서버가 아직 준비 중이에요|연결하지 못했어요|보안팀 화면을 준비해요/.test(document.querySelector('#main')?.textContent || ''), null, { timeout: 15000 });
      const t = await p.textContent('#main');
      const link = await p.locator('a[href*="backend=mock"]').count();
      await p.screenshot({ path: path.join(SHOTS, 'command-not-ready.png') });
      await p.close();
      if (/보안팀 화면을 준비해요/.test(t)) return '실서버가 응답함(v3 적용됨) — 시작 화면 표시';
      return link > 0;
    });

    check('CSP 위반 0건', cspErrors.length === 0, cspErrors.slice(0, 3).join(' | '));
    check('페이지 오류 0건', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    check('예상치 못한 오류', false, String(e && e.stack || e).slice(0, 500));
    try { await shot(admin, 'error'); } catch { /* 무시 */ }
  } finally {
    await browser.close();
    if (server) try { process.kill(-server.pid); } catch { /* 무시 */ }
  }
  const pass = results.filter(r => r.ok).length;
  console.log(`\n${pass === results.length ? 'PASS' : 'FAIL'} · ${pass} / ${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
})();
