// BEFORE 소개 웹사이트(/)와 시연 진입(/start/) 시험 — Playwright + axe-core
// 사용: bash tools/dev_server.sh 8092 & ; BASE=http://127.0.0.1:8092/ node tests/e2e/web_site.js
// 확인: 1440×900·390×844 스크린샷(2x) → reports/screens/web-*.png, axe(wcag2a/aa/21aa/22aa) 위반 0,
//       콘솔 오류(예상된 '아직 없는 파일' 404는 따로 분류), ?join 이동, 내부 링크 응답 코드.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const BASE = (process.env.BASE || 'http://127.0.0.1:8092/').replace(/\/?$/, '/');
const AXE = path.join(ROOT, 'app', 'tests', 'axe.min.js');
const OUT = path.join(ROOT, 'reports', 'screens');
fs.mkdirSync(OUT, { recursive: true });

// 다른 팀이 아직 만들고 있어 없을 수 있는 파일(404여도 실패로 보지 않음, 따로 보고)
const EXPECTED_MISSING = [/\/assets\/screens\/[mc]-[a-z]+\.png$/, /\/results\.json$/, /\/shared\/brand\/symbol\.svg$/];
const isExpectedMissing = u => EXPECTED_MISSING.some(r => r.test(new URL(u).pathname));

const PAGES = [{ name: 'home', path: '' }, { name: 'start', path: 'start/' }];
const VIEWPORTS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: false, hasTouch: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];

const results = { base: BASE, pages: [], join: [], links: [], failures: [] };
const fail = msg => { results.failures.push(msg); };

