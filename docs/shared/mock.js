// =====================================================================
// BEFORE Mock 백엔드 — "백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만"
//  - data.js와 같은 API, 같은 전이 규칙(transitions.js), 같은 반환 모양(서버 행과 같은 열)을 흉내 낸다.
//  - 저장: localStorage(DB 한 덩어리) / 탭 사이 실시간: BroadcastChannel / 탭마다 사용자: sessionStorage
//    ?as=이름 이면 그 이름에서 정해진 uid(테스트·시연에서 탭마다 다른 사람).
//  - 서버가 아니므로 보안 장치가 아니다. 발표 백업과 테스트용.
//  - 네트워크 흉내: navigator.onLine이 false면 쓰기는 network 오류, 보고는 outbox에 '전송 대기'.
//    (읽기는 이 브라우저 안의 데이터라 계속 된다. ?mocknet=off 면 네트워크 상태를 무시)
// =====================================================================
import { MOCK_NOTICE } from './config.js';
import { BeforeError, fromCheck } from './errors.js';
import { createOutbox, memoryStorage, newUuid, normalizeReport } from './outbox.js';
import { maskSensitive, maskDeep } from './mask.js';
import * as T from './transitions.js';

export const MOCK_DB_KEY = 'before:mock:db:v1';
export const MOCK_BUS = 'before:mock:bus:v1';
export const MOCK_UID_KEY = 'before:mock:uid';
export { MOCK_NOTICE };

const EXPOSURE_TYPES = [
  { code: 'name_phone', label: '이름·전화번호', description: '이름이나 휴대폰 번호를 알려 주거나 입력했어요.', sort: 10 },
  { code: 'email', label: '이메일', description: '이메일 주소를 알려 주거나 입력했어요.', sort: 20 },
  { code: 'password', label: '계정 비밀번호', description: '어떤 계정의 비밀번호를 입력하거나 알려 줬어요.', sort: 30 },
  { code: 'id_card', label: '신분증 정보', description: '신분증 사진이나 신분증에 적힌 정보를 보냈어요.', sort: 40 },
  { code: 'financial', label: '금융정보(계좌·카드)', description: '계좌나 카드 정보를 입력하거나 알려 줬어요.', sort: 50 },
  { code: 'account_id', label: '기타 계정 식별 정보', description: '아이디·사번처럼 계정을 알아볼 수 있는 정보를 알려 줬어요.', sort: 60 },
];
const TYPE_SORT = Object.fromEntries(EXPOSURE_TYPES.map(t => [t.code, t.sort]));
const HOUR = 3600e3, DAY = 24 * HOUR;

/** 이름 → 항상 같은 UUID 모양 값(?as=minji). 보안용 아님. */
export function uidFromName(name) {
  const str = `before-mock:${String(name)}`;
  const out = [];
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < str.length; i++) {
      h1 = Math.imul(h1 ^ str.charCodeAt(i), 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (str.charCodeAt(i) + round * 31), 2246822519) >>> 0;
    }
    h1 = Math.imul(h1 ^ (h2 >>> 13), 3266489917) >>> 0;
    out.push(h1);
  }
  const hex = out.map(n => n.toString(16).padStart(8, '0')).join('');
  const v = (parseInt(hex[16], 16) & 0x3) | 0x8;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${v.toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const emptyDb = () => ({ v: 1, seq: 0, clock: 0, orgs: [], invites: [], profiles: [], memberships: [], incidents: [], events: [], exposures: [], tasks: [], audit: [], join_attempts: [] });
const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const vErr = (field, message) => new BeforeError('validation', message || null, { reason: field });

/** 서버 before_text와 같은 순서: 제어 문자 → 앞뒤 공백 제거 → 가리기 → 길이 */
function text(value, field, [min, max], { multiline = false, mask = true } = {}) {
  let v = value == null ? '' : String(value);
  const ctl = multiline ? v.replace(/[\n\r\t]/g, '') : v;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(ctl)) throw vErr(field);
  v = v.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
  if (mask) v = maskSensitive(v);
  if (v.length < min || v.length > max) throw vErr(field);
  return v;
}

