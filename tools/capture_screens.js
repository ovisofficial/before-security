// BEFORE — 발표·웹사이트용 화면 캡처 (다시 실행 가능)
// 실행: bash tools/dev_server.sh 8090 &   그 다음   node tools/capture_screens.js   (PORT=…로 변경)
// mock 백엔드(훈련 시나리오 · 가상 데이터)로 ARCHITECTURE §9 시나리오를 진행하며 apps/web/assets/screens/에 12장을 저장한다.
// 라이트 테마 · deviceScaleFactor 2 · 휴대폰 390×844 · PC 1440×900. 실제 개인정보 없음(가상 쇼핑몰 하루마켓, 가상 직원 민지).
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8090);
const BASE = process.env.BASE || `http://127.0.0.1:${PORT}`;
const OUT = path.join(ROOT, 'apps/web/assets/screens');
const PC_URL = (hash = '') => `${BASE}/command/?backend=mock&as=admin${hash}`;
const M_URL = (extra = '') => `${BASE}/m/?backend=mock&as=minji${extra}`;
fs.mkdirSync(OUT, { recursive: true });

const saved = [];
async function snap(page, name, { el = null, keepToasts = false } = {}) {
  if (!keepToasts) await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  const file = path.join(OUT, `${name}.png`);
  if (el) await page.locator(el).first().screenshot({ path: file });
  else await page.screenshot({ path: file });
  saved.push(name);
  console.log(`saved  ${path.relative(ROOT, file)}`);
}
const settle = (page, ms = 450) => page.waitForTimeout(ms);
const scrollTo = (page, sel, block = 'start') => page.evaluate(([s, b]) => {
  const el = document.querySelector(s); if (!el) return false;
  el.scrollIntoView({ block: b, behavior: 'instant' }); return true;
}, [sel, block]);

