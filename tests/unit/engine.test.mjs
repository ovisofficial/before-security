// BEFORE 엔진 단위 테스트 — node --test tests/unit/
// 범위: 유형×의도별 수준, 질문 1개·주 행동 1개, 계획이 노출 정보·유형·의도에 따라 달라짐,
//       "안전" 보증 문구 없음, 개인정보 가리기, 훈련 시나리오 수준, 출처 누락·미확인 허용, 서버 한도 준수.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as E from '../../shared/engine.js';
import { checkPlanTasks } from '../../shared/transitions.js';

const ENGINE_SRC = new URL('../../shared/engine.js', import.meta.url);

// 유형마다 대표 요청(가상) — 같은 요청에 의도만 바꿔 본다
const REQ = {
  login_approval: { service: '하루마켓 판매자센터', location: '서울', device: '내 노트북', time: '14:10' },
  mfa_code: { askedFor: 'code', service: '하루마켓 정산 계정', text: '방금 받은 인증번호를 알려 주세요' },
  app_permission: { service: '밝은손전등(가상 앱)', appPurpose: '손전등', permissions: ['read_sms', 'contacts'] },
  consent: { service: '하루마켓 회원가입', consentItems: [{ label: '[필수] 이용약관', required: true }, { label: '[선택] 마케팅 수신', required: false, marketing: true, preChecked: true }] },
  message: { text: '[택배] 주소 확인이 필요합니다 https://bit.ly/x 지금 바로 확인하세요' },
  other: { text: '광고 창의 X 버튼을 누르라고 해요' },
};
const EXPECTED = {
  login_approval: { initiated: 'consistent', not_initiated: 'mismatch', unsure: 'caution' },
  mfa_code: { initiated: 'mismatch', not_initiated: 'mismatch', unsure: 'mismatch' },
  app_permission: { initiated: 'mismatch', not_initiated: 'mismatch', unsure: 'mismatch' },
  consent: { initiated: 'caution', not_initiated: 'mismatch', unsure: 'caution' },
  message: { initiated: 'mismatch', not_initiated: 'mismatch', unsure: 'mismatch' },
  other: { initiated: 'caution', not_initiated: 'caution', unsure: 'caution' },
};

// 안전·정상 보증 문구(규칙 0.5). 금지 단어를 소스에 그대로 두지 않으려고 조각으로 만든다
const SAFE_WORD = ['안전', '합니다'].join(''), OK_WORD = ['정상', '입니다'].join('');
const GUARANTEE = new RegExp(`${SAFE_WORD}|${OK_WORD}|` + /안전해요|안전한\s?(요청|메시지|앱|연락|사이트)(입니다|이에요|예요)|정상입니다|정상이에요|문제(가)?\s?없습니다|문제없어요|걱정\s?(안\s?하셔도|하지\s?마세요|마세요)|100\s?%|확실히\s?(안전|괜찮)/.source);
const allStrings = v => {
  const out = [];
  (function walk(x) { if (typeof x === 'string') out.push(x); else if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k]); })(v);
  return out;
};

