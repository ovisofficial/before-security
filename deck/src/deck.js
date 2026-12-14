/* =====================================================================
   BEFORE 발표 엔진 (바닐라 JS, 외부 네트워크 없음)
   - 무대 1920×1080 고정, 화면에 맞춰 확대·축소
   - 키보드·터치·클릭, 진행 막대, 슬라이드 목록, 발표자 보기(180초 타이머),
     읽기 모드, 수정 모드(localStorage만), 백업 시연(캡처 12장), PDF용 정지 화면
   - three.js(있으면)로 ACT III의 '요청/의도 두 평면', 실패하면 2D 대체 화면
   ===================================================================== */
(() => {
  'use strict';
  // 스크립트가 DOM을 건드리기 전의 원본 — '수정본 HTML 내려받기'의 바탕
  const PRISTINE = document.documentElement.outerHTML;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const Q = new URLSearchParams(location.search);
  const PRINT = Q.get('print');                       // '3' 같은 번호 또는 'backup'
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DEPLOY_BASE = 'https://ovisofficial.github.io/before-security/'; // file:// 로 열었을 때만 사용
  const EDIT_KEY = 'before-deck/edits/v1';
  const TOTAL = 180;
  const ACTS = [
    { id: 'I', name: 'The Invisible Threat', s: 0, e: 20 },
    { id: 'II', name: 'The Human Problem', s: 20, e: 40 },
    { id: 'III', name: 'Introducing BEFORE', s: 40, e: 50 },
    { id: 'IV', name: 'The Live Experience', s: 50, e: 140 },
    { id: 'V', name: 'Beyond Security', s: 140, e: 180 },
  ];
  const body = document.body;
  const stage = $('#stage');
  const scenes = $$('#stage > .scene');
  const maxStep = el => parseInt(el.dataset.steps || '0', 10);
  let cur = 0, step = 0;

  if (PRINT) body.classList.add('print');
  if (REDUCE) body.classList.add('calm');

  const sr = document.createElement('p');
  sr.className = 'vh'; sr.setAttribute('role', 'status'); body.appendChild(sr);

  /* ---------------- 화면 맞춤 ---------------- */
  function fit() {
    const W = window.innerWidth, H = window.innerHeight;
    const availW = body.classList.contains('presenter') ? W * 0.62 : W;
    const s = Math.min(availW / 1920, H / 1080);
    const x = (availW - 1920 * s) / 2, y = (H - 1080 * s) / 2;
    stage.style.transform = `translate(${x}px,${y}px) scale(${s})`;
  }
  window.addEventListener('resize', fit);

  /* ---------------- 3D: 요청/의도 두 평면 (2D 대체 있음) ---------------- */
  const GL = (() => {
    if (Q.get('gl') === '0' || !window.THREE) return null;
    try {
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return null;
    } catch (e) { return null; }
    let renderer;
    const T = window.THREE;
    try {
      renderer = new T.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true, preserveDrawingBuffer: !!PRINT });
    } catch (e) { return null; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(1920, 1080, false);
    renderer.setClearColor(0x000000, 0);
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(32, 1920 / 1080, 0.1, 100);
    cam.position.set(0, 0, 16.5);

    function makePlane(color, label, labelRight) {
      const g = new T.Group();
      const W = 6.4, H = 3.8;
      const fillMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.05, side: T.DoubleSide, depthWrite: false });
      g.add(new T.Mesh(new T.PlaneGeometry(W, H), fillMat));
      const edgeMat = new T.LineBasicMaterial({ color, transparent: true, opacity: 1 });
      g.add(new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(W, H)), edgeMat));
      // 평면임을 알 수 있게 옅은 격자
      const pts = [];
      for (let x = -W / 2 + 0.8; x < W / 2 - 0.01; x += 0.8) pts.push(x, -H / 2, 0, x, H / 2, 0);
      for (let y = -H / 2 + 0.76; y < H / 2 - 0.01; y += 0.76) pts.push(-W / 2, y, 0, W / 2, y, 0);
      const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      const gridMat = new T.LineBasicMaterial({ color, transparent: true, opacity: 0.12 });
      g.add(new T.LineSegments(gg, gridMat));
      // 이름표 (요청 / 의도)
      const c = document.createElement('canvas'); c.width = 256; c.height = 96;
      const tex = new T.CanvasTexture(c);
      const draw = () => {
        const x = c.getContext('2d'); x.clearRect(0, 0, 256, 96);
        x.font = '600 56px "Pretendard Variable", sans-serif'; x.fillStyle = '#' + new T.Color(color).getHexString();
        x.textBaseline = 'middle'; x.textAlign = labelRight ? 'right' : 'left';
        x.fillText(label, labelRight ? 248 : 8, 50); tex.needsUpdate = true;
      };
      draw(); if (document.fonts) document.fonts.ready.then(draw);
      const lblMat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
      const lbl = new T.Mesh(new T.PlaneGeometry(1.2, 0.45), lblMat);
      lbl.position.set(labelRight ? W / 2 - 0.75 : -W / 2 + 0.75, H / 2 - 0.4, 0.01);
      g.add(lbl);
      g.userData.mats = [fillMat, edgeMat, gridMat, lblMat];
      g.userData.base = [0.05, 1, 0.12, 1];
      scene.add(g);
      return g;
    }
    const A = makePlane(0x121417, '요청', false);
    const B = makePlane(0x2F54D9, '의도', true);
    const S = [
      { a: { p: [-1.75, 1.35, -1.2], r: [-0.42, 0.62, 0.12] }, b: { p: [1.75, 0.75, 0.5], r: [0.34, -0.66, -0.14] }, k: 1, o: 1 },
      { a: { p: [0, 1.05, 0], r: [-0.22, 0, 0] }, b: { p: [0, 1.05, 0], r: [-0.22, 0, 0] }, k: 1, o: 1 },
      { a: { p: [0, 1.05, 0], r: [-0.22, 0, 0] }, b: { p: [0, 1.05, 0], r: [-0.22, 0, 0] }, k: 0.25, o: 0 },
    ];
    let target = S[0], running = false, last = 0, t0 = performance.now();
    const cur = { a: { p: S[0].a.p.slice(), r: S[0].a.r.slice() }, b: { p: S[0].b.p.slice(), r: S[0].b.r.slice() }, k: 1, o: 1 };
    function apply(drift) {
      [['a', A], ['b', B]].forEach(([n, g], i) => {
        const v = cur[n];
        g.position.set(v.p[0], v.p[1], v.p[2]);
        const d = drift * (i ? -1 : 1);
        g.rotation.set(v.r[0] + d * 0.6, v.r[1] + d, v.r[2]);
        g.scale.setScalar(cur.k);
        g.userData.mats.forEach((m, j) => { m.opacity = g.userData.base[j] * cur.o; });
      });
      renderer.render(scene, cam);
    }
    function lerpTo(f) {
      for (const n of ['a', 'b']) for (const key of ['p', 'r']) for (let i = 0; i < 3; i++) cur[n][key][i] += (target[n][key][i] - cur[n][key][i]) * f;
      cur.k += (target.k - cur.k) * f; cur.o += (target.o - cur.o) * f;
    }
    function frame(now) {
      if (!running) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      lerpTo(1 - Math.exp(-dt * 2.6));
      const misaligned = target === S[0];
      apply(misaligned && !REDUCE ? Math.sin((now - t0) / 1600) * 0.035 : 0);
      requestAnimationFrame(frame);
    }
    return {
      state(s) {
        target = S[Math.max(0, Math.min(2, s))];
        if (PRINT || REDUCE) { lerpTo(1); apply(0); }
      },
      start() { if (running || PRINT) { apply(0); return; } running = true; last = performance.now(); requestAnimationFrame(frame); },
      stop() { running = false; },
      snap() { lerpTo(1); apply(0); },
    };
  })();
  if (!GL) body.classList.add('no-gl');

  /* ---------------- 슬라이드별 동작 ---------------- */
  const HOOK = {
    's-night'(el, s) { el.classList.toggle('asked', s >= 2); },
    's-asym'(el, s) { el.classList.toggle('natin', s >= 1); },
    's-reveal'(el, s) {
      el.classList.toggle('aligned', s >= 1);
      el.classList.toggle('named', s >= 2);
      const b = $('.brand', el);
      if (s >= 2 && !PRINT) { b.classList.remove('draw'); void b.offsetWidth; b.classList.add('draw'); } else if (s < 2) b.classList.remove('draw');
      if (GL) GL.state(s);
    },
    's-live'(el, s) {
      $$('[data-cue]', el).forEach(li => {
        const c = +li.dataset.cue;
        li.classList.toggle('now', c === s); li.classList.toggle('done', c < s);
        if (c === s) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      });
    },
  };

  function applyStep(el, s) {
    $$('[data-s]', el).forEach(x => x.classList.toggle('in', +x.dataset.s <= s));
    const h = HOOK[el.id]; if (h) h(el, s);
  }

  function go(i, s = 0, opts = {}) {
    i = Math.max(0, Math.min(scenes.length - 1, i));
    const prevEl = scenes[cur];
    if (prevEl !== scenes[i]) prevEl.classList.remove('on', 'enter');
    cur = i; step = Math.max(0, Math.min(maxStep(scenes[i]), s));
    const el = scenes[i];
    stage.dataset.tone = el.dataset.tone || 'paper';
    const entering = !el.classList.contains('on');
    el.classList.add('on');
    if (entering && !PRINT) {
      el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
      if (el.id === 's-close') { el.classList.remove('draw'); void el.offsetWidth; el.classList.add('draw'); }
      $$('[data-s]', el).forEach(x => x.classList.remove('in'));
      requestAnimationFrame(() => requestAnimationFrame(() => { if (scenes[cur] === el) applyStep(el, step); }));
    } else applyStep(el, step);
    if (GL) { if (el.id === 's-reveal') GL.start(); else GL.stop(); }
    $('#progress').style.width = (((cur + (step + 1) / (maxStep(el) + 1)) / scenes.length) * 100).toFixed(2) + '%';
    if (!PRINT && !opts.silent) { try { history.replaceState(null, '', '#' + (cur + 1)); } catch (e) { /* file:// 일부 환경 */ } }
    sr.textContent = `슬라이드 ${cur + 1} / ${scenes.length} · ${el.dataset.title || ''}` + (maxStep(el) ? ` · 단계 ${step}/${maxStep(el)}` : '');
    renderPresenter();
    if (!opts.silent) broadcast();
  }
  function next() {
    if (!timer.started) timerStart();
    const el = scenes[cur];
    if (step < maxStep(el)) go(cur, step + 1);
    else if (cur < scenes.length - 1) go(cur + 1, 0);
  }
  function prev() {
    const el = scenes[cur];
    if (step > 0) { step--; go(cur, step); }
    else if (cur > 0) go(cur - 1, maxStep(scenes[cur - 1]));
  }

  /* ---------------- 두 창 동기화(발표자 창 N) ---------------- */
  let ch = null;
  try { ch = 'BroadcastChannel' in window ? new BroadcastChannel('before-deck') : null; } catch (e) { ch = null; }
  function broadcast() { if (ch && !PRINT) ch.postMessage({ t: 'pos', cur, step }); }
  if (ch) ch.onmessage = e => { const d = e.data || {}; if (d.t === 'pos' && (d.cur !== cur || d.step !== step)) go(d.cur, d.step, { silent: true }); };

  /* ---------------- 타이머 (발표자 보기에서만 표시) ---------------- */
  const timer = { started: false, running: false, acc: 0, t0: 0 };
  const elapsed = () => timer.acc + (timer.running ? (performance.now() - timer.t0) / 1000 : 0);
  function timerStart() { if (PRINT) return; timer.started = true; if (!timer.running) { timer.running = true; timer.t0 = performance.now(); } }
  function timerToggle() { if (timer.running) { timer.acc = elapsed(); timer.running = false; } else timerStart(); renderTimer(); }
  function timerReset() { timer.acc = 0; timer.running = false; timer.started = false; renderTimer(); }
  const fmt = sec => { const s = Math.max(0, Math.floor(sec)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  /* ---------------- 발표자 보기 ---------------- */
  const pv = $('#pv');
  const actsBox = $('#pv-acts');
  ACTS.forEach(a => {
    const d = document.createElement('div'); d.textContent = a.id; d.dataset.act = a.id;
    d.style.width = ((a.e - a.s) / TOTAL * 100) + '%'; d.title = `ACT ${a.id} · ${a.name} · ${fmt(a.s)}–${fmt(a.e)}`;
    actsBox.appendChild(d);
  });
  function esc(s) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function notesHTML(raw, s, max) {
    const segs = raw.trim().split('[→]');
    return segs.map((seg, i) => {
      let h = esc(seg.trim()).replace(/\[(침묵[^\]]*)\]/g, '<span class="sil">[$1]</span>').replace(/\[([^\]]+)\]/g, '<span class="cue">[$1]</span>');
      const cls = max ? (i === Math.min(s, segs.length - 1) ? 'seg now' : i < s ? 'seg past' : 'seg') : 'seg';
      return `<span class="${cls}">${h}</span>`;
    }).join(' <span class="cue">→</span> ');
  }
  function renderTimer() {
    if (!body.classList.contains('presenter')) return;
    const t = elapsed();
    const tm = $('#pv-timer'); tm.textContent = fmt(t);
    $('#pv-needle').style.left = Math.min(100, t / TOTAL * 100) + '%';
    $('#pv-tstate').textContent = timer.running ? '진행 중' : (timer.started ? '멈춤 · T로 계속' : '대기 · →나 T로 시작');
    const act = ACTS.find(a => a.id === scenes[cur].dataset.act) || ACTS[0];
    $$('div', actsBox).forEach(d => d.classList.toggle('cur', d.dataset.act === act.id));
    let msg = '', warn = false;
    if (t > TOTAL) { msg = `▲ 총 3:00을 넘었어요 (+${fmt(t - TOTAL)}). 바로 마무리하세요.`; warn = true; }
    else if (timer.started && t > act.e) { msg = `▲ ACT ${act.id} 목표 ${fmt(act.e)}보다 ${fmt(t - act.e)} 늦어요. 다음 막으로 넘어가세요.`; warn = true; }
    else msg = `ACT ${act.id} · ${act.name} — 목표 ${fmt(act.e)}까지 ${fmt(act.e - t)} 남음`;
    tm.classList.toggle('warn', warn);
    const w = $('#pv-warn'); if (w.textContent !== msg) w.textContent = msg; w.classList.toggle('warn', warn);
  }
  function renderPresenter() {
    if (!body.classList.contains('presenter')) return;
    const el = scenes[cur], max = maxStep(el);
    $('#pv-cur').textContent = `${cur + 1}/${scenes.length} · ACT ${el.dataset.act} · ${el.dataset.title || ''}`;
    $('#pv-stp').textContent = max ? `단계 ${step} / ${max}` : '단계 없음';
    const n = $('.notes', el);
    $('#pv-notes').innerHTML = n ? notesHTML(n.textContent, step, max) : '';
    const nx = step < max ? `같은 슬라이드 다음 단계 (${step + 1}/${max})` : (scenes[cur + 1] ? `${cur + 2}. ${scenes[cur + 1].dataset.title}` : '끝');
    $('#pv-next').innerHTML = '다음: <b>' + esc(nx) + '</b>';
    renderTimer();
  }
  setInterval(renderTimer, 250);
  function togglePresenter(on) {
    body.classList.toggle('presenter', on ?? !body.classList.contains('presenter'));
    fit(); renderPresenter();
  }
  $('#pv-start').addEventListener('click', timerToggle);
  $('#pv-reset').addEventListener('click', timerReset);
  $('#pv-close').addEventListener('click', () => togglePresenter(false));

  /* ---------------- 결과(reports/results.json, 빌드 때 주입) ---------------- */
  let RESULTS = null;
  try { RESULTS = JSON.parse($('#results-json').textContent || 'null'); } catch (e) { RESULTS = null; }
  function suiteRows() {
    if (!RESULTS || !Array.isArray(RESULTS.suites) || !RESULTS.suites.length) {
      return [{ st: 'missing', ic: '?', name: '검증 결과 파일이 아직 없어요', env: 'reports/results.json', res: '측정 전' }];
    }
    return RESULTS.suites.map(s => {
      const st = ['pass', 'fail', 'not_run'].includes(s.status) ? s.status : 'not_run';
      const num = Number.isFinite(s.passed) && Number.isFinite(s.total) && s.total > 0;
      let res = '검증 예정', ic = '–';
      if (st === 'pass') { res = num ? `${s.passed}/${s.total} 통과` : '통과'; ic = '✓'; }
      if (st === 'fail') { res = num ? `${s.passed}/${s.total} 통과 · 실패 있음` : '실패'; ic = '!'; }
      return { st, ic, name: String(s.name || s.id || '이름 없음'), env: String(s.env || ''), res };
    });
  }
  function updatedText() {
    if (!RESULTS) return 'reports/results.json 없음 — 숫자 대신 ‘측정 전’으로 표시해요.';
    const u = RESULTS.updated_at ? String(RESULTS.updated_at).replace('T', ' ').slice(0, 16) : '아직 실행 기록 없음';
    return `기준: ${u} · reports/results.json (발표 파일을 빌드할 때 읽음)`;
  }
  function renderSuites() {
    const ul = $('#suites'); ul.textContent = '';
    suiteRows().forEach(r => {
      const li = document.createElement('li'); li.dataset.st = r.st;
      const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = r.ic; ic.setAttribute('aria-hidden', 'true');
      const nm = document.createElement('span'); nm.textContent = r.name;
      if (r.env) { const e = document.createElement('span'); e.className = 'env'; e.textContent = r.env; nm.appendChild(e); }
      const rs = document.createElement('span'); rs.className = 'res'; rs.textContent = r.res;
      li.append(ic, nm, rs); ul.appendChild(li);
    });
    $('#suites-upd').textContent = updatedText();
    const tb = $('#read-suites tbody'); tb.textContent = '';
    suiteRows().forEach(r => {
      const tr = document.createElement('tr');
      [r.name, r.env || '—', r.res].forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.appendChild(td); });
      tb.appendChild(tr);
    });
    $('#read-upd').textContent = updatedText();
  }
  renderSuites();

  /* ---------------- 라이브 링크와 QR ---------------- */
  const isHttp = /^https?:$/.test(location.protocol);
  function liveURL(rel) { return isHttp ? new URL(rel, location.href).href : new URL(rel.replace(/^\.\.\//, ''), DEPLOY_BASE).href; }
  $$('a.live-link, #read a[href^="../"]').forEach(a => {
    const rel = a.getAttribute('href');
    if (!isHttp) a.href = liveURL(rel);   // 파일로 열었을 때는 배포 주소로
  });
  (function qr() {
    const box = $('#qr'), url = liveURL('../start/');
    $('#qr-url').textContent = url;
    if (typeof window.qrcode !== 'function') { box.textContent = 'QR을 만들 수 없어요 — 아래 주소를 쓰세요'; return; }
    try {
      const q = window.qrcode(0, 'M'); q.addData(url); q.make();
      box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
      const svg = $('svg', box); if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', '시연 시작 화면 QR 코드: ' + url); }
    } catch (e) { box.textContent = 'QR을 만들 수 없어요'; }
  })();

  /* ---------------- 백업 시연 (캡처 12장) ---------------- */
  const shots = $$('#backup .shot');
  let bi = 0, imgsTried = false;
  function loadShots(root = document) {
    const pending = [];
    $$('img[data-src]', root).forEach(img => {
      const fr = img.closest('.frame');
      const ok = () => fr.classList.add('ok');
      if (img.getAttribute('src')) { if (img.complete && img.naturalWidth) ok(); else img.addEventListener('load', ok, { once: true }); return; }
      if (isHttp) pending.push([img, ok]);
    });
    // 빌드에 캡처가 없을 때만 배포 경로(../assets/screens/)에서 찾되, 첫 장이 없으면 나머지는 시도하지 않음
    if (!pending.length) return;
    const [first, ok0] = pending[0];
    first.addEventListener('load', () => { ok0(); pending.slice(1).forEach(([img, ok]) => { img.addEventListener('load', ok, { once: true }); img.src = '../assets/screens/' + img.dataset.src; }); }, { once: true });
    first.src = '../assets/screens/' + first.dataset.src;
  }
  function ensureShots() { if (!imgsTried) { imgsTried = true; loadShots(); } }
  const dots = $('#backup .bk-dots');
  shots.forEach(() => dots.appendChild(document.createElement('i')));
  function showShot(i) {
    bi = Math.max(0, Math.min(shots.length - 1, i));
    shots.forEach((s, j) => s.classList.toggle('cur', j === bi));
    const s = shots[bi];
    $('#backup .bk-cap .no').textContent = `${bi + 1} / ${shots.length} · 시연 단계 ${s.dataset.step}`;
    $('#backup .bk-cap .dev').textContent = s.dataset.dev;
    $('#backup .bk-cap h3').textContent = s.dataset.title;
    $('#backup .bk-cap .desc').textContent = s.dataset.desc;
    $$('i', dots).forEach((d, j) => d.classList.toggle('on', j === bi));
  }
  function toggleBackup(on) {
    on = on ?? !body.classList.contains('backup');
    body.classList.toggle('backup', on);
    if (on) {
      ensureShots();
      // 라이브 슬라이드에서 진행 중이던 단계의 캡처부터 보여 줌
      if (scenes[cur].id === 's-live' && step > 0) {
        const k = shots.findIndex(s => { const [a, b] = s.dataset.step.split('–').map(Number); return step >= a && step <= (b || a); });
        if (k >= 0) bi = k;
      }
      showShot(bi);
    }
  }

  /* ---------------- 슬라이드 목록 ---------------- */
  const grid = $('#grid'), cells = $('.cells', grid);
  function openGrid() {
    cells.textContent = '';
    const toneBg = { night: '#0A0B0D', dusk: '#111317', paper: '#F7F5F0', cool: '#F4F5F7' };
    scenes.forEach((sc, i) => {
      const b = document.createElement('button'); b.type = 'button';
      b.setAttribute('aria-label', `${i + 1}. ${sc.dataset.title} (ACT ${sc.dataset.act})`);
      if (i === cur) b.classList.add('cur');
      const th = document.createElement('div'); th.className = 'thumb';
      const wrap = document.createElement('div'); wrap.style.background = toneBg[sc.dataset.tone] || '#fff';
      const c = sc.cloneNode(true);
      c.classList.add('on'); c.classList.remove('enter'); c.removeAttribute('aria-label');
      $$('[data-s]', c).forEach(x => x.classList.add('in'));
      $$('canvas, .notes', c).forEach(x => x.remove());
      if (c.id === 's-reveal') c.classList.add('aligned', 'named');
      if (c.id === 's-night') c.classList.add('asked');
      c.setAttribute('aria-hidden', 'true'); c.inert = true;
      wrap.appendChild(c); th.appendChild(wrap);
      const m = document.createElement('div'); m.className = 'meta';
      m.innerHTML = `<b>${i + 1}</b><span>ACT ${sc.dataset.act}</span><span>${esc(sc.dataset.title || '')}</span>`;
      b.append(th, m);
      b.addEventListener('click', () => { closeOverlays(); go(i, 0); });
      cells.appendChild(b);
    });
    body.classList.add('grid');
    requestAnimationFrame(() => {
      $$('.thumb', cells).forEach(t => { t.firstChild.style.transform = `scale(${t.clientWidth / 1920})`; });
      const c = $('button.cur', cells); if (c) c.focus();
    });
  }
  function closeOverlays() {
    if (body.classList.contains('grid')) { body.classList.remove('grid'); cells.textContent = ''; }
    body.classList.remove('help');
  }

  /* ---------------- 읽기 모드 ---------------- */
  let readFilled = false;
  function toggleRead(on) {
    on = on ?? !body.classList.contains('read');
    closeOverlays(); toggleBackup(false);
    body.classList.toggle('read', on);
    if (on) {
      if (!readFilled) {
        readFilled = true; ensureShots();
        const box = $('#read-shots');
        shots.forEach(s => { const c = s.cloneNode(true); c.classList.remove('cur'); box.appendChild(c); });
        loadShots(box);
        $$('img', box).forEach(img => { if (!img.getAttribute('src')) return; const fr = img.closest('.frame'); if (img.complete && img.naturalWidth) fr.classList.add('ok'); else img.addEventListener('load', () => fr.classList.add('ok'), { once: true }); });
      }
      window.scrollTo(0, 0);
      const h = $('#read h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    } else fit();
  }
  $('#read-back').addEventListener('click', () => toggleRead(false));

  /* ---------------- 수정 모드 (localStorage 전용) ---------------- */
  const EDITABLE = 'h1,h2,h3,p,li,dt,dd,.btn';
  function editables(root) {
    const out = [];
    $$('#stage > .scene', root).forEach(sc => {
      let i = 0;
      $$(EDITABLE, sc).forEach(el => {
        if (el.closest('[data-noedit], .notes, svg')) return;
        if (el.querySelector(EDITABLE)) return;
        out.push({ el, key: sc.id + '/' + (i++) });
      });
    });
    return out;
  }
  function sanitize(html) {
    const t = document.createElement('template'); t.innerHTML = html;
    const ok = new Set(['BR', 'B', 'STRONG', 'EM', 'I', 'SPAN', 'SMALL']);
    (function walk(n) {
      [...n.childNodes].forEach(c => {
        if (c.nodeType === 1) {
          walk(c);
          if (!ok.has(c.tagName)) c.replaceWith(...c.childNodes);
          else [...c.attributes].forEach(a => { if (a.name !== 'class') c.removeAttribute(a.name); });
        } else if (c.nodeType !== 3) c.remove();
      });
    })(t.content);
    return t.innerHTML;
  }
  const ED = editables(document);
  const ORIG = {};
  ED.forEach(({ el, key }) => { el.dataset.ek = key; ORIG[key] = el.innerHTML; });
  function readEdits() { try { const v = JSON.parse(localStorage.getItem(EDIT_KEY) || 'null'); return v && v.edits ? v : null; } catch (e) { return null; } }
  let edits = (readEdits() || { edits: {} }).edits;
  function applyEdits() {
    let n = 0;
    ED.forEach(({ el, key }) => { if (Object.prototype.hasOwnProperty.call(edits, key)) { el.innerHTML = sanitize(edits[key]); n++; } });
    body.classList.toggle('has-edits', n > 0);
    return n;
  }
  if (!PRINT || Q.has('edits')) applyEdits();
  let saveT = 0;
  function saveEdits() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      edits = {};
      ED.forEach(({ el, key }) => { const h = sanitize(el.innerHTML); if (h !== sanitize(ORIG[key])) edits[key] = h; });
      try {
        localStorage.setItem(EDIT_KEY, JSON.stringify({ v: 1, saved_at: new Date().toISOString(), edits }));
        $('#edit-status').textContent = '이 브라우저에 저장했어요';
      } catch (e) { $('#edit-status').textContent = '저장하지 못했어요(브라우저 저장소 사용 불가)'; }
      body.classList.toggle('has-edits', Object.keys(edits).length > 0);
    }, 250);
  }
  function toggleEdit(on) {
    on = on ?? !body.classList.contains('editing');
    if (on) { closeOverlays(); toggleBackup(false); }
    body.classList.toggle('editing', on);
    ED.forEach(({ el }) => { if (on) { el.contentEditable = 'true'; el.spellcheck = false; } else el.removeAttribute('contenteditable'); });
    if (!on && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  }
  document.addEventListener('input', e => { if (e.target.closest && e.target.closest('[data-ek]')) saveEdits(); });
  let resetArmed = 0;
  function resetEdits(btn) {
    if (!resetArmed) {
      resetArmed = setTimeout(() => { resetArmed = 0; btn.textContent = '수정 초기화'; }, 4000);
      btn.textContent = '정말 초기화할까요? 한 번 더 누르세요';
      return;
    }
    clearTimeout(resetArmed); resetArmed = 0; btn.textContent = '수정 초기화';
    try { localStorage.removeItem(EDIT_KEY); } catch (e) { /* 무시 */ }
    edits = {};
    ED.forEach(({ el, key }) => { el.innerHTML = ORIG[key]; });
    body.classList.remove('has-edits');
    $('#edit-status').textContent = '수정을 모두 지웠어요. 원본으로 돌아왔어요';
  }
  function exportEdited() {
    const doc = new DOMParser().parseFromString(PRISTINE, 'text/html');
    editables(doc).forEach(({ el, key }) => { if (Object.prototype.hasOwnProperty.call(edits, key)) el.innerHTML = sanitize(edits[key]); });
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const html = '<!DOCTYPE html>\n<!-- BEFORE 발표 로컬 수정본 (' + stamp + '). 배포본이 아닙니다. 배포본은 Git 커밋으로만 바뀝니다. -->\n' + doc.documentElement.outerHTML;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    a.download = 'BEFORE-deck-edited.html';
    body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $('#edit-status').textContent = '수정본 HTML을 내려받았어요';
  }
  $('#editbar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'prev') prev(); else if (act === 'next') next();
    else if (act === 'export') exportEdited(); else if (act === 'reset') resetEdits(b); else if (act === 'done') toggleEdit(false);
  });

  /* ---------------- 입력 ---------------- */
  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) { if (k === 'Escape') t.blur(); return; }
    if (body.classList.contains('read')) { if (k === 'r' || k === 'R') { e.preventDefault(); toggleRead(false); } return; }
    if (body.classList.contains('help')) { e.preventDefault(); closeOverlays(); return; }
    if (body.classList.contains('grid')) {
      const bs = $$('button', cells), i = bs.indexOf(document.activeElement);
      if (k === 'Escape' || k === 'g' || k === 'G') { e.preventDefault(); closeOverlays(); }
      else if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
      else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
      return;
    }
    if (body.classList.contains('backup')) {
      if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') { e.preventDefault(); showShot(bi + 1); return; }
      if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); showShot(bi - 1); return; }
      if (k === 'b' || k === 'B' || k === 'Escape') { e.preventDefault(); toggleBackup(false); return; }
    }
    switch (k) {
      case 'ArrowRight': case ' ': case 'PageDown': case 'Enter': e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp': case 'Backspace': e.preventDefault(); prev(); break;
      case 'Home': e.preventDefault(); go(0, 0); break;
      case 'End': e.preventDefault(); go(scenes.length - 1, maxStep(scenes[scenes.length - 1])); break;
      case 'f': case 'F': toggleFull(); break;
      case 'p': case 'P': togglePresenter(); break;
      case 't': case 'T': if (!body.classList.contains('editing')) timerToggle(); break;
      case 'g': case 'G': case 'Escape': if (body.classList.contains('editing') && k === 'Escape') toggleEdit(false); else openGrid(); break;
      case 'r': case 'R': toggleRead(true); break;
      case 'e': case 'E': toggleEdit(); break;
      case 'b': case 'B': toggleBackup(); break;
      case 'n': case 'N': window.open(location.href.split('#')[0] + (location.search ? '&' : '?') + 'presenter=1#' + (cur + 1), 'before-presenter', 'width=1280,height=800'); break;
      case '?': case 'h': case 'H': body.classList.add('help'); break;
      default: break;
    }
  });
  // 클릭: 오른쪽 2/3은 다음, 왼쪽 1/3은 이전 (링크·버튼·수정 중 제외)
  stage.addEventListener('click', e => {
    if (body.classList.contains('editing') || PRINT) return;
    if (e.target.closest('a,button,[contenteditable="true"]')) return;
    const r = stage.getBoundingClientRect();
    if (body.classList.contains('backup')) { (e.clientX - r.left > r.width / 3) ? showShot(bi + 1) : showShot(bi - 1); return; }
    (e.clientX - r.left > r.width / 3) ? next() : prev();
  });
  // 스와이프
  let tx = null, ty = null;
  stage.addEventListener('touchstart', e => { const p = e.changedTouches[0]; tx = p.clientX; ty = p.clientY; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (tx === null || body.classList.contains('editing')) return;
    const p = e.changedTouches[0], dx = p.clientX - tx, dy = p.clientY - ty; tx = ty = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      e.preventDefault();
      if (body.classList.contains('backup')) showShot(bi + (dx < 0 ? 1 : -1)); else (dx < 0 ? next() : prev());
    }
  });
  document.addEventListener('click', e => { if (e.target.classList && e.target.classList.contains('overlay')) closeOverlays(); });

  /* ---------------- 시작 ---------------- */
  fit();
  const hint = $('#hint');
  if (PRINT || Q.get('mode') === 'read') hint.classList.add('off'); else setTimeout(() => hint.classList.add('off'), 5000);

  const ready = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
  if (PRINT) {
    fontsReady.then(async () => {
      if (PRINT === 'backup') {
        go(scenes.findIndex(s => s.id === 's-live'), 0);
        $('#backup').classList.add('sheet'); body.classList.add('backup'); ensureShots();
        await Promise.all($$('#backup img[src]').map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))));
      } else {
        const i = Math.max(0, Math.min(scenes.length - 1, (parseInt(PRINT, 10) || 1) - 1));
        const s = Q.has('step') ? parseInt(Q.get('step'), 10) : maxStep(scenes[i]);
        go(i, s);
        if (GL && scenes[i].id === 's-reveal') GL.snap();
      }
      await ready();
      window.__ready = true;
    });
  } else {
    const start = Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1);
    go(start, 0, { silent: true });
    if (Q.get('presenter') === '1') togglePresenter(true);
    if (Q.get('mode') === 'read') toggleRead(true);
    window.__deck = { go, next, prev, state: () => ({ cur, step, total: scenes.length, max: maxStep(scenes[cur]), elapsed: elapsed(), gl: !!GL }), toggleBackup, toggleRead, toggleEdit, togglePresenter, timerToggle, timerSet: sec => { timer.acc = sec; timer.started = true; if (timer.running) timer.t0 = performance.now(); renderTimer(); } };
    fontsReady.then(() => { window.__ready = true; });
  }
})();