/**
 * @param {object} [o]
 * @param {Storage} [o.storage]   DB·outbox 저장소(기본 localStorage)
 * @param {Storage} [o.session]   탭별 uid 저장소(기본 sessionStorage)
 * @param {string}  [o.as]        사용자 이름(기본 ?as=)
 * @param {string}  [o.uid]       uid 직접 지정(테스트)
 * @param {(name)=>{postMessage,close,onmessage}} [o.channel]  BroadcastChannel 대체(테스트)
 * @param {()=>boolean} [o.online] 네트워크 상태(기본 navigator.onLine)
 * @param {()=>number}  [o.now]
 */
export function createMockBackend(o = {}) {
  const win = o.window || globalThis;
  const safe = f => { try { return f(); } catch { return null; } };
  const st = o.storage || safe(() => win.localStorage) || memoryStorage();
  const ss = o.session || safe(() => win.sessionStorage) || memoryStorage();
  const search = o.search ?? safe(() => win.location.search) ?? '';
  const qs = new URLSearchParams(search || '');
  const as = o.as ?? qs.get('as');
  const followNet = o.followNetwork ?? qs.get('mocknet') !== 'off';
  const online = o.online || (() => !followNet || !(win.navigator && win.navigator.onLine === false));
  const nowMs = o.now || (() => Date.now());

  // 탭별 사용자
  let uid = o.uid || (as ? uidFromName(as) : null);
  if (!uid) {
    uid = safe(() => ss.getItem(MOCK_UID_KEY));
    if (!uid) { uid = newUuid(); safe(() => ss.setItem(MOCK_UID_KEY, uid)); }
  }

  /* ----- DB ----- */
  const load = () => {
    try { const d = JSON.parse(st.getItem(MOCK_DB_KEY) || 'null'); if (d && d.v === 1) return { ...emptyDb(), ...d }; } catch { /* 깨졌으면 새로 */ }
    return emptyDb();
  };
  const save = d => { try { st.setItem(MOCK_DB_KEY, JSON.stringify(d)); } catch { throw new BeforeError('server', '이 브라우저에 저장하지 못했어요(저장 공간).'); } };
  const stamp = d => { const t = Math.max(nowMs(), (d.clock || 0) + 1); d.clock = t; return new Date(t).toISOString(); };
  /** 한 번의 "트랜잭션": 읽기 → fn → (예외 없으면) 저장 → 변경 알림 */
  function tx(fn) {
    const d = load();
    const changes = [];
    const out = fn(d, changes);
    save(d);
    if (changes.length) publish(changes);
    return clone(out);
  }
  const roleOf = (d, orgId, who = uid) => d.memberships.find(m => m.org_id === orgId && m.user_id === who)?.role || null;
  const actorFor = (d, orgId) => ({ uid, role: roleOf(d, orgId) });
  const canViewIncident = (d, inc) => Boolean(inc) && T.canViewIncident(actorFor(d, inc.org_id), inc);
  const canViewProfile = (d, target) => target === uid || d.memberships.some(me => me.user_id === uid && d.memberships.some(them =>
    them.org_id === me.org_id && them.user_id === target && (me.role === 'security_admin' || them.role === 'security_admin')));
  const memberRowVisible = (d, m) => m.user_id === uid || roleOf(d, m.org_id) === 'security_admin' || (m.role === 'security_admin' && Boolean(roleOf(d, m.org_id)));
  const audit = (d, orgId, action, targetType, targetId, detail = {}) => d.audit.push({ id: ++d.seq, org_id: orgId, actor_id: uid, action, target_type: targetType, target_id: targetId, detail, created_at: stamp(d) });
  const addEvent = (d, changes, inc, type, payload) => {
    const ev = { id: ++d.seq, incident_id: inc.id, org_id: inc.org_id, actor_id: uid, type, payload: payload || {}, created_at: stamp(d) };
    d.events.push(ev); changes.push({ table: 'incident_events', type: 'INSERT', new: clone(ev), old: null });
    return ev;
  };
  const bumpIncident = (d, changes, inc, patch) => {
    const old = clone(inc);
    Object.assign(inc, patch, { version: inc.version + 1, updated_at: stamp(d) });
    changes.push({ table: 'incidents', type: 'UPDATE', new: clone(inc), old });
    return inc;
  };
  const upsertProfile = (d, name) => {
    const p = d.profiles.find(x => x.user_id === uid);
    if (p) { p.display_name = name; p.updated_at = stamp(d); }
    else d.profiles.push({ user_id: uid, display_name: name, created_at: stamp(d), updated_at: stamp(d) });
  };
  const newCode = d => {
    for (;;) {
      const b = new Uint8Array(8);
      if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b); else for (let i = 0; i < 8; i++) b[i] = Math.floor(Math.random() * 256);
      const c = [...b].map(x => T.INVITE_ALPHABET[x % 32]).join('');
      if (!d.invites.some(i => i.code === c)) return c;
    }
  };
  const need = r => { if (!r.ok) throw fromCheck(r); return r; };
  const exposureList = (d, incidentId) => d.exposures.filter(e => e.incident_id === incidentId)
    .sort((a, b) => (TYPE_SORT[a.code] - TYPE_SORT[b.code]) || a.code.localeCompare(b.code)).map(e => ({ code: e.code, certainty: e.certainty }));
  const tasksOf = (d, incidentId) => d.tasks.filter(t => t.incident_id === incidentId);

  /* ----- 상태 ----- */
  const statusListeners = new Set();
  let lastSyncAt = null;
  const status = () => ({ mode: 'mock', conn: online() ? 'mock' : 'offline', lastSyncAt, pending: outbox.pendingCount(), uid, notice: MOCK_NOTICE });
  const emitStatus = () => { const s = status(); for (const cb of [...statusListeners]) { try { cb(s); } catch (e) { console.error('[mock] status listener', e); } } };
  const touch = () => { lastSyncAt = new Date(nowMs()).toISOString(); };
  const requireNet = () => { if (!online()) throw new BeforeError('network'); };

  /* ----- 실시간(탭 사이) ----- */
  const subs = new Set();
  let bus = null;
  try {
    const make = o.channel || (name => (typeof win.BroadcastChannel === 'function' ? new win.BroadcastChannel(name) : null));
    bus = make(MOCK_BUS);
    if (bus) bus.onmessage = e => deliver((e && e.data) || e);
  } catch { bus = null; }
  function publish(changes) {
    const msg = { from: uid, changes };
    // 자기 탭은 바로(다음 틱), 다른 탭·인스턴스는 BroadcastChannel
    queueMicrotask(() => deliver(msg));
    try { bus && bus.postMessage(msg); } catch { /* 무시 */ }
  }
  const HANDLER = { incidents: 'incident', incident_events: 'event', response_tasks: 'task', incident_exposures: 'exposure', memberships: 'membership' };
  function deliver(msg) {
    if (!msg || !Array.isArray(msg.changes) || !subs.size) return;
    const d = load();
    for (const c of msg.changes) {
      const row = c.new || c.old || {};
      for (const s of subs) {
        if (s.orgId !== row.org_id) continue;
        let visible;
        if (c.table === 'memberships') visible = memberRowVisible(d, row);
        else if (c.table === 'incidents') visible = canViewIncident(d, c.new || row);
        else visible = canViewIncident(d, d.incidents.find(i => i.id === row.incident_id));
        if (!visible) continue;
        const fn = s.handlers[HANDLER[c.table]];
        touch();
        if (typeof fn === 'function') {
          const del = c.type === 'DELETE';
          const rec = del ? clone(c.old) : clone(c.new);
          try { fn({ type: c.type, eventType: c.type, table: c.table, new: del ? null : clone(c.new), old: clone(c.old), record: rec, row: rec }); }
          catch (e) { console.error('[mock] realtime handler', e); }
        }
      }
    }
  }

  /* ----- 보고(서버 before_report_incident 흉내) ----- */
  function rpcReport(p) {
    requireNet();
    return tx((d, changes) => {
      if (!p.p_org_id || !roleOf(d, p.p_org_id)) throw new BeforeError('forbidden');
      if (!p.p_client_request_id) throw vErr('client_request_id');
      const dup = d.incidents.find(i => i.reporter_id === uid && i.client_request_id === p.p_client_request_id);
      if (dup) {   // 멱등: 검증·제한보다 먼저
        if (dup.org_id !== p.p_org_id) throw vErr('client_request_id');
        return dup;
      }
      need(T.checkReportInput({ client_request_id: p.p_client_request_id, kind: p.p_kind, intent: p.p_intent, level: p.p_level, title: p.p_title, summary: p.p_summary, request: p.p_request, analysis: p.p_analysis, exposures: p.p_exposures }));
      const title = text(p.p_title, 'title', [1, 120]);
      const summary = text(p.p_summary, 'summary', [0, 2000], { multiline: true });
      const request = maskDeep(p.p_request || {}), analysis = maskDeep(p.p_analysis || {});
      if (new TextEncoder().encode(JSON.stringify(request)).length > T.LIMITS.request) throw vErr('request');
      if (new TextEncoder().encode(JSON.stringify(analysis)).length > T.LIMITS.analysis) throw vErr('analysis');
      const codes = [...new Set(p.p_exposures || [])].sort();
      const since = nowMs() - HOUR;
      if (d.incidents.filter(i => i.reporter_id === uid && Date.parse(i.created_at) > since).length >= T.LIMITS.reportsPerHour) {
        throw new BeforeError('rate', null, { reason: 'report_rate' });
      }
      const at = stamp(d);
      const inc = {
        id: newUuid(), org_id: p.p_org_id, reporter_id: uid, client_request_id: p.p_client_request_id,
        kind: p.p_kind, title, summary, intent: p.p_intent, request, analysis, level: p.p_level,
        status: 'reported', assigned_to: null, version: 1, created_at: at, updated_at: at,
        acknowledged_at: null, plan_sent_at: null, employee_reported_at: null, verified_at: null,
      };
      d.incidents.push(inc);
      changes.push({ table: 'incidents', type: 'INSERT', new: clone(inc), old: null });
      for (const code of codes) {
        const e = { incident_id: inc.id, org_id: inc.org_id, code, certainty: 'suspected', set_by: uid, updated_at: at };
        d.exposures.push(e); changes.push({ table: 'incident_exposures', type: 'INSERT', new: clone(e), old: null });
      }
      addEvent(d, changes, inc, 'reported', { kind: inc.kind, intent: inc.intent, level: inc.level, exposures: codes });
      audit(d, inc.org_id, 'incident.reported', 'incident', inc.id, { kind: inc.kind, level: inc.level });
      return inc;
    });
  }

  const outbox = createOutbox({
    key: `before:mock:outbox:v1:${uid}`, storage: st, isOnline: online, baseMs: 1500, maxMs: 30000,
    send: async item => rpcReport(item.params),
  });
  outbox.onChange(() => emitStatus());
  if (win.addEventListener) {
    win.addEventListener('online', () => { emitStatus(); outbox.notifyReconnect(); });
    win.addEventListener('offline', () => emitStatus());
  }
  // 지난번에 못 보낸 보고가 남아 있으면(새로고침 등) 다시 보낸다
  if (outbox.pendingCount()) setTimeout(() => { if (online()) outbox.flush(); }, 0);

  /* ----- 쓰기 공통: 네트워크 흉내 + 트랜잭션 ----- */
  const write = fn => { requireNet(); const out = tx(fn); touch(); emitStatus(); return out; };
  const read = fn => { const out = clone(fn(load())); touch(); return out; };
  const findTaskInc = (d, taskId) => {
    const task = d.tasks.find(t => t.id === taskId);
    if (!task) throw new BeforeError('forbidden');   // 서버: 대상이 없어도 forbidden
    return { task, inc: d.incidents.find(i => i.id === task.incident_id) };
  };
  /** 서버 검사 순서 흉내: 권한 오류는 먼저, 입력(note) 오류는 버전·전이 오류보다 먼저 */
  const orderErrors = (r, inputErr) => {
    if (!r.ok && (r.code === 'auth' || r.code === 'forbidden' || r.code === 'invalid_input')) throw fromCheck(r);
    if (inputErr) throw inputErr;
    need(r);
  };
  const tryText = (...a) => { try { return { v: text(...a) }; } catch (e) { return { err: e }; } };

  const api = {
    mode: 'mock',
    notice: MOCK_NOTICE,
    async ready() { touch(); emitStatus(); return { uid }; },
    get uid() { return uid; },
    /** 시연 신원 새로 만들기(탭 uid 지우기). ?as=이름 을 쓰는 탭은 호출한 쪽이 이름을 바꿔 새로 고쳐요. */
    async resetIdentity() { safe(() => ss.removeItem(MOCK_UID_KEY)); },
    status,
    onStatus(cb) { statusListeners.add(cb); try { cb(status()); } catch (e) { console.error(e); } return () => statusListeners.delete(cb); },

    /* 조직·구성원 */
    async setDisplayName(name) {
      return write(d => { const n = text(name, 'display_name', [1, 20]); upsertProfile(d, n); audit(d, null, 'profile.renamed', 'profile', uid); return null; });
    },
    async createOrg(orgName, displayName) {
      return write((d, changes) => {
        const name = text(orgName, 'org_name', [1, 60]);
        const display = text(displayName, 'display_name', [1, 20]);
        if (d.orgs.filter(x => x.created_by === uid && Date.parse(x.created_at) > nowMs() - DAY).length >= T.LIMITS.orgsPerDay) {
          throw new BeforeError('rate', null, { reason: 'org_rate' });
        }
        upsertProfile(d, display);
        const org = { id: newUuid(), name, created_by: uid, created_at: stamp(d) };
        d.orgs.push(org);
        const m = { org_id: org.id, user_id: uid, role: 'security_admin', joined_at: stamp(d) };
        d.memberships.push(m); changes.push({ table: 'memberships', type: 'INSERT', new: clone(m), old: null });
        const emp = newCode(d); d.invites.push({ org_id: org.id, role: 'employee', code: emp, created_at: stamp(d) });
        const adm = newCode(d); d.invites.push({ org_id: org.id, role: 'security_admin', code: adm, created_at: stamp(d) });
        audit(d, org.id, 'org.created', 'organization', org.id, { name });
        return { org_id: org.id, name, employee_code: emp, admin_code: adm };
      });
    },
    /** 맞으면 {org_id,name,role}, 틀리면 null(실패 기록). 이미 구성원이면 역할 유지·이름만 갱신 */
    async joinOrg(code, displayName) {
      return write((d, changes) => {
        if (d.join_attempts.filter(a => a.user_id === uid && Date.parse(a.at) > nowMs() - HOUR).length >= T.LIMITS.joinFailuresPerHour) {
          throw new BeforeError('rate', null, { reason: 'join_rate' });
        }
        const display = text(displayName, 'display_name', [1, 20]);
        const c = String(code ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const inv = d.invites.find(i => i.code === c);
        if (!inv) {
          d.join_attempts = d.join_attempts.filter(a => !(a.user_id === uid && Date.parse(a.at) < nowMs() - DAY));
          d.join_attempts.push({ user_id: uid, at: stamp(d) });
          return null;
        }
        upsertProfile(d, display);
        let m = d.memberships.find(x => x.org_id === inv.org_id && x.user_id === uid);
        const isNew = !m;
        if (!m) { m = { org_id: inv.org_id, user_id: uid, role: inv.role, joined_at: stamp(d) }; d.memberships.push(m); changes.push({ table: 'memberships', type: 'INSERT', new: clone(m), old: null }); }
        audit(d, inv.org_id, isNew ? 'member.joined' : 'member.rejoined', 'membership', uid, { role: m.role, invite_role: inv.role });
        return { org_id: inv.org_id, name: d.orgs.find(x => x.id === inv.org_id)?.name || '', role: m.role };
      });
    },
    async myMemberships() {
      return read(d => {
        const p = d.profiles.find(x => x.user_id === uid);
        return d.memberships.filter(m => m.user_id === uid).map(m => {
          const org = d.orgs.find(x => x.id === m.org_id);
          return { ...m, name: org?.name || '', org_name: org?.name || '', display_name: p?.display_name || '' };
        });
      });
    },
    async invites(orgId) {
      return read(d => (roleOf(d, orgId) === 'security_admin' ? d.invites.filter(i => i.org_id === orgId) : []));
    },
    async rotateInvite(orgId, role) {
      return write(d => {
        need(T.checkRotateInvite({ uid, role: roleOf(d, orgId) }, role));
        const code = newCode(d);
        const inv = d.invites.find(i => i.org_id === orgId && i.role === role);
        if (inv) { inv.code = code; inv.created_at = stamp(d); } else d.invites.push({ org_id: orgId, role, code, created_at: stamp(d) });
        audit(d, orgId, 'invite.rotated', 'organization', orgId, { role });
        return code;
      });
    },
    async members(orgId) {
      return read(d => d.memberships.filter(m => m.org_id === orgId && memberRowVisible(d, m))
        .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
        .map(m => ({ ...m, display_name: canViewProfile(d, m.user_id) ? (d.profiles.find(p => p.user_id === m.user_id)?.display_name || '') : '' })));
    },
    async removeMember(orgId, userId) {
      return write((d, changes) => {
        const members = d.memberships.filter(m => m.org_id === orgId);
        need(T.checkRemoveMember({ uid, role: roleOf(d, orgId) }, members, userId));
        const i = d.memberships.findIndex(m => m.org_id === orgId && m.user_id === userId);
        const [old] = d.memberships.splice(i, 1);
        changes.push({ table: 'memberships', type: 'DELETE', new: null, old: clone(old) });
        audit(d, orgId, 'member.removed', 'membership', userId, { role: old.role });
        return null;
      });
    },
    async exposureTypes() { return clone(EXPOSURE_TYPES); },

    /* 사건 읽기(RLS 흉내) */
    async listIncidents(orgId) {
      return read(d => d.incidents.filter(i => i.org_id === orgId && canViewIncident(d, i))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 500));
    },
    async getIncident(id) { return read(d => { const i = d.incidents.find(x => x.id === id); return canViewIncident(d, i) ? i : null; }); },
    async listTasks(incidentId) {
      return read(d => (canViewIncident(d, d.incidents.find(i => i.id === incidentId))
        ? tasksOf(d, incidentId).sort((a, b) => (a.sort - b.sort) || a.created_at.localeCompare(b.created_at)) : []));
    },
    async listEvents(incidentId) {
      return read(d => (canViewIncident(d, d.incidents.find(i => i.id === incidentId)) ? d.events.filter(e => e.incident_id === incidentId).sort((a, b) => a.id - b.id) : []));
    },
    async listExposures(incidentId) {
      return read(d => (canViewIncident(d, d.incidents.find(i => i.id === incidentId)) ? d.exposures.filter(e => e.incident_id === incidentId).sort((a, b) => a.code.localeCompare(b.code)) : []));
    },

    /* 사건 쓰기 */
    async reportIncident(payload) {
      const n = normalizeReport(payload);
      if (!n.orgId) throw new BeforeError('validation', '조직을 먼저 골라 주세요.', { reason: 'org_id' });
      need(T.checkReportInput(n.input));
      return outbox.submit(n.clientRequestId, n.orgId, n.params);
    },
    async acknowledge(incidentId, expectedVersion) {
      return write((d, changes) => {
        const inc = d.incidents.find(i => i.id === incidentId);
        need(T.checkAcknowledge(inc ? actorFor(d, inc.org_id) : { uid }, inc, expectedVersion ?? null));
        bumpIncident(d, changes, inc, { status: 'acknowledged', assigned_to: uid, acknowledged_at: inc.acknowledged_at || stamp(d) });
        addEvent(d, changes, inc, 'acknowledged', { from: 'reported', to: 'acknowledged' });
        audit(d, inc.org_id, 'incident.acknowledged', 'incident', inc.id);
        return inc;
      });
    },
    async sendPlan(incidentId, expectedVersion, tasks = [], message = '') {
      return write((d, changes) => {
        const inc = d.incidents.find(i => i.id === incidentId);
        const existing = inc ? tasksOf(d, inc.id).length : 0;
        need(T.checkSendPlan(inc ? actorFor(d, inc.org_id) : { uid }, inc, expectedVersion ?? null, tasks, message ?? '', existing));
        const msg = text(message, 'message', [0, 1000], { multiline: true });
        let base = Math.max(0, ...tasksOf(d, inc.id).map(t => t.sort));
        const summary = [];
        for (const t of tasks) {
          const s = k => (t[k] == null ? '' : String(t[k]));
          const at = stamp(d);
          const row = {
            id: newUuid(), incident_id: inc.id, org_id: inc.org_id,
            rule_id: s('rule_id').trim() || null,
            title: text(s('title'), 'tasks.title', [1, 120], { mask: false }),
            why: text(s('why'), 'tasks.why', [0, 500], { multiline: true, mask: false }),
            how: text(s('how'), 'tasks.how', [0, 1000], { multiline: true, mask: false }),
            where_label: text(s('where_label'), 'tasks.where_label', [0, 80], { mask: false }),
            where_url: s('where_url').trim() || null,
            source_label: text(s('source_label'), 'tasks.source_label', [0, 80], { mask: false }),
            source_url: s('source_url').trim() || null,
            owner_role: t.owner_role, status: 'todo', sort: ++base, note: '', version: 1,
            created_by: uid, created_at: at, updated_at: at,
          };
          d.tasks.push(row);
          changes.push({ table: 'response_tasks', type: 'INSERT', new: clone(row), old: null });
          summary.push({ id: row.id, title: row.title, owner_role: row.owner_role });
        }
        const from = inc.status;
        bumpIncident(d, changes, inc, {
          status: 'action_assigned', assigned_to: inc.assigned_to || uid,
          acknowledged_at: inc.acknowledged_at || stamp(d), plan_sent_at: inc.plan_sent_at || stamp(d),
        });
        addEvent(d, changes, inc, 'plan_sent', { from, to: 'action_assigned', message: msg, tasks: summary });
        audit(d, inc.org_id, 'incident.plan_sent', 'incident', inc.id, { task_count: summary.length });
        return inc;
      });
    },
    async reportTask(taskId, expectedVersion, done, note = null) {
      return write((d, changes) => {
        const { task, inc } = findTaskInc(d, taskId);
        const n = note == null ? { v: null } : tryText(note, 'note', [0, 500], { multiline: true });
        const r = T.checkReportTask(actorFor(d, inc.org_id), inc, task, done, expectedVersion ?? null, tasksOf(d, inc.id));
        orderErrors(r, n.err);
        const oldTask = clone(task);
        Object.assign(task, { status: r.taskStatus, note: n.v ?? task.note, version: task.version + 1, updated_at: stamp(d) });
        changes.push({ table: 'response_tasks', type: 'UPDATE', new: clone(task), old: oldTask });
        const from = inc.status, to = r.status;
        bumpIncident(d, changes, inc, { status: to, employee_reported_at: to === 'employee_reported' && from !== to ? stamp(d) : inc.employee_reported_at });
        addEvent(d, changes, inc, 'task_reported', { task_id: task.id, title: task.title, done, task_status: task.status, note: n.v, from, to });
        audit(d, inc.org_id, 'task.reported', 'task', task.id, { incident_id: inc.id, done, incident_status: to });
        return task;
      });
    },
    async verifyTask(taskId, expectedVersion, result, note = null) {
      return write((d, changes) => {
        const { task, inc } = findTaskInc(d, taskId);
        const n = note == null ? { v: null } : tryText(note, 'note', [0, 500], { multiline: true });
        const r = T.checkVerifyTask(actorFor(d, inc.org_id), inc, task, result, expectedVersion ?? null);
        orderErrors(r, n.err);
        const oldTask = clone(task);
        Object.assign(task, { status: r.taskStatus, note: n.v ?? task.note, version: task.version + 1, updated_at: stamp(d) });
        changes.push({ table: 'response_tasks', type: 'UPDATE', new: clone(task), old: oldTask });
        const from = inc.status;
        bumpIncident(d, changes, inc, { status: r.status });
        addEvent(d, changes, inc, r.event, { task_id: task.id, title: task.title, result, task_status: task.status, note: n.v, from, to: r.status });
        audit(d, inc.org_id, result === 'reopen' ? 'task.reopened' : result === 'not_applicable' ? 'task.not_applicable' : 'task.verified', 'task', task.id, { incident_id: inc.id });
        return task;
      });
    },
    async setExposures(incidentId, expectedVersion, codes, certainty) {
      return write((d, changes) => {
        const inc = d.incidents.find(i => i.id === incidentId);
        const list = (codes || []).map(c => (typeof c === 'string' ? c : c && c.code));
        const current = inc ? d.exposures.filter(e => e.incident_id === inc.id) : [];
        const r = need(T.checkSetExposures(inc ? actorFor(d, inc.org_id) : { uid }, inc, list, certainty, expectedVersion ?? null, current));
        const next = new Map(r.exposures.map(e => [e.code, e.certainty]));
        const at = stamp(d);
        for (const e of current) {
          if (!next.has(e.code)) {
            d.exposures.splice(d.exposures.indexOf(e), 1);
            changes.push({ table: 'incident_exposures', type: 'DELETE', new: null, old: clone(e) });
          } else if (next.get(e.code) !== e.certainty) {
            const old = clone(e);
            Object.assign(e, { certainty: next.get(e.code), set_by: uid, updated_at: at });
            changes.push({ table: 'incident_exposures', type: 'UPDATE', new: clone(e), old });
          }
        }
        for (const [code, c] of next) {
          if (!current.some(e => e.code === code)) {
            const e = { incident_id: inc.id, org_id: inc.org_id, code, certainty: c, set_by: uid, updated_at: at };
            d.exposures.push(e); changes.push({ table: 'incident_exposures', type: 'INSERT', new: clone(e), old: null });
          }
        }
        const sorted = [...new Set(list)].sort();
        bumpIncident(d, changes, inc, {});
        addEvent(d, changes, inc, 'exposure_updated', { certainty, codes: sorted, exposures: exposureList(d, inc.id) });
        audit(d, inc.org_id, 'incident.exposures_set', 'incident', inc.id, { certainty, codes: sorted });
        return inc;
      });
    },
    async addNote(incidentId, body) {
      return write((d, changes) => {
        const inc = d.incidents.find(i => i.id === incidentId);
        if (!canViewIncident(d, inc)) throw new BeforeError('forbidden');
        const v = text(body, 'body', [1, 500], { multiline: true });
        const ev = addEvent(d, changes, inc, 'note', { body: v });
        audit(d, inc.org_id, 'incident.note_added', 'incident', inc.id, { event_id: ev.id, length: v.length });
        return ev;
      });
    },
    async closeIncident(incidentId, expectedVersion, summary = null) {
      return write((d, changes) => {
        const inc = d.incidents.find(i => i.id === incidentId);
        const actor = inc ? actorFor(d, inc.org_id) : { uid };
        if (!inc || !T.isAdmin(actor)) throw new BeforeError('forbidden');
        if (expectedVersion == null) throw vErr('expected_version');
        const sum = text(summary, 'summary', [0, 1000], { multiline: true });
        need(T.checkCloseIncident(actor, inc, tasksOf(d, inc.id), expectedVersion, sum));
        const from = inc.status;
        bumpIncident(d, changes, inc, { status: 'verified', verified_at: stamp(d) });
        addEvent(d, changes, inc, 'verified', { from, to: 'verified', summary: sum });
        audit(d, inc.org_id, 'incident.closed', 'incident', inc.id, { from });
        return inc;
      });
    },

    /* 실시간 · outbox */
    subscribe(orgId, handlers = {}) {
      const s = { orgId, handlers };
      subs.add(s); emitStatus();
      return () => { subs.delete(s); };
    },
    outbox: {
      list: () => outbox.list(),
      retry: () => outbox.retry(),
      discard: id => outbox.discard(id),
      onChange: cb => outbox.onChange(cb),
    },

    /* Mock 전용 도구(시연·테스트) */
    mock: {
      /** 이 브라우저의 Mock 데이터 전부 지우기 */
      reset() { try { st.removeItem(MOCK_DB_KEY); } catch { /* 무시 */ } },
      dump: () => clone(load()),
      uidFromName,
    },
    destroy() { outbox.stop(); statusListeners.clear(); subs.clear(); try { bus && bus.close && bus.close(); } catch { /* 무시 */ } },
  };
  return api;
}
