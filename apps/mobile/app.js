// =====================================================================
// BEFORE Mobile (직원용 PWA, /m/) — ARCHITECTURE §7.1, §9
// 흐름: 참여 → 오늘 → 검토하기(받은 것·요청 내용·의도) → 결과 → 노출 정보 → 보고 → 사건 → 기록
// 규칙: 데이터는 textContent로만(ui.h), 상태는 아이콘+문구, "안전" 판정 문구 없음,
//       서버가 받기 전에는 '서버에 저장됨'을 표시하지 않음(규칙 0.7).
// =====================================================================
import * as ui from '../shared/ui.js';
import * as engine from '../shared/engine.js';
import * as data from '../shared/data.js';
import { maskSensitive, maskDeep, detectSensitive, SENSITIVE_LABELS } from '../shared/mask.js';
import { SOURCES } from '../shared/sources.js';

const { h, icon, replace } = ui;

/* ------------------------------------------------------------------ */
/* 기본 데이터(문구)                                                    */
/* ------------------------------------------------------------------ */
// 유형·의도·노출 라벨은 공용 엔진(Command와 같은 말)을 쓴다. 아이콘만 앱에서 고른다(경고 아이콘은 쓰지 않음).
const KIND_ICON = { login_approval: 'user', mfa_code: 'phone', app_permission: 'shield', consent: 'note', message: 'link', other: 'help-circle' };
const KIND_LIST = (engine.KIND_ORDER || Object.keys(engine.KINDS || {})).map(k => ({ value: k, title: engine.KINDS[k].label, desc: engine.KINDS[k].desc, icon: KIND_ICON[k] || 'dot' }));
const KIND = Object.fromEntries(KIND_LIST.map(k => [k.value, k]));
const INTENT_ICON = { initiated: 'user', not_initiated: 'x', unsure: 'help-circle' };
const INTENT_DESC = { initiated: '방금 내가 시작한 일이에요', not_initiated: '내가 요청한 적이 없어요', unsure: '기억이 확실하지 않아도 괜찮아요' };
const intentList = kind => (engine.intentOptions ? engine.intentOptions(kind) : [{ value: 'initiated', label: '내가 직접 하던 중' }, { value: 'not_initiated', label: '하지 않았어요' }, { value: 'unsure', label: '모르겠어요' }])
  .map(o => ({ value: o.value, title: o.label, desc: INTENT_DESC[o.value], icon: INTENT_ICON[o.value] }));
const EXPOSURE_FALLBACK = engine.EXPOSURES || [];
const PERMISSIONS = [
  ['accessibility', '접근성(화면 제어)'], ['device_admin', '기기 관리자'], ['read_sms', '문자 읽기'], ['contacts', '연락처'],
  ['overlay', '다른 앱 위에 표시'], ['install_unknown', '출처 모를 앱 설치'], ['camera', '카메라'], ['location', '위치'],
];
const CONSENT_FLAGS = [
  ['preChecked', '선택 항목이 미리 체크돼 있어요'], ['thirdParty', '다른 회사에 제공한대요'], ['marketing', '광고·마케팅 수신이 들어 있어요'],
];
// 훈련 시나리오(가상)는 공용 엔진의 목록을 쓴다(Command·발표와 같은 이야기).
function scenarios() {
  return (engine.TRAINING_SCENARIOS || []).filter(sc => KIND[sc.kind]).map(sc => ({
    id: sc.id, title: sc.title, story: sc.story || '', kind: sc.kind, request: sc.request || {},
    exposures: (sc.suggestedExposures || []).map(e => e.code),
  }));
}

/* ------------------------------------------------------------------ */
/* 앱 상태                                                              */
/* ------------------------------------------------------------------ */
const params = new URLSearchParams(location.search);
const MODE = typeof data.backendMode === 'function' ? data.backendMode() : (params.get('backend') === 'mock' ? 'mock' : 'supabase');
const LS = { org: 'before.m.org', name: 'before.m.name', install: 'before.m.installHint', orgCache: 'before.m.orgCache' };
const DRAFT_KEY = 'before.m.draft.v1';
const S = {
  be: null, uid: null, status: { conn: 'connecting' }, org: null, memberships: [], names: new Map(),
  view: null, notReady: false, unsub: null, lastRoute: '', exposureTypes: null, myTaskStatus: new Map(),
};
const $ = id => document.getElementById(id);
const els = {};

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* 저장 불가 */ } },
};
function loadDraft() { try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; } }
function saveDraft(d) { try { d ? sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)) : sessionStorage.removeItem(DRAFT_KEY); } catch { /* 저장 불가 */ } }
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
function newDraft(extra = {}) { return { crid: newId(), step: 1, kind: null, request: {}, intent: null, training: false, scenarioId: null, analysis: null, exposures: [], ...extra }; }

/** 오류 → 한국어 안내 (data.js 표준 오류 {code, message}) */
function errText(e, fallback = '처리하지 못했어요. 잠시 뒤 다시 해 주세요.') {
  const code = e?.code;
  if (code === 'network') return '연결이 끊겨 있어요. 연결되면 다시 해 주세요.';
  if (code === 'rate') return '요청이 많아 잠시 멈췄어요. 조금 뒤에 다시 해 주세요.';
  if (code === 'not_ready') return '서버를 준비하고 있어요. 백업 시연 모드로 계속할 수 있어요.';
  if (code === 'conflict') return '다른 곳에서 먼저 바뀌었어요. 최신 내용으로 바꿨어요.';
  if (code === 'forbidden') return '이 작업을 할 권한이 없어요.';
  return e?.message || fallback;
}
/** 실시간 이벤트가 몰려 와도 한 번만 다시 그리기 */
function coalesce(fn, ms = 120) {
  let t = null, running = null, again = false;
  const run = async () => {
    if (running) { again = true; return; }
    running = (async () => { try { await fn(); } finally { running = null; if (again) { again = false; schedule(); } } })();
  };
  const schedule = () => { clearTimeout(t); t = setTimeout(run, ms); };
  return schedule;
}
const rowOf = p => (p && (p.new || p.record || p.row)) || p || {};
const isMine = inc => !inc?.reporter_id || !S.uid || inc.reporter_id === S.uid;
const isTraining = inc => !!(inc?.request?.training || inc?.request?.scenario_id || inc?.request?.scenarioId);
const kindTitle = k => KIND[k]?.title || '받은 요청';
const nameOf = id => (id && S.names.get(id)) || (id && id === S.uid ? '나' : '');

