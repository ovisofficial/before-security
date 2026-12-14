// =====================================================================
// BEFORE 관계망 (ARCHITECTURE §5.2 UNDERSTAND)
//   buildGraph(incident, exposures, tasks, events, opts) → {nodes, edges, columns}   (순수 함수, Node에서 테스트)
//   renderGraph(svgEl, graph, {onSelect, selectedId, title})  또는  renderGraph(graph, opts)  → {el, svg, select, focus}
//   renderGraphList(container, graph, opts)  또는  renderGraphList(graph, opts)            → {el}
//
// 시각 언어(색만으로 구분하지 않음):
//   확인됨(confirmed) = 실선 + 채움 + '확인됨' 글자 / 관찰(observed) = 실선(채움 없음)
//   의심(suspected)   = 점선 + '의심'            / 가능성(potential) = 점 + '가능성'
// 열(column)은 항상 같은 순서: 요청·답변 → 신호 → 노출 정보 → 가능한 피해 → 조치 → 담당
// 접근성: SVG 전체는 role="group" + <title>/<desc>. 항목(노드)은 role="button"·aria-label·roving tabindex,
//   화살표(같은 열 위아래 / 옆 열), Home/End, Enter·Space로 선택. 연결선 층은 role="img"(요약 이름).
//   (role="img" 안에는 포커스 가능한 요소를 둘 수 없어서 전체가 아닌 연결선 층에만 role="img"를 준다.)
// =====================================================================
import { h, s, uid as newId } from './ui.js';
import { KINDS, INTENTS, LEVELS, SIGNALS, EXPOSURE_BY_CODE, HARMS, harmsForExposure, mitigatesOf } from './engine.js';
import { TASK_STATUS, ROLES } from './transitions.js';

export const GRAPH_COLUMNS = [
  { id: 'request', label: '요청 · 직원 답변' },
  { id: 'signal', label: '신호' },
  { id: 'exposure', label: '노출 정보' },
  { id: 'harm', label: '가능한 피해' },
  { id: 'task', label: '조치' },
  { id: 'owner', label: '담당' },
];
const COL_LABEL = Object.fromEntries(GRAPH_COLUMNS.map(c => [c.id, c.label]));
export const CERTAINTY_TEXT = { confirmed: '확인됨', observed: '관찰', suspected: '의심', potential: '가능성' };

/* ------------------------------------------------------------------ */
/* 모델                                                                 */
/* ------------------------------------------------------------------ */
/**
 * @param {object} incident  incidents 행(analysis·request 포함)
 * @param {Array<{code,certainty}>} exposures
 * @param {Array} tasks      response_tasks 행
 * @param {Array} events     incident_events 행(지금은 요약 문구에만 사용)
 * @param {{suggestedTasks?:Array}} [opts]  아직 보내지 않은 제안 과제(planFor 결과)를 '가능성'으로 그리기
 */
