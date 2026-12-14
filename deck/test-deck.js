// 발표 자동 점검: node deck/test-deck.js   (먼저 python3 deck/build.py)
// dist/index.html 을 file:// 로 열어 키 조작·모드·수정 저장·2D 대체·콘솔 오류를 확인하고
// reports/screens/deck-*.png 를 남깁니다. 결과는 콘솔에 PASS/FAIL 로 출력합니다.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const repo = path.resolve(__dirname, '..');
const html = 'file://' + path.join(__dirname, 'dist', 'index.html');
const shotDir = path.join(repo, 'reports', 'screens');
const axePath = path.join(repo, 'app', 'tests', 'axe.min.js');
fs.mkdirSync(shotDir, { recursive: true });
const GL_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const results = [];
function check(name, ok, info = '') { results.push({ name, ok: !!ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); }
function watch(page, errs) {
  page.on('pageerror', e => errs.push('pageerror: ' + e));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
}
const state = page => page.evaluate(() => window.__deck.state());
const open = async (page, q = '') => { await page.goto(html + q); await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 }); };

(async () => {
  const browser = await chromium.launch({ args: GL_ARGS });

  // 1) 두 해상도에서 처음부터 끝까지 키로 넘기기
  for (const [w, h] of [[1920, 1080], [1280, 720]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage(); const errs = []; watch(page, errs);
    await open(page);
    let s = await state(page);
    check(`${w}x${h} 열림, 슬라이드 ${s.total}장, WebGL ${s.gl ? '사용' : '없음(2D)'}`, s.total === 10);
    const seen = new Set(); let presses = 0;
    const keys = ['ArrowRight', ' ', 'PageDown'];
    while (presses < 80) {
      s = await state(page); seen.add(s.cur);
      if (s.cur === s.total - 1 && s.step === s.max) break;
      await page.keyboard.press(keys[presses % 3]); presses++;
      if (w === 1920 && (presses % 4 === 0)) await page.waitForTimeout(120);
    }
    check(`${w}x${h} → / Space / PageDown 으로 끝까지 (${presses}번)`, seen.size === 10 && s.cur === 9);
    // 화면 밖으로 넘치지 않는지: 무대가 뷰포트 안에 있음
    const box = await page.locator('#stage').boundingBox();
    check(`${w}x${h} 무대가 화면 안에 맞춤`, box && box.width <= w + 1 && box.height <= h + 1, `${Math.round(box.width)}x${Math.round(box.height)}`);
    await page.keyboard.press('Home'); await page.keyboard.press('PageUp');
    s = await state(page); check(`${w}x${h} Home/PageUp`, s.cur === 0 && s.step === 0);
    await page.keyboard.press('End'); s = await state(page); check(`${w}x${h} End`, s.cur === 9);
    await page.keyboard.press('ArrowLeft'); s = await state(page); check(`${w}x${h} ← 이전`, s.cur === 8);
    check(`${w}x${h} 콘솔 오류 없음`, errs.length === 0, errs.slice(0, 3).join(' | '));
    if (w === 1920) {
      // 대표 화면 저장 (애니메이션 끝난 뒤)
      const want = [[0, 1, 'act1-0214'], [1, 1, 'act2-fatigue'], [2, 1, 'act2-asymmetry'], [3, 0, 'act3-planes'], [3, 2, 'act3-reveal'], [5, 4, 'act4-live'], [6, 2, 'act5-flow'], [7, 0, 'act5-proof'], [9, 0, 'close']];
      for (const [i, st, name] of want) {
        await page.evaluate(([i, st]) => window.__deck.go(i, st), [i, st]);
        await page.waitForTimeout(2300);
        await page.screenshot({ path: path.join(shotDir, `deck-${name}.png`) });
      }
    }
    await ctx.close();
  }

  // 2) 모드: 발표자 · 타이머 · 목록 · 백업 · 읽기 · 스와이프
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, hasTouch: true });
    const page = await ctx.newPage(); const errs = []; watch(page, errs);
    await open(page);
    await page.keyboard.press('p');
    check('P 발표자 보기 열림', await page.locator('#pv').isVisible());
    const notes = await page.locator('#pv-notes').innerText();
    check('발표자 노트에 대본 표시', notes.includes('새벽'), notes.slice(0, 30));
    await page.keyboard.press('ArrowRight');            // 첫 → 에 타이머 시작
    await page.waitForTimeout(2200);
    const t1 = await page.locator('#pv-timer').innerText();
    const st1 = await state(page);
    check('180초 타이머가 흐름', st1.elapsed > 1.5 && t1 !== '0:00', `${t1}, ${st1.elapsed.toFixed(1)}초`);
    check('막별 목표 표시', (await page.locator('#pv-warn').innerText()).includes('ACT I'));
    // 시간 초과 경고: 타이머를 앞당겨 확인
    await page.evaluate(() => { window.__deck.go(1, 0); });
    await page.keyboard.press('t'); await page.keyboard.press('t'); // 멈춤 → 계속
    await page.evaluate(() => { const s = window.__deck.state(); return s; });
    await page.evaluate(() => window.__deck.timerSet(47));   // ACT II(목표 0:40) 슬라이드에서 0:47
    await page.waitForTimeout(400);
    const w1 = await page.locator('#pv-warn').innerText();
    check('막 목표 초과 경고 (ACT II, 0:47)', w1.includes('늦어요') && await page.locator('#pv-timer.warn').count() === 1, w1);
    await page.evaluate(() => window.__deck.timerSet(185));
    await page.waitForTimeout(400);
    const w2 = await page.locator('#pv-warn').innerText();
    check('총 3:00 초과 경고', w2.includes('3:00을 넘었어요'), w2);
    await page.evaluate(() => window.__deck.timerSet(25));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shotDir, 'deck-presenter.png') });
    await page.keyboard.press('p');
    check('P 다시 누르면 닫힘', !(await page.locator('#pv').isVisible()));

    await page.keyboard.press('g');
    check('G 슬라이드 목록 (10칸)', (await page.locator('#grid .cells button').count()) === 10 && await page.locator('#grid').isVisible());
    await page.screenshot({ path: path.join(shotDir, 'deck-grid.png') });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    let s = await state(page);
    check('목록에서 Enter로 이동', !(await page.locator('#grid').isVisible()) && s.cur === 3, `cur=${s.cur}`);
    await page.keyboard.press('Escape');
    check('Esc 로도 목록 열림', await page.locator('#grid').isVisible());
    await page.keyboard.press('Escape');
    check('Esc 로 목록 닫힘', !(await page.locator('#grid').isVisible()));

    await page.evaluate(() => window.__deck.go(5, 5));
    await page.keyboard.press('b');
    check('B 백업 시연 열림', await page.locator('#backup').isVisible());
    const cap1 = await page.locator('#backup .bk-cap .no').innerText();
    check('라이브 단계 5에서 열면 단계 5 캡처부터', cap1.includes('단계 5'), cap1);
    await page.keyboard.press('ArrowRight');
    const cap2 = await page.locator('#backup .bk-cap .no').innerText();
    check('백업에서 → 다음 캡처', cap1 !== cap2, cap2);
    check('캡처가 없으면 "화면 준비 중" 틀', await page.locator('#backup .shot.cur .ph').isVisible());
    await page.screenshot({ path: path.join(shotDir, 'deck-backup.png') });
    await page.keyboard.press('b');
    check('B 다시 누르면 닫힘', !(await page.locator('#backup').isVisible()));

    // 스와이프 (터치 이벤트)
    await page.evaluate(() => window.__deck.go(1, 0));
    await page.evaluate(() => {
      const st = document.getElementById('stage');
      const mk = (type, x) => new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [new Touch({ identifier: 1, target: st, clientX: x, clientY: 400 })] });
      st.dispatchEvent(mk('touchstart', 900)); st.dispatchEvent(mk('touchend', 500));
    });
    s = await state(page);
    check('왼쪽으로 스와이프 → 다음', s.cur === 1 && s.step === 1, `cur=${s.cur} step=${s.step}`);

    await page.keyboard.press('r');
    check('R 읽기 모드', await page.locator('#read').isVisible() && !(await page.locator('#stage').isVisible()));
    const rtext = await page.locator('#read').innerText();
    check('읽기 모드: 문제·해결·차별점·현재 상태·한계', ['문제', '해결', '차별점', '현재 상태', '정직한 한계'].every(k => rtext.includes(k)));
    check('읽기 모드: 검증 표가 results.json에서 채워짐', (await page.locator('#read-suites tbody tr').count()) >= 1);
    check('읽기 모드: 캡처 12칸', (await page.locator('#read-shots figure').count()) === 12);
    await page.screenshot({ path: path.join(shotDir, 'deck-read.png'), fullPage: false });
    if (fs.existsSync(axePath)) {
      await page.evaluate(fs.readFileSync(axePath, 'utf8')).catch(() => null);
      const ax = await page.evaluate(async () => { if (!window.axe) return null; const r = await window.axe.run(document.getElementById('read'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }); return r.violations.map(v => `${v.id}(${v.nodes.length})`); });
      check('axe(읽기 모드, WCAG 2.x A/AA 태그) 위반 0건 목표', ax && ax.length === 0, ax ? (ax.join(', ') || '0건') : 'axe 주입 실패(CSP) — 건너뜀');
    }
    await page.keyboard.press('r');
    check('R 다시 → 발표 화면', await page.locator('#stage').isVisible());
    check('모드 점검 중 콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }

  // 3) ?mode=read 직접 열기
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; watch(page, errs);
    await open(page, '?mode=read');
    check('?mode=read 로 바로 읽기 모드', await page.locator('#read').isVisible());
    await page.close();
  }

  // 4) 수정 모드: 저장 → 새로고침 유지 → 내보내기 → 초기화
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
    const page = await ctx.newPage(); const errs = []; watch(page, errs);
    await open(page, '#7');
    await page.keyboard.press('e');
    check('E 수정 모드 + 로컬 저장 안내', await page.locator('#editbar').isVisible() && (await page.locator('#editbar').innerText()).includes('배포된 발표는 바뀌지 않아요'));
    const h = page.locator('#s-flow h2');
    const orig = await h.innerText();
    await h.click(); await page.keyboard.press('End'); await page.keyboard.type(' (수정 시험)');
    await page.waitForTimeout(600);
    const stored = await page.evaluate(() => localStorage.getItem('before-deck/edits/v1'));
    check('수정 내용이 localStorage에 저장', stored && stored.includes('수정 시험'));
    const dl = page.waitForEvent('download');
    await page.locator('#editbar [data-act=export]').click();
    const d = await dl; const fp = path.join(require('os').tmpdir(), 'before-deck-edited-test.html'); await d.saveAs(fp);
    const exp = fs.readFileSync(fp, 'utf8');
    check('수정본 HTML 내려받기 (수정 포함, 런타임 흔적 없음)', exp.includes('수정 시험') && exp.includes('배포본이 아닙니다') && !exp.includes('data-ek='), `${(exp.length / 1e6).toFixed(1)} MB`);
    await page.keyboard.press('Escape');
    await page.reload(); await page.waitForFunction(() => window.__ready === true);
    check('새로고침 뒤에도 수정 유지 + "수정본 표시 중" 배지', (await page.locator('#s-flow h2').innerText()).includes('수정 시험') && await page.locator('#edited-badge').isVisible());
    await page.keyboard.press('e');
    const rb = page.locator('#editbar [data-act=reset]');
    await rb.click(); await rb.click();
    await page.reload(); await page.waitForFunction(() => window.__ready === true);
    check('초기화 후 원래 문구로 복원', (await page.locator('#s-flow h2').innerText()) === orig && !(await page.locator('#edited-badge').isVisible()));
    // 내보낸 파일도 열리는지 (CSP 해시가 그대로 맞는지)
    const p2 = await ctx.newPage(); const e2 = []; watch(p2, e2);
    await p2.goto('file://' + fp); await p2.waitForFunction(() => window.__ready === true, null, { timeout: 20000 });
    check('내보낸 수정본이 열리고 스크립트가 동작', (await p2.locator('#s-flow h2').textContent()).includes('수정 시험') && e2.length === 0, e2.slice(0, 2).join(' | '));
    check('수정 모드 점검 중 콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
    await ctx.close();
  }
  await browser.close();

  // 5) WebGL 끈 브라우저 → 2D 대체 화면
  {
    const b2 = await chromium.launch({ args: ['--disable-gpu', '--disable-webgl', '--disable-3d-apis'] });
    const page = await b2.newPage({ viewport: { width: 1920, height: 1080 } }); const errs = []; watch(page, errs);
    await open(page, '#4');
    const s = await state(page);
    const noGl = await page.evaluate(() => document.body.classList.contains('no-gl'));
    check('WebGL 없음 → 2D 대체(no-gl)', !s.gl && noGl);
    await page.waitForTimeout(1800);
    check('2D 평면이 보임', await page.locator('#s-reveal .flat').isVisible());
    await page.screenshot({ path: path.join(shotDir, 'deck-act3-2d-fallback.png') });
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(shotDir, 'deck-act3-2d-reveal.png') });
    check('2D 대체에서도 콘솔 오류 없음', errs.length === 0, errs.slice(0, 3).join(' | '));
    await b2.close();
  }
  // 6) 움직임 줄이기 설정
  {
    const b3 = await chromium.launch({ args: GL_ARGS });
    const ctx = await b3.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage(); const errs = []; watch(page, errs);
    await open(page);
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
    check('prefers-reduced-motion 에서 동작 + 오류 없음', (await page.evaluate(() => document.body.classList.contains('calm'))) && errs.length === 0);
    await b3.close();
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\n결과: ${results.length - failed.length}/${results.length} 통과`);
  fs.writeFileSync(path.join(require('os').tmpdir(), 'before-deck-test-result.json'), JSON.stringify({ at: new Date().toISOString(), passed: results.length - failed.length, total: results.length, results }, null, 1));
  process.exitCode = failed.length ? 1 : 0;
})();
