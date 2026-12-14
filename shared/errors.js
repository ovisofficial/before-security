// =====================================================================
// 데이터 계층 오류 표준화 (ARCHITECTURE §6)
//  {code:'auth'|'forbidden'|'conflict'|'rate'|'validation'|'network'|'not_ready'|'server', message(한국어), reason}
//  - Supabase(PostgREST) 오류, fetch 실패, transitions.js 거절을 모두 같은 모양으로 바꾼다.
//  - reason: 더 구체적인 원인(예: 'stale_version', 'invalid_transition', 'invalid_code', 'title').
// =====================================================================

export const ERROR_CODES = ['auth', 'forbidden', 'conflict', 'rate', 'validation', 'network', 'not_ready', 'server'];

export const ERROR_MESSAGES = {
  auth: '로그인하지 못했어요. 잠시 후 다시 시도해 주세요.',
  forbidden: '이 작업을 할 권한이 없어요.',
  conflict: '다른 곳에서 먼저 바뀌었어요. 최신 내용으로 다시 불러올게요.',
  rate: '짧은 시간에 너무 많이 시도했어요. 잠시 후 다시 시도해 주세요.',
  validation: '입력값을 확인해 주세요.',
  network: '네트워크에 연결할 수 없어요. 연결되면 다시 시도해 주세요.',
  not_ready: '서버 준비 중이에요. 백업 시연 모드로 계속할 수 있어요.',
  server: '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.',
};
const REASON_MESSAGES = {
  invalid_transition: '지금 상태에서는 할 수 없는 작업이에요. 최신 내용을 확인해 주세요.',
  invalid_code: '초대 코드가 맞지 않아요. 다시 확인해 주세요.',
  join_rate: '초대 코드를 여러 번 틀려서 잠시 막혔어요. 1시간 뒤에 다시 시도해 주세요.',
  report_rate: '한 시간에 보낼 수 있는 보고 수(20건)를 넘었어요. 잠시 후 다시 시도해 주세요.',
  org_rate: '하루에 만들 수 있는 조직 수(5개)를 넘었어요.',
  last_admin: '마지막 보안 담당자는 내보낼 수 없어요.',
  anonymous_disabled: '익명 로그인이 꺼져 있어요. Supabase 설정에서 Anonymous sign-ins를 켜야 해요.',
};

export class BeforeError extends Error {
  /**
   * @param {string} code ERROR_CODES 중 하나
   * @param {string} [message] 한국어 안내(없으면 기본 문구)
   * @param {{reason?:string, detail?:string, cause?:any}} [extra]
   */
  constructor(code, message, { reason = null, detail = null, cause } = {}) {
    super(message || REASON_MESSAGES[reason] || ERROR_MESSAGES[code] || ERROR_MESSAGES.server);
    this.name = 'BeforeError';
    this.code = ERROR_CODES.includes(code) ? code : 'server';
    this.reason = reason;
    this.detail = detail;
    if (cause !== undefined) this.cause = cause;
  }
  toJSON() { return { code: this.code, message: this.message, reason: this.reason, detail: this.detail }; }
}

const NET_RE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|econnrefused|enotfound|etimedout|timeout|the internet connection appears to be offline/i;

/**
 * 어떤 오류든 BeforeError로. opts.online === false면 네트워크 오류로 본다.
 * @param {any} e  PostgrestError {message, code, details, hint} | Error | BeforeError
 * @param {{online?:boolean, status?:number}} [opts]
 */
export function toBeforeError(e, { online, status } = {}) {
  if (e instanceof BeforeError) return e;
  const msg = String((e && (e.message || e.error_description || e.msg)) || e || '');
  const code = String((e && e.code) || '');
  const details = String((e && (e.details || e.hint)) || '');
  const st = Number(status || (e && (e.status || e.statusCode)) || 0);
  const all = `${code} ${msg} ${details}`;

  if (online === false || (e instanceof TypeError && NET_RE.test(msg)) || NET_RE.test(msg)) {
    return new BeforeError('network', null, { cause: e });
  }
  // RPC·테이블이 아직 없음(v3 SQL 미적용)
  if (/^PGRST20[25]$/.test(code) || code === '42883' || code === '42P01' || /could not find the (function|table)|schema cache/i.test(msg) || st === 404) {
    return new BeforeError('not_ready', null, { reason: code || 'missing', cause: e });
  }
  if (/stale_version/.test(all)) return new BeforeError('conflict', null, { reason: 'stale_version', cause: e });
  if (/invalid_transition/.test(all)) {
    const last = /last security_admin/i.test(all);
    return new BeforeError('conflict', null, { reason: last ? 'last_admin' : 'invalid_transition', detail: details || null, cause: e });
  }
  if (/too many attempts|rate limit|over_request_rate_limit/i.test(all) || st === 429) {
    const reason = /invite code/i.test(all) ? 'join_rate' : /incident reports/i.test(all) ? 'report_rate' : /organization limit/i.test(all) ? 'org_rate' : 'rate';
    return new BeforeError('rate', null, { reason, detail: details || null, cause: e });
  }
  if (/anonymous sign-ins are disabled/i.test(all)) return new BeforeError('auth', null, { reason: 'anonymous_disabled', cause: e });
  if (/not authenticated|jwt|invalid claim|session (expired|missing)|refresh token/i.test(all) || code === 'PGRST301' || st === 401) {
    return new BeforeError('auth', null, { cause: e });
  }
  if (/forbidden|permission denied|row-level security/i.test(all) || code === '42501' || st === 403) {
    return new BeforeError('forbidden', null, { detail: details || null, cause: e });
  }
  const m = msg.match(/invalid_input:\s*([\w.]+)/);
  if (m || /^(22P02|22001|22023|23502|23514|22007)$/.test(code)) {
    return new BeforeError('validation', null, { reason: m ? m[1] : code, detail: details || null, cause: e });
  }
  return new BeforeError('server', null, { detail: msg || null, cause: e });
}

/** transitions.js 결과({ok:false, code, detail}) → BeforeError (Mock이 서버처럼 거절할 때) */
export function fromCheck(r) {
  switch (r.code) {
    case 'auth': return new BeforeError('auth');
    case 'forbidden': return new BeforeError('forbidden', null, { detail: r.detail });
    case 'stale_version': return new BeforeError('conflict', null, { reason: 'stale_version' });
    case 'invalid_transition': return new BeforeError('conflict', null, { reason: /last security_admin/.test(r.detail || '') ? 'last_admin' : 'invalid_transition', detail: r.detail });
    case 'invalid_input': return new BeforeError('validation', null, { reason: String(r.detail || '').split(':')[0] || null, detail: r.detail });
    default: return new BeforeError('server', null, { detail: r.detail });
  }
}

/** 다시 보내면 성공할 수 있는 오류인가(outbox 재시도 판단) */
export const isRetriable = err => ['network', 'not_ready', 'server', 'auth', 'rate'].includes(err && err.code);
