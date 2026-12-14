// Supabase 모드 회복력 테스트 (실제 서버 없이, 브라우저에서 Supabase REST·Realtime을 흉내 냄)
// 확인하는 것: 실시간 연결 표시, 다른 기기 변경 반영, 오프라인 보관(outbox), 오프라인 재시작(PWA 캐시),
//             재연결 시 자동 전송, 서버가 거부(RLS)했을 때 되돌리기와 안내.
// 실행: node tests/e2e_supabase_mock.js   (앱 사본을 8081 포트에 띄워서 씀)
const { chromium } = require('playwright');
const { spawn, execSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');

const SRC = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-mock-'));
execSync(`cp -r "${SRC}/." "${DIR}/"`);
fs.writeFileSync(path.join(DIR, 'config.js'), fs.readFileSync(path.join(SRC, 'config.js'), 'utf8')
  .replace(/supabaseUrl:\s*'[^']*'/, "supabaseUrl: 'https://mock-test.supabase.co'").replace(/supabaseAnonKey:\s*'[^']*'/, "supabaseAnonKey: 'test-anon-key'"));
const PORT = 8081, BASE = `http://127.0.0.1:${PORT}/`;

const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : `   → ${detail}`)); };
const wait = (page, fn, arg, ms = 5000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);
const syncText = page => page.evaluate(() => document.querySelector('.sidebar .sync-text').textContent);

// ---- 가짜 서버 상태 ----
const UID = '11111111-1111-4111-8111-111111111111', TEAM = '22222222-2222-4222-8222-222222222222';
const db = { team: null, items: [], posts: 0, denyInsert: false };
let wsServer = null, joinedTopic = null, joinRef = null, idsByTable = {};

