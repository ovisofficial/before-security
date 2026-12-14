// =====================================================================
// BEFORE 공용 UI 도우미 (ARCHITECTURE §3.3)
//  - 사용자·서버 데이터는 언제나 textContent로만 넣는다. innerHTML·style 속성 금지
//    (XSS 방지 + CSP style-src 'self'에서 동작). 모양은 components.css의 클래스로만.
//  - 상태는 아이콘 + 문구 + 테두리 모양으로 표현(색만으로 구분하지 않음).
//  - 토스트는 aria-live 영역에 최대 2개.
// =====================================================================
import { LEVELS, CERTAINTY } from './engine.js';
import { INCIDENT_STATUS, INCIDENT_STATUSES, TASK_STATUS, EVENT_TYPES, pipelineTimes } from './transitions.js';

const SVGNS = 'http://www.w3.org/2000/svg';
let idSeq = 0;
/** 페이지 안에서 겹치지 않는 id */
export const uid = (prefix = 'b') => `${prefix}-${++idSeq}-${Math.random().toString(36).slice(2, 7)}`;

/* ------------------------------------------------------------------ */
/* DOM 만들기                                                          */
/* ------------------------------------------------------------------ */
const BANNED = new Set(['innerHTML', 'outerHTML', 'html', 'style', 'srcdoc', 'insertAdjacentHTML']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster']);
const PROPS = new Set(['value', 'checked', 'selected', 'indeterminate', 'muted']);

/** 링크 주소 검사: javascript:, data: 등은 막고 '#'으로 바꾼다. */
export function safeUrl(v) {
  const s = String(v ?? '').trim();
  if (!s) return '#';
  if (/^(https?:|mailto:|tel:|sms:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return '#'; // 그 밖의 스킴(javascript:, data: …)
  return s; // 상대 경로·앵커
}

function applyAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (BANNED.has(k)) throw new Error(`ui.h(): '${k}'는 쓸 수 없어요. 글자는 text, 모양은 class로 넣으세요.`);
    if (k === 'class' || k === 'className') {
      const c = Array.isArray(v) ? v.filter(Boolean).join(' ') : String(v);
      if (c) el.setAttribute('class', c);
    } else if (k === 'text') {
      el.textContent = String(v);
    } else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) if (dv != null) el.dataset[dk] = String(dv);
    } else if (k.startsWith('on')) {
      if (typeof v !== 'function') throw new Error(`ui.h(): ${k}에는 함수만 넣을 수 있어요.`);
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (PROPS.has(k)) {
      el[k] = v;
    } else if (URL_ATTRS.has(k)) {
      el.setAttribute(k, safeUrl(v));
    } else {
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
}

function appendKids(el, kids) {
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/**
 * HTML 요소 만들기. h('button', {class:'btn btn--primary', onclick}, '보내기')
 * 문자열 자식은 Text 노드로만 들어간다(HTML로 해석되지 않음).
 */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  applyAttrs(el, attrs);
  appendKids(el, children);
  return el;
}

/** SVG 요소 만들기 (graph.js, 아이콘) */
export function s(tag, attrs, ...children) {
  const el = document.createElementNS(SVGNS, tag);
  applyAttrs(el, attrs);
  appendKids(el, children);
  return el;
}

/** 자식을 모두 바꾸기(null/false는 건너뜀) */
export function replace(el, ...children) {
  el.replaceChildren();
  appendKids(el, children);
  return el;
}

/* ------------------------------------------------------------------ */
/* 아이콘 (24×24, 선 2px)                                               */
/* ------------------------------------------------------------------ */
// 각 아이콘: path d 문자열 목록. 'fill:' 접두사는 채움 도형.
export const ICONS = {
  'check': ['M5 12.5l4.5 4.5L19 7.5'],
  'alert-triangle': ['M10.3 4.3 2.7 17.4A2 2 0 0 0 4.4 20.4h15.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z', 'M12 9.5v4', 'M12 17h.01'],
  'alert-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5v5.5', 'M12 16.5h.01'],
  'help-circle': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9.4 9.3a2.7 2.7 0 0 1 5.2.9c0 1.8-2.6 2.3-2.6 3.9', 'M12 17h.01'],
  'dot': ['fill:M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
  'arrow': ['M5 12h14', 'M13 6l6 6-6 6'],
  'shield': ['M12 3l7 3v5.2c0 4.4-2.9 8.1-7 9.8-4.1-1.7-7-5.4-7-9.8V6l7-3z'],
  'link': ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.1 1.1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1'],
  'clock': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3.2 2'],
  'user': ['M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M4.5 20.5c0-3.8 3.4-6 7.5-6s7.5 2.2 7.5 6'],
  'phone': ['M8.5 2.5h7a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z', 'M11 18h2'],
  'desktop': ['M4.5 4h15A1.5 1.5 0 0 1 21 5.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 14.5v-9A1.5 1.5 0 0 1 4.5 4z', 'M8 20h8', 'M12 16v4'],
  'wifi-off': ['M3 3l18 18', 'M8.6 16.2a5 5 0 0 1 6.1-.6', 'M5.1 12.7a10 10 0 0 1 4.3-2.4', 'M18.9 12.7a10 10 0 0 0-2.1-1.5', 'M2 9.2a15 15 0 0 1 3.9-2.7', 'M22 9.2a15 15 0 0 0-11.3-3.9', 'M12 20h.01'],
  'refresh': ['M20 11a8 8 0 0 0-14.6-4.4L4 8.5', 'M4 4v4.5h4.5', 'M4 13a8 8 0 0 0 14.6 4.4l1.4-1.9', 'M20 20v-4.5h-4.5'],
  // 아래는 보조 아이콘
  'x': ['M6 6l12 12', 'M18 6 6 18'],
  'plus': ['M12 5v14', 'M5 12h14'],
  'chevron-right': ['M9 6l6 6-6 6'],
  'external': ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
  'copy': ['M9 9h10.5a1.5 1.5 0 0 1 1.5 1.5V20a1 1 0 0 1-1 1H10.5A1.5 1.5 0 0 1 9 19.5V9z', 'M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5'],
  'note': ['M5.5 3h9l4 4v12.5a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3z', 'M8 12h8', 'M8 16h5'],
  'pause': ['fill:M6 4h3.5v16H6z', 'fill:M17 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'],
};

/**
 * 인라인 SVG 아이콘. 장식용이면 aria-hidden, label을 주면 role=img + 이름.
 * icon('check', {label:'완료', size:'sm'})
 */
export function icon(name, { label, size, className } = {}) {
  const paths = ICONS[name] || ICONS['dot'];
  const cls = ['icon', size ? `icon--${size}` : '', className || ''].filter(Boolean).join(' ');
  const svg = s('svg', { class: cls, viewBox: '0 0 24 24', focusable: 'false', 'aria-hidden': label ? null : 'true', role: label ? 'img' : null, 'aria-label': label || null, 'data-icon': name });
  for (const d of paths) {
    if (d.startsWith('fill:')) svg.append(s('path', { d: d.slice(5), class: 'icon-fill' }));
    else svg.append(s('path', { d }));
  }
  return svg;
}

/* ------------------------------------------------------------------ */
/* 시간 표시                                                            */
/* ------------------------------------------------------------------ */
const pad = n => String(n).padStart(2, '0');
const toDate = v => (v instanceof Date ? v : v ? new Date(v) : null);
/** 14:02:11 */
export function fmtTime(v) {
  const d = toDate(v); if (!d || isNaN(d)) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
/** 12월 14일 14:02 */
export function fmtDateTime(v) {
  const d = toDate(v); if (!d || isNaN(d)) return '';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** 방금 / 5분 전 / 3시간 전 / 2일 전 */
export function fmtRelative(v, now = Date.now()) {
  const d = toDate(v); if (!d || isNaN(d)) return '';
  const sec = Math.max(0, (now - d.getTime()) / 1000);
  if (sec < 45) return '방금';
  if (sec < 3600) return `${Math.round(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.round(sec / 3600)}시간 전`;
  if (sec < 86400 * 30) return `${Math.round(sec / 86400)}일 전`;
  return d.toLocaleDateString('ko-KR');
}
/** 3분 12초 / 1시간 4분 (측정값 표시용) */
export function fmtDuration(ms) {
  if (!(ms >= 0)) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m}분 ${r}초` : `${m}분`;
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh}시간 ${mm}분` : `${hh}시간`;
}
const timeEl = (v, text) => h('time', { datetime: toDate(v)?.toISOString?.() || null, class: 'num' }, text);

/* ------------------------------------------------------------------ */
/* 배지                                                                */
/* ------------------------------------------------------------------ */
const TONE_ICON = { unknown: 'help-circle', caution: 'alert-triangle', critical: 'alert-circle', active: 'dot', resolved: 'check', neutral: 'dot' };

/** 일반 배지: badge('caution', '주의') */
export function badge(tone, text, { iconName, extraClass, title } = {}) {
  return h('span', { class: ['badge', `badge--${tone}`, extraClass], title: title || null },
    icon(iconName || TONE_ICON[tone] || 'dot'), h('span', { text }));
}
/** 엔진 판정 수준 배지 (mismatch/caution/consistent/unknown) */
export function levelBadge(level) {
  const m = LEVELS[level] || LEVELS.unknown;
  return badge(m.tone, m.label, { iconName: m.icon });
}
/** 사건 상태 배지 (reported … verified) */
export function statusBadge(status) {
  const m = INCIDENT_STATUS[status] || { label: status || '알 수 없음', tone: 'unknown', icon: 'help-circle' };
  return badge(m.tone, m.label, { iconName: m.icon });
}
/** 과제 상태 배지 (todo/employee_done/verified/not_applicable) */
export function taskBadge(status) {
  const m = TASK_STATUS[status] || { label: status || '알 수 없음', tone: 'unknown', icon: 'help-circle' };
  return badge(m.tone, m.label, { iconName: m.icon });
}
/** 확실성 배지 (suspected/confirmed/potential) — 테두리 모양도 달라짐 */
export function certaintyBadge(certainty) {
  const m = CERTAINTY[certainty] || CERTAINTY.suspected;
  return badge(m.tone, m.label, { iconName: m.icon, extraClass: `badge--${certainty}` });
}
/** "훈련 시나리오 · 가상 데이터" */
export function trainingBadge(text = '훈련 시나리오 · 가상 데이터') {
  return badge('active', text, { iconName: 'shield', extraClass: 'badge--training' });
}

/* ------------------------------------------------------------------ */
/* 상태 파이프라인 (5단계)                                               */
/* ------------------------------------------------------------------ */
/**
 * pipeline(incident) 또는 pipeline('acknowledged', {times})
 * 완료 단계=체크, 현재 단계=aria-current="step", 남은 단계=점선 원.
 */
export function pipeline(incidentOrStatus, { times, compact = false, label = '처리 단계' } = {}) {
  const status = typeof incidentOrStatus === 'string' ? incidentOrStatus : incidentOrStatus?.status;
  const t = times || (typeof incidentOrStatus === 'object' ? pipelineTimes(incidentOrStatus) : {});
  const cur = INCIDENT_STATUSES.indexOf(status);
  const ol = h('ol', { class: ['pipeline', compact && 'pipeline--compact'], 'aria-label': label });
  INCIDENT_STATUSES.forEach((st, i) => {
    // 마지막 단계(검증 완료)에 도달하면 그 단계도 '완료'로 표시
    const done = i < cur || (i === cur && i === INCIDENT_STATUSES.length - 1);
    const current = i === cur && !done;
    const stateText = done ? '완료' : current ? '현재 단계' : '대기';
    ol.append(h('li', { class: ['pipeline__step', done && 'is-done', current && 'is-current'], 'aria-current': current ? 'step' : null },
      h('span', { class: 'pipeline__marker', 'aria-hidden': 'true' }, done ? icon('check') : current ? icon('dot') : null),
      h('span', { class: 'pipeline__label', text: INCIDENT_STATUS[st].short || INCIDENT_STATUS[st].label }),
      t[st] ? h('span', { class: 'pipeline__time' }, timeEl(t[st], fmtTime(t[st]).slice(0, 5))) : null,
      h('span', { class: 'visually-hidden', text: ` · ${stateText}` })));
  });
  return ol;
}

/* ------------------------------------------------------------------ */
/* 타임라인                                                             */
/* ------------------------------------------------------------------ */
const EVENT_TONE = { reported: ['active', 'alert-circle'], acknowledged: ['active', 'check'], plan_sent: ['active', 'arrow'], task_reported: ['active', 'user'], task_verified: ['resolved', 'check'], task_reopened: ['caution', 'refresh'], exposure_updated: ['caution', 'alert-triangle'], note: ['neutral', 'note'], verified: ['resolved', 'shield'] };

/**
 * 사건 이벤트 목록 → <ol class="timeline">
 * opts.nameOf(actorId) → 표시 이름, opts.describe(event) → 덮어쓸 문장
 */
export function timeline(events, { nameOf = () => '', describe } = {}) {
  const ol = h('ol', { class: 'timeline', 'aria-label': '타임라인' });
  for (const ev of events || []) {
    const [tone, ic] = EVENT_TONE[ev.type] || ['neutral', 'dot'];
    const who = nameOf(ev.actor_id);
    const text = (describe && describe(ev)) || EVENT_TYPES[ev.type]?.label || ev.type;
    const quote = ev.type === 'note' ? ev.payload?.body : ev.type === 'plan_sent' ? ev.payload?.message : ev.type === 'verified' ? ev.payload?.summary : null;
    ol.append(h('li', { class: ['timeline__item', `timeline__item--${tone}`] },
      h('span', { class: 'timeline__marker', 'aria-hidden': 'true' }, icon(ic)),
      h('div', null,
        h('div', { class: 'timeline__text' }, text),
        h('div', { class: 'timeline__meta' }, who ? `${who} · ` : '', timeEl(ev.created_at, fmtDateTime(ev.created_at))),
        quote ? h('div', { class: 'timeline__quote', text: quote }) : null)));
  }
  return ol;
}

/* ------------------------------------------------------------------ */
/* 화면 낭독기 알림 + 토스트                                              */
/* ------------------------------------------------------------------ */
let politeRegion, assertiveRegion, toastRegionEl;
/** 페이지 시작 때 한 번 불러 두면 첫 알림부터 확실히 읽힌다. */
export function ensureLiveRegions() {
  if (!politeRegion || !politeRegion.isConnected) {
    politeRegion = h('div', { class: 'visually-hidden', 'aria-live': 'polite', 'aria-atomic': 'true', 'data-before-live': 'polite' });
    document.body.append(politeRegion);
  }
  if (!assertiveRegion || !assertiveRegion.isConnected) {
    assertiveRegion = h('div', { class: 'visually-hidden', 'aria-live': 'assertive', 'aria-atomic': 'true', 'data-before-live': 'assertive' });
    document.body.append(assertiveRegion);
  }
  if (!toastRegionEl || !toastRegionEl.isConnected) {
    toastRegionEl = h('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite', 'aria-relevant': 'additions' });
    document.body.append(toastRegionEl);
  }
}
/** 화면에는 안 보이고 화면 낭독기만 읽는 알림 (예: "새 사건 1건") */
export function announce(text, { assertive = false } = {}) {
  ensureLiveRegions();
  const r = assertive ? assertiveRegion : politeRegion;
  r.textContent = '';
  setTimeout(() => { r.textContent = String(text); }, 30);
}

/**
 * 토스트: toast('보안팀에 전달했어요', {tone:'resolved'})
 * tone: active | resolved | caution | critical | unknown. 최대 2개(오래된 것부터 닫힘).
 * 마우스를 올리거나 포커스가 들어가면 자동 닫힘을 멈춘다.
 */
export function toast(message, { tone = 'active', timeout } = {}) {
  const fresh = !toastRegionEl || !toastRegionEl.isConnected;
  ensureLiveRegions();
  const region = toastRegionEl;
  let timer = null;
  const ms = timeout ?? (tone === 'critical' || tone === 'caution' ? 8000 : 4500);
  const close = () => { clearTimeout(timer); el.remove(); };
  const arm = () => { clearTimeout(timer); if (ms > 0) timer = setTimeout(close, ms); };
  const el = h('div', { class: ['toast', `toast--${tone}`], onmouseenter: () => clearTimeout(timer), onmouseleave: arm, onfocusin: () => clearTimeout(timer), onfocusout: arm },
    icon(TONE_ICON[tone] || 'dot'),
    h('div', { class: 'toast__text', text: message }),
    h('button', { class: 'btn btn--quiet btn--icon toast__close', type: 'button', 'aria-label': '알림 닫기', onclick: close }, icon('x')));
  // 휴대폰은 한 번에 하나만(겹친 알림이 엄지 영역의 주 행동을 가리지 않게), PC는 둘까지
  const max = document.documentElement.dataset.app === 'mobile' ? 1 : 2;
  const insert = () => {
    while (region.children.length >= max) region.firstElementChild.remove();
    el.dataset.at = String(Date.now());
    region.append(el); arm();
  };
  // 방금 만든 live 영역에 바로 넣으면 읽히지 않을 수 있어 한 박자 늦춘다
  if (fresh) setTimeout(insert, 60); else insert();
  return { close, el };
}

/** 화면(라우트)이 바뀌면 지난 화면의 알림을 지워요. 낡은 알림이 새 화면의 버튼을 가리지 않게. */
export function clearToasts({ olderThan = 400 } = {}) {
  if (!toastRegionEl || !toastRegionEl.isConnected) return;
  const now = Date.now();
  // 방금 띄운 알림(화면을 옮기며 보낸 결과 알림)은 남겨요
  for (const t of [...toastRegionEl.children]) if (now - Number(t.dataset.at || 0) > olderThan) t.remove();
}

/* ------------------------------------------------------------------ */
/* 모달 / 드로어 (<dialog>)                                              */
/* ------------------------------------------------------------------ */
/**
 * openDialog({title, body, actions:[{label, variant, value, onClick, autofocus}], kind:'modal'|'drawer', onClose})
 * → {el, body, close(value)}. Esc와 닫기 버튼으로 닫히고, 닫히면 열었던 요소로 포커스가 돌아간다.
 * onClick이 false를 돌려주면 닫지 않는다.
 */
export function openDialog({ title, body, actions = [], kind = 'modal', onClose, closeLabel = '닫기', dismissible = true } = {}) {
  const opener = document.activeElement;
  const titleId = uid('dlg');
  const dlg = h('dialog', { class: kind, 'aria-labelledby': titleId });
  const bodyEl = h('div', { class: 'modal__body' }, body);
  const close = (value = '') => { if (dlg.open) dlg.close(value); };
  dlg.append(
    h('div', { class: 'modal__header' },
      h('h2', { class: 'modal__title', id: titleId, text: title || '' }),
      dismissible ? h('button', { type: 'button', class: 'btn btn--quiet btn--icon', 'aria-label': closeLabel, onclick: () => close('dismiss') }, icon('x')) : null),
    bodyEl,
    actions.length ? h('div', { class: 'modal__footer' }, actions.map(a => h('button', {
      type: 'button',
      class: ['btn', `btn--${a.variant || 'secondary'}`],
      autofocus: a.autofocus || null,
      onclick: async e => {
        const r = a.onClick ? await a.onClick(e) : undefined;
        if (r !== false) close(a.value ?? a.label);
      },
    }, a.label))) : null);
  if (!dismissible) dlg.addEventListener('cancel', e => e.preventDefault());
  // 바깥(배경) 누르면 닫기 — 드로어·모달 공통
  dlg.addEventListener('click', e => { if (dismissible && e.target === dlg) close('dismiss'); });
  dlg.addEventListener('close', () => {
    dlg.remove();
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    onClose && onClose(dlg.returnValue);
  });
  document.body.append(dlg);
  dlg.showModal();
  return { el: dlg, body: bodyEl, close };
}
/** 오른쪽(휴대폰은 아래) 드로어 */
export const openDrawer = opts => openDialog({ ...opts, kind: 'drawer' });
/** 확인 창 → Promise<boolean> */
export function confirmDialog({ title, message, confirmLabel = '확인', cancelLabel = '취소', danger = false } = {}) {
  return new Promise(resolve => {
    let ok = false;
    openDialog({
      title,
      body: h('p', { text: message || '' }),
      actions: [
        { label: cancelLabel, variant: 'secondary', value: 'cancel' },
        { label: confirmLabel, variant: danger ? 'danger-quiet' : 'primary', value: 'ok', autofocus: true, onClick: () => { ok = true; } },
      ],
      onClose: () => resolve(ok),
    });
  });
}

/* ------------------------------------------------------------------ */
/* 선택 컨트롤                                                          */
/* ------------------------------------------------------------------ */
/**
 * 여러 개 선택 칩: chipGroup({label, options:[{value,label}], value:[], onChange, exclusive:'none'})
 * exclusive 값(예: '없음')을 고르면 다른 선택이 풀리고, 다른 것을 고르면 exclusive가 풀린다.
 */
export function chipGroup({ label, options, value = [], onChange, exclusive } = {}) {
  let cur = new Set(value);
  const wrap = h('div', { class: 'chips', role: 'group', 'aria-label': label || null });
  const btns = options.map(o => h('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(cur.has(o.value)), dataset: { value: o.value },
    onclick: () => {
      if (cur.has(o.value)) cur.delete(o.value);
      else {
        if (exclusive != null && o.value === exclusive) cur = new Set();
        else if (exclusive != null) cur.delete(exclusive);
        cur.add(o.value);
      }
      sync(); onChange && onChange([...cur]);
    },
  }, icon('check', { size: 'sm', className: 'chip__check' }), o.label));
  const sync = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(cur.has(options[i].value))));
  wrap.append(...btns);
  return { el: wrap, get value() { return [...cur]; }, set value(v) { cur = new Set(v); sync(); } };
}

