// =====================================================================
// BEFORE 데이터 계층 (ARCHITECTURE §6)
//   createBackend({mode:'supabase'|'mock'}) → 같은 API의 백엔드 객체(동기 반환, 연결은 ready()에서)
//
//   - Supabase: UMD 번들(window.supabase, ./vendor/supabase.js)을 필요할 때 <script>로 불러옴(CSP 'self').
//     익명 로그인(세션 유지) → 모든 쓰기는 SECURITY DEFINER RPC(매개변수 이름은 SQL과 정확히 같음).
//     역할은 서버 memberships에서만 온다(규칙 0.4). 클라이언트 검사는 빠른 안내용일 뿐 보안 장치가 아니다.
//   - 오류는 BeforeError {code, message(한국어), reason}로 표준화(errors.js).
//   - 보고만 outbox(오프라인 보관 + 같은 client_request_id로 재전송). 서버 응답 전에는 '전송 대기'.
//   - 실시간: 조직별 채널 1개(incidents·incident_events·incident_exposures·response_tasks·memberships,
//     filter org_id=eq.<id>). 상태 live/connecting/offline + lastSyncAt.
//   - Mock: ./mock.js (같은 API·같은 전이 규칙). 서버 연결이 아님을 화면에 표시해야 한다.
// =====================================================================
import { CONFIG, backendMode } from './config.js';
import { BeforeError, fromCheck, toBeforeError } from './errors.js';
import { createOutbox, normalizeReport, memoryStorage } from './outbox.js';
import { maskSensitive } from './mask.js';
import { checkReportInput, checkPlanTasks, ROLES, EXPOSURE_CODES } from './transitions.js';
import { createMockBackend } from './mock.js';

export { BeforeError } from './errors.js';
export { backendMode } from './config.js';

/**
 * @param {{mode?:'supabase'|'mock', client?:object, storage?:Storage, window?:object, config?:object}} [opts]
 *   mode 생략 시 config.backendMode()(?backend=mock 또는 localStorage 플래그).
 *   client: 테스트용 supabase 클라이언트 주입.
 */
export function createBackend(opts = {}) {
  const mode = opts.mode || backendMode();
  if (mode === 'mock') return createMockBackend(opts);
  return createSupabaseBackend(opts);
}

/* ------------------------------------------------------------------ */
/* 공용 도우미                                                          */
/* ------------------------------------------------------------------ */
const TABLE_HANDLER = { incidents: 'incident', incident_events: 'event', response_tasks: 'task', incident_exposures: 'exposure', memberships: 'membership' };
export const REALTIME_TABLES = Object.keys(TABLE_HANDLER);

/** 실시간 변경을 앱에 넘기는 모양: {type, table, new, old, record, row} (DELETE면 new=null, record=old) */
export function changePayload(table, type, newRow, oldRow) {
  const del = type === 'DELETE';
  const rec = del ? (oldRow || null) : (newRow || null);
  return { type, eventType: type, table, new: del ? null : (newRow || null), old: oldRow || null, record: rec, row: rec };
}

const maskText = v => (v == null ? v : maskSensitive(String(v)));

/** sendPlan 과제: 허용된 키만, 자유 텍스트는 가리고, 빈 URL은 null */
export function cleanPlanTasks(tasks) {
  if (!Array.isArray(tasks)) return tasks;
  return tasks.map(t => {
    if (!t || typeof t !== 'object') return t;
    const s = v => (v == null ? '' : String(v));
    const url = v => { const u = s(v).trim(); return u || null; };
    return {
      rule_id: s(t.rule_id).trim() || null,
      title: maskSensitive(s(t.title).trim()),
      why: maskSensitive(s(t.why).trim()),
      how: maskSensitive(s(t.how).trim()),
      where_label: maskSensitive(s(t.where_label).trim()),
      where_url: url(t.where_url),
      source_label: maskSensitive(s(t.source_label).trim()),
      source_url: url(t.source_url),
      owner_role: t.owner_role,
    };
  });
}

