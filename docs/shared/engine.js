// =====================================================================
// BEFORE 규칙 엔진 (ARCHITECTURE §5.1 PREVENT · §5.3 RESPOND)
//  - 순수 함수, 외부 전송 없음, 외부 AI 호출 없음. 브라우저·Node 모두 동작.
//  - 결과는 "판정"이 아니라 사람이 읽는 근거와 함께 주는 설명이다.
//    위험 신호를 못 찾아도 "찾지 못했다"고만 말하고, 무엇이 괜찮다고 보증하지 않는다(규칙 0.5).
//  - 출처는 shared/sources.js(검증일 포함)에서만 가져온다. 파일이 없거나 검증되지 않은
//    출처는 링크 없이 "공식 안내 확인 필요"로 표시한다.
//  - 일부 규칙은 레거시 프로토타입에서 이식했다: ported from legacy/before-prototype
//    (회원가입 동의·전체 동의 묶음, 가짜 닫기 버튼, MFA 피로, 음성 읽기 문장)
//  - 메시지 신호 규칙은 한번더 v1 app/risk.js에서 이식했다.
// =====================================================================
import { maskSensitive, maskDeep, detectSensitive, SENSITIVE_LABELS, MASK } from './mask.js';

export { maskSensitive, maskDeep, detectSensitive, SENSITIVE_LABELS, MASK };

export const ENGINE_VERSION = 'before-rules-1';

/* ------------------------------------------------------------------ */
/* 출처 (shared/sources.js) — 없어도 엔진은 동작                          */
/* ------------------------------------------------------------------ */
let SOURCES = {};
try {
  // import { SOURCES } from './sources.js' 와 같지만, 파일이 아직 없어도 엔진이 멈추지 않게 동적으로 읽는다.
  const mod = await import('./sources.js');
  SOURCES = normalizeSources(mod.SOURCES ?? mod.default);
} catch (e) {
  if (typeof console !== 'undefined') console.warn('[BEFORE engine] shared/sources.js를 읽지 못해 출처를 "공식 안내 확인 필요"로 표시합니다.', e && e.message);
}

function normalizeSources(src) {
  if (!src) return {};
  if (Array.isArray(src)) return Object.fromEntries(src.filter(s => s && s.id).map(s => [s.id, s]));
  return { ...src };
}
/** 테스트·임시 스텁용: 출처 목록을 바꿔 끼운다. 반환값은 이전 목록. */
export function useSources(src) { const prev = SOURCES; SOURCES = normalizeSources(src); return prev; }
/** 현재 쓰는 출처 목록(읽기 전용 사본) */
export function getSources() { return { ...SOURCES }; }

// 출처 파일에 항목이 없을 때 보여 줄 기관 이름(연락처·링크는 넣지 않음: 검증된 것만 노출)
const SOURCE_FALLBACK_LABEL = {
  police_112: '경찰(긴급 신고)',
  fss_1332: '금융감독원 상담',
  kisa_118: '한국인터넷진흥원 상담',
  boho: '보호나라(한국인터넷진흥원)',
  privacy_report: '개인정보 침해 신고',
  ecrm: '경찰청 사이버범죄 신고',
  msafer: '명의도용 방지 서비스',
  pd_fss: '개인정보 노출자 사고 예방',
  payinfo: '계좌정보 통합관리',
  kidc: '털린 내 정보 찾기',
  counterscam: '전기통신금융사기 통합 대응',
  gov24_id_lost: '정부24 신분증 분실 신고',
  nonface_block: '비대면 계좌 개설 차단',
  credit_block: '명의도용 차단(신용조회)',
  pipc: '개인정보보호위원회',
  pipc_breach_report: '개인정보 유출 신고(처리자용)',
  krcert_incident_report: '침해사고 신고(기업·기관)',
  eprivacy_clean: 'e프라이버시 클린서비스',
  openbanking_block: '오픈뱅킹 안심차단',
  rrn_change: '주민등록번호 변경 신청',
  card_lost: '카드 분실·도난 신고',
};
const isHttps = u => typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u);
function isVerified(s) {
  if (!s) return false;
  const v = s.verified;
  if (v === true) return true;
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}/.test(v);
  if (v && typeof v === 'object') return Boolean(v.date || v.at || v.on);
  return false;
}
function verifiedDate(s) {
  const v = s && s.verified;
  if (typeof v === 'string') return v.slice(0, 10);
  if (v && typeof v === 'object') return String(v.date || v.at || v.on || '').slice(0, 10);
  return String((s && (s.checked_at || s.verified_at)) || '').slice(0, 10);
}
const CHECK_NEEDED = '공식 안내 확인 필요';
/**
 * 출처 id → 화면·과제에 넣을 정보. 검증되지 않았거나 없으면 링크·전화 없이 "공식 안내 확인 필요".
 * @returns {{id, verified, label, where_label, where_url, source_label, source_url, phone}}
 */
export function sourceRef(id) {
  const s = SOURCES[id];
  const label = (s && s.label) || SOURCE_FALLBACK_LABEL[id] || '공식 기관';
  if (!isVerified(s)) {
    return { id, verified: false, label, where_label: `${label} · ${CHECK_NEEDED}`, where_url: null, source_label: CHECK_NEEDED, source_url: null, phone: null };
  }
  const url = isHttps(s.url) ? s.url : null;
  const phone = s.phone ? String(s.phone) : null;
  const date = verifiedDate(s);
  return {
    id, verified: true, label,
    where_label: phone ? `${label} · 전화 ${phone}` : label,
    where_url: url,
    // 서버 제한(80자) 안에서 확인일이 잘리지 않도록 기관 이름 쪽을 줄인다
    source_label: (() => { const tail = date ? ` (확인 ${date})` : ''; const org = String(s.org || label); const room = 80 - tail.length; return (org.length > room ? org.slice(0, room - 1) + '…' : org) + tail; })(),
    source_url: url,
    phone,
  };
}

/* ------------------------------------------------------------------ */
/* 메타데이터 (화면 라벨)                                                 */
/* ------------------------------------------------------------------ */
export const KINDS = {
  login_approval: { label: '로그인 승인 요청', desc: '“본인이 맞나요?” 같은 로그인 승인 알림', icon: 'shield' },
  mfa_code: { label: '인증번호 요구', desc: '전화·문자·메신저로 인증번호나 비밀번호를 알려 달라는 요청', icon: 'phone' },
  app_permission: { label: '앱 권한 요청', desc: '앱이 문자 읽기·접근성 같은 권한을 달라고 함', icon: 'desktop' },
  consent: { label: '개인정보 제공 동의', desc: '회원가입·이벤트의 동의 화면', icon: 'note' },
  message: { label: '의심 메시지', desc: '링크·서두름·송금 요구가 있는 문자·메일·메신저', icon: 'link' },
  other: { label: '기타', desc: '위에 없는 요청(광고 속 닫기 버튼 등)', icon: 'help-circle' },
};
export const KIND_ORDER = ['login_approval', 'mfa_code', 'app_permission', 'consent', 'message', 'other'];

export const INTENTS = {
  initiated: { label: '내가 직접 하던 중' },
  not_initiated: { label: '하지 않았어요' },
  unsure: { label: '모르겠어요' },
};
export const INTENT_ORDER = ['initiated', 'not_initiated', 'unsure'];
// 유형별로 더 알아듣기 쉬운 선택지 문구
const INTENT_WORDING = {
  login_approval: ['직접 로그인하던 중이에요', '로그인하지 않았어요', '모르겠어요'],
  mfa_code: ['제가 먼저 요청한 연락이에요', '갑자기 온 연락이에요', '모르겠어요'],
  app_permission: ['제가 직접 찾아 설치한 앱이에요', '설치한 기억이 없거나, 누가 설치하라고 했어요', '모르겠어요'],
  consent: ['제가 가입하던 중이에요', '가입하려던 게 아니에요', '모르겠어요'],
  message: ['기다리던 연락이에요', '모르는 곳에서 온 연락이에요', '모르겠어요'],
  other: ['제가 직접 하던 일이에요', '하려던 일이 아니에요', '모르겠어요'],
};
/** 검토 3단계 "지금 하려던 일은?" 선택지 */
export function intentOptions(kind) {
  const w = INTENT_WORDING[kind] || INTENT_WORDING.other;
  return INTENT_ORDER.map((value, i) => ({ value, label: w[i] }));
}

export const EXPOSURES = [
  { code: 'name_phone', label: '이름·전화번호', desc: '이름이나 휴대폰 번호를 알려 줬거나 입력함', sort: 1 },
  { code: 'email', label: '이메일', desc: '이메일 주소를 알려 줬거나 입력함', sort: 2 },
  { code: 'password', label: '계정 비밀번호', desc: '비밀번호를 입력했거나 알려 줬을 수 있음', sort: 3 },
  { code: 'id_card', label: '신분증 정보', desc: '신분증 사진이나 주민등록번호를 보냈거나 입력함', sort: 4 },
  { code: 'financial', label: '금융정보(계좌·카드)', desc: '계좌·카드 번호나 결제 정보를 입력함', sort: 5 },
  { code: 'account_id', label: '기타 계정 식별 정보', desc: '아이디·회원번호 같은 계정 정보', sort: 6 },
];
export const EXPOSURE_BY_CODE = Object.fromEntries(EXPOSURES.map(e => [e.code, e]));
export const EXPOSURE_CODES = EXPOSURES.map(e => e.code);

// 판정 수준. 색 톤은 디자인 시스템: 불일치/주의=caution(삼각형), 확인된 위험(critical)은 아껴 쓴다.
export const LEVELS = {
  mismatch: { label: '의도와 다름', tone: 'caution', icon: 'alert-triangle', rank: 3 },
  caution: { label: '주의 필요', tone: 'caution', icon: 'alert-triangle', rank: 2 },
  unknown: { label: '정보가 더 필요해요', tone: 'unknown', icon: 'help-circle', rank: 1 },
  consistent: { label: '의도와 같아 보임 · 계속 확인', tone: 'neutral', icon: 'dot', rank: 0 },
};
export const CERTAINTY = {
  suspected: { label: '의심', tone: 'unknown', icon: 'help-circle' },
  confirmed: { label: '확인됨', tone: 'critical', icon: 'alert-circle' },
  potential: { label: '가능성', tone: 'unknown', icon: 'help-circle' },
};
export const PRIORITY = {
  1: { label: '지금 바로' },
  2: { label: '오늘 안에' },
  3: { label: '확인되면 · 여유 있을 때' },
};
/** 직원 과제 옆에 보여 줄 문구(앱 체크가 외부 조치를 대신하지 않음) */
export const EMPLOYEE_DONE_HINT = "직접 하신 뒤 '했어요'를 눌러 주세요.";

