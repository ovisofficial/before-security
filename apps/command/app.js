// =====================================================================
// BEFORE Command — 보안 담당자용 PC 화면 (ARCHITECTURE §7.2, §5.2, §9)
//  - 공용 디자인 시스템(shared/ui.js), 엔진(engine.js), 관계망(graph.js),
//    전이 규칙(transitions.js), 데이터 계층(data.js)만 쓴다. 포크하지 않는다.
//  - 데이터는 언제나 textContent로만 넣는다(ui.h). innerHTML 금지.
//  - 화면 숫자는 실제 데이터에서만 계산한다(가짜 차트 금지, 규칙 0.1·0.8).
// =====================================================================

/* 공용 모듈은 동적으로 불러온다: 하나라도 실패하면 빈 화면 대신 복구 안내를 보여 주기 위해서. */
let ui, engine, G, T, data;
let h, icon;

const QS = new URLSearchParams(location.search);
let MODE = QS.get('backend') === 'mock' ? 'mock' : 'supabase'; // config.backendMode()로 다시 정함(localStorage 플래그 포함)
// 같은 브라우저에서 탭마다 다른 사람(?as=)으로 시연할 수 있게 키를 나눈다
const LS_SUFFIX = `${QS.get('backend') || 'default'}:${QS.get('as') || ''}`;
const LS_ORG = `before.command.org:${LS_SUFFIX}`;
const LS_NAME = `before.command.name:${LS_SUFFIX}`;

/* ------------------------------------------------------------------ */
/* 라벨 (엔진·전이 모듈이 주면 그것을 쓰고, 없을 때만 아래 값)               */
/* ------------------------------------------------------------------ */
const KIND_LABEL = { login_approval: '로그인 승인 요청', mfa_code: '인증번호 요구', app_permission: '앱 권한 요청', consent: '개인정보 제공 동의', message: '의심 메시지', other: '기타 요청' };
const INTENT_LABEL = { initiated: '직접 하던 중이었어요', not_initiated: '하지 않았어요', unsure: '모르겠어요' };
const STATUS_ORDER = ['reported', 'acknowledged', 'action_assigned', 'employee_reported', 'verified'];
const STATUS_FALLBACK = { reported: '보고됨', acknowledged: '확인함', action_assigned: '조치 안내됨', employee_reported: '직원 조치 보고', verified: '검증 완료' };
const LEVEL_RANK = { mismatch: 0, caution: 1, unknown: 2, consistent: 3 };
const OWNER_LABEL = { employee: '직원', security_admin: '보안 담당자' };
const ROLE_LABEL = { employee: '직원', security_admin: '보안 담당자' };
const REQUEST_FIELDS = [
  ['service', '서비스'], ['location', '위치'], ['device', '기기'], ['time', '시각'], ['repeatCount', '최근 10분 수신'],
  ['numberMatch', '번호 일치'], ['askedFor', '요구한 것'], ['appPurpose', '앱이 하는 일'], ['permissions', '요청한 권한'],
  ['consentItems', '동의 항목'], ['text', '받은 문구(가린 뒤)'],
];
const NUMBER_MATCH = { shown_match: '화면 번호와 같음', shown_mismatch: '화면 번호와 다름', none: '번호 표시 없음' };
const ASKED_FOR = { code: '인증번호', password: '비밀번호', remote_app: '원격 제어 앱 설치', transfer: '송금' };
const PERMISSION_LABEL = { accessibility: '접근성', device_admin: '기기 관리자', read_sms: 'SMS 읽기', contacts: '연락처', overlay: '다른 앱 위에 표시', install_unknown: '알 수 없는 앱 설치', camera: '카메라', location: '위치' };
const EXPOSURE_FALLBACK = [
  { code: 'name_phone', label: '이름·전화번호' }, { code: 'email', label: '이메일' }, { code: 'password', label: '계정 비밀번호' },
  { code: 'id_card', label: '신분증 정보' }, { code: 'financial', label: '금융정보(계좌·카드)' }, { code: 'account_id', label: '기타 계정 식별 정보' },
];
const FILTERS = [
  { value: 'all', label: '전체' },
  { value: 'reported', label: '확인 대기' },
  { value: 'in_progress', label: '진행 중' },
  { value: 'employee_reported', label: '검증 대기' },
  { value: 'verified', label: '종결' },
];

const statusLabel = st => T?.INCIDENT_STATUS?.[st]?.label || STATUS_FALLBACK[st] || st || '알 수 없음';
const kindLabel = k => engine?.KINDS?.[k]?.label || (typeof engine?.KINDS?.[k] === 'string' ? engine.KINDS[k] : null) || KIND_LABEL[k] || k || '기타 요청';
const intentLabel = i => INTENT_LABEL[i] || '알 수 없어요';
const levelLabel = l => engine?.LEVELS?.[l]?.label || { mismatch: '의도와 다름', caution: '주의', consistent: '불일치 신호를 찾지 못함', unknown: '확인 필요' }[l] || '확인 필요';

/* ------------------------------------------------------------------ */
/* 상태                                                                */
/* ------------------------------------------------------------------ */
const S = {
  be: null, uid: null, conn: { conn: 'connecting' },
  org: null,                 // {id, name, role}
  myName: '',
  invites: {},               // {employee: code, security_admin: code}
  members: [],
  exposureTypes: EXPOSURE_FALLBACK,
  incidents: [],
  loaded: false,
  fresh: new Map(),          // incidentId → 등장 시각(강조 표시용)
  animated: new Set(),       // 등장 움직임을 이미 보여 준 사건
  filter: 'all',
  sort: 'urgency',
  detail: null,              // {id, inc, tasks, events, exposures, loading, error}
  drafts: new Map(),         // incidentId → 대응 계획 초안
  selectedNode: new Map(),   // incidentId → 선택된 관계망 노드 id
  graphMode: 'graph',        // 'graph' | 'list'
  fatal: null,               // {kind:'not_ready'|'error', message}
  unsub: null,
  justCreated: null,         // 방금 만든 조직의 코드(설정 화면 안내용)
};

/* ------------------------------------------------------------------ */
/* 시작                                                                */
/* ------------------------------------------------------------------ */
boot();

async function boot() {
  try {
    [ui, engine, G, T, data] = await Promise.all([
      import('../shared/ui.js'), import('../shared/engine.js'), import('../shared/graph.js'),
      import('../shared/transitions.js'), import('../shared/data.js'),
    ]);
  } catch (e) {
    return bootFailure(e);
  }
  h = ui.h; icon = ui.icon;
  try { const cfg = await import('../shared/config.js'); if (cfg.backendMode) MODE = cfg.backendMode(); } catch { /* 주소 값 사용 */ }
  ui.ensureLiveRegions();
  S.myName = localStorage.getItem(LS_NAME) || '';

  try {
    S.be = await data.createBackend({ mode: MODE });
  } catch (e) {
    return fatal(e);
  }
  S.be.onStatus?.(st => {
    S.conn = st || S.conn;
    shell.conn?.update(MODE === 'mock' && st?.conn === 'live' ? { ...st } : st);
    if (st?.conn === 'not_ready' && !S.fatal) { S.fatal = { kind: 'not_ready' }; render(); }
  });

  renderShell();
  try {
    const r = await S.be.ready();
    S.uid = r?.uid || r?.id || null;
  } catch (e) {
    return fatal(e);
  }
  await loadOrg();
  window.addEventListener('hashchange', () => { ui.clearToasts?.(); render({ focus: true }); });
  // 상대 시각("3분 전")과 대기 시간은 30초마다 다시 그린다(입력 중인 칸은 보존)
  setInterval(() => { if (!document.hidden) render({ soft: true }); }, 30000);
  render({ focus: false });
}

function bootFailure(e) {
  const app = document.getElementById('app');
  app.removeAttribute('aria-busy');
  app.replaceChildren();
  const box = document.createElement('div'); box.className = 'cmd-boot'; box.setAttribute('role', 'alert');
  const t = document.createElement('p'); t.className = 'state-block__title'; t.textContent = '화면 구성 요소를 불러오지 못했어요';
  const b = document.createElement('p'); b.className = 'state-block__body'; b.textContent = '네트워크 연결을 확인한 뒤 다시 열어 주세요. 계속 안 되면 백업 시연 모드로 열 수 있어요.';
  const r = document.createElement('button'); r.className = 'btn btn--primary'; r.type = 'button'; r.textContent = '다시 열기'; r.addEventListener('click', () => location.reload());
  const m = document.createElement('a'); m.className = 'btn btn--secondary'; m.href = './?backend=mock'; m.textContent = '백업 시연 모드로 열기';
  box.append(t, b, r, m); app.append(box);
  console.error('[command] boot failed', e);
}

function fatal(e) {
  const err = norm(e);
  S.fatal = { kind: err.code === 'not_ready' ? 'not_ready' : 'error', message: err.message };
  if (!shell.root) renderShell();
  render();
}

/** 오류를 {code, message}로 맞춘다(data.js가 이미 표준화하지만 방어적으로). */
function norm(e) {
  if (e && typeof e === 'object' && e.code && e.message) return e;
  const msg = String(e?.message || e || '');
  if (/stale_version/.test(msg)) return { code: 'conflict', message: '다른 곳에서 먼저 바뀌었어요.' };
  if (/invalid_transition/.test(msg)) return { code: 'conflict', message: '지금 단계에서는 할 수 없는 일이에요.' };
  if (/forbidden/.test(msg)) return { code: 'forbidden', message: '이 작업을 할 권한이 없어요.' };
  if (/fetch|network/i.test(msg)) return { code: 'network', message: '연결이 끊겼어요. 연결되면 다시 시도해 주세요.' };
  if (msg) console.warn('[BEFORE Command] server error:', msg);
  return { code: 'server', message: '처리하지 못했어요. 잠시 뒤 다시 해 주세요.' };
}

/* ------------------------------------------------------------------ */
/* 조직 불러오기 · 실시간 구독                                            */
/* ------------------------------------------------------------------ */
async function loadOrg() {
  let ms = [];
  try { ms = (await S.be.myMemberships()) || []; } catch (e) { return fatal(e); }
  const admins = ms.filter(m => m.role === 'security_admin');
  const saved = localStorage.getItem(LS_ORG);
  const m = admins.find(x => (x.org_id || x.id) === saved) || admins[0];
  if (!m) { S.org = null; S.loaded = true; if (!location.hash.startsWith('#/setup')) location.hash = '#/setup'; return; }
  S.org = { id: m.org_id || m.id, name: m.org_name || m.name || m.organization?.name || '조직', role: m.role };
  localStorage.setItem(LS_ORG, S.org.id);
  if (m.display_name && !S.myName) S.myName = m.display_name;
  await Promise.all([refreshIncidents({ initial: true }), refreshMembers(), refreshInvites(), loadExposureTypes()]);
  S.loaded = true;
  subscribe();
  renderTopbar();
}

async function loadExposureTypes() {
  try {
    const t = await S.be.exposureTypes();
    if (Array.isArray(t) && t.length) S.exposureTypes = [...t].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  } catch { /* 기본값 사용 */ }
}

async function refreshInvites() {
  if (!S.org) return;
  try {
    const inv = await S.be.invites(S.org.id);
    const out = {};
    if (Array.isArray(inv)) for (const r of inv) out[r.role] = r.code;
    else if (inv && typeof inv === 'object') Object.assign(out, { employee: inv.employee || inv.employee_code, security_admin: inv.security_admin || inv.admin_code });
    S.invites = out;
  } catch (e) { console.warn('[command] invites', e); }
}

async function refreshMembers() {
  if (!S.org) return;
  try {
    S.members = (await S.be.members(S.org.id)) || [];
    const me = S.members.find(m => m.user_id === S.uid);
    if (me?.display_name) S.myName = me.display_name;
  } catch (e) { console.warn('[command] members', e); }
}

async function refreshIncidents({ initial = false } = {}) {
  if (!S.org) return;
  try {
    const list = (await S.be.listIncidents(S.org.id)) || [];
    if (!initial && S.loaded) {
      const known = new Set(S.incidents.map(i => i.id));
      const added = list.filter(i => !known.has(i.id));
      for (const inc of added) {
        S.fresh.set(inc.id, Date.now());
        ui.announce(`새 사건이 들어왔어요. ${kindLabel(inc.kind)}, ${levelLabel(inc.level)}. ${inc.title || ''}`);
        ui.toast(`새 사건 · ${inc.title || kindLabel(inc.kind)}`, { tone: inc.level === 'mismatch' ? 'caution' : 'active' });
      }
    }
    S.incidents = list;
    S.listError = null;
  } catch (e) {
    S.listError = norm(e);
    if (S.listError.code === 'not_ready') return fatal(e);
  }
}

let refreshTimer = null;
function scheduleRefresh(incidentId) {
  if (incidentId && S.detail?.id === incidentId) S.detailDirty = true;
  if (incidentId === '*' && S.detail) S.detailDirty = true;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    await refreshIncidents();
    if (S.detail && S.detailDirty) { S.detailDirty = false; await loadDetail(S.detail.id, { quiet: true }); }
    render({ soft: true });
  }, 120);
}

