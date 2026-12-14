// BEFORE 공용 코어·디자인 시스템 — 브라우저 점검 (Playwright + axe-core)
// 실행: node tests/e2e/shared_ui_mock.js   (스스로 작은 정적 서버를 띄움: 저장소 루트, CSP 헤더 포함)
// 확인: 라이트·다크·모바일 폭에서 axe(wcag2a/aa/21aa/22aa) 위반 0, CSP 위반 0, 페이지 오류 0,
//       관계망 키보드 이동(화살표·Enter)·aria, 토스트 최대 2개, 대화상자 Esc·포커스 복귀, h()의 innerHTML 거부,
//       Mock 백엔드 탭 사이 실시간(BroadcastChannel), Supabase UMD 동적 로드(CSP 'self').
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const AXE = fs.readFileSync(path.join(ROOT, 'app/tests/axe.min.js'), 'utf8');
const SHOTS = path.join(ROOT, 'reports/screens');
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://*.supabase.co wss://*.supabase.co; base-uri 'self'; form-action 'self'";
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  return !!ok;
}

function serve() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
    if (!p.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

async function axe(page, label) {
  await page.evaluate(src => { if (!window.axe) { const s = document.createElement('script'); s.textContent = src; document.head.append(s); } }, AXE).catch(() => {});
  // CSP 때문에 인라인 주입이 막히면 addScriptTag(내용)를 쓴다(테스트 전용, bypassCSP 컨텍스트)
  const has = await page.evaluate(() => !!window.axe);
  if (!has) await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.map(x => `${x.id}(${x.nodes.length}): ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`);
  });
  return check(`axe 위반 0 · ${label}`, v.length === 0, v.join(' ; '));
}