// 라디오 그룹 공통: 화살표 키로 이동(로빙 tabindex)
function radioGroup({ label, options, value, onChange, groupClass, optClass, render }) {
  let cur = value;
  const wrap = h('div', { class: groupClass, role: 'radiogroup', 'aria-label': label || null });
  const btns = options.map(o => h('button', {
    type: 'button', role: 'radio', class: optClass, dataset: { value: o.value },
    onclick: () => pick(o.value, true),
    onkeydown: e => {
      const i = options.findIndex(x => x.value === o.value);
      const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (k) { e.preventDefault(); const n = (i + k + options.length) % options.length; pick(options[n].value, true); btns[n].focus(); }
    },
  }, render(o)));
  function sync() {
    const any = options.some(o => o.value === cur);
    btns.forEach((b, i) => {
      const on = options[i].value === cur;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on || (!any && i === 0) ? 0 : -1;
    });
  }
  function pick(v, fire) { cur = v; sync(); if (fire && onChange) onChange(v); }
  wrap.append(...btns); sync();
  return { el: wrap, get value() { return cur; }, set value(v) { pick(v, false); } };
}
/** 세그먼트(하나만 선택): segmented({label, options:[{value,label}], value, onChange, block}) */
export function segmented({ label, options, value, onChange, block = false } = {}) {
  return radioGroup({ label, options, value, onChange, groupClass: ['seg', block && 'seg--block'].filter(Boolean).join(' '), optClass: 'seg__opt', render: o => [icon('check', { size: 'sm' }), o.label] });
}
/** 큰 선택지 목록: choiceList({label, options:[{value,title|label,desc,icon}], value, onChange}) — engine.intentOptions()를 그대로 넣어도 된다 */
export function choiceList({ label, options, value, onChange } = {}) {
  return radioGroup({
    label, options, value, onChange, groupClass: 'choices', optClass: 'choice',
    render: o => [
      icon(o.icon || 'dot', { size: 'lg' }),
      h('span', null, h('span', { class: 'choice__title', text: o.title ?? o.label ?? String(o.value) }), o.desc ? h('span', { class: 'choice__desc', text: o.desc }) : null),
      icon('check', { className: 'choice__check' }),
    ],
  });
}