export function buildGraph(incident, exposures = [], tasks = [], events = [], opts = {}) {
  const inc = incident || {};
  const a = (inc.analysis && typeof inc.analysis === 'object') ? inc.analysis : {};
  const nodes = [];
  const edges = [];
  const byId = new Map();
  const add = n => {
    if (byId.has(n.id)) return byId.get(n.id);
    const node = { taskIds: [], ...n, columnLabel: COL_LABEL[n.column], typeLabel: n.typeLabel || COL_LABEL[n.column] };
    byId.set(node.id, node); nodes.push(node); return node;
  };
  const link = (from, to, certainty, label) => {
    if (!byId.has(from) || !byId.has(to)) return;
    const id = `${from}->${to}`;
    if (edges.some(e => e.id === id)) return;
    edges.push({ id, from, to, source: from, target: to, certainty, label });
  };

  // 1) 요청 · 직원 답변
  const kind = KINDS[inc.kind] || KINDS.other;
  const level = LEVELS[inc.level] || LEVELS.unknown;
  const svc = inc.request && typeof inc.request.service === 'string' ? inc.request.service : '';
  add({ id: 'request', column: 'request', type: 'request', label: kind.label, sub: svc || '받은 요청', certainty: 'observed', tone: 'neutral', evidence: inc.summary || a.meaning || '' });
  const intent = INTENTS[inc.intent];
  add({ id: 'intent', column: 'request', type: 'intent', label: intent ? `답변: ${intent.label}` : '답변 없음', sub: level.label, certainty: 'observed', tone: level.tone === 'caution' ? 'caution' : 'neutral', evidence: a.question ? `처음 검토 질문: ${a.question}` : '' });
  link('request', 'intent', 'observed', '직원 답변');

  // 2) 신호 (관찰 = 실선, 추정 = 점선)
  for (const sg of Array.isArray(a.signals) ? a.signals : []) {
    if (!sg || !sg.id) continue;
    const observed = sg.basis === 'observed';
    add({ id: `signal:${sg.id}`, column: 'signal', type: 'signal', label: sg.label || SIGNALS[sg.id] || sg.id, sub: observed ? '요청에서 관찰' : '추정', certainty: observed ? 'observed' : 'suspected', tone: observed ? 'caution' : 'unknown', evidence: sg.evidence || '' });
    link(/^intent_/.test(sg.id) ? 'intent' : 'request', `signal:${sg.id}`, observed ? 'observed' : 'suspected', observed ? '관찰' : '추정');
  }

  // 3) 노출 정보 (의심 = 점선, 확인됨 = 실선 + 채움)
  const expo = (exposures || []).filter(e => e && EXPOSURE_BY_CODE[e.code])
    .sort((x, y) => EXPOSURE_BY_CODE[x.code].sort - EXPOSURE_BY_CODE[y.code].sort);
  for (const e of expo) {
    const confirmed = e.certainty === 'confirmed';
    add({ id: `exposure:${e.code}`, column: 'exposure', type: 'exposure', label: EXPOSURE_BY_CODE[e.code].label, sub: confirmed ? '보안 담당자가 확인' : '직원 선택 · 확인 전', certainty: confirmed ? 'confirmed' : 'suspected', tone: confirmed ? 'critical' : 'caution', code: e.code, evidence: EXPOSURE_BY_CODE[e.code].desc });
    link('request', `exposure:${e.code}`, confirmed ? 'confirmed' : 'suspected', confirmed ? '노출 확인' : '노출 의심');
  }

  // 4) 가능한 피해(언제나 '가능성')
  const harmNode = (id, from) => {
    if (!HARMS[id]) return;
    add({ id: `harm:${id}`, column: 'harm', type: 'harm', label: HARMS[id], sub: '일어날 수 있는 피해', certainty: 'potential', tone: 'unknown', harm: id, evidence: `${HARMS[id]} 가능성 — 일어났다는 뜻이 아니에요.` });
    link(from, `harm:${id}`, 'potential', '가능성');
  };
  for (const hm of Array.isArray(a.harms) ? a.harms : []) if (hm && hm.id) harmNode(hm.id, 'request');
  for (const e of expo) for (const hm of harmsForExposure(e.code)) harmNode(hm.id, `exposure:${e.code}`);

  // 5) 조치 + 6) 담당
  const real = [...(tasks || [])].sort((x, y) => (x.sort ?? 0) - (y.sort ?? 0));
  const suggested = (opts.suggestedTasks || []).map((t, i) => ({ ...t, id: `suggest-${t.rule_id || i}`, status: 'suggested', suggested: true }));
  for (const t of [...real, ...suggested]) {
    if (!t || !t.id) continue;
    const st = TASK_STATUS[t.status];
    const done = t.status === 'verified';
    const tone = t.suggested ? 'unknown' : done ? 'resolved' : t.status === 'employee_done' ? 'active' : t.status === 'not_applicable' ? 'neutral' : 'active';
    const role = ROLES[t.owner_role] ? t.owner_role : 'employee';
    const nid = `task:${t.id}`;
    add({ id: nid, column: 'task', type: 'task', kind: 'task', label: t.title || '조치', sub: t.suggested ? '제안 · 아직 보내지 않음' : (st ? st.label : ''), certainty: t.suggested ? 'potential' : (done ? 'confirmed' : 'observed'), tone, status: t.status, done, ref: t.suggested ? null : t.id, taskId: t.suggested ? null : t.id, ruleId: t.rule_id || null, ownerRole: role, evidence: t.why || '' });
    const mit = t.rule_id ? mitigatesOf(t.rule_id) : [];
    let linked = false;
    for (const hid of mit) {
      if (byId.has(`harm:${hid}`)) {
        link(`harm:${hid}`, nid, t.suggested ? 'potential' : 'observed', '줄이는 조치'); linked = true;
        if (!t.suggested) byId.get(`harm:${hid}`).taskIds.push(t.id);
      }
    }
    if (!linked) link('request', nid, t.suggested ? 'potential' : 'observed', '대응');
    const oid = `owner:${role}`;
    add({ id: oid, column: 'owner', type: 'owner', label: ROLES[role].label, sub: '', certainty: 'observed', tone: 'neutral', role });
    link(nid, oid, 'observed', '담당');
    if (!t.suggested) byId.get(oid).taskIds.push(t.id);
  }
  // 담당 요약(완료 수)
  for (const role of Object.keys(ROLES)) {
    const n = byId.get(`owner:${role}`); if (!n) continue;
    const mine = real.filter(t => (ROLES[t.owner_role] ? t.owner_role : 'employee') === role);
    const fin = mine.filter(t => t.status === 'verified' || t.status === 'not_applicable').length;
    n.sub = mine.length ? `조치 ${mine.length}개 · 검증/해당 없음 ${fin}` : '제안된 조치';
  }
  // 노출 노드에도 관련 조치 연결(피해를 거쳐)
  for (const e of expo) {
    const n = byId.get(`exposure:${e.code}`);
    const hs = harmsForExposure(e.code).map(x => byId.get(`harm:${x.id}`)).filter(Boolean);
    n.taskIds = [...new Set(hs.flatMap(x => x.taskIds))];
  }
  // 열 안 순서(결정적)
  const order = GRAPH_COLUMNS.map(c => c.id);
  nodes.forEach((n, i) => { n.order = i; });
  nodes.sort((x, y) => (order.indexOf(x.column) - order.indexOf(y.column)) || (x.order - y.order));
  const columns = GRAPH_COLUMNS.map(c => ({ ...c, count: nodes.filter(n => n.column === c.id).length }));
  const verified = (events || []).some(ev => ev && ev.type === 'verified');
  return { nodes, edges, columns, meta: { incidentId: inc.id || null, status: inc.status || null, closed: verified || inc.status === 'verified' } };
}

