// BEFORE — 통합 E2E (Mobile + Command, mock 백엔드, Playwright + axe-core)
// 실행: node tests/e2e/before_mock.js   (개발 서버가 없으면 tools/dev_server.sh 8090을 띄움, PORT=…로 변경)
// 한 브라우저 컨텍스트 · 두 페이지: PC(1440×900) /command/?backend=mock&as=admin, 휴대폰(390×844, 터치 에뮬레이션) /m/?backend=mock&as=minji
// ARCHITECTURE §9 1~9 + 검증·종결을 키보드로 진행하고, 기기 사이 변경이 새로 고침 없이 반영되는지와 구간별 지연(ms)을 잰다.
// 지연 수치는 "mock 모드(같은 브라우저, BroadcastChannel)" 값이다. 실제 Supabase Realtime 지연이 아니다.
// 추가: 중복 보고(두 번 누름·재전송) 1건, 오프라인 '전송 대기' → 재연결 후 1건, 두 관리자 화면의 버전 충돌,
//       직원 권한(관리자 화면·관리자 작업 거부), ?join=CODE 딥 링크, 새로 고침 후 유지, 모든 화면 axe, 움직임 줄이기, 다크 모드 스크린샷.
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
const PC_URL = (as = 'admin', hash = '') => `${BASE}/command/?backend=mock&as=${as}${hash}`;
const M_URL = (as = 'minji', extra = '') => `${BASE}/m/?backend=mock&as=${as}${extra}`;
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const latencies = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail || '') });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  return !!ok;
}
async function step(name, fn) {
  try {
    const r = await fn();
    if (r && typeof r === 'object') return check(name, !!r.ok, r.detail || '');
    return check(name, r !== false && r != null, typeof r === 'string' ? r : '');
  } catch (e) { return check(name, false, String(e && e.message || e).split('\n')[0].slice(0, 300)); }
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

const axeSeen = {};
async function axe(page, label) {
  await page.evaluate(src => { if (!window.axe) (0, eval)(src); }, AXE);
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return res.violations.map(v => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`);
  });
  axeSeen[label] = r;
  const body = await page.evaluate(() => document.body.innerText);
  if (/안전합니다|정상입니다/.test(body)) check(`문구 금지어 없음 · ${label}`, false, '안전합니다/정상입니다 발견');
  return check(`axe 0건 · ${label}`, r.length === 0, r.join(' ; '));
}
async function shot(page, name, { full = false } = {}) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `before-${name}.png`), fullPage: full });
}
/** Tab만 눌러 조건에 맞는 요소로 이동 */
async function tabTo(page, pred, arg, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(([src, a]) => { const el = document.activeElement; return !!el && el !== document.body && new Function('el', 'a', `return (${src})(el, a)`)(el, a); }, [pred.toString(), arg])) return true;
  }
  throw new Error(`Tab ${max}번 안에 대상에 닿지 못함: ${pred.toString().slice(0, 80)}`);
}
/** 동작(t0) → 다른 페이지에서 조건이 참이 된 브라우저 시각까지(ms). 같은 기계 시계. */
async function hop(label, target, action, pred, arg, timeout = 8000) {
  const t0 = Date.now();
  await action();
  // pred는 조건이 참이면 Date.now()를 돌려주는 함수(CSP 때문에 문자열 eval 없이 그대로 넘김)
  const h = await target.waitForFunction(pred, arg, { polling: 'raf', timeout });
  const ms = (await h.jsonValue()) - t0;
  latencies.push({ hop: label, ms });
  console.log(`      ⏱ ${label}: ${ms} ms (mock 모드)`);
  return ms;
}
const noLongAnimations = page => page.evaluate(() => document.getAnimations().filter(a => {
  const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : {}; return (t.activeDuration || 0) > 50;
}).map(a => a.animationName || a.transitionProperty || 'anim'));

// 실시간 지연 흉내(버전 충돌 재현용): 이 페이지의 BroadcastChannel 수신을 잠시 멈췄다가 풀면 한꺼번에 전달
const BUS_PAUSE_INIT = () => {
  const Orig = window.BroadcastChannel; if (!Orig) return;
  const desc = Object.getOwnPropertyDescriptor(Orig.prototype, 'onmessage');
  window.__busPaused = false; window.__busQueue = [];
  window.__busResume = () => { window.__busPaused = false; const q = window.__busQueue.splice(0); for (const [ch, ev] of q) ch.__h && ch.__h(ev); };
  class Pausable extends Orig {
    constructor(n) { super(n); this.__h = null; desc.set.call(this, ev => { if (window.__busPaused) window.__busQueue.push([this, ev]); else if (this.__h) this.__h(ev); }); }
    set onmessage(f) { this.__h = f; }
    get onmessage() { return this.__h; }
  }
  window.BroadcastChannel = Pausable;
};

(async () => {
  const server = await ensureServer();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' });
  const csp = []; const pageErrors = [];
  const watch = (p, tag) => {
    p.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) csp.push(`${tag}: ${t.slice(0, 160)}`); });
    p.on('pageerror', e => pageErrors.push(`${tag}: ${String(e.message).slice(0, 200)}`));
  };
  const pc = await ctx.newPage(); watch(pc, 'pc');
  const phone = await ctx.newPage(); watch(phone, 'phone');
  await phone.setViewportSize({ width: 390, height: 844 });
  try {
    const cdp = await ctx.newCDPSession(phone);
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  } catch { /* 터치 에뮬레이션 불가 환경이면 마우스 클릭으로 진행 */ }
  const phoneHasTouch = () => phone.evaluate(() => navigator.maxTouchPoints > 0);

  let empCode = '', adminCode = '', incA = '', incB = '', orgId = '';
  try {
    /* ================= 0. PC: 훈련 조직 만들기 ================= */
    await pc.goto(PC_URL(), { waitUntil: 'domcontentloaded' });
    await pc.waitForSelector('#setup-create', { timeout: 8000 });
    await axe(pc, 'Command 시작(조직 만들기)');
    await pc.fill('#setup-name', '보안팀 지은');
    await pc.click('#setup-create');
    await step('PC: 조직 생성 → 직원·관리자 코드', async () => {
      await pc.waitForFunction(() => /^[A-Z0-9]{6,}$/.test(document.querySelector('[data-testid="code-employee"]')?.textContent || ''), null, { timeout: 8000 });
      empCode = (await pc.textContent('[data-testid="code-employee"]')).trim();
      adminCode = (await pc.textContent('[data-testid="code-security_admin"]')).trim();
      return empCode !== adminCode ? `직원 ${empCode} · 관리자 ${adminCode}` : false;
    });
    await axe(pc, 'Command 시작(초대 코드·QR)');
    await pc.goto(PC_URL('admin', '#/incidents'));
    await pc.waitForSelector('h1');
    await axe(pc, 'Command 사건 목록(빈 상태)');

    /* ================= 1. 휴대폰: ?join=CODE 딥 링크 · 키보드로 참여 ================= */
    await phone.goto(M_URL('minji', `&join=${empCode}`));
    await phone.waitForSelector('#join-code');
    check('휴대폰: 터치 에뮬레이션(maxTouchPoints>0)', await phoneHasTouch());
    check('딥 링크 ?join=CODE → 코드 자동 채움', (await phone.inputValue('#join-code')) === empCode);
    await axe(phone, 'Mobile 참여');
    await tabTo(phone, el => el.id === 'join-name');
    await phone.keyboard.type('민지');
    await tabTo(phone, el => el.getAttribute('form') === 'join-form' || (el.type === 'submit' && el.closest('form')?.id === 'join-form'));
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('.m-joined', { timeout: 6000 });
    check('참여: 조직·직원 역할 표시 + 주소에서 코드 제거', /하루마켓/.test(await phone.textContent('.m-joined')) && /직원/.test(await phone.textContent('.m-joined')) && !phone.url().includes('join='));
    await axe(phone, 'Mobile 참여 완료');
    await tabTo(phone, el => el.tagName === 'A' && el.textContent.includes('시작하기'));
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('.m-scenarios');
    await axe(phone, 'Mobile 오늘(빈 상태)');
    await step('PC: 구성원 실시간 반영(민지 참여, 새로 고침 없음)', async () => {
      await pc.goto(PC_URL('admin', '#/members'));
      await pc.waitForFunction(() => /민지/.test(document.querySelector('.members')?.textContent || ''), null, { timeout: 5000 });
      return true;
    });
    await axe(pc, 'Command 구성원');
    await pc.goto(PC_URL('admin', '#/incidents'));
    await pc.waitForSelector('h1');

    /* ================= 2~4. 휴대폰: 검토 → 안 했어요 → 불일치 → 노출 → 보고 (키보드만) ================= */
    await tabTo(phone, el => el.dataset.scenario === 'login-0214');
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('h1:has-text("요청 내용")');
    check('§9-1 검토: 시나리오 미리 채움 + 훈련 표시', (await phone.inputValue('#f-service')).includes('하루마켓') && (await phone.locator('.badge--training').count()) >= 1);
    await axe(phone, 'Mobile 검토 2단계');
    await tabTo(phone, el => el.textContent.trim() === '다음' && el.closest('.m-dock'));
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('h1:has-text("직접 하던")');
    await tabTo(phone, el => el.getAttribute('role') === 'radio');
    for (let i = 0; i < 4 && (await phone.evaluate(() => document.activeElement.dataset.value)) !== 'not_initiated'; i++) await phone.keyboard.press('ArrowDown');
    if ((await phone.evaluate(() => document.activeElement.getAttribute('aria-checked'))) !== 'true') await phone.keyboard.press('Space');
    check('§9-2 "안 했어요" 선택(키보드)', (await phone.getAttribute('.choices [data-value="not_initiated"]', 'aria-checked')) === 'true');
    await axe(phone, 'Mobile 검토 3단계');
    await tabTo(phone, el => el.textContent.trim() === '결과 보기');
    await phone.keyboard.press('Enter');
    await phone.waitForSelector('.m-verdict');
    await step('§9-3 결과: 불일치(아이콘+문구) · 질문 1 · 권장 행동 1', async () => {
      const lv = await phone.textContent('.m-verdict .badge');
      const q = await phone.locator('.m-question').count();
      const prim = await phone.locator('.btn--primary:visible').count();
      return { ok: /의도와 다름/.test(lv) && (await phone.locator('.m-verdict .badge svg').count()) === 1 && q === 1 && prim === 1, detail: lv };
    });
    await axe(phone, 'Mobile 결과(불일치)');
    await tabTo(phone, el => el.classList.contains('btn--primary'));
    await phone.keyboard.press('Enter');
    await phone.waitForURL(/#\/exposure$/);
    await phone.waitForSelector('.m-plan-preview .m-task');
    await tabTo(phone, el => el.dataset.value === 'password');
    if ((await phone.evaluate(() => document.activeElement.getAttribute('aria-pressed'))) !== 'true') await phone.keyboard.press('Space');
    check('노출: 비밀번호 선택(키보드)', (await phone.getAttribute('.chips [data-value="password"]', 'aria-pressed')) === 'true');
    await axe(phone, 'Mobile 노출 정보');
    await tabTo(phone, el => el.dataset.action === 'report');

    /* hop 1: 휴대폰 보고 → PC 사건 목록 */
    await step('§9-4→5 보고 → PC 사건 목록에 실시간 등장(새로 고침 없음)', async () => {
      await hop('보고 → Command 목록 등장', pc, () => phone.keyboard.press('Enter'), () => document.querySelectorAll('.inc-row').length === 1 && Date.now());
      const lvl = await pc.textContent('.inc-row .inc-row__level');
      const live = await pc.waitForFunction(() => [...document.querySelectorAll('[data-before-live]')].some(r => r.textContent.includes('새 사건')), null, { timeout: 3000 }).then(() => true).catch(() => false);
      return { ok: /의도와 다름/.test(lvl) && live, detail: `${lvl.trim()} · aria-live ${live}` };
    });
    await step('휴대폰: 서버 응답 후 "서버에 저장됨" → 사건 화면', async () => {
      await phone.waitForURL(/#\/incident\//, { timeout: 6000 });
      incA = phone.url().split('#/incident/')[1];
      return !!incA;
    });
    await phone.waitForSelector('.pipeline');
    await axe(phone, 'Mobile 사건(보고됨)');
    await axe(pc, 'Command 사건 목록(새 사건)');

    /* PC: 키보드로 상세 열기 → 관계망 → 확인 */
    await pc.focus('.rail__link >> nth=0').catch(() => {});
    await tabTo(pc, el => el.classList.contains('inc-row'));
    await pc.keyboard.press('Enter');
    await pc.waitForSelector('.compare', { timeout: 6000 });
    await step('§9-6 PC 상세: 의도↔요청 비교 + 관계망 노드(요청·의도·노출·피해)', async () => {
      await pc.waitForSelector('.graph-canvas [data-node-id]', { timeout: 5000 });
      const ids = await pc.$$eval('.graph-canvas [data-node-id]', els => els.map(e => e.dataset.nodeId).join(' '));
      const c = await pc.textContent('.compare');
      const ok = c.includes('하지 않았어요') && /req/i.test(ids) && /intent/i.test(ids) && /expo/i.test(ids) && /harm/i.test(ids);
      return { ok, detail: ok ? `노드 ${ids.split(' ').length}개` : ids.slice(0, 200) };
    });
    await axe(pc, 'Command 상세(보고됨)');
    await pc.focus('.back');
    await tabTo(pc, el => el.id === 'btn-ack', null, 400);
    await step('PC 확인(키보드) → 휴대폰에 확인한 사람 실시간 표시', async () => {
      await hop('확인 → Mobile 담당자 표시', phone, () => pc.keyboard.press('Enter'), () => /지은/.test(document.querySelector('.m-who')?.textContent || '') && Date.now());
      return true;
    });

    /* §9-7 계획 보내기(키보드) → §9-8 휴대폰 도착 */
    await pc.waitForSelector('#plan-message', { timeout: 6000 });
    await pc.focus('#plan-message');
    await pc.keyboard.type('민지님, 알려 주셔서 고마워요. 아래 조치만 먼저 해 주세요.');
    await tabTo(pc, el => el.id === 'btn-send-plan', null, 40);
    await axe(pc, 'Command 상세(계획 편집)');
    await step('§9-7→8 계획 보내기(키보드) → 휴대폰에 계획 실시간 도착', async () => {
      await hop('계획 보내기 → Mobile 계획 도착', phone, () => pc.keyboard.press('Enter'), () => [...document.querySelectorAll('.m-task button')].some(b => b.textContent.includes('했어요')) && Date.now());
      const msg = /알려 주셔서 고마워요/.test(await phone.textContent('main'));
      const toast = await phone.waitForSelector('.toast:has-text("대응 계획")', { timeout: 3000 }).then(() => true).catch(() => false);
      return { ok: msg && toast, detail: `메시지 ${msg} · 토스트 ${toast}` };
    });
    await axe(phone, 'Mobile 사건(계획 도착)');
    await pc.waitForSelector('#sec-tasks', { timeout: 6000 });
    await axe(pc, 'Command 상세(조치 안내됨)');

    /* 직원 화면에는 관리자 조작이 없다 */
    await step('권한: 휴대폰 사건 화면에 관리자 조작(확인·계획·검증·종결) 없음', async () => {
      const n = await phone.locator('#btn-ack, #btn-send-plan, #btn-close, [data-task-action], .plan-item, #plan-message').count();
      const btns = await phone.$$eval('button, a', els => els.map(e => e.textContent.trim()).filter(t => /직원에게 보내기|^검증$|종결|다시 요청|^확인하기$|해당 없음/.test(t)));
      return { ok: n === 0 && btns.length === 0, detail: `관리자 요소 ${n}개 · 버튼 ${btns.join(',')}` };
    });

    /* §9-9 휴대폰 조치 보고(키보드) → PC 타임라인·상태 */
    const empTasks = await phone.locator('.m-task button:has-text("했어요")').count();
    for (let i = 0; i < empTasks; i++) {
      const last = i === empTasks - 1;
      await phone.focus('h1');
      await tabTo(phone, el => el.tagName === 'BUTTON' && el.textContent.trim().endsWith('했어요') && el.closest('.m-task'));
      if (i === 0) {
        await hop('했어요(첫 과제) → Command 과제 보고 표시', pc, () => phone.keyboard.press('Enter'), () => /했다고 보고함/.test(document.querySelector('.tasks')?.textContent || '') && Date.now());
      } else if (last) {
        await hop('했어요(마지막) → Command 상태 직원 조치 보고', pc, () => phone.keyboard.press('Enter'), () => /직원 조치 보고/.test(document.querySelector('.det-head')?.textContent || '') && Date.now());
      } else {
        const before = await phone.locator('.m-task button:has-text("했어요")').count();
        await phone.keyboard.press('Enter');
        await phone.waitForFunction(n => [...document.querySelectorAll('.m-task button')].filter(b => b.textContent.trim().endsWith('했어요')).length < n, before, { timeout: 4000 });
      }
    }
    await step('§9-9 PC 타임라인·과제: 직원 보고 반영', async () => {
      const tl = await pc.textContent('.timeline');
      const head = await pc.textContent('.det-head');
      return { ok: empTasks > 0 && /직원 조치 보고/.test(head) && /보고/.test(tl), detail: `직원 과제 ${empTasks}개` };
    });
    await axe(pc, 'Command 상세(과제 검증)');
    await axe(phone, 'Mobile 사건(조치 보고함)');
    await step('§9-9 PC 현황 집계: 검증 대기 1건(해시 이동, 새로 고침 없음)', async () => {
      await pc.evaluate(() => { location.hash = '#/overview'; });
      await pc.waitForSelector('.kpi', { timeout: 5000 });
      const v = (await pc.locator('.kpi', { hasText: '검증 대기' }).textContent()).replace(/\s/g, '');
      return { ok: /검증대기1건/.test(v), detail: v };
    });
    await axe(pc, 'Command 현황(진행 중)');

    /* 새로 고침 후 유지 */
    await step('새로 고침 후 유지: 휴대폰 사건·과제 상태, PC 상세 상태', async () => {
      await phone.reload();
      await phone.waitForSelector('.pipeline', { timeout: 6000 });
      const doneN = await phone.locator('.m-task button:has-text("되돌리기")').count();
      await pc.goto(PC_URL('admin', `#/incidents/${incA}`));
      await pc.waitForSelector('.det-head', { timeout: 6000 });
      const head = await pc.textContent('.det-head');
      return { ok: doneN === empTasks && /직원 조치 보고/.test(head), detail: `되돌리기 ${doneN}/${empTasks}` };
    });

    /* 검증 · 종결 → 휴대폰 안도 화면 */
    await step('PC: 모든 과제 검증(키보드 Enter)', async () => {
      for (let i = 0; i < 30; i++) {
        const b = pc.locator('.task [data-task-action="verified"]:not([disabled])').first();
        if (!(await b.count())) break;
        await b.focus(); await pc.keyboard.press('Enter');
        await pc.waitForTimeout(200);
      }
      return (await pc.locator('.task [data-task-action="verified"]:not([disabled])').count()) === 0 && !(await pc.locator('#btn-close').isDisabled());
    });
    await step('PC 종결 → 휴대폰 검증 완료 안도 화면(실시간)', async () => {
      await pc.focus('#btn-close'); await pc.keyboard.press('Enter');
      await pc.waitForSelector('dialog[open] .modal__footer .btn--primary');
      await pc.focus('dialog[open] .modal__footer .btn--primary');
      await hop('종결 → Mobile 안도 화면', phone, () => pc.keyboard.press('Enter'), () => !!document.querySelector('.m-relief') && Date.now());
      return true;
    });
    await pc.waitForFunction(() => /종결한 사건이에요/.test(document.querySelector('.next')?.textContent || ''), null, { timeout: 6000 });
    await axe(pc, 'Command 상세(종결)');
    await axe(phone, 'Mobile 사건(검증 완료)');
    await step('PC 현황: 오늘 검증 완료 1건', async () => {
      await pc.evaluate(() => { location.hash = '#/overview'; });
      await pc.waitForSelector('.kpi');
      const v = (await pc.locator('.kpi', { hasText: '오늘 검증 완료' }).textContent()).replace(/\s/g, '');
      return { ok: /1건/.test(v), detail: v };
    });
    await axe(pc, 'Command 현황(종결 후)');
    await phone.goto(M_URL('minji', '#/history'));
    await phone.waitForSelector('.m-row');
    await axe(phone, 'Mobile 기록');

    /* ================= 중복 보고: 두 번 누름 + 같은 요청 재전송 ================= */
    await pc.goto(PC_URL('admin', '#/incidents'));
    await pc.waitForSelector('.inc-row');
    const reviewTo = async (scenario, intent = 'not_initiated') => {
      await phone.evaluate(() => sessionStorage.clear());
      await phone.goto(M_URL('minji', '#/today'));
      await phone.click(`.m-scenario[data-scenario="${scenario}"]`);
      await phone.waitForSelector('h1:has-text("요청 내용")');
      await phone.click('.m-dock .btn--primary');
      await phone.click(`.choices [data-value="${intent}"]`);
      await phone.click('.m-dock .btn--primary');
      await phone.waitForSelector('.m-verdict');
      await phone.click('.m-dock .btn--primary');
      await phone.waitForURL(/#\/exposure$/);
      return phone.evaluate(() => JSON.parse(sessionStorage.getItem('before.m.draft.v1')).crid);
    };
    const countCrid = crid => phone.evaluate(async c => {
      const { createBackend } = await import('/shared/data.js');
      const be = createBackend({ mode: 'mock' }); await be.ready();
      const ms = await be.myMemberships();
      const all = await be.listIncidents(ms[0].org_id || ms[0].id);
      return { n: all.filter(i => i.client_request_id === c).length, org: ms[0].org_id || ms[0].id, id: (all.find(i => i.client_request_id === c) || {}).id };
    }, crid);
    const cridB = await reviewTo('mfa-call');
    await step('중복 보고: 보고 버튼 두 번 누름 → 1건', async () => {
      await phone.dblclick('.m-dock [data-action="report"]');
      await phone.waitForURL(/#\/incident\//, { timeout: 6000 });
      const r = await countCrid(cridB); incB = r.id; orgId = r.org;
      return { ok: r.n === 1, detail: `count=${r.n}` };
    });
    await step('중복 보고: 같은 client_request_id 재전송 → 같은 사건, 여전히 1건', async () => {
      const again = await phone.evaluate(async ([c, org]) => {
        const { createBackend } = await import('/shared/data.js');
        const be = createBackend({ mode: 'mock' }); await be.ready();
        const r = await be.reportIncident({ org_id: org, orgId: org, client_request_id: c, clientRequestId: c, kind: 'mfa_code', intent: 'not_initiated', level: 'mismatch', title: '재전송', summary: '재전송', request: {}, analysis: {}, exposures: [] });
        return r && (r.id || (r.incident && r.incident.id));
      }, [cridB, orgId]);
      const r = await countCrid(cridB);
      return { ok: r.n === 1 && again === incB, detail: `count=${r.n} same=${again === incB}` };
    });
    await step('PC 목록: 중복 없이 2건', async () => {
      await pc.waitForFunction(() => document.querySelectorAll('.inc-row').length >= 2, null, { timeout: 5000 });
      await pc.waitForTimeout(400);
      return { ok: (await pc.locator('.inc-row').count()) === 2, detail: String(await pc.locator('.inc-row').count()) };
    });

    /* ================= 권한: 직원이 관리자 작업 시도 → mock 거부 ================= */
    await step('권한: 직원의 관리자 작업(확인·계획·코드 재발급·종결·확인됨 노출) forbidden, 초대 코드 조회는 빈 목록', async () => {
      const codes = await phone.evaluate(async ([id, org]) => {
        const { createBackend } = await import('/shared/data.js');
        const be = createBackend({ mode: 'mock' }); await be.ready();
        const inc = await be.getIncident(id);
        const tryIt = async f => { try { await f(); return 'ok'; } catch (e) { return e.code; } };
        return [
          await tryIt(() => be.acknowledge(id, inc.version)),
          await tryIt(() => be.sendPlan(id, inc.version, [{ title: 'x', owner_role: 'employee' }], '')),
          await tryIt(async () => { const l = await be.invites(org); if (Array.isArray(l) && l.length === 0) throw { code: 'forbidden' }; }), // RLS처럼 빈 목록(코드 비노출)
          await tryIt(() => be.rotateInvite(org, 'employee')),
          await tryIt(() => be.closeIncident(id, inc.version, 'x')),
          await tryIt(() => be.setExposures(id, inc.version, ['password'], 'confirmed')),
        ];
      }, [incB, orgId]);
      return { ok: codes.every(c => c === 'forbidden'), detail: codes.join(',') };
    });
    await step('권한: 직원이 /command/를 열면 사건·관리 화면 대신 시작 화면, 직원 코드는 거절', async () => {
      const p = await ctx.newPage(); watch(p, 'emp-cmd');
      await p.goto(PC_URL('minji'));
      await p.waitForSelector('#setup-code', { timeout: 8000 });
      const rows = await p.locator('.inc-row, #btn-ack, [data-testid="code-employee"]').count();
      await axe(p, 'Command 직원 접근(시작 화면)');
      await p.fill('#setup-code', empCode);
      await p.fill('#setup-join-name', '민지');
      await p.click('#setup-join');
      await p.waitForFunction(() => /직원용 코드예요/.test(document.body.textContent), null, { timeout: 5000 });
      await p.close();
      return { ok: rows === 0, detail: `관리자 요소 ${rows}개` };
    });

    /* ================= 버전 충돌: 두 관리자 화면이 같은 사건을 바꿈 ================= */
    const pc2 = await ctx.newPage(); watch(pc2, 'pc2');
    await pc2.addInitScript(BUS_PAUSE_INIT);
    await pc2.goto(PC_URL('admin2', '#/setup'));
    await pc2.waitForSelector('#setup-code', { timeout: 8000 });
    await pc2.fill('#setup-code', adminCode);
    await pc2.fill('#setup-join-name', '보안팀 도윤');
    await pc2.click('#setup-join');
    await pc2.waitForFunction(() => /하루마켓/.test(document.querySelector('.topbar__org')?.textContent || ''), null, { timeout: 6000 });
    await pc2.goto(PC_URL('admin2', `#/incidents/${incB}`));
    await pc2.waitForSelector('#btn-ack', { timeout: 6000 });
    await pc.goto(PC_URL('admin', `#/incidents/${incB}`));
    await pc.waitForSelector('#btn-ack', { timeout: 6000 });
    await step('버전 충돌: 다른 관리자가 먼저 확인 → 이 화면의 확인은 "다른 곳에서 먼저 바뀌었어요" 후 최신으로', async () => {
      await pc2.evaluate(() => { window.__busPaused = true; });   // 실시간 알림이 늦게 오는 상황
      await pc.click('#btn-ack');
      await pc.waitForFunction(() => !document.getElementById('btn-ack'), null, { timeout: 5000 });
      const stillStale = await pc2.locator('#btn-ack').count();
      await pc2.click('#btn-ack');
      await pc2.waitForSelector('#conflict-notice', { timeout: 5000 });
      const t = await pc2.textContent('#conflict-notice');
      const focused = await pc2.evaluate(() => document.activeElement?.id === 'conflict-notice');
      await pc2.waitForFunction(() => /확인함/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 5000 });
      await pc2.evaluate(() => window.__busResume());
      return { ok: stillStale === 1 && /다른 곳에서 먼저 바뀌었어요/.test(t) && focused, detail: t.replace(/\s+/g, ' ').slice(0, 80) };
    });
    await axe(pc2, 'Command 버전 충돌 안내');
    await pc2.close();

    /* ================= 오프라인 보고 + 움직임 줄이기 ================= */
    await phone.emulateMedia({ reducedMotion: 'reduce' });
    await pc.emulateMedia({ reducedMotion: 'reduce' });
    await pc.goto(PC_URL('admin', '#/incidents'));
    await pc.waitForSelector('.inc-row');
    const cridC = await reviewTo('flashlight-sms', 'initiated').catch(async () => reviewTo('mfa-call', 'unsure'));
    await ctx.setOffline(true);
    await step('오프라인: "전송 대기"(서버에 저장됨 아님) + 오프라인 띠', async () => {
      await phone.click('.m-dock [data-action="report"]');
      await phone.waitForSelector('.save-state[data-state="pending"]', { timeout: 5000 });
      const saved = await phone.locator('.save-state[data-state="saved"]').count();
      const banner = await phone.locator('.banner--offline').count();
      return { ok: saved === 0 && banner === 1, detail: (await phone.textContent('.m-dock')).replace(/\s+/g, ' ').slice(0, 80) };
    });
    await axe(phone, 'Mobile 전송 대기(오프라인)');
    await phone.waitForTimeout(500);
    check('오프라인: PC 목록에 아직 없음(2건)', (await pc.locator('.inc-row').count()) === 2);
    await step('재연결 → 자동 전송 → PC에 정확히 1건 도착', async () => {
      await hop('재연결 → Command 목록 도착(오프라인 보고)', pc, async () => {
        await ctx.setOffline(false);
        await phone.evaluate(() => window.dispatchEvent(new Event('online')));
      }, () => document.querySelectorAll('.inc-row').length === 3 && Date.now(), null, 15000);
      await phone.waitForURL(/#\/incident\//, { timeout: 10000 });
      await pc.waitForTimeout(1500);
      const r = await countCrid(cridC);
      return { ok: r.n === 1 && (await pc.locator('.inc-row').count()) === 3, detail: `count=${r.n}` };
    });
    await step('움직임 줄이기: 새 사건 도착 후 50ms 넘는 애니메이션 없음(PC·휴대폰)', async () => {
      const a = await noLongAnimations(pc); const b = await noLongAnimations(phone);
      return { ok: a.length === 0 && b.length === 0, detail: `pc ${a.join(',')} / phone ${b.join(',')}` };
    });
    await step('움직임 줄이기: 계획 도착(휴대폰) 중 긴 애니메이션 없음', async () => {
      const id = phone.url().split('#/incident/')[1];
      await pc.goto(PC_URL('admin', `#/incidents/${id}`));
      await pc.waitForSelector('#btn-send-plan', { timeout: 6000 });
      await pc.click('#btn-send-plan');
      await phone.waitForSelector('.m-task button:has-text("했어요")', { timeout: 6000 });
      const anims = await noLongAnimations(phone);
      return { ok: anims.length === 0, detail: anims.join(',') };
    });
    await phone.emulateMedia({ reducedMotion: 'no-preference' });
    await pc.emulateMedia({ reducedMotion: 'no-preference' });

    /* ================= 다크 모드 ================= */
    await step('다크 모드: 두 앱 스크린샷 + axe', async () => {
      await pc.emulateMedia({ colorScheme: 'dark' }); await phone.emulateMedia({ colorScheme: 'dark' });
      await pc.goto(PC_URL('admin', `#/incidents/${incA}`)); await pc.waitForSelector('.graph-canvas [data-node-id]');
      await shot(pc, 'dark-command-detail');
      const a1 = await axe(pc, 'Command 상세(다크)');
      await pc.goto(PC_URL('admin', '#/incidents')); await pc.waitForSelector('.inc-row');
      await shot(pc, 'dark-command-incidents');
      await phone.goto(M_URL('minji', `#/incident/${incA}`)); await phone.waitForSelector('.m-relief');
      await shot(phone, 'dark-mobile-verified');
      const a2 = await axe(phone, 'Mobile 사건(다크)');
      await phone.goto(M_URL('minji', '#/today')); await phone.waitForSelector('h1');
      await shot(phone, 'dark-mobile-today');
      const a3 = await axe(phone, 'Mobile 오늘(다크)');
      await pc.emulateMedia({ colorScheme: 'light' }); await phone.emulateMedia({ colorScheme: 'light' });
      return a1 && a2 && a3;
    });
    await phone.goto(M_URL('minji', '#/today')); await phone.waitForSelector('h1');
    await axe(phone, 'Mobile 오늘(할 일 있음)');

    check('CSP 위반 0건(실제 CSP 적용)', csp.length === 0, csp.slice(0, 3).join(' | '));
    check('페이지 오류 0건', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  } catch (e) {
    check('예상치 못한 오류 없이 끝까지 실행', false, String(e && e.stack || e).slice(0, 600));
    try { await shot(pc, 'error-pc'); await shot(phone, 'error-phone'); } catch { /* 무시 */ }
  } finally {
    await browser.close();
    if (server) try { process.kill(-server.pid); } catch { /* 무시 */ }
  }
  const pass = results.filter(r => r.ok).length;
  console.log('\n구간별 지연 (mock 모드: 같은 브라우저의 BroadcastChannel · 실제 서버 지연 아님)');
  for (const l of latencies) console.log(`  ${String(l.ms).padStart(5)} ms  ${l.hop}`);
  console.log(`\n${pass === results.length ? 'PASS' : 'FAIL'} · ${pass} / ${results.length} 통과`);
  fs.writeFileSync(path.join(ROOT, 'reports/before_mock_result.json'), JSON.stringify({ at: new Date().toISOString(), mode: 'mock', pass, total: results.length, latency_ms_mock: latencies, results, axe: axeSeen }, null, 2));
  process.exit(pass === results.length ? 0 : 1);
})();