/* ------------------------------------------------------------------ */
/* 빈 상태 / 로딩 / 오류 / 오프라인 / 띠                                  */
/* ------------------------------------------------------------------ */
export function emptyState({ title, body, action, iconName = 'dot' } = {}) {
  return h('div', { class: 'state-block' }, icon(iconName), h('p', { class: 'state-block__title', text: title || '아직 없어요' }),
    body ? h('p', { class: 'state-block__body', text: body }) : null, action || null);
}
export function errorState({ title = '불러오지 못했어요', body, onRetry, retryLabel = '다시 시도' } = {}) {
  return h('div', { class: 'state-block state-block--error', role: 'alert' }, icon('alert-circle'),
    h('p', { class: 'state-block__title', text: title }), body ? h('p', { class: 'state-block__body', text: body }) : null,
    onRetry ? h('button', { type: 'button', class: 'btn btn--secondary', onclick: onRetry }, icon('refresh'), retryLabel) : null);
}
export function offlineState({ body = '연결되면 자동으로 최신 내용을 가져와요. 지금 보이는 내용은 마지막으로 받은 것이에요.' } = {}) {
  return h('div', { class: 'state-block state-block--offline' }, icon('wifi-off'), h('p', { class: 'state-block__title', text: '오프라인' }), h('p', { class: 'state-block__body', text: body }));
}
/** 움직이지 않는 자리 표시 */
export function skeleton({ lines = 3, label = '불러오는 중' } = {}) {
  return h('div', { class: 'skeleton', role: 'status', 'aria-label': label },
    Array.from({ length: lines }, () => h('div', { class: 'skeleton__line', 'aria-hidden': 'true' })));
}
/** 화면 위 띠: banner('mock') · banner('training') · banner('offline') · banner('info', '문구') */
export function banner(kind, text) {
  const preset = {
    mock: ['desktop', '백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만'],
    training: ['shield', '훈련 시나리오 · 가상 데이터'],
    offline: ['wifi-off', '오프라인 · 보고는 기기에 보관했다가 연결되면 보내요'],
    not_ready: ['clock', '서버 준비 중 · 백업 시연 모드로 계속할 수 있어요'],
  }[kind] || ['help-circle', ''];
  return h('div', { class: ['banner', `banner--${kind}`], role: kind === 'offline' ? 'status' : null }, icon(preset[0]), h('span', { text: text || preset[1] }));
}