/** 노드 하나를 읽어 줄 문장 */
export function describeNode(graph, node) {
  const others = (graph.edges || []).filter(e => e.from === node.id || e.to === node.id)
    .map(e => (graph.nodes || []).find(n => n.id === (e.from === node.id ? e.to : e.from))).filter(Boolean);
  // 목록을 돌며 듣는 이름이라 짧게: 연결은 3개까지만 읽고 나머지는 수로(인지 부하)
  const links = others.slice(0, 3).map(n => n.label).join(', ');
  const more = others.length > 3 ? ` 외 ${others.length - 3}개` : '';
  // 열 이름에 이미 "직원 답변"이 있으면 라벨 앞 "답변: "은 반복이라 빼요
  const label = /직원 답변/.test(node.columnLabel || '') ? String(node.label).replace(/^답변:\s*/, '') : node.label;
  return [
    `${node.columnLabel}: ${label}`,
    CERTAINTY_TEXT[node.certainty] || '',
    node.sub || '',
    others.length ? `연결 ${others.length}개: ${links}${more}` : '연결 없음',
  ].filter(Boolean).join('. ');
}

/* ------------------------------------------------------------------ */
/* 배치(결정적)                                                          */
/* ------------------------------------------------------------------ */
const L = { colW: 172, nodeW: 148, nodeH: 74, rowH: 90, top: 40, pad: 12 };
/** 열·행 → 좌표. 같은 입력이면 언제나 같은 결과 */
export function layoutGraph(graph) {
  const cols = graph.columns || GRAPH_COLUMNS;
  const per = cols.map(c => graph.nodes.filter(n => n.column === c.id));
  const maxRows = Math.max(1, ...per.map(p => p.length));
  const pos = new Map();
  per.forEach((list, ci) => {
    const offset = ((maxRows - list.length) * L.rowH) / 2;
    list.forEach((n, ri) => {
      pos.set(n.id, { x: ci * L.colW + (L.colW - L.nodeW) / 2, y: L.top + offset + ri * L.rowH, col: ci, row: ri });
    });
  });
  return { pos, width: cols.length * L.colW, height: L.top + maxRows * L.rowH + L.pad, per, cols };
}