(async () => {
  const server = await serve();
  const BASE = `http://127.0.0.1:${server.address().port}`;
  const URL_G = `${BASE}/tests/e2e/shared_ui/`;
  const browser = await chromium.launch();
  const problems = [];
  const watch = (page, tag) => {
    page.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/i.test(t)) problems.push(`${tag} CSP: ${t.slice(0, 200)}`); });
    page.on('pageerror', e => problems.push(`${tag} error: ${String(e.message).slice(0, 200)}`));
  };
  try {
    /* ---------- 1. CSP 그대로(헤더+메타) 로드: 위반·오류 없음 ---------- */
    const strict = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
    const ps = await strict.newPage(); watch(ps, 'strict');
    await ps.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
    await ps.goto(URL_G, { waitUntil: 'load' });
    await ps.waitForFunction(() => window.__gallery && window.__gallery.ready, null, { timeout: 10000 });
    // 토스트·대화상자도 CSP 아래에서
    await ps.click('#toast3'); await ps.waitForTimeout(200);
    await ps.click('#open-dialog'); await ps.keyboard.press('Escape');
    const csp = await ps.evaluate(() => window.__csp);
    check('CSP 위반 0(인라인 스크립트·스타일 없음)', csp.length === 0 && !problems.some(p => p.includes('CSP')), [...csp, ...problems].join(' ; '));
    const fontOk = await ps.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Pretendard Variable"'); });
    check('Pretendard Variable 로컬 글꼴 로드(외부 CDN 없음)', fontOk);
    // UMD 동적 로드(이 환경에서는 Supabase 서버에 닿지 않으므로 network/auth 오류가 정상)
    const umd = await ps.evaluate(async () => {
      const { createBackend } = await import('/shared/data.js');
      const be = createBackend({ mode: 'supabase' });
      let code = null;
      try { await Promise.race([be.ready(), new Promise((_, rej) => setTimeout(() => rej({ code: 'timeout' }), 12000))]); code = 'ok'; } catch (e) { code = e && e.code; }
      return { loaded: !!(window.supabase && window.supabase.createClient), code, conn: be.status().conn };
    });
    check('Supabase UMD를 <script>로 동적 로드(CSP self)', umd.loaded, JSON.stringify(umd));
    check('서버에 못 닿으면 표준 오류 코드', ['ok', 'network', 'auth', 'server', 'not_ready', 'timeout'].includes(umd.code), JSON.stringify(umd));
    await strict.close();

    /* ---------- 2. 접근성·상호작용 (axe 주입 위해 bypassCSP) ---------- */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', bypassCSP: true, timezoneId: 'Asia/Seoul' });
    const page = await ctx.newPage(); watch(page, 'gallery');
    await page.goto(URL_G);
    await page.waitForFunction(() => window.__gallery && window.__gallery.ready);
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, 'shared-gallery-light.png'), fullPage: true });
    await axe(page, '라이트 1440');

    // 관계망 SVG 구조
    const svgInfo = await page.evaluate(() => {
      const svg = document.querySelector('svg.graph');
      const nodes = [...svg.querySelectorAll('[data-node-id]')];
      return {
        role: svg.getAttribute('role'), title: svg.querySelector('title')?.textContent, desc: !!svg.querySelector('desc')?.textContent,
        edgesRole: svg.querySelector('.g-edges')?.getAttribute('role'),
        tab0: nodes.filter(n => n.getAttribute('tabindex') === '0').length, labelled: nodes.every(n => (n.getAttribute('aria-label') || '').length > 5),
        dashed: !!svg.querySelector('[data-certainty="suspected"]'), dotted: !!svg.querySelector('[data-certainty="potential"]'), filled: !!svg.querySelector('[data-certainty="confirmed"]'),
        potentialTag: [...svg.querySelectorAll('[data-certainty="potential"] .g-node__tag')].some(t => t.textContent.includes('가능성')),
      };
    });
    check('관계망: role=group + title/desc, 연결선 층 role=img', svgInfo.role === 'group' && !!svgInfo.title && svgInfo.desc && svgInfo.edgesRole === 'img', JSON.stringify(svgInfo));
    check('관계망: 노드 aria-label·roving tabindex(0은 하나)', svgInfo.labelled && svgInfo.tab0 === 1);
    check('관계망: 확인(채움)·의심(점선)·가능성(점+글자) 모두 표시', svgInfo.dashed && svgInfo.dotted && svgInfo.filled && svgInfo.potentialTag);

    // 키보드: 첫 노드 → → (다음 열) → ↓ → Enter
    await page.focus('svg.graph [data-node-id][tabindex="0"]');
    const first = await page.evaluate(() => document.activeElement.getAttribute('data-node-id'));
    await page.keyboard.press('ArrowRight');
    const right = await page.evaluate(() => ({ id: document.activeElement.getAttribute('data-node-id'), col: document.activeElement.getAttribute('data-column') }));
    await page.keyboard.press('ArrowDown');
    const down = await page.evaluate(() => document.activeElement.getAttribute('data-node-id'));
    await page.keyboard.press('Enter');
    const sel = await page.evaluate(() => ({ log: window.__gallery.log.filter(x => x.startsWith('select:')), pressed: document.activeElement.getAttribute('aria-pressed') }));
    await page.keyboard.press('End');
    const end = await page.evaluate(() => document.activeElement.getAttribute('data-column'));
    check('관계망 키보드: → 옆 열, ↓ 같은 열, Enter 선택, End 마지막', first === 'request' && right.col === 'signal' && down !== right.id && sel.log.at(-1) === `select:${down}` && sel.pressed === 'true' && end === 'owner', JSON.stringify({ first, right, down, sel, end }));

    // 목록 대체 보기
    const listOk = await page.evaluate(() => { const b = document.querySelector('.graph-list [data-node-id="exposure:password"]'); b.click(); return b.getAttribute('aria-pressed') === 'true' && window.__gallery.log.includes('list:exposure:password'); });
    check('관계망 목록 보기: 버튼 + aria-pressed', listOk);

    // 토스트 최대 2개(aria-live 영역)
    await page.click('#toast3'); await page.waitForTimeout(250);
    const toasts = await page.evaluate(() => ({ n: document.querySelectorAll('.toast').length, live: document.querySelector('.toast')?.closest('[aria-live]')?.getAttribute('aria-live') }));
    check('토스트 최대 2개 + aria-live', toasts.n === 2 && !!toasts.live, JSON.stringify(toasts));

    // 대화상자: 열림 → Esc 닫힘 → 포커스 복귀
    await page.focus('#open-dialog'); await page.keyboard.press('Enter');
    const open = await page.evaluate(() => !!document.querySelector('dialog[open]') && document.activeElement.closest('dialog') !== null);
    await page.waitForTimeout(450); // 열림 애니메이션(--dur-3 320ms)이 끝난 뒤 대비 측정
    await axe(page, '대화상자 열림');
    await page.keyboard.press('Escape');
    const closed = await page.evaluate(() => !document.querySelector('dialog') && document.activeElement.id === 'open-dialog');
    check('대화상자: 포커스 가둠 → Esc 닫기 → 여는 버튼으로 포커스 복귀', open && closed, JSON.stringify({ open, closed }));

    // 선택 컨트롤 키보드
    await page.focus('[role="radiogroup"] [role="radio"][tabindex="0"]');
    await page.keyboard.press('ArrowDown');
    const radio = await page.evaluate(() => ({ checked: document.activeElement.getAttribute('aria-checked'), log: window.__gallery.log.filter(x => x.startsWith('choice:') || x.startsWith('seg:')) }));
    check('라디오 목록: 화살표로 이동·선택', radio.checked === 'true' && radio.log.length >= 1, JSON.stringify(radio));

    // h(): innerHTML·style·on* 문자열 거부, 링크 스킴 정리
    const hOk = await page.evaluate(() => {
      const { h } = window.__gallery.ui; const out = [];
      for (const bad of [{ innerHTML: '<b>x</b>' }, { style: 'color:red' }, { onclick: 'alert(1)' }]) { try { h('div', bad); out.push(false); } catch { out.push(true); } }
      out.push(h('a', { href: 'javascript:alert(1)' }).getAttribute('href') === '#');
      out.push(h('p', null, '<img src=x onerror=alert(1)>').querySelector('img') === null);
      return out.every(Boolean);
    });
    check('h(): innerHTML·style·문자열 핸들러 거부, javascript: 링크 차단, 문자열은 텍스트로만', hOk);

    // 금지 문구
    const banned = await page.evaluate(words => new RegExp(words.join('|')).test(document.body.innerText), [['안전', '합니다'].join(''), ['정상', '입니다'].join('')]);
    check('화면에 안전·정상 보증 문구 없음(규칙 0.5)', !banned);

    /* ---------- 3. 다크 · 모바일 폭 ---------- */
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(SHOTS, 'shared-gallery-dark.png'), fullPage: false });
    await axe(page, '다크 1440');
    const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', bypassCSP: true });
    const pm = await mob.newPage(); watch(pm, 'mobile');
    await pm.goto(URL_G);
    await pm.waitForFunction(() => window.__gallery && window.__gallery.ready);
    await pm.evaluate(() => { document.documentElement.dataset.app = 'mobile'; });
    await pm.screenshot({ path: path.join(SHOTS, 'shared-gallery-mobile.png'), fullPage: false });
    await axe(pm, '모바일 390 라이트');
    const tiny = await pm.evaluate(() => [...document.querySelectorAll('.btn, .chip, .seg__opt, .choice')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.className).slice(0, 5));
    check('터치 대상 높이 44px 이상(버튼·칩·세그먼트·선택지)', tiny.length === 0, tiny.join(', '));
    await mob.close();

    /* ---------- 4. Mock 백엔드: 같은 브라우저의 두 탭(?as=) 사이 실시간 ---------- */
    const pa = await ctx.newPage(); watch(pa, 'tab-admin');
    const pb = await ctx.newPage(); watch(pb, 'tab-minji');
    await pa.goto(`${URL_G}?as=admin`); await pb.goto(`${URL_G}?as=minji`);
    await pa.waitForFunction(() => window.__gallery && window.__gallery.ready);
    await pb.waitForFunction(() => window.__gallery && window.__gallery.ready);
    const org = await pa.evaluate(async () => {
      const { createBackend } = await import('/shared/data.js');
      const be = createBackend({ mode: 'mock' }); window.__be = be; await be.ready();
      be.mock.reset();
      const o = await be.createOrg('하루마켓 보안팀 (훈련)', '보안팀 지은');
      window.__seen = []; be.subscribe(o.org_id, { incident: p => window.__seen.push(`incident:${p.type}`), event: p => window.__seen.push(`event:${p.new.type}`) });
      return o;
    });
    const rep = await pb.evaluate(async code => {
      const { createBackend } = await import('/shared/data.js');
      const E = window.__gallery.E;
      const be = createBackend({ mode: 'mock' }); await be.ready();
      const j = await be.joinOrg(code, '민지');
      const sc = E.scenarioById('login-0214'); const a = E.analyzeRequest(sc);
      const r = await be.reportIncident({ org_id: j.org_id, kind: sc.kind, intent: sc.intent, level: a.level, title: '로그인 승인 요청 · 하루마켓', summary: a.meaning, request: sc.request, analysis: a, exposures: ['password'] });
      return { role: j.role, state: r.state, uid: be.uid };
    }, org.employee_code);
    await pa.waitForFunction(() => window.__seen.includes('incident:INSERT') && window.__seen.includes('event:reported'), null, { timeout: 4000 }).catch(() => {});
    const seen = await pa.evaluate(() => window.__seen);
    check('Mock: 다른 탭의 보고가 실시간 도착(BroadcastChannel)', rep.role === 'employee' && rep.state === 'sent' && seen.includes('incident:INSERT'), JSON.stringify({ rep, seen }));
    const uids = await Promise.all([pa.evaluate(() => window.__be.uid), pb.evaluate(() => new URLSearchParams(location.search).get('as'))]);
    check('Mock: ?as= 로 탭마다 다른 사용자', uids[0] !== rep.uid && uids[1] === 'minji');
    const status = await pa.evaluate(() => window.__be.status());
    check("Mock 상태: conn 'mock' + 안내 문구", status.conn === 'mock' && /백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만/.test(status.notice), JSON.stringify(status));

    check('페이지 오류 0', problems.filter(p => p.includes('error:')).length === 0, problems.join(' ; '));
    await ctx.close();
  } catch (e) {
    check('예외 없이 끝남', false, String(e && e.stack || e).split('\n').slice(0, 3).join(' | '));
  } finally {
    await browser.close();
    server.close();
  }
  const failed = results.filter(r => !r.ok);
  console.log(`\n공용 UI 점검: ${results.length - failed.length}/${results.length} 통과`);
  try {
    fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'reports/shared_ui_results.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
  } catch { /* 보고서 저장 실패는 무시 */ }
  process.exit(failed.length ? 1 : 0);
})();