/** 노출 정보 유형 기본값(서버 seed와 같은 내용, 서버에 못 닿을 때만) */
export const EXPOSURE_TYPES_FALLBACK = [
  { code: 'name_phone', label: '이름·전화번호', description: '이름이나 휴대폰 번호를 알려 주거나 입력했어요.', sort: 10 },
  { code: 'email', label: '이메일', description: '이메일 주소를 알려 주거나 입력했어요.', sort: 20 },
  { code: 'password', label: '계정 비밀번호', description: '어떤 계정의 비밀번호를 입력하거나 알려 줬어요.', sort: 30 },
  { code: 'id_card', label: '신분증 정보', description: '신분증 사진이나 신분증에 적힌 정보를 보냈어요.', sort: 40 },
  { code: 'financial', label: '금융정보(계좌·카드)', description: '계좌나 카드 정보를 입력하거나 알려 줬어요.', sort: 50 },
  { code: 'account_id', label: '기타 계정 식별 정보', description: '아이디·사번처럼 계정을 알아볼 수 있는 정보를 알려 줬어요.', sort: 60 },
];

/** UMD 스크립트 불러오기(이미 태그가 있으면 그 로드를 기다림) */
function loadUmd(win, src, timeoutMs = 15000) {
  if (win.supabase && win.supabase.createClient) return Promise.resolve();
  const doc = win.document;
  if (!doc) return Promise.reject(new BeforeError('not_ready', 'Supabase 라이브러리를 불러올 수 없는 환경이에요.'));
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = err => { if (done) return; done = true; clearInterval(poll); clearTimeout(to); err ? reject(err) : resolve(); };
    const ok = () => (win.supabase && win.supabase.createClient ? finish() : null);
    const fail = () => finish(new BeforeError('network', 'Supabase 라이브러리를 불러오지 못했어요. 연결을 확인해 주세요.'));
    let tag = [...doc.querySelectorAll('script[src]')].find(s => /vendor\/supabase\.js(\?|$)/.test(s.getAttribute('src') || ''));
    if (!tag) {
      tag = doc.createElement('script');
      tag.src = src; tag.async = true;
      doc.head.append(tag);
    }
    tag.addEventListener('load', ok); tag.addEventListener('error', fail);
    const poll = setInterval(ok, 100);
    const to = setTimeout(fail, timeoutMs);
    ok();
  });
}