/* ------------------------------------------------------------------ */
/* 공통 화면 조각                                                        */
/* ------------------------------------------------------------------ */
function setFlow(on) { els.app.classList.toggle('is-flow', !!on); els.tabs.hidden = !!on || !S.org; }
function dock(...children) { replace(els.dock, ...children); }
function actionBar(...children) { return h('div', { class: 'action-bar' }, ...children); }
function flowBar({ back, backLabel = '이전 단계로', close = true, step, training }) {
  return h('div', { class: 'm-flowbar' },
    back ? h('a', { class: 'btn btn--quiet btn--icon', href: back, 'aria-label': backLabel }, icon('chevron-right', { className: 'm-flip' })) : null,
    step ? h('span', { class: 'm-steps', text: `검토하기 · ${step} / 3` }) : null,
    !step && training ? ui.trainingBadge() : null,
    step ? h('span', { class: 'm-progress', 'aria-hidden': 'true' }, [1, 2, 3].map(i => h('span', { class: i <= step ? 'is-on' : null }))) : h('span', { class: 'spacer' }),
    close ? h('a', { class: 'btn btn--quiet btn--icon', href: '#/today', 'aria-label': '검토 닫기', onclick: () => saveDraft(null) }, icon('x')) : null);
}
function sectionHead(title, extra) { return h('div', { class: 'm-section__head' }, h('h2', { text: title }), extra || null); }
function focusH1() {
  const t = els.main.querySelector('h1');
  if (!t) return;
  t.tabIndex = -1;
  t.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
/** 다시 그릴 때 포커스가 사라지지 않게: data-fk가 같은 요소로 돌려 놓기 */
function keepFocus(container, draw) {
  const a = document.activeElement;
  const key = a && container.contains(a) ? a.dataset?.fk : null;
  draw();
  if (key) { const n = container.querySelector(`[data-fk="${CSS.escape(key)}"]`); if (n) n.focus({ preventScroll: true }); }
}

/* 연결 상태 · 띠 */
function updateConn() {
  const st = S.status || {};
  const pending = (st.pending ?? 0) || 0;
  let conn = st.conn || 'connecting';
  if (!navigator.onLine) conn = 'offline';
  if (MODE === 'mock' && conn === 'live') conn = 'mock';
  els.connCtl.update({ conn, lastSyncAt: st.lastSyncAt, pending });
  renderBanners();
}
let installEvt = null;
function renderBanners() {
  const list = [];
  const offline = !navigator.onLine || S.status?.conn === 'offline';
  if (offline) list.push(ui.banner('offline'));
  // 서버 준비 중(not_ready)은 전용 화면(viewNotReady)이 안내하므로 띠를 겹쳐 띄우지 않는다
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (!standalone && !store.get(LS.install) && S.org && (installEvt || isIOS) && /^#\/today/.test(location.hash)) {
    list.push(h('div', { class: 'm-install' }, icon('phone', { size: 'sm' }),
      h('span', { class: 'm-install__text', text: installEvt ? '홈 화면에 추가하면 앱처럼 바로 열려요.' : '공유 버튼 → "홈 화면에 추가"로 앱처럼 열 수 있어요.' }),
      installEvt ? h('button', { type: 'button', class: 'btn btn--quiet', onclick: async () => { installEvt.prompt(); try { await installEvt.userChoice; } catch { /* 무시 */ } installEvt = null; store.set(LS.install, '1'); renderBanners(); } }, '추가하기') : null,
      h('button', { type: 'button', class: 'btn btn--quiet btn--icon', 'aria-label': '설치 안내 닫기', onclick: () => { store.set(LS.install, '1'); renderBanners(); } }, icon('x'))));
  }
  replace(els.banners, ...list);
}
function backupHref() {
  const p = new URLSearchParams(location.search); p.set('backend', 'mock');
  return `./?${p.toString()}${location.hash || ''}`;
}

/* 탭 */
function renderTabs(route) {
  const tab = (href, label, iconName, key, primary) => h('a', {
    // 사건 화면에서는 "했어요"가 주 행동이에요. 가운데 탭을 채운 알약으로 두면 주 행동이 둘이 돼요(Hick).
    class: ['m-tab', primary && 'm-tab--primary', primary && /^#\/incident\//.test(location.hash) && 'm-tab--muted'], href, 'aria-current': key === route ? 'page' : null,
  }, primary ? h('span', { class: 'm-tab__pill', 'aria-hidden': 'true' }, icon(iconName)) : icon(iconName), h('span', { class: 'm-tab__label', text: label }));
  replace(els.tabs,
    tab('#/today', '오늘', 'shield', 'today'),
    tab('#/review', '검토하기', 'pause', 'review', true),
    tab('#/history', '기록', 'clock', 'history'));
}

/* ------------------------------------------------------------------ */
/* 라우터                                                               */
/* ------------------------------------------------------------------ */
const ROUTES = [
  [/^#\/join$/, viewJoin, 'join'],
  [/^#\/today$/, viewToday, 'today'],
  [/^#\/review$/, viewReview, 'review'],
  [/^#\/review\/result$/, viewResult, 'review'],
  [/^#\/exposure$/, viewExposure, 'review'],
  [/^#\/incident\/([\w-]+)$/, viewIncident, 'history'],
  [/^#\/history$/, viewHistory, 'history'],
];
let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  let hash = location.hash || '';
  if (S.notReady && MODE !== 'mock') return viewNotReady();
  if (!S.org && hash !== '#/join') { location.replace('#/join'); return; }
  if (!ROUTES.some(([re]) => re.test(hash))) { location.replace(S.org ? '#/today' : '#/join'); return; }
  const [re, view, tabKey] = ROUTES.find(([r]) => r.test(hash));
  const m = hash.match(re);
  try { S.view?.cleanup?.(); } catch { /* 무시 */ }
  S.view = { onRealtime: null, cleanup: null };
  dock();
  setFlow(false);
  renderTabs(tabKey);
  renderBanners();
  replace(els.main);
  const routeChanged = hash !== S.lastRoute;
  S.lastRoute = hash;
  try {
    await view(S.view, m[1]);
  } catch (e) {
    console.error(e);
    if (seq !== renderSeq) return;
    replace(els.main, h('h1', { text: '화면을 열지 못했어요' }), ui.errorState({ title: '잠시 문제가 생겼어요', body: errText(e), onRetry: () => render() }));
  }
  if (seq === renderSeq && routeChanged) focusH1();
}

/* ------------------------------------------------------------------ */
/* 서버 준비 중                                                          */
/* ------------------------------------------------------------------ */
function viewNotReady() {
  setFlow(true); dock();
  replace(els.main,
    h('h1', { text: '서버를 준비하고 있어요' }),
    h('p', { class: 'm-lead', text: 'BEFORE 서버 기능이 아직 열리지 않았어요. 준비되면 이 주소 그대로 쓸 수 있어요.' }),
    h('div', { class: 'notice notice--unknown' }, icon('clock'), h('div', { class: 'notice__body' },
      h('p', { class: 'notice__title', text: '지금 해 볼 수 있는 방법' }),
      h('p', { text: '백업 시연 모드에서는 이 브라우저 안에서 모든 흐름을 해 볼 수 있어요. 서버에는 아무것도 보내지 않아요.' }))),
    h('a', { class: 'btn btn--primary btn--lg btn--block', href: backupHref() }, '백업 시연 모드로 열기'));
  focusH1();
}

/* ------------------------------------------------------------------ */
/* 참여                                                                 */
/* ------------------------------------------------------------------ */
async function viewJoin(view) {
  setFlow(true);
  const codeFromUrl = (params.get('join') || '').trim().toUpperCase();
  const errBox = h('div', { class: 'm-inline-error', role: 'alert' });
  const code = h('input', { class: 'input input--code', id: 'join-code', name: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '12', inputmode: 'text', value: codeFromUrl, 'aria-describedby': 'join-code-hint', 'data-fk': 'code' });
  const name = h('input', { class: 'input', id: 'join-name', name: 'nickname', autocomplete: 'nickname', maxlength: '20', value: store.get(LS.name) || '', 'aria-describedby': 'join-name-hint', 'data-fk': 'name' });
  const sv = ui.saveState();
  const submit = h('button', { type: 'submit', form: 'join-form', class: 'btn btn--primary btn--lg btn--block' }, '참여하기');
  const form = h('form', { class: 'm-form', id: 'join-form', novalidate: true, onsubmit: e => { e.preventDefault(); doJoin(); } },
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'join-code', text: '초대 코드' }), code,
      h('p', { class: 'field__hint', id: 'join-code-hint', text: codeFromUrl ? '초대 링크에서 코드를 채워 뒀어요.' : '보안팀이 알려 준 코드예요.' })),
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'join-name', text: '표시 이름' }), name,
      h('p', { class: 'field__hint', id: 'join-name-hint', text: '보안팀 화면에 이 이름으로 보여요. 실명이 아니어도 돼요.' })),
    errBox);
  const current = S.org ? h('div', { class: 'notice notice--neutral' }, icon('user'), h('div', { class: 'notice__body' },
    h('p', { text: `지금은 ${S.org.name || '조직'}에 참여해 있어요.` }), h('a', { href: '#/today' }, '오늘 화면으로 가기'))) : null;
  replace(els.main,
    h('div', { class: 'm-join-hero' },
      h('span', { class: 'm-brand__mark', 'aria-hidden': 'true' }, h('span', { class: 'm-brand__bar' }), h('span', { class: 'm-brand__dot' })),
      h('h1', { text: '조직에 참여해요' }),
      h('p', { class: 'm-slogan', text: '클릭하기 전에, 이해할 권리.' }),
      h('p', { class: 'm-muted', text: '초대 코드와 표시 이름만 있으면 돼요. 다른 개인정보는 묻지 않아요.' })),
    current, form);
  dock(actionBar(h('div', { class: 'm-dock__row' }, sv.el), submit));
  if (!codeFromUrl) setTimeout(() => {}, 0);

  let busy = false;
  async function doJoin() {
    if (busy) return;
    errBox.replaceChildren();
    code.removeAttribute('aria-invalid'); name.removeAttribute('aria-invalid');
    const c = code.value.replace(/\s+/g, '').toUpperCase();
    const n = name.value.trim();
    if (!c) { showErr('초대 코드를 넣어 주세요.', code); return; }
    if (!n) { showErr('표시 이름을 넣어 주세요.', name); return; }
    if (n.length > 20) { showErr('표시 이름은 20자까지 쓸 수 있어요.', name); return; }
    if (!navigator.onLine) { showErr('오프라인이에요. 연결되면 다시 눌러 주세요.'); return; }
    busy = true; submit.setAttribute('aria-busy', 'true'); sv.set('saving', { message: '확인하는 중…' });
    try {
      const res = await S.be.joinOrg(c, n);
      if (!res || !res.org_id) { sv.set('idle'); showErr('코드를 찾지 못했어요. 글자를 다시 확인해 주세요.', code); return; }
      if (res.role !== 'employee' && res.role !== 'security_admin') { sv.set('idle'); showErr('역할을 확인하지 못했어요. 다시 시도해 주세요.'); return; }
      store.set(LS.name, n);
      store.set(LS.org, res.org_id);
      store.set(LS.orgCache, JSON.stringify({ org_id: res.org_id, name: res.name || '', role: res.role }));
      S.org = { org_id: res.org_id, name: res.name, role: res.role };
      sv.set('saved', { message: '참여했어요' });
      afterOrgChanged();
      // 주소에서 join 코드 지우기(새로고침해도 다시 시도하지 않게)
      const p = new URLSearchParams(location.search); p.delete('join');
      history.replaceState(null, '', `${location.pathname}${p.toString() ? '?' + p : ''}#/join`);
      showJoined(res);
    } catch (e) {
      sv.set('idle');
      if (e?.code === 'not_ready') {
        showErr('서버를 준비하고 있어요.');
        errBox.append(h('a', { href: backupHref() }, '백업 시연 모드로 열기'));
      } else if (e?.reason === 'invalid_code' || (e?.code === 'validation' && /code|코드/i.test(e?.reason || e?.message || ''))) showErr('코드를 찾지 못했어요. 글자를 다시 확인해 주세요.', code);
      else if (e?.code === 'rate') showErr(e?.message || '시도가 많아 잠시 멈췄어요. 1시간쯤 뒤에 다시 해 주세요.');
      else if (e?.code === 'network') showErr('연결이 끊겨 있어요. 연결되면 다시 눌러 주세요.');
      else showErr(errText(e, '참여하지 못했어요. 코드를 다시 확인해 주세요.'));
    } finally { busy = false; submit.removeAttribute('aria-busy'); }
  }
  function showErr(text, field) {
    errBox.replaceChildren(icon('alert-circle', { size: 'sm' }), h('span', { text }));
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
  }
  function showJoined(res) {
    const roleWithRo = res.role === 'security_admin' ? '보안 담당자로' : res.role === 'employee' ? '직원으로' : '구성원으로';
    replace(els.main,
      h('h1', { text: '참여했어요' }),
      h('div', { class: 'm-joined', role: 'status' },
        h('span', { class: 'm-joined__org', text: res.name || '조직' }),
        h('span', null, ui.badge('resolved', `${roleWithRo} 참여`, { iconName: 'check' })),
        h('p', { class: 'm-muted', text: '역할은 서버에 저장된 초대 정보로 정해졌어요.' })),
      res.role === 'security_admin' ? h('div', { class: 'notice notice--active' }, icon('desktop'), h('div', { class: 'notice__body' },
        h('p', { text: '보안 담당자는 PC의 BEFORE Command에서 사건을 처리해요.' }), h('a', { href: '../command/' + (MODE === 'mock' ? '?backend=mock' : '') }, 'BEFORE Command 열기'))) : null,
      h('p', { class: 'm-lead', text: '의심스러운 요청을 받으면 누르기 전에 여기서 같이 살펴봐요.' }));
    dock(actionBar(h('a', { class: 'btn btn--primary btn--lg btn--block', href: '#/today' }, '시작하기')));
    focusH1();
  }
}

/* ------------------------------------------------------------------ */
/* 오늘                                                                 */
/* ------------------------------------------------------------------ */
async function viewToday(view) {
  const h1 = h('h1', { text: '오늘' });
  const body = h('div', { class: 'stack stack--lg' }, ui.skeleton({ lines: 4 }));
  // 보내지 못한 보고(outbox)는 서버 상태와 상관없이 늘 보여요: "전송 대기"를 숨기지 않기(규칙 0.7, 통제감)
  let pendingN = 0;
  try { const l = S.be.outbox?.list?.(); pendingN = Array.isArray(l) ? l.length : 0; } catch { /* 무시 */ }
  const pendingBox = pendingN ? h('div', { class: 'notice notice--unknown', role: 'status' }, icon('clock'),
    h('div', { class: 'notice__body' }, h('p', { class: 'notice__title', text: `전송 대기 ${pendingN}건` }),
      h('p', { text: '연결되면 자동으로 보내요. 보안팀에는 아직 전달되지 않았어요.' }))) : null;
  replace(els.main, h1, pendingBox, body);
  async function load() {
    const incs = (await S.be.listIncidents(S.org.org_id) || []).filter(isMine);
    const active = incs.filter(i => i.status !== 'verified').sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
    const taskLists = await Promise.all(active.map(i => S.be.listTasks(i.id).then(ts => ts || []).catch(() => [])));
    const todos = [];
    active.forEach((inc, i) => taskLists[i].filter(t => t.owner_role === 'employee' && t.status === 'todo').sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).forEach(t => todos.push({ t, inc })));
    return { incs, active, todos };
  }
  async function draw() {
    let d;
    try { d = await load(); } catch (e) {
      replace(body, ui.errorState({ body: errText(e), onRetry: draw })); return;
    }
    h1.textContent = d.todos.length ? `지금 할 일이 ${d.todos.length}개 있어요` : d.active.length ? '보안팀과 함께 처리하고 있어요' : '받은 요청이 있으면 같이 살펴봐요';
    const parts = [];
    if (d.todos.length) {
      const shown = d.todos.slice(0, 3);
      parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'sec-todo' },
        h('div', { class: 'm-section__head' }, h('h2', { id: 'sec-todo', text: '지금 할 일' }), h('span', { class: 'm-muted', text: `${d.todos.length}개` })),
        h('ul', { class: 'm-rows', role: 'list' }, shown.map(({ t, inc }) => h('li', null,
          h('a', { class: 'm-todo', href: `#/incident/${inc.id}` }, h('span', { class: 'm-todo__box', 'aria-hidden': 'true' }),
            h('span', null, h('span', { class: 'm-todo__title', text: t.title }), h('span', { class: 'm-todo__meta', text: ` · ${inc.title || kindTitle(inc.kind)}` })),
            icon('chevron-right'))))),
        d.todos.length > 3 ? h('a', { class: 'btn btn--quiet', href: `#/incident/${d.todos[3].inc.id}` }, `할 일 ${d.todos.length - 3}개 더 보기`) : null));
    }
    if (d.active.length) {
      parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'sec-active' },
        h('h2', { id: 'sec-active', text: '진행 중인 사건' }),
        h('div', { class: 'stack stack--sm' }, d.active.slice(0, 3).map(inc => caseCard(inc))),
        d.active.length > 3 ? h('a', { class: 'btn btn--quiet', href: '#/history' }, `사건 ${d.active.length - 3}개 더 보기`) : null));
    } else {
      parts.push(ui.emptyState({ iconName: 'pause', title: '진행 중인 사건이 없어요',
        body: '로그인 승인, 인증번호 요구처럼 낯선 요청을 받으면 누르기 전에 검토해 보세요.',
        action: h('a', { class: 'btn btn--primary', href: '#/review', onclick: () => saveDraft(newDraft()) }, '받은 요청 검토하기') }));
    }
    parts.push(scenarioSection());
    replace(body, ...parts);
  }
  view.onRealtime = coalesce(draw);
  await draw();
}
function nextLine(inc) {
  return {
    reported: '보안팀 확인을 기다리고 있어요',
    acknowledged: '보안팀이 대응 계획을 만들고 있어요',
    action_assigned: '대응 계획이 도착했어요. 할 일을 확인해 주세요',
    employee_reported: '보안팀이 조치를 확인하고 있어요',
    verified: '검증까지 끝났어요',
  }[inc.status] || '';
}
function caseCard(inc) {
  return h('a', { class: 'm-case', href: `#/incident/${inc.id}` },
    h('div', { class: 'm-case__head' },
      h('span', null, h('span', { class: 'm-case__title', text: inc.title || kindTitle(inc.kind) }),
        h('span', { class: 'm-row__meta' }, ui.fmtRelative(inc.created_at), isTraining(inc) ? ui.trainingBadge('훈련') : null)),
      ui.statusBadge(inc.status)),
    ui.pipeline(inc, { compact: true }),
    h('span', { class: 'm-case__next' }, icon('arrow', { size: 'sm' }), nextLine(inc)));
}
function scenarioSection() {
  return h('section', { class: 'm-section', 'aria-labelledby': 'sec-train' },
    h('div', { class: 'm-section__head' }, h('h2', { id: 'sec-train', text: '훈련 시나리오로 연습하기' })),
    h('p', null, ui.trainingBadge()),
    h('div', { class: 'm-scenarios' }, scenarios().map(sc => h('button', {
      type: 'button', class: 'm-scenario', 'data-scenario': sc.id,
      onclick: () => startScenario(sc),
    }, icon(KIND[sc.kind]?.icon || 'shield'), h('span', null, h('span', { class: 'm-scenario__title', text: sc.title }), null), icon('chevron-right')))));
}
function startScenario(sc) {
  saveDraft(newDraft({ step: 2, kind: sc.kind, request: JSON.parse(JSON.stringify(sc.request || {})), training: true, scenarioId: sc.id, story: sc.story, exposures: [], scenarioExposures: sc.exposures || [] }));
  if (location.hash === '#/review') render(); else location.hash = '#/review';
}

