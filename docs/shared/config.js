// =====================================================================
// BEFORE 공용 설정
//  - Supabase 주소와 publishable 키(브라우저에 공개되는 키)만 둔다. 데이터는 RLS + RPC가 지킨다.
//  - service_role / secret 키는 절대 여기에(또는 프런트엔드 어디에도) 넣지 않는다. (규칙 0.3)
//  - 백엔드 선택: ?backend=mock|supabase  >  localStorage 'before:backend'  >  'supabase'
// =====================================================================

export const CONFIG = Object.freeze({
  supabaseUrl: 'https://nmfxgbdyqivvatbisadm.supabase.co',
  supabasePublishableKey: 'sb_publishable_-t0Sg1O7i2Qlkg3e-YVc1Q_wL3ZSR7J',
  // 실시간 채널이 이 시간 안에 SUBSCRIBED가 안 되면 'connecting'으로 두고 다시 시도
  realtimeTimeoutMs: 10000,
  // outbox 재시도 간격(지수 증가, 최대값)
  retryBaseMs: 2000,
  retryMaxMs: 60000,
});

export const BACKEND_KEY = 'before:backend';
export const BACKEND_MODES = ['supabase', 'mock'];

const safeStorage = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/**
 * 현재 백엔드 모드. 주소의 ?backend= 가 가장 우선, 그다음 localStorage 플래그.
 * @param {{search?:string, storage?:Storage}} [opts] 테스트용 주입
 * @returns {'supabase'|'mock'}
 */
export function backendMode({ search, storage } = {}) {
  let q = null;
  try {
    const s = search ?? (globalThis.location ? globalThis.location.search : '');
    q = new URLSearchParams(s || '').get('backend');
  } catch { /* 무시 */ }
  if (BACKEND_MODES.includes(q)) return q;
  const st = storage ?? safeStorage();
  try {
    const v = st && st.getItem(BACKEND_KEY);
    if (BACKEND_MODES.includes(v)) return v;
  } catch { /* 무시 */ }
  return 'supabase';
}

/** localStorage 플래그 설정(null이면 지움). 주소의 ?backend= 가 있으면 그게 여전히 우선. */
export function setBackendMode(mode, { storage } = {}) {
  const st = storage ?? safeStorage();
  if (!st) return;
  try {
    if (mode == null) st.removeItem(BACKEND_KEY);
    else if (BACKEND_MODES.includes(mode)) st.setItem(BACKEND_KEY, mode);
  } catch { /* 저장 불가(사생활 모드 등) */ }
}

/** Mock 모드 문구(규칙: 서버 연결이 아님을 숨기지 않는다) */
export const MOCK_NOTICE = '백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만';
