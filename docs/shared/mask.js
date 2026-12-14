// =====================================================================
// 민감정보 마스킹 (ARCHITECTURE 규칙 0.2)
//  - 자유 입력란은 저장·전송 전에 전화·주민번호·카드·계좌·이메일 "형태"와
//    "인증번호/비밀번호: 값" 형태의 값을 ●●● 로 바꾼다.
//  - 완벽한 개인정보 탐지기가 아니다. 그래서 화면에는 항상 "개인정보를 지우세요"
//    안내를 함께 보여 줘야 한다. 넘치게 가리는 쪽(과잉 마스킹)을 택한다.
//  - 순수 함수: 브라우저·Node 모두 동작.
// =====================================================================

export const MASK = '●●●';

export const SENSITIVE_LABELS = {
  email: '이메일 주소',
  secret: '인증번호·비밀번호 값',
  rrn: '주민등록번호',
  card: '카드번호',
  phone: '전화번호',
  account: '계좌번호',
};

const digitCount = s => (s.match(/\d/g) || []).length;

// 적용 순서가 중요하다: 긴/구체적 형태 → 짧은 형태
const RULES = [
  // 이메일
  { type: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // "인증번호 123456", "비밀번호: abc123!" → 키워드는 남기고 값만 가림(ASCII 값만: 한국어 문장은 건드리지 않음)
  {
    type: 'secret',
    re: /((?:인증\s?번호|승인\s?번호|보안\s?코드|확인\s?코드|OTP|PIN|비밀\s?번호|패스워드|암호|password|passcode|pw)\s*(?:는|은|:|：|=|-|→)?\s*)([A-Za-z0-9!@#$%^&*()_+=~.\-]{4,})/gi,
    replace: (m, key) => key + MASK,
  },
  // 주민등록번호·외국인등록번호: 6자리-7자리(뒷자리 첫 숫자 1~8)
  { type: 'rrn', re: /(?<!\d)\d{6}\s?[-–]\s?[1-8]\d{6}(?!\d)/g },
  // 붙여 쓴 13자리(생년월일 형태 + 성별 숫자)
  { type: 'rrn', re: /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[1-8]\d{6}(?!\d)/g },
  // 카드번호: 4-4-4-4(13~19자리), 아멕스 4-6-5
  { type: 'card', re: /(?<!\d)\d{4}([ -]?)\d{4}\1\d{4}\1\d{1,7}(?!\d)/g },
  { type: 'card', re: /(?<!\d)\d{4}[ -]?\d{6}[ -]?\d{5}(?!\d)/g },
  // 휴대전화(+82 포함)
  { type: 'phone', re: /(?<![\d+])(?:\+?82[ -]?)?0?1[016789][ -.]?\d{3,4}[ -.]?\d{4}(?!\d)/g },
  // 지역번호 전화
  { type: 'phone', re: /(?<!\d)0(?:2|[3-6][1-5]|70|50\d?)[ -.)]\s?\d{3,4}[ -.]?\d{4}(?!\d)/g },
  // 계좌번호: 하이픈으로 나뉜 숫자 묶음(전체 10~16자리). 날짜(8자리)는 남김
  {
    type: 'account',
    re: /(?<!\d)\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,6})?(?!\d)/g,
    test: m => { const n = digitCount(m); return n >= 10 && n <= 16; },
  },
  // 이어 쓴 10~16자리 숫자(계좌·카드 등)
  { type: 'account', re: /(?<!\d)\d{10,16}(?!\d)/g },
];

function run(text, onHit) {
  let out = String(text ?? '');
  for (const r of RULES) {
    r.re.lastIndex = 0;
    out = out.replace(r.re, (...args) => {
      const m = args[0];
      if (r.test && !r.test(m)) return m;
      onHit && onHit(r.type);
      return r.replace ? r.replace(...args) : MASK;
    });
  }
  return out;
}

/** 문자열의 민감정보 형태를 ●●● 로 바꾼다. 문자열이 아니면 문자열로 바꿔 처리. */
export function maskSensitive(text) {
  if (text == null) return '';
  return run(text);
}

/** 어떤 형태가 들어 있었는지(유형 id 목록, 중복 없음) — 화면 안내용 */
export function detectSensitive(text) {
  const found = new Set();
  run(text, t => found.add(t));
  return [...found];
}

/** 객체·배열 안의 모든 문자열을 마스킹(요청 스냅샷 저장 전에 사용) */
export function maskDeep(value, depth = 0) {
  if (depth > 6) return value;
  if (typeof value === 'string') return maskSensitive(value);
  if (Array.isArray(value)) return value.map(v => maskDeep(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = maskDeep(v, depth + 1);
    return out;
  }
  return value;
}
