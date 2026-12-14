// BEFORE 관계망 모델 단위 테스트 — buildGraph/layoutGraph(순수 함수). 그리기(SVG)는 브라우저 테스트에서.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, layoutGraph, describeNode, GRAPH_COLUMNS } from '../../shared/graph.js';
import * as E from '../../shared/engine.js';

const sc = E.scenarioById('login-0214');
const analysis = E.analyzeRequest(sc);
const incident = { id: 'i1', kind: sc.kind, intent: sc.intent, level: analysis.level, request: sc.request, analysis, status: 'action_assigned', summary: analysis.meaning };
const plan = E.planFor({ kind: sc.kind, intent: sc.intent, level: analysis.level, exposures: [{ code: 'password', certainty: 'suspected' }] });
const tasks = plan.map((t, i) => ({ ...t, id: `t${i}`, sort: i + 1, status: i === 0 ? 'verified' : 'todo' }));

describe('buildGraph', () => {
  test('열은 언제나 같은 순서, 노드는 열 순서대로', () => {
    const g = buildGraph(incident, [{ code: 'password', certainty: 'suspected' }], tasks, []);
    assert.deepEqual(g.columns.map(c => c.id), GRAPH_COLUMNS.map(c => c.id));
    const order = GRAPH_COLUMNS.map(c => c.id);
    for (let i = 1; i < g.nodes.length; i++) assert.ok(order.indexOf(g.nodes[i - 1].column) <= order.indexOf(g.nodes[i].column));
    const empty = buildGraph({ id: 'x', kind: 'other' }, [], [], []);
    assert.deepEqual(empty.columns.map(c => c.id), order, '비어 있어도 같은 열');
  });

  test('결정적: 같은 입력이면 같은 결과(배치 포함)', () => {
    const a = buildGraph(incident, [{ code: 'password', certainty: 'suspected' }], tasks, []);
    const b = buildGraph(incident, [{ code: 'password', certainty: 'suspected' }], [...tasks].reverse(), []);
    assert.deepEqual(a, b, '과제 순서가 섞여 들어와도 sort 기준');
    assert.deepEqual([...layoutGraph(a).pos], [...layoutGraph(b).pos]);
  });

  test('시각 언어: 확인됨=confirmed, 의심=suspected, 피해=potential(가능성)', () => {
    const g = buildGraph(incident, [{ code: 'password', certainty: 'confirmed' }, { code: 'email', certainty: 'suspected' }], tasks, []);
    const n = id => g.nodes.find(x => x.id === id);
    assert.equal(n('exposure:password').certainty, 'confirmed');
    assert.equal(n('exposure:email').certainty, 'suspected');
    for (const h of g.nodes.filter(x => x.column === 'harm')) assert.equal(h.certainty, 'potential');
    assert.ok(g.edges.filter(e => e.to.startsWith('harm:')).every(e => e.certainty === 'potential'));
    assert.equal(n('task:t0').certainty, 'confirmed', '검증된 과제');
    assert.equal(n('task:t1').certainty, 'observed');
    assert.ok(n('signal:unusual_time').certainty === 'suspected', '추정 신호는 점선');
    assert.ok(n('signal:mfa_fatigue').certainty === 'observed', '관찰 신호는 실선');
  });

  test('연결: 노출 → 피해 → 조치 → 담당, 관련 과제 id(taskIds)', () => {
    const g = buildGraph(incident, [{ code: 'password', certainty: 'suspected' }], tasks, []);
    const has = (f, t) => g.edges.some(e => e.from === f && e.to === t);
    assert.ok(has('request', 'intent'));
    assert.ok(has('request', 'exposure:password'));
    assert.ok(has('exposure:password', 'harm:account_takeover'));
    const changePw = tasks.find(t => t.rule_id === 'change_password');
    assert.ok(has('harm:account_takeover', `task:${changePw.id}`));
    assert.ok(has(`task:${changePw.id}`, 'owner:employee'));
    assert.ok(g.nodes.find(x => x.id === 'harm:account_takeover').taskIds.includes(changePw.id));
    assert.ok(g.nodes.find(x => x.id === 'exposure:password').taskIds.includes(changePw.id));
    for (const e of g.edges) { assert.ok(g.nodes.some(x => x.id === e.from)); assert.ok(g.nodes.some(x => x.id === e.to)); }
    assert.equal(new Set(g.edges.map(e => e.id)).size, g.edges.length, '중복 연결 없음');
  });

  test('노출 정보가 바뀌면 관계망도 바뀜', () => {
    const a = buildGraph(incident, [], tasks, []);
    const b = buildGraph(incident, [{ code: 'financial', certainty: 'suspected' }], tasks, []);
    assert.ok(!a.nodes.some(x => x.id === 'exposure:financial'));
    assert.ok(b.nodes.some(x => x.id === 'harm:unauthorized_payment'));
  });

  test('제안 과제(아직 안 보냄)는 가능성으로', () => {
    const g = buildGraph(incident, [], [], [], { suggestedTasks: plan.slice(0, 2) });
    const sug = g.nodes.filter(x => x.column === 'task');
    assert.equal(sug.length, 2);
    assert.ok(sug.every(x => x.certainty === 'potential' && x.ref === null));
  });

  test('읽어 줄 설명: 열 이름·확실도·연결 대상', () => {
    const g = buildGraph(incident, [{ code: 'password', certainty: 'suspected' }], tasks, []);
    const d = describeNode(g, g.nodes.find(x => x.id === 'exposure:password'));
    assert.match(d, /노출 정보: 계정 비밀번호/); assert.match(d, /의심/); assert.match(d, /연결 \d+개/);
  });

  test('결과 문구에 보증 표현 없음', () => {
    const g = buildGraph(incident, [{ code: 'password', certainty: 'confirmed' }], tasks, []);
    assert.ok(!new RegExp(['안전', '합니다'].join('') + '|' + ['정상', '입니다'].join('')).test(JSON.stringify(g)));
  });
});