// 잠재 피해 — 언제나 "가능성"(certainty:'potential')으로만 표시
export const HARMS = {
  account_takeover: '계정 탈취',
  internal_data_access: '업무 정보 접근',
  unauthorized_payment: '무단 결제·이체',
  financial_loss: '금전 피해',
  identity_theft: '명의 도용(계좌 개설·휴대폰 개통)',
  device_control: '기기 원격 조종',
  code_interception: '인증번호 가로채기',
  malware_install: '악성 앱 설치',
  screen_overlay: '가짜 화면 덮어쓰기',
  contact_leak: '연락처 유출·지인 사칭',
  location_tracking: '위치 추적',
  third_party_sharing: '다른 회사로 정보 제공',
  marketing_contact: '광고 연락 증가',
  targeted_phishing: '나를 아는 척하는 사칭 연락',
  phishing_email: '피싱 메일 표적',
  account_targeted: '비밀번호 대입·재설정 시도 표적',
  credential_phishing: '가짜 페이지에 정보 입력 유도',
  unwanted_navigation: '원치 않는 사이트로 이동',
};
const harm = id => ({ id, label: HARMS[id], certainty: 'potential', text: `${HARMS[id]} 가능성` });
/** 노출 유형별 잠재 피해 (관계망·계획에서 사용) */
export const EXPOSURE_HARMS = {
  name_phone: ['targeted_phishing'],
  email: ['phishing_email'],
  password: ['account_takeover', 'internal_data_access'],
  id_card: ['identity_theft'],
  financial: ['unauthorized_payment', 'financial_loss'],
  account_id: ['account_targeted'],
};
export const harmsForExposure = code => (EXPOSURE_HARMS[code] || []).map(harm);

// 신호 라벨 (signals[].id)
export const SIGNALS = {
  intent_mismatch: '직접 하지 않은 요청',
  intent_unsure: '내가 한 요청인지 확실하지 않음',
  mfa_fatigue: '같은 승인 요청이 반복됨(승인 피로 유도 수법)',
  repeated_request: '같은 요청이 한 번 더 옴',
  unusual_time: '평소와 다른 시간대',
  location_unfamiliar: '익숙하지 않은 위치',
  location_unknown: '위치를 알 수 없음',
  device_unfamiliar: '처음 보는 기기',
  location_mismatch: '지금 있는 곳과 다른 위치',
  device_mismatch: '지금 쓰는 기기와 다름',
  number_mismatch: '화면의 번호가 맞지 않음',
  no_number_match: '번호 확인 없이 누르기만 하는 승인',
  asks_code: '인증번호를 알려 달라고 함',
  asks_password: '비밀번호를 알려 달라고 함',
  asks_remote_app: '원격 제어 앱 설치를 요구함',
  asks_transfer: '송금을 요구함',
  legit_never_asks: '정상 기관은 인증번호·비밀번호를 묻지 않음',
  permission_unrelated: '앱이 하는 일과 관련 없는 강한 권한',
  permission_takeover: '기기를 조종할 수 있는 권한',
  permission_moderate: '앱이 하는 일과 관련이 확실하지 않은 권한',
  permission_purpose_unknown: '앱이 하는 일을 모름',
  prechecked_optional: '선택 항목이 미리 체크됨',
  bundled_all_agree: '‘전체 동의’에 선택 항목이 섞여 있음',
  optional_present: '선택 동의 항목이 있음',
  third_party: '제3자(다른 회사)에 정보 제공',
  third_party_required: '필수 항목에 제3자 제공이 들어 있음',
  marketing: '광고·마케팅 수신',
  consent_unexpected: '가입하려던 게 아닌데 동의를 요구함',
  login_prompt_unexpected: '로그인하려던 게 아닌데 로그인 승인을 요구함',
  link: '링크·단축 URL',
  urgent: '서두르게 함',
  imperson: '기관·택배·지인 사칭 가능성',
  install: '앱 설치 요구',
  money: '송금·인증번호·개인정보 요구',
  lure: '클릭 유도 문구(당첨·무료·설치)',
  fake_close: '광고 속 닫기(X) 버튼',
  sensitive_masked: '붙여 넣은 글의 개인정보 형태를 가림',
};
const sig = (id, evidence, basis = 'observed', label) => ({ id, label: label || SIGNALS[id] || id, evidence: maskSensitive(evidence || ''), basis });

/* ------------------------------------------------------------------ */
/* 문구 규칙                                                            */
/* ------------------------------------------------------------------ */
// 한번더 v1 app/risk.js의 메시지 신호(링크·서두름·사칭·설치 요구·송금/인증번호 요구)를 이식
const MESSAGE_RULES = [
  { id: 'link', re: /\b(?:https?:\/\/|www\.)\S+|\b(?:bit\.ly|me2\.kr|han\.gl|vo\.la|t\.ly|tinyurl\.com|url\.kr|buly\.kr|c11\.kr)\/\S*/i },
  { id: 'urgent', re: /오늘\s?(?:까지|중)|즉시|긴급|지금\s?바로|당일|마감|정지\s?예정|미납|연체|24시간/ },
  { id: 'imperson', re: /검찰|경찰청?|금융감독원|금감원|국세청|건강보험|법원|택배|배송|우체국|카드사|은행|엄마|아빠|딸|아들|보안팀|고객센터/ },
  { id: 'install', re: /\.apk|앱\s?(?:을\s?)?설치|설치\s?(?:해|하)|원격|팀뷰어|보안\s?앱/i },
  { id: 'money', re: /송금|입금|이체|계좌|인증\s?번호|비밀\s?번호|OTP|문화상품권|기프트\s?카드|상품권|주민(?:등록)?\s?번호|카드\s?번호|폰\s?(?:이|이가)?\s?고장/i },
];
// ported from legacy/before-prototype: 동의·로그인·광고/닫기·클릭 유도 정규식(R)
const P = {
  all: /(전체\s*동의|모두\s*동의|전체동의|약관\s*전체|agree\s*(to\s*)?all|accept\s*all)/i,
  req: /(\[?\(?\s*필수\s*\)?\]?|required)/i,
  opt: /(\[?\(?\s*선택\s*\)?\]?|optional)/i,
  mkt: /(마케팅|광고|홍보|이벤트|혜택|프로모션|marketing|newsletter|SMS|푸시)/i,
  third: /(제\s*3\s*자|제삼자|third[\s-]*part|외부\s*제공|제휴사|파트너)/i,
  consent: /(동의|agree|consent|약관)/i,
  login: /(로그인\s*(승인|요청|시도)|새로운?\s*기기|새\s*기기|인증\s*요청|본인이\s*맞|승인\s*하시|sign[\s-]*in\s*(request|attempt)|new\s*device|2단계)/i,
  secret: /(비밀\s*번호|인증\s*번호|OTP|보안\s*코드|password|verification\s*code)/i,
  // 한 줄에 X만 있는 OCR 결과 + 사람이 말로 적은 'X 버튼', '[X]'
  close: /(^\s*[xX×✕✖╳]\s*$|(?:^|[^A-Za-z])[xX×✕✖╳]\s*(?:버튼|표시|모양|아이콘)|\[\s*[xX×✕✖╳]\s*\]|닫기|close|skip|건너뛰기)/im,
  ad: /(\bAD\b|광고|sponsored|스폰서|advertisement)/i,
  lure: /(당첨|축하합니다|무료|쿠폰|감염|바이러스|지금\s*(바로)?\s*(클릭|설치|다운)|설치하|다운로드|install|download|winner|virus)/i,
};
const snippet = (text, re) => {
  const m = String(text).match(re);
  if (!m) return '';
  const i = m.index ?? 0;
  const from = Math.max(0, i - 8), to = Math.min(text.length, i + m[0].length + 8);
  return (from > 0 ? '…' : '') + text.slice(from, to).replace(/\s+/g, ' ').trim() + (to < text.length ? '…' : '');
};

/** 붙여 넣은 문구에서 메시지 신호 찾기(한번더 risk.js 이식) */
export function scanMessage(text) {
  const t = String(text || '');
  return MESSAGE_RULES.filter(r => r.re.test(t)).map(r => sig(r.id, snippet(t, r.re)));
}

/* ------------------------------------------------------------------ */
/* 앱 권한 규칙                                                         */
/* ------------------------------------------------------------------ */
export const PERMISSIONS = {
  accessibility: { label: '접근성', strong: true, takeover: true, can: '화면 내용을 읽고 대신 누를 수 있어요', harm: 'device_control' },
  device_admin: { label: '기기 관리자', strong: true, takeover: true, can: '앱을 지우기 어렵게 하고 기기 설정을 바꿀 수 있어요', harm: 'device_control' },
  read_sms: { label: '문자 읽기', strong: true, takeover: false, can: '문자로 오는 인증번호를 읽어 갈 수 있어요', harm: 'code_interception' },
  install_unknown: { label: '출처를 알 수 없는 앱 설치', strong: true, takeover: true, can: '다른 앱을 몰래 설치할 수 있어요', harm: 'malware_install' },
  overlay: { label: '다른 앱 위에 표시', strong: true, takeover: false, can: '진짜 화면 위에 가짜 화면을 덮을 수 있어요', harm: 'screen_overlay' },
  contacts: { label: '연락처', strong: false, can: '연락처를 가져가 지인 사칭에 쓸 수 있어요', harm: 'contact_leak' },
  camera: { label: '카메라', strong: false, can: '사진·영상을 찍을 수 있어요', harm: null },
  location: { label: '위치', strong: false, can: '내가 있는 곳을 알 수 있어요', harm: 'location_tracking' },
};
// 앱이 하는 일(한 줄) → 그 일에 필요할 수 있는 권한
const PURPOSE_NEEDS = [
  { re: /카메라|사진|촬영|스캔|QR|영상|화상|손전등|플래시/, perms: ['camera'] },
  { re: /지도|내비|길\s?찾|배달|택시|날씨|위치|운동|러닝/, perms: ['location'] },
  { re: /메신저|채팅|연락처|전화|통화|SNS|명함/, perms: ['contacts'] },
  { re: /문자|메시지|SMS/, perms: ['read_sms', 'contacts'] },
  { re: /화면\s?낭독|접근성|보조\s?기술|시각\s?장애|읽어\s?주/, perms: ['accessibility'] },
  { re: /채팅\s?헤드|화면\s?녹화|블루\s?라이트|필터/, perms: ['overlay'] },
  { re: /기기\s?관리|분실|MDM|회사\s?보안|업무용\s?관리/, perms: ['device_admin'] },
  { re: /앱\s?마켓|앱\s?스토어|파일\s?관리|다운로드\s?관리/, perms: ['install_unknown'] },
];
function permissionsNeeded(purpose) {
  const need = new Set();
  for (const p of PURPOSE_NEEDS) if (p.re.test(purpose || '')) p.perms.forEach(x => need.add(x));
  return need;
}