/** 대략적인 글자 폭으로 두 줄까지 자르기 */
function wrap(text, maxEm, maxLines = 2) {
  const w = ch => (/[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 1 : ch === ' ' ? 0.32 : 0.56);
  const lines = []; let cur = ''; let width = 0;
  for (const ch of String(text || '')) {
    if (width + w(ch) > maxEm) {
      lines.push(cur); cur = ''; width = 0;
      if (lines.length === maxLines) break;
      if (ch === ' ') continue;
    }
    cur += ch; width += w(ch);
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const full = [...String(text || '')].length;
  const shown = lines.join('').length;
  if (shown < full && lines.length) lines[lines.length - 1] = `${lines[lines.length - 1].replace(/.$/u, '')}…`;
  return lines.map(x => x.trim());
}

/* ------------------------------------------------------------------ */
/* SVG 그리기                                                           */
/* ------------------------------------------------------------------ */
const isSvgEl = x => x && typeof x === 'object' && x.namespaceURI === 'http://www.w3.org/2000/svg' && x.tagName && x.tagName.toLowerCase() === 'svg';

/**
 * renderGraph(svgEl, graph, opts) 또는 renderGraph(graph, opts)
 * @param {{onSelect?:(node)=>void, selectedId?:string, title?:string, description?:string}} opts
 * @returns {{el:SVGSVGElement, svg:SVGSVGElement, select:(id)=>void, focus:(id)=>void}}
 */
export function renderGraph(a, b, c) {
  const svg = isSvgEl(a) ? a : s('svg');
  const graph = isSvgEl(a) ? b : a;
  const opts = (isSvgEl(a) ? c : b) || {};
  const { onSelect, title = '사건 관계망' } = opts;
  let selectedId = opts.selectedId || null;
  const lay = layoutGraph(graph);
  const idp = newId('graph');

  svg.replaceChildren();
  for (const [k, v] of Object.entries({
    class: 'graph', viewBox: `0 0 ${lay.width} ${lay.height}`, role: 'group',
    'aria-labelledby': `${idp}-t`, 'aria-describedby': `${idp}-d`, focusable: 'false', 'data-graph': '',
  })) svg.setAttribute(k, v);
  svg.removeAttribute('width'); svg.removeAttribute('height');
  const counts = graph.columns.map(col => `${col.label} ${graph.nodes.filter(n => n.column === col.id).length}개`).join(', ');
  svg.append(
    s('title', { id: `${idp}-t`, text: title }),
    s('desc', { id: `${idp}-d`, text: opts.description || `요청에서 조치까지 ${graph.nodes.length}개 항목, ${graph.edges.length}개 연결. ${counts}. 항목에서 화살표 키로 이동하고 Enter로 고르세요. 실선은 확인·관찰, 점선은 의심, 점은 가능성이에요.` }),
  );
  const defs = s('defs', null, s('marker', { id: `${idp}-arrow`, viewBox: '0 0 10 10', refX: '9', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' },
    s('path', { d: 'M0 0L10 5L0 10z', class: 'g-arrow' })));
  svg.append(defs);

  // 열 제목 + 빈 열 안내(장식: 노드 aria-label에 열 이름이 들어 있음)
  const heads = s('g', { class: 'g-cols', 'aria-hidden': 'true' });
  lay.cols.forEach((col, i) => {
    heads.append(s('text', { class: 'g-col-title', x: String(i * L.colW + L.colW / 2), y: '18', 'text-anchor': 'middle', text: col.label }));
    if (!lay.per[i].length) heads.append(s('text', { class: 'g-node__sub', x: String(i * L.colW + L.colW / 2), y: String(L.top + 20), 'text-anchor': 'middle', text: '없음' }));
  });
  svg.append(heads);

  // 연결선 층(role=img, 요약 이름)
  const edgeLayer = s('g', { class: 'g-edges', role: 'img', 'aria-label': `연결선 ${graph.edges.length}개. 각 항목 설명에 연결된 항목이 들어 있어요.` });
  // 연결선 이름은 고른 항목의 연결에만 보여요(점진적 공개: 평소엔 선만, 고르면 "왜 이어졌는지")
  const labelLayer = s('g', { class: 'g-edge-labels', 'aria-hidden': 'true' });
  const edgeEls = [];
  for (const e of graph.edges) {
    const p1 = lay.pos.get(e.from), p2 = lay.pos.get(e.to);
    if (!p1 || !p2) continue;
    let d, mid;
    const skip = Math.abs(p2.col - p1.col) > 1;
    if (p1.col === p2.col) {
      const x = p1.x + L.nodeW / 2;
      const [y1, y2] = p1.y < p2.y ? [p1.y + L.nodeH, p2.y] : [p1.y, p2.y + L.nodeH];
      d = `M${x} ${y1}L${x} ${y2}`;
      mid = [x, (y1 + y2) / 2];
    } else {
      const x1 = p1.x + L.nodeW, y1 = p1.y + L.nodeH / 2, x2 = p2.x, y2 = p2.y + L.nodeH / 2;
      const mx = (x1 + x2) / 2;
      d = `M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2 - 1} ${y2}`;
      mid = [mx, (y1 + y2) / 2];
    }
    // 열을 건너뛰는 선은 흐리게(고르면 진하게): 인과의 큰 줄기(요청→노출→피해→조치)가 먼저 읽히게
    const path = s('path', { d, class: ['g-edge', skip && 'g-edge--skip', e.certainty === 'suspected' && 'g-edge--suspected', e.certainty === 'potential' && 'g-edge--potential', e.certainty === 'confirmed' && 'g-edge--strong'], 'marker-end': `url(#${idp}-arrow)`, 'data-edge': e.id });
    edgeLayer.append(path);
    const text = e.label ? s('text', { class: 'g-edge-label', x: String(mid[0]), y: String(mid[1] - 4), 'text-anchor': 'middle', text: e.label }) : null;
    if (text) labelLayer.append(text);
    edgeEls.push({ e, path, text });
  }
  svg.append(edgeLayer);
  const highlight = id => {
    for (const { e, path, text } of edgeEls) {
      const on = !!id && (e.from === id || e.to === id);
      path.classList.toggle('g-edge--hl', on);
      if (text) text.classList.toggle('is-on', on);
    }
  };

  // 노드
  const nodeLayer = s('g', { class: 'g-nodes' });
  const els = new Map();
  for (const n of graph.nodes) {
    const p = lay.pos.get(n.id);
    const g = s('g', {
      class: ['g-node', `g-node--${n.tone || 'neutral'}`, n.done && 'g-node--done', n.id === selectedId && 'is-selected'],
      role: 'button', tabindex: '-1', 'data-node-id': n.id, 'data-certainty': n.certainty, 'data-column': n.column,
      'aria-label': describeNode(graph, n), 'aria-pressed': String(n.id === selectedId), transform: `translate(${p.x} ${p.y})`,
    });
    g.append(
      s('rect', { class: 'g-node__focus', x: '-4', y: '-4', width: String(L.nodeW + 8), height: String(L.nodeH + 8), rx: '12' }),
      s('rect', { class: 'g-node__box', x: '0', y: '0', width: String(L.nodeW), height: String(L.nodeH), rx: '10' }),
    );
    const tag = n.done ? '✓ 검증됨' : (n.certainty === 'observed' ? '' : CERTAINTY_TEXT[n.certainty]);
    if (tag) g.append(s('text', { class: 'g-node__tag', x: '10', y: '16', text: tag }));
    const lines = wrap(n.label, (L.nodeW - 20) / 13);
    const y0 = tag ? 34 : 24;
    lines.forEach((ln, i) => g.append(s('text', { class: 'g-node__label', x: '10', y: String(y0 + i * 16), text: ln })));
    if (n.sub) g.append(s('text', { class: 'g-node__sub', x: '10', y: String(Math.min(L.nodeH - 8, y0 + lines.length * 16 + 1)), text: wrap(n.sub, (L.nodeW - 20) / 11, 1)[0] || '' }));
    els.set(n.id, g);
    nodeLayer.append(g);
  }
  svg.append(nodeLayer);
  svg.append(labelLayer);
  highlight(selectedId);
  for (const [k, el] of els) {
    el.addEventListener('mouseenter', () => highlight(k));
    el.addEventListener('mouseleave', () => highlight(selectedId));
    el.addEventListener('focus', () => highlight(k));
    el.addEventListener('blur', () => highlight(selectedId));
  }

  // roving tabindex + 키보드
  const ids = graph.nodes.map(n => n.id);
  const setTab = id => { for (const [k, el] of els) el.setAttribute('tabindex', k === id ? '0' : '-1'); };
  setTab(selectedId && els.has(selectedId) ? selectedId : ids[0]);
  const focus = id => { const el = els.get(id); if (el) { setTab(id); el.focus(); } };
  const select = (id, { notify = true } = {}) => {
    selectedId = id;
    for (const [k, el] of els) {
      el.classList.toggle('is-selected', k === id);
      el.setAttribute('aria-pressed', String(k === id));
    }
    setTab(id);
    highlight(id);
    const node = graph.nodes.find(n => n.id === id);
    if (notify && node && typeof onSelect === 'function') onSelect(node);
  };
  const move = (from, key) => {
    const p = lay.pos.get(from); if (!p) return null;
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const list = lay.per[p.col]; const i = list.findIndex(n => n.id === from) + (key === 'ArrowUp' ? -1 : 1);
      return list[Math.max(0, Math.min(list.length - 1, i))].id;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const dir = key === 'ArrowLeft' ? -1 : 1;
      for (let ci = p.col + dir; ci >= 0 && ci < lay.per.length; ci += dir) {
        const list = lay.per[ci];
        if (!list.length) continue;
        // 화면에서 가장 가까운 높이의 항목
        let best = list[0], bd = Infinity;
        for (const n of list) { const q = lay.pos.get(n.id); const dd = Math.abs(q.y - p.y); if (dd < bd) { bd = dd; best = n; } }
        return best.id;
      }
      return from;
    }
    if (key === 'Home') return ids[0];
    if (key === 'End') return ids[ids.length - 1];
    return null;
  };
  nodeLayer.addEventListener('keydown', ev => {
    const g = ev.target.closest && ev.target.closest('[data-node-id]'); if (!g) return;
    const id = g.getAttribute('data-node-id');
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); select(id); return; }
    const next = move(id, ev.key);
    if (next) { ev.preventDefault(); focus(next); }
  });
  nodeLayer.addEventListener('click', ev => {
    const g = ev.target.closest && ev.target.closest('[data-node-id]'); if (!g) return;
    select(g.getAttribute('data-node-id'));
  });
  return { el: svg, svg, select: id => select(id, { notify: false }), focus };
}

