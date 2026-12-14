// 공용 UI 점검 페이지(테스트 전용) — 모든 컴포넌트를 가상 데이터로 그린다.
// tests/e2e/shared_ui_mock.js가 이 페이지에서 axe·CSP·키보드·토스트·대화상자·관계망을 확인한다.
import * as ui from '/shared/ui.js';
import * as E from '/shared/engine.js';
import * as G from '/shared/graph.js';
import { INCIDENT_STATUSES, TASK_STATUSES } from '/shared/transitions.js';

const { h, icon } = ui;
const main = document.getElementById('main');
const log = [];
window.__gallery = { log, ui, E, G };

const sc = E.scenarioById('login-0214');
const analysis = E.analyzeRequest(sc);
const incident = {
  id: 'demo-1', org_id: 'org-demo', reporter_id: 'u-minji', kind: sc.kind, intent: sc.intent, level: analysis.level,
  title: `로그인 승인 요청 · ${sc.request.service}`, summary: analysis.meaning, request: { ...sc.request, training: true }, analysis,
  status: 'action_assigned', version: 3, created_at: '2026-12-14T02:15:10+09:00', acknowledged_at: '2026-12-14T02:16:02+09:00', plan_sent_at: '2026-12-14T02:19:40+09:00',
};
const exposures = [{ code: 'password', certainty: 'confirmed' }, { code: 'email', certainty: 'suspected' }];
const plan = E.planFor({ kind: incident.kind, intent: incident.intent, level: incident.level, exposures, context: { request: sc.request, analysis } });
const tasks = plan.map((t, i) => ({ ...t, id: `task-${i}`, sort: i + 1, version: 1, status: i === 0 ? 'verified' : i === 1 ? 'employee_done' : 'todo' }));
const events = [
  { id: 1, type: 'reported', actor_id: 'u-minji', created_at: '2026-12-14T02:15:10+09:00', payload: {} },
  { id: 2, type: 'acknowledged', actor_id: 'u-admin', created_at: '2026-12-14T02:16:02+09:00', payload: {} },
  { id: 3, type: 'plan_sent', actor_id: 'u-admin', created_at: '2026-12-14T02:19:40+09:00', payload: { message: '비밀번호부터 바꿔 주세요.' } },
  { id: 4, type: 'note', actor_id: 'u-minji', created_at: '2026-12-14T02:25:00+09:00', payload: { body: '바꿨어요. 다른 사이트도 확인할게요.' } },
];
const names = { 'u-minji': '민지(가상)', 'u-admin': '보안팀 지은(가상)' };

const sec = (title, ...kids) => h('section', { 'aria-labelledby': `h-${title}` }, h('h2', { id: `h-${title}`, text: title }), ...kids);
const row = (...kids) => h('div', { class: 'gal__row' }, ...kids);

// 연결 상태: 표시기 6개
const connStates = ['live', 'ready', 'connecting', 'offline', 'not_ready', 'mock'].map(c => {
  const ci = ui.connIndicator(); ci.update({ conn: c, lastSyncAt: '2026-12-14T02:20:11+09:00', pending: c === 'offline' ? 1 : 0 }); return ci.el;
});
const saves = ['saving', 'saved', 'pending', 'failed'].map(st => { const sv = ui.saveState(); sv.set(st, { onRetry: () => log.push('retry') }); return sv.el; });

const chips = ui.chipGroup({ label: '노출된 정보 종류', options: E.EXPOSURES.map(e => ({ value: e.code, label: e.label })), value: ['password'], onChange: v => log.push(`chips:${v.join(',')}`) });
const seg = ui.segmented({ label: '보기 방식', options: [{ value: 'graph', label: '그림' }, { value: 'list', label: '목록' }], value: 'graph', onChange: v => log.push(`seg:${v}`) });
const choices = ui.choiceList({ label: '지금 하려던 일은?', options: E.intentOptions('login_approval'), value: null, onChange: v => log.push(`choice:${v}`) });

const graph = G.buildGraph(incident, exposures, tasks, events);
const svg = G.renderGraph(graph, { onSelect: n => { log.push(`select:${n.id}`); }, title: '사건 관계망(가상)' });
const list = G.renderGraphList(graph, { onSelect: n => log.push(`list:${n.id}`) });