/* ------------------------------------------------------------------ */
/* 동의 항목 해석 (ported from legacy/before-prototype analyze())        */
/* ------------------------------------------------------------------ */
function consentFromText(text) {
  const items = []; let allAgree = false;
  for (const raw of String(text || '').split(/\n+/)) {
    const l = raw.trim(); if (!l) continue;
    if (P.all.test(l)) { allAgree = true; continue; }
    if (!(P.consent.test(l) || P.mkt.test(l) || P.third.test(l))) continue;
    const optional = P.opt.test(l), required = !optional && P.req.test(l);
    if (!optional && !required) continue;
    items.push({ label: l, required, thirdParty: P.third.test(l), marketing: P.mkt.test(l), preChecked: null });
  }
  return { items, allAgree };
}

/* ------------------------------------------------------------------ */
/* 시간·위치·기기 해석                                                    */
/* ------------------------------------------------------------------ */
function hourOf(time) {
  if (!time) return null;
  const s = String(time);
  let m = s.match(/(\d{1,2})\s*[:시]\s*(\d{2})?/);
  if (m) {
    let hh = +m[1];
    if (/오후|PM/i.test(s) && hh < 12) hh += 12;
    if (/(오전|AM)/i.test(s) && hh === 12) hh = 0;
    if (/새벽/.test(s) && hh === 12) hh = 0;
    return hh >= 0 && hh < 24 ? hh : null;
  }
  const d = new Date(s);
  return isNaN(d) ? null : d.getHours();
}
const UNKNOWN_RE = /알\s*수\s*없|unknown|미확인|확인\s*불가/i;
const FOREIGN_RE = /해외|국외|abroad|overseas|foreign/i;
const NEW_DEVICE_RE = /새\s*기기|새로운\s*기기|처음\s*보는|new\s*device|unknown\s*device|모르는\s*기기/i;

/* ------------------------------------------------------------------ */
/* PREVENT — analyzeRequest                                            */
/* ------------------------------------------------------------------ */
const UNCERTAINTY = {
  login_approval: 'BEFORE는 요청이 실제로 어디서 왔는지 볼 수 없어요. 알림의 위치·기기는 서비스가 추정한 값이라 틀릴 수 있어요.',
  mfa_code: '통화·메시지 상대가 누구인지 BEFORE가 확인할 수는 없어요. 다만 인증번호를 묻는 것 자체가 알려진 수법이에요.',
  app_permission: '앱이 권한으로 실제로 무엇을 하는지는 알 수 없어요. 앱이 하는 일과 권한이 맞는지만 비교했어요.',
  consent: '약관 원문 전체와 정보가 실제로 어디로 가는지는 화면만으로 알 수 없어요.',
  message: '알려진 수법의 단어만 찾아본 결과예요. 신호가 없다고 해서 믿을 수 있는 연락이라는 뜻은 아니에요.',
  other: '입력한 문구만으로 찾아본 결과예요. 화면의 버튼이 실제로 무엇을 하는지는 알 수 없어요.',
  none: '어떤 요청인지와 내가 하려던 일을 알아야 비교할 수 있어요.',
};
const ACTIONS = {
  pause: { code: 'pause', label: '아직 누르지 말고 잠시 멈추기' },
  deny_and_report: { code: 'deny_and_report', label: '승인하지 말고 거부한 뒤, 보안팀에 알리기' },
  deny_and_retry: { code: 'deny_and_retry', label: '승인하지 마세요. 직접 로그인할 때 다시 요청할 수 있어요.' },
  verify_then_decide: { code: 'verify_then_decide', label: '위치·기기·번호를 확인하고, 하나라도 다르면 거부하기' },
  confirm_details: { code: 'confirm_details', label: '화면의 위치·기기·번호가 내 것과 같은지 확인한 뒤 진행하기' },
  refuse_and_hang_up: { code: 'refuse_and_hang_up', label: '알려주지 말고 대화를 끊기' },
  deny_permission: { code: 'deny_permission', label: '권한을 허용하지 말고, 앱을 지우는 것을 검토하기' },
  deny_unneeded: { code: 'deny_unneeded', label: '필요 없는 권한은 거부하고 쓰기' },
  required_only: { code: 'required_only', label: '필수 항목만 선택하기' },
  leave_consent: { code: 'leave_consent', label: '동의하지 말고 화면을 닫기' },
  review_required: { code: 'review_required', label: '필수 항목의 수집 정보와 보관 기간을 훑어본 뒤 진행하기' },
  do_not_respond: { code: 'do_not_respond', label: '링크를 누르거나 답하지 말고, 보안팀에 알리기' },
  verify_official: { code: 'verify_official', label: '링크 대신 공식 앱·대표번호로 직접 확인하기' },
  check_official: { code: 'check_official', label: '진행하더라도 링크 대신 공식 앱에서 확인하기' },
  close_tab: { code: 'close_tab', label: '광고 속 버튼 대신 탭 닫기·뒤로 가기로 직접 닫기' },
};

function result(kind, intent, level, { meaning, question, action, signals = [], harms = [], uncertainty, extra } = {}) {
  const uniqSignals = []; const seen = new Set();
  for (const s of signals) if (s && !seen.has(s.id)) { seen.add(s.id); uniqSignals.push(s); }
  const uniqHarms = []; const hs = new Set();
  for (const x of harms) if (x && !hs.has(x.id)) { hs.add(x.id); uniqHarms.push(x); }
  return {
    engine_version: ENGINE_VERSION,
    kind: KINDS[kind] ? kind : null,
    intent: INTENTS[intent] ? intent : null,
    level,
    meaning,
    question,
    action: { ...action },
    signals: uniqSignals,
    uncertainty: uncertainty || UNCERTAINTY[kind] || UNCERTAINTY.other,
    harms: uniqHarms,
    ...(extra || {}),
  };
}

/**
 * 요청을 의도와 비교해 의미·질문 하나·권장 행동 하나·근거를 돌려준다.
 * @param {{kind:string, intent:string, request?:object}} input
 */
export function analyzeRequest({ kind, intent, request } = {}) {
  const req = maskDeep(request && typeof request === 'object' ? request : {});
  const rawText = typeof request?.text === 'string' ? request.text : '';
  const masked = rawText ? detectSensitive(rawText) : [];
  const text = req.text ? String(req.text) : '';
  const privacy = masked.length ? { privacy: { masked_types: masked } } : null;

  if (!KINDS[kind]) {
    return result(null, intent, 'unknown', {
      meaning: '어떤 요청인지 알아야 의미를 설명할 수 있어요.',
      question: '어떤 요청을 받았나요?',
      action: ACTIONS.pause,
      uncertainty: UNCERTAINTY.none,
      extra: privacy,
    });
  }
  const fn = { login_approval: analyzeLogin, mfa_code: analyzeMfa, app_permission: analyzePermission, consent: analyzeConsent, message: analyzeText, other: analyzeText }[kind];
  const r = fn(kind, INTENTS[intent] ? intent : null, req, text);
  if (privacy) Object.assign(r, privacy);
  return r;
}

// 의도를 모를 때(정보 부족) 공통 응답
function needIntent(kind, signals) {
  return result(kind, null, 'unknown', {
    meaning: `${KINDS[kind].label}을(를) 받았어요. 내가 하려던 일과 같은지에 따라 의미가 달라져요.`,
    question: '지금 이 요청과 관련된 일을 직접 하던 중이었나요?',
    action: ACTIONS.pause,
    signals,
  });
}

// 로그인 승인 요청 — MFA 피로(반복 요청) 규칙은 ported from legacy/before-prototype
function analyzeLogin(kind, intent, req) {
  const service = (req.service || '').trim() || '이 서비스';
  const signals = [];
  const n = Number(req.repeatCount) || 0;
  if (n >= 3) signals.push(sig('mfa_fatigue', `최근 10분 동안 ${n}번 요청`));
  else if (n === 2) signals.push(sig('repeated_request', '최근 10분 동안 2번 요청'));
  const hh = hourOf(req.time);
  if (hh != null && hh >= 0 && hh < 6) signals.push(sig('unusual_time', `요청 시각 ${req.time}`, 'inferred'));
  // 위치·기기: 사용자가 직접 비교한 답(locationMatch/deviceMatch)이 있으면 그것을, 없으면 표시 문구로 추정
  const locMismatch = req.locationMatch === 'different';
  const devMismatch = req.deviceMatch === 'different';
  if (locMismatch) signals.push(sig('location_mismatch', `표시 위치: ${req.location || '알 수 없음'}`));
  else if (req.location && FOREIGN_RE.test(req.location)) signals.push(sig('location_unfamiliar', `표시 위치: ${req.location}`, 'inferred'));
  else if (req.location && UNKNOWN_RE.test(req.location)) signals.push(sig('location_unknown', `표시 위치: ${req.location}`));
  if (devMismatch) signals.push(sig('device_mismatch', `표시 기기: ${req.device || '알 수 없음'}`));
  else if (req.device && (NEW_DEVICE_RE.test(req.device) || UNKNOWN_RE.test(req.device))) signals.push(sig('device_unfamiliar', `표시 기기: ${req.device}`, 'inferred'));
  if (req.numberMatch === 'shown_mismatch') signals.push(sig('number_mismatch', '화면의 숫자와 로그인 화면의 숫자가 다름'));
  if (req.numberMatch === 'none') signals.push(sig('no_number_match', '번호 확인 없이 승인 버튼만 있음', 'inferred'));

  if (!intent) return needIntent(kind, signals);

  if (intent === 'not_initiated') {
    return result(kind, intent, 'mismatch', {
      meaning: `누군가 당신의 비밀번호로 ${service}에 로그인하려는 중일 수 있어요.`,
      question: '최근 이 비밀번호를 다른 사이트나 링크에 입력한 적이 있나요?',
      action: ACTIONS.deny_and_report,
      signals: [sig('intent_mismatch', '로그인하지 않았다고 답함'), ...signals],
      harms: [harm('account_takeover'), harm('internal_data_access')],
    });
  }
  if (intent === 'unsure') {
    return result(kind, intent, 'caution', {
      meaning: `직접 로그인하던 게 확실하지 않다면, 이 승인은 다른 사람의 ${service} 로그인 시도일 수 있어요.`,
      question: `몇 분 안에 직접 ${service}에 로그인하려고 한 적이 있나요?`,
      action: ACTIONS.deny_and_retry,
      signals: [sig('intent_unsure', '직접 했는지 모르겠다고 답함'), ...signals],
      harms: [harm('account_takeover')],
    });
  }
  // initiated: 위치·기기 불일치, 번호 불일치, 반복(피로) 신호가 있으면 caution
  const strong = signals.filter(s => ['location_mismatch', 'device_mismatch', 'location_unknown', 'location_unfamiliar', 'device_unfamiliar', 'number_mismatch', 'mfa_fatigue'].includes(s.id));
  if (strong.length) {
    return result(kind, intent, 'caution', {
      meaning: `직접 로그인하던 중이지만, 승인 화면의 ${strong.map(s => s.label).join(', ')} 신호가 지금 상황과 다를 수 있어요.`,
      question: '화면에 보이는 위치와 기기가 지금 쓰는 것과 같나요?',
      action: ACTIONS.verify_then_decide,
      signals,
      harms: [harm('account_takeover')],
    });
  }
  return result(kind, intent, 'consistent', {
    meaning: '직접 시작한 로그인과 이 승인 요청이 같은 흐름으로 보여요. 확인한 신호가 적어서 생긴 결과예요.',
    question: '화면에 보이는 위치와 기기가 지금 쓰는 것과 같나요?',
    action: ACTIONS.confirm_details,
    signals,
  });
}