async function revealAll(page) {
  // 등장 모션이 끝난 상태로 찍기 위해 끝까지 천천히 내린다
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(60); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const vp of VIEWPORTS) {
      for (const pg of PAGES) {
        const url = BASE + pg.path;
        const rec = { page: pg.name, viewport: vp.name, consoleErrors: [], expected404: [], unexpectedHttpErrors: [], pageErrors: [], axe: null };

        // 1) 실제 CSP를 지킨 상태에서 콘솔 오류·HTTP 오류 수집 + 스크린샷
        const ctx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.hasTouch, locale: 'ko-KR', colorScheme: 'light' });
        const page = await ctx.newPage();
        page.on('console', m => { if (m.type() === 'error') rec.consoleErrors.push(m.text()); });
        page.on('pageerror', e => rec.pageErrors.push(String(e)));
        page.on('response', r => {
          if (r.status() >= 400) (isExpectedMissing(r.url()) ? rec.expected404 : rec.unexpectedHttpErrors).push(`${r.status()} ${new URL(r.url()).pathname}`);
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(2600); // 첫 화면 심볼 애니메이션
        await page.screenshot({ path: path.join(OUT, `web-${pg.name}-${vp.name}-top.png`) });
        await revealAll(page);
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: path.join(OUT, `web-${pg.name}-${vp.name}.png`), fullPage: true });

        // 콘솔의 'Failed to load resource' 중 예상된 404만 걸러 낸다(그 외는 실패)
        const realConsole = rec.consoleErrors.filter(t => !(/Failed to load resource: the server responded with a status of 404/.test(t) && rec.unexpectedHttpErrors.length === 0));
        if (realConsole.length) fail(`${pg.name}/${vp.name} console errors: ${realConsole.join(' | ')}`);
        if (rec.pageErrors.length) fail(`${pg.name}/${vp.name} page errors: ${rec.pageErrors.join(' | ')}`);
        if (rec.unexpectedHttpErrors.length) fail(`${pg.name}/${vp.name} unexpected HTTP errors: ${rec.unexpectedHttpErrors.join(', ')}`);

        // 링크 수집(데스크톱에서 한 번)
        if (vp.name === 'desktop') {
          const hrefs = await page.$$eval('a[href]', as => as.map(a => ({ href: a.href, raw: a.getAttribute('href') })));
          for (const h of hrefs) results.links.push({ from: pg.name, raw: h.raw, href: h.href });
        }
        // 화면 캡처 자리: 모두 준비 중 틀이거나 실제 이미지여야 함(깨진 이미지 금지)
        if (pg.name === 'home') {
          rec.shots = await page.$$eval('.shot__img', imgs => imgs.map(i => ({ src: i.getAttribute('src'), loaded: i.classList.contains('is-loaded'), missing: i.classList.contains('is-missing') })));
          const broken = rec.shots.filter(s => !s.loaded && !s.missing && !/c-(detail|graph|plan|timeline|overview)/.test(s.src));
          if (broken.length) fail(`${vp.name} screenshots neither loaded nor marked missing: ${broken.map(b => b.src).join(', ')}`);
          rec.resultsText = await page.$eval('#results-meta', e => e.textContent);
          rec.resultsRows = await page.$$eval('#results-body tr', trs => trs.map(tr => [...tr.children].map(td => td.textContent.trim()).join(' | ')));
        }
        if (pg.name === 'start') {
          rec.qr = await page.evaluate(() => {
            const box = document.getElementById('qr-code');
            const p = box && box.querySelector('svg path');
            return { hasSvg: !!p, pathLen: p ? p.getAttribute('d').length : 0, label: box && box.getAttribute('aria-label'), warnVisible: !document.getElementById('qr-warn').hidden };
          });
          if (!rec.qr.hasSvg) fail(`${vp.name} QR code not rendered`);
        }
        await ctx.close();

        // 2) axe (주입을 위해 CSP 우회 컨텍스트에서, 같은 페이지·같은 화면 크기)
        const actx = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: 1, isMobile: vp.isMobile, hasTouch: vp.hasTouch, locale: 'ko-KR', bypassCSP: true, colorScheme: 'light' });
        const ap = await actx.newPage();
        await ap.goto(url, { waitUntil: 'networkidle' });
        await ap.waitForTimeout(2600);
        await revealAll(ap);
        await ap.addScriptTag({ path: AXE });
        const axe = await ap.evaluate(async () => {
          const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
          return { violations: r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target.join(' ')) })), passes: r.passes.length, incomplete: r.incomplete.map(i => i.id) };
        });
        rec.axe = axe;
        if (axe.violations.length) fail(`${pg.name}/${vp.name} axe violations: ${axe.violations.map(v => `${v.id}(${v.nodes})`).join(', ')}`);
        await actx.close();

        results.pages.push(rec);
      }
    }

    // 3) ?join= 호환 이동
    const jctx = await browser.newContext();
    const jp = await jctx.newPage();
    const cases = [
      { q: '?join=AB12-cd', expect: 'v1/?join=AB12-cd' },
      { q: '?join=%3Cscript%3Ex%3C%2Fscript%3E', expect: 'v1/?join=scriptxscript' },
      { q: '?join=', expect: 'v1/' },
    ];
    for (const c of cases) {
      await jp.goto(BASE + c.q, { waitUntil: 'commit' });
      await jp.waitForURL(u => u.pathname.includes('/v1/'), { timeout: 8000 }).catch(() => {});
      const got = jp.url();
      const ok = got === BASE + c.expect;
      results.join.push({ from: c.q, to: got.replace(BASE, '/'), ok });
      if (!ok) fail(`join redirect ${c.q} → ${got} (expected ${BASE + c.expect})`);
    }
    await jctx.close();

    // 4) 내부 링크 응답 코드
    const rctx = await browser.newContext();
    const seen = new Set();
    const linkReport = [];
    for (const l of results.links) {
      const u = new URL(l.href);
      if (u.origin !== new URL(BASE).origin) { linkReport.push({ ...l, status: 'external(미확인)' }); continue; }
      const key = u.origin + u.pathname + u.search;
      if (seen.has(key)) continue;
      seen.add(key);
      if (u.hash && (u.pathname === new URL(BASE).pathname)) {
        // 같은 페이지 앵커: 대상 id 존재 확인
        linkReport.push({ ...l, status: 'anchor' });
        continue;
      }
      const r = await rctx.request.get(u.href, { maxRedirects: 5 }).catch(e => ({ status: () => `ERR ${e.message}` }));
      const st = r.status();
      let note = '';
      if (st === 200 && typeof r.text === 'function') {
        const t = await r.text();
        if (/<title>Directory listing for/i.test(t)) note = 'dev 서버 폴더 목록(index.html 없음)';
      }
      linkReport.push({ from: l.from, raw: l.raw, status: st, note });
    }
    results.links = linkReport;
    await rctx.close();

    // 앵커 대상 확인
    const actx2 = await browser.newContext();
    const p2 = await actx2.newPage();
    await p2.goto(BASE, { waitUntil: 'domcontentloaded' });
    const missingAnchors = await p2.$$eval('a[href^="#"]', as => as.map(a => a.getAttribute('href')).filter(h => h.length > 1 && !document.getElementById(h.slice(1))));
    if (missingAnchors.length) fail(`missing anchor targets: ${missingAnchors.join(', ')}`);
    await actx2.close();
  } finally {
    await browser.close();
  }
  console.log(JSON.stringify(results, null, 2));
  process.exitCode = results.failures.length ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 2; });
