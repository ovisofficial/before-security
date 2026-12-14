// 새 기능(위험 신호 점검, 팀장 대응 안내, 결과 카드, 공유 받기) 로컬 모드 검사
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
const cfg = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8').replace(/supabaseUrl:\s*'[^']*'/, "supabaseUrl: ''").replace(/supabaseAnonKey:\s*'[^']*'/, "supabaseAnonKey: ''");
let ok = 0, fail = 0; const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/config.js', r => r.fulfill({ body: cfg, contentType: 'text/javascript' }));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE); await p.click('#tab-create'); await p.fill('#form-create [name=team]', '데모반'); await p.fill('#form-create [name=nick]', '팀장');
  await p.click('#form-create [type=submit]'); await p.waitForSelector('#shell:not([hidden])'); await p.keyboard.press('Escape'); await p.evaluate(() => document.querySelector('#team').open && document.querySelector('#team').close());
  check('앱 이름이 한번더', (await p.title()) === '한번더');
  await p.click('.fab'); await p.click('#composer label:has([value=sms])');
  await p.fill('#composer [name=title]', '택배 주소 확인 문자');
  await p.fill('#composer [name=body]', '[Web발신] 고객님 택배 주소 불일치로 보관 중입니다. 오늘까지 확인 바랍니다 bit.ly/demo 보안 앱 설치 후 인증번호 입력');
  const live = await p.textContent('#risk-live'); check('작성 중 위험 신호 즉시 표시', /위험 신호 5가지/.test(live), live);
  await p.click('#composer [type=submit]'); await p.waitForSelector('.d-body mark.sig');
  check('원문 하이라이트 표시', await p.locator('.d-body mark.sig').count() >= 5);
  check('판정 아님 안내 문구', (await p.textContent('.risk')).includes('판정하지 않아요'));
  check('결과 카드: 확인 대기', (await p.textContent('.result')).includes('기다리는'));
  await p.click('.detail [role=radio]:has-text("확인됨")'); await p.fill('.resp textarea', '링크 누르지 말고 삭제. 택배는 공식 앱에서 조회.'); await p.click('.resp .btn.primary');
  await p.waitForSelector('.result.danger'); check('팀장 안내 → 결과 카드 "사기로 확인됐어요"', (await p.textContent('.result')).includes('사기로 확인됐어요'));
  await p.waitForTimeout(400); await p.screenshot({ path: 'tests/shots/feature_pc.png' });
  const m = await p.evaluate(u => fetch(u).then(r => r.json()), BASE + 'manifest.webmanifest'); check('manifest share_target', !!m.share_target && m.short_name === '한번더');
  await p.goto(BASE + '?text=' + encodeURIComponent('엄마 폰 고장나서 이 번호로 문자해 송금 부탁해')); await p.waitForSelector('#composer[open]', { timeout: 5000 }).catch(() => {});
  check('공유 받기: 작성 창에 미리 채움 + 신호 표시', (await p.inputValue('#composer [name=body]').catch(() => '')).includes('송금') && /위험 신호/.test(await p.textContent('#risk-live')));
  check('페이지 오류 없음', !errs.length, errs.join('|'));
  await b.close(); console.log(`\n${ok} / ${ok + fail} 통과`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
