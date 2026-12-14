// BEFORE Mobile — Playwright e2e (mock 백엔드, iPhone 13 에뮬레이션)
// 실행: node tests/e2e/mobile_mock.js   (dev 서버가 없으면 tools/dev_server.sh 8090을 직접 띄움)
// 확인: 참여, 유형×의도 결과(질문 1·주 행동 1), 노출 선택→계획 변화, 보고 저장, 오프라인 '전송 대기'→재연결 후 1건만,
//       '안전합니다' 문구 없음, axe(wcag2a/2aa/21aa/22aa) 위반 0, 키보드만으로 검토, CSP 위반 없음, 서비스워커 등록.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PORT = process.env.PORT || '8090';
const BASE = process.env.BASE || `http://127.0.0.1:${PORT}`;
const SHOTS = path.join(ROOT, 'reports/screens');
const AXE = fs.readFileSync(path.join(ROOT, 'app/tests/axe.min.js'), 'utf8');
const MOBILE = (as, extra = '') => `${BASE}/m/?backend=mock&as=${as}${extra}`;
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function ensureServer() {
  const up = async () => { try { const r = await fetch(`${BASE}/m/`); return r.ok; } catch { return false; } };
  if (await up()) return null;
  const p = spawn('bash', [path.join(ROOT, 'tools/dev_server.sh'), PORT], { stdio: 'ignore', detached: true });
  p.unref();
  for (let i = 0; i < 40; i++) { if (await up()) return p; await sleep(250); }
  throw new Error('dev server did not start');
}

const axeSeen = new Map();
async function audit(page, screen) {
  // 1) '안전합니다' 금지 문구
  const text = await page.evaluate(() => document.body.innerText);
  if (/안전합니다|정상입니다/.test(text)) check(`문구: '안전합니다/정상입니다' 없음 (${screen})`, false, '발견');
  // 2) axe
  await page.evaluate(AXE_SRC => { if (!window.axe) { const s = document.createElement('script'); s.textContent = AXE_SRC; document.head.append(s); } }, AXE);
  const res = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, target: v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ') }));
  });
  axeSeen.set(screen, res);
  check(`axe 0건 (${screen})`, res.length === 0, res.map(v => `${v.id}×${v.n} [${v.target}]`).join('; '));
}
async function shot(page, screen, { full = false, toasts = false } = {}) {
  // 앞 단계에서 남은 토스트가 화면을 가리지 않게(토스트 자체를 보여 줄 때만 남김)
  if (!toasts) await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, `mobile-${screen}.png`), fullPage: full });
}
async function h1Focused(page) {
  return page.evaluate(() => document.activeElement && document.activeElement.tagName === 'H1');
}
async function tabTo(page, predicateSrc, max = 30) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const ok = await page.evaluate(src => { const el = document.activeElement; return !!el && new Function('el', `return (${src})(el)`)(el); }, predicateSrc);
    if (ok) return true;
  }
  return false;
}

