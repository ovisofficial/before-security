// =====================================================================
// 보고(report) 전용 outbox — Supabase·Mock 백엔드가 함께 쓴다 (ARCHITECTURE §6)
//  - localStorage에 보관(새로고침·앱 재시작에도 남음). 같은 client_request_id로만 다시 보낸다(서버 멱등).
//  - 서버가 행을 돌려주기 전에는 절대 "전송 완료"로 바꾸지 않는다(규칙 0.7). 성공하면 목록에서 지운다.
//  - 자동 재시도: 'online' 이벤트, 실시간 재연결(notifyReconnect), 지수 백오프 타이머. 수동: retry().
//  - 다시 보내도 성공할 수 없는 오류(권한·입력 등)는 state:'failed'로 남겨 사람이 고르게 한다(버리기/재시도).
//  - 항목: { client_request_id, org_id, params, created_at, attempts, state:'pending'|'failed', last_error, next_at }
//    ('sending'은 메모리에만 둔다: 탭이 닫혀도 'sending'으로 굳지 않게)
// =====================================================================
import { BeforeError, isRetriable, toBeforeError } from './errors.js';
import { maskSensitive, maskDeep } from './mask.js';

/* ------------------------------------------------------------------ */
/* 보고 입력 정리(두 백엔드 공통)                                          */
/* ------------------------------------------------------------------ */
/** UUID v4 (crypto.randomUUID가 없으면 getRandomValues로) */
export function newUuid() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && c.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const x = [...b].map(v => v.toString(16).padStart(2, '0')).join('');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const utf8Len = s => new TextEncoder().encode(s).length;
/**
 * JSON 객체를 바이트 한도 안으로: 가장 긴 문자열부터 줄이고 `truncated: true`를 남긴다.
 * (긴 문자 원문을 붙여 넣어도 보고가 영구 실패하지 않게. 서버 한도: request 4096B, analysis 8192B)
 */
export function fitJson(obj, maxBytes) {
  let o = obj && typeof obj === 'object' && !Array.isArray(obj) ? JSON.parse(JSON.stringify(obj)) : {};
  for (let guard = 0; guard < 60 && utf8Len(JSON.stringify(o)) > maxBytes; guard++) {
    let best = null;
    (function walk(v, parent, key) {
      if (typeof v === 'string') { if (!best || v.length > best.v.length) best = { v, parent, key }; }
      else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], v, k);
    })(o, null, null);
    if (!best || best.v.length <= 8) { o = { truncated: true }; break; }
    best.parent[best.key] = `${best.v.slice(0, Math.floor(best.v.length * 0.7))}…`;
    o.truncated = true;
  }
  return o;
}

/**
 * reportIncident 입력(snake/camel 모두 허용)을 RPC 매개변수로.
 * 자유 텍스트는 보내기 전에 가린다(규칙 0.2, 서버도 한 번 더 가림).
 * @returns {{clientRequestId, orgId, input, params}}
 */
export function normalizeReport(payload = {}) {
  const p = payload || {};
  const crid = p.client_request_id || p.clientRequestId || newUuid();
  const orgId = p.org_id || p.orgId || null;
  const codes = [...new Set((p.exposures || []).map(e => (typeof e === 'string' ? e : e && e.code)).filter(Boolean))];
  const input = {
    client_request_id: crid, org_id: orgId,
    kind: p.kind, intent: p.intent, level: p.level,
    title: maskSensitive(String(p.title ?? '').trim()).slice(0, 120),
    summary: maskSensitive(String(p.summary ?? '').trim()).slice(0, 2000),
    request: fitJson(maskDeep(p.request ?? {}), 4096),
    analysis: fitJson(maskDeep(p.analysis ?? {}), 8192),
    exposures: codes,
  };
  const params = {
    p_org_id: orgId, p_client_request_id: crid, p_kind: input.kind, p_title: input.title, p_summary: input.summary,
    p_intent: input.intent, p_level: input.level, p_request: input.request, p_analysis: input.analysis, p_exposures: codes,
  };
  return { clientRequestId: crid, orgId, input, params };
}

/**
 * @param {object} o
 * @param {string} o.key                      localStorage 키
 * @param {(item)=>Promise<any>} o.send       서버로 보내기(성공하면 서버 행)
 * @param {Storage} [o.storage]
 * @param {()=>boolean} [o.isOnline]
 * @param {number} [o.baseMs] [o.maxMs]
 * @param {(fn,ms)=>any} [o.setTimer] [o.clearTimer]  테스트용
 * @param {(incident, item)=>void} [o.onSent]  보낸 뒤 알림
 */