describe('analyzeRequest — 유형 × 의도', () => {
  for (const kind of E.KIND_ORDER) {
    for (const intent of E.INTENT_ORDER) {
      test(`${kind} / ${intent} → ${EXPECTED[kind][intent]}`, () => {
        const r = E.analyzeRequest({ kind, intent, request: REQ[kind] });
        assert.equal(r.level, EXPECTED[kind][intent]);
        assert.equal(r.kind, kind);
        assert.equal(r.intent, intent);
        assert.ok(E.LEVELS[r.level], 'level은 정의된 값');
        assert.equal(typeof r.meaning, 'string'); assert.ok(r.meaning.length > 5, 'meaning 있음');
        assert.equal(typeof r.question, 'string'); assert.ok(r.question.length > 5, '질문 1개');
        assert.ok(r.action && r.action.code && r.action.label, '주 행동 1개');
        assert.ok(Array.isArray(r.signals));
        for (const s of r.signals) assert.ok(['observed', 'inferred'].includes(s.basis), `신호 ${s.id} basis`);
        for (const h of r.harms) assert.equal(h.certainty, 'potential', '잠재 피해는 언제나 가능성');
        assert.equal(r.engine_version, E.ENGINE_VERSION);
      });
    }
  }

  test('정보가 부족하면 unknown + 정보를 묻는 질문(판정하지 않음)', () => {
    for (const kind of ['mfa_code', 'app_permission', 'consent', 'message', 'other']) {
      const r = E.analyzeRequest({ kind, intent: 'not_initiated', request: {} });
      assert.equal(r.level, 'unknown', kind);
      assert.ok(r.question.length > 5);
    }
  });

  test('로그인: 직접 했어도 위치·기기 불일치나 반복(3번)이면 caution', () => {
    const loc = E.analyzeRequest({ kind: 'login_approval', intent: 'initiated', request: { location: '부산', locationMatch: 'different' } });
    assert.equal(loc.level, 'caution');
    assert.ok(loc.signals.some(s => s.id === 'location_mismatch'));
    const rep = E.analyzeRequest({ kind: 'login_approval', intent: 'initiated', request: { repeatCount: 3 } });
    assert.equal(rep.level, 'caution');
    assert.ok(rep.signals.some(s => s.id === 'mfa_fatigue'), 'MFA 피로 신호(ported from legacy/before-prototype)');
  });

  test('인증번호를 알려 달라는 요청은 의도와 상관없이 mismatch(정상 기관은 묻지 않음)', () => {
    for (const askedFor of ['code', 'password', 'remote_app', 'transfer']) {
      const r = E.analyzeRequest({ kind: 'mfa_code', intent: 'initiated', request: { askedFor } });
      assert.equal(r.level, 'mismatch', askedFor);
      assert.ok(r.signals.some(s => s.id === 'legit_never_asks'));
    }
  });

  test('광고 속 닫기(X) 버튼 → close_tab 행동 (ported from legacy/before-prototype)', () => {
    const r = E.analyzeRequest({ kind: 'other', intent: 'not_initiated', request: { text: '팝업 광고에 X 버튼이 있어요' } });
    assert.ok(r.signals.some(s => s.id === 'fake_close'));
    assert.equal(r.action.code, 'close_tab');
  });

  test('동의: 전체 동의에 선택 항목이 섞이면 신호', () => {
    const sc = E.scenarioById('signup-all-agree');
    const r = E.analyzeRequest(sc);
    assert.ok(r.signals.some(s => ['bundled_all_agree', 'prechecked_optional', 'third_party', 'marketing'].includes(s.id)));
  });

  test('intentOptions: 유형별 문구 3개, 값은 INTENT_ORDER', () => {
    for (const k of E.KIND_ORDER) {
      const o = E.intentOptions(k);
      assert.deepEqual(o.map(x => x.value), E.INTENT_ORDER);
      for (const x of o) assert.ok(x.label.length > 1);
    }
  });

  test('speechText: 수준·의미·질문을 읽을 문장으로(TTS, ported)', () => {
    const r = E.analyzeRequest({ kind: 'login_approval', intent: 'not_initiated', request: REQ.login_approval });
    const t = E.speechText(r);
    assert.ok(t.includes(E.LEVELS.mismatch.label) && t.includes(r.question));
  });
});

describe('훈련 시나리오(가상 데이터)', () => {
  test('4개, 모두 기대 수준과 같음', () => {
    assert.equal(E.TRAINING_SCENARIOS.length, 4);
    for (const sc of E.TRAINING_SCENARIOS) {
      const r = E.analyzeRequest({ kind: sc.kind, intent: sc.intent, request: sc.request });
      assert.equal(r.level, sc.expectedLevel, sc.id);
    }
  });
  test('하루마켓 로그인 승인: 새벽 02:14 · 해외 · 3번째 요청 → mismatch + 피로 신호', () => {
    const sc = E.scenarioById('login-0214');
    assert.equal(sc.kind, 'login_approval');
    assert.equal(sc.intent, 'not_initiated');
    assert.match(sc.request.service, /하루마켓/);
    assert.equal(sc.request.time, '02:14');
    assert.match(sc.request.location, /해외/);
    assert.equal(sc.request.repeatCount, 3);
    const r = E.analyzeRequest(sc);
    assert.equal(r.level, 'mismatch');
    const ids = r.signals.map(s => s.id);
    for (const id of ['intent_mismatch', 'mfa_fatigue', 'unusual_time', 'location_unfamiliar']) assert.ok(ids.includes(id), id);
  });
  test('시나리오 문구에 실제 개인정보 형태 없음', () => {
    for (const sc of E.TRAINING_SCENARIOS) assert.deepEqual(E.detectSensitive(JSON.stringify(sc.request)), [], sc.id);
  });
});