/* ------------------------------------------------------------------ */
/* 기록                                                                 */
/* ------------------------------------------------------------------ */
async function viewHistory(view) {
  const body = h('div', null, ui.skeleton({ lines: 4 }));
  replace(els.main, h('h1', { text: '기록' }), h('p', { class: 'm-muted', text: '내가 보안팀에 보고한 사건이에요.' }), body);
  async function draw() {
    let incs;
    try { incs = (await S.be.listIncidents(S.org.org_id) || []).filter(isMine); } catch (e) { replace(body, ui.errorState({ body: errText(e), onRetry: draw })); return; }
    incs.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (!incs.length) {
      replace(body, ui.emptyState({ iconName: 'clock', title: '아직 보고한 사건이 없어요', body: '검토 결과를 보안팀에 보고하면 여기에 모여요.',
        action: h('a', { class: 'btn btn--primary', href: '#/review', onclick: () => saveDraft(newDraft()) }, '받은 요청 검토하기') }));
      return;
    }
    replace(body, h('ul', { class: 'm-rows', role: 'list' }, incs.map(inc => h('li', null,
      h('a', { class: 'm-row', href: `#/incident/${inc.id}` },
        h('span', null,
          h('span', { class: 'm-row__title', text: inc.title || kindTitle(inc.kind) }),
          h('span', { class: 'm-row__meta' }, h('time', { class: 'num', datetime: inc.created_at }, ui.fmtDateTime(inc.created_at)), isTraining(inc) ? ui.trainingBadge('훈련') : null)),
        h('span', { class: 'stack stack--xs' }, ui.statusBadge(inc.status)))))));
  }
  view.onRealtime = coalesce(draw);
  await draw();
}