function subscribe() {
  if (S.unsub) { try { S.unsub(); } catch { /* 무시 */ } }
  const rowOf = p => p?.new || p?.record || p?.row || p || {};
  const incOf = p => { const r = rowOf(p); return r.incident_id || r.id; };
  try {
    S.unsub = S.be.subscribe(S.org.id, {
      incident: p => scheduleRefresh(rowOf(p).id),
      event: p => scheduleRefresh(incOf(p)),
      task: p => scheduleRefresh(incOf(p)),
      exposure: p => scheduleRefresh(incOf(p)),
      membership: () => { refreshMembers().then(() => render({ soft: true })); },
    });
  } catch (e) { console.warn('[command] subscribe', e); }
}

/* ------------------------------------------------------------------ */
/* 셸: 상단 바 + 좌측 레일 + 본문                                         */
/* ------------------------------------------------------------------ */
const shell = {};

function renderShell() {
  const app = document.getElementById('app');
  app.removeAttribute('aria-busy');
  shell.conn = ui.connIndicator();
  if (S.conn) shell.conn.update(S.conn);
  shell.orgName = h('span', { class: 'topbar__org', text: '' });
  shell.user = h('span', { class: 'topbar__user' });
  shell.top = h('header', { class: 'topbar' },
    h('a', { class: 'brand topbar__brand', href: '#/overview', 'aria-label': 'BEFORE Command 현황으로' },
      brandSymbol(), h('span', { class: 'brand__word', text: 'BEFORE' }), h('span', { class: 'topbar__product', text: 'Command' })),
    h('span', { class: 'topbar__sep', 'aria-hidden': 'true' }),
    shell.orgName,
    ui.trainingBadge(),
    h('span', { class: 'spacer' }),
    shell.conn.el,
    shell.user);
  shell.nav = h('nav', { class: 'rail', 'aria-label': '주 메뉴' });
  shell.main = h('main', { id: 'main', class: 'main', tabindex: '-1' });
  // 백업 시연 모드 안내는 상단 바의 공용 연결 표시가 같은 문구로 보여 준다(같은 말을 두 번 크게 쓰지 않음)
  shell.root = h('div', { class: 'cmd-shell' }, shell.top, h('div', { class: 'cmd-body' }, shell.nav, shell.main));
  app.replaceChildren(shell.root);
  // 건너뛰기 링크는 해시 라우팅을 건드리지 않고 본문으로 포커스만 옮긴다
  document.querySelector('.skip-link')?.addEventListener('click', e => { e.preventDefault(); shell.main.focus(); });
  renderTopbar();
}

function brandSymbol() {
  return ui.s('svg', { class: 'brand__symbol', viewBox: '0 0 28 28', 'aria-hidden': 'true', focusable: 'false' },
    ui.s('rect', { x: '6', y: '5', width: '4', height: '18', rx: '1', class: 'brand__bar' }),
    ui.s('circle', { cx: '19', cy: '14', r: '4.5', class: 'brand__dot' }));
}

function renderTopbar() {
  if (!shell.top) return;
  shell.orgName.textContent = S.org ? S.org.name : '조직 없음';
  // 역할은 서버의 구성원 정보가 있을 때만 보여요(규칙 0.4)
  const roleTxt = S.org?.role === 'security_admin' ? '보안 담당자' : '';
  ui.replace(shell.user, icon('user', { size: 'sm' }), h('span', { text: S.myName ? (roleTxt ? `${S.myName} · ${roleTxt}` : S.myName) : (roleTxt || '참여 전') }));
}

function renderRail(route) {
  const waiting = S.incidents.filter(i => i.status === 'reported').length;
  const items = [
    { key: 'overview', href: '#/overview', label: '현황', ic: 'shield' },
    { key: 'incidents', href: '#/incidents', label: '사건', ic: 'alert-triangle', count: waiting, countLabel: `확인 대기 ${waiting}건` },
    { key: 'members', href: '#/members', label: '구성원', ic: 'user' },
    { key: 'setup', href: '#/setup', label: '초대·설정', ic: 'link' },
  ];
  const active = route.name === 'detail' ? 'incidents' : route.name;
  ui.replace(shell.nav, h('ul', { class: 'rail__list', role: 'list' }, items.map(it =>
    h('li', null, h('a', { class: 'rail__link', href: it.href, 'aria-current': it.key === active ? 'page' : null },
      icon(it.ic), h('span', { class: 'rail__label', text: it.label }),
      it.count ? h('span', { class: 'rail__count num', 'aria-label': it.countLabel, text: String(it.count) }) : null)))),
  h('p', { class: 'rail__foot' }, '훈련용 가상 조직이에요. 실제 개인정보를 넣지 마세요.'));
}

/* ------------------------------------------------------------------ */
/* 라우팅 · 렌더                                                        */
/* ------------------------------------------------------------------ */
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [a, b] = raw.split('/');
  if (a === 'incidents' && b) return { name: 'detail', id: decodeURIComponent(b) };
  if (['overview', 'incidents', 'members', 'setup'].includes(a)) return { name: a };
  return { name: 'overview' };
}

let lastRouteKey = '';
async function render({ focus = false, soft = false } = {}) {
  if (!shell.main) return;
  if (S.fatal) return renderFatal();
  let route = parseRoute();
  if (!S.org && S.loaded && route.name !== 'setup') { location.hash = '#/setup'; return; }
  const key = route.name + (route.id || '');
  const changed = key !== lastRouteKey;
  lastRouteKey = key;
  renderRail(route);
  renderTopbar();
  if (soft && hasActiveEditing()) {
    // 입력 중이면 본문 전체를 다시 그리지 않는다(입력 보존). 대신 상태 줄만 갱신.
    return;
  }
  const snapshot = captureFocus();
  let view;
  if (!S.loaded) view = h('div', { class: 'view' }, ui.skeleton({ lines: 6 }));
  else if (route.name === 'setup') view = viewSetup();
  else if (route.name === 'overview') view = viewOverview();
  else if (route.name === 'incidents') view = viewIncidents();
  else if (route.name === 'members') view = viewMembers();
  else if (route.name === 'detail') {
    if (!S.detail || S.detail.id !== route.id) { S.detail = { id: route.id, loading: true }; loadDetail(route.id).then(() => render({ soft: true })); }
    view = viewDetail();
  }
  shell.main.replaceChildren(view);
  document.title = `${({ overview: '현황', incidents: '사건 목록', members: '구성원', setup: '초대·설정', detail: '사건 상세' })[route.name]} · BEFORE Command`;
  if (changed && focus) {
    const h1 = shell.main.querySelector('h1');
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: false }); }
    window.scrollTo(0, 0);
  } else restoreFocus(snapshot);
}