/* ------------------------------------------------------------------ */
/* 목록 대체 보기(좁은 화면·스크린리더·인쇄)                                */
/* ------------------------------------------------------------------ */
/**
 * renderGraphList(container, graph, opts) 또는 renderGraphList(graph, opts)
 * 열마다 제목 + 버튼 목록. 버튼은 aria-pressed로 선택 상태를 알린다.
 */
export function renderGraphList(a, b, c) {
  const hasHost = a && typeof a === 'object' && typeof a.appendChild === 'function' && !Array.isArray(a.nodes);
  const graph = hasHost ? b : a;
  const opts = (hasHost ? c : b) || {};
  const { onSelect } = opts;
  let selectedId = opts.selectedId || null;
  const buttons = new Map();
  const nameOf = id => (graph.nodes.find(n => n.id === id) || {}).label || '';
  const root = h('div', { class: 'graph-list', 'data-graph-list': '' },
    graph.columns.map(col => {
      const ns = graph.nodes.filter(n => n.column === col.id);
      const hid = newId('gl');
      return h('section', { class: 'graph-list__col', 'aria-labelledby': hid },
        h('h3', { class: 'graph-list__heading', id: hid, text: `${col.label} (${ns.length})` }),
        ns.length ? h('ul', { role: 'list' }, ns.map(n => {
          const links = graph.edges.filter(e => e.from === n.id || e.to === n.id).map(e => nameOf(e.from === n.id ? e.to : e.from));
          const tag = n.done ? '검증됨' : CERTAINTY_TEXT[n.certainty];
          const btn = h('button', {
            type: 'button', class: 'graph-list__node', 'data-node-id': n.id, 'data-certainty': n.certainty,
            'aria-pressed': String(n.id === selectedId),
            onclick: () => { selectedId = n.id; for (const [k, el] of buttons) el.setAttribute('aria-pressed', String(k === n.id)); if (typeof onSelect === 'function') onSelect(n); },
          },
          h('span', { class: 'badge badge--quiet', text: tag }), ' ',
          h('span', { class: 't-strong', text: n.label }),
          n.sub ? h('span', { class: 'graph-list__links', text: ` · ${n.sub}` }) : null,
          links.length ? h('span', { class: 'graph-list__links', text: ` · 연결: ${links.slice(0, 3).join(', ')}${links.length > 3 ? ` 외 ${links.length - 3}개` : ''}` }) : null);
          buttons.set(n.id, btn);
          return h('li', null, btn);
        })) : h('p', { class: 'graph-list__links', text: '없음' }));
    }));
  if (hasHost) a.replaceChildren(root);
  return { el: root };
}