// 인증번호·비밀번호·원격앱·송금 요구 — 누군가 알려 달라고 하면 항상 mismatch
function analyzeMfa(kind, intent, req, text) {
  let asked = ['code', 'password', 'remote_app', 'transfer'].includes(req.askedFor) ? req.askedFor : null;
  if (!asked && text) {
    if (/원격|팀뷰어|\.apk|앱\s?(?:을\s?)?설치/i.test(text)) asked = 'remote_app';
    else if (/비밀\s?번호|password|패스워드/i.test(text)) asked = 'password';
    else if (/인증\s?번호|OTP|보안\s?코드|verification\s*code/i.test(text)) asked = 'code';
    else if (/송금|이체|입금|상품권/.test(text)) asked = 'transfer';
  }
  const textSignals = text ? scanMessage(text).filter(s => s.id !== 'money') : [];
  if (!asked) {
    return result(kind, intent, 'unknown', {
      meaning: '상대가 무엇을 원하는지 알아야 의미를 설명할 수 있어요.',
      question: '상대가 무엇을 알려 달라고(해 달라고) 했나요? 인증번호, 비밀번호, 앱 설치, 송금 중에서 골라 주세요.',
      action: ACTIONS.pause,
      signals: textSignals,
    });
  }
  const M = {
    code: ['asks_code', '상대가 인증번호를 받아 가면 당신 대신 로그인하거나 결제를 승인할 수 있어요.', ['account_takeover', 'unauthorized_payment']],
    password: ['asks_password', '비밀번호를 알려주면 상대가 당신 계정에 바로 들어갈 수 있어요.', ['account_takeover', 'internal_data_access']],
    remote_app: ['asks_remote_app', '원격 제어 앱을 설치하면 상대가 휴대폰·PC 화면을 보고 조작할 수 있어요.', ['device_control', 'financial_loss']],
    transfer: ['asks_transfer', '송금을 요구하는 연락이에요. 보낸 돈은 되찾기 어려울 수 있어요.', ['financial_loss']],
  }[asked];
  const signals = [sig(M[0], text ? snippet(text, P.secret) || '상대의 요청' : '상대의 요청'), sig('legit_never_asks', '알려진 사기 수법', 'inferred'), ...textSignals];
  if (intent === 'not_initiated') signals.unshift(sig('intent_mismatch', '먼저 요청하지 않은 연락'));
  return result(kind, intent, 'mismatch', {
    meaning: M[1],
    question: '상대가 누구라고 밝혔나요? 그곳의 공식 번호로 직접 다시 걸어 확인할 수 있나요?',
    action: ACTIONS.refuse_and_hang_up,
    signals,
    harms: M[2].map(harm),
  });
}

function analyzePermission(kind, intent, req) {
  const perms = [...new Set((Array.isArray(req.permissions) ? req.permissions : []).filter(p => PERMISSIONS[p]))];
  const purpose = (req.appPurpose || '').trim();
  if (!perms.length) {
    return result(kind, intent, 'unknown', {
      meaning: '앱이 어떤 권한을 달라는지 알아야 의미를 설명할 수 있어요.',
      question: '앱이 어떤 권한을 달라고 했나요?',
      action: ACTIONS.pause,
    });
  }
  const need = permissionsNeeded(purpose);
  const unrelatedStrong = perms.filter(p => PERMISSIONS[p].strong && !need.has(p));
  const unrelatedModerate = perms.filter(p => !PERMISSIONS[p].strong && !need.has(p));
  const signals = [];
  const labelOf = list => list.map(p => PERMISSIONS[p].label).join(', ');
  if (!purpose) signals.push(sig('permission_purpose_unknown', '앱이 하는 일을 입력하지 않음'));
  for (const p of unrelatedStrong) {
    signals.push(sig(PERMISSIONS[p].takeover ? 'permission_takeover' : 'permission_unrelated', `${PERMISSIONS[p].label}: ${PERMISSIONS[p].can}`, purpose ? 'observed' : 'inferred', purpose ? `${PERMISSIONS[p].label} 권한 — ${purpose} 앱과 관련 없음` : `${PERMISSIONS[p].label} 권한(강한 권한)`));
  }
  for (const p of unrelatedModerate) signals.push(sig('permission_moderate', PERMISSIONS[p].can, 'inferred', `${PERMISSIONS[p].label} 권한 — 필요한지 확실하지 않음`));
  const harms = [...unrelatedStrong, ...unrelatedModerate].map(p => PERMISSIONS[p].harm).filter(Boolean).map(harm);
  if (!intent) return needIntent(kind, signals);
  // 어떤 조합이면 mismatch인가:
  //  - 하는 일이 알려졌는데 기기를 조종·코드를 가로챌 수 있는 강한 권한(접근성·기기관리자·앱설치·문자읽기)이 무관함
  //  - 무관한 강한 권한이 2개 이상
  //  - 내가 설치하지 않았거나(누가 시킴) 모르는 앱이 강한 권한을 요구
  const severe = unrelatedStrong.filter(p => p !== 'overlay');
  let level;
  if (purpose && (severe.length >= 1 || unrelatedStrong.length >= 2)) level = 'mismatch';
  else if (intent === 'not_initiated' && unrelatedStrong.length) level = 'mismatch';
  else if (unrelatedStrong.length || unrelatedModerate.length || intent !== 'initiated') level = 'caution';
  else level = 'consistent';
  if (intent === 'not_initiated') signals.unshift(sig('intent_mismatch', '직접 설치하지 않았거나 누가 설치하라고 함'));
  const app = purpose ? `${purpose} 앱` : '이 앱';
  const top = unrelatedStrong[0] || unrelatedModerate[0];
  if (level === 'mismatch') {
    return result(kind, intent, level, {
      meaning: `${app}에는 ${labelOf(unrelatedStrong)} 권한이 필요하지 않아요. 이 권한이면 ${PERMISSIONS[unrelatedStrong[0]].can}.`,
      question: '이 앱을 공식 앱 마켓에서 직접 찾아 설치했나요?',
      action: ACTIONS.deny_permission,
      signals, harms,
    });
  }
  if (level === 'caution') {
    return result(kind, intent, level, {
      meaning: top
        ? `${app}이(가) 하는 일과 ${PERMISSIONS[top].label} 권한의 관계가 분명하지 않아요. 이 권한이면 ${PERMISSIONS[top].can}.`
        : `${app}을(를) 직접 설치했는지 확실하지 않아요. 앱이 달라는 권한을 하나씩 확인해 보세요.`,
      question: purpose ? `${app}이(가) 이 권한 없이도 하려는 일을 할 수 있을까요?` : '이 앱은 무슨 일을 하는 앱인가요?',
      action: ACTIONS.deny_unneeded,
      signals, harms,
    });
  }
  return result(kind, intent, 'consistent', {
    meaning: `${app}이(가) 하는 일과 요청한 권한이 맞아 보여요. 권한 이름만 비교한 결과예요.`,
    question: '이 앱을 공식 앱 마켓에서 직접 찾아 설치했나요?',
    action: ACTIONS.deny_unneeded,
    signals,
  });
}