/* ------------------------------------------------------------------ */
/* 연결 상태 표시 · 저장 상태 표시                                         */
/* ------------------------------------------------------------------ */
const CONN = {
  live: ['dot', '실시간 연결됨'],
  ready: ['check', '서버 연결됨 · 실시간 구독 전'],
  connecting: ['refresh', '연결 중…'],
  offline: ['wifi-off', '오프라인'],
  error: ['alert-circle', '연결 오류'],
  not_ready: ['clock', '서버 준비 중'],
  mock: ['desktop', '백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만'],
};
/**
 * 연결 상태 표시: const c = connIndicator(); be.onStatus(c.update)
 * "실시간 연결됨 · 마지막 동기화 14:02:11 · 전송 대기 1건"
 * 상태 문구만 aria-live로 읽히고, 동기화 시각은 바뀔 때마다 읽지 않는다.
 */
export function connIndicator({ compact = false } = {}) {
  let ic = icon('refresh', { size: 'sm' });
  const state = h('span', { class: 'conn__state', role: 'status', 'aria-live': 'polite' });
  const sync = h('span', { class: 'conn__sync' });
  const pend = h('span', { class: 'conn__pending' });
  const el = h('span', { class: 'conn', 'data-conn': 'connecting' }, ic, state, sync, pend);
  let last = {};
  function update(st = {}) {
    const conn = st.conn || 'connecting';
    const [iconName, text] = CONN[conn] || CONN.connecting;
    if (conn !== last.conn) {
      el.dataset.conn = conn;
      const next = icon(iconName, { size: 'sm' });
      ic.replaceWith(next); ic = next;
    }
    if (state.textContent !== text) state.textContent = text;
    sync.textContent = !compact && st.lastSyncAt && conn !== 'mock' ? ` · 마지막 동기화 ${fmtTime(st.lastSyncAt)}` : '';
    pend.textContent = st.pending ? ` · 전송 대기 ${st.pending}건` : '';
    el.title = [text, sync.textContent, pend.textContent].join('');
    last = { ...st, conn };
  }
  update({ conn: 'connecting' });
  return { el, update };
}