(async () => {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: DIR, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  try {
    await ctx.route('https://mock-test.supabase.co/**', async route => {
      const req = route.request(), u = new URL(req.url()), m = req.method(), p = u.pathname;
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
      if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (p === '/auth/v1/signup') { const now = Math.floor(Date.now() / 1000); return json({ access_token: 'fake.jwt.token', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }); }
      if (p === '/rest/v1/rpc/create_team') { const b = req.postDataJSON(); db.team = { id: TEAM, name: b.p_name, invite_code: 'K7Q2MX' }; return json([db.team]); }
      if (p === '/rest/v1/teams') return json(single ? db.team : [db.team]);
      if (p === '/rest/v1/members') { const me = { user_id: UID, nickname: '김보안', role: 'owner', joined_at: new Date().toISOString() }; return json(single ? me : [me]); }
      if (p === '/rest/v1/items' && m === 'GET') return json(db.items.slice().reverse());
      if (p === '/rest/v1/items' && m === 'POST') {
        db.posts++;
        if (db.denyInsert) return json({ code: '42501', message: 'new row violates row-level security policy for table "items"', details: null, hint: null }, 403);
        const row = { ...req.postDataJSON(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        if (db.items.some(i => i.id === row.id)) return json({ code: '23505', message: 'duplicate key' }, 409);
        db.items.push(row); return json(single ? row : [row], 201);
      }
      return json({ message: 'not mocked: ' + m + ' ' + p }, 404);
    });
    // Realtime(Phoenix 프로토콜) 흉내
    await ctx.routeWebSocket(/mock-test\.supabase\.co\/realtime/, ws => {
      wsServer = ws;
      ws.onMessage(raw => { if (process.env.DBG) console.log('WS<', String(raw).slice(0, 400));
        // Realtime 프로토콜 2.0: [join_ref, ref, topic, event, payload]
        const [join_ref, ref, topic, event, payload] = JSON.parse(raw);
        const msg = { join_ref, ref, topic, event, payload };
        const reply = pl => ws.send(JSON.stringify([join_ref, ref, topic, 'phx_reply', pl]));
        if (msg.event === 'heartbeat') return reply({ status: 'ok', response: {} });
        if (msg.event === 'phx_join') {
          joinedTopic = topic; joinRef = join_ref; let id = 1; idsByTable = {};
          const pc = (payload.config.postgres_changes || []).map(c => { idsByTable[c.table] = id; return { ...c, id: id++ }; });
          reply({ status: 'ok', response: { postgres_changes: pc } });
          return;
        }
        if (msg.event === 'access_token' || msg.event === 'phx_leave') return reply({ status: 'ok', response: {} });
      });
    });

    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => { errors.push(e.message); if (process.env.DBG) console.log('PAGEERR', e.stack); }); if (process.env.DBG) page.on('console', m => console.log('CONSOLE', m.type(), m.text()));
    await page.goto(BASE);
    check('Supabase 모드에서는 로컬 데모 안내가 나오지 않는다', !(await page.textContent('#onboard')).includes('로컬 데모 모드'), await page.textContent('#onboard'));

    await page.click('#tab-create');
    await page.fill('#form-create [name=team]', '2학년 3반'); await page.fill('#form-create [name=nick]', '김보안');
    await page.click('#form-create button[type=submit]');
    await page.waitForSelector('#team[open]'); await page.click('#team [data-close]');
    check('익명 로그인 → 팀 만들기(RPC) → 팀 화면에 들어간다', (await page.textContent('.team-name')).includes('2학년 3반'));
    const live = await wait(page, () => document.querySelector('.sidebar .sync').dataset.state === 'live');
    check('실시간 채널에 붙으면 “실시간 연결됨”으로 표시된다', live, await syncText(page));

    // 다른 기기에서 올린 항목이 Realtime으로 들어옴
    const other = { id: '33333333-3333-4333-8333-333333333333', team_id: TEAM, type: 'phishing', title: '다른 기기에서 올린 제보', body: '', source_name: null, source_url: null, observed_at: null, confidence: 'unverified', severity: 2, status: 'new', tags: [], created_by: '99999999-9999-4999-8999-999999999999', created_by_name: '이폰', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    db.items.push(other);
    wsServer.send(JSON.stringify([null, null, joinedTopic, 'postgres_changes', { ids: [idsByTable.items], data: { schema: 'public', table: 'items', commit_timestamp: new Date().toISOString(), type: 'INSERT', errors: null, columns: Object.keys(other).map(name => ({ name, type: 'text' })), record: other } }]));
    check('다른 기기의 새 항목이 새로고침 없이 나타난다(Realtime)', await wait(page, () => [...document.querySelectorAll('.item h3')].some(h => h.textContent.includes('다른 기기에서'))));

    // ---- 오프라인 ----
    await ctx.setOffline(true);
    check('네트워크가 끊기면 “오프라인”으로 바로 표시된다', await wait(page, () => document.querySelector('.sidebar .sync').dataset.state === 'offline'), await syncText(page));
    const postsBefore = db.posts;
    await page.keyboard.press('n'); await page.waitForSelector('#composer[open]');
    await page.click('#composer .types-radio label:nth-child(1)');
    await page.fill('#composer [name=title]', '오프라인에서 쓴 제보');
    await page.click('#composer [type=submit]');
    await page.waitForSelector('.item .pending');
    check('오프라인에서도 바로 목록에 보이고 “보내기 대기”로 표시된다', (await page.textContent('.item:has(.pending) h3')).includes('오프라인에서'));
    check('대기 건수가 상태 표시에 나온다', (await syncText(page)).includes('보내기 대기 1건'), await syncText(page));
    check('오프라인 동안 서버로 보내지 않는다', db.posts === postsBefore, db.posts);

    // 오프라인인 채로 앱을 다시 열기(서비스 워커 캐시 + 기기 보관함)
    await page.reload();
    await page.waitForSelector('#shell:not([hidden])', { timeout: 8000 }).catch(() => {});
    check('오프라인으로 다시 열어도 앱이 뜨고 이전 목록이 보인다(PWA 캐시)', await wait(page, () => [...document.querySelectorAll('.item h3')].some(h => h.textContent.includes('다른 기기에서'))), await page.textContent('body').then(t => t.slice(0, 200)));
    check('다시 열어도 보내지 못한 항목이 사라지지 않는다', await wait(page, () => [...document.querySelectorAll('.item h3')].some(h => h.textContent.includes('오프라인에서'))));

    // ---- 재연결 ----
    await ctx.setOffline(false);
    const sent = await wait(page, () => !document.querySelector('.item .pending'), null, 10000);
    check('다시 연결되면 보관한 항목을 자동으로 보낸다', sent && db.items.some(i => i.title === '오프라인에서 쓴 제보'), `posts=${db.posts}`);
    check('같은 항목이 두 번 올라가지 않는다', db.items.filter(i => i.title === '오프라인에서 쓴 제보').length === 1);
    check('재연결 후 상태가 “실시간 연결됨”으로 돌아온다', await wait(page, () => document.querySelector('.sidebar .sync').dataset.state === 'live', null, 10000), await syncText(page));

    // ---- 서버 거부(RLS) ----
    db.denyInsert = true;
    await page.keyboard.press('n'); await page.waitForSelector('#composer[open]');
    await page.click('#composer .types-radio label:nth-child(1)');
    await page.fill('#composer [name=title]', '권한 없이 쓴 제보');
    await page.click('#composer [type=submit]');
    const rolled = await wait(page, () => ![...document.querySelectorAll('.item h3')].some(h => h.textContent.includes('권한 없이')));
    const toastText = await page.textContent('.toasts');
    check('서버가 권한으로 거부하면 화면에서 되돌리고 이유를 알려 준다', rolled && /권한/.test(toastText), toastText);
    check('거부된 항목은 보관함에 쌓이지 않는다(무한 재시도 없음)', !(await syncText(page)).includes('대기'), await syncText(page));

    await page.screenshot({ path: path.join(__dirname, 'shots', 'pc-4-supabase-mock.png') });
    check('페이지 오류가 없다', errors.length === 0, errors.join(' | '));
  } catch (e) { console.log('ERROR', e.stack); results.push(false); }
  finally { await browser.close(); srv.kill(); fs.rmSync(DIR, { recursive: true, force: true }); }
  console.log(`\n${results.filter(Boolean).length} / ${results.length} 통과`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