/* ------------------------------------------------------------------ */
/* 검토하기 1~3단계                                                      */
/* ------------------------------------------------------------------ */
async function viewReview(view) {
  setFlow(true);
  let d = loadDraft();
  if (!d || d.reported) { d = newDraft(); saveDraft(d); }
  const step = Math.min(3, Math.max(1, d.step || 1));
  const err = h('div', { class: 'm-inline-error', role: 'alert' });
  const showErr = (t, focusEl) => { err.replaceChildren(icon('alert-circle', { size: 'sm' }), h('span', { text: t })); focusEl?.focus(); };
  const go = s => { d.step = s; saveDraft(d); render().then(focusH1); };
  const top = flowBar({ back: step > 1 ? null : null, step });
  const training = d.training ? h('p', null, ui.trainingBadge()) : null;
  const back = step > 1 ? h('button', { type: 'button', class: 'btn btn--secondary btn--lg', onclick: () => go(step - 1) }, '이전') : null;

  if (step === 1) {
    const list = ui.choiceList({ label: '받은 것', options: KIND_LIST, value: d.kind, onChange: v => { if (d.kind !== v) { d.request = {}; d.training = false; d.scenarioId = null; } d.kind = v; saveDraft(d); err.replaceChildren(); } });
    replace(els.main, top, training,
      h('h1', { text: '무엇을 받았나요?' }),
      h('p', { class: 'm-muted', text: '가장 가까운 것 하나를 골라 주세요.' }),
      list.el, err,
      h('details', { class: 'm-details' }, h('summary', null, icon('chevron-right', { size: 'sm' }), '훈련 시나리오로 연습하기'),
        h('div', { class: 'm-details__body' }, h('p', null, ui.trainingBadge()), h('div', { class: 'm-scenarios' }, scenarios().map(sc => h('button', { type: 'button', class: 'm-scenario', 'data-scenario': sc.id, onclick: () => startScenario(sc) },
          icon(KIND[sc.kind]?.icon || 'shield'), h('span', null, h('span', { class: 'm-scenario__title', text: sc.title }), null), icon('chevron-right')))))));
    dock(actionBar(h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', onclick: () => {
      if (!d.kind) return showErr('받은 것을 하나 골라 주세요.', list.el.querySelector('[tabindex="0"]'));
      go(2);
    } }, '다음')));
    return;
  }

  if (step === 2) {
    const fields = requestFields(d);
    replace(els.main, top, training,
      h('h1', { text: '요청 내용을 알려 주세요' }),
      d.story ? h('p', { class: 'm-story', text: d.story }) : null,
      h('p', { class: 'm-muted', text: d.training ? '시나리오 내용을 미리 채워 뒀어요. 아는 것만 고치면 돼요.' : `${kindTitle(d.kind)} · 아는 것만 채우면 돼요. 비워 둬도 괜찮아요.` }),
      fields, err);
    dock(actionBar(h('div', { class: 'cluster' }, back, h('button', { type: 'button', class: 'btn btn--primary btn--lg spacer', onclick: () => go(3) }, '다음'))));
    return;
  }

  // step 3
  const list = ui.choiceList({ label: '지금 하려던 일', options: intentList(d.kind), value: d.intent, onChange: v => { d.intent = v; saveDraft(d); err.replaceChildren(); } });
  replace(els.main, top, training,
    h('h1', { text: '내가 직접 하던 일인가요?' }),
    h('p', { class: 'm-muted', text: `${kindTitle(d.kind)}을(를) 받기 직전에 무엇을 하고 있었는지 떠올려 보세요.` }),
    list.el, err);
  dock(actionBar(h('div', { class: 'cluster' }, back, h('button', { type: 'button', class: 'btn btn--primary btn--lg spacer', onclick: () => {
    if (!d.intent) return showErr('셋 중 하나를 골라 주세요.', list.el.querySelector('[tabindex="0"]'));
    const request = cleanRequest(d);
    d.request = request;
    d.analysis = engine.analyzeRequest({ kind: d.kind, intent: d.intent, request });
    saveDraft(d);
    location.hash = '#/review/result';
  } }, '결과 보기'))));
}

/** 2단계 입력란: 유형마다 꼭 필요한 것만 */
function requestFields(d) {
  const r = d.request || (d.request = {});
  const set = (k, v) => { if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete r[k]; else r[k] = v; saveDraft(d); };
  const text = (k, label, { placeholder, hint } = {}) => {
    const id = `f-${k}`;
    return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id, text: label }),
      h('input', { class: 'input', id, value: r[k] ?? '', placeholder: placeholder || null, maxlength: '80', autocomplete: 'off', 'aria-describedby': hint ? `${id}-hint` : null, oninput: e => set(k, e.target.value) }),
      hint ? h('p', { class: 'field__hint', id: `${id}-hint`, text: hint }) : null);
  };
  const seg = (k, label, options, cast = v => v) => {
    const s = ui.segmented({ label, options, value: r[k] != null ? String(r[k]) : null, block: true, onChange: v => set(k, cast(v)) });
    return h('div', { class: 'field' }, h('span', { class: 'field__label', text: label }), s.el);
  };
  const freeText = (label, placeholder) => {
    const id = 'f-text';
    const preview = h('p', { class: 'm-mask-preview', 'aria-live': 'polite' });
    const upd = v => {
      const found = detectSensitive(v);
      preview.textContent = found.length ? `저장될 모습: ${maskSensitive(v)}  (${found.map(t => SENSITIVE_LABELS[t] || t).join(', ')} 가림)` : '';
    };
    const ta = h('textarea', { class: 'textarea', id, maxlength: '1000', placeholder: placeholder || null, 'aria-describedby': `${id}-hint`, oninput: e => { set('text', e.target.value); upd(e.target.value); } });
    ta.value = r.text || '';
    upd(ta.value);
    return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id, text: label }), ta,
      h('p', { class: 'field__hint m-hint', id: `${id}-hint` }, icon('alert-circle', { size: 'sm' }),
        h('span', { text: '전화번호·주민번호·카드번호·인증번호 같은 값은 지워 주세요. 남아 있어도 저장하기 전에 ●●●로 가려요.' })), preview);
  };
  const k = d.kind;
  if (k === 'login_approval') return h('div', { class: 'm-fields' },
    text('service', '어떤 서비스인가요?', { placeholder: '예: 회사 메일' }),
    text('location', '화면에 보인 위치', { placeholder: '예: 서울, 해외' }),
    text('device', '화면에 보인 기기', { placeholder: '예: Windows PC' }),
    text('time', '받은 시각', { placeholder: '예: 02:14' }),
    seg('repeatCount', '최근 10분 동안 몇 번 받았나요?', [{ value: '1', label: '1번' }, { value: '2', label: '2번' }, { value: '3', label: '3번 이상' }], v => Number(v)),
    seg('numberMatch', '숫자 맞추기 화면이 있었나요?', [{ value: 'shown_match', label: '숫자 같음' }, { value: 'shown_mismatch', label: '숫자 다름' }, { value: 'none', label: '없었음' }]));
  if (k === 'mfa_code') return h('div', { class: 'm-fields' },
    seg('askedFor', '무엇을 달라고 했나요?', [{ value: 'code', label: '인증번호' }, { value: 'password', label: '비밀번호' }, { value: 'remote_app', label: '앱 설치' }, { value: 'transfer', label: '송금' }]),
    freeText('들은 말이나 받은 문구', '예: 보안팀인데 방금 간 번호를 불러 달래요'));
  if (k === 'app_permission') {
    const chips = ui.chipGroup({ label: '요구한 권한', options: PERMISSIONS.map(([value, label]) => ({ value, label })), value: r.permissions || [], onChange: v => set('permissions', v) });
    return h('div', { class: 'm-fields' }, text('appPurpose', '이 앱이 하는 일', { placeholder: '예: 손전등' }),
      h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'perm-label', text: '요구한 권한 (모두 고르기)' }), chips.el));
  }
  if (k === 'consent') {
    const items = r.consentItems || [];
    const on = CONSENT_FLAGS.filter(([f]) => items.some(it => !it.required && it[f])).map(([f]) => f);
    const chips = ui.chipGroup({ label: '동의 화면에서 본 것', options: CONSENT_FLAGS.map(([value, label]) => ({ value, label })), value: on, onChange: v => {
      const next = [{ label: '필수 약관', required: true, thirdParty: false, marketing: false, preChecked: true }];
      if (v.includes('thirdParty')) next.push({ label: '제3자 제공', required: false, thirdParty: true, marketing: false, preChecked: v.includes('preChecked') });
      if (v.includes('marketing')) next.push({ label: '마케팅 수신', required: false, thirdParty: false, marketing: true, preChecked: v.includes('preChecked') });
      if (v.includes('preChecked') && next.length === 1) next.push({ label: '선택 항목', required: false, thirdParty: false, marketing: false, preChecked: true });
      set('consentItems', next);
    } });
    return h('div', { class: 'm-fields' }, text('service', '어디에서 받은 동의인가요?', { placeholder: '예: 이벤트 페이지' }),
      h('div', { class: 'field' }, h('span', { class: 'field__label', text: '동의 화면에서 본 것 (모두 고르기)' }), chips.el));
  }
  if (k === 'message') return h('div', { class: 'm-fields' }, freeText('받은 문구', '받은 메시지를 붙여 넣어 주세요'));
  return h('div', { class: 'm-fields' }, freeText('어떤 요청인가요?', '짧게 적어 주세요'));
}
/** 저장·전송 전: 빈 값 제거 + 모든 문자열 마스킹 + 훈련 표시 */
function cleanRequest(d) {
  const r = {};
  for (const [k, v] of Object.entries(d.request || {})) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) r[k] = v;
  const masked = maskDeep(r);
  if (d.training) { masked.training = true; masked.scenario_id = d.scenarioId; }
  return masked;
}