(async () => {
  const server = await ensureServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, bypassCSP: true, serviceWorkers: 'block', locale: 'ko-KR' });
  const errors = [];
  try {
    /* ---------- 0. 조직 만들기(보안 담당자, mock) ---------- */
    const admin = await ctx.newPage();
    admin.on('pageerror', e => errors.push(`admin: ${e.message}`));
    await admin.goto(MOBILE('admin'));
    const org = await admin.evaluate(async () => {
      const { createBackend } = await import('/shared/data.js');
      const be = createBackend({ mode: 'mock' });
      window.__be = be;
      await be.ready();
      return be.createOrg('하루마켓(가상)', '보안팀 지수');
    });
    const empCode = org.employee_code || org.employeeCode;
    check('mock 조직 생성(초대 코드 받음)', !!empCode, `org=${org.name}`);
    const A = (fn, ...args) => admin.evaluate(([f, a]) => window.__be[f](...a), [fn, args]);

    /* ---------- 1. 참여 ---------- */
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`minji: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(MOBILE('minji', '#/join'));
    await page.waitForSelector('#join-code');
    await page.fill('#join-code', 'ZZZZZZZZ');
    await page.fill('#join-name', '민지');
    await page.click('button[form="join-form"]');
    await page.waitForSelector('.m-inline-error:has-text("코드를 찾지 못했어요")', { timeout: 5000 }).then(() => check('참여: 틀린 코드 안내', true)).catch(() => check('참여: 틀린 코드 안내', false));
    await page.goto(MOBILE('minji', `&join=${empCode}`));
    await page.waitForSelector('#join-code');
    check('참여: ?join=CODE 자동 채움', (await page.inputValue('#join-code')) === empCode.toUpperCase());
    await audit(page, 'join');
    await shot(page, 'join');
    await page.fill('#join-name', '민지');
    await page.click('button[form="join-form"]');
    await page.waitForSelector('.m-joined', { timeout: 5000 });
    const joinedText = await page.textContent('.m-joined');
    check('참여: 서버가 준 조직 이름·역할 표시', joinedText.includes('하루마켓') && joinedText.includes('직원'), joinedText.trim());
    check('참여: 주소에서 join 코드 제거', !page.url().includes('join='));
    await audit(page, 'joined');
    await page.click('.m-dock a:has-text("시작하기")');
    await page.waitForURL(/#\/today$/);
    await page.waitForSelector('.m-scenarios');
    check('오늘: 라우트 이동 시 h1 포커스', await h1Focused(page));
    check('오늘: 연결 상태 표시', (await page.locator('#conn .conn').count()) === 1, await page.textContent('#conn'));
    check('오늘: 빈 상태 + 행동 하나', (await page.locator('.state-block .btn').count()) === 1);
    await audit(page, 'today-empty');
    await shot(page, 'today-empty');

    /* ---------- 2. 유형 × 의도: 질문 1개, 주 행동 1개 ---------- */
    const kinds = ['login_approval', 'mfa_code', 'app_permission', 'consent', 'message', 'other'];
    const intents = ['initiated', 'not_initiated', 'unsure'];
    let matrixOk = 0, matrixFail = [];
    for (const k of kinds) for (const it of intents) {
      await page.evaluate(() => sessionStorage.clear());
      await page.goto(MOBILE('minji', '#/review'));
      await page.click(`.choices [data-value="${k}"]`);
      await page.click('.m-dock .btn--primary');
      await page.waitForSelector('h1:has-text("요청 내용")');
      await page.click('.m-dock .btn--primary');
      await page.waitForSelector('h1:has-text("직접 하던")');
      await page.click(`.choices [data-value="${it}"]`);
      await page.click('.m-dock .btn--primary');
      await page.waitForURL(/#\/review\/result$/);
      await page.waitForSelector('.m-question');
      const q = await page.locator('.m-question').count();
      const qText = (await page.textContent('.m-question__text')).trim();
      const prim = await page.locator('.btn--primary:visible').count();
      const lvl = await page.locator('.m-verdict .badge').count();
      const body = await page.evaluate(() => document.body.innerText);
      const ok = q === 1 && qText.length > 0 && prim === 1 && lvl === 1 && !/안전합니다/.test(body);
      if (ok) matrixOk++; else matrixFail.push(`${k}/${it}: q=${q} prim=${prim} lvl=${lvl}`);
      if (k === 'login_approval' && it === 'initiated') { await audit(page, 'result-consistent'); }
    }
    check(`결과: 유형×의도 ${kinds.length * intents.length}가지 모두 질문 1·주 행동 1·수준 배지 1`, matrixOk === 18, `${matrixOk}/18 ${matrixFail.join('; ')}`);

    /* ---------- 3. 시연 경로(§9): 시나리오 → 안 했어요 → 불일치 → 노출 → 보고 ---------- */
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(MOBILE('minji', '#/today'));
    await page.click('.m-scenario[data-scenario="login-0214"]');
    await page.waitForSelector('h1:has-text("요청 내용")');
    check('검토 2단계: 시나리오 미리 채움', (await page.inputValue('#f-service')).includes('하루마켓'));
    check('검토 2단계: 훈련 표시', (await page.locator('.badge--training').count()) >= 1);
    await audit(page, 'review-2');
    await shot(page, 'review-2');
    await page.click('.m-dock .btn--primary');
    await page.waitForSelector('h1:has-text("직접 하던")');
    await page.click('.choices [data-value="not_initiated"]');
    await audit(page, 'review-3');
    await shot(page, 'review-3');
    await page.click('.m-dock .btn--primary');
    await page.waitForSelector('.m-verdict');
    const lvText = await page.textContent('.m-verdict .badge');
    check('결과: 불일치 수준(아이콘+문구)', /의도와 다름/.test(lvText) && (await page.locator('.m-verdict .badge svg').count()) === 1, lvText);
    check('결과: 권장 행동이 하단 고정 주 버튼', (await page.textContent('.m-dock .btn--primary')).includes('거부'));
    check('결과: 보고하지 않고 닫기 제공', (await page.locator('.m-dock button:has-text("보고하지 않고 닫기")').count()) === 1);
    await audit(page, 'result');
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'result');
    await page.click('.m-details summary');
    check('결과: 자세한 근거에 관찰/추론 구분', (await page.locator('.m-signal').count()) >= 2 && /직접 본 것|추론/.test(await page.textContent('.m-details')));
    await audit(page, 'result-details');
    await shot(page, 'result-details');
    await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(400); // 색 전환(200ms)이 끝난 뒤 axe·스크린샷
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'result-dark', { full: false });
    await audit(page, 'result-dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.click('.m-dock .btn--primary');
    await page.waitForURL(/#\/exposure$/);
    await page.waitForSelector('.m-plan-preview .m-task');
    const rules = async () => page.$$eval('.m-plan-preview [data-rule]', els => els.map(e => e.dataset.rule).join(','));
    const r0 = await rules();
    await page.click('.chips [data-value="financial"]');
    const r1 = await rules();
    const countText1 = await page.textContent('.m-plan-preview .m-section__head');
    await page.click('.chips [data-value="none"]');
    const pressed = await page.$$eval('.chips [aria-pressed="true"]', els => els.map(e => e.dataset.value));
    check('노출: 없어요는 배타 선택', pressed.length === 1 && pressed[0] === 'none', pressed.join(','));
    const r2text = await page.textContent('.m-plan-preview .m-section__head');
    check('노출: 선택에 따라 계획이 달라짐', r0 !== r1 || countText1 !== r2text, `${r0} → ${r1} | ${countText1} / ${r2text}`);
    await page.click('.chips [data-value="password"]');
    check('노출: 외부 조치 없음 안내', /외부 조치가 되지는 않아요/.test(await page.textContent('main')));
    await audit(page, 'exposure');
    await shot(page, 'exposure');
    await page.click('.m-dock [data-action="report"]');
    await page.waitForSelector('.save-state[data-state="saved"]', { timeout: 5000 }).then(() => check('보고: 서버 응답 후 "서버에 저장됨"', true)).catch(() => check('보고: 서버 응답 후 "서버에 저장됨"', false));
    await page.waitForURL(/#\/incident\//, { timeout: 5000 });
    const incidentId = page.url().split('#/incident/')[1];
    await page.waitForSelector('.pipeline');
    check('사건: 파이프라인 5단계', (await page.locator('.pipeline__step').count()) === 5);
    check('사건: 확인 대기 상태', /보안팀 확인을 기다리고 있어요/.test(await page.textContent('main')));
    await audit(page, 'incident-reported');
    await shot(page, 'incident-reported');

    /* ---------- 4. 보안 담당자: 확인 → 계획 전달 → 실시간 도착 ---------- */
    let inc = await A('getIncident', incidentId);
    await A('acknowledge', incidentId, inc.version);
    await page.waitForSelector('.m-who:has-text("지수")', { timeout: 5000 }).then(() => check('사건: 확인한 사람 이름(실시간)', true)).catch(async () => check('사건: 확인한 사람 이름(실시간)', false, await page.textContent('main')));
    inc = await A('getIncident', incidentId);
    const planTasks = await admin.evaluate(async () => {
      const eng = await import('/shared/engine.js');
      return eng.planFor({ kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', exposures: [{ code: 'password', certainty: 'suspected' }] }).slice(0, 4);
    });
    await A('sendPlan', incidentId, inc.version, planTasks, '민지님, 알려 주셔서 고마워요. 아래 두 가지만 먼저 해 주세요.');
    await page.waitForSelector('.m-task button:has-text("했어요")', { timeout: 6000 }).then(() => check('사건: 계획 실시간 도착(했어요 버튼)', true)).catch(() => check('사건: 계획 실시간 도착(했어요 버튼)', false));
    const toastSeen = await page.waitForSelector('.toast:has-text("대응 계획")', { timeout: 3000 }).then(() => true).catch(() => false);
    check('사건: 계획 도착 토스트', toastSeen);
    check('사건: 보안팀 메시지 표시', /알려 주셔서 고마워요/.test(await page.textContent('main')));
    await audit(page, 'incident-plan');
    await shot(page, 'incident-plan', { toasts: true });

    // 메모: 개인정보 형태는 보내기 전에 가림
    await page.fill('#note-body', '어제 010-9876-5432 번호로도 전화가 왔었어요.');
    await page.click('button:has-text("메모 보내기")');
    await page.waitForSelector('.timeline__quote:has-text("●●●")', { timeout: 5000 }).then(() => check('메모: 서버 저장 후 타임라인, 전화번호 가림', true)).catch(() => check('메모: 서버 저장 후 타임라인, 전화번호 가림', false));
    check('메모: 원래 번호가 화면·저장 어디에도 없음', !(await page.textContent('main')).includes('9876-5432'));

    // 했어요 → 되돌리기 → 했어요
    const empCount = await page.locator('.m-task button:has-text("했어요")').count();
    await page.locator('.m-task button:has-text("했어요")').first().click();
    await page.waitForSelector('.m-task button:has-text("되돌리기")', { timeout: 4000 });
    check('과제: 했어요 → 되돌리기 가능', true);
    await page.locator('.m-task button:has-text("되돌리기")').first().click();
    await page.waitForFunction(n => document.querySelectorAll('.m-task button').length && [...document.querySelectorAll('.m-task button')].filter(b => b.textContent.includes('했어요')).length === n, empCount, { timeout: 4000 })
      .then(() => check('과제: 되돌리기 후 다시 할 일', true)).catch(() => check('과제: 되돌리기 후 다시 할 일', false));
    for (let i = 0; i < empCount; i++) {
      const before = await page.locator('.m-task button:has-text("했어요")').count();
      await page.locator('.m-task button:has-text("했어요")').first().click();
      await page.waitForFunction(n => [...document.querySelectorAll('.m-task button')].filter(b => b.textContent.includes('했어요')).length < n, before, { timeout: 4000 }).catch(() => {});
    }
    inc = await A('getIncident', incidentId);
    check('과제: 모두 했어요 → 사건 employee_reported', inc.status === 'employee_reported', inc.status);

    // 충돌: 오래된 버전으로 보고하면 conflict 처리
    const stale = await page.evaluate(async id => {
      // 앱이 쓰는 백엔드와 같은 mock 저장소: 일부러 오래된 version으로 보고
      const { createBackend } = await import('/shared/data.js');
      const be = createBackend({ mode: 'mock' }); await be.ready();
      const ts = await be.listTasks(id); const t = ts.find(x => x.owner_role === 'employee');
      try { await be.reportTask(t.id, t.version - 1, false, null); return 'no-error'; } catch (e) { return e.code; }
    }, incidentId);
    check('충돌: 오래된 version → conflict 오류 코드', stale === 'conflict', stale);

    // 검증·종결
    const tasks = await A('listTasks', incidentId);
    for (const t of tasks) {
      const cur = (await A('listTasks', incidentId)).find(x => x.id === t.id);
      if (cur.status !== 'verified' && cur.status !== 'not_applicable') await A('verifyTask', t.id, cur.version, 'verified', null);
    }
    inc = await A('getIncident', incidentId);
    await A('closeIncident', incidentId, inc.version, '비밀번호를 바꾸고 다른 기기 로그인을 모두 끊었어요. 추가 피해는 찾지 못했어요.');
    await page.waitForSelector('.m-relief', { timeout: 6000 }).then(() => check('사건: 검증 완료 안도 화면(실시간)', true)).catch(() => check('사건: 검증 완료 안도 화면(실시간)', false));
    await audit(page, 'incident-verified');
    await page.locator('.m-relief').scrollIntoViewIfNeeded();
    await shot(page, 'incident-verified');

    /* ---------- 5. 기록 ---------- */
    await page.goto(MOBILE('minji', '#/history'));
    await page.waitForSelector('.m-row');
    check('기록: 내 사건 목록', (await page.locator('.m-row').count()) >= 1);
    await audit(page, 'history');
    await shot(page, 'history');

    /* ---------- 6. 오프라인 보고: 전송 대기 → 재연결 → 중복 없음 ---------- */
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(MOBILE('minji', '#/today'));
    await page.click('.m-scenario[data-scenario="mfa-call"]');
    await page.waitForSelector('h1:has-text("요청 내용")');
    await page.click('.m-dock .btn--primary');
    await page.click('.choices [data-value="not_initiated"]');
    await page.click('.m-dock .btn--primary');
    await page.waitForSelector('.m-verdict');
    await page.click('.m-dock .btn--primary');
    await page.waitForURL(/#\/exposure$/);
    const crid = await page.evaluate(() => JSON.parse(sessionStorage.getItem('before.m.draft.v1')).crid);
    await ctx.setOffline(true);
    await page.click('.m-dock [data-action="report"]');
    const pendingOk = await page.waitForSelector('.save-state[data-state="pending"]', { timeout: 5000 }).then(() => true).catch(() => false);
    const savedWhileOffline = await page.locator('.save-state[data-state="saved"]').count();
    check('오프라인: "전송 대기" 표시, "서버에 저장됨" 아님', pendingOk && savedWhileOffline === 0, await page.textContent('.m-dock'));
    check('오프라인: 오프라인 띠', (await page.locator('.banner--offline').count()) === 1);
    await audit(page, 'report-pending');
    await shot(page, 'report-pending', { full: false });
    await page.click('.m-dock button:has-text("지금 다시 보내기")').catch(() => {});
    await sleep(400);
    await ctx.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    const sent = await page.waitForURL(/#\/incident\//, { timeout: 10000 }).then(() => true).catch(() => false);
    check('오프라인: 재연결 후 자동 전송 → 사건 화면', sent, page.url());
    const all = await A('listIncidents', org.org_id);
    const same = all.filter(i => i.client_request_id === crid);
    check('오프라인: 같은 보고 1건만(중복 없음)', same.length === 1, `count=${same.length}`);

    /* ---------- 7. 오늘(사건 있음 + 지금 할 일 최대 3개) ---------- */
    const off = same[0];
    if (off) {
      await A('acknowledge', off.id, off.version);
      const cur = await A('getIncident', off.id);
      const many = await admin.evaluate(async () => {
        const eng = await import('/shared/engine.js');
        return eng.planFor({ kind: 'mfa_code', intent: 'not_initiated', level: 'mismatch', exposures: [{ code: 'financial', certainty: 'suspected' }, { code: 'password', certainty: 'suspected' }] }).filter(t => t.owner_role === 'employee').slice(0, 5);
      });
      await A('sendPlan', off.id, cur.version, many, '');
    }
    await page.goto(MOBILE('minji', '#/today'));
    await page.waitForSelector('.m-case');
    await page.waitForSelector('.m-todo', { timeout: 5000 }).catch(() => {});
    const todoN = await page.locator('.m-todo').count();
    const more = await page.locator('a:has-text("할 일"):has-text("더 보기")').count();
    check('오늘: 지금 할 일 최대 3개 + 더 보기', todoN === 3 && more === 1, `todo=${todoN} more=${more}`);
    check('오늘: 요약 h1', /지금 할 일이 \d+개 있어요/.test(await page.textContent('h1')), await page.textContent('h1'));
    await audit(page, 'today');
    await shot(page, 'today');

    /* ---------- 8. 키보드만으로 검토 ---------- */
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(MOBILE('minji', '#/review'));
    await page.waitForSelector('.choices');
    let kb = await tabTo(page, `el => el.getAttribute('role') === 'radio'`);
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); // → 의심 메시지
    const kindPicked = await page.evaluate(() => document.activeElement.dataset.value);
    kb = kb && kindPicked === 'message';
    kb = kb && await tabTo(page, `el => el.textContent.trim() === '다음'`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('h1:has-text("요청 내용")');
    kb = kb && await h1Focused(page);
    kb = kb && await tabTo(page, `el => el.tagName === 'TEXTAREA'`);
    await page.keyboard.type('택배 주소가 잘못됐어요. 010-1234-5678로 연락 주세요. http://example.invalid/a');
    const preview = await page.textContent('.m-mask-preview');
    check('검토: 자유 입력 마스킹 미리보기(●●●)', preview.includes('●●●') && !preview.includes('1234-5678'), preview);
    kb = kb && await tabTo(page, `el => el.textContent.trim() === '다음'`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('h1:has-text("직접 하던")');
    kb = kb && await tabTo(page, `el => el.getAttribute('role') === 'radio'`);
    await page.keyboard.press('ArrowDown'); // → not_initiated
    kb = kb && await tabTo(page, `el => el.textContent.trim() === '결과 보기'`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.m-verdict');
    kb = kb && await h1Focused(page);
    kb = kb && await tabTo(page, `el => el.classList.contains('btn--primary')`, 40);
    await page.keyboard.press('Enter');
    const kbEnd = await page.waitForURL(/#\/exposure$/, { timeout: 4000 }).then(() => true).catch(() => false);
    check('키보드만으로 검토 1→2→3→결과→노출', kb && kbEnd);
    const stored = await page.evaluate(() => JSON.parse(sessionStorage.getItem('before.m.draft.v1')).request.text);
    check('검토: 저장되는 문구는 마스킹됨', stored && !stored.includes('1234-5678'), stored);

    /* ---------- 9. 포커스·터치 타깃 ---------- */
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a.btn, .chip, .m-tab, [role=radio]')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).filter(r => r.height < 44 || r.width < 44).length);
    check('터치 타깃 44px 이상(노출 화면)', small === 0, `작은 것 ${small}개`);
  } catch (e) {
    check('예외 없이 끝까지 실행', false, e.stack || String(e));
  }

  /* ---------- 10. CSP·서비스워커(실제 CSP 적용, SW 허용) ---------- */
  try {
    const ctx2 = await browser.newContext({ ...devices['iPhone 13'], locale: 'ko-KR' });
    const p2 = await ctx2.newPage();
    const csp = [];
    p2.on('console', m => { if (/Content Security Policy|Refused to/.test(m.text())) csp.push(m.text()); });
    await p2.goto(MOBILE('cspcheck', '#/join'));
    await p2.waitForSelector('#join-code');
    await sleep(800);
    check('CSP 위반 없음(join 화면)', csp.length === 0, csp.slice(0, 2).join(' | '));
    const reg = await p2.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('./'); return r ? r.scope : null; });
    check('서비스워커 등록(scope ./ → /m/)', !!reg && reg.endsWith('/m/'), reg || 'none');
    const man = await p2.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    check('manifest: 이름·scope·display', man.name === 'BEFORE Mobile' && man.short_name === 'BEFORE' && man.scope === './' && man.display === 'standalone');
    const iconStatus = await p2.evaluate(async icons => Promise.all(icons.map(async i => (await fetch(i.src)).status)), man.icons);
    const touch = await p2.evaluate(async () => (await fetch(document.querySelector('link[rel=apple-touch-icon]').href)).status);
    check('manifest 아이콘·apple-touch-icon(../shared/brand/) 응답 200', iconStatus.every(x => x === 200) && touch === 200, `${iconStatus.join(',')} / ${touch}`);
    // 실제 백엔드에 v3 스키마가 없을 때(not_ready): Supabase 응답을 PGRST202로 흉내
    const p3 = await ctx2.newPage();
    await p3.route(/supabase\.co/, r => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'PGRST202', message: 'Could not find the function in the schema cache' }) }));
    await p3.goto(`${BASE}/m/`);
    const nr = await p3.waitForSelector('h1:has-text("서버를 준비하고 있어요")', { timeout: 15000 }).then(() => true).catch(() => false);
    const nrLink = nr ? await p3.getAttribute('a:has-text("백업 시연 모드로 열기")', 'href') : null;
    check('not_ready: 서버 준비 중 화면 + 백업 모드 링크', nr && /backend=mock/.test(nrLink || ''), nrLink || '');
    if (nr) await shot(p3, 'not-ready');
    await ctx2.close();
  } catch (e) { check('CSP·서비스워커 검사', false, e.message); }

  check('페이지 오류(pageerror) 없음', errors.filter(e => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|ERR_INTERNET/.test(e)).length === 0, errors.slice(0, 5).join(' | '));
  await browser.close();
  if (server) try { process.kill(-server.pid); } catch { /* 이미 종료 */ }

  const pass = results.filter(r => r.ok).length;
  console.log(`\n${pass === results.length ? 'PASS' : 'FAIL'}  ${pass} / ${results.length} 통과`);
  fs.writeFileSync(path.join(ROOT, 'reports/mobile_mock_result.json'), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results, axe: Object.fromEntries(axeSeen) }, null, 2));
  process.exit(pass === results.length ? 0 : 1);
})();
