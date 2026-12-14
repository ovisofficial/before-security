/* BEFORE 소개 웹사이트 — 동작 (ES 모듈, 외부 의존 없음)
   - 등장 모션(IntersectionObserver, 움직임 줄이기 존중)
   - 머리글 색 전환(어두운 구간 ↔ 밝은 구간)
   - 화면 캡처: 파일이 없으면 '화면 준비 중' 틀을 그대로 보여 줌
   - Command 화면 탭(키보드: ←/→/Home/End)
   - 검증 결과: ./results.json(빌드 때 reports/results.json을 복사)을 읽어 표로. 없으면 '측정 전'.
   ?join= 호환 이동은 boot.js가 먼저 처리한다. */

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- 등장 모션 ---------- */
function initReveal() {
  const els = [...document.querySelectorAll('.reveal')];
  if (!('IntersectionObserver' in window) || reduceMotion.matches) {
    els.forEach(el => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  els.forEach(el => io.observe(el));
  // 앵커로 바로 이동했을 때 위쪽 요소가 숨은 채로 남지 않게
  window.addEventListener('hashchange', () => {
    els.forEach(el => { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('is-in'); });
  });
}

/* ---------- 머리글 색: 머리글 바로 아래 구간의 톤을 따른다 ---------- */
function initHeaderTone() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  const sections = [...document.querySelectorAll('[data-tone]')].filter(el => el !== header);
  const update = () => {
    const probe = header.offsetHeight + 1;
    let tone = 'dark';
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      if (r.top <= probe && r.bottom > probe) { tone = s.dataset.tone; break; }
    }
    if (header.dataset.tone !== tone) header.dataset.tone = tone;
  };
  let raf = 0;
  window.addEventListener('scroll', () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; update(); });
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

/* ---------- 화면 캡처: 있으면 보여 주고, 없으면 준비 중 틀 유지 ---------- */
function initShots() {
  for (const img of document.querySelectorAll('.shot__img')) {
    const ph = img.parentElement.querySelector('.shot__ph');
    const ok = () => { img.classList.add('is-loaded'); if (ph) ph.hidden = true; };
    const missing = () => { img.classList.add('is-missing'); img.setAttribute('aria-hidden', 'true'); if (ph) ph.removeAttribute('aria-hidden'); };
    if (img.complete) {
      if (img.naturalWidth > 0) ok(); else if (img.currentSrc || img.src) missing();
    }
    img.addEventListener('load', ok, { once: true });
    img.addEventListener('error', missing, { once: true });
  }
}

/* ---------- Command 화면 탭 ---------- */
function initTabs() {
  const list = document.querySelector('.tabs[role="tablist"]');
  if (!list) return;
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) {
        panel.hidden = !on;
        // 숨어 있던 패널의 지연 로딩 이미지를 바로 불러오게
        if (on) panel.querySelectorAll('img[loading="lazy"]').forEach(i => { i.loading = 'eager'; });
      }
    }
    if (focus) tab.focus();
  };
  list.addEventListener('click', e => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) select(tab);
  });
  list.addEventListener('keydown', e => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
    else if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
    else if (e.key === 'Home') next = tabs[0];
    else if (e.key === 'End') next = tabs[tabs.length - 1];
    if (next) { e.preventDefault(); select(next, true); }
  });
}

/* ---------- 검증 결과 ---------- */
// results.json이 없을 때 보여 줄 시험 목록(숫자 없음). 실제 이름·숫자는 results.json이 정한다.
const PLANNED = [
  { id: 'unit', name: '엔진·상태 전이 단위 시험' },
  { id: 'db_local', name: '데이터베이스 권한·상태 전이 시험' },
  { id: 'db_live', name: '실서버 보안 시험' },
  { id: 'e2e_mobile', name: 'Mobile 화면 시험' },
  { id: 'e2e_command', name: 'Command 화면 시험' },
  { id: 'e2e_live', name: '실서버 PC·휴대폰 양방향 동기화' },
];

const ICON = {
  pass: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8.5 6.5 12 13 4.5"/></svg>',
  fail: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 3v6.5M8 12.5v.2"/></svg>',
  none: '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.5" stroke-dasharray="2 2.2"/></svg>',
};

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function isCount(v) { return Number.isInteger(v) && v >= 0; }

function stateCell(status, missing) {
  const td = el('td');
  let kind = 'none';
  let label = missing ? '검증 예정' : '측정 전';
  if (status === 'pass') { kind = 'pass'; label = '통과'; }
  else if (status === 'fail') { kind = 'fail'; label = '실패'; }
  const badge = el('span', `r-state r-state--${kind}`);
  badge.insertAdjacentHTML('afterbegin', ICON[kind]); // 고정 문자열(사용자 입력 아님)
  badge.append(document.createTextNode(label));
  td.append(badge);
  return td;
}

function renderResults(data, problem) {
  const body = document.getElementById('results-body');
  const meta = document.getElementById('results-meta');
  if (!body || !meta) return;
  body.replaceChildren();
  const suites = Array.isArray(data?.suites) && data.suites.length ? data.suites : null;
  const rows = suites || PLANNED.map(p => ({ ...p, status: 'not_run', _missing: true }));

  for (const s of rows) {
    const tr = el('tr');
    const name = el('td', null, String(s.name || s.id || '이름 없는 시험'));
    if (typeof s.evidence === 'string' && s.evidence) name.append(el('span', 'r-ev', s.evidence));
    tr.append(name);

    const measured = (s.status === 'pass' || s.status === 'fail') && isCount(s.passed) && isCount(s.total) && s.total > 0;
    const num = el('td', `r-num${measured ? '' : ' is-empty'}`);
    if (measured) {
      num.textContent = `${s.passed} / ${s.total}`;
      num.setAttribute('aria-label', `${s.total}개 중 ${s.passed}개 통과`);
    } else {
      num.textContent = s._missing ? '검증 예정' : '측정 전';
    }
    tr.append(num);

    tr.append(el('td', 'r-env', s.env ? String(s.env) : '—'));
    tr.append(stateCell(s.status, !!s._missing));
    body.append(tr);
  }

  if (problem) {
    meta.textContent = `${problem} 숫자 대신 ‘검증 예정’으로 보여 드려요.`;
  } else {
    const when = data?.updated_at ? new Date(data.updated_at) : null;
    meta.textContent = when && !Number.isNaN(when.getTime())
      ? `마지막 기록: ${when.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} · 출처: reports/results.json`
      : '아직 기록된 시험 결과가 없어요. 결과가 기록되면 여기에 그대로 나타나요. · 출처: reports/results.json';
  }
}

async function initResults() {
  if (!document.getElementById('results-body')) return;
  try {
    const res = await fetch('./results.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) { renderResults(null, '시험 결과 파일을 아직 찾을 수 없어요.'); return; }
    const data = await res.json();
    renderResults(data, null);
  } catch {
    renderResults(null, '시험 결과 파일을 읽지 못했어요.');
  }
}

initShots();
initReveal();
initHeaderTone();
initTabs();
initResults();