/* ------------------------------------------------------------------ */
/* 결과                                                                 */
/* ------------------------------------------------------------------ */
const REPORT_LEVELS = new Set(['mismatch', 'caution', 'unknown']);
async function viewResult(view) {
  setFlow(true);
  const d = loadDraft();
  if (!d || !d.analysis) { location.replace('#/review'); return; }
  const a = d.analysis;
  const leadsToReport = REPORT_LEVELS.has(a.level) || /report/.test(a.action?.code || '');
  const signals = a.signals || [];
  const harms = a.harms || [];
  const details = h('details', { class: 'm-details' },
    h('summary', null, icon('chevron-right', { size: 'sm' }), `자세한 근거 (${signals.length}개 신호)`),
    h('div', { class: 'm-details__body' },
      signals.length ? h('ul', { role: 'list', class: 'stack stack--xs', 'aria-label': '찾은 신호' }, signals.map(sg => h('li', { class: 'm-signal' },
        h('span', { class: 'm-signal__head' }, h('span', { text: sg.label }),
          sg.basis === 'observed' ? ui.badge('neutral', '직접 본 것', { iconName: 'check' }) : ui.badge('unknown', '추론', { iconName: 'help-circle' })),
        sg.evidence ? h('span', { class: 'm-signal__ev', text: sg.evidence }) : null)))
        : h('p', { class: 'm-muted', text: '입력한 내용에서 의도와 다른 신호를 찾지 못했어요. 찾지 못했다는 뜻이지, 문제가 없다는 판정은 아니에요.' }),
      harms.length ? h('div', { class: 'stack stack--sm' }, h('p', { class: 'm-sublabel', text: '이어질 수 있는 일' }),
        h('ul', { role: 'list', class: 'stack stack--xs' }, harms.map(hm => h('li', { class: 'cluster' }, ui.certaintyBadge('potential'), h('span', { text: hm.label }))))) : null,
      h('p', { class: 'm-muted', text: `규칙 엔진 ${a.engine_version || engine.ENGINE_VERSION || ''} · 이 기기 안에서 계산했고 외부로 보내지 않았어요. 최종 보안 판정이 아니에요.` })));

  replace(els.main,
    flowBar({ back: null, training: d.training }),
    h('section', { class: 'm-verdict', 'aria-live': 'polite' },
      h('div', { class: 'm-verdict__level' }, ui.levelBadge(a.level)),
      h('h1', { text: a.meaning || '확인이 더 필요해요' })),
    h('div', { class: 'm-question', 'data-role': 'question' },
      h('span', { class: 'm-question__label' }, icon('help-circle', { size: 'sm' }), '스스로 확인해 볼 질문'),
      h('p', { class: 'm-question__text', text: a.question || '' })),
    a.uncertainty ? h('p', { class: 'm-uncertain' }, icon('help-circle', { size: 'sm' }), h('span', { text: `확실하지 않은 점 · ${a.uncertainty}` })) : null,
    details,
    h('button', { type: 'button', class: 'btn btn--quiet', onclick: () => { d.step = 3; saveDraft(d); location.hash = '#/review'; } }, '답을 바꿔서 다시 보기'));

  const closeNoReport = () => { saveDraft(null); ui.toast('닫았어요. 보안팀에는 보내지 않았어요.', { tone: 'unknown' }); location.hash = '#/today'; };
  const primary = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', 'data-action': a.action?.code || '', onclick: () => {
    if (leadsToReport) { location.hash = '#/exposure'; return; }
    saveDraft(null); ui.toast('확인했어요. 같은 요청이 또 오면 언제든 다시 검토해요.', { tone: 'active' }); location.hash = '#/today';
  } }, a.action?.label || '보안팀에 알리기');
  const secondary = leadsToReport
    ? h('button', { type: 'button', class: 'btn btn--quiet', onclick: closeNoReport }, '보고하지 않고 닫기')
    : h('a', { class: 'btn btn--quiet', href: '#/exposure' }, '그래도 보안팀에 알리기');
  dock(actionBar(h('p', { class: 'm-dock__caption', id: 'action-caption', text: leadsToReport ? '이렇게 한 뒤, 다음 화면에서 보안팀에 알려요.' : '확인했다면 이대로 닫아도 돼요.' }), primary, h('div', { class: 'm-dock__row' }, secondary)));
  primary.setAttribute('aria-describedby', 'action-caption');
}

