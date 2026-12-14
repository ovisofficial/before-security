// 화면 테스트(로컬 데모 모드): node tests/e2e_local.js
// 미리 앱 폴더에서 `python3 -m http.server 8080` 을 켜 두세요.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const AXE = fs.existsSync(path.join(__dirname, 'axe.min.js'));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : `   → ${detail}`)); };

async function axe(page, label) {
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))); // 등장 애니메이션 중간값으로 대비를 재지 않도록
  if (!AXE) return;
  await page.addScriptTag({ url: BASE + 'tests/axe.min.js' }); // CSP('self')를 끄지 않고 같은 출처에서 불러옴
  const r = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(v => `${v.id}(${v.nodes.length}): ${v.help}\n      ` + v.nodes.slice(0,4).map(n => n.target.join(" ") + " :: " + (n.any[0]?.message || n.all[0]?.message || "")).join("\n      ")));
  check(`접근성 자동 검사(axe, WCAG 2.2 AA) - ${label}`, r.length === 0, r.join(' | '));
}

(async () => {
  const browser = await chromium.launch();
  // 이 테스트는 '로컬 데모 모드'를 검사합니다: config.js의 Supabase 값을 비워서 보냅니다.
  const fs = require('fs'), path = require('path');
  const localCfg = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8').replace(/supabaseUrl:\s*'[^']*'/, "supabaseUrl: ''").replace(/supabaseAnonKey:\s*'[^']*'/, "supabaseAnonKey: ''");
  const axeSrc = fs.readFileSync(path.join(__dirname, 'axe.min.js'), 'utf8'); // 배포본에는 테스트 파일이 없으므로 같은 출처 경로로 대신 제공
  const pin = async c => { await c.route('**/config.js', r => r.fulfill({ body: localCfg, contentType: 'text/javascript' })); await c.route('**/tests/axe.min.js', r => r.fulfill({ body: axeSrc, contentType: 'text/javascript' })); return c; };
  const errors = [];
  const watch = p => { p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('dialog', d => { if (/alert/i.test(d.message()) || d.type() === 'alert') errors.push('XSS alert 실행됨: ' + d.message()); d.accept(); }); };

  /* ---------- PC ---------- */
  const pc = await pin(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  const p1 = await pc.newPage(); watch(p1);
  await p1.goto(BASE);
  await p1.waitForSelector('#onboard:not([hidden])');
  check('PC: 시작 화면이 보이고 로컬 데모 모드임을 알린다', /로컬 데모 모드/.test(await p1.textContent('.mode-note')));
  await axe(p1, 'PC 시작 화면');
  await p1.click('#form-join button[type=submit]');
  check('PC: 빈 초대 코드로 참여하면 오류 문구가 나온다', (await p1.textContent('#join-err')).length > 0);
  await p1.fill('#form-join [name=code]', 'ZZZZZZ'); await p1.fill('#form-join [name=nick]', '김보안');
  await p1.click('#form-join button[type=submit]');
  await p1.waitForFunction(() => document.querySelector('#join-err').textContent.includes('초대 코드가 맞지 않아요'));
  check('PC: 없는 초대 코드는 거부된다', true);
  await p1.click('#tab-create');
  await p1.fill('#form-create [name=team]', '2학년 3반 안전지킴이'); await p1.fill('#form-create [name=nick]', '김보안');
  await p1.click('#form-create button[type=submit]');
  await p1.waitForSelector('#team[open]');
  const code = (await p1.textContent('#team .code')).trim();
  check('PC: 팀을 만들면 6자리 초대 코드가 나온다', /^[A-Z0-9]{6}$/.test(code), code);
  await p1.screenshot({ path: path.join(SHOTS, 'pc-1-team.png') });
  await p1.click('#team [data-close]');
  check('PC: 빈 목록 안내가 보인다', await p1.isVisible('.empty'));

  // 작성: 검증 오류
  await p1.keyboard.press('n');
  await p1.waitForSelector('#composer[open]');
  await p1.click('#composer [type=submit]');
  check('PC: 분류·제목 없이 올리면 막힌다', (await p1.textContent('#title-err')).length > 0);
  await p1.click('#composer .types-radio label:nth-child(1)');
  await p1.fill('#composer [name=title]', '<img src=x onerror=alert(1)> 택배 사칭 문자 급증');
  await p1.fill('#composer [name=body]', '“택배 주소 오류” 문자에 링크가 붙어 옵니다. 누르지 마세요.');
  await p1.click('#composer details summary');
  await p1.fill('#composer [name=source_url]', 'javascript:alert(1)');
  await p1.click('#composer [type=submit]');
  check('PC: javascript: 링크는 입력 단계에서 막힌다', (await p1.textContent('#url-err')).includes('http'));
  await p1.fill('#composer [name=source_url]', 'https://www.police.go.kr/');
  await p1.fill('#composer [name=source_name]', '경찰청');
  await p1.fill('#composer [name=tags]', '택배사칭, 스미싱, 학교');
  const t0 = Date.now();
  await p1.keyboard.press('Control+Enter');
  await p1.waitForSelector('.item');
  const dt = Date.now() - t0;
  check(`PC: 올리면 400ms 안에 목록에 나타난다(Doherty Threshold, ${dt}ms)`, dt < 400, dt);
  const title = await p1.textContent('.item h3');
  check('PC: HTML 태그가 글자로만 보인다(XSS 차단)', title.includes('<img') && (await p1.$$('.item img')).length === 0, title);
  check('PC: 자세히 패널에 출처 링크가 안전한 속성으로 붙는다', (await p1.getAttribute('.detail a[href^="https://"]', 'rel')).includes('noopener'));

  // 두 번째 탭: 같은 브라우저 안에서 실시간 반영(로컬 모드)
  const p2 = await pc.newPage(); watch(p2);
  await p2.goto(BASE); await p2.waitForSelector('.item');
  await p1.click('#composer-dummy').catch(() => {});
  await p1.keyboard.press('n'); await p1.click('#composer .types-radio label:nth-child(2)');
  await p1.fill('#composer [name=title]', '딥페이크 합성 사진 유포 시도'); await p1.click('#composer .sev-radio label:nth-child(1)');
  await p1.click('#composer [type=submit]');
  await p2.waitForFunction(() => [...document.querySelectorAll('.item h3')].some(h => h.textContent.includes('딥페이크')), null, { timeout: 3000 }).then(() => check('PC: 다른 탭에 새 항목이 새로고침 없이 나타난다', true)).catch(e => check('PC: 다른 탭에 새 항목이 새로고침 없이 나타난다', false, e.message));

  // 팀장 검토
  await p1.click('.item >> nth=0');
  await p1.click('.detail [role=radiogroup][aria-label="처리 상태"] button:has-text("검토 중")');
  check('PC: 팀장은 처리 상태를 바꿀 수 있다', (await p1.textContent('.item >> nth=0')).includes('검토 중'));
  // 검색·팔레트
  await p1.keyboard.press('Control+k'); await p1.waitForSelector('#palette[open]');
  await p1.fill('.pal-q', '딥페이크');
  check('PC: Ctrl+K 검색에서 항목이 찾아진다', (await p1.textContent('.pal-list')).includes('딥페이크'));
  await p1.keyboard.press('Escape');
  await p1.fill('.q', '스미싱');
  check('PC: 목록 검색은 태그까지 찾는다', (await p1.$$('.item')).length === 1);
  await p1.fill('.q', '');
  await p1.click('.nav [data-view=graph]');
  await p1.waitForSelector('.graph svg .n-item');
  check('PC: 관계 보기가 그려진다', (await p1.$$('.graph .n-item')).length === 2);
  await p1.screenshot({ path: path.join(SHOTS, 'pc-3-graph.png') });
  await p1.click('.nav [data-view=all]');
  await p1.click('.item >> nth=0');
  await p1.screenshot({ path: path.join(SHOTS, 'pc-2-list.png') });
  await axe(p1, 'PC 목록 + 자세히');
  await p1.keyboard.press('n'); await p1.waitForSelector('#composer[open]');
  await axe(p1, 'PC 작성 시트'); await p1.keyboard.press('Escape');

  /* ---------- 휴대폰 ---------- */
  const mob = await pin(await browser.newContext({ ...devices['iPhone 13'] }));
  const m = await mob.newPage(); watch(m);
  await m.goto(BASE); await m.waitForSelector('#onboard:not([hidden])');
  await m.screenshot({ path: path.join(SHOTS, 'm-0-onboard.png') });
  await m.tap('#tab-create'); await m.fill('#form-create [name=team]', '모바일팀'); await m.fill('#form-create [name=nick]', '이폰');
  await m.tap('#form-create button[type=submit]'); await m.waitForSelector('#team[open]'); await m.tap('#team [data-close]');
  const tab = await m.$('.tabbar'); check('휴대폰: 하단 탭바가 보인다', await tab.isVisible());
  const fab = await m.$('.fab'); const fb = await fab.boundingBox();
  check(`휴대폰: 새 항목 버튼이 엄지 영역(오른쪽 아래)에 있고 44px 이상이다(Fitts, ${Math.round(fb.width)}px)`, fb.width >= 44 && fb.height >= 44 && fb.x > 390 / 2 && fb.y > 844 / 2, JSON.stringify(fb));
  const small = await m.evaluate(() => [...document.querySelectorAll('button, [role=button], a, input')].filter(e => e.offsetParent && !e.closest('dialog')).map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 12) || e.getAttribute('aria-label') || e.name, w: r.width, h: r.height }; }).filter(r => r.w < 24 || r.h < 24));
  check('휴대폰: 터치 대상이 모두 24px 이상이다(WCAG 2.2 2.5.8)', small.length === 0, JSON.stringify(small));
  await m.tap('.fab'); await m.waitForSelector('#composer[open]');
  await m.screenshot({ path: path.join(SHOTS, 'm-2-compose.png') });
  await m.tap('#composer .types-radio label:nth-child(4)'); await m.fill('#composer [name=title]', '등굣길 횡단보도 신호등 고장');
  await m.tap('#composer [type=submit]'); await m.waitForSelector('.item');
  await m.screenshot({ path: path.join(SHOTS, 'm-1-list.png') });
  await m.tap('.item'); await m.waitForSelector('.detail.open');
  await m.waitForFunction(() => document.querySelector('.detail').getBoundingClientRect().x === 0, null, { timeout: 2000 }).catch(() => {});
  const db = await (await m.$('.detail')).boundingBox();
  check('휴대폰: 자세히 화면이 전체 화면으로 열린다', Math.round(db.width) === 390 && db.x === 0, JSON.stringify(db));
  await m.screenshot({ path: path.join(SHOTS, 'm-3-detail.png') });
  check('휴대폰: 팀원 화면에서 팀장 전용 설명이 숨겨진다(팀장 본인)', !(await m.textContent('.detail')).includes('팀장만 바꿀 수 있어요'));
  await m.tap('.detail .back-btn');
  await axe(m, '휴대폰 목록');

  /* ---------- PWA ---------- */
  const man = await m.evaluate(u => fetch(u).then(r => r.json()), BASE + 'manifest.webmanifest');
  check('PWA: 매니페스트에 이름, 시작 주소, standalone, 192/512 아이콘이 있다', man.name && man.start_url && man.display === 'standalone' && man.icons.some(i => i.sizes === '192x192') && man.icons.some(i => i.sizes === '512x512'));
  const sw = await p1.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r; });
  check('PWA: 서비스 워커가 등록된다', sw);

  const real = errors.filter(e => !/favicon/.test(e));
  check('콘솔 오류와 XSS 실행이 없다', real.length === 0, [...new Set(real)].join(' | '));
  console.log(`\n${results.filter(Boolean).length} / ${results.length} 통과`);
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