export function createOutbox({ key, send, storage, isOnline = () => true, baseMs = 2000, maxMs = 60000,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = t => clearTimeout(t), onSent = null, now = () => Date.now() }) {
  const st = storage || memoryStorage();
  const listeners = new Set();
  const sending = new Set();     // 지금 보내는 중인 client_request_id(메모리)
  let timer = null;
  let flushing = null;

  const read = () => {
    try { const v = JSON.parse(st.getItem(key) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.client_request_id) : []; }
    catch { return []; }
  };
  const write = list => { try { st.setItem(key, JSON.stringify(list)); } catch { /* 저장 공간 부족 등 */ } };
  const view = () => read().map(x => ({ ...x, state: sending.has(x.client_request_id) ? 'sending' : x.state }));
  const emit = () => { const v = view(); for (const cb of [...listeners]) { try { cb(v); } catch (e) { console.error('[outbox] listener', e); } } };
  const update = (id, patch) => {
    const list = read(); const i = list.findIndex(x => x.client_request_id === id);
    if (i < 0) return null;
    if (patch === null) list.splice(i, 1); else list[i] = { ...list[i], ...patch };
    write(list); return patch === null ? null : list[i];
  };
  const backoff = attempts => Math.min(maxMs, baseMs * 2 ** Math.max(0, attempts - 1)) * (0.8 + Math.random() * 0.4);

  function schedule() {
    if (timer) { clearTimer(timer); timer = null; }
    const due = read().filter(x => x.state === 'pending');
    if (!due.length) return;
    const wait = Math.max(250, Math.min(...due.map(x => (x.next_at || 0) - now())));
    timer = setTimer(() => { timer = null; flush(); }, wait);
  }

  /** 한 항목 보내기. 결과: {ok:true, incident} | {ok:false, error, permanent} */
  async function attempt(item) {
    const id = item.client_request_id;
    if (sending.has(id)) return { ok: false, error: new BeforeError('network'), busy: true };
    sending.add(id); emit();
    try {
      if (!isOnline()) throw new BeforeError('network');
      const incident = await send(item);
      if (!incident || !incident.id) throw new BeforeError('server', '서버 응답을 확인하지 못했어요.');
      sending.delete(id);
      update(id, null);           // 서버 확인 뒤에만 목록에서 지움
      emit();
      if (onSent) { try { onSent(incident, item); } catch (e) { console.error(e); } }
      return { ok: true, incident };
    } catch (e) {
      sending.delete(id);
      const err = toBeforeError(e, { online: isOnline() });
      const attempts = (item.attempts || 0) + 1;
      const permanent = !isRetriable(err);
      update(id, { attempts, last_error: { code: err.code, message: err.message, reason: err.reason || null },
        state: permanent ? 'failed' : 'pending', next_at: permanent ? null : now() + backoff(attempts) });
      emit();
      return { ok: false, error: err, permanent };
    }
  }

  /**
   * 대기 중인 항목을 순서대로 보낸다(동시에 한 번만).
   *  force: 실패(failed) 항목까지 / now: 백오프 대기(next_at) 무시(온라인 복귀·재연결 때)
   */
  function flush({ force = false, now: immediate = force } = {}) {
    if (flushing) return flushing;
    const run = async () => {
      if (!isOnline()) return;
      for (const item of read()) {
        if (item.state === 'failed' && !force) continue;
        if (!immediate && item.next_at && item.next_at > now()) continue;
        const r = await attempt(item);
        if (!r.ok && !r.permanent && !r.busy) break;   // 네트워크가 안 되면 나머지도 기다림
      }
    };
    // 주의: finally를 run() 밖에서 이어 붙여야 flushing 대입 뒤에 정리된다(동기 완료 시 고착 방지)
    flushing = run().finally(() => { flushing = null; schedule(); });
    return flushing;
  }

  return {
    key,
    /** 보고 1건: 바로 보내 보고, 안 되면 보관. 결과 {state:'sent', incident} | {state:'pending', ...} */
    async submit(clientRequestId, orgId, params) {
      if (!read().some(x => x.client_request_id === clientRequestId)) {
        const list = read();
        list.push({ client_request_id: clientRequestId, org_id: orgId, params, created_at: new Date(now()).toISOString(),
          attempts: 0, state: 'pending', last_error: null, next_at: null });
        write(list); emit();
      }
      const item = read().find(x => x.client_request_id === clientRequestId);
      const r = await attempt(item);
      if (r.ok) return { state: 'sent', pending: false, queued: false, incident: r.incident };
      if (r.permanent && !item.attempts) {
        // 처음 보낸 것이 권한·입력 오류면 보관하지 않고 바로 알린다(사용자가 고칠 수 있게)
        update(clientRequestId, null); emit();
        throw r.error;
      }
      schedule();
      return { state: 'pending', pending: true, queued: true, client_request_id: clientRequestId, clientRequestId, error: r.error ? r.error.toJSON() : null };
    },
    list: view,
    /** 수동 재시도: 실패 항목 포함 모두 지금 */
    retry() {
      const list = read().map(x => ({ ...x, state: 'pending', next_at: null }));
      write(list); emit();
      return flush({ force: true });
    },
    flush,
    /** 실시간 재연결·온라인 복귀 때: 백오프를 기다리지 않고 바로(실패 항목은 제외) */
    notifyReconnect() { return flush({ force: false, now: true }); },
    discard(clientRequestId) { update(clientRequestId, null); emit(); schedule(); },
    onChange(cb) { listeners.add(cb); return () => listeners.delete(cb); },
    pendingCount: () => read().length,
    /** 다른 탭이 outbox를 바꿨을 때(storage 이벤트) */
    refresh: emit,
    stop() { if (timer) clearTimer(timer); timer = null; listeners.clear(); },
    _schedule: schedule,
  };
}

/** localStorage가 없을 때(Node 테스트 등) 쓰는 메모리 저장소 */
export function memoryStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); },
    clear: () => m.clear(),
    key: i => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