/* ------------------------------------------------------------------ */
/* 노출 정보 선택 + 계획 미리보기 + 보고                                   */
/* ------------------------------------------------------------------ */
async function exposureTypes() {
  if (S.exposureTypes) return S.exposureTypes;
  try { const t = await S.be.exposureTypes(); if (Array.isArray(t) && t.length) S.exposureTypes = [...t].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)); } catch { /* 기본값 */ }
  return S.exposureTypes || (Array.isArray(engine.EXPOSURE_TYPES) ? engine.EXPOSURE_TYPES : EXPOSURE_FALLBACK);
}
function verifiedSourceUrl(task) {
  const u = task.source_url;
  if (!u || !/^https:\/\//i.test(u)) return null;
  const match = Object.values(SOURCES || {}).find(s => s.url === u || (s.id && (s.id === task.source_id || s.id === task.source)));
  return match && match.verified ? u : null;
}
function httpsUrl(u) {
  if (!u || !/^https:\/\//i.test(u)) return null;
  try { return new URL(u); } catch { return null; }
}
function taskBody(t) {
  const url = verifiedSourceUrl(t);
  // 보안 담당자가 넣은 바로 가기(https만). 누르기 전에 어디로 가는지 알 수 있게 주소의 호스트를 함께 보여 줘요.
  const whereU = httpsUrl(t.where_url);
  const where = whereU ? whereU.href : null;
  const whereHost = whereU ? whereU.hostname : '';
  return h('dl', { class: 'm-task__body' },
    t.why ? h('div', { class: 'm-task__kv' }, h('dt', { text: '왜' }), h('dd', { text: t.why })) : null,
    t.how ? h('div', { class: 'm-task__kv' }, h('dt', { text: '무엇을' }), h('dd', { text: t.how })) : null,
    (t.where_label || where) ? h('div', { class: 'm-task__kv' }, h('dt', { text: '어디서' }), where
      ? h('dd', null, h('a', { class: 'm-task__source', href: where, target: '_blank', rel: 'noopener noreferrer' }, t.where_label || '바로 가기', h('span', { class: 'm-task__host', text: ` · ${whereHost}` }), icon('external', { size: 'sm' }), h('span', { class: 'visually-hidden', text: ' (새 창)' })))
      : h('dd', { text: t.where_label })) : null,
    (t.source_label || t.source_url) ? h('div', { class: 'm-task__kv' }, h('dt', { text: '출처' }), h('dd', null,
      url ? h('a', { class: 'm-task__source', href: url, target: '_blank', rel: 'noopener noreferrer' }, t.source_label || '공식 안내', icon('external', { size: 'sm' }), h('span', { class: 'visually-hidden', text: ' (새 창)' }))
        : h('span', null, t.source_label || '', ' ', ui.badge('unknown', '확인 필요', { iconName: 'help-circle' })))) : null);
}
async function viewExposure(view) {
  setFlow(true);
  const d = loadDraft();
  if (!d || !d.analysis) { location.replace('#/review'); return; }
  const types = await exposureTypes();
  const preview = h('div', { class: 'm-plan-preview', 'aria-live': 'polite' });
  const exposureOpts = [...types.map(t => ({ value: t.code, label: t.label })), { value: 'none', label: '없어요' }];
  // 미리 고르지 않아요: 직원이 고르지 않은 것을 "직원 선택"으로 보고하지 않기 위해서. 시나리오 가정만 한 줄로 알려 줘요.
  const scenarioHint = d.training && (d.scenarioExposures || []).length
    ? (d.scenarioExposures || []).map(c => (types.find(t => t.code === c) || {}).label || '').filter(Boolean).join(', ') : '';
  const chips = ui.chipGroup({ label: '이미 알려 주거나 입력한 정보', options: exposureOpts, value: d.exposures?.length ? d.exposures : (d.exposuresNone ? ['none'] : []), exclusive: 'none', onChange: v => {
    d.exposuresTouched = true; d.exposuresNone = v.includes('none'); d.exposures = v.filter(x => x !== 'none'); saveDraft(d); drawPlan();
  } });
  function drawPlan() {
    const a = d.analysis;
    let plan = [];
    try { plan = engine.planFor({ kind: d.kind, intent: d.intent, level: a.level, exposures: (d.exposures || []).map(code => ({ code, certainty: 'suspected' })), context: { service: d.request?.service, request: d.request, analysis: a } }) || []; } catch (e) { console.error(e); }
    const list = Array.isArray(plan) ? plan : plan.tasks || [];
    const mine = list.filter(t => t.owner_role !== 'security_admin');
    const team = list.filter(t => t.owner_role === 'security_admin');
    // 보안 담당자 화면은 "지금 바로"(priority 1)만 미리 골라 보내요. 미리보기도 그 수를 앞세워 기대와 결과를 맞춰요.
    const first = mine.filter(t => (t.priority ?? 1) <= 1);
    const top = (first.length ? first : mine).slice(0, 4);
    replace(preview,
      h('div', { class: 'm-section__head' }, h('h2', { id: 'plan-h', text: '이렇게 대응하게 돼요' }), h('span', { class: 'm-muted', text: `먼저 할 일 ${first.length}개` })),
      list.length ? h('p', { class: 'm-muted t-small', text: `전체 제안 ${list.length}개 중에서 보안팀이 골라 보내요.` }) : null,
      h('p', { class: 'm-hint' }, icon('help-circle', { size: 'sm' }), h('span', { text: '미리보기예요. 보안팀이 확인한 뒤 최종 계획을 보내 줘요.' })),
      top.length ? h('ol', { class: 'm-plan', role: 'list', 'aria-labelledby': 'plan-h' }, top.map((t, i) => h('li', { class: 'm-task', 'data-rule': t.rule_id || '' },
        h('div', { class: 'm-task__head' }, h('span', { class: 'm-task__num', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { class: 'm-task__title', text: t.title })),
        taskBody(t)))) : h('p', { class: 'm-muted', text: '고른 정보에 맞는 할 일이 아직 없어요. 보안팀이 확인해 알려 줘요.' }),
      mine.length > top.length ? h('p', { class: 'm-muted', text: `그 밖에 ${mine.length - top.length}개는 보안팀이 필요하면 함께 보내요.` }) : null);
  }
  replace(els.main,
    flowBar({ back: null, training: d.training }),
    h('h1', { text: '혹시 이미 알려 주거나 입력한 정보가 있나요?' }),
    h('p', { class: 'm-muted', text: '해당하는 것을 모두 골라 주세요. 값은 적지 않고 종류만 골라요.' }),
    scenarioHint ? h('p', { class: 'm-hint' }, icon('help-circle', { size: 'sm' }), h('span', { text: `시나리오 가정 · 이미 알려졌을 수 있는 정보: ${scenarioHint}. 맞으면 골라 주세요.` })) : null,
    chips.el,
    h('p', { class: 'm-hint' }, icon('shield', { size: 'sm' }), h('span', { text: '여기서 고른다고 외부 조치가 되지는 않아요. 할 일은 직접 하신 뒤 "했어요"를 눌러 주세요.' })),
    preview);
  drawPlan();

  // 보고
  const sv = ui.saveState();
  const btn = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', 'data-action': 'report' }, '보안팀에 보고하기');
  const retryBtn = h('button', { type: 'button', class: 'btn btn--secondary', hidden: true, onclick: () => { try { S.be.outbox?.retry?.(); } catch { /* 무시 */ } ui.announce('다시 보내 볼게요'); } }, icon('refresh', { size: 'sm' }), '지금 다시 보내기');
  dock(actionBar(h('div', { class: 'm-dock__row' }, sv.el, retryBtn), btn));
  let busy = false, done = false, offOutbox = null, poll = null;
  btn.addEventListener('click', doReport);
  view.cleanup = () => { try { offOutbox?.(); } catch { /* 무시 */ } clearInterval(poll); removeEventListener('online', onOnline); };
  // 다른 탭(같은 사용자)이 outbox를 먼저 비워도 알아차리도록: 실시간 삽입 + 온라인 복귀 확인 + 대기 중 가벼운 확인
  view.onRealtime = (type, row) => { const r = rowOf(row); if (type === 'incident' && r.client_request_id === d.crid && r.id && pendingShown) finish(r); };
  let pendingShown = false;
  async function checkSent() { if (done || !pendingShown || !navigator.onLine) return; const l = S.be.outbox?.list?.(); const still = (Array.isArray(l) ? l : []).some(x => x.client_request_id === d.crid); if (still) return; const inc = await findSent(); if (inc) finish(inc); }
  function onOnline() { setTimeout(checkSent, 1200); }
  addEventListener('online', onOnline);

  function payload() {
    const a = d.analysis;
    const svc = d.request?.service ? ` · ${d.request.service}` : '';
    return {
      org_id: S.org.org_id, orgId: S.org.org_id,
      client_request_id: d.crid, clientRequestId: d.crid,
      kind: d.kind, intent: d.intent, level: a.level,
      title: maskSensitive(`${kindTitle(d.kind)}${svc}`).slice(0, 120),
      summary: maskSensitive(a.meaning || '').slice(0, 2000),
      request: d.request,
      analysis: maskDeep(a),
      exposures: d.exposures || [],
    };
  }
  async function finish(inc) {
    if (done) return; done = true; clearInterval(poll);
    sv.set('saved');
    ui.haptic(30);
    ui.toast('보안팀에 보고했어요. 서버에 저장됐어요.', { tone: 'resolved' });
    d.reported = { incidentId: inc.id }; saveDraft(null);
    setTimeout(() => { location.hash = `#/incident/${inc.id}`; }, 400);
  }
  async function findSent() {
    try { const incs = await S.be.listIncidents(S.org.org_id); return (incs || []).find(i => i.client_request_id === d.crid) || null; } catch { return null; }
  }
  function watchOutbox() {
    if (offOutbox || !S.be.outbox?.onChange) return;
    offOutbox = S.be.outbox.onChange(async list => {
      const still = (list || []).some(x => (x.client_request_id || x.clientRequestId || x.payload?.client_request_id || x.payload?.clientRequestId || x.id) === d.crid);
      if (!still && !done) { const inc = await findSent(); if (inc) finish(inc); }
    });
  }
  async function doReport() {
    if (busy || done) return;
    busy = true; btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
    sv.set('saving');
    try {
      const res = await S.be.reportIncident(payload());
      const inc = res?.incident || res;
      if (inc && inc.id && !res.pending && !res.queued) { await finish(inc); return; }
      setPending();
    } catch (e) {
      if (e?.code === 'network' || !navigator.onLine) { setPending(); }
      else {
        sv.set('failed', { onRetry: () => { busy = false; doReport(); }, message: errText(e, '보내지 못했어요') });
        btn.disabled = false;
      }
    } finally { busy = false; btn.removeAttribute('aria-busy'); }
  }
  function setPending() {
    pendingShown = true;
    clearInterval(poll); poll = setInterval(checkSent, 3000);
    sv.set('pending');
    retryBtn.hidden = false;
    btn.textContent = '전송 대기 중';
    btn.disabled = true;
    watchOutbox();
    renderBanners();
  }
}

/* ------------------------------------------------------------------ */
/* 사건 (RECOVER)                                                        */
/* ------------------------------------------------------------------ */
async function viewIncident(view, id) {
  const h1 = h('h1', { text: '사건' });
  const head = h('div', { class: 'm-incident-head' });
  const body = h('div', { class: 'stack stack--lg' }, ui.skeleton({ lines: 5 }));
  replace(els.main, h('a', { class: 'btn btn--quiet m-back', href: '#/history' }, '← 기록'), h1, head, body);
  let inc = null, tasks = [], events = [], exps = [], conflict = false, prev = null;
  const noteSv = ui.saveState();
  let noteDraft = '';

  async function load() {
    const [i, t, e, x] = await Promise.all([S.be.getIncident(id), S.be.listTasks(id), S.be.listEvents(id), S.be.listExposures(id).catch(() => [])]);
    inc = i; tasks = (t || []).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)); events = (e || []).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)); exps = x || [];
  }
  async function refresh({ fromRealtime = false } = {}) {
    try { await load(); } catch (e) {
      if (!inc) { replace(body, ui.errorState({ title: '사건을 불러오지 못했어요', body: errText(e), onRetry: () => refresh() })); }
      else ui.toast(errText(e), { tone: 'caution' });
      return;
    }
    if (!inc) { h1.textContent = '사건을 찾지 못했어요'; replace(body, ui.emptyState({ title: '볼 수 없는 사건이에요', body: '내가 보고한 사건만 볼 수 있어요.', action: h('a', { class: 'btn btn--secondary', href: '#/history' }, '기록으로') })); return; }
    const empTasks = tasks.filter(t => t.owner_role === 'employee');
    const arrived = !!(prev && fromRealtime && (empTasks.length > prev.empCount || (inc.status === 'action_assigned' && prev.status !== 'action_assigned' && prev.status !== 'employee_reported')));
    const justVerified = !!(prev && fromRealtime && inc.status === 'verified' && prev.status !== 'verified');
    prev = { status: inc.status, empCount: empTasks.length };
    keepFocus(els.main, () => draw({ arrived }));
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bring = sel => { const n = els.main.querySelector(sel); if (n && !typing) n.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); };
    if (arrived) { ui.toast('보안팀이 대응 계획을 보냈어요', { tone: 'active' }); ui.haptic(30); bring('#tasks'); }
    if (justVerified) { ui.announce('보안팀이 검증을 마쳤어요'); bring('.m-relief'); }
  }

  function draw({ arrived } = {}) {
    h1.textContent = inc.title || kindTitle(inc.kind);
    replace(head,
      h('div', { class: 'm-eyebrow' }, ui.levelBadge(inc.level), isTraining(inc) ? ui.trainingBadge() : null),
      h('p', { class: 'm-muted' }, '보고 ', h('time', { class: 'num', datetime: inc.created_at }, ui.fmtDateTime(inc.created_at))),
      ui.pipeline(inc));
    const parts = [];
    if (conflict) parts.push(h('div', { class: 'notice notice--caution', role: 'status' }, icon('alert-triangle'), h('div', { class: 'notice__body' },
      h('p', { text: '다른 곳에서 먼저 바뀌었어요. 최신 내용으로 다시 불러왔어요.' }),
      h('button', { type: 'button', class: 'btn btn--quiet', 'data-fk': 'conflict-refresh', onclick: async () => { conflict = false; await refresh(); } }, icon('refresh', { size: 'sm' }), '최신 내용 다시 불러오기'))));

    // 검증 완료: 차분한 안도의 순간(peak-end)
    if (inc.status === 'verified') {
      const ev = [...events].reverse().find(e => e.type === 'verified');
      parts.push(h('section', { class: 'm-relief', 'aria-labelledby': 'relief-h' },
        h('span', { class: 'm-relief__icon', 'aria-hidden': 'true' }, icon('check')),
        h('h2', { class: 'm-relief__title', id: 'relief-h', text: '보안팀이 검증까지 마쳤어요' }),
        ev?.payload?.summary ? h('p', { text: ev.payload.summary }) : null,
        h('p', { text: '누르기 전에 멈추고 알려 주셔서 빠르게 대응할 수 있었어요. 같은 요청이 또 오면 언제든 다시 검토해 주세요.' }),
        inc.verified_at ? h('p', { class: 'm-muted' }, '검증 ', h('time', { class: 'num', datetime: inc.verified_at }, ui.fmtDateTime(inc.verified_at))) : null));
    }

    // 누가 확인했나
    const ackEv = events.find(e => e.type === 'acknowledged');
    const ackName = nameOf(inc.assigned_to) || nameOf(ackEv?.actor_id);
    parts.push(inc.acknowledged_at || ackEv || inc.status !== 'reported'
      ? h('p', { class: 'm-who' }, icon('user', { size: 'sm' }), h('span', { text: `${ackName ? ackName + '님이' : '보안팀이'} 확인했어요` }),
        (inc.acknowledged_at || ackEv?.created_at) ? h('time', { class: 'num m-muted', datetime: inc.acknowledged_at || ackEv?.created_at }, ` · ${ui.fmtTime(inc.acknowledged_at || ackEv?.created_at).slice(0, 5)}`) : null)
      : h('div', { class: 'm-waiting', role: 'status' }, icon('clock'), h('div', null,
        h('p', { class: 't-strong', text: '보안팀 확인을 기다리고 있어요' }),
        h('p', { class: 'm-muted', text: '보고는 서버에 저장돼 있어요. 확인되면 여기와 알림으로 알려 드려요.' }))));

    // 보안팀 메시지(계획과 함께 온 말)
    const planEv = [...events].reverse().find(e => e.type === 'plan_sent' && e.payload?.message);
    if (planEv) parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'msg-h' }, h('h2', { id: 'msg-h', text: '보안팀 메시지' }),
      h('p', { class: 'm-team-note', text: planEv.payload.message }),
      h('p', { class: 'm-muted' }, nameOf(planEv.actor_id) || '보안팀', ' · ', h('time', { class: 'num', datetime: planEv.created_at }, ui.fmtDateTime(planEv.created_at)))));

    // 할 일
    const empTasks = tasks.filter(t => t.owner_role === 'employee');
    const teamTasks = tasks.filter(t => t.owner_role === 'security_admin');
    const sec = h('section', { class: ['m-section', 'm-tasks-section', arrived && 'm-arrived'], 'aria-labelledby': 'tasks-h', id: 'tasks' },
      sectionHead('내가 할 일', empTasks.length ? h('span', { class: 'm-muted', text: `${empTasks.filter(t => t.status !== 'todo').length} / ${empTasks.length} 완료` }) : null));
    if (!empTasks.length) {
      sec.append(h('div', { class: 'm-waiting' }, icon('clock'), h('div', null,
        h('p', { class: 't-strong', text: inc.status === 'verified' ? '따로 할 일은 없었어요' : '대응 계획이 오면 여기에 보여요' }),
        inc.status === 'verified' ? null : h('p', { class: 'm-muted', text: '보안팀이 계획을 보내면 바로 알려 드려요. 그동안 같은 요청은 누르지 말고 두세요.' }))));
    } else {
      sec.append(h('p', { class: 'm-hint' }, icon('shield', { size: 'sm' }), h('span', { text: '앱에서 누른다고 외부 조치가 되지는 않아요. 직접 하신 뒤 "했어요"를 눌러 주세요.' })),
        h('ol', { class: 'm-plan', role: 'list' }, empTasks.map((t, i) => taskItem(t, i))));
    }
    sec.querySelector('h2').id = 'tasks-h';
    parts.push(sec);
    if (teamTasks.length) parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'team-h' }, h('h2', { id: 'team-h', text: '보안팀이 할 일' }),
      h('ul', { class: 'm-rows', role: 'list' }, teamTasks.map(t => h('li', { class: 'm-row' }, h('span', { class: 'm-row__title', text: t.title }), ui.taskBadge(t.status))))));

    // 노출 정보
    if (exps.length) parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'exp-h' }, h('h2', { id: 'exp-h', text: '알려 준 정보' }),
      h('ul', { role: 'list', class: 'stack stack--xs' }, exps.map(x => h('li', { class: 'cluster' }, h('span', { text: (S.exposureTypes || EXPOSURE_FALLBACK).find(t => t.code === x.code)?.label || x.code }), ui.certaintyBadge(x.certainty || 'suspected'))))));

    // 메모
    const ta = h('textarea', { class: 'textarea', id: 'note-body', maxlength: '500', 'data-fk': 'note', 'aria-describedby': 'note-hint', oninput: e => { noteDraft = e.target.value; } });
    ta.value = noteDraft;
    const sendBtn = h('button', { type: 'submit', class: 'btn btn--secondary', 'data-fk': 'note-send' }, icon('note', { size: 'sm' }), '메모 보내기');
    parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'note-h' }, h('h2', { id: 'note-h', text: '보안팀에 메모 남기기' }),
      h('form', { class: 'm-note-form', onsubmit: async e => {
        e.preventDefault();
        const raw = noteDraft.trim(); if (!raw) { ta.focus(); return; }
        if (!navigator.onLine) { noteSv.set('failed', { message: '오프라인이에요. 연결되면 다시 보내 주세요.' }); return; }
        noteSv.set('saving');
        try { await S.be.addNote(id, maskSensitive(raw).slice(0, 500)); noteDraft = ''; noteSv.set('saved'); await refresh(); }
        catch (err) { noteSv.set('failed', { message: errText(err, '보내지 못했어요'), onRetry: () => e.target.requestSubmit() }); }
      } },
        h('label', { class: 'visually-hidden', for: 'note-body', text: '메모 내용' }), ta,
        h('p', { class: 'field__hint', id: 'note-hint', text: '개인정보는 지워 주세요. 전화번호·카드번호 같은 형태는 보내기 전에 ●●●로 가려요.' }),
        h('div', { class: 'cluster cluster--between' }, noteSv.el, sendBtn))));

    // 타임라인
    parts.push(h('section', { class: 'm-section', 'aria-labelledby': 'tl-h' }, h('h2', { id: 'tl-h', text: '타임라인' }),
      ui.timeline([...events].reverse(), { nameOf: a => nameOf(a) })));

    // 처음 검토 결과(스냅샷)
    if (inc.analysis?.meaning) parts.push(h('details', { class: 'm-details' }, h('summary', null, icon('chevron-right', { size: 'sm' }), '처음 검토 결과 보기'),
      h('div', { class: 'm-details__body' }, h('p', { text: inc.analysis.meaning }), inc.analysis.question ? h('p', { class: 'm-muted', text: `질문 · ${inc.analysis.question}` }) : null)));
    replace(body, ...parts);
  }

  function taskItem(t, i) {
    const done = t.status === 'employee_done', verified = t.status === 'verified', na = t.status === 'not_applicable';
    const act = async (doneFlag) => {
      if (!navigator.onLine) { ui.toast('오프라인이에요. 연결되면 다시 눌러 주세요.', { tone: 'caution' }); return; }
      try { await S.be.reportTask(t.id, t.version, doneFlag, null); ui.haptic(15); ui.announce(doneFlag ? `"${t.title}" 했어요로 보고했어요` : `"${t.title}" 되돌렸어요`); await refresh(); }
      catch (e) {
        if (e?.code === 'conflict') { conflict = true; ui.toast('다른 곳에서 먼저 바뀌었어요. 최신 내용으로 바꿨어요.', { tone: 'caution' }); await refresh(); }
        else ui.toast(errText(e), { tone: 'caution' });
      }
    };
    return h('li', { class: ['m-task', (done) && 'is-done', verified && 'is-verified'], 'data-task': t.id },
      h('div', { class: 'm-task__head' }, h('span', { class: 'm-task__num', 'aria-hidden': 'true' }, done || verified ? icon('check', { size: 'sm' }) : String(i + 1)),
        h('span', { class: 'm-task__title', text: t.title })),
      taskBody(t),
      h('div', { class: 'm-task__actions' }, ui.taskBadge(t.status),
        t.status === 'todo' && inc.status !== 'verified' ? h('button', { type: 'button', class: 'btn btn--primary', 'data-fk': `done-${t.id}`, onclick: () => act(true) }, icon('check', { size: 'sm' }), '했어요') : null,
        done ? h('button', { type: 'button', class: 'btn btn--quiet', 'data-fk': `undo-${t.id}`, onclick: () => act(false) }, '되돌리기') : null,
        done ? h('span', { class: 'm-muted', text: '보안팀 확인을 기다려요' }) : null,
        na ? h('span', { class: 'm-muted', text: '이번 사건에는 해당하지 않아요' }) : null));
  }

  const rtRefresh = coalesce(() => refresh({ fromRealtime: true }), 150);
  view.onRealtime = (type, row) => {
    const r = rowOf(row);
    if (r.id === id || r.incident_id === id || type === 'membership') rtRefresh();
  };
  await refresh();
}