function hasActiveEditing() {
  const a = document.activeElement;
  return !!(a && shell.main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox');
}
function captureFocus() {
  const a = document.activeElement;
  if (!a || !shell.main.contains(a)) return null;
  return { id: a.id, key: a.dataset?.focusKey, start: a.selectionStart, end: a.selectionEnd };
}
function restoreFocus(sn) {
  if (!sn) return;
  let el = sn.id ? document.getElementById(sn.id) : null;
  if (!el && sn.key) el = shell.main.querySelector(`[data-focus-key="${CSS.escape(sn.key)}"]`);
  if (el) { el.focus({ preventScroll: true }); try { if (sn.start != null) el.setSelectionRange(sn.start, sn.end); } catch { /* 체크박스 등 */ } }
}

function renderFatal() {
  const f = S.fatal;
  renderRail({ name: '' });
  let body;
  if (f.kind === 'not_ready') {
    body = h('div', { class: 'view view--narrow' },
      h('h1', { text: '서버가 아직 준비 중이에요' }),
      h('div', { class: 'notice notice--caution' }, icon('clock'), h('div', { class: 'notice__body' },
        h('p', { class: 'notice__title', text: 'BEFORE v3 서버 구성이 아직 적용되지 않았어요.' }),
        h('p', { text: '데이터를 잃은 것은 아니에요. 지금은 백업 시연 모드로 같은 흐름을 이 브라우저 안에서 보여 드릴 수 있어요.' }))),
      h('div', { class: 'cluster' },
        h('a', { class: 'btn btn--primary', href: './?backend=mock#/setup' }, icon('desktop'), '백업 시연 모드로 열기'),
        h('button', { type: 'button', class: 'btn btn--secondary', onclick: () => location.reload() }, icon('refresh'), '다시 확인하기'),
        h('a', { class: 'btn btn--quiet', href: '../start/' }, '시연 진입 화면')));
  } else {
    body = h('div', { class: 'view view--narrow' },
      h('h1', { text: '연결하지 못했어요' }),
      ui.errorState({ title: '서버와 연결하지 못했어요', body: f.message || '잠시 뒤 다시 시도해 주세요.', onRetry: () => location.reload(), retryLabel: '다시 연결하기' }),
      h('p', { class: 't-small t-muted' }, '계속 안 되면 ', h('a', { href: './?backend=mock#/setup', text: '백업 시연 모드' }), '로 이어서 보여 줄 수 있어요.'));
  }
  shell.main.replaceChildren(body);
}

/* ------------------------------------------------------------------ */
/* 공통 도우미                                                          */
/* ------------------------------------------------------------------ */
const ts = v => (v ? new Date(v).getTime() : NaN);
const actor = () => ({ uid: S.uid, role: S.org?.role || 'security_admin' });
const nameOf = uid => {
  if (!uid) return '';
  if (uid === S.uid) return S.myName ? `${S.myName}(나)` : '나';
  const m = S.members.find(x => x.user_id === uid);
  return m?.display_name || '구성원';
};
function median(arr) {
  const a = arr.filter(x => Number.isFinite(x) && x >= 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return { value: a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2, n: a.length, values: a };
}
function isToday(v) {
  const d = new Date(v); const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}
function timeBoth(v) {
  if (!v) return null;
  return h('time', { class: 'num', datetime: new Date(v).toISOString(), title: ui.fmtDateTime(v) }, `${ui.fmtRelative(v)} · ${ui.fmtDateTime(v)}`);
}
function sortIncidents(list, sort = 'urgency') {
  const open = i => (i.status === 'verified' ? 1 : 0);
  return [...list].sort((a, b) => {
    if (sort === 'recent') return ts(b.created_at) - ts(a.created_at);
    return open(a) - open(b)
      || (LEVEL_RANK[a.level] ?? 2) - (LEVEL_RANK[b.level] ?? 2)
      || ts(a.created_at) - ts(b.created_at);
  });
}
function matchesFilter(i, f) {
  if (f === 'all') return true;
  if (f === 'in_progress') return i.status === 'acknowledged' || i.status === 'action_assigned';
  return i.status === f;
}
function sectionHead(title, meta, id) {
  return h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', id: id || null, tabindex: id ? '-1' : null, text: title }), meta ? h('span', { class: 'sec-meta' }, meta) : null);
}
/** 화면 안의 구역으로 이동: 스크롤 + 제목에 포커스(스크린 리더가 바뀐 위치를 읽게). 움직임 줄이기 설정이면 바로 이동. */
function jumpTo(id) {
  const el = shell.main?.querySelector(`#${id}`);
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}
function ownerBadge(role) {
  return h('span', { class: ['owner', `owner--${role}`] }, icon(role === 'employee' ? 'phone' : 'desktop', { size: 'sm' }), h('span', { text: OWNER_LABEL[role] || role }));
}
async function copyWithFeedback(text, okMsg = '복사했어요') {
  const ok = await ui.copyText(text);
  ui.toast(ok ? okMsg : '복사하지 못했어요. 직접 선택해서 복사해 주세요.', { tone: ok ? 'resolved' : 'caution' });
}

/* ------------------------------------------------------------------ */
/* 시작·설정 화면                                                        */
/* ------------------------------------------------------------------ */
function viewSetup() {
  if (S.org) return viewInvitePanel();
  const nameIn = h('input', { class: 'input', id: 'setup-name', autocomplete: 'nickname', maxlength: '20', value: S.myName || '보안 담당자', required: true });
  const orgIn = h('input', { class: 'input', id: 'setup-org', maxlength: '60', value: '하루마켓 보안팀 (훈련)', required: true });
  const createErr = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const createBtn = h('button', { type: 'submit', class: 'btn btn--primary btn--lg', id: 'setup-create' }, '훈련 조직 만들기');
  const createForm = h('form', {
    class: 'stack', novalidate: true, 'aria-labelledby': 'setup-create-h',
    onsubmit: async e => {
      e.preventDefault();
      const name = nameIn.value.trim(), org = orgIn.value.trim();
      if (!name || !org) return showErr(createErr, !name ? '표시 이름을 적어 주세요.' : '조직 이름을 적어 주세요.', !name ? nameIn : orgIn);
      busy(createBtn, true, '만드는 중…');
      try {
        try { await S.be.setDisplayName?.(name); } catch { /* createOrg가 이름도 저장 */ }
        const r = await S.be.createOrg(org, name);
        S.myName = name; localStorage.setItem(LS_NAME, name);
        localStorage.setItem(LS_ORG, r.org_id || r.id);
        S.justCreated = { employee: r.employee_code, security_admin: r.admin_code };
        await loadOrg();
        if (!S.invites.employee && r.employee_code) S.invites = { employee: r.employee_code, security_admin: r.admin_code };
        ui.toast('훈련 조직을 만들었어요. 직원 초대 코드를 보여 주세요.', { tone: 'resolved' });
        render({ focus: true });
      } catch (err) {
        const n = norm(err);
        if (n.code === 'not_ready') return fatal(err);
        showErr(createErr, n.code === 'rate' ? '오늘 만들 수 있는 조직 수를 넘었어요. 내일 다시 시도하거나 관리자 코드로 참여해 주세요.' : n.message);
      } finally { busy(createBtn, false, '훈련 조직 만들기'); }
    },
  },
  field('표시 이름', nameIn, '직원 화면에 담당자 이름으로 보여요. 실명 대신 역할 이름도 괜찮아요.'),
  field('조직 이름', orgIn, '가상 조직 이름이에요. 실존 회사 이름은 쓰지 마세요.'),
  createErr, h('div', null, createBtn));

  const codeIn = h('input', { class: 'input input--code', id: 'setup-code', maxlength: '8', autocomplete: 'off', spellcheck: 'false', placeholder: 'ABCD2345' });
  const joinName = h('input', { class: 'input', id: 'setup-join-name', maxlength: '20', value: S.myName || '' });
  const joinErr = h('p', { class: 'field__error', role: 'alert', hidden: true });
  const joinBtn = h('button', { type: 'submit', class: 'btn btn--secondary btn--lg', id: 'setup-join' }, '관리자로 참여하기');
  const joinForm = h('form', {
    class: 'stack', novalidate: true, 'aria-labelledby': 'setup-join-h',
    onsubmit: async e => {
      e.preventDefault();
      const code = codeIn.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const name = joinName.value.trim();
      if (code.length < 6) return showErr(joinErr, '관리자 코드 8자리를 적어 주세요.', codeIn);
      if (!name) return showErr(joinErr, '표시 이름을 적어 주세요.', joinName);
      busy(joinBtn, true, '확인 중…');
      try {
        const r = await S.be.joinOrg(code, name);
        if (!r || !(r.org_id || r.id)) return showErr(joinErr, '코드가 맞지 않아요. 다른 PC의 “초대·설정”에서 관리자 코드를 다시 확인해 주세요.', codeIn);
        if (r.role !== 'security_admin') {
          // 서버는 이미 가입한 구성원을 승격하지 않아요(§4.2). 같은 브라우저로는 관리자 코드도 직원으로만 들어가니, 빠져나갈 길을 함께 보여 줘요.
          showErr(joinErr, '직원용 코드예요. 이 화면에는 관리자 코드가 필요해요. 직원 코드는 휴대폰의 BEFORE Mobile에서 써 주세요.', codeIn);
          joinErr.append(h('p', { class: 't-small', text: '이 브라우저는 이미 직원으로 참여했어요. 관리자 코드로 다시 참여하려면 시연 신원을 새로 만들어야 해요.' }),
            h('button', { type: 'button', class: 'btn btn--secondary btn--sm', id: 'btn-reset-identity', onclick: () => resetIdentity() }, icon('refresh', { size: 'sm' }), '시연 신원 새로 만들기'));
          return;
        }
        S.myName = name; localStorage.setItem(LS_NAME, name); localStorage.setItem(LS_ORG, r.org_id || r.id);
        await loadOrg();
        ui.toast(`${r.name || '조직'}에 보안 담당자로 참여했어요.`, { tone: 'resolved' });
        location.hash = '#/overview';
      } catch (err) {
        const n = norm(err);
        if (n.code === 'not_ready') return fatal(err);
        showErr(joinErr, n.code === 'rate' ? '시도가 너무 많았어요. 1시간 뒤 다시 시도해 주세요.' : n.message, n.reason === 'invalid_code' ? codeIn : null);
      } finally { busy(joinBtn, false, '관리자로 참여하기'); }
    },
  },
  field('관리자 코드', codeIn, '다른 PC의 BEFORE Command “초대·설정”에 있는 8자리 코드예요.'),
  field('표시 이름', joinName), joinErr, h('div', null, joinBtn));

  return h('div', { class: 'view view--setup' },
    h('div', { class: 'setup-intro' },
      h('p', { class: 'eyebrow', text: '시작하기' }),
      h('h1', { text: '보안팀 화면을 준비해요' }),
      h('p', { class: 'lede', text: '훈련 조직을 만들면 직원 초대 코드와 QR이 생겨요. 직원이 휴대폰으로 보고하면 이 화면에 바로 나타나요.' })),
    h('div', { class: 'setup-grid' },
      h('section', { class: 'panel setup-card setup-card--primary', 'aria-labelledby': 'setup-create-h' },
        h('h2', { class: 'panel__title', id: 'setup-create-h', text: '새 훈련 조직 만들기' }), createForm),
      h('section', { class: 'panel setup-card', 'aria-labelledby': 'setup-join-h' },
        h('h2', { class: 'panel__title', id: 'setup-join-h', text: '이미 있는 조직에 참여하기' }),
        h('p', { class: 't-small t-muted', text: '발표용 PC를 하나 더 연결할 때 써요.' }), joinForm)));
}

function field(label, input, hint) {
  const id = input.id; const hid = hint ? `${id}-hint` : null;
  if (hid) input.setAttribute('aria-describedby', hid);
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id, text: label }), input, hint ? h('p', { class: 'field__hint', id: hid, text: hint }) : null);
}
/** 시연 신원 새로 만들기: 익명 세션을 끝내고(모의 모드는 탭 신원 교체) 설정 화면으로 다시 시작해요. 권한은 여전히 서버가 정해요. */
async function resetIdentity() {
  try { await S.be.resetIdentity?.(); } catch (e) { console.warn(e); }
  try { localStorage.removeItem(LS_ORG); } catch { /* 무시 */ }
  const u = new URL(location.href);
  if (u.searchParams.get('as')) u.searchParams.set('as', `${u.searchParams.get('as')}-${Math.random().toString(36).slice(2, 6)}`);
  u.hash = '#/setup';
  location.replace(u.href);
  if (u.search === location.search) location.reload();
}
function showErr(el, msg, focusEl) {
  ui.replace(el, icon('alert-circle', { size: 'sm' }), h('span', { text: msg }));
  el.hidden = false;
  if (focusEl) { focusEl.setAttribute('aria-invalid', 'true'); focusEl.focus(); focusEl.addEventListener('input', () => { focusEl.removeAttribute('aria-invalid'); el.hidden = true; }, { once: true }); }
}
function busy(btn, on, label) {
  btn.disabled = !!on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); btn.textContent = label;
}

function joinUrl(code) {
  // 백업 시연 모드에서는 같은 브라우저의 Mobile도 mock으로 열려야 하므로 backend=mock을 붙인다
  return new URL(`../m/?join=${encodeURIComponent(code)}${MODE === 'mock' ? '&backend=mock' : ''}`, location.href).href;
}
function qrSvg(text, label) {
  const Q = window.qrcode;
  if (typeof Q !== 'function') return h('p', { class: 't-small t-muted', text: 'QR을 그리지 못했어요. 아래 주소나 코드를 직접 알려 주세요.' });
  const qr = Q(0, 'M'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(); const m = 2; const size = n + m * 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return ui.s('svg', { class: 'qr', viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' },
    ui.s('rect', { width: String(size), height: String(size), class: 'qr__bg' }), ui.s('path', { d, class: 'qr__fg' }));
}

function codeBlock({ role, code, title, desc, withQr }) {
  const url = code ? joinUrl(code) : '';
  const rotateBtn = h('button', {
    type: 'button', class: 'btn btn--quiet btn--sm', id: `rotate-${role}`,
    onclick: async () => {
      const ok = await ui.confirmDialog({ title: `${ROLE_LABEL[role]} 코드를 새로 만들까요?`, message: '지금 코드는 더 이상 쓸 수 없어요. 이미 참여한 사람은 그대로 남아요.', confirmLabel: '새 코드 만들기' });
      if (!ok) return;
      try {
        const nc = await S.be.rotateInvite(S.org.id, role);
        S.invites = { ...S.invites, [role]: typeof nc === 'string' ? nc : nc?.code };
        ui.toast('새 코드를 만들었어요.', { tone: 'resolved' });
        render({ soft: false });
      } catch (e) { ui.toast(norm(e).message, { tone: 'caution' }); }
    },
  }, icon('refresh', { size: 'sm' }), '코드 새로 만들기');
  return h('section', { class: ['panel', 'invite', withQr && 'invite--qr'], 'aria-labelledby': `inv-${role}` },
    h('div', { class: 'invite__text' },
      h('h2', { class: 'panel__title', id: `inv-${role}`, text: title }),
      h('p', { class: 't-small t-muted', text: desc }),
      h('p', { class: 'invite__code mono', 'data-testid': `code-${role}`, 'aria-label': `${title} ${code ? code.split('').join(' ') : '없음'}`, text: code || '—' }),
      h('div', { class: 'cluster' },
        h('button', { type: 'button', class: 'btn btn--secondary btn--sm', disabled: !code, onclick: () => copyWithFeedback(code, '코드를 복사했어요') }, icon('copy', { size: 'sm' }), '코드 복사'),
        withQr ? h('button', { type: 'button', class: 'btn btn--secondary btn--sm', disabled: !code, onclick: () => copyWithFeedback(url, '참여 주소를 복사했어요') }, icon('link', { size: 'sm' }), '주소 복사') : null,
        rotateBtn),
      withQr && code ? h('p', { class: 'invite__url mono t-micro', text: url }) : null),
    withQr && code ? h('div', { class: 'invite__qr' }, qrSvg(url, `직원 참여 QR 코드. 휴대폰 카메라로 찍으면 BEFORE Mobile 참여 화면이 열려요. 코드 ${code}`)) : null);
}

function viewInvitePanel() {
  const fresh = S.justCreated;
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' },
      h('div', null, h('p', { class: 'eyebrow', text: S.org.name }), h('h1', { text: fresh ? '조직을 만들었어요. 직원을 초대해요' : '초대·설정' })),
      fresh ? h('a', { class: 'btn btn--primary', href: '#/overview', onclick: () => { S.justCreated = null; } }, '현황으로 가기', icon('arrow', { size: 'sm' })) : null),
    h('p', { class: 'lede', text: '직원은 휴대폰 카메라로 QR을 찍거나 코드를 입력해 참여해요. 이름만 입력하고, 개인정보는 받지 않아요.' }),
    h('div', { class: 'invite-grid' },
      codeBlock({ role: 'employee', code: S.invites.employee, title: '직원 초대', desc: '직원 휴대폰의 BEFORE Mobile에서 써요.', withQr: true }),
      codeBlock({ role: 'security_admin', code: S.invites.security_admin, title: '보안 담당자 코드', desc: '다른 PC에서 이 화면을 함께 볼 때 써요. 직원에게는 알려 주지 마세요.', withQr: false })));
}