const SAVE = {
  idle: [null, ''],
  saving: ['refresh', '저장 중…'],
  saved: ['check', '서버에 저장됨'],
  pending: ['clock', '전송 대기 · 연결되면 자동으로 보내요'],
  failed: ['alert-circle', '보내지 못했어요'],
};
/**
 * 저장 상태: const sv = saveState(); sv.set('saving') → 'saved' | 'pending' | 'failed'(onRetry)
 * 서버가 받지 않은 것은 절대 'saved'로 표시하지 않는다(규칙 0.7) — 호출하는 쪽 책임.
 */
export function saveState() {
  const el = h('span', { class: 'save-state', role: 'status', 'aria-live': 'polite', 'data-state': 'idle' });
  function set(st, { onRetry, message } = {}) {
    const [ic, text] = SAVE[st] || SAVE.idle;
    el.dataset.state = st;
    replace(el, ic ? icon(ic, { size: 'sm' }) : null, h('span', { text: message || text }),
      st === 'failed' && onRetry ? h('button', { type: 'button', class: 'btn btn--quiet btn--sm', onclick: onRetry }, icon('refresh', { size: 'sm' }), '다시 시도') : null);
  }
  return { el, set };
}

/**
 * 브랜드 표시(앱 상단): 인라인 심볼 + 글자 워드마크. 색은 CSS 토큰을 따르므로 다크 테마에서도 보인다.
 * brandMark({ href:'./', label:'BEFORE Command' }) → <a class="brand"> (href 없으면 <span>)
 * 이미지 파일이 필요하면 shared/brand/wordmark.svg(밝은 배경) · wordmark-inverse.svg(어두운 배경)를 쓴다.
 */