/* ------------------------------------------------------------------ */
/* 실시간 · 시작                                                         */
/* ------------------------------------------------------------------ */
function subscribeOrg() {
  try { S.unsub?.(); } catch { /* 무시 */ }
  S.unsub = null;
  if (!S.org || !S.be.subscribe) return;
  const fire = type => payload => {
    const r = rowOf(payload);
    // 다른 화면에 있을 때 계획 도착 알림
    if (type === 'task' && r.owner_role === 'employee' && !S.lastRoute.startsWith('#/incident/')) {
      const key = r.id; if (key && !S.myTaskStatus.has(key)) { S.myTaskStatus.set(key, r.status); planToast(); }
    }
    try { S.view?.onRealtime?.(type, payload); } catch (e) { console.error(e); }
  };
  try {
    S.unsub = S.be.subscribe(S.org.org_id, { incident: fire('incident'), event: fire('event'), task: fire('task'), exposure: fire('exposure'), membership: fire('membership') });
  } catch (e) { console.error(e); }
}
let planToastTimer = null;
function planToast() {
  clearTimeout(planToastTimer);
  planToastTimer = setTimeout(() => { ui.toast('보안팀이 대응 계획을 보냈어요. 사건 화면에서 확인해 주세요.', { tone: 'active' }); ui.haptic(30); }, 300);
}
async function loadNames() {
  if (!S.org || !S.be.members) return;
  try { const ms = await S.be.members(S.org.org_id); for (const m of ms || []) if (m.user_id && (m.display_name || m.name)) S.names.set(m.user_id, m.display_name || m.name); } catch { /* 직원은 일부만 볼 수 있음 */ }
}
function afterOrgChanged() {
  els.orgName.textContent = S.org?.name || '';
  setFlow(els.app.classList.contains('is-flow'));
  subscribeOrg();
  loadNames();
  renderBanners();
}