/* ------------------------------------------------------------------ */
/* 현황                                                                */
/* ------------------------------------------------------------------ */
function viewOverview() {
  const list = S.incidents;
  const now = Date.now();
  const by = Object.fromEntries(STATUS_ORDER.map(s => [s, 0]));
  for (const i of list) if (by[i.status] != null) by[i.status]++;
  const waiting = list.filter(i => i.status === 'reported');
  const oldest = waiting.reduce((m, i) => Math.min(m, ts(i.created_at)), Infinity);
  const empWait = list.filter(i => i.status === 'action_assigned').length;
  const needVerify = list.filter(i => i.status === 'employee_reported').length;
  const verifiedToday = list.filter(i => i.status === 'verified' && i.verified_at && isToday(i.verified_at)).length;
  const ackMed = median(list.filter(i => i.acknowledged_at).map(i => ts(i.acknowledged_at) - ts(i.created_at)));
  const planMed = median(list.filter(i => i.acknowledged_at && i.plan_sent_at).map(i => ts(i.plan_sent_at) - ts(i.acknowledged_at)));

  const head = h('div', { class: 'view-head' },
    h('div', null, h('p', { class: 'eyebrow', text: S.org?.name || '' }), h('h1', { text: '현황' })),
    h('p', { class: 'sec-meta', text: `실제 보고 ${list.length}건에서 계산 · ${ui.fmtTime(now)} 기준` }));

  if (!list.length) {
    return h('div', { class: 'view' }, head,
      h('div', { class: 'panel' }, ui.emptyState({
        title: '아직 보고된 사건이 없어요', iconName: 'shield',
        body: '직원이 BEFORE Mobile에서 보고하면 여기에 바로 나타나요. 숫자는 실제 보고가 생긴 뒤에만 계산해요.',
        action: h('a', { class: 'btn btn--secondary', href: '#/setup' }, icon('link', { size: 'sm' }), '직원 초대 코드 보기'),
      })));
  }

  const attention = h('section', { class: 'kpis', 'aria-label': '지금 할 일' },
    kpi({ label: '확인 대기', value: waiting.length, tone: waiting.length ? 'caution' : 'quiet', ic: waiting.length ? 'alert-triangle' : 'check', href: '#/incidents', filter: 'reported',
      sub: waiting.length ? `가장 오래된 건 ${ui.fmtDuration(now - oldest)} 기다리는 중` : '기다리는 보고가 없어요', primary: true }),
    kpi({ label: '검증 대기', value: needVerify, tone: needVerify ? 'active' : 'quiet', ic: 'check', href: '#/incidents', filter: 'employee_reported', sub: needVerify ? '직원이 조치를 보고했어요' : '검증할 보고가 없어요' }),
    kpi({ label: '직원 조치 대기', value: empWait, tone: 'quiet', ic: 'phone', href: '#/incidents', filter: 'in_progress', sub: '계획을 보냈고 직원 보고를 기다려요' }),
    kpi({ label: '오늘 검증 완료', value: verifiedToday, tone: verifiedToday ? 'resolved' : 'quiet', ic: 'shield', href: '#/incidents', filter: 'verified', sub: '오늘 종결한 사건' }));

  // 상태별 분포: 실제 건수만 길이로 그리는 띠(가짜 차트 아님). 각 칸은 숫자·문구와 함께.
  const total = list.length;
  const strip = h('div', { class: 'strip', role: 'img', 'aria-label': STATUS_ORDER.map(s => `${statusLabel(s)} ${by[s]}건`).join(', ') });
  for (const s of STATUS_ORDER) {
    if (!by[s]) continue;
    const seg = h('span', { class: ['strip__seg', `strip__seg--${s}`] });
    seg.style.setProperty('--share', String(by[s] / total));
    strip.append(seg);
  }
  const legend = h('ol', { class: 'strip-legend', role: 'list' }, STATUS_ORDER.map(s =>
    h('li', { class: ['strip-legend__item', !by[s] && 'is-zero'] },
      h('span', { class: ['strip-legend__swatch', `strip__seg--${s}`], 'aria-hidden': 'true' }),
      h('span', { class: 'strip-legend__label', text: statusLabel(s) }),
      h('span', { class: 'strip-legend__num num', text: `${by[s]}건` }))));

  const times = h('section', { class: 'panel', 'aria-labelledby': 'ov-times' },
    sectionHead('응답 시간', '3건 이상이면 중앙값 · 사건 시각 기록에서 계산', 'ov-times'),
    h('dl', { class: 'metrics' },
      metric('보고 → 확인', ackMed),
      metric('확인 → 계획 전송', planMed)),
    h('p', { class: 't-micro t-muted', text: '훈련 데이터로 계산한 값이에요. 실제 운영 성과로 해석하지 마세요.' }));

  const top = sortIncidents(list.filter(i => i.status !== 'verified')).slice(0, 4);
  const next = h('section', { class: 'panel', 'aria-labelledby': 'ov-next' },
    sectionHead('먼저 볼 사건', '의도와 다른 요청 먼저, 오래 기다린 순', 'ov-next'),
    top.length ? incidentTable(top, { compact: true }) : ui.emptyState({ title: '진행 중인 사건이 없어요', iconName: 'check' }),
    h('a', { class: 'btn btn--quiet', href: '#/incidents' }, '모든 사건 보기', icon('chevron-right', { size: 'sm' })));

  return h('div', { class: 'view' }, head, attention,
    h('div', { class: 'ov-grid' },
      h('div', { class: 'stack' }, next),
      h('div', { class: 'stack' },
        h('section', { class: 'panel', 'aria-labelledby': 'ov-status' }, sectionHead('단계별 사건 수', `총 ${total}건`, 'ov-status'), strip, legend),
        times)));
}

function kpi({ label, value, sub, tone, ic, href, filter, primary }) {
  // 0건은 조용히(작고 흐리게): 0이 아닌 항목이 눈에 먼저 들어오게(같은 강조 반복 피하기)
  return h('a', { class: ['kpi', `kpi--${tone}`, primary && 'kpi--primary', !value && 'kpi--zero'], href, onclick: () => { S.filter = filter; } },
    h('span', { class: 'kpi__label' }, icon(ic, { size: 'sm' }), h('span', { text: label })),
    h('span', { class: 'kpi__value num', text: String(value) }, h('span', { class: 'kpi__unit', text: '건' })),
    h('span', { class: 'kpi__sub', text: sub }));
}
function metric(label, med) {
  return h('div', { class: 'metric' },
    h('dt', { text: label }),
    h('dd', null, !med ? h('span', { class: 'metric__empty', text: '데이터 부족' })
      // 표본이 3건 미만이면 중앙값이라 부르지 않고 사건별 값을 그대로 보여요(과장 없는 수치, 규칙 0.8)
      : med.n < 3 ? [h('span', { class: 'metric__value num', text: `${med.n === 1 ? '이번 사건' : '사건별'} ${med.values.map(dur).join(', ')}` }), h('span', { class: 'metric__n', text: ` · ${med.n}건 기준 · 표본이 적어 참고용이에요` })]
      : [h('span', { class: 'metric__value num', text: `중앙값 ${dur(med.value)}` }), h('span', { class: 'metric__n', text: ` · ${med.n}건 기준` })]));
}
function dur(ms) { return ms < 1000 ? '1초 미만' : ui.fmtDuration(ms); }

/* ------------------------------------------------------------------ */
/* 사건 목록                                                            */
/* ------------------------------------------------------------------ */
function viewIncidents() {
  const filtered = sortIncidents(S.incidents.filter(i => matchesFilter(i, S.filter)), S.sort);
  const counts = Object.fromEntries(FILTERS.map(f => [f.value, S.incidents.filter(i => matchesFilter(i, f.value)).length]));
  const filterCtl = ui.segmented({
    label: '상태로 거르기', value: S.filter,
    options: FILTERS.map(f => ({ value: f.value, label: `${f.label} ${counts[f.value]}` })),
    onChange: v => { S.filter = v; render(); shell.main.querySelector('.filters .seg__opt[aria-checked="true"]')?.focus(); },
  });
  const sortCtl = ui.segmented({
    label: '정렬', value: S.sort,
    options: [{ value: 'urgency', label: '긴급한 순' }, { value: 'recent', label: '최신 순' }],
    onChange: v => { S.sort = v; render(); shell.main.querySelector('.sorts .seg__opt[aria-checked="true"]')?.focus(); },
  });
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' },
      h('div', null, h('p', { class: 'eyebrow', text: S.org?.name || '' }), h('h1', { text: '사건' })),
      h('p', { class: 'sec-meta' }, icon('dot', { size: 'sm' }), '새 보고는 자동으로 위에 나타나요')),
    h('div', { class: 'toolbar' },
      h('div', { class: 'filters' }, filterCtl.el),
      h('div', { class: 'sorts' }, sortCtl.el)),
    S.listError ? ui.errorState({ body: S.listError.message, onRetry: async () => { await refreshIncidents(); render(); } }) : null,
    filtered.length ? incidentTable(filtered) : h('div', { class: 'panel' }, ui.emptyState({
      title: S.incidents.length ? '이 조건에 맞는 사건이 없어요' : '아직 보고된 사건이 없어요',
      body: S.incidents.length ? '다른 상태를 골라 보세요.' : '직원이 BEFORE Mobile에서 보고하면 여기에 바로 나타나요.',
      iconName: 'check',
    })));
}

function incidentTable(list, { compact = false } = {}) {
  const now = Date.now();
  const ul = h('ul', { class: ['inc-list', compact && 'inc-list--compact'], role: 'list', 'aria-label': '사건 목록 (위아래 화살표로 이동)' });
  for (const inc of list) {
    const freshAt = S.fresh.get(inc.id);
    const isFresh = freshAt && now - freshAt < 8000;
    // 등장 움직임은 처음 그릴 때 한 번만(다시 그릴 때마다 반복되지 않게)
    const animate = isFresh && !S.animated.has(inc.id);
    if (animate) S.animated.add(inc.id);
    const a = h('a', {
      class: ['inc-row', `inc-row--${inc.level || 'unknown'}`, animate && 'inc-row--new', isFresh && 'inc-row--recent'],
      href: `#/incidents/${encodeURIComponent(inc.id)}`, 'data-focus-key': `inc-${inc.id}`, 'data-incident-id': inc.id,
      onkeydown: rowKeys,
    },
    h('span', { class: 'inc-row__level' }, ui.levelBadge(inc.level || 'unknown')),
    h('span', { class: 'inc-row__main' },
      h('span', { class: 'inc-row__title', text: inc.title || kindLabel(inc.kind) }),
      h('span', { class: 'inc-row__meta' }, `${kindLabel(inc.kind)} · 직원 의도: ${intentLabel(inc.intent)} · 보고 ${nameOf(inc.reporter_id) || '직원'}`)),
    h('span', { class: 'inc-row__status' }, ui.statusBadge(inc.status)),
    h('span', { class: 'inc-row__age num' }, timeBoth(inc.created_at)),
    isFresh ? h('span', { class: 'inc-row__new', text: '새 보고' }) : null);
    ul.append(h('li', null, a));
  }
  return ul;
}
function rowKeys(e) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...e.currentTarget.closest('.inc-list').querySelectorAll('.inc-row')];
  const i = rows.indexOf(e.currentTarget);
  const n = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
  if (n) { e.preventDefault(); n.focus(); }
}

/* ------------------------------------------------------------------ */
/* 사건 상세                                                            */
/* ------------------------------------------------------------------ */
async function loadDetail(id, { quiet = false } = {}) {
  const prev = S.detail && S.detail.id === id ? S.detail : null;
  try {
    const [inc, tasks, events, exposures] = await Promise.all([
      S.be.getIncident(id), S.be.listTasks(id), S.be.listEvents(id), S.be.listExposures(id),
    ]);
    if (!inc) { S.detail = { id, error: { code: 'not_found', message: '사건을 찾지 못했어요. 지워졌거나 볼 권한이 없어요.' } }; return; }
    S.detail = { id, inc, tasks: sortTasks(tasks || []), events: (events || []).slice().sort((a, b) => ts(a.created_at) - ts(b.created_at) || (a.id > b.id ? 1 : -1)), exposures: exposures || [], conflict: prev?.conflict || null };
  } catch (e) {
    const n = norm(e);
    if (quiet && prev?.inc) { S.detail = { ...prev, staleError: n }; return; }
    S.detail = { id, error: n };
  }
}
const sortTasks = tasks => [...tasks].sort((a, b) => (a.owner_role === b.owner_role ? 0 : a.owner_role === 'employee' ? -1 : 1) || (a.sort ?? 0) - (b.sort ?? 0) || ts(a.created_at) - ts(b.created_at));

/** 서버 작업 실행: 충돌이면 안내 후 최신으로 새로 고침 */
async function act(btn, label, fn, { okMsg } = {}) {
  const orig = btn ? [...btn.childNodes] : null;
  const hadFocus = btn && document.activeElement === btn;
  const key = btn ? (btn.id || btn.dataset.focusKey) : null;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try {
    await fn();
    if (okMsg) ui.toast(okMsg, { tone: 'resolved' });
    if (S.detail) S.detail.conflict = null;
    await Promise.all([loadDetail(S.detail.id, { quiet: true }), refreshIncidents()]);
    render({ soft: false });
    if (hadFocus) refocusAfterAction(key);
    return true;
  } catch (e) {
    const n = norm(e);
    if (n.code === 'conflict') {
      await loadDetail(S.detail.id, { quiet: true });
      S.detail.conflict = { action: label, message: n.message, stale: n.reason !== 'invalid_transition' };
      render();
      shell.main.querySelector('#conflict-notice')?.focus();
    } else if (n.code === 'not_ready') { fatal(e); }
    else {
      ui.toast(`${label}: ${n.message}`, { tone: n.code === 'network' ? 'unknown' : 'caution' });
      if (btn && btn.isConnected) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.replaceChildren(...orig); }
    }
    return false;
  }
}

/** 버튼이 사라지거나 비활성이 돼도 키보드 포커스가 body로 떨어지지 않게: 같은 버튼 → 다음 할 일 순서 */
function refocusAfterAction(key) {
  const q = sel => shell.main.querySelector(sel);
  const cands = [
    key && (document.getElementById(key) || q(`[data-focus-key="${CSS.escape(key)}"]`)),
    q('.task [data-task-action="verified"]:not([disabled])'),
    q('#btn-close:not([disabled])'),
    q('#btn-ack'),
  ];
  const el = cands.find(x => x && !x.disabled);
  if (el) { el.focus(); return; }
  const hd = q('#sec-next'); if (hd) { hd.tabIndex = -1; hd.focus(); }
}