main.replaceChildren(h('div', { class: 'gal' },
  h('h1', { text: 'BEFORE 공용 UI 점검' }),
  ui.banner('mock'), ui.banner('training'),
  h('p', { class: 'gal__brand' }, h('picture', null,
    h('source', { srcset: '/shared/brand/wordmark-inverse.svg', media: '(prefers-color-scheme: dark)' }),
    h('img', { src: '/shared/brand/wordmark.svg', alt: 'BEFORE' }))),
  h('p', null, ui.brandMark({ href: '#main', label: 'BEFORE Command 처음으로', sub: 'Command' })),
  sec('버튼',
    row(h('button', { class: 'btn btn--primary', type: 'button' }, '보안팀에 보고하기'),
      h('button', { class: 'btn btn--secondary', type: 'button' }, icon('refresh', { size: 'sm' }), '다시 불러오기'),
      h('button', { class: 'btn btn--quiet', type: 'button' }, '나중에'),
      h('button', { class: 'btn btn--danger-quiet', type: 'button' }, '내보내기'),
      h('button', { class: 'btn btn--primary', type: 'button', disabled: true }, '전송 대기 중'),
      h('button', { class: 'btn btn--secondary btn--icon', type: 'button', 'aria-label': '복사' }, icon('copy')))),
  sec('상태 배지',
    row(...Object.keys(E.LEVELS).map(l => ui.levelBadge(l))),
    row(...INCIDENT_STATUSES.map(s => ui.statusBadge(s))),
    row(...TASK_STATUSES.map(s => ui.taskBadge(s))),
    row(...['suspected', 'confirmed', 'potential'].map(c => ui.certaintyBadge(c)), ui.trainingBadge())),
  sec('처리 단계', ui.pipeline(incident), ui.pipeline('verified', { compact: true })),
  sec('타임라인', ui.timeline(events, { nameOf: id => names[id] || '' })),
  sec('연결·저장 상태', row(...connStates), row(...saves)),
  sec('선택', chips.el, seg.el, choices.el,
    h('div', { class: 'field' }, h('label', { for: 'code', text: '초대 코드' }), h('input', { id: 'code', class: 'input input--code', autocomplete: 'off', inputmode: 'text', value: 'ABCD-EFGH' }))),
  sec('빈·오류·오프라인·로딩',
    ui.emptyState({ title: '아직 보고된 사건이 없어요', body: '직원이 보고하면 여기에 바로 나타나요.', iconName: 'clock' }),
    ui.errorState({ body: '네트워크 연결을 확인해 주세요.', onRetry: () => log.push('error-retry') }),
    ui.offlineState(), ui.skeleton({ lines: 3 })),
  sec('관계망', h('div', { class: 'gal__graph' }, svg.el), list.el),
  sec('대화상자·토스트',
    row(h('button', { class: 'btn btn--secondary', type: 'button', id: 'open-dialog', onclick: () => ui.openDialog({ title: '대응 계획 보내기', body: h('p', { text: '직원에게 조치 3개를 보내요.' }), actions: [{ label: '보내기', variant: 'primary', onClick: () => log.push('dialog-send') }] }) }, '대화상자 열기'),
      h('button', { class: 'btn btn--secondary', type: 'button', id: 'open-drawer', onclick: () => ui.openDrawer({ title: '조치 자세히', body: h('p', { text: '공식 앱에서 직접 바꾸세요.' }) }) }, '서랍 열기'),
      h('button', { class: 'btn btn--secondary', type: 'button', id: 'toast3', onclick: () => { ui.toast('첫 번째 알림'); ui.toast('두 번째 알림', { tone: 'caution' }); ui.toast('세 번째 알림', { tone: 'resolved' }); } }, '토스트 3개'))),
  sec('아이콘', row(...Object.keys(ui.ICONS).map(n => icon(n, { label: n }))))));
main.removeAttribute('aria-busy');
ui.ensureLiveRegions();
window.__gallery.ready = true;
window.__gallery.graph = graph;