// 개인정보 제공 동의 — ported from legacy/before-prototype (전체 동의 묶음, 선택 항목, 제3자·마케팅)
function analyzeConsent(kind, intent, req, text) {
  let items = Array.isArray(req.consentItems) ? req.consentItems.filter(i => i && typeof i === 'object') : [];
  let allAgree = req.allAgree === true || items.some(i => P.all.test(String(i.label || '')));
  items = items.filter(i => !P.all.test(String(i.label || '')));
  if (!items.length && text) { const parsed = consentFromText(text); items = parsed.items; allAgree = allAgree || parsed.allAgree; }
  else if (text && P.all.test(text)) allAgree = true;
  if (!items.length && !allAgree) {
    return result(kind, intent, 'unknown', {
      meaning: '동의 항목을 알아야 무엇에 동의하게 되는지 설명할 수 있어요.',
      question: '동의 화면에 어떤 항목들이 있나요? ([필수]/[선택] 표시도 함께 알려 주세요)',
      action: ACTIONS.pause,
    });
  }
  const optional = items.filter(i => !i.required);
  const pre = optional.filter(i => i.preChecked === true);
  const third = items.filter(i => i.thirdParty);
  const thirdReq = third.filter(i => i.required);
  const mkt = items.filter(i => i.marketing);
  const signals = [];
  if (pre.length) signals.push(sig('prechecked_optional', pre.map(i => i.label).join(' / ')));
  if (allAgree && (optional.length || !items.length)) signals.push(sig('bundled_all_agree', '‘전체 동의’ 버튼이 선택 항목까지 함께 체크함'));
  if (thirdReq.length) signals.push(sig('third_party_required', thirdReq.map(i => i.label).join(' / '), 'inferred'));
  if (third.length - thirdReq.length > 0) signals.push(sig('third_party', third.filter(i => !i.required).map(i => i.label).join(' / ')));
  if (mkt.length) signals.push(sig('marketing', mkt.map(i => i.label).join(' / ')));
  if (optional.length && !pre.length && !(allAgree) && optional.some(i => i.preChecked == null)) signals.push(sig('optional_present', `선택 항목 ${optional.length}개`));
  const harms = [third.length && harm('third_party_sharing'), mkt.length && harm('marketing_contact')].filter(Boolean);
  if (!intent) return needIntent(kind, signals);
  const parts = [...new Set([...third.map(() => '다른 회사로 정보 제공'), ...mkt.map(() => '광고·마케팅 수신')])];
  if (intent === 'not_initiated') {
    return result(kind, intent, 'mismatch', {
      meaning: '가입하려던 게 아닌데 화면은 개인정보 수집·제공 동의를 받으려 해요.',
      question: '이 동의 화면은 어떤 버튼을 누른 뒤에 나타났나요?',
      action: ACTIONS.leave_consent,
      signals: [sig('consent_unexpected', '가입하려던 게 아니라고 답함'), ...signals],
      harms,
    });
  }
  const flagged = pre.length || (allAgree && optional.length) || third.length || mkt.length || signals.some(s => s.id === 'optional_present') || intent === 'unsure';
  if (flagged) {
    const lead = allAgree ? '‘전체 동의’를 누르면' : pre.length ? '미리 체크된 선택 항목 때문에' : '선택 항목에 체크하면';
    return result(kind, intent, 'caution', {
      meaning: parts.length
        ? `${lead} 가입에 꼭 필요하지 않은 ${parts.join(', ')}에도 함께 동의하게 돼요. 가입에 필요한 건 [필수] 항목뿐이에요.`
        : `${lead} 가입에 꼭 필요하지 않은 선택 항목에도 함께 동의하게 될 수 있어요. 가입에 필요한 건 [필수] 항목뿐이에요.`,
      question: third.length ? '이 서비스가 내 정보를 다른 회사에 넘겨도 괜찮은가요?' : '선택 항목을 빼고도 가입할 수 있는지 화면에서 확인했나요?',
      action: ACTIONS.required_only,
      signals, harms,
    });
  }
  return result(kind, intent, 'consistent', {
    meaning: '확인한 항목은 회원가입에 필요한 [필수] 동의뿐이에요. 약관 원문까지 본 결과는 아니에요.',
    question: '필수 항목이 어떤 정보를 얼마나 오래 보관하는지 확인했나요?',
    action: ACTIONS.review_required,
    signals,
  });
}

// 의심 메시지·기타 — 한번더 risk.js 신호 + 프로토타입의 가짜 닫기·클릭 유도·로그인/동의 문구 규칙
function analyzeText(kind, intent, req, text) {
  if (!text.trim()) {
    return result(kind, intent, 'unknown', {
      meaning: '받은 문구를 알아야 알려진 수법의 신호를 찾아볼 수 있어요.',
      question: kind === 'message'
        ? '받은 메시지 문구를 붙여 넣어 줄 수 있나요? (이름·번호 같은 개인정보는 지워 주세요)'
        : '무엇을 해 달라고 하나요? 한 문장으로 적어 주세요. (개인정보는 빼고)',
      action: ACTIONS.pause,
    });
  }
  const signals = scanMessage(text);
  // ported from legacy/before-prototype: 광고 속 닫기(X) 버튼 + 클릭 유도 문구
  const isAd = P.ad.test(text), hasClose = P.close.test(text), lure = P.lure.test(text);
  if (isAd && hasClose) signals.push(sig('fake_close', '광고 안에 닫기(X)처럼 보이는 버튼', 'inferred'));
  if (lure) signals.push(sig('lure', snippet(text, P.lure)));
  if (P.login.test(text) && intent !== 'initiated') signals.push(sig('login_prompt_unexpected', snippet(text, P.login), 'inferred'));
  if (kind === 'other') {
    const c = consentFromText(text);
    if (c.allAgree && c.items.some(i => !i.required)) signals.push(sig('bundled_all_agree', '‘전체 동의’에 선택 항목이 섞여 있음'));
  }
  const ids = new Set(signals.map(s => s.id));
  const high = ids.has('money') || ids.has('install');
  const harms = [
    ids.has('link') && harm('credential_phishing'),
    ids.has('install') && harm('malware_install'),
    ids.has('money') && harm('financial_loss'),
    ids.has('fake_close') && harm('unwanted_navigation'),
    ids.has('login_prompt_unexpected') && harm('account_takeover'),
  ].filter(Boolean);
  if (!intent) return needIntent(kind, signals);
  if (intent === 'not_initiated' && signals.length) signals.unshift(sig('intent_mismatch', '기다리던 연락·화면이 아님'));
  const risky = signals.filter(s => s.id !== 'intent_mismatch');
  let level;
  if ((intent !== 'initiated' && (high || ids.has('link') || ids.has('login_prompt_unexpected')) && risky.length >= 2) || risky.length >= 3) level = 'mismatch';
  else if (risky.length >= 1) level = 'caution';
  else level = intent === 'initiated' ? 'consistent' : 'unknown';

  const labels = risky.slice(0, 3).map(s => s.label).join(', ');
  if (ids.has('fake_close') && level !== 'consistent' && level !== 'unknown') {
    return result(kind, intent, level, {
      meaning: `광고 안의 X나 닫기 버튼은 진짜 닫기가 아닐 수 있어요${lure ? '. 클릭을 유도하는 문구도 함께 있어요' : ''}.`,
      question: '광고 안의 버튼을 이미 눌렀나요?',
      action: ACTIONS.close_tab,
      signals, harms,
    });
  }
  if (level === 'mismatch') {
    return result(kind, intent, level, {
      meaning: `기다리던 연락이 아닌데 ${labels} 같은 알려진 사기 수법의 신호가 함께 보여요.`,
      question: '이미 링크를 눌렀거나, 무언가를 입력·설치했나요?',
      action: ACTIONS.do_not_respond,
      signals, harms,
    });
  }
  if (level === 'caution') {
    return result(kind, intent, level, {
      meaning: `${labels} 신호가 보여요. 이런 신호는 사기 연락에서 자주 쓰여요.`,
      question: '보낸 곳을 링크가 아닌 공식 앱이나 대표번호로 직접 확인할 수 있나요?',
      action: ACTIONS.verify_official,
      signals, harms,
    });
  }
  if (level === 'consistent') {
    return result(kind, intent, level, {
      meaning: '기다리던 연락이고, 알려진 수법의 신호는 찾지 못했어요. 신호를 못 찾았다는 뜻일 뿐이에요.',
      question: '보낸 곳의 이름과 번호가 평소에 받던 것과 같나요?',
      action: ACTIONS.check_official,
      signals,
    });
  }
  return result(kind, intent, 'unknown', {
    meaning: '알려진 수법의 신호는 찾지 못했지만, 기다리던 연락이 아니라서 판단하기 어려워요.',
    question: '보낸 곳을 링크가 아닌 공식 앱이나 대표번호로 직접 확인할 수 있나요?',
    action: ACTIONS.verify_official,
    signals,
  });
}

/** 음성으로 읽을 문장 — ported from legacy/before-prototype (lastSpeech) */
export function speechText(r) {
  if (!r) return '';
  return [LEVELS[r.level]?.label, r.meaning, r.question, r.action?.label && `권장 행동. ${r.action.label}`].filter(Boolean).join('. ').replace(/\.\./g, '.');
}