function viewDetail() {
  const d = S.detail;
  const back = h('a', { class: 'btn btn--quiet btn--sm back', href: '#/incidents' }, h('span', { class: 'back__arrow', 'aria-hidden': 'true', text: '←' }), '사건 목록');
  if (!d || d.loading) return h('div', { class: 'view' }, back, h('h1', { class: 'visually-hidden', text: '사건 상세' }), ui.skeleton({ lines: 8, label: '사건을 불러오는 중' }));
  if (d.error) return h('div', { class: 'view' }, back, h('h1', { text: '사건 상세' }), ui.errorState({ body: d.error.message, onRetry: async () => { S.detail = null; render(); } }));
  const inc = d.inc;
  const a = inc.analysis || {};

  const header = h('header', { class: 'det-head' },
    h('div', { class: 'det-head__top' }, back,
      h('span', { class: 'det-head__ver mono', title: '동시 수정 확인용 버전', text: `버전 ${inc.version ?? '-'}` })),
    h('div', { class: 'det-head__title' },
      h('div', { class: 'cluster' }, ui.levelBadge(inc.level || 'unknown'), ui.statusBadge(inc.status), h('span', { class: 't-small t-muted', text: kindLabel(inc.kind) })),
      h('h1', { text: inc.title || kindLabel(inc.kind) }),
      h('p', { class: 't-small t-muted' }, `보고 ${nameOf(inc.reporter_id) || '직원'} · `, timeBoth(inc.created_at), inc.assigned_to ? ` · 담당 ${nameOf(inc.assigned_to)}` : '')),
    h('div', { class: 'det-head__pipe' }, ui.pipeline(inc, { label: '사건 처리 단계' })));

  const conflict = d.conflict ? h('div', { class: 'notice notice--caution', id: 'conflict-notice', tabindex: '-1', role: 'alert' }, icon('refresh'),
    h('div', { class: 'notice__body' },
      h('p', { class: 'notice__title', text: d.conflict.stale ? '다른 곳에서 먼저 바뀌었어요' : '지금 단계에서는 할 수 없는 작업이에요' }),
      h('p', { text: d.conflict.stale ? `“${d.conflict.action}”을(를) 하기 전에 사건이 바뀌었어요. 최신 내용으로 새로 고쳤어요. 확인한 뒤 다시 해 주세요.` : `“${d.conflict.action}”은(는) 지금 단계와 맞지 않아요. 최신 내용으로 새로 고쳤어요.` }),
      h('button', { type: 'button', class: 'btn btn--secondary btn--sm', onclick: () => { d.conflict = null; render(); } }, '확인했어요'))) : null;
  const stale = d.staleError ? h('div', { class: 'notice notice--unknown', role: 'status' }, icon('wifi-off'),
    h('div', { class: 'notice__body' }, h('p', { text: '최신 내용을 가져오지 못했어요. 지금 보이는 것은 마지막으로 받은 내용이에요.' }),
      h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: async () => { await loadDetail(d.id); render(); } }, icon('refresh', { size: 'sm' }), '다시 불러오기'))) : null;

  // 위: 이해(의도 ↔ 요청)와 판단(지금 할 일 하나)을 나란히 → 가운데: 관계망(전체 폭, 글자가 읽히는 크기)
  // → 아래: 근거·노출·기록(왼쪽)과 대응 작업(오른쪽, 따라 내려옴)
  // 과제가 생기면 "지금 할 일" 바로 아래에 과제 검증을 둬요(§9-9 검증이 관계망 아래로 밀려 찾기 어렵지 않게)
  const top = h('div', { class: 'det-top' }, secCompare(inc, a),
    d.tasks.length ? h('div', { class: 'det-top__right stack stack--lg' }, secNextAction(d), secTasks(d)) : secNextAction(d));
  const left = h('div', { class: 'det-left stack stack--lg' },
    secSummary(inc, a),
    secExposures(d),
    secTimeline(d));
  const right = h('aside', { class: 'det-right stack stack--lg', 'aria-label': '대응' },
    secPlan(d),
    secNotes(d),
    secClose(d));

  return h('div', { class: 'view view--detail' }, header, conflict, stale, top, secGraph(d), h('div', { class: 'det-split' }, left, right));
}

/* ----- 요약: 의도 vs 요청 비교 + 엔진 분석 스냅샷 ----- */
function requestRows(req) {
  const rows = [];
  for (const [k, label] of REQUEST_FIELDS) {
    let v = req[k];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (k === 'numberMatch') v = NUMBER_MATCH[v] || v;
    else if (k === 'askedFor') v = ASKED_FOR[v] || v;
    else if (k === 'permissions') v = v.map(p => PERMISSION_LABEL[p] || p).join(', ');
    else if (k === 'consentItems') v = v.map(c => `${c.label}${c.required ? '(필수)' : '(선택)'}${c.preChecked ? ' · 미리 체크됨' : ''}${c.thirdParty ? ' · 제3자 제공' : ''}${c.marketing ? ' · 마케팅' : ''}`).join(' / ');
    else if (k === 'repeatCount') v = `${v}번`;
    rows.push(h('dt', { text: label }), h('dd', { class: k === 'text' ? 'req-text' : null, text: String(v) }));
  }
  return rows;
}

function secCompare(inc, a) {
  const req = inc.request || {};
  const mismatch = inc.level === 'mismatch' || inc.level === 'caution';
  const compare = h('div', { class: ['compare', `compare--${inc.level || 'unknown'}`] },
    h('div', { class: 'compare__side' },
      h('p', { class: 'compare__label', text: '직원이 하려던 일' }),
      h('p', { class: 'compare__value', text: intentLabel(inc.intent) })),
    h('div', { class: 'compare__mid', 'aria-hidden': 'true' },
      icon(mismatch ? 'alert-triangle' : inc.level === 'consistent' ? 'dot' : 'help-circle'),
      h('span', { text: inc.level === 'mismatch' ? '의도와 다름' : inc.level === 'caution' ? '확인 필요' : inc.level === 'consistent' ? '불일치 신호 못 찾음' : '판단 보류' })),
    h('div', { class: 'compare__side' },
      h('p', { class: 'compare__label', text: '도착한 요청' }),
      h('p', { class: 'compare__value', text: kindLabel(inc.kind) + (req.service ? ` · ${req.service}` : '') })),
    h('p', { class: 'visually-hidden', text: `비교 결과: ${levelLabel(inc.level)}` }));

  return h('section', { class: 'panel det-sec det-compare', 'aria-labelledby': 'sec-summary' },
    sectionHead('요약', a.engine_version ? `규칙 엔진 ${a.engine_version} · 보고 당시 분석 · 최종 판정 아님` : '보고 당시 분석', 'sec-summary'),
    compare,
    a.meaning ? h('p', { class: 'meaning', text: a.meaning }) : null,
    a.question ? h('p', { class: 'question' }, h('span', { class: 'question__label', text: '직원에게 물어볼 질문' }), h('span', { text: a.question })) : null);
}

function secSummary(inc, a) {
  const req = inc.request || {};
  const rows = requestRows(req);
  const signals = Array.isArray(a.signals) ? a.signals : [];
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-signals' },
    sectionHead('신호와 근거', '관찰 = 요청에서 직접 봄 · 추정 = 해석', 'sec-signals'),
    h('div', { class: 'sum-grid' },
      h('div', null,
        signals.length ? h('ul', { class: 'signals', role: 'list' }, signals.map(sg => h('li', { class: 'signal' },
          h('span', { class: ['basis', `basis--${sg.basis || 'inferred'}`] }, icon(sg.basis === 'observed' ? 'check' : 'help-circle', { size: 'sm' }), h('span', { text: sg.basis === 'observed' ? '관찰' : '추정' })),
          h('div', null, h('p', { class: 'signal__label', text: sg.label }), sg.evidence ? h('p', { class: 'signal__ev', text: sg.evidence }) : null))))
          : h('p', { class: 't-small t-muted', text: '찾은 신호가 없어요. 신호가 없다는 것이 문제없다는 뜻은 아니에요.' }),
        a.uncertainty ? h('p', { class: 'uncertainty' }, icon('help-circle', { size: 'sm' }), h('span', { text: `확실하지 않은 점: ${a.uncertainty}` })) : null),
      h('div', null,
        h('h3', { class: 'sub-title', text: '요청 내용' }),
        rows.length ? h('dl', { class: 'kv' }, rows) : h('p', { class: 't-small t-muted', text: '직원이 적은 요청 정보가 없어요.' }),
        a.action?.label ? h('p', { class: 'advice' }, h('span', { class: 't-muted', text: '직원에게 권장한 행동 · ' }), h('span', { text: a.action.label })) : null)));
}

/* ----- 관계망 ----- */
function secGraph(d) {
  const inc = d.inc;
  let model = null, err = null;
  try { model = G.buildGraph(inc, d.exposures, d.tasks, d.events); } catch (e) { err = e; console.error('[command] buildGraph', e); }
  const selId = S.selectedNode.get(inc.id) || null;
  const side = h('div', { class: 'graph-side', 'aria-live': 'polite' });
  const onSelect = node => {
    const id = typeof node === 'string' ? node : node?.id;
    S.selectedNode.set(inc.id, id);
    fillNodeDetail(side, model, id, d);
    const r = side.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 56) side.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    wrap.querySelectorAll('[data-node-id]').forEach(el => {
      const on = el.dataset.nodeId === id;
      el.classList.toggle('is-selected', on);
      if (el.matches('button')) el.setAttribute('aria-pressed', String(on));
    });
  };
  const toggle = ui.segmented({
    label: '관계망 보기 방식', value: S.graphMode,
    options: [{ value: 'graph', label: '그림' }, { value: 'list', label: '목록' }],
    onChange: v => { S.graphMode = v; render(); shell.main.querySelector('.graph-toggle .seg__opt[aria-checked="true"]')?.focus(); },
  });
  let canvas;
  if (err || !model) canvas = ui.errorState({ title: '관계망을 그리지 못했어요', body: '요약과 타임라인으로 사건을 확인해 주세요.' });
  else if (S.graphMode === 'list') canvas = graphListView(model, onSelect, selId);
  else canvas = graphSvgView(model, onSelect, selId);
  const wrap = h('div', { class: 'graph-wrap' }, h('div', { class: 'graph-canvas' }, canvas), side);
  if (model) fillNodeDetail(side, model, selId, d);
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-graph' },
    h('div', { class: 'sec-head' }, h('h2', { class: 'sec-title', id: 'sec-graph', text: '관계망' }), h('div', { class: 'graph-toggle' }, toggle.el)),
    h('p', { class: 't-small t-muted', text: '요청에서 조치까지 무엇이 무엇으로 이어지는지 보여 줘요. 항목을 누르면 근거와 관련 조치가 나와요.' }),
    graphLegend(),
    wrap);
}

function graphLegend() {
  const line = (cls, label, desc) => h('li', { class: 'legend__item' },
    ui.s('svg', { class: 'legend__line', viewBox: '0 0 40 12', 'aria-hidden': 'true', focusable: 'false' }, ui.s('rect', { x: '1', y: '1', width: '38', height: '10', rx: '2', class: `legend__box legend__box--${cls}` })),
    h('span', null, h('strong', { text: label }), ` ${desc}`));
  return h('ul', { class: 'legend', role: 'list', 'aria-label': '관계망 범례' },
    line('confirmed', '실선', '확인됨(관찰·확정)'),
    line('suspected', '점선', '의심(아직 확인 전)'),
    line('potential', '점', '가능성(일어날 수 있는 피해)'),
    h('li', { class: 'legend__item' }, icon('check', { size: 'sm' }), h('span', null, h('strong', { text: '체크' }), ' 완료한 조치')));
}

function graphSvgView(model, onSelect, selId) {
  // shared/graph.js 렌더러를 그대로 쓴다(포크 금지).
  const r = G.renderGraph ? G.renderGraph(model, { onSelect, selectedId: selId, title: '사건 관계망' })
    : G.graphSvg ? G.graphSvg(model, { onSelect, selectedId: selId }) : null;
  const el = r?.el || r?.svg || r;
  if (!(el instanceof Node)) return graphListView(model, onSelect, selId);
  return el;
}
function graphListView(model, onSelect, selId) {
  if (G.renderGraphList) { const r = G.renderGraphList(model, { onSelect, selectedId: selId }); return r?.el || r; }
  if (G.graphList) { const r = G.graphList(model, { onSelect, selectedId: selId }); return r?.el || r; }
  // 대체 목록(공용 .graph-list 스타일 사용)
  const cols = model.columns || [];
  const nodes = model.nodes || [];
  return h('div', { class: 'graph-list', role: 'list', 'aria-label': '관계망 목록' }, cols.map(c => {
    const ns = nodes.filter(n => n.column === c.id || n.col === c.id || n.type === c.id);
    if (!ns.length) return null;
    return h('div', { class: 'graph-list__col', role: 'listitem' }, h('p', { class: 'graph-list__heading', text: c.label || c.title || c.id }),
      h('ul', { role: 'list' }, ns.map(n => h('li', null, h('button', {
        type: 'button', class: 'graph-list__node', 'data-node-id': n.id, 'data-certainty': n.certainty || null, 'aria-pressed': String(n.id === selId), onclick: () => onSelect(n),
      }, h('span', { class: 't-strong', text: n.label }), n.sub ? h('span', { class: 't-micro t-muted', text: n.sub }) : null)))));
  }));
}