describe('planFor — 대응 계획', () => {
  const ids = p => p.map(t => t.rule_id);
  const login = ex => E.planFor({ kind: 'login_approval', intent: 'not_initiated', level: 'mismatch', exposures: ex, context: { service: '하루마켓 판매자센터' } });

  test('노출 정보에 따라 계획이 달라짐', () => {
    const none = ids(login([]));
    const pw = ids(login([{ code: 'password', certainty: 'suspected' }]));
    const fin = ids(login([{ code: 'financial', certainty: 'suspected' }]));
    const idc = ids(login([{ code: 'id_card', certainty: 'suspected' }]));
    assert.notDeepEqual(none, pw); assert.notDeepEqual(pw, fin); assert.notDeepEqual(fin, idc);
    assert.ok(pw.includes('pw_reuse') && !none.includes('pw_reuse'));
    assert.ok(fin.includes('fin_call_issuer') && !pw.includes('fin_call_issuer'));
    assert.ok(idc.includes('id_nonface_block') && !fin.includes('id_nonface_block'));
  });

  test('확인됨(confirmed)이면 관련 과제 우선순위가 앞당겨짐', () => {
    const s = login([{ code: 'password', certainty: 'suspected' }]).find(t => t.rule_id === 'org_force_reset');
    const c = login([{ code: 'password', certainty: 'confirmed' }]).find(t => t.rule_id === 'org_force_reset');
    assert.ok(c.priority < s.priority, `${c.priority} < ${s.priority}`);
  });

  test('유형·의도에 따라 계획이 달라짐', () => {
    const plans = {
      login: ids(login([])),
      mfa: ids(E.planFor({ kind: 'mfa_code', intent: 'not_initiated', level: 'mismatch', exposures: [] })),
      perm: ids(E.planFor({ kind: 'app_permission', intent: 'initiated', level: 'mismatch', exposures: [], context: { request: REQ.app_permission } })),
      consent: ids(E.planFor({ kind: 'consent', intent: 'initiated', level: 'caution', exposures: [] })),
      message: ids(E.planFor({ kind: 'message', intent: 'not_initiated', level: 'mismatch', exposures: [] })),
    };
    const keys = Object.keys(plans);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.notDeepEqual(plans[keys[i]], plans[keys[j]], `${keys[i]} vs ${keys[j]}`);
    assert.ok(plans.mfa.includes('hang_up_verify'));
    assert.ok(plans.perm.includes('revoke_permissions') && plans.perm.includes('check_sms_codes'));
    assert.ok(plans.consent.includes('withdraw_optional_consent'));
    assert.ok(plans.message.includes('dont_click_block'));
    const unsure = ids(E.planFor({ kind: 'login_approval', intent: 'unsure', level: 'caution', exposures: [] }));
    assert.notDeepEqual(unsure, plans.login, '같은 유형이라도 의도가 다르면 다름');
  });

  test('보안 담당자 조직 과제: 세션 강제 종료·로그인 기록 검토·접근 범위 조사·MFA 번호 일치 점검', () => {
    const admin = login([{ code: 'password', certainty: 'suspected' }]).filter(t => t.owner_role === 'security_admin').map(t => t.rule_id);
    for (const id of ['org_revoke_sessions', 'org_review_signins', 'org_access_scope', 'org_mfa_number_matching']) assert.ok(admin.includes(id), id);
    const titles = login([]).filter(t => t.owner_role === 'security_admin').map(t => t.title).join(' / ');
    assert.match(titles, /세션/); assert.match(titles, /로그인 기록/); assert.match(titles, /접근/); assert.match(titles, /번호/);
  });

  test('직원 과제가 먼저, 우선순위 순 정렬', () => {
    const p = login([{ code: 'password', certainty: 'confirmed' }]);
    for (let i = 1; i < p.length; i++) {
      assert.ok(p[i - 1].priority <= p[i].priority, '우선순위 오름차순');
      if (p[i - 1].priority === p[i].priority && p[i - 1].owner_role === 'security_admin') assert.equal(p[i].owner_role, 'security_admin');
    }
  });

  test('모든 조합에서 서버 한도·형식 준수(checkPlanTasks 통과, 20개 이하)', () => {
    const exSets = [[], ['password'], ['financial', 'id_card'], E.EXPOSURE_CODES.map(code => ({ code, certainty: 'confirmed' }))];
    for (const kind of E.KIND_ORDER) for (const intent of E.INTENT_ORDER) for (const level of Object.keys(E.LEVELS)) for (const ex of exSets) {
      const p = E.planFor({ kind, intent, level, exposures: ex, context: { request: REQ[kind], service: '하루마켓' } });
      assert.ok(p.length <= E.PLAN_MAX_TASKS);
      const r = checkPlanTasks(p);
      assert.ok(r.ok, `${kind}/${intent}/${level}: ${r.detail}`);
      for (const t of p) {
        assert.ok(t.title.length <= 120 && (t.where_label || '').length <= 80 && (t.source_label || '').length <= 80);
        for (const u of [t.where_url, t.source_url]) if (u) assert.match(u, /^https:\/\//);
        assert.ok([1, 2, 3].includes(t.priority));
      }
    }
  });

  test('일관(consistent) 수준이고 노출이 없으면 과제를 만들지 않음', () => {
    assert.deepEqual(E.planFor({ kind: 'login_approval', intent: 'initiated', level: 'consistent', exposures: [] }), []);
  });

  test('직원이 할 일은 앱 체크가 외부 조치를 대신하지 않는다는 안내 문구 제공', () => {
    assert.match(E.EMPLOYEE_DONE_HINT, /직접/);
  });
});

describe('출처(sources.js) 연결 — 누락·미확인 허용', () => {
  const smishing = () => E.planFor({ kind: 'message', intent: 'not_initiated', level: 'mismatch', exposures: [] }).find(t => t.rule_id === 'report_smishing');

  test('확인된 출처는 https 링크와 확인 날짜', () => {
    const t = smishing();
    assert.match(t.where_url || '', /^https:\/\//);
    assert.match(t.source_label || '', /확인 \d{4}-\d{2}-\d{2}/);
  });

  test('출처 목록이 비어 있어도 과제는 만들어지고 링크 없이 "공식 안내 확인 필요"', () => {
    const prev = E.useSources({});
    try {
      const t = smishing();
      assert.ok(t, '과제는 그대로');
      assert.equal(t.where_url, null); assert.equal(t.source_url, null);
      assert.match(t.where_label, /공식 안내 확인 필요/);
      assert.match(t.source_label, /공식 안내 확인 필요/);
    } finally { E.useSources(prev); }
  });

  test('verified:false 출처는 링크·전화번호를 쓰지 않음', () => {
    const prev = E.useSources({ counterscam: { id: 'counterscam', label: '가짜 출처', url: 'https://example.invalid/', phone: '0000', verified: false } });
    try {
      const t = smishing();
      assert.equal(t.where_url, null);
      assert.ok(!/0000/.test(`${t.where_label} ${t.source_label}`));
      assert.match(t.where_label, /공식 안내 확인 필요/);
    } finally { E.useSources(prev); }
  });

  test('sourceRef: 없는 id도 안전하게(예외 없음)', () => {
    const r = E.sourceRef('no_such_source');
    assert.equal(r.verified, false); assert.equal(r.where_url, null);
  });
});

describe('보증 문구 없음(규칙 0.5)', () => {
  test('엔진 소스에 안전·정상 보증 문구 없음', async () => {
    const src = await readFile(ENGINE_SRC, 'utf8');
    assert.ok(!new RegExp(`${SAFE_WORD}|${OK_WORD}`).test(src));
  });
  test('모든 분석·계획·메타데이터 문자열에 보증 문구 없음', () => {
    const outs = [E.LEVELS, E.KINDS, E.INTENTS, E.EXPOSURES, E.SIGNALS, E.HARMS, E.PRIORITY, E.TASK_RULES, E.TRAINING_SCENARIOS];
    const reqs = [REQ, { login_approval: {}, mfa_code: {}, app_permission: {}, consent: {}, message: { text: '내일 회의는 3시입니다' }, other: {} }];
    for (const R of reqs) for (const kind of E.KIND_ORDER) for (const intent of [...E.INTENT_ORDER, null]) {
      const a = E.analyzeRequest({ kind, intent, request: R[kind] });
      outs.push(a, E.speechText(a));
      for (const ex of [[], E.EXPOSURE_CODES]) outs.push(E.planFor({ kind, intent, level: a.level, exposures: ex, context: { request: R[kind], analysis: a } }));
    }
    for (const s of allStrings(outs)) assert.ok(!GUARANTEE.test(s), `보증 문구: ${s}`);
  });
  test('consistent도 판정이 아니라 "계속 확인"으로 표현', () => {
    assert.match(E.LEVELS.consistent.label, /계속 확인/);
    const r = E.analyzeRequest({ kind: 'message', intent: 'initiated', request: { text: '내일 회의는 3시입니다' } });
    assert.equal(r.level, 'consistent');
    assert.match(r.meaning, /신호를 못 찾았다는 뜻|찾지 못했어요/);
  });
});

describe('개인정보 가리기(규칙 0.2)', () => {
  test('전화·주민번호·카드·계좌·이메일·인증번호·비밀번호를 ●●●로', () => {
    const raw = '연락처 010-1234-5678, 주민번호 900101-1234567, 카드 1234-5678-9012-3456, 계좌 110-123-456789, 메일 test@example.com, 인증번호 482913, 비밀번호: hunter22';
    const m = E.maskSensitive(raw);
    for (const leak of ['010-1234-5678', '900101-1234567', '1234-5678-9012-3456', '110-123-456789', 'test@example.com', '482913', 'hunter22']) assert.ok(!m.includes(leak), leak);
    assert.ok(m.includes(E.MASK));
    assert.deepEqual([...E.detectSensitive(raw)].sort(), [...new Set(E.detectSensitive(raw))].sort());
    assert.ok(E.detectSensitive(raw).length >= 5);
  });
  test('날짜·시각·공공 번호(112·1332·1394·대표번호)는 그대로', () => {
    const t = '2026-12-14 02:14에 112, 1332, 1394, 대표번호 1588-1234로 확인';
    assert.equal(E.maskSensitive(t), t);
  });
  test('maskDeep: 중첩 객체·배열의 문자열 값만 가림(키는 그대로)', () => {
    const o = E.maskDeep({ a: '010-1234-5678', b: [{ c: 'x@y.co' }], n: 3, keep: '하루마켓' });
    assert.equal(o.a, E.MASK); assert.equal(o.b[0].c, E.MASK); assert.equal(o.n, 3); assert.equal(o.keep, '하루마켓');
  });
  test('analyzeRequest 결과에 붙여 넣은 원문 개인정보가 남지 않음', () => {
    const r = E.analyzeRequest({ kind: 'message', intent: 'not_initiated', request: { text: '고객님 010-9876-5432 로 인증번호 123456 보내 주세요 https://bit.ly/zz' } });
    const json = JSON.stringify(r);
    assert.ok(!json.includes('010-9876-5432') && !json.includes('123456'));
    // 가린 종류만 남긴다(값은 남기지 않음) — 화면에서 "개인정보 형태를 가렸어요" 안내용
    assert.ok(r.privacy && r.privacy.masked_types.includes('phone'));
  });
});