/* ------------------------------------------------------------------ */
/* RESPOND — planFor                                                   */
/* ------------------------------------------------------------------ */
// 과제 규칙 목록. 문구는 행동 중심, 외부 조치를 앱이 대신한 것처럼 쓰지 않는다.
// mitigates: 관계망에서 이 과제가 막으려는 잠재 피해(HARMS id)
const E = 'employee', A = 'security_admin';
export const TASK_RULES = {
  // ---- 로그인 승인
  login_deny: { owner: E, p: 1, mitigates: ['account_takeover'], title: '로그인 승인 요청 거부하기', why: '승인하면 다른 사람이 로그인을 마칠 수 있어요.', how: '알림에서 ‘거부’ 또는 ‘내가 아님’을 누르세요. 이미 승인했다면 메모에 그 사실과 시각을 남겨 주세요.', where: '받은 승인 알림' },
  change_password: { owner: E, p: 1, mitigates: ['account_takeover', 'internal_data_access'], title: '{service} 비밀번호 바꾸기', titleNoService: '알려졌을 수 있는 계정 비밀번호 바꾸기', why: '승인 요청이 왔다는 건 비밀번호가 이미 알려졌을 수 있다는 뜻이에요.', how: '알림·메시지의 링크 말고, 공식 앱이나 직접 입력한 주소로 들어가 바꾸세요. 다른 곳과 겹치지 않는 비밀번호로 바꾸세요.', where: '해당 서비스의 공식 앱·사이트(직접 접속)' },
  review_logins: { owner: E, p: 2, mitigates: ['account_takeover'], title: '로그인 기록·연결된 기기 확인하기', why: '이미 로그인된 기기가 있으면 거기서 내보내야 해요.', how: '서비스의 보안 설정에서 최근 로그인 기록을 보고, 모르는 기기·위치가 있으면 로그아웃시키세요. 본 내용을 메모로 남겨 주세요.', where: '해당 서비스의 보안 설정' },
  pw_reuse: { owner: E, p: 2, mitigates: ['account_takeover'], title: '같은 비밀번호를 쓰는 다른 계정도 바꾸기', why: '알려진 비밀번호를 다른 사이트에 차례로 넣어 보는 공격이 흔해요.', how: '같거나 비슷한 비밀번호를 쓰는 계정을 떠올려 보고, 메일·금융·업무 계정부터 서로 다른 비밀번호로 바꾸세요.', where: '각 서비스의 공식 앱·사이트' },
  enable_mfa: { owner: E, p: 2, mitigates: ['account_takeover'], title: '2단계 인증 켜기(번호 확인 방식 권장)', why: '비밀번호가 알려져도 2단계 인증이 한 번 더 막아 줄 수 있어요.', how: '계정 보안 설정에서 2단계 인증을 켜세요. 고를 수 있다면 화면의 숫자를 맞춰 넣는 방식이 반복 요청에 덜 속아요.', where: '해당 서비스의 보안 설정' },
  // ---- 인증번호·원격앱·송금 요구
  hang_up_verify: { owner: E, p: 1, mitigates: ['account_takeover', 'financial_loss'], title: '대화를 끊고 공식 번호로 다시 확인하기', why: '정상 기관·회사는 전화나 메시지로 인증번호·비밀번호를 묻지 않아요.', how: '지금 대화를 끝내세요. 확인이 필요하면 상대가 알려 준 번호가 아니라 공식 홈페이지나 카드 뒷면의 대표번호로 직접 거세요.', where: '공식 홈페이지·카드 뒷면의 대표번호' },
  report_scam_call: { owner: E, p: 3, mitigates: ['financial_loss'], source: 'counterscam', title: '사칭 연락 신고하기', why: '같은 번호로 다른 사람이 피해를 보는 것을 막는 데 도움이 돼요.', how: '받은 번호와 시각, 상대가 한 말을 정리해 공식 안내에 따라 신고하세요. 내 이름·번호는 적지 않아도 돼요.' },
  remove_remote_app: { owner: E, p: 1, mitigates: ['device_control'], title: '인터넷 끊고 원격 제어 앱 지우기', why: '원격 제어 앱이 남아 있으면 상대가 화면을 보고 조작할 수 있어요.', how: '와이파이·모바일 데이터를 먼저 끄세요. 설정의 앱 목록에서 설치하라고 했던 앱을 지우세요. 업무 기기라면 지우기 전에 보안팀에 먼저 알려 주세요.', where: '기기 설정 → 애플리케이션' },
  device_checkup: { owner: E, p: 2, mitigates: ['device_control', 'malware_install', 'code_interception'], source: 'kisa_118', title: '기기 보안 점검 안내 받기', why: '악성 앱이 남아 있으면 인증번호·사진·연락처가 계속 빠져나갈 수 있어요.', how: '보안팀이나 공식 상담 창구에서 점검 방법을 안내받으세요. 업무 기기는 혼자 초기화하지 마세요(조사 기록이 사라질 수 있어요).' },
  stop_payment: { owner: E, p: 1, mitigates: ['financial_loss'], source: 'police_112', title: '송금했다면 바로 지급정지 요청하기', why: '보낸 돈은 빨리 멈출수록 피해를 줄일 수 있어요.', how: '이미 송금했다면 경찰 신고 전화나 송금한 은행 대표번호로 지급정지를 요청하세요. 송금하지 않았다면 그렇다고 메모에 남겨 주세요.' },
  // ---- 앱 권한
  revoke_permissions: { owner: E, p: 1, mitigates: ['device_control', 'code_interception', 'screen_overlay', 'contact_leak', 'location_tracking', 'malware_install'], title: '허용한 권한 끄기', why: '{perms} 권한이 켜져 있으면 앱이 그 기능을 계속 쓸 수 있어요.', how: '설정 → 애플리케이션 → 해당 앱 → 권한에서 끄세요. 접근성·기기 관리자 권한은 설정의 ‘접근성’, ‘기기 관리자 앱’ 메뉴에서 따로 꺼야 해요.', where: '기기 설정 → 애플리케이션 → 권한' },
  uninstall_app: { owner: E, p: 1, mitigates: ['device_control', 'code_interception', 'malware_install'], title: '앱 지우기', why: '하는 일과 상관없는 권한을 요구하는 앱은 정보를 빼낼 목적일 수 있어요.', how: '권한을 끈 뒤 앱을 지우세요. 기기 관리자 권한이 켜져 있으면 그것부터 꺼야 지울 수 있어요.', where: '기기 설정 → 애플리케이션' },
  check_sms_codes: { owner: E, p: 2, mitigates: ['code_interception', 'unauthorized_payment'], title: '내가 요청하지 않은 인증번호 문자 확인하기', why: '문자 읽기 권한이 있으면 인증번호를 가로채 결제나 가입에 쓸 수 있어요.', how: '최근 받은 인증번호 문자 중 내가 요청하지 않은 것이 있는지 보고, 있다면 그 서비스에 공식 번호로 연락하세요. 휴대폰 소액결제 내역도 함께 확인하세요.', where: '문자함 · 통신사 공식 앱' },
  // ---- 동의
  withdraw_optional_consent: { owner: E, p: 2, mitigates: ['third_party_sharing', 'marketing_contact'], title: '선택 동의 철회하기', why: '가입에 필요 없는 선택 동의(마케팅·제3자 제공)는 나중에도 철회할 수 있어요.', how: '서비스의 설정이나 개인정보 메뉴에서 마케팅 수신과 제3자 제공 동의를 끄세요. 메뉴를 찾기 어려우면 고객센터에 철회를 요청하세요.', where: '해당 서비스의 설정 · 개인정보 메뉴' },
  ask_provision_record: { owner: E, p: 3, mitigates: ['third_party_sharing'], source: 'privacy_report', title: '내 정보를 받은 회사 확인하기', why: '어느 회사에 어떤 정보가 제공됐는지 알 권리가 있어요.', how: '서비스의 개인정보 처리방침에서 ‘제공받는 자’를 확인하고, 필요하면 열람을 요청하세요. 답이 없으면 공식 안내에 따라 상담·신고할 수 있어요.' },
  // ---- 메시지·기타
  dont_click_block: { owner: E, p: 1, mitigates: ['credential_phishing', 'malware_install', 'financial_loss'], title: '링크 누르지 말고 발신 번호 차단하기', why: '링크를 열면 가짜 로그인 화면이나 앱 설치로 이어질 수 있어요.', how: '링크·첨부를 열지 말고 답장하지 마세요. 발신 번호나 주소를 차단하세요. 이미 눌렀다면 메모에 무엇을 했는지 남겨 주세요.', where: '문자·메신저 앱' },
  report_smishing: { owner: E, p: 3, mitigates: ['credential_phishing'], source: 'counterscam', title: '스미싱·피싱 신고하기', why: '같은 수법이 다른 사람에게 퍼지는 것을 막는 데 도움이 돼요.', how: '받은 문구를 캡처해 공식 안내에 따라 신고하세요(내 이름·번호는 가리고). 이미 링크를 눌렀거나 앱을 설치했다면 함께 알려 주세요.' },
  close_tab: { owner: E, p: 1, mitigates: ['unwanted_navigation'], title: '광고 창은 탭 닫기·뒤로 가기로 닫기', why: '광고 안의 X는 진짜 닫기가 아니라 다른 사이트로 가는 링크일 수 있어요.', how: '광고 안의 버튼을 누르지 말고, 브라우저의 탭 닫기나 뒤로 가기를 쓰세요. 이미 눌러서 무언가 내려받았다면 열지 말고 지우세요.', where: '브라우저' },
  // ---- 노출 유형별
  id_nonface_block: { owner: E, p: 2, mitigates: ['identity_theft'], source: 'nonface_block', title: '비대면 계좌 개설 차단 신청하기', why: '신분증 정보로 내 명의 계좌를 몰래 만드는 일을 막는 데 도움이 돼요.', how: '공식 안내에 따라 신청하세요. 나중에 직접 계좌를 열 때를 위해 해제 방법도 함께 확인해 두세요.' },
  id_pd_register: { owner: E, p: 2, mitigates: ['identity_theft'], source: 'pd_fss', title: '개인정보 노출 사실 등록하기', why: '등록하면 금융회사가 내 명의 거래를 더 꼼꼼히 확인하게 돼요.', how: '공식 안내에 따라 본인 확인 후 노출 사실을 등록하세요.' },
  id_msafer: { owner: E, p: 2, mitigates: ['identity_theft'], source: 'msafer', title: '내 명의 휴대폰 가입 현황 확인·신규 개통 제한', why: '내 명의로 몰래 휴대폰이 개통되면 인증번호를 받아 금융 피해로 이어질 수 있어요.', how: '공식 서비스에서 내 명의 가입 현황을 확인하고, 신규 개통 제한을 신청하세요.' },
  id_report_lost: { owner: E, p: 3, mitigates: ['identity_theft'], source: 'gov24_id_lost', title: '신분증 분실 신고·재발급 검토하기', why: '신분증 사진이 넘어갔다면 분실 신고가 다른 사람의 본인 확인 악용을 줄이는 데 도움이 돼요.', how: '신분증 사진을 보냈다면 공식 안내에 따라 분실 신고 후 재발급을 검토하세요. 번호만 알려졌다면 보안팀과 먼저 상의하세요.' },
  id_credit_block: { owner: E, p: 3, mitigates: ['identity_theft', 'financial_loss'], source: 'credit_block', title: '내 명의 신규 대출 막기(여신거래 안심차단)', why: '신분증 정보로 내 명의 대출이 실행되는 일을 막는 데 도움이 돼요.', how: '공식 안내에 따라 신청하세요. 해제 방법도 함께 확인해 두세요.' },
  id_rrn_change: { owner: E, p: 3, mitigates: ['identity_theft'], source: 'rrn_change', title: '주민등록번호 변경 신청 대상인지 검토하기', why: '번호 유출로 피해를 입었거나 입을 우려가 있으면 변경을 신청할 수 있는 제도가 있어요.', how: '주민등록번호가 실제로 노출된 것이 확인됐을 때만 해당돼요. 공식 안내에서 신청 요건을 확인하세요.' },
  fin_call_issuer: { owner: E, p: 1, mitigates: ['unauthorized_payment', 'financial_loss'], title: '카드사·은행에 연락해 정지 또는 재발급하기', why: '카드·계좌 정보가 알려지면 무단 결제나 이체에 쓰일 수 있어요.', how: '카드 뒷면이나 공식 앱의 대표번호로 직접 전화하세요(메시지 속 번호 말고). 최근 결제·이체 내역도 함께 확인하세요.', where: '카드 뒷면 · 은행 공식 앱의 대표번호' },
  fin_payinfo: { owner: E, p: 2, mitigates: ['financial_loss'], source: 'payinfo', title: '내 명의 계좌·자동이체 한 번에 확인하기', why: '모르는 계좌나 자동이체가 생겼는지 빨리 알 수 있어요.', how: '공식 서비스에서 내 명의 계좌와 자동이체 목록을 확인하고, 모르는 것이 있으면 해당 금융회사에 연락하세요. 피해가 의심되면 본인 계좌 출금을 한꺼번에 멈추는 기능도 공식 안내에서 확인하세요.' },
  fin_openbanking_block: { owner: E, p: 3, mitigates: ['unauthorized_payment', 'financial_loss'], source: 'openbanking_block', title: '오픈뱅킹 안심차단 신청 검토하기', why: '내 계좌가 오픈뱅킹에 몰래 등록돼 출금되는 일을 막는 데 도움이 돼요.', how: '공식 안내에 따라 막을 금융회사를 골라 신청하세요.' },
  fin_consult: { owner: E, p: 3, mitigates: ['financial_loss'], source: 'fss_1332', title: '금융 피해 상담 받기', why: '어떤 조치가 더 필요한지 공식 상담 창구에서 안내받을 수 있어요.', how: '피해가 생겼거나 의심되면 공식 안내에 따라 상담하세요.' },
  check_leak: { owner: E, p: 3, mitigates: ['account_takeover', 'account_targeted'], source: 'kidc', title: '내 계정 정보가 유출 목록에 있는지 확인하기', why: '같은 아이디·비밀번호 조합이 이미 돌고 있다면 다른 계정도 바꿔야 해요.', how: '공식 서비스에서 확인하고, 결과가 나오면 해당 비밀번호를 쓰는 곳을 모두 바꾸세요.' },
  site_cleanup: { owner: E, p: 3, mitigates: ['account_targeted'], source: 'eprivacy_clean', title: '내 명의로 가입한 사이트 확인·안 쓰는 계정 정리하기', why: '안 쓰는 계정이 줄면 표적이 될 곳도 줄어요.', how: '공식 서비스에서 본인확인 내역을 조회하고, 안 쓰는 사이트는 탈퇴를 요청하세요.' },
  np_watch: { owner: E, p: 3, mitigates: ['targeted_phishing'], title: '나를 아는 척하는 문자·전화 주의하기', why: '이름과 번호를 아는 상대는 더 그럴듯한 사칭 연락을 할 수 있어요.', how: '앞으로 몇 주는 택배·기관·지인을 사칭한 연락의 링크를 누르지 말고, 공식 번호로 다시 확인하세요.', where: '문자·전화' },
  email_secure: { owner: E, p: 2, mitigates: ['phishing_email', 'account_takeover'], title: '메일 계정 비밀번호·2단계 인증 점검하기', why: '메일이 뚫리면 다른 서비스의 비밀번호 재설정까지 넘어갈 수 있어요.', how: '메일 비밀번호가 다른 곳과 겹치면 바꾸고, 2단계 인증을 켜세요.', where: '메일 서비스의 보안 설정' },
  email_rules: { owner: E, p: 2, mitigates: ['phishing_email'], title: '메일 자동 전달·필터 규칙 확인하기', why: '몰래 만든 전달 규칙으로 메일을 빼 가는 경우가 있어요.', how: '메일 설정의 전달·필터 규칙에 내가 만들지 않은 것이 있으면 지우지 말고 먼저 보안팀에 알려 주세요.', where: '메일 서비스의 설정' },
  acct_watch: { owner: E, p: 3, mitigates: ['account_targeted'], title: '비밀번호 재설정·로그인 알림 주의하기', why: '아이디가 알려지면 비밀번호 대입이나 재설정 시도의 표적이 될 수 있어요.', how: '요청하지 않은 재설정·로그인 알림이 오면 승인하지 말고 보안팀에 알려 주세요. 가능하면 2단계 인증을 켜 두세요.', where: '해당 서비스' },
  // ---- 조직(보안 담당자) 측: 일반 절차, 특정 제품 기능을 가정하지 않음
  org_revoke_sessions: { owner: A, p: 1, mitigates: ['account_takeover', 'internal_data_access'], title: '해당 계정의 세션 강제 종료', why: '이미 로그인에 성공한 세션이 있다면 비밀번호를 바꿔도 남아 있을 수 있어요.', how: '계정·인증 관리 화면에서 해당 사용자의 활성 세션과 토큰을 모두 종료하고 다시 로그인하게 하세요. 종료 시각을 메모로 남기세요.', where: '사내 계정·인증 관리 화면' },
  org_review_signins: { owner: A, p: 1, mitigates: ['account_takeover', 'internal_data_access'], title: '로그인 기록 검토', why: '성공한 로그인이 있었는지, 같은 시각 다른 계정에도 시도가 있었는지 확인해요.', how: '요청 시각 앞뒤의 로그인 성공·실패, 위치, 기기 기록을 보고 결과를 메모로 남기세요.', where: '인증 로그' },
  org_access_scope: { owner: A, p: 2, mitigates: ['internal_data_access'], title: '접근 가능 정보 범위 조사', why: '이 계정·기기로 닿을 수 있는 시스템과 데이터를 알아야 피해 가능성의 범위를 판단할 수 있어요.', how: '해당 계정의 권한, 그룹, 공유 폴더, 연결된 앱을 목록으로 정리하세요. 고객 정보에 닿는지는 따로 표시하세요. 확인 전에는 ‘유출’로 단정하지 마세요.', where: '권한 관리 화면' },
  org_force_reset: { owner: A, p: 2, mitigates: ['account_takeover'], title: '비밀번호 재설정 요구', why: '직원이 바꾸기 전까지 알려졌을 수 있는 비밀번호로 로그인될 수 있어요.', how: '관리 화면에서 다음 로그인 때 비밀번호를 바꾸도록 설정하고, 바꾼 시점을 직원에게 확인하세요.', where: '사내 계정 관리 화면' },
  org_mfa_number_matching: { owner: A, p: 3, mitigates: ['account_takeover'], title: 'MFA 번호 일치 설정 점검', why: '반복 승인 요청에 지쳐 실수로 승인하는 일을 줄일 수 있어요.', how: '사용 중인 인증 방식에서 번호 일치나 요청 위치 표시 같은 추가 확인이 켜져 있는지 점검하고, 꺼져 있으면 적용 계획을 세우세요.', where: '사내 인증 정책' },
  org_mail_rules: { owner: A, p: 2, mitigates: ['phishing_email'], title: '메일 전달 규칙·외부 전달 점검', why: '계정이 악용되면 메일 자동 전달로 정보가 빠져나갈 수 있어요.', how: '해당 계정의 자동 전달·필터 규칙과 최근 외부 전달 기록을 확인하세요.', where: '메일 관리 화면' },
  org_device_isolate: { owner: A, p: 1, mitigates: ['device_control', 'internal_data_access'], title: '업무 기기라면 네트워크 격리 후 점검', why: '원격 조종·악성 앱이 있는 기기가 사내망에 붙어 있으면 피해가 넓어질 수 있어요.', how: '업무 기기인지 확인하고, 맞다면 사내망·업무 계정 연결을 잠시 끊은 뒤 점검하세요. 초기화는 기록을 남긴 뒤에 하세요.', where: '사내 기기 관리' },
  org_block_indicators: { owner: A, p: 3, mitigates: ['credential_phishing'], title: '발신 번호·링크 주소 차단 검토', why: '같은 수법이 다른 직원에게 오면 미리 막을 수 있어요.', how: '받은 링크의 주소와 발신 번호를 확인해 메일·웹 필터 차단 목록에 올릴지 검토하세요.', where: '메일·웹 필터 설정' },
  org_notify_staff: { owner: A, p: 3, mitigates: ['credential_phishing', 'account_takeover', 'financial_loss'], title: '다른 직원에게 같은 수법 주의 안내', why: '같은 수법이 동시에 여러 사람에게 오는 경우가 많아요.', how: '개인정보를 뺀 요약(수법, 시각, 보이는 문구)만 공유하세요. 보고한 직원의 이름은 밝히지 마세요.', where: '사내 공지 채널' },
  org_report_duty: { owner: A, p: 3, mitigates: ['internal_data_access'], source: 'pipc_breach_report', title: '법정 신고 대상인지 검토(유출·침해가 확인될 때)', why: '고객 개인정보 유출이나 시스템 침해가 확인되면 정해진 기한 안에 신고해야 할 수 있어요.', how: '조사에서 유출·침해가 확인될 때만 해당돼요. 공식 안내에서 신고 대상과 기한을 확인하고 담당 부서와 협의하세요.' },
  org_vendor_review: { owner: A, p: 3, mitigates: ['third_party_sharing'], title: '업무 계정으로 가입한 외부 서비스인지 확인', why: '업무 메일·정보로 가입했다면 회사 정보가 외부 회사로 제공될 수 있어요.', how: '업무 계정으로 가입했는지 확인하고, 맞다면 사용 허용 여부와 제공 항목을 검토하세요.', where: '사내 서비스 사용 정책' },
  org_support_identity: { owner: A, p: 3, mitigates: ['identity_theft', 'financial_loss'], title: '직원의 개인 피해 대응 지원', why: '신분증·금융정보 노출은 직원 개인 피해로 이어질 수 있어 공식 절차 안내가 필요해요.', how: '직원 과제의 공식 기관 안내를 함께 확인하고, 업무 시간 안에 처리할 수 있게 지원하세요. 업무 시스템 본인 확인에 같은 정보를 쓰는지도 확인하세요.', where: '내부 지원' },
};
const RULE_ORDER = Object.keys(TASK_RULES);