function fillNodeDetail(side, model, id, d) {
  const node = (model?.nodes || []).find(n => n.id === id);
  if (!node) {
    ui.replace(side, h('p', { class: 'graph-side__hint' }, icon('chevron-right', { size: 'sm' }), h('span', { text: '관계망에서 항목을 고르면 근거와 관련 조치가 여기에 나와요.' })));
    return;
  }
  const edges = (model.edges || []).filter(e => e.from === id || e.to === id || e.source === id || e.target === id);
  const other = e => { const o = (e.from ?? e.source) === id ? (e.to ?? e.target) : (e.from ?? e.source); return (model.nodes || []).find(n => n.id === o); };
  const relTasks = (node.taskIds || node.tasks || []).map(t => (typeof t === 'string' ? d.tasks.find(x => x.id === t) : t)).filter(Boolean);
  const linkedTasks = edges.map(other).filter(n => n && (n.type === 'task' || n.kind === 'task')).map(n => d.tasks.find(t => t.id === (n.ref || n.taskId || n.id?.replace(/^task[:-]/, '')))).filter(Boolean);
  const tasks = [...new Map([...relTasks, ...linkedTasks].map(t => [t.id, t])).values()];
  const ev = node.evidence || node.detail || node.description;
  ui.replace(side, h('div', { class: 'graph-side__main' },
    h('p', { class: 'eyebrow', text: node.typeLabel || node.columnLabel || node.type || '' }),
    h('h3', { class: 'graph-side__title', text: node.label }),
    node.certainty === 'observed' ? ui.badge('neutral', G.CERTAINTY_TEXT?.observed || '관찰', { iconName: 'check' })
      : node.certainty ? ui.certaintyBadge(node.certainty) : null,
    node.sub ? h('p', { class: 't-small t-muted', text: node.sub }) : null,
    ev ? h('p', { class: 't-small', text: Array.isArray(ev) ? ev.join(' · ') : String(ev) }) : null),
    h('div', null, h('h4', { class: 'sub-title', text: '연결' }), edges.length ? h('ul', { class: 'graph-side__rel', role: 'list' }, edges.map(e => {
      const o = other(e); if (!o) return null;
      return h('li', null, h('span', { class: 't-muted', text: `${e.label || '연결'} · ` }), h('span', { text: o.label }));
    })) : h('p', { class: 't-small t-muted', text: '연결 없음' })),
    h('div', null, h('h4', { class: 'sub-title', text: '관련 조치' }),
      tasks.length ? h('ul', { class: 'graph-side__tasks', role: 'list' }, tasks.map(t => h('li', null, ui.taskBadge(t.status), h('span', { text: ` ${t.title}` }))))
        : h('p', { class: 't-small t-muted', text: '연결된 조치가 아직 없어요. 대응 계획을 보내면 여기에 이어져요.' })));
}

/* ----- 노출 정보 ----- */
function secExposures(d) {
  const inc = d.inc;
  const cur = new Map(d.exposures.map(e => [e.code, e.certainty]));
  const closed = inc.status === 'verified';
  const rows = S.exposureTypes.map(t => {
    const st = cur.get(t.code) || 'none';
    const ctl = ui.segmented({
      label: `${t.label} 노출 여부`, value: st,
      options: [{ value: 'none', label: '없음' }, { value: 'suspected', label: '의심' }, { value: 'confirmed', label: '확인됨' }],
      onChange: v => changeExposure(t.code, st, v),
    });
    if (closed) ctl.el.querySelectorAll('button').forEach(b => { b.disabled = true; });
    return h('li', { class: ['expo', `expo--${st}`] },
      h('span', { class: 'expo__label' }, h('span', { class: 't-strong', text: t.label }),
        st !== 'none' ? ui.certaintyBadge(st) : h('span', { class: 't-micro t-muted', text: '알려진 노출 없음' })),
      ctl.el);
  });
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-expo' },
    sectionHead('노출 정보', '직원이 고른 것은 “의심”으로 들어와요', 'sec-expo'),
    h('p', { class: 't-small t-muted', text: '확인한 뒤 “확인됨”으로 바꾸면 관계망이 실선으로 바뀌고 대응 계획 제안도 달라져요. 실제 값은 받지 않고 유형만 기록해요.' }),
    h('ul', { class: 'expos', role: 'list' }, rows));
}

async function changeExposure(code, from, to) {
  const d = S.detail; if (!d?.inc || from === to) return;
  const S0 = new Set(d.exposures.filter(e => e.certainty === 'suspected').map(e => e.code));
  const C0 = new Set(d.exposures.filter(e => e.certainty === 'confirmed').map(e => e.code));
  const calls = [];
  if (to === 'suspected' && from === 'none') calls.push([[...S0, code], 'suspected']);
  if (to === 'suspected' && from === 'confirmed') calls.push([[...C0].filter(c => c !== code), 'confirmed']);
  if (to === 'confirmed') calls.push([[...C0, code], 'confirmed']);
  if (to === 'none' && from === 'suspected') calls.push([[...S0].filter(c => c !== code), 'suspected']);
  if (to === 'none' && from === 'confirmed') { calls.push([[...C0].filter(c => c !== code), 'confirmed']); calls.push([[...S0].filter(c => c !== code), 'suspected']); }
  await act(null, '노출 정보 변경', async () => {
    let v = d.inc.version;
    for (const [codes, cert] of calls) {
      const r = await S.be.setExposures(d.inc.id, v, codes, cert);
      v = r?.version ?? v + 1;
    }
  }, { okMsg: '노출 정보를 바꿨어요.' });
}

/* ----- 다음 할 일(주 행동 하나) ----- */
function secNextAction(d) {
  const inc = d.inc;
  let title, body, btn = null;
  if (inc.status === 'reported') {
    title = '먼저 확인했다고 알려 주세요';
    body = '확인을 누르면 직원 화면에 “보안팀이 확인함”이 바로 보여요. 직원은 혼자가 아니라는 걸 알게 돼요.';
    btn = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', id: 'btn-ack' }, icon('check'), '확인했어요');
    btn.addEventListener('click', () => act(btn, '확인', () => S.be.acknowledge(inc.id, inc.version), { okMsg: '확인했다고 직원에게 알렸어요.' }).then(ok => { if (ok) shell.main.querySelector('#plan-message, .plan-item input')?.focus(); }));
  } else if (inc.status === 'acknowledged') {
    title = '대응 계획을 골라 보내 주세요';
    body = '제안에서 필요한 조치를 고르고 “직원에게 보내기”를 누르세요.';
    btn = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', id: 'btn-jump-plan', onclick: () => jumpTo('sec-plan') }, icon('arrow'), '대응 계획 고르기');
  } else if (inc.status === 'action_assigned') {
    title = '직원의 조치 보고를 기다리고 있어요';
    body = '직원이 “했어요”를 누르면 과제 검증에 나타나요. 보안 담당자 과제는 직접 하신 뒤 검증해 주세요.';
  } else if (inc.status === 'employee_reported') {
    title = '직원이 조치를 보고했어요. 검증해 주세요';
    body = '직원 보고는 “했다고 알린 것”이에요. 직접 확인한 뒤 검증을 눌러 주세요.';
    const n = d.tasks.filter(t => (t.owner_role === 'employee' && t.status === 'employee_done') || (t.owner_role !== 'employee' && t.status === 'todo')).length;
    if (n) btn = h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', id: 'btn-jump-tasks', onclick: () => jumpTo('sec-tasks') }, icon('arrow'), `검증할 과제 ${n}개 보기`);
  } else {
    title = '종결한 사건이에요';
    body = inc.verified_at ? `${ui.fmtDateTime(inc.verified_at)}에 검증을 마쳤어요.` : '검증을 마쳤어요.';
  }
  const tone = inc.status === 'verified' ? 'resolved' : inc.status === 'reported' ? 'caution' : 'active';
  return h('section', { class: ['next', `next--${tone}`], 'aria-labelledby': 'sec-next' },
    h('p', { class: 'eyebrow', text: '지금 할 일' }),
    h('h2', { class: 'next__title', id: 'sec-next', text: title }),
    h('p', { class: 't-small', text: body }),
    btn);
}

/* ----- 대응 계획 ----- */
function getDraft(d) {
  const inc = d.inc;
  const exposures = d.exposures.map(e => ({ code: e.code, certainty: e.certainty }));
  const key = exposures.map(e => `${e.code}:${e.certainty}`).sort().join(',');
  let dr = S.drafts.get(inc.id);
  if (!dr || dr.key !== key) {
    let suggested = [];
    try { suggested = engine.planFor({ kind: inc.kind, intent: inc.intent, level: inc.level, exposures, context: { request: inc.request || {}, analysis: inc.analysis || {} } }) || []; } catch (e) { console.error('[command] planFor', e); }
    if (!Array.isArray(suggested)) suggested = suggested.tasks || [];
    const prev = dr;
    dr = {
      key,
      items: suggested.map((t, i) => ({ ...t, _k: t.rule_id || `s${i}` })),
      selected: new Set(), edits: prev?.edits || {}, custom: prev?.custom || [], message: prev?.message ?? null, addOpen: false,
    };
    // 처음에는 '지금 바로'(우선순위 1)만 골라 둔다: 담당자의 결정 수를 줄이고(힉의 법칙),
    // 직원 휴대폰의 "지금 할 일"이 1~3개로 유지되게(§7.1). 나머지는 꺼진 채로 보여 언제든 켤 수 있다.
    const sentNow = new Set(d.tasks.map(t => t.rule_id).filter(Boolean));
    for (const it of dr.items) {
      if (sentNow.has(it.rule_id)) continue;
      const was = prev?.items.find(p => p._k === it._k);
      if (was ? prev.selected.has(it._k) : (it.priority ?? 1) <= 1) dr.selected.add(it._k);
    }
    S.drafts.set(inc.id, dr);
  }
  return dr;
}