export function brandMark({ href, label = 'BEFORE', word = 'BEFORE', sub } = {}) {
  const mark = s('svg', { class: 'brand__symbol', viewBox: '0 0 64 64', focusable: 'false', 'aria-hidden': 'true' },
    s('rect', { class: 'brand__bar', x: 13, y: 12, width: 9, height: 40, rx: 2.5 }),
    s('circle', { class: 'brand__dot', cx: 42, cy: 32, r: 10 }));
  const kids = [mark, h('span', { class: 'brand__word', text: word }), sub ? h('span', { class: 'brand__sub', text: sub }) : null];
  return href ? h('a', { class: 'brand', href, 'aria-label': label }, ...kids) : h('span', { class: 'brand', role: 'img', 'aria-label': label }, ...kids);
}

/* ------------------------------------------------------------------ */
/* 기타: 복사, 햅틱, 음성 읽기                                            */
/* ------------------------------------------------------------------ */
/** 클립보드 복사 → Promise<boolean> */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(String(text)); return true; } catch { return false; }
}
/** 지원 기기에서만 짧은 진동(계획 도착·저장 성공) */
export function haptic(ms = 15) {
  try { if (navigator.vibrate && !matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(ms); } catch { /* 지원 안 함 */ }
}
// 음성 읽기 — ported from legacy/before-prototype (speak(): ko-KR 목소리 우선, 이전 발화 취소)
export const canSpeak = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
export function speak(text, { rate = 1.0 } = {}) {
  if (!canSpeak() || !text) return false;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text));
    u.lang = 'ko-KR'; u.rate = rate;
    const v = speechSynthesis.getVoices().find(x => /^ko/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
    return true;
  } catch { return false; }
}
export function stopSpeaking() { try { speechSynthesis.cancel(); } catch { /* 없음 */ } }

/** 테마 바꾸기: 'light' | 'dark' | null(시스템) */
export function setTheme(theme) {
  const root = document.documentElement;
  if (theme) root.dataset.theme = theme; else delete root.dataset.theme;
}