/* ------------------------------------------------------------------ */
/* Supabase 백엔드                                                      */
/* ------------------------------------------------------------------ */
export function createSupabaseBackend({ client = null, storage, window: win = globalThis, config = CONFIG } = {}) {
  let st = storage;
  if (!st) { try { st = win.localStorage || memoryStorage(); } catch { st = memoryStorage(); } }
  const online = () => !(win.navigator && win.navigator.onLine === false);
  let sb = client;
  let uid = null;
  let readyP = null;
  let notReady = false;
  let exposureCache = null;

  /* ----- 상태 ----- */
  const statusListeners = new Set();
  const channels = new Set();          // 구독 중인 채널 상태 객체 {state}
  let lastSyncAt = null;
  let authed = false;
  const computeConn = () => {
    if (notReady) return 'not_ready';
    if (!online()) return 'offline';
    if (channels.size) {
      const states = [...channels].map(c => c.state);
      if (states.includes('live')) return 'live';
      if (states.every(s => s === 'offline')) return 'offline';
      return 'connecting';
    }
    return authed ? 'ready' : 'connecting';
  };
  let lastEmitted = '';
  const status = () => ({ mode: 'supabase', conn: computeConn(), lastSyncAt, pending: outbox.pendingCount(), uid });
  const emitStatus = (force = false) => {
    const s = status();
    const sig = JSON.stringify(s);
    if (!force && sig === lastEmitted) return;
    lastEmitted = sig;
    for (const cb of [...statusListeners]) { try { cb(s); } catch (e) { console.error('[data] status listener', e); } }
  };
  const touch = () => { lastSyncAt = new Date().toISOString(); if (notReady) notReady = false; emitStatus(); };
  const fail = (e, status) => {
    const err = toBeforeError(e, { online: online(), status });
    if (err.code === 'not_ready' && !notReady) { notReady = true; emitStatus(); }
    return err;
  };

  /* ----- 연결 준비 ----- */
  async function getClient() {
    if (sb) return sb;
    await loadUmd(win, new URL('./vendor/supabase.js', import.meta.url).href);
    sb = win.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'before-v3-auth' },
    });
    return sb;
  }

  function ready() {
    if (readyP) return readyP;
    readyP = (async () => {
      const c = await getClient();
      let session = null;
      try {
        const r = await c.auth.getSession();
        session = r && r.data && r.data.session;
      } catch (e) { throw fail(e); }
      if (!session) {
        if (!online()) throw new BeforeError('network');
        const { data, error } = await c.auth.signInAnonymously();
        if (error) throw fail(error, error.status);
        session = data && data.session;
      }
      if (!session || !session.user) throw new BeforeError('auth');
      uid = session.user.id;
      authed = true;
      // v3 스키마가 적용됐는지 가볍게 확인(없으면 not_ready → "서버 준비 중" 화면)
      try {
        const { data, error, status: code } = await c.from('exposure_types').select('code,label,description,sort').order('sort');
        if (error) { const err = fail(error, code); if (err.code === 'not_ready') throw err; }
        else { exposureCache = data; touch(); }
      } catch (e) { if (e instanceof BeforeError && e.code === 'not_ready') throw e; /* 네트워크 문제는 나중에 다시 */ }
      emitStatus();
      return { uid };
    })();
    readyP.catch(() => { readyP = null; emitStatus(); });
    return readyP;
  }

  async function rpc(name, params) {
    await ready();
    if (!online()) throw new BeforeError('network');
    let res;
    try { res = await sb.rpc(name, params); } catch (e) { throw fail(e); }
    if (res.error) throw fail(res.error, res.status);
    touch();
    return res.data ?? null;
  }
  async function select(build) {
    await ready();
    let res;
    try { res = await build(sb); } catch (e) { throw fail(e); }
    if (res.error) throw fail(res.error, res.status);
    touch();
    return res.data;
  }
  const vcheck = r => { if (!r.ok) throw fromCheck(r); };
  const reqText = (v, field, max, { multiline = true } = {}) => {
    if (v == null) return null;
    const t = maskText(v);
    if (!multiline && /[\n\r]/.test(t)) throw new BeforeError('validation', null, { reason: field });
    if (t.trim().length > max) throw new BeforeError('validation', `${max}자까지 쓸 수 있어요.`, { reason: field });
    return t;
  };

  /* ----- outbox(보고 전용) ----- */
  const outbox = createOutbox({
    key: 'before:outbox:v1', storage: st, isOnline: online,
    baseMs: config.retryBaseMs, maxMs: config.retryMaxMs,
    send: item => rpc('before_report_incident', item.params),
  });
  outbox.onChange(() => emitStatus());
  if (win.addEventListener) {
    win.addEventListener('online', () => { emitStatus(); outbox.notifyReconnect(); for (const c of channels) c.kick && c.kick(); });
    win.addEventListener('offline', () => emitStatus());
    win.addEventListener('storage', e => { if (e.key === 'before:outbox:v1') { outbox.refresh(); emitStatus(); } });
  }
  // 앱이 열릴 때 남아 있던 보고가 있으면 조용히 다시 보낸다
  if (outbox.pendingCount() && online()) ready().then(() => outbox.flush()).catch(() => { /* 다음 기회 */ });

  /* ----- 실시간 ----- */
  function subscribe(orgId, handlers = {}) {
    const entry = { state: online() ? 'connecting' : 'offline', kick: null };
    channels.add(entry); emitStatus();
    let ch = null, closed = false, backoff = 0, timer = null, watchdog = null, everLive = false;
    const clearTimers = () => { clearTimeout(timer); clearTimeout(watchdog); timer = watchdog = null; };
    const setState = s => { if (entry.state !== s) { entry.state = s; emitStatus(); } };
    const dispatch = p => {
      const key = TABLE_HANDLER[p.table]; const fn = key && handlers[key];
      touch();
      if (typeof fn === 'function') { try { fn(changePayload(p.table, p.eventType, p.new, p.old)); } catch (e) { console.error('[data] realtime handler', e); } }
    };
    const teardown = () => { if (ch) { const old = ch; ch = null; try { sb.removeChannel(old); } catch { /* 무시 */ } } };
    const retryLater = () => {
      if (closed) return;
      clearTimers();
      backoff = Math.min(config.retryMaxMs, backoff ? backoff * 2 : config.retryBaseMs);
      timer = setTimeout(() => { teardown(); start(); }, backoff * (0.8 + Math.random() * 0.4));
    };
    async function start() {
      if (closed) return;
      if (!online()) { setState('offline'); return; }
      setState('connecting');
      try { await ready(); } catch { retryLater(); return; }
      if (closed) return;
      const mine = sb.channel(`before:org:${orgId}:${Math.random().toString(36).slice(2, 8)}`);
      for (const table of REALTIME_TABLES) {
        mine.on('postgres_changes', { event: '*', schema: 'public', table, filter: `org_id=eq.${orgId}` }, dispatch);
      }
      ch = mine;
      // SUBSCRIBED가 오래 안 오면 채널을 새로 만든다(라이브러리 재시도와 별개 안전장치)
      watchdog = setTimeout(() => { if (ch === mine && entry.state !== 'live') { setState('connecting'); retryLater(); } }, config.realtimeTimeoutMs);
      mine.subscribe(s => {
        if (closed || ch !== mine) return;            // 지난 채널의 늦은 상태 알림은 무시
        if (s === 'SUBSCRIBED') {
          clearTimers(); backoff = 0;
          setState('live'); touch();
          // 끊겼다가 다시 붙으면: 놓친 변경을 다시 읽게 알리고, 대기 중인 보고를 보낸다
          if (everLive && typeof handlers.resync === 'function') { try { handlers.resync(); } catch (e) { console.error(e); } }
          everLive = true;
          outbox.notifyReconnect();
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
          setState(online() ? 'connecting' : 'offline');
          retryLater();
        } else if (s === 'CLOSED') {
          setState(online() ? 'connecting' : 'offline');
          retryLater();
        }
      });
    }
    entry.kick = () => { if (!closed && entry.state !== 'live') { clearTimers(); backoff = 0; teardown(); start(); } };
    const offHandler = () => setState('offline');
    if (win.addEventListener) win.addEventListener('offline', offHandler);
    start();
    return function unsubscribe() {
      if (closed) return;
      closed = true; clearTimers(); teardown();
      if (win.removeEventListener) win.removeEventListener('offline', offHandler);
      channels.delete(entry); emitStatus();
    };
  }

  /* ----- 읽기 ----- */
  const membershipsCacheKey = () => `before:memberships:v1:${uid}`;

  const api = {
    mode: 'supabase',
    ready,
    get uid() { return uid; },
    /** 시연 신원 새로 만들기: 익명 세션을 이 브라우저에서만 끝내요. 호출한 쪽이 새로 고치면 새 익명 사용자로 시작해요. */
    async resetIdentity() {
      const c = await getClient();
      try { await c.auth.signOut({ scope: 'local' }); } catch (e) { console.warn(e); }
      readyP = null; uid = null; authed = false;
    },
    status,
    onStatus(cb) { statusListeners.add(cb); try { cb(status()); } catch (e) { console.error(e); } return () => statusListeners.delete(cb); },

    /* 조직·구성원 */
    setDisplayName: async name => rpc('before_set_display_name', { p_display_name: reqText(name, 'display_name', 20, { multiline: false }) }),
    createOrg: async (orgName, displayName) => rpc('before_create_org', { p_org_name: orgName, p_display_name: displayName }),
    /** 맞는 코드면 {org_id,name,role}, 틀리면 null(서버와 같음) */
    joinOrg: async (code, displayName) => rpc('before_join_org', { p_code: code, p_display_name: displayName }),
    async myMemberships() {
      try {
        await ready();
        const ms = await select(c => c.from('memberships').select('org_id,user_id,role,joined_at').eq('user_id', uid));
        const ids = [...new Set(ms.map(m => m.org_id))];
        const [orgs, prof] = await Promise.all([
          ids.length ? select(c => c.from('organizations').select('id,name,created_at').in('id', ids)) : [],
          select(c => c.from('profiles').select('display_name').eq('user_id', uid).maybeSingle()),
        ]);
        const byId = new Map(orgs.map(o => [o.id, o]));
        const out = ms.map(m => ({ ...m, name: byId.get(m.org_id)?.name || '', org_name: byId.get(m.org_id)?.name || '', display_name: prof?.display_name || '' }));
        try { st.setItem(membershipsCacheKey(), JSON.stringify(out)); } catch { /* 무시 */ }
        return out;
      } catch (e) {
        // 오프라인이면 마지막으로 서버에서 받은 목록을 표시용으로 돌려준다(cached:true). 권한 판단은 서버가 다시 한다.
        if (e && e.code === 'network' && uid) {
          try { const c = JSON.parse(st.getItem(membershipsCacheKey()) || 'null'); if (Array.isArray(c)) return c.map(m => ({ ...m, cached: true })); } catch { /* 무시 */ }
        }
        throw e;
      }
    },
    invites: async orgId => select(c => c.from('org_invites').select('org_id,role,code,created_at').eq('org_id', orgId)),
    rotateInvite: async (orgId, role) => rpc('before_rotate_invite', { p_org_id: orgId, p_role: role }),
    async members(orgId) {
      const ms = await select(c => c.from('memberships').select('org_id,user_id,role,joined_at').eq('org_id', orgId).order('joined_at'));
      const ids = [...new Set(ms.map(m => m.user_id))];
      const profs = ids.length ? await select(c => c.from('profiles').select('user_id,display_name').in('user_id', ids)) : [];
      const names = new Map(profs.map(p => [p.user_id, p.display_name]));
      return ms.map(m => ({ ...m, display_name: names.get(m.user_id) || '' }));
    },
    removeMember: async (orgId, userId) => rpc('before_remove_member', { p_org_id: orgId, p_user_id: userId }),

    /* 참조 데이터 */
    async exposureTypes() {
      if (exposureCache) return exposureCache.map(x => ({ ...x }));
      try {
        const data = await select(c => c.from('exposure_types').select('code,label,description,sort').order('sort'));
        exposureCache = data; return data.map(x => ({ ...x }));
      } catch (e) {
        if (e.code === 'network') return EXPOSURE_TYPES_FALLBACK.map(x => ({ ...x, fallback: true }));
        throw e;
      }
    },

    /* 사건 읽기(RLS: 보안 담당자는 조직 전체, 직원은 자기가 보고한 것) */
    listIncidents: async orgId => select(c => c.from('incidents').select('*').eq('org_id', orgId).order('created_at', { ascending: false }).limit(500)),
    getIncident: async id => select(c => c.from('incidents').select('*').eq('id', id).maybeSingle()),
    listTasks: async incidentId => select(c => c.from('response_tasks').select('*').eq('incident_id', incidentId).order('sort').order('created_at')),
    listEvents: async incidentId => select(c => c.from('incident_events').select('*').eq('incident_id', incidentId).order('id')),
    listExposures: async incidentId => select(c => c.from('incident_exposures').select('incident_id,org_id,code,certainty,set_by,updated_at').eq('incident_id', incidentId).order('code')),

    /* 사건 쓰기 */
    /** 보고: 결과 {state:'sent', incident} | {state:'pending', pending:true, client_request_id} */
    async reportIncident(payload) {
      const n = normalizeReport(payload);
      if (!n.orgId) throw new BeforeError('validation', '조직을 먼저 골라 주세요.', { reason: 'org_id' });
      vcheck(checkReportInput(n.input));
      return outbox.submit(n.clientRequestId, n.orgId, n.params);
    },
    acknowledge: async (incidentId, expectedVersion) => rpc('before_acknowledge', { p_incident_id: incidentId, p_expected_version: expectedVersion ?? null }),
    async sendPlan(incidentId, expectedVersion, tasks = [], message = '') {
      const clean = cleanPlanTasks(tasks);
      vcheck(checkPlanTasks(clean));
      return rpc('before_send_plan', { p_incident_id: incidentId, p_expected_version: expectedVersion ?? null, p_tasks: clean, p_message: reqText(message ?? '', 'message', 1000) });
    },
    reportTask: async (taskId, expectedVersion, done, note = null) => rpc('before_report_task', { p_task_id: taskId, p_expected_version: expectedVersion ?? null, p_done: done, p_note: reqText(note, 'note', 500) }),
    verifyTask: async (taskId, expectedVersion, result, note = null) => rpc('before_verify_task', { p_task_id: taskId, p_expected_version: expectedVersion ?? null, p_result: result, p_note: reqText(note, 'note', 500) }),
    async setExposures(incidentId, expectedVersion, codes, certainty) {
      const list = [...new Set((codes || []).map(c => (typeof c === 'string' ? c : c && c.code)))];
      if (list.some(c => !EXPOSURE_CODES.includes(c))) throw new BeforeError('validation', null, { reason: 'exposures' });
      return rpc('before_set_exposures', { p_incident_id: incidentId, p_expected_version: expectedVersion ?? null, p_codes: list, p_certainty: certainty });
    },
    addNote: async (incidentId, body) => rpc('before_add_note', { p_incident_id: incidentId, p_body: reqText(body, 'body', 500) }),
    closeIncident: async (incidentId, expectedVersion, summary = null) => rpc('before_close_incident', { p_incident_id: incidentId, p_expected_version: expectedVersion ?? null, p_summary: reqText(summary, 'summary', 1000) }),

    /* 실시간 · outbox */
    subscribe,
    outbox: {
      list: () => outbox.list(),
      retry: () => outbox.retry(),
      discard: id => outbox.discard(id),
      onChange: cb => outbox.onChange(cb),
    },
    /** 테스트·화면 전환용 정리 */
    destroy() { outbox.stop(); statusListeners.clear(); },
  };
  return api;
}

export const ALL_ROLES = Object.keys(ROLES);