function secPlan(d) {
  const inc = d.inc;
  if (inc.status === 'verified') return null;
  const dr = getDraft(d);
  const planSent = !!inc.plan_sent_at || d.tasks.length > 0;
  // 이미 보낸 조치는 매번 실제 과제 목록으로 다시 표시(초안에 묶어 두지 않음)
  const sentIds = new Set(d.tasks.map(t => t.rule_id).filter(Boolean));
  for (const it of dr.items) { it.sent = sentIds.has(it.rule_id); if (it.sent) dr.selected.delete(it._k); }
  const sv = ui.saveState();
  const groups = ['employee', 'security_admin'].map(role => {
    const items = dr.items.filter(t => (t.owner_role || 'employee') === role);
    const customs = dr.custom.filter(c => c.owner_role === role);
    if (!items.length && !customs.length) return null;
    return h('fieldset', { class: 'plan-group' },
      h('legend', { class: 'plan-group__legend' }, ownerBadge(role), h('span', { class: 't-muted t-small', text: role === 'employee' ? '직원 휴대폰으로 가요' : '보안 담당자가 직접 해요' })),
      h('ul', { class: 'plan-items', role: 'list' },
        items.map(t => planItem(dr, t)),
        customs.map(c => customItem(dr, c))));
  });
  const msgDefault = '보고해 주셔서 고마워요. 아래 조치를 순서대로 해 주세요. 직접 하신 뒤 “했어요”를 눌러 주세요.';
  if (dr.message == null) dr.message = msgDefault;
  const msg = h('textarea', { class: 'textarea', id: 'plan-message', maxlength: '500', rows: '3', value: dr.message, oninput: e => { dr.message = e.target.value; } });
  const sendBtn = h('button', { type: 'button', class: 'btn btn--primary btn--lg', id: 'btn-send-plan' }, icon('arrow'), planSent ? '추가 조치 보내기' : '직원에게 보내기');
  const count = () => dr.items.filter(t => dr.selected.has(t._k) && !t.sent).length + dr.custom.length;
  sendBtn.addEventListener('click', async () => {
    const tasks = buildPlanTasks(dr);
    if (!tasks.length) { ui.toast('보낼 조치를 하나 이상 골라 주세요.', { tone: 'caution' }); return; }
    sv.set('saving');
    const ok = await act(sendBtn, '대응 계획 보내기', () => S.be.sendPlan(inc.id, inc.version, tasks, (dr.message || '').trim()), { okMsg: `직원에게 조치 ${tasks.length}개를 보냈어요.` });
    if (ok) {
      taskGuardUntil = performance.now() + 700;
      S.drafts.delete(inc.id);
      jumpTo('sec-tasks');
      const live = shell.main.querySelector('#plan-save');
      if (live) { const s2 = ui.saveState(); s2.el.id = 'plan-save'; live.replaceWith(s2.el); s2.set('saved', { message: `서버에 저장됨 · ${ui.fmtTime(Date.now())} · 직원 화면에 보여요` }); }
    } else {
      sv.set(S.conn?.conn === 'offline' ? 'pending' : 'failed', { message: S.conn?.conn === 'offline' ? '오프라인이라 보내지 못했어요. 연결되면 다시 눌러 주세요.' : undefined, onRetry: () => sendBtn.click() });
    }
  });
  sv.el.id = 'plan-save';
  if (!sv.el.isConnected && d.lastPlanSavedAt) sv.set('saved');

  const addForm = dr.addOpen ? customForm(dr) : h('button', { type: 'button', class: 'btn btn--quiet btn--sm', id: 'btn-add-custom', onclick: () => { dr.addOpen = true; render(); shell.main.querySelector('#custom-title')?.focus(); } }, icon('plus', { size: 'sm' }), '직접 조치 추가');

  const content = [
    h('p', { class: 't-small t-muted', text: '제안은 출발점이에요. 필요 없는 것은 빼고, 문구를 고치고, 직접 추가할 수 있어요.' }),
    dr.items.length || dr.custom.length ? groups : h('p', { class: 't-small t-muted', text: '엔진 제안이 없어요. 직접 조치를 추가해 주세요.' }),
    addForm,
    h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'plan-message', text: '직원에게 보낼 말' }), msg,
      h('p', { class: 'field__hint', text: '짧고 다정하게. 탓하는 말은 피해요.' })),
    h('div', { class: 'plan-send' }, sendBtn, sv.el, h('span', { class: 't-micro t-muted', 'aria-live': 'polite', id: 'plan-count', text: `보낼 조치 ${count()}개` })),
  ];
  if (planSent) {
    // 계획을 보낸 뒤에는 접어 둔다(점진적 공개): 오른쪽 열의 초점이 '과제 검증'으로 옮겨 가게
    const left = dr.items.filter(t => !t.sent).length;
    const det = h('details', { class: 'panel det-sec plan plan--more', open: dr.moreOpen || null, ontoggle: e => { dr.moreOpen = e.target.open; } },
      h('summary', { class: 'plan__summary' }, h('span', { class: 'sec-title', id: 'sec-plan', text: '추가 조치 보내기' }),
        h('span', { class: 'sec-meta', text: `보낸 조치 ${d.tasks.length}개 · 남은 제안 ${left}개` })),
      h('div', { class: 'plan stack' }, content));
    return det;
  }
  return h('section', { class: 'panel det-sec plan', 'aria-labelledby': 'sec-plan' },
    sectionHead('대응 계획', `엔진 제안 ${dr.items.length}개 · 노출 정보에 따라 달라져요`, 'sec-plan'), content);
}

function planItem(dr, t) {
  const id = `plan-${t._k}`;
  const checked = dr.selected.has(t._k);
  const ed = dr.edits[t._k] || {};
  const cb = h('input', {
    type: 'checkbox', id, class: 'plan-item__check', checked: t.sent ? false : checked, disabled: t.sent || null,
    onchange: e => {
      if (e.target.checked) dr.selected.add(t._k); else dr.selected.delete(t._k);
      e.target.closest('.plan-item').classList.toggle('is-off', !e.target.checked);
      const c = shell.main.querySelector('#plan-count'); if (c) c.textContent = `보낼 조치 ${dr.items.filter(x => dr.selected.has(x._k) && !x.sent).length + dr.custom.length}개`;
    },
  });
  const src = t.source_url ? h('a', { href: t.source_url, target: '_blank', rel: 'noopener noreferrer', class: 't-micro' }, t.source_label || '출처', icon('external', { size: 'sm' }))
    : t.source_label ? h('span', { class: 't-micro t-muted', text: `${t.source_label} · 링크 확인 필요` }) : null;
  const editing = dr.editOpen === t._k;
  return h('li', { class: ['plan-item', (!checked || t.sent) && 'is-off', t.sent && 'is-sent'] },
    h('label', { class: 'plan-item__hit', for: id }, cb),
    h('div', { class: 'plan-item__body' },
      h('label', { for: id, class: 'plan-item__title', text: ed.title ?? t.title }),
      h('span', { class: ['prio', `prio--${t.priority || 2}`] }, engine.PRIORITY?.[t.priority]?.label || ''),
      t.sent ? h('span', { class: 't-micro t-muted', text: ' · 이미 보낸 조치예요' }) : null,
      t.why ? h('p', { class: 'plan-item__why', text: t.why }) : null,
      !editing && (ed.how ?? t.how) ? h('p', { class: 'plan-item__how', text: ed.how ?? t.how }) : null,
      editing ? h('div', { class: 'stack stack--sm plan-edit' },
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: `${id}-t`, text: '제목' }),
          h('input', { class: 'input', id: `${id}-t`, maxlength: '120', value: ed.title ?? t.title, oninput: e => { (dr.edits[t._k] ||= {}).title = e.target.value; } })),
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: `${id}-h`, text: '방법' }),
          h('textarea', { class: 'textarea', id: `${id}-h`, rows: '3', maxlength: '600', value: ed.how ?? t.how ?? '', oninput: e => { (dr.edits[t._k] ||= {}).how = e.target.value; } })),
        h('button', { type: 'button', class: 'btn btn--secondary btn--sm', onclick: () => { dr.editOpen = null; render(); document.getElementById(`${id}-edit`)?.focus(); } }, '수정 마치기'))
        : null,
      h('div', { class: 'cluster plan-item__meta' },
        t.where_url ? h('a', { href: t.where_url, target: '_blank', rel: 'noopener noreferrer', class: 't-micro' }, t.where_label || '바로 가기', icon('external', { size: 'sm' })) : t.where_label ? h('span', { class: 't-micro t-muted', text: t.where_label }) : null,
        src,
        !t.sent && !editing ? h('button', { type: 'button', class: 'btn btn--quiet btn--sm', id: `${id}-edit`, 'aria-label': `${ed.title ?? t.title} 문구 수정`, onclick: () => { dr.editOpen = t._k; render(); document.getElementById(`${id}-t`)?.focus(); } }, '수정') : null)));
}

function customItem(dr, c) {
  return h('li', { class: 'plan-item plan-item--custom' },
    h('span', { class: 'plan-item__mark', 'aria-hidden': 'true' }, icon('plus', { size: 'sm' })),
    h('div', { class: 'plan-item__body' },
      h('p', { class: 'plan-item__title', text: c.title }),
      c.how ? h('p', { class: 'plan-item__how', text: c.how }) : null,
      c.where_url ? h('p', { class: 't-micro mono', text: c.where_url }) : null,
      h('div', { class: 'cluster' }, h('span', { class: 't-micro t-muted', text: '직접 추가한 조치' }),
        h('button', { type: 'button', class: 'btn btn--quiet btn--sm', 'aria-label': `${c.title} 빼기`, onclick: () => { dr.custom = dr.custom.filter(x => x !== c); render(); } }, '빼기'))));
}

function validHttps(v) {
  if (!v) return true;
  try { const u = new URL(v); return u.protocol === 'https:' && !!u.hostname; } catch { return false; }
}

function customForm(dr) {
  const t = h('input', { class: 'input', id: 'custom-title', maxlength: '120' });
  const how = h('textarea', { class: 'textarea', id: 'custom-how', rows: '2', maxlength: '600' });
  const url = h('input', { class: 'input', id: 'custom-url', type: 'url', inputmode: 'url', placeholder: 'https://', maxlength: '300' });
  const owner = ui.segmented({ label: '누가 하나요', value: 'employee', options: [{ value: 'employee', label: '직원' }, { value: 'security_admin', label: '보안 담당자' }] });
  const err = h('p', { class: 'field__error', role: 'alert', hidden: true });
  return h('div', { class: 'custom-form panel panel--sunken stack stack--sm', role: 'group', 'aria-labelledby': 'custom-h' },
    h('h3', { class: 'sub-title', id: 'custom-h', text: '직접 조치 추가' }),
    field('할 일', t),
    field('방법(선택)', how),
    field('바로 가기 주소(선택)', url, 'https:// 로 시작하는 주소만 넣을 수 있어요.'),
    h('div', { class: 'field' }, h('span', { class: 'field__label', text: '누가 하나요' }), owner.el),
    err,
    h('div', { class: 'cluster' },
      h('button', {
        type: 'button', class: 'btn btn--secondary btn--sm', id: 'custom-add',
        onclick: () => {
          const title = t.value.trim(); const u = url.value.trim();
          if (!title) return showErr(err, '할 일을 적어 주세요.', t);
          if (!validHttps(u)) return showErr(err, 'https:// 로 시작하는 주소만 넣을 수 있어요.', url);
          dr.custom.push({ rule_id: null, title, how: how.value.trim(), where_url: u || null, where_label: u ? '바로 가기' : null, owner_role: owner.value, _k: `c${Date.now()}` });
          dr.addOpen = false; render(); shell.main.querySelector('#btn-add-custom')?.focus();
        },
      }, '추가'),
      h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: () => { dr.addOpen = false; render(); } }, '취소')));
}

function buildPlanTasks(dr) {
  const pick = t => ({
    rule_id: t.rule_id || null, title: String(t.title || '').slice(0, 120), why: t.why || null, how: t.how || null,
    where_label: t.where_label || null, where_url: validHttps(t.where_url) ? t.where_url || null : null,
    source_label: t.source_label || null, source_url: validHttps(t.source_url) ? t.source_url || null : null,
    owner_role: t.owner_role === 'security_admin' ? 'security_admin' : 'employee',
  });
  const out = [];
  for (const t of dr.items) {
    if (!dr.selected.has(t._k) || t.sent) continue;
    const ed = dr.edits[t._k] || {};
    out.push(pick({ ...t, title: (ed.title ?? t.title).trim() || t.title, how: ed.how ?? t.how }));
  }
  for (const c of dr.custom) out.push(pick(c));
  return out.map((t, i) => ({ ...t, sort: i }));
}

/* ----- 과제 검증 ----- */
function secTasks(d) {
  if (!d.tasks.length) return null;
  const inc = d.inc;
  const canAct = inc.status === 'action_assigned' || inc.status === 'employee_reported';
  const done = d.tasks.filter(t => t.status === 'verified' || t.status === 'not_applicable').length;
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-tasks' },
    sectionHead('과제 검증', `${done} / ${d.tasks.length} 마무리`, 'sec-tasks'),
    h('p', { class: 't-small t-muted', text: '“직원 보고”는 직원이 했다고 알린 것이고, “검증”은 보안 담당자가 확인한 것이에요.' }),
    h('ul', { class: 'tasks', role: 'list' }, d.tasks.map(t => taskRow(t, canAct))));
}

let taskGuardUntil = 0;
function taskRow(t, canAct) {
  const emp = t.owner_role === 'employee';
  const report = emp
    ? (t.status === 'employee_done' || t.status === 'verified' ? [icon('check', { size: 'sm' }), h('span', { text: `했다고 보고함 · ${ui.fmtRelative(t.updated_at)}` })]
      : t.status === 'not_applicable' ? [h('span', { text: '—' })] : [icon('clock', { size: 'sm' }), h('span', { text: '아직 보고 없음' })])
    : [h('span', { class: 't-muted', text: '보안 담당자 과제' })];
  const verifyText = t.status === 'verified' ? '검증함' : t.status === 'not_applicable' ? '해당 없음으로 처리' : '검증 전';
  const ta = T.taskActions ? T.taskActions(actor(), S.detail.inc, t) : null;
  const canVerify = ta ? ta.verify : canAct && ((emp && t.status === 'employee_done') || (!emp && t.status === 'todo'));
  const canNA = ta ? ta.notApplicable : canAct && (t.status === 'todo' || t.status === 'employee_done');
  const canReopen = ta ? ta.reopen : canAct && t.status === 'employee_done';
  const btn = (label, result, enabled, variant, ic) => {
    const b = h('button', { type: 'button', class: ['btn', `btn--${variant}`, 'btn--sm'], disabled: !enabled, 'data-task-action': result, 'data-focus-key': `task-${t.id}-${result}`, 'aria-label': `${t.title}: ${label}` }, ic ? icon(ic, { size: 'sm' }) : null, label);
    b.addEventListener('click', async e => {
      // 두 번 누름의 두 번째, 또는 계획을 보낸 직후(배치가 바뀌어 포인터 아래에 새 버튼이 온 순간)의 포인터 클릭은 무시해요.
      // 키보드(e.detail 0)는 언제나 통과.
      if (e.detail > 1 || (e.detail > 0 && performance.now() < taskGuardUntil)) return;
      let note = null;
      if (result === 'reopen') {
        note = await askText({ title: '다시 요청할까요?', label: '직원에게 보낼 이유(선택)', placeholder: '예: 비밀번호를 바꾼 화면에서 로그아웃까지 해 주세요.' });
        if (note === false) return;
      } else if (result === 'not_applicable') {
        // 계획에서 과제를 빼는 일이라 한 번 더 물어요(되돌리기 없음)
        note = await askText({ title: '이 조치를 해당 없음으로 둘까요?', label: '이유(선택)', placeholder: '예: 이 직원은 해당 서비스를 쓰지 않아요.', confirmLabel: '해당 없음으로 두기' });
        if (note === false) return;
      }
      act(b, label, () => S.be.verifyTask(t.id, t.version, result, note || null),
        { okMsg: result === 'verified' ? '검증했어요.' : result === 'reopen' ? '직원에게 다시 요청했어요.' : '해당 없음으로 처리했어요.' });
    });
    return b;
  };
  return h('li', { class: ['task', `task--${t.status}`] },
    h('div', { class: 'task__head' }, h('p', { class: 'task__title', text: t.title }), ownerBadge(t.owner_role)),
    h('dl', { class: 'task__split' },
      h('div', { class: 'task__cell' }, h('dt', { text: '직원 보고' }), h('dd', { class: 'task__report' }, report, t.note && emp ? h('q', { class: 'task__note', text: t.note }) : null)),
      h('div', { class: 'task__cell' }, h('dt', { text: '검증' }), h('dd', null, ui.taskBadge(t.status), h('span', { class: 'visually-hidden', text: verifyText })))),
    t.status === 'verified' || !canAct ? null : h('div', { class: 'cluster task__actions' },
      btn('검증', 'verified', canVerify, 'primary', 'check'),
      btn('해당 없음', 'not_applicable', canNA, 'secondary'),
      emp ? btn('다시 요청', 'reopen', canReopen, 'quiet', 'refresh') : null));
}