const clip = (str, n) => { const t = String(str ?? '').trim(); return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…'; };
function fillText(s, ctx) {
  return String(s).replace(/\{(\w+)\}/g, (_, k) => (ctx[k] != null && ctx[k] !== '' ? ctx[k] : ''));
}
function materialize(ruleId, priority, ctx) {
  const r = TASK_RULES[ruleId];
  const src = r.source ? sourceRef(r.source) : null;
  // {service}가 비어 있으면 대체 제목을 쓴다(예: "알려졌을 수 있는 계정 비밀번호 바꾸기")
  const title = (r.titleNoService && !ctx.service ? r.titleNoService : fillText(r.title, ctx)).trim();
  // 길이 제한은 서버(response_tasks)와 같게: title 120, why 500, how 1000, where_label·source_label 80
  return {
    rule_id: ruleId,
    title: clip(maskSensitive(title), 120),
    why: clip(maskSensitive(fillText(r.why, ctx)), 500),
    how: clip(maskSensitive(fillText(r.how, ctx)), 1000),
    where_label: clip(src ? src.where_label : (r.where || ''), 80) || null,
    where_url: src ? src.where_url : null,
    source_label: clip(src ? src.source_label : '', 80) || null,
    source_url: src ? src.source_url : null,
    owner_role: r.owner,
    priority,
  };
}

/**
 * 사건 유형·의도·수준·노출 정보에 맞춘 대응 과제 목록.
 * @param {{kind, intent, level, exposures?:Array<{code, certainty}>, context?:{service?, request?, analysis?}, max?:number}} input
 * @returns {Array<{rule_id,title,why,how,where_label,where_url,source_label,source_url,owner_role,priority}>}
 *   priority 1(지금 바로) → 3(여유 있을 때) 순으로 정렬. 직원 과제가 먼저.
 */
export function planFor({ kind, intent, level, exposures = [], context = {}, max } = {}) {
  const req = maskDeep(context.request || {});
  const analysis = context.analysis || null;
  const sigIds = new Set((analysis?.signals || []).map(s => s.id));
  const exp = new Map();
  for (const e of Array.isArray(exposures) ? exposures : []) {
    const code = typeof e === 'string' ? e : e && e.code;
    if (!EXPOSURE_BY_CODE[code]) continue;
    const certainty = (typeof e === 'object' && e.certainty === 'confirmed') ? 'confirmed' : 'suspected';
    if (exp.get(code) !== 'confirmed') exp.set(code, certainty);
  }
  const lv = LEVELS[level] ? level : (analysis?.level || 'unknown');
  const risky = lv === 'mismatch' || lv === 'caution';
  const picked = new Map(); // rule_id → priority
  const add = (id, p) => {
    if (!TASK_RULES[id]) return;
    const pr = Math.min(3, Math.max(1, p ?? TASK_RULES[id].p));
    picked.set(id, Math.min(picked.get(id) ?? 9, pr));
  };
  const bump = (id, confirmed) => add(id, confirmed ? TASK_RULES[id].p - 1 : TASK_RULES[id].p);
  const perms = Array.isArray(req.permissions) ? req.permissions.filter(p => PERMISSIONS[p]) : [];

  // 1) 사건 유형 × 의도
  switch (kind) {
    case 'login_approval':
      if (intent === 'not_initiated') {
        add('login_deny'); add('change_password'); add('review_logins');
        add('org_revoke_sessions'); add('org_review_signins'); add('org_access_scope'); add('org_mfa_number_matching');
        add('org_notify_staff'); add('org_report_duty');
      } else if (intent === 'unsure' || risky) {
        add('login_deny'); add('review_logins', 2);
        add('org_review_signins', 2); add('org_mfa_number_matching');
      }
      if (sigIds.has('mfa_fatigue') || Number(req.repeatCount) >= 3) { add('org_mfa_number_matching', 2); add('enable_mfa'); }
      break;
    case 'mfa_code': {
      const asked = req.askedFor || (sigIds.has('asks_remote_app') ? 'remote_app' : sigIds.has('asks_transfer') ? 'transfer' : sigIds.has('asks_password') ? 'password' : 'code');
      add('hang_up_verify'); add('report_scam_call'); add('org_notify_staff');
      if (asked === 'remote_app') { add('remove_remote_app'); add('device_checkup'); add('org_device_isolate'); add('org_access_scope'); }
      if (asked === 'transfer') { add('stop_payment'); add('fin_consult'); }
      if (asked === 'password') { add('change_password'); add('org_revoke_sessions'); add('org_review_signins'); }
      if (asked === 'code') { add('review_logins'); add('org_review_signins', 2); }
      break;
    }
    case 'app_permission': {
      if (risky || intent !== 'initiated') {
        add('revoke_permissions');
        if (lv === 'mismatch') { add('uninstall_app'); add('device_checkup'); add('org_device_isolate', 2); add('org_access_scope'); }
        else add('uninstall_app', 2);
        if (perms.includes('read_sms')) add('check_sms_codes');
        if (perms.some(p => PERMISSIONS[p].takeover)) { add('device_checkup', 1); add('org_device_isolate', 1); }
      }
      break;
    }
    case 'consent': {
      const items = Array.isArray(req.consentItems) ? req.consentItems : [];
      const third = items.some(i => i && i.thirdParty) || sigIds.has('third_party') || sigIds.has('third_party_required') || P.third.test(String(req.text || ''));
      if (risky || intent !== 'initiated') add('withdraw_optional_consent');
      if (third) { add('ask_provision_record'); add('org_vendor_review'); }
      break;
    }
    case 'message':
    case 'other': {
      if (risky || intent === 'not_initiated') {
        if (sigIds.has('fake_close')) add('close_tab');
        else add('dont_click_block');
        if (kind === 'message' || sigIds.has('link')) add('report_smishing');
        add('org_notify_staff');
        if (sigIds.has('link')) add('org_block_indicators');
        if (sigIds.has('install')) { add('device_checkup'); add('org_device_isolate', 2); }
        if (sigIds.has('money')) add('stop_payment', 2);
      }
      break;
    }
    default: break;
  }

  // 2) 노출 유형별 (확인됨이면 한 단계 앞당김)
  for (const [code, certainty] of exp) {
    const c = certainty === 'confirmed';
    switch (code) {
      case 'password':
        bump('change_password', c); add('pw_reuse'); add('enable_mfa');
        bump('org_force_reset', c); add('org_revoke_sessions'); add('org_review_signins'); add('org_access_scope');
        add('check_leak'); add('org_report_duty');
        break;
      case 'id_card':
        bump('id_nonface_block', c); add('id_pd_register'); add('id_msafer'); bump('id_report_lost', c); add('id_credit_block');
        if (c) add('id_rrn_change');
        add('org_support_identity');
        break;
      case 'financial':
        add('fin_call_issuer'); bump('fin_payinfo', c); add('fin_consult'); add('fin_openbanking_block');
        if (kind === 'mfa_code' || sigIds.has('money') || sigIds.has('asks_transfer')) add('stop_payment');
        add('org_support_identity');
        break;
      case 'name_phone':
        add('np_watch'); add('report_scam_call');
        break;
      case 'email':
        bump('email_secure', c); add('email_rules'); add('org_mail_rules'); add('check_leak');
        break;
      case 'account_id':
        add('acct_watch'); add('enable_mfa', 3); add('site_cleanup');
        break;
      default: break;
    }
  }

  // 3) 문맥 채우기(서비스 이름·권한 이름)
  const ctx = {
    service: (req.service || context.service || '').trim(),
    perms: perms.length ? perms.map(p => PERMISSIONS[p].label).join('·') : '앱이 받은',
  };
  // 서버 한도(계획 1번에 과제 20개)를 넘지 않게: 우선순위가 낮은 것부터 뺀다.
  // 빠진 과제는 보안 담당자가 다음 계획으로 보낼 수 있다(사건당 50개까지).
  const limit = Math.max(1, Math.min(PLAN_MAX_TASKS, Number(max) || PLAN_MAX_TASKS));
  return [...picked.entries()]
    .map(([id, p]) => materialize(id, p, ctx))
    .sort((a, b) => a.priority - b.priority
      || (a.owner_role === b.owner_role ? 0 : a.owner_role === E ? -1 : 1)
      || RULE_ORDER.indexOf(a.rule_id) - RULE_ORDER.indexOf(b.rule_id))
    .slice(0, limit);
}
/** 계획 1번에 보낼 수 있는 과제 수(서버 before_send_plan과 같음) */
export const PLAN_MAX_TASKS = 20;

/** rule_id → 이 과제가 막으려는 잠재 피해 id 목록 (관계망용). 직접 추가한 과제는 [] */
export function mitigatesOf(ruleId) { return (TASK_RULES[ruleId] && TASK_RULES[ruleId].mitigates) || []; }

/* ------------------------------------------------------------------ */
/* 훈련 시나리오 (ARCHITECTURE §7.1, §9) — 모두 가상                      */
/* ------------------------------------------------------------------ */
export const TRAINING_BADGE = '훈련 시나리오 · 가상 데이터';
export const TRAINING_SCENARIOS = [
  {
    id: 'login-0214',
    title: '로그인 승인 요청 (새벽 2:14 · 해외 · 3번째)',
    badge: TRAINING_BADGE,
    fictional: true,
    story: '가상 쇼핑몰 ‘하루마켓’ 직원 민지(가상)의 휴대폰에 새벽 2:14, 직접 요청하지 않은 판매자센터 로그인 승인 알림이 왔어요. 10분 사이 세 번째예요.',
    kind: 'login_approval',
    intent: 'not_initiated',
    request: { service: '하루마켓 판매자센터', location: '해외 · 정확한 위치 알 수 없음', device: 'Windows PC · 처음 보는 기기', time: '02:14', repeatCount: 3, numberMatch: 'none' },
    suggestedExposures: [{ code: 'password', certainty: 'suspected' }],
    expectedLevel: 'mismatch',
  },
  {
    id: 'mfa-call',
    title: '인증번호를 알려 달라는 전화',
    badge: TRAINING_BADGE,
    fictional: true,
    story: '‘하루마켓 보안팀’이라고 밝힌 사람이 전화해, 정산 계좌가 곧 정지된다며 방금 문자로 받은 인증번호를 불러 달라고 해요. (가상)',
    kind: 'mfa_code',
    intent: 'not_initiated',
    request: { askedFor: 'code', service: '하루마켓 정산 계정', text: '하루마켓 보안팀입니다. 정산 계좌가 오늘 정지 예정이라 본인 확인이 필요합니다. 방금 문자로 받은 인증번호 6자리를 지금 바로 불러 주세요.' },
    suggestedExposures: [],
    expectedLevel: 'mismatch',
  },
  {
    id: 'flashlight-sms',
    title: '손전등 앱의 문자 읽기 권한',
    badge: TRAINING_BADGE,
    fictional: true,
    story: '직접 내려받은 ‘밝은손전등’(가상 앱)이 처음 실행할 때 문자 읽기와 연락처 권한을 달라고 해요.',
    kind: 'app_permission',
    intent: 'initiated',
    request: { service: '밝은손전등(가상 앱)', appPurpose: '손전등', permissions: ['read_sms', 'contacts'] },
    suggestedExposures: [],
    expectedLevel: 'mismatch',
  },
  {
    id: 'signup-all-agree',
    title: '회원가입 전체 동의',
    badge: TRAINING_BADGE,
    fictional: true,
    story: '하루마켓(가상) 회원가입 화면에서 ‘전체 동의하기’가 눈에 띄게 크고, 선택 항목이 미리 체크돼 있어요.',
    kind: 'consent',
    intent: 'initiated',
    request: {
      service: '하루마켓 회원가입',
      text: '전체 동의하기',
      consentItems: [
        { label: '[필수] 서비스 이용약관 동의', required: true, thirdParty: false, marketing: false, preChecked: true },
        { label: '[필수] 개인정보 수집·이용 동의', required: true, thirdParty: false, marketing: false, preChecked: true },
        { label: '[선택] 광고·마케팅 정보 수신 동의(문자·이메일)', required: false, thirdParty: false, marketing: true, preChecked: true },
        { label: '[선택] 제휴사(제3자) 개인정보 제공 동의', required: false, thirdParty: true, marketing: false, preChecked: true },
      ],
    },
    suggestedExposures: [{ code: 'name_phone', certainty: 'suspected' }, { code: 'email', certainty: 'suspected' }],
    expectedLevel: 'caution',
  },
];
export const scenarioById = id => TRAINING_SCENARIOS.find(s => s.id === id) || null;