(async () => {
  try { const r = await fetch(`${BASE}/m/`); if (!r.ok) throw new Error(String(r.status)); }
  catch (e) { console.error(`개발 서버가 필요해요: bash tools/dev_server.sh ${PORT}  (${e.message})`); process.exit(2); }

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'light', reducedMotion: 'no-preference', serviceWorkers: 'block' });
  const pc = await ctx.newPage();
  const phone = await ctx.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  for (const [p, tag] of [[pc, 'pc'], [phone, 'phone']]) p.on('pageerror', e => errors.push(`${tag}: ${e.message}`));
  try {
    /* PC: 훈련 조직 */
    await pc.goto(PC_URL());
    await pc.waitForSelector('#setup-create', { timeout: 10000 });
    await pc.fill('#setup-name', '보안팀 지은');
    await pc.click('#setup-create');
    await pc.waitForFunction(() => /^[A-Z0-9]{6,}$/.test(document.querySelector('[data-testid="code-employee"]')?.textContent || ''), null, { timeout: 8000 });
    const code = (await pc.textContent('[data-testid="code-employee"]')).trim();
    await pc.goto(PC_URL('#/incidents'));
    await pc.waitForSelector('h1');

    /* 휴대폰: 참여 → 시나리오 → 안 했어요 */
    await phone.goto(M_URL(`&join=${code}`));
    await phone.waitForSelector('#join-code');
    await phone.fill('#join-name', '민지');
    await phone.click('button[form="join-form"]');
    await phone.waitForSelector('.m-joined');
    await phone.goto(M_URL('#/today'));
    await phone.click('.m-scenario[data-scenario="login-0214"]');
    await phone.waitForSelector('h1:has-text("요청 내용")');
    await phone.click('.m-dock .btn--primary');
    await phone.waitForSelector('h1:has-text("직접 하던")');
    await phone.click('.choices [data-value="not_initiated"]');
    await phone.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(phone);
    await snap(phone, 'm-review');

    await phone.click('.m-dock .btn--primary');
    await phone.waitForSelector('.m-verdict');
    await phone.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(phone);
    await snap(phone, 'm-result');

    await phone.click('.m-dock .btn--primary');
    await phone.waitForSelector('.m-plan-preview .m-task');
    if ((await phone.getAttribute('.chips [data-value="password"]', 'aria-pressed')) !== 'true') await phone.click('.chips [data-value="password"]');
    await phone.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(phone);
    await snap(phone, 'm-exposure');

    /* 보고 → 저장됨(사건 화면으로 넘어가기 전 400ms 안에 캡처) */
    await phone.click('.m-dock [data-action="report"]');
    await phone.waitForSelector('.save-state[data-state="saved"]', { timeout: 6000 });
    await phone.evaluate(() => document.activeElement && document.activeElement.blur());
    await snap(phone, 'm-report');
    await phone.waitForURL(/#\/incident\//, { timeout: 6000 });
    const incId = phone.url().split('#/incident/')[1];

    /* PC: 새 사건 도착 */
    await pc.waitForSelector('.inc-row.inc-row--new', { timeout: 6000 });
    await settle(pc, 500);
    // 앞 단계(조직 만들기) 토스트는 지우고 '새 사건' 알림만 남김
    await pc.evaluate(() => document.querySelectorAll('.toast').forEach(t => { if (!/새 사건/.test(t.textContent)) t.remove(); }));
    await snap(pc, 'c-new', { keepToasts: true });

    /* PC: 상세 · 관계망 · 계획 */
    await pc.goto(PC_URL(`#/incidents/${incId}`));
    await pc.waitForSelector('.graph-canvas [data-node-id]', { timeout: 6000 });
    await pc.click('#btn-ack');
    await pc.waitForFunction(() => !document.getElementById('btn-ack'), null, { timeout: 6000 });
    await pc.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(pc);
    await snap(pc, 'c-detail');
    // 관계망 영역만: 비밀번호 노드를 골라 근거 패널까지 보이게
    const expoNode = pc.locator('.graph-canvas [data-node-id*="exposure"], .graph-canvas [data-node-id*="expo"]').first();
    if (await expoNode.count()) await expoNode.click();
    await pc.evaluate(() => document.activeElement && document.activeElement.blur());
    await settle(pc, 300);
    // 고정 상단 바가 겹치지 않게: 영역 전체가 한 화면에 들어오도록 잠시 창을 키운 뒤 캡처하고 되돌림
    await pc.setViewportSize({ width: 1440, height: 2400 });
    await pc.evaluate(() => window.scrollTo(0, 0));
    await settle(pc, 300);
    await snap(pc, 'c-graph', { el: 'section[aria-labelledby="sec-graph"]' });
    await pc.setViewportSize({ width: 1440, height: 900 });

    await pc.waitForSelector('#plan-message');
    await pc.fill('#plan-message', '민지님, 알려 주셔서 고마워요. 아래 조치만 먼저 해 주세요.');
    await scrollTo(pc, 'section[aria-labelledby="sec-plan"]');
    await pc.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollBy(0, -16); });
    await settle(pc);
    await snap(pc, 'c-plan');

    /* 계획 보내기 → 휴대폰 도착 */
    await pc.click('#btn-send-plan');
    await phone.waitForSelector('.m-task button:has-text("했어요")', { timeout: 6000 });
    await phone.waitForSelector('.toast', { timeout: 3000 }).catch(() => {});
    await scrollTo(phone, '.m-plan, .m-task', 'center');
    await settle(phone, 700);
    await snap(phone, 'm-plan', { keepToasts: true });

    /* 직원 조치 보고 → PC 타임라인 + 검증 */
    const n = await phone.locator('.m-task button:has-text("했어요")').count();
    for (let i = 0; i < n; i++) {
      const before = await phone.locator('.m-task button:has-text("했어요")').count();
      await phone.locator('.m-task button:has-text("했어요")').first().click();
      await phone.waitForFunction(k => [...document.querySelectorAll('.m-task button')].filter(b => b.textContent.trim().endsWith('했어요')).length < k, before, { timeout: 5000 });
    }
    await pc.waitForFunction(() => /직원 조치 보고/.test(document.querySelector('.det-head')?.textContent || ''), null, { timeout: 6000 });
    // 과제 검증이 "지금 할 일" 바로 아래(상세 맨 위)로 옮겨져서, 단계 표시·검증 안내·과제를 한 화면에 담아요
    await pc.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(pc);
    await snap(pc, 'c-timeline');

    /* 검증 · 종결 → 휴대폰 안도 화면 */
    for (let i = 0; i < 30; i++) {
      const b = pc.locator('.task [data-task-action="verified"]:not([disabled])').first();
      if (!(await b.count())) break;
      await b.click(); await pc.waitForTimeout(250);
    }
    await pc.click('#btn-close');
    await pc.click('dialog[open] .modal__footer .btn--primary');
    await phone.waitForSelector('.m-relief', { timeout: 6000 });
    await settle(phone, 600);
    await phone.evaluate(() => document.activeElement && document.activeElement.blur());
    await snap(phone, 'm-verified');

    /* PC 현황: 다른 사건 1건을 더 받아 진행 중 숫자도 보이게 */
    await phone.evaluate(() => sessionStorage.clear());
    await phone.goto(M_URL('#/today'));
    await phone.click('.m-scenario[data-scenario="mfa-call"]');
    await phone.waitForSelector('h1:has-text("요청 내용")');
    await phone.click('.m-dock .btn--primary');
    await phone.click('.choices [data-value="not_initiated"]');
    await phone.click('.m-dock .btn--primary');
    await phone.waitForSelector('.m-verdict');
    await phone.click('.m-dock .btn--primary');
    await phone.waitForSelector('.m-plan-preview .m-task');
    await phone.click('.m-dock [data-action="report"]');
    await phone.waitForURL(/#\/incident\//, { timeout: 6000 });
    await pc.goto(PC_URL('#/overview'));
    await pc.waitForSelector('.kpi', { timeout: 6000 });
    await pc.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    await settle(pc);
    await snap(pc, 'c-overview');
  } catch (e) {
    console.error('캡처 중 오류:', e && e.stack || e);
  } finally {
    await browser.close();
  }
  const want = ['m-review', 'm-result', 'm-exposure', 'm-report', 'm-plan', 'm-verified', 'c-new', 'c-detail', 'c-graph', 'c-plan', 'c-timeline', 'c-overview'];
  const missing = want.filter(n => !fs.existsSync(path.join(OUT, `${n}.png`)) || !saved.includes(n));
  if (errors.length) console.error('페이지 오류:', errors.slice(0, 3).join(' | '));
  console.log(`\n${missing.length ? 'FAIL' : 'PASS'} · ${want.length - missing.length} / ${want.length}장 저장${missing.length ? ` · 빠짐: ${missing.join(', ')}` : ''}`);
  process.exit(missing.length || errors.length ? 1 : 0);
})();