function askText({ title, label, placeholder, value = '', confirmLabel = '보내기', required = false }) {
  return new Promise(resolve => {
    const id = ui.uid('ask');
    const ta = h('textarea', { class: 'textarea', id, rows: '3', maxlength: '500', placeholder, value });
    let result = false;
    ui.openDialog({
      title,
      body: h('div', { class: 'field' }, h('label', { class: 'field__label', for: id, text: label }), ta),
      actions: [
        { label: '취소', variant: 'secondary', value: 'cancel' },
        { label: confirmLabel, variant: 'primary', value: 'ok', onClick: () => { if (required && !ta.value.trim()) { ta.focus(); return false; } result = ta.value.trim(); } },
      ],
      onClose: () => resolve(result),
    });
    setTimeout(() => ta.focus(), 30);
  });
}

/* ----- 메모 ----- */
function secNotes(d) {
  const inc = d.inc;
  const ta = h('textarea', { class: 'textarea', id: 'note-body', rows: '2', maxlength: '500', placeholder: '직원과 나눌 짧은 메모. 개인정보는 적지 마세요.' });
  const btn = h('button', { type: 'button', class: 'btn btn--secondary btn--sm', id: 'btn-note' }, icon('note', { size: 'sm' }), '메모 남기기');
  btn.addEventListener('click', () => {
    const body = ta.value.trim();
    if (!body) { ta.focus(); return; }
    act(btn, '메모', () => S.be.addNote(inc.id, body), { okMsg: '메모를 남겼어요. 직원도 볼 수 있어요.' });
  });
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-notes' },
    sectionHead('메모', '직원과 보안 담당자 모두 봐요', 'sec-notes'),
    h('label', { class: 'visually-hidden', for: 'note-body', text: '메모 내용' }), ta,
    h('div', { class: 'cluster' }, btn));
}

/* ----- 종결 · 요약 복사 ----- */
function secClose(d) {
  const inc = d.inc;
  const open = d.tasks.filter(t => t.status !== 'verified' && t.status !== 'not_applicable');
  // 버튼 상태는 공용 전이 규칙(transitions.js)으로 판단하고, 최종 확인은 서버가 한다
  const allowed = T.incidentActions ? !!T.incidentActions(actor(), inc, d.tasks).close : inc.status !== 'verified' && open.length === 0;
  const reason = inc.status === 'verified' ? '이미 종결했어요.' : open.length ? `마무리되지 않은 과제가 ${open.length}개 있어요. 모두 검증하거나 “해당 없음”으로 처리하면 종결할 수 있어요.` : !d.tasks.length ? '보낸 조치가 없어요. 오탐 등으로 조치가 필요 없으면 바로 종결할 수 있어요.' : '모든 과제가 마무리됐어요. 종결할 수 있어요.';
  const closeBtn = h('button', { type: 'button', class: 'btn btn--primary', id: 'btn-close', disabled: !allowed, 'aria-describedby': 'close-reason' }, icon('shield'), '검증 완료로 종결');
  closeBtn.addEventListener('click', async () => {
    const summary = await askText({ title: '사건을 종결할까요?', label: '종결 요약(직원에게도 보여요)', value: '조치를 확인했어요. 보고해 주셔서 고마워요.', confirmLabel: '종결하기' });
    if (summary === false) return;
    act(closeBtn, '종결', () => S.be.closeIncident(inc.id, inc.version, summary || null), { okMsg: '검증 완료로 종결했어요.' });
  });
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-close' },
    sectionHead('마무리', null, 'sec-close'),
    h('p', { class: 't-small', id: 'close-reason', text: reason }),
    h('div', { class: 'cluster' }, inc.status === 'verified' ? null : closeBtn,
      h('button', { type: 'button', class: 'btn btn--secondary', id: 'btn-copy-summary', onclick: () => copyWithFeedback(summaryText(d), '요약을 복사했어요. 개인정보는 넣지 않았어요.') }, icon('copy', { size: 'sm' }), '요약 복사')));
}

function summaryText(d) {
  const inc = d.inc; const a = inc.analysis || {};
  const expoLabel = c => S.exposureTypes.find(t => t.code === c)?.label || c;
  const L = [];
  L.push('[BEFORE 사건 요약 · 훈련 시나리오 · 가상 데이터]');
  L.push(`유형: ${kindLabel(inc.kind)} · 직원 의도: ${intentLabel(inc.intent)}`);
  L.push(`판단: ${levelLabel(inc.level)}${a.meaning ? ` — ${a.meaning}` : ''}`);
  if (a.signals?.length) { L.push('신호:'); for (const s of a.signals) L.push(`- ${s.label} (${s.basis === 'observed' ? '관찰' : '추정'})`); }
  L.push(`노출 정보: ${d.exposures.length ? d.exposures.map(e => `${expoLabel(e.code)}(${e.certainty === 'confirmed' ? '확인됨' : '의심'})`).join(', ') : '알려진 것 없음'}`);
  if (a.harms?.length) L.push(`잠재 피해(가능성): ${a.harms.map(x => x.label).join(', ')}`);
  if (d.tasks.length) { L.push('대응 과제:'); for (const t of d.tasks) L.push(`- [${T?.TASK_STATUS?.[t.status]?.label || t.status}] ${t.title} (${OWNER_LABEL[t.owner_role] || t.owner_role})`); }
  L.push(`상태: ${statusLabel(inc.status)}`);
  const tl = [['보고', inc.created_at], ['확인', inc.acknowledged_at], ['계획 전송', inc.plan_sent_at], ['직원 보고', inc.employee_reported_at], ['검증 완료', inc.verified_at]].filter(x => x[1]);
  L.push(`시각: ${tl.map(([k, v]) => `${k} ${ui.fmtDateTime(v)}`).join(' / ')}`);
  if (a.uncertainty) L.push(`확실하지 않은 점: ${a.uncertainty}`);
  L.push('이 요약에는 이름·연락처·받은 문구를 넣지 않았어요. 규칙 엔진 결과는 최종 보안 판정이 아니에요.');
  return L.join('\n');
}

/* ----- 타임라인 ----- */
function describeEvent(ev) {
  const p = ev.payload || {};
  switch (ev.type) {
    case 'reported': return '직원이 보안팀에 보고했어요';
    case 'acknowledged': return '보안 담당자가 확인했어요';
    case 'plan_sent': return `대응 계획을 보냈어요${p.task_count || p.tasks?.length ? ` · 조치 ${p.task_count || p.tasks.length}개` : ''}`;
    case 'task_reported': return `직원이 조치를 ${p.done === false ? '되돌렸어요' : '했다고 보고했어요'}${p.title ? ` · ${p.title}` : ''}`;
    case 'task_verified': return `${p.result === 'not_applicable' ? '해당 없음으로 처리했어요' : '조치를 검증했어요'}${p.title ? ` · ${p.title}` : ''}`;
    case 'task_reopened': return `조치를 다시 요청했어요${p.title ? ` · ${p.title}` : ''}`;
    case 'exposure_updated': return `노출 정보를 바꿨어요${p.certainty ? ` · ${p.certainty === 'confirmed' ? '확인됨' : '의심'}` : ''}`;
    case 'note': return '메모를 남겼어요';
    case 'verified': return '검증 완료로 종결했어요';
    default: return T?.EVENT_TYPES?.[ev.type]?.label || ev.type;
  }
}
function secTimeline(d) {
  const events = d.events;
  let tl;
  if (!events.length) tl = h('p', { class: 't-small t-muted', text: '아직 기록이 없어요.' });
  else {
    tl = ui.timeline(events, { nameOf, describe: describeEvent });
    // 상대 시각을 함께 보여 준다(“3분 전 · 12월 14일 14:02”)
    [...tl.querySelectorAll('.timeline__meta')].forEach((m, i) => {
      const ev = events[i]; if (!ev) return;
      m.prepend(h('span', { class: 'timeline__rel', text: `${ui.fmtRelative(ev.created_at)} · ` }));
    });
  }
  return h('section', { class: 'panel det-sec', 'aria-labelledby': 'sec-tl' },
    sectionHead('타임라인', `${events.length}개 기록`, 'sec-tl'), tl);
}

/* ------------------------------------------------------------------ */
/* 구성원                                                               */
/* ------------------------------------------------------------------ */
function viewMembers() {
  const ms = [...S.members].sort((a, b) => (a.role === b.role ? ts(a.joined_at) - ts(b.joined_at) : a.role === 'security_admin' ? -1 : 1));
  const rows = ms.map(m => {
    const isMe = m.user_id === S.uid;
    const reported = S.incidents.filter(i => i.reporter_id === m.user_id).length;
    return h('li', { class: 'member' },
      h('span', { class: 'member__icon', 'aria-hidden': 'true' }, icon(m.role === 'security_admin' ? 'desktop' : 'phone')),
      h('span', { class: 'member__main' },
        h('span', { class: 'member__name', text: `${m.display_name || '이름 없음'}${isMe ? ' (나)' : ''}` }),
        h('span', { class: 'member__meta' }, `${ROLE_LABEL[m.role] || m.role} · 참여 `, timeBoth(m.joined_at), m.role === 'employee' ? ` · 보고 ${reported}건` : '')),
      m.role === 'employee' ? h('button', {
        type: 'button', class: 'btn btn--danger-quiet btn--sm', 'aria-label': `${m.display_name || '직원'} 내보내기`,
        onclick: async e => {
          const ok = await ui.confirmDialog({ title: `${m.display_name || '이 직원'}을(를) 내보낼까요?`, message: '이 조직의 새 사건을 더 이상 보고할 수 없어요. 이미 보고한 사건 기록은 남아요. 다시 참여하려면 새 초대 코드가 필요해요.', confirmLabel: '내보내기', danger: true });
          if (!ok) return;
          try { await S.be.removeMember(S.org.id, m.user_id); await refreshMembers(); ui.toast('내보냈어요.', { tone: 'resolved' }); render(); }
          catch (err) { ui.toast(norm(err).message, { tone: 'caution' }); e.target.focus?.(); }
        },
      }, '내보내기') : h('span', { class: 't-micro t-muted', text: isMe ? '' : '보안 담당자' }));
  });
  return h('div', { class: 'view' },
    h('div', { class: 'view-head' }, h('div', null, h('p', { class: 'eyebrow', text: S.org?.name || '' }), h('h1', { text: '구성원' })),
      h('p', { class: 'sec-meta', text: `${ms.length}명 · 보안 담당자 ${ms.filter(m => m.role === 'security_admin').length}명` })),
    h('div', { class: 'members-grid' },
      h('section', { class: 'panel', 'aria-labelledby': 'mem-list' }, sectionHead('참여한 사람', null, 'mem-list'),
        rows.length ? h('ul', { class: 'members', role: 'list' }, rows) : ui.emptyState({ title: '아직 참여한 직원이 없어요', body: '초대 코드를 직원에게 알려 주세요.' })),
      h('div', { class: 'stack' },
        codeBlock({ role: 'employee', code: S.invites.employee, title: '직원 초대 코드', desc: '새로 만들면 지금 코드는 더 이상 쓸 수 없어요.', withQr: false }),
        codeBlock({ role: 'security_admin', code: S.invites.security_admin, title: '보안 담당자 코드', desc: '다른 PC 추가용이에요. 직원에게 알려 주지 마세요.', withQr: false }))));
}