async function boot() {
  window.__beforeMobileBooted = true;
  window.dispatchEvent(new Event('before-mobile-booted'));
  els.app = $('app'); els.main = $('main'); els.dock = $('dock'); els.tabs = $('tabs'); els.banners = $('banners'); els.orgName = $('org-name');
  ui.ensureLiveRegions();
  els.connCtl = ui.connIndicator();
  $('conn').append(els.connCtl.el);
  addEventListener('online', updateConn); addEventListener('offline', updateConn);
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderBanners(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* 오프라인 셸 없이도 동작 */ });

  replace(els.main, h('h1', { class: 'visually-hidden', text: 'BEFORE Mobile' }), ui.skeleton({ lines: 4, label: '준비하는 중' }));
  try {
    S.be = data.createBackend({ mode: MODE });
  } catch (e) { replace(els.main, h('h1', { text: '시작하지 못했어요' }), ui.errorState({ body: errText(e), onRetry: () => location.reload() })); return; }
  S.be.onStatus?.(st => {
    S.status = st || {};
    if (st?.conn === 'not_ready' && !S.notReady) { S.notReady = true; render(); }
    updateConn();
  });
  updateConn();
  try {
    const r = await S.be.ready();
    S.uid = r?.uid || r?.user?.id || null;
    S.memberships = (await S.be.myMemberships()) || [];
  } catch (e) {
    if (e?.code === 'not_ready') { S.notReady = true; renderBanners(); viewNotReady(); return; }
    if (e?.code === 'network' || !navigator.onLine) { S.memberships = []; S.offlineBoot = true; }
    else { replace(els.main, h('h1', { text: '시작하지 못했어요' }), ui.errorState({ body: errText(e), onRetry: () => location.reload() })); return; }
  }
  const saved = store.get(LS.org);
  const ms = S.memberships.map(m => ({ org_id: m.org_id, name: m.name || m.org_name || m.organizations?.name || '', role: m.role }));
  // 오프라인으로 열었을 때: 마지막으로 받은 조직 표시 정보(이름만)로 화면을 열어요. 권한 판단에는 쓰지 않아요(서버 RLS가 판단).
  if (!ms.length && (S.offlineBoot || !navigator.onLine)) {
    try { const c = JSON.parse(store.get(LS.orgCache) || 'null'); if (c && c.org_id) ms.push({ org_id: c.org_id, name: c.name || '', role: c.role, offline: true }); } catch { /* 무시 */ }
  }
  S.org = ms.find(m => m.org_id === saved) || ms.find(m => m.role === 'employee') || ms[0] || null;
  if (S.org) store.set(LS.org, S.org.org_id);
  if (S.org && !S.org.offline) store.set(LS.orgCache, JSON.stringify({ org_id: S.org.org_id, name: S.org.name, role: S.org.role }));
  afterOrgChanged();
  if (params.get('join')) { if (location.hash !== '#/join') { location.replace('#/join'); } }
  addEventListener('hashchange', () => { ui.clearToasts?.(); render(); });
  render();
}
boot();
