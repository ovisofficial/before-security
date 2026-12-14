// 실제 Supabase로 두 사용자(PC 팀장 + 휴대폰 팀원) 실시간 동기화 전체 흐름 검증.
// 앱은 http://127.0.0.1:8080/ 에서 서비스 중이어야 하고 config.js에 실제 URL·publishable 키가 있어야 합니다.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:8080/';
let ok = 0, fail = 0;
const check = (n, c, x = '') => { c ? ok++ : fail++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : x); };

(async () => {
  const b = await chromium.launch();
  const pc = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const ph = await b.newContext({ ...devices['iPhone 13'] });
  const A = await pc.newPage(), B = await ph.newPage();
  const errs = []; for (const p of [A, B]) p.on('pageerror', e => errs.push(e.message));

  await A.goto(BASE); await A.click('#tab-create');
  await A.fill('#form-create [name=team]', '[자동테스트] 실시간'); await A.fill('#form-create [name=nick]', '팀장');
  await A.click('#form-create [type=submit]');
  await A.waitForSelector('#shell:not([hidden])', { timeout: 20000 });
  const code = (await A.textContent('#team .code')).trim();
  await A.waitForSelector('#team[open]', { timeout: 8000 }).then(() => A.click('#team [data-close]')).catch(() => {});
  check('PC: 실제 서버에 팀 생성, 초대 코드 표시', /^[A-Z0-9]{6}$/.test(code), code);
  await A.waitForFunction(() => document.querySelector('.sync')?.dataset.state === 'live', null, { timeout: 20000 }).catch(() => {});
  check('PC: 실시간 연결됨 표시', await A.evaluate(() => document.querySelector('.sync').dataset.state) === 'live');

  await B.goto(BASE + '?join=' + code); await B.fill('#form-join [name=nick]', '팀원');
  await B.click('#form-join [type=submit]');
  await B.waitForSelector('#shell:not([hidden])', { timeout: 20000 });
  await B.waitForFunction(() => document.querySelector('.sync')?.dataset.state === 'live', null, { timeout: 20000 }).catch(() => {});
  check('휴대폰: 초대 링크로 참여 + 실시간 연결', await B.evaluate(() => document.querySelector('.sync').dataset.state) === 'live');

  // 휴대폰에서 의심 문자 올리기
  await B.click('.fab'); await B.click('#composer label:has([value=sms])');
  await B.fill('#composer [name=title]', '택배 주소 확인 문자');
  await B.fill('#composer [name=body]', '[Web발신] 고객님 택배 주소 불일치로 보관 중. 오늘까지 확인 bit.ly/demo');
  const live = await B.textContent('#risk-live');
  check('휴대폰: 붙여넣는 즉시 위험 신호 표시', /위험 신호 [3-9]가지/.test(live), live);
  await B.click('#composer [type=submit]');
  const t0 = Date.now();
  await A.waitForSelector('.item:has-text("택배 주소 확인 문자")', { timeout: 15000 }).catch(() => {});
  const ms = Date.now() - t0;
  check(`PC: 휴대폰 글이 새로고침 없이 나타남 (${ms}ms)`, await A.locator('.item:has-text("택배 주소 확인 문자")').count() === 1);

  // PC 팀장 검토 + 대응 안내
  await A.click('.item:has-text("택배 주소 확인 문자") .item-btn');
  check('PC: 원문에 위험 신호 하이라이트', await A.locator('.d-body mark.sig').count() >= 3);
  await A.click('.detail [role=radio]:has-text("확인됨")');
  await A.fill('.resp textarea', '링크 누르지 말고 삭제하세요. 택배는 공식 앱에서 직접 조회하세요.');
  await A.click('.resp .btn.primary');
  await B.waitForSelector('.item:has-text("택배 주소 확인 문자")', { timeout: 10000 });
  await B.click('.item:has-text("택배 주소 확인 문자") .item-btn');
  await B.waitForSelector('.result.danger', { timeout: 15000 }).catch(() => {});
  const card = await B.locator('.result').textContent().catch(() => '');
  check('휴대폰: 팀장 결과 카드 "사기로 확인됐어요" + 안내문 실시간 표시', /사기로 확인됐어요/.test(card) && /공식 앱/.test(card), card);
  check('휴대폰(팀원): 상태 버튼 비활성', await B.locator('.detail [role=radio]:has-text("확인됨")').isDisabled());
  await B.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/live_phone.png' : '/tmp/live_phone.png' });
  await A.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/live_pc.png' : '/tmp/live_pc.png' });

  // 삭제 동기화
  A.on('dialog', d => d.accept());
  await A.click('.d-actions .btn.danger');
  await B.waitForFunction(() => !document.querySelector('.item'), null, { timeout: 15000 }).catch(() => {});
  check('PC 삭제 → 휴대폰 목록에서도 사라짐', await B.locator('.item:has-text("택배 주소 확인 문자")').count() === 0);
  check('콘솔 오류 없음', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(`\n${ok} / ${ok + fail} 통과`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
