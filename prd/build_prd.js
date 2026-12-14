#!/usr/bin/env node
/* =====================================================================
   BEFORE 최종 제품 기획서(PRD) 생성기
   - 출력: prd/dist/BEFORE_PRD.docx, prd/dist/index.html
   - 결과 의존 섹션(24 인수 기준, 25 QA, 26 배포 확인, 29 한계)과 요약의 검증 현황은
     빌드 시점에 reports/results.json에서 읽어 만든다. 파일이 없거나 status가 not_run이면
     숫자 대신 '미검증'을 쓴다. 이 스크립트는 results.json을 만들거나 고치지 않는다.
   - 결정적(deterministic): 현재 시각을 쓰지 않는다. 같은 입력이면 같은 내용.
   - 양식: prd/reference/hanbeonde_prd_build.js(한번더 PRD)의 표·콜아웃·표지 구성을 계승하고
     색은 BEFORE 토큰(shared/tokens.css)으로 바꿨다.
   실행: node prd/build_prd.js   (PDF 변환까지는 bash prd/build.sh)
   ===================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, HeadingLevel, BorderStyle, Footer, Header, PageNumber, ExternalHyperlink,
  LevelFormat, TableLayoutType, TabStopType, Tab,
} = require('docx');

const ROOT = path.resolve(__dirname, '..');
const DIST = process.env.PRD_OUT ? path.resolve(process.env.PRD_OUT) : path.join(__dirname, 'dist'); // PRD_OUT: 시험용 출력 경로
const DOC_VERSION = 'v3.0';
const DOC_DATE = '2026-12-14';

/* ------------------------------------------------------------------ */
/* 결과 파일                                                            */
/* ------------------------------------------------------------------ */
const RESULTS_ENV = process.env.PRD_RESULTS || process.env.RESULTS_PATH; // PRD_RESULTS 또는 RESULTS_PATH: 시험용 경로 덮어쓰기
const RESULTS_PATH = RESULTS_ENV ? path.resolve(RESULTS_ENV) : path.join(ROOT, 'reports', 'results.json');
let R = null; let R_NOTE = '';
if (fs.existsSync(RESULTS_PATH)) {
  try { R = JSON.parse(fs.readFileSync(RESULTS_PATH, 'utf8')); }
  catch (e) { R = null; R_NOTE = 'reports/results.json을 읽지 못함(형식 오류) — 모든 결과를 미검증으로 표시'; }
} else { R_NOTE = 'reports/results.json 없음 — 모든 결과를 미검증으로 표시'; }
const R_UPDATED = (R && R.updated_at) ? String(R.updated_at) : '기록 없음';
if (RESULTS_ENV) R_NOTE = (R_NOTE ? R_NOTE + ' / ' : '') + '시험용 결과 파일로 빌드됨(' + path.basename(RESULTS_PATH) + ') — 배포본이 아님';
// 결과 파일 형식 관용 처리: 팀마다 쓰는 표기가 달라도 같은 뜻이면 같은 결과로 읽는다(숫자는 만들지 않는다).
const normStatus = st => {
  const s = String(st === undefined || st === null ? '' : st).trim().toLowerCase();
  if (['pass', 'passed', 'ok', 'success', 'green'].includes(s)) return 'pass';
  if (['fail', 'failed', 'error', 'red'].includes(s)) return 'fail';
  return s ? 'not_run' : '';
};
const toNum = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
if (R && Array.isArray(R.suites)) R.suites = R.suites.filter(Boolean).map(x => ({ ...x, status: normStatus(x.status), passed: toNum(x.passed), total: toNum(x.total) }));
if (R && Array.isArray(R.live)) R.live = { urls: R.live };
else if (R && R.live && !Array.isArray(R.live.urls) && typeof R.live === 'object') {
  const { checked_at, ...rest } = R.live; // {"https://…": 200} 형태
  const urls = Object.entries(rest).filter(([k]) => /^https?:\/\//.test(k)).map(([url, v]) => ({ url, status: (v && typeof v === 'object') ? v.status : v }));
  R.live = { checked_at, urls };
}
if (R && R.rubric) {
  const rb = R.rubric;
  let items = Array.isArray(rb) ? rb : Array.isArray(rb.items) ? rb.items
    : Object.entries(rb).filter(([k]) => !['total', 'note', 'evaluated_at'].includes(k)).map(([name, v]) => (v && typeof v === 'object') ? { name, ...v } : { name, score: v });
  items = items.filter(Boolean).map(i => ({ ...i, score: toNum(i.score) }));
  const total = toNum(Array.isArray(rb) ? NaN : rb.total);
  R.rubric = { ...(Array.isArray(rb) ? {} : rb), items, total };
}

// 시험 묶음의 고정 ID(T#). results.json에 없는 묶음은 '미검증'.
const SUITES = [
  { t: 'T1', id: 'unit', name: '엔진·상태 전이·백업 모드 단위 시험', env: 'node --test', evidence: 'tests/unit/' },
  { t: 'T2', id: 'db_local', name: 'DB 권한·상태 전이 (로컬 PostgreSQL + Supabase 스텁)', env: 'local postgres', evidence: 'tests/db/rls_v3_test.py' },
  { t: 'T3', id: 'db_live', name: '실서버 보안 시험 (Supabase, publishable 키)', env: 'Supabase', evidence: 'tests/db/live_v3_security.py' },
  { t: 'T4', id: 'e2e_mobile', name: 'Mobile 화면·접근성 시험 (백업 모드)', env: 'Playwright', evidence: 'tests/e2e/mobile_mock.js' },
  { t: 'T5', id: 'e2e_command', name: 'Command 화면·접근성 시험 (백업 모드)', env: 'Playwright', evidence: 'tests/e2e/command_mock.js' },
  { t: 'T6', id: 'e2e_cross', name: 'PC·휴대폰 통합 흐름 (백업 모드)', env: 'Playwright', evidence: 'tests/e2e/before_mock.js' },
  { t: 'T7', id: 'e2e_live', name: '실서버 PC·휴대폰 양방향 동기화', env: 'Supabase + GitHub Pages', evidence: 'tests/e2e/before_live.js' },
  { t: 'T8', id: 'v1_live', name: '이전 버전(한번더 v1) 실서버 회귀', env: 'Supabase', evidence: 'app/tests/' },
  { t: 'T9', id: 'live', name: '공개 주소 접속 확인', env: 'HTTP', evidence: 'results.json live' },
  { t: 'T10', id: 'secrets', name: '비밀 정보 노출 검사', env: 'tools/check_secrets.sh', evidence: 'tools/check_secrets.sh' },
  { t: 'T11', id: 'usability', name: '사용자 실증(처음 쓰는 사람의 과제 수행)', env: '향후 계획', evidence: '미계획(향후)' },
  { t: 'T12', id: 'device_manual', name: '실기기 수동 확인(PWA 설치·두 기기 시연)', env: '실기기', evidence: '수동 기록' },
];
// results.json에만 있는 추가 묶음은 T13부터
if (R && Array.isArray(R.suites)) {
  let n = SUITES.length;
  R.suites.forEach(s => { if (s && s.id && !SUITES.find(x => x.id === s.id)) SUITES.push({ t: 'T' + (++n), id: s.id, name: s.name || s.id, env: s.env || '', evidence: s.evidence || '' }); });
}
const SUITE_BY_ID = Object.fromEntries(SUITES.map(s => [s.id, s]));
const tOf = id => (SUITE_BY_ID[id] ? SUITE_BY_ID[id].t : id);

const LIVE_URLS = [
  ['https://ovisofficial.github.io/before-security/', '소개 웹사이트'],
  ['https://ovisofficial.github.io/before-security/start/', '시연 진입'],
  ['https://ovisofficial.github.io/before-security/m/', 'BEFORE Mobile'],
  ['https://ovisofficial.github.io/before-security/command/', 'BEFORE Command'],
  ['https://ovisofficial.github.io/before-security/deck/', 'HTML 발표'],
  ['https://ovisofficial.github.io/before-security/prd/', '최종 기획서'],
  ['https://ovisofficial.github.io/before-security/v1/', '한번더 v1(보존)'],
  ['https://thriving-buttercream-0cd4a5.netlify.app/', 'Netlify(기존 제출 주소)'],
];
const normUrl = u => String(u || '').trim().replace(/\/+$/, '');
function liveStatus(url) {
  const list = R && R.live && Array.isArray(R.live.urls) ? R.live.urls : [];
  const hit = list.find(x => x && normUrl(x.url) === normUrl(url));
  if (!hit || hit.status === null || hit.status === undefined || hit.status === '' || hit.status === 'not_run') return { label: '미검증', kind: 'unknown' };
  const st = hit.status;
  if (typeof st === 'number' || /^\d{3}$/.test(String(st))) {
    const c = Number(st);
    return c >= 200 && c < 400 ? { label: `접속됨 (HTTP ${c})`, kind: 'pass' } : { label: `실패 (HTTP ${c})`, kind: 'fail' };
  }
  const s = String(st).toLowerCase();
  if (['ok', 'pass', 'passed', 'up'].includes(s)) return { label: '접속됨', kind: 'pass' };
  return { label: `실패 (${st})`, kind: 'fail' };
}
function suiteResult(id) {
  if (id === 'live') {
    const list = R && R.live && Array.isArray(R.live.urls) ? R.live.urls : [];
    if (!list.length) return { label: '미검증', kind: 'unknown' };
    const gh = LIVE_URLS.filter(([u]) => u.includes('github.io')).map(([u]) => liveStatus(u));
    if (gh.some(x => x.kind === 'fail')) return { label: '실패(일부 주소)', kind: 'fail' };
    if (gh.every(x => x.kind === 'pass')) return { label: '통과(GitHub Pages 경로 전체)', kind: 'pass' };
    return { label: '일부만 확인', kind: 'partial' };
  }
  const s = R && Array.isArray(R.suites) ? R.suites.find(x => x && x.id === id) : null;
  if (!s || !s.status || s.status === 'not_run') return { label: '미검증', kind: 'unknown' };
  const hasNum = Number.isFinite(s.passed) && Number.isFinite(s.total);
  const num = hasNum ? ` ${s.passed}/${s.total}` : '';
  if (s.status === 'pass' && (!hasNum || s.passed === s.total)) return { label: '통과' + num, kind: 'pass' };
  if (s.status === 'pass' || s.status === 'fail') return { label: '실패' + num, kind: 'fail' };
  return { label: '미검증', kind: 'unknown' };
}
function combine(ids) {
  const rs = ids.map(suiteResult);
  if (!ids.length) return { label: '시험 없음(향후)', kind: 'unknown' };
  if (rs.some(r => r.kind === 'fail')) return { label: '실패 있음', kind: 'fail' };
  if (rs.every(r => r.kind === 'pass')) return { label: '충족', kind: 'pass' };
  if (rs.some(r => r.kind === 'pass' || r.kind === 'partial')) return { label: '부분 검증', kind: 'partial' };
  return { label: '미검증', kind: 'unknown' };
}
const suiteMeta = id => (R && Array.isArray(R.suites) ? R.suites.find(x => x && x.id === id) : null) || {};

/* ------------------------------------------------------------------ */
/* 스타일 (BEFORE 토큰)                                                 */
/* ------------------------------------------------------------------ */
const FONT = 'Malgun Gothic';
const W = 9638; // A4, 여백 2cm
const INK = '121417', INK7 = '2B2F36', GRAY = '5A616B', LINE = 'D3D8DE', LIGHT = 'F1F3F6';
const CLAR = '2F54D9', CLAR_BG = 'E8EDFF';
const CAUT = '9A5B00', CAUT_BG = 'FFF3DF', CRIT = 'B42318', CRIT_BG = 'FDECEA', RES = '1E7A4C', RES_BG = 'E7F4EC', UNK_BG = 'F1F2F4';
const KIND_STYLE = {
  pass: { color: RES, fill: RES_BG, mark: '✓ ' },
  fail: { color: CRIT, fill: CRIT_BG, mark: '! ' },
  partial: { color: CAUT, fill: CAUT_BG, mark: '△ ' },
  unknown: { color: GRAY, fill: UNK_BG, mark: '? ' },
};
const chip = r => ({ t: KIND_STYLE[r.kind].mark + r.label, color: KIND_STYLE[r.kind].color, fill: KIND_STYLE[r.kind].fill, bold: true });

function runs(text, base = {}) {
  const out = [];
  String(text).split(/(\*\*[^*]+\*\*)/).forEach(seg => {
    if (!seg) return;
    if (seg.startsWith('**') && seg.endsWith('**')) out.push(new TextRun({ text: seg.slice(2, -2), bold: true, ...base }));
    else out.push(new TextRun({ text: seg, ...base }));
  });
  return out;
}
const P = (t, o = {}) => new Paragraph({ children: runs(t, o.run || {}), spacing: { after: 110, line: 300 }, ...(o.p || {}) });
const SMALL = t => new Paragraph({ children: runs(t, { size: 17, color: GRAY }), spacing: { after: 80, line: 260 } });
const H1 = (num, t, en) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, keepNext: true,
  children: [new TextRun({ text: num + '  ', color: CLAR }), new TextRun(t), ...(en ? [new TextRun({ text: '  ' + en, color: GRAY, size: 22, bold: false })] : [])] });
const H1nb = t => new Paragraph({ heading: HeadingLevel.HEADING_1, keepNext: true, children: [new TextRun(t)] });
const H1pb = t => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, keepNext: true, children: [new TextRun(t)] });
const H2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, keepNext: true, children: [new TextRun(t)] });
const LEAD = t => P(t, { run: { color: GRAY } });
const BUL = t => new Paragraph({ numbering: { reference: 'bul', level: 0 }, children: runs(t), spacing: { after: 60, line: 280 } });

const border = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const borders = { top: border, bottom: border, left: border, right: border };
// 셀 내용: 문자열 또는 {t, color, fill, bold}
function cell(content, width, head = false, fill) {
  const c = (content && typeof content === 'object') ? content : { t: content };
  const lines = String(c.t === undefined || c.t === null ? '' : c.t).split('\n');
  const base = head ? { bold: true, color: 'FFFFFF', size: 18 } : { size: 18, ...(c.color ? { color: c.color } : {}), ...(c.bold ? { bold: true } : {}) };
  return new TableCell({
    borders, width: { size: width, type: WidthType.DXA },
    shading: { fill: c.fill || fill || (head ? INK7 : 'FFFFFF'), type: ShadingType.CLEAR, color: 'auto' },
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: lines.map(l => new Paragraph({ spacing: { after: 10, line: 250 }, children: runs(l, base) })),
  });
}
function T(fr, head, rows, opt = {}) {
  const sum = fr.reduce((a, b) => a + b, 0);
  const ws = fr.map(f => Math.floor(W * f / sum)); ws[ws.length - 1] += W - ws.reduce((a, b) => a + b, 0);
  const trs = [];
  if (head) trs.push(new TableRow({ tableHeader: true, cantSplit: true, children: head.map((h, i) => cell(h, ws[i], true)) }));
  rows.forEach(r => trs.push(new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, ws[i], false, i === 0 && opt.firstCol !== false ? LIGHT : undefined)) })));
  return [new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: ws, layout: TableLayoutType.FIXED, rows: trs }),
    new Paragraph({ spacing: { after: 90 }, children: [] })];
}
function BOX(lines, fill = CLAR_BG, edge = CLAR) {
  const b = { style: BorderStyle.SINGLE, size: 4, color: fill };
  return [new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [W], layout: TableLayoutType.FIXED, rows: [new TableRow({ cantSplit: true, children: [
    new TableCell({ width: { size: W, type: WidthType.DXA }, shading: { fill, type: ShadingType.CLEAR, color: 'auto' },
      borders: { top: b, bottom: b, right: b, left: { style: BorderStyle.SINGLE, size: 24, color: edge } },
      margins: { top: 110, bottom: 110, left: 200, right: 160 },
      children: lines.map(l => new Paragraph({ spacing: { after: 60, line: 285 }, children: runs(l) })) })] })] }),
    new Paragraph({ spacing: { after: 100 }, children: [] })];
}
const CAUTION = lines => BOX(lines, CAUT_BG, CAUT);
const NOTE = lines => BOX(lines, CLAR_BG, CLAR);
const OK = lines => BOX(lines, RES_BG, RES);
const exists = rel => fs.existsSync(path.join(ROOT, rel));
const readRel = rel => { try { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch (e) { return ''; } };
const mdPlain = t => String(t).replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
// 마크다운 문서에서 제목이 re와 맞는 '## ' 절의 글머리표를 읽는다(빌드 때마다 다시 읽어 문서와 어긋나지 않게).
function mdBullets(rel, re) {
  const lines = readRel(rel).split('\n'); const out = []; let on = false;
  for (const l of lines) {
    if (/^##\s/.test(l)) { on = re.test(l); continue; }
    if (!on) continue;
    if (/^- /.test(l)) out.push(l.slice(2));
    else if (/^\s+\S/.test(l) && out.length) out[out.length - 1] += ' ' + l.trim();
  }
  return out.map(mdPlain).filter(Boolean);
}
// research/competitors.md §5 커버리지 매트릭스(표)를 그대로 읽는다. 없으면 null.
function competitorMatrix() {
  const lines = readRel('research/competitors.md').split('\n');
  const i = lines.findIndex(l => /^##\s*5\./.test(l) && l.includes('매트릭스'));
  if (i < 0) return null;
  const rows = [];
  for (let j = i + 1; j < lines.length; j++) {
    const l = lines[j];
    if (/^##\s/.test(l)) break;
    if (!/^\|/.test(l) || /^\|\s*-/.test(l) || l.includes('| PREVENT |')) continue;
    const cells = l.split('|').slice(1, -1).map(c => c.trim());
    if (cells.length >= 6) rows.push(cells.slice(0, 6));
  }
  return rows.length ? rows : null;
}

const C = [];
const add = (...xs) => xs.flat().forEach(x => C.push(x));

/* ------------------------------------------------------------------ */
/* 추적 데이터: 문제 → 근거 → 요구 → 원칙 → 기능 → 기준 → 시험           */
/* ------------------------------------------------------------------ */
const PROBLEMS = [
  { id: 'P1', name: '판단 피로', en: 'Decision Fatigue', def: '반복되는 승인·인증·알림 때문에 사용자가 충분히 검토하지 않고 누른다.', where: '로그인 승인 푸시, 인증번호 요구, 동의 화면', ev: ['E1', 'E2', 'E3', 'E4', 'E5', 'E6'], mod: 'PREVENT' },
  { id: 'P2', name: '정보 비대칭', en: 'Information Asymmetry', def: '사용자는 자신이 허용하는 권한·동의·인증의 기술적 결과를 알기 어렵다.', where: '앱 권한(접근성·SMS·기기 관리자), 전체 동의, 원격제어 앱 설치 유도', ev: ['E6', 'E7', 'E8'], mod: 'PREVENT' },
  { id: 'P3', name: '대응의 파편화', en: 'Response Fragmentation', def: '사고 뒤 금융·통신·수사·개인정보 창구가 흩어져 무엇부터 할지 모른다.', where: '112·1394·1332·118, 은행·카드사, 정부24, 명의도용 방지', ev: ['E9', 'E10', 'E11', 'E12', 'E26'], mod: 'RESPOND' },
  { id: 'P4', name: '협업의 단절', en: 'Collaboration Gap', def: '직원이 가진 첫 신호가 보안 담당자에게 닿지 않거나, 닿아도 후속 조치가 이어지지 않는다.', where: '클릭 후 미신고, 메신저·구두 전달, 조치 여부 불명', ev: ['E12', 'E13', 'E14', 'E15', 'E16'], mod: 'RECOVER' },
  { id: 'P5', name: '피해의 연쇄성', en: 'Cascading Risk', def: '하나의 승인·계정·키가 기업 내부 정보, 고객 개인정보, 금융·사회적 신뢰로 번질 수 있다.', where: '계정 탈취 → 내부망 → 고객 정보, 서명키·인증서 오남용', ev: ['E16', 'E17', 'E18', 'E19', 'E20', 'E21', 'E27'], mod: 'UNDERSTAND' },
];
const EVID = [
  { id: 'E1', p: 'P1', y: '2016', lv: '공식', claim: 'NIST 연구진: 감당할 수 있는 것보다 많은 보안 결정을 요구받으면 보안 피로가 생기고 체념·위험 행동으로 이어짐(40명 면접, 질적 연구). 권고: 결정 수 줄이기·옳은 행동 쉽게·일관된 구조', src: 'NIST', url: 'https://www.nist.gov/news-events/news/2016/10/security-fatigue-can-cause-computer-users-feel-hopeless-and-act-recklessly' },
  { id: 'E2', p: 'P1', y: '2022', lv: '공식', claim: 'Uber 침해: 협력사 직원 비밀번호 탈취 후 반복 로그인 승인 요청 → 직원이 결국 승인', src: 'Uber Newsroom', url: 'https://www.uber.com/newsroom/security-update/' },
  { id: 'E3', p: 'P1', y: '2022', lv: '공식', claim: 'CISA 팩트시트: MFA 피로(푸시 폭탄) 대응으로 숫자 일치 권고, 모르는 승인 요청 신고 안내', src: 'CISA', url: 'https://www.cisa.gov/sites/default/files/publications/fact-sheet-implement-number-matching-in-mfa-applications-508c.pdf' },
  { id: 'E4', p: 'P1', y: '2023', lv: '공식', claim: 'Microsoft Authenticator 모든 푸시에 숫자 일치 적용(2023.5.8), 관리자가 끌 수 없음', src: 'Microsoft Learn', url: 'https://learn.microsoft.com/en-gb/entra/identity/authentication/how-to-mfa-number-match' },
  { id: 'E5', p: 'P1', y: '2022~2023', lv: '복수', claim: 'Microsoft가 관측한 MFA 피로 공격 하루 약 6,000건(Digital Defense Report 2023)', src: 'Microsoft', url: 'https://news.microsoft.com/en-cee/2023/10/12/microsoft-issued-annual-digital-defense-report-espionage-fuels-global-cyberattacks/' },
  { id: 'E6', p: 'P1·P2', y: '2025 조사', lv: '복수', claim: '개인정보위 「2025 개인정보보호 및 활용조사」: 동의 내용을 확인한다 성인 54.4%·청소년 47.7%, 권리 인지 성인 37.4%, 민간기업 유출 대응 매뉴얼 보유 5%', src: '개인정보보호위원회(뉴시스 등 보도)', url: 'https://www.newsis.com/view/NISX20260417_0003595755' },
  { id: 'E7', p: 'P2', y: '2025', lv: '복수', claim: '금감원 소비자경보(2025.2.13 경고 상향): 공식 앱스토어의 원격제어 앱 설치를 유도해 휴대폰 장악', src: '금융감독원(뉴스1·파이낸셜뉴스 보도)', url: 'https://www.news1.kr/amp/finance/financial-policy/5689005' },
  { id: 'E8', p: 'P2', y: '현행', lv: '공식', claim: '정보통신망법 제22조의2: 접근권한은 알아볼 수 있게 고지·동의, 동의하지 않아도 된다는 사실 고지', src: '찾기쉬운 생활법령정보', url: 'https://www.easylaw.go.kr/CSA/template/hwp/csm/1650/2-2-3-6/parsed/content.view.html' },
  { id: 'E9', p: 'P3', y: '2023', lv: '공식', claim: '국무조정실(2023.9.26): 피해신고 112·지급정지 1332·범행수단 차단 118로 나뉘어 있던 창구를 통합신고·대응센터로 일원화', src: '국무조정실 보도자료', url: 'https://m.korea.kr/briefing/pressReleaseView.do?newsId=156592542' },
  { id: 'E10', p: 'P3', y: '2025', lv: '공식', claim: '보이스피싱 근절 종합대책(2025.8.28): 대응 거버넌스 개편, 통합대응단 24시간, 범행 번호 10분 내 긴급 차단', src: '금융위원회', url: 'https://fsc.go.kr/no010101/85186?curPage=33' },
  { id: 'E11', p: 'P3', y: '현행', lv: '공식', claim: '기업 신고 이원화: 침해사고 24시간 내 과기정통부·KISA(정보통신망법), 유출 72시간 내 개인정보위·KISA(개인정보보호법)', src: 'KISA·생활법령', url: 'https://www.kisa.or.kr/1030402' },
  { id: 'E12', p: 'P3·P4', y: '2025 조사', lv: '단일', claim: '「2025 정보보호 실태조사」: 침해 경험 개인 중 기관 신고 41.2%, 미신고 이유 1위 "심각하지 않아서"; 교육 실시 기업 32.7%', src: '과기정통부(바이라인네트워크 보도)', url: 'https://byline.network/2026/03/27-592/' },
  { id: 'E13', p: 'P4', y: '2025', lv: '공식', claim: 'Verizon 2025 DBIR: 사람 요인이 개입한 유출 약 60%, 제3자 개입 15%→30%', src: 'Verizon', url: 'https://verizon.com/about/news/2025-data-breach-investigations-report' },
  { id: 'E14', p: 'P4', y: '2024', lv: '공식', claim: 'Verizon 2024 DBIR 모의훈련 데이터: 피싱 신고 20%, 클릭한 사용자 중 신고 11%, 열람→클릭 중간값 21초(모의훈련)', src: 'Verizon', url: 'https://verizon.com/business/resources/reports/dbir/2024/summary-of-findings/' },
  { id: 'E15', p: 'P4', y: '2026', lv: '복수', claim: '과기정통부·KISA 2026 상반기 모의훈련(임직원 25만 5,460명): 해킹메일 열람 41.6%, 첨부 클릭 12.7%', src: '과기정통부·KISA(뉴스1 등)', url: 'https://news1.kr/it-science/security-hacking/6208357' },
  { id: 'E16', p: 'P4·P5', y: '2025', lv: '공식', claim: 'IBM Cost of a Data Breach 2025: 식별·봉쇄 평균 241일', src: 'IBM', url: 'https://newsroom.ibm.com/2025-07-30-ibm-report-13-of-organizations-reported-breaches-of-ai-models-or-applications,-97-of-which-reported-lacking-proper-ai-access-controls' },
  { id: 'E17', p: 'P5', y: '2025', lv: '복수', claim: 'SK텔레콤 유심 해킹: 이용자 2,324만 4,649명 정보 유출, 개인정보위 과징금 1,347억 9,100만 원(2025.8.28)', src: '개인정보보호위원회(머니투데이 등)', url: 'https://www.mt.co.kr/tech/2025/08/28/2025082808104349505' },
  { id: 'E18', p: 'P5', y: '2026', lv: '복수', claim: '쿠팡: 퇴사자가 관리하던 인증 서명키로 토큰 위조 → 이름·이메일 3,367만 3,817건 유출(과기정통부 민관합동조사 잠정, 2026.2.10)', src: '과기정통부(뉴시스 등)', url: 'https://mobile.newsis.com/view/NISX20260210_0003510149' },
  { id: 'E19', p: 'P5', y: '2025', lv: '복수', claim: '온나라시스템: 공무원 GPKI 인증서 약 650개 유출, 탈취 인증서로 G-VPN을 합법 사용자처럼 통과(행안부·국정원 2025.10.17)', src: '행정안전부·국가정보원(뉴시스 등)', url: 'https://www.newsis.com/view/NISX20251017_0003366706' },
  { id: 'E20', p: 'P5', y: '2025', lv: '복수', claim: 'FBI: Bybit 약 15억 달러 탈취를 북한 TraderTraitor 소행으로 지목, 개발자 PC 감염 경유', src: 'FBI(BleepingComputer 등)', url: 'https://www.bleepingcomputer.com/news/security/lazarus-hacked-bybit-via-a-breached-safe-wallet-developer-machine/' },
  { id: 'E21', p: 'P5', y: '2025', lv: '복수', claim: '개인정보위 2025 유출 신고 447건(전년 대비 45.6%↑), 원인 해킹 62%', src: '개인정보보호위원회(바이라인네트워크)', url: 'https://byline.network/2026/05/15-588/' },
  { id: 'E22', p: '국가', y: '2025', lv: '복수', claim: '2025년 침해사고 신고 2,383건(전년 대비 26.3%↑)', src: '과기정통부·KISA', url: 'https://byline.network/2026/01/27-564/' },
  { id: 'E23', p: '국가', y: '2023 데이터', lv: '복수', claim: '공공분야 해킹 시도 하루 평균 162만여 건, 그중 80%가 북한(국정원 2024.1 발표, 2023년 기준)', src: '국가정보원(서울신문 등)', url: 'https://www.seoul.co.kr/news/newsView.php?id=20240125005007' },
  { id: 'E24', p: '국가', y: '2025', lv: '복수', claim: '북한 2025년 가상자산 탈취 20억 2,000만 달러(Chainalysis), 국정원도 2조 2,000억 원대로 발표', src: 'Chainalysis·국정원', url: 'https://thehackernews.com/2025/12/north-korea-linked-hackers-steal-202.html' },
  { id: 'E25', p: '국가', y: '2026', lv: '공식', claim: '「2026 국가 사이버안보 전략」(국가안보실, 2026.12.10): 침해 이전 탐지·식별·추적·차단의 선제 대응(세부 과제 원문 확인 필요)', src: 'KISA 공지', url: 'https://www.kisa.or.kr/401/form?postSeq=3817' },
  { id: 'E26', p: 'P3·국가', y: '2025', lv: '복수', claim: '2025년 보이스피싱 피해액 1조 2,578억 원, 통계 작성 이후 첫 1조 원 돌파(경찰청 집계, 전년 대비 47.2%↑)', src: '경찰청(헤럴드경제·아이뉴스24)', url: 'https://www.heraldk.com/article/2026012718325212118' },
  { id: 'E27', p: 'P5', y: '2026', lv: '단일·복수', claim: 'KISA 2026 상반기 세미나: 관리자·임직원 계정 탈취를 통한 내부망 침투가 주요 초기 침투 경로', src: 'KISA(바이라인네트워크)', url: 'https://byline.network/2026/07/22-592/' },
];
const NEEDS = [
  { id: 'N1', p: ['P1'], who: '직원', text: '승인·인증 요청이 내가 시작한 것인지 먼저 확인할 질문이 필요하다.' },
  { id: 'N2', p: ['P1'], who: '직원', text: '긴급한 순간에는 읽을 양이 적어야 한다 — 의미 하나, 질문 하나, 행동 하나.' },
  { id: 'N3', p: ['P2'], who: '직원·개인', text: '권한·동의·인증번호 요구가 실제로 무엇을 허용하는지 쉬운 말로 알아야 한다.' },
  { id: 'N4', p: ['P3'], who: '직원·개인', text: '노출된 정보 유형에 맞춰 무엇을, 어디서, 어떤 순서로 할지 알아야 한다.' },
  { id: 'N5', p: ['P2', 'P3'], who: '직원·개인', text: '도움을 받으려고 실제 비밀번호·주민번호·계좌번호를 다시 입력하지 않아야 한다.' },
  { id: 'N6', p: ['P4'], who: '직원', text: '한 번의 행동으로 보안팀에 알리고, 담당자가 확인했는지 볼 수 있어야 한다.' },
  { id: 'N7', p: ['P5'], who: '보안 담당자', text: '의심 요청 하나가 어디까지 번질 수 있는지(가능성)를 빠르게 파악해야 한다.' },
  { id: 'N8', p: ['P4', 'P5'], who: '보안 담당자', text: '직원의 "했어요"와 실제 검증을 구분해 기록하고, 종결 근거를 남겨야 한다.' },
  { id: 'N9', p: ['P4'], who: '직원·담당자', text: '연결이 불안정해도 보고가 사라지지 않고, 서버가 받았는지 정확히 알아야 한다.' },
  { id: 'N10', p: ['P5'], who: '조직', text: '다른 조직·다른 직원의 사건이 보이지 않고, 권한은 서버가 판정해야 한다.' },
];
const PRINC = [
  { id: 'D1', name: '판단은 사람에게', rule: '규칙 결과는 판정이 아니라 "볼 곳"이다. 신호를 못 찾으면 "찾지 못했다"까지만 말하고 안전을 보증하지 않는다.', n: 'N1·N3·N7', th: '신뢰성, Norman 피드백' },
  { id: 'D2', name: '하나의 의미·질문·행동', rule: '결과는 핵심 의미 1문장, 판단 질문 1개, 권장 행동 1개. 근거는 "자세히"로 펼친다.', n: 'N2', th: "Hick's Law, 인지부하 이론, 점진적 공개" },
  { id: 'D3', name: '의도 먼저', rule: '요청 내용보다 "지금 하려던 일"을 먼저 묻고, 요청과 의도의 불일치를 핵심 신호로 쓴다.', n: 'N1', th: 'CISA 숫자 일치의 의도 확인 철학(E3)' },
  { id: 'D4', name: '값이 아니라 유형', rule: '노출 정보는 유형만 고른다. 자유 입력은 저장 전 클라이언트·서버에서 가린다.', n: 'N4·N5', th: 'Privacy by Design, 데이터 최소화' },
  { id: 'D5', name: '확실성의 시각 언어', rule: '확인=실선·채움, 의심=점선, 잠재 피해=점 테두리+"가능성" 라벨. 색만으로 구분하지 않는다.', n: 'N7', th: '게슈탈트, WCAG 2.2 1.4.1' },
  { id: 'D6', name: '서버가 받은 것만 완료', rule: '연결 상태·마지막 동기화·저장 상태를 항상 보이고, 서버 응답 전에는 "전송 대기"로 표시한다.', n: 'N6·N9', th: 'Nielsen 휴리스틱 1(상태 가시성)' },
  { id: 'D7', name: '권한은 서버가', rule: '역할은 memberships 테이블만 근거. 클라이언트 쓰기 권한 없음, 모든 쓰기는 검증하는 RPC.', n: 'N8·N10', th: 'Zero Trust, 최소 권한, 기본 거부' },
  { id: 'D8', name: 'Quiet Intelligence', rule: '공포 대신 명료함. 붉은색은 확인된 위험에만 아껴 쓰고, 감정 곡선 혼란→이해→판단→통제→안도를 설계한다.', n: 'N2·N6', th: '감성(Affect), 심미적 사용성 효과, Peak-End' },
  { id: 'D9', name: '엄지 영역과 짧은 집중', rule: '모바일은 PC의 축소판이 아니다. 주 행동은 하단 고정 56px, 탭 3개, 터치 44px 이상.', n: 'N2·N6', th: "Fitts's Law, 유니버설 디자인" },
  { id: 'D10', name: '일하는 흐름 안의 보고', rule: '"거부하고 보안팀에 알리기"를 한 행동으로 묶고, 보고 뒤 상태를 직원에게 돌려준다.', n: 'N6', th: '협업 단절(P4) 근거 E14' },
];
// FR: id, name, mod, prio, n, d, ac
const FRS = [
  { id: 'FR-1', name: '요청 유형 6종 선택(로그인 승인·인증번호 요구·앱 권한·개인정보 동의·의심 메시지·기타)', mod: 'PREVENT', pr: 'P0', n: ['N1', 'N3'], d: ['D2', 'D3'], ac: ['AC-1'] },
  { id: 'FR-2', name: '의도 3값 선택(직접 하던 중 / 안 했어요 / 모르겠어요)', mod: 'PREVENT', pr: 'P0', n: ['N1'], d: ['D3'], ac: ['AC-1'] },
  { id: 'FR-3', name: '규칙 엔진 analyzeRequest: 수준·핵심 의미·판단 질문·권장 행동·신호(관찰/추론)·불확실성·잠재 피해', mod: 'PREVENT', pr: 'P0', n: ['N1', 'N2', 'N3'], d: ['D1', 'D2'], ac: ['AC-1', 'AC-3'] },
  { id: 'FR-4', name: '반복 승인 요청(10분 내 3회 이상) → MFA 피로 신호', mod: 'PREVENT', pr: 'P0', n: ['N1'], d: ['D3'], ac: ['AC-1'] },
  { id: 'FR-5', name: '정보 부족 시 "모름" 수준과 필요한 정보 1개만 묻는 질문', mod: 'PREVENT', pr: 'P1', n: ['N2'], d: ['D1', 'D2'], ac: ['AC-2'] },
  { id: 'FR-6', name: '결과 문구에 안전 보증·최종 판정 표현 없음, 불확실성 한 줄 표시', mod: 'PREVENT', pr: 'P0', n: ['N1'], d: ['D1'], ac: ['AC-3'] },
  { id: 'FR-7', name: '자유 입력 마스킹(전화·주민번호·카드·이메일 형태 → ●●●), 클라이언트와 서버 이중 적용', mod: '공통', pr: 'P0', n: ['N5'], d: ['D4'], ac: ['AC-4'] },
  { id: 'FR-8', name: '노출 정보 유형 6종 선택(이름·전화 / 이메일 / 비밀번호 / 신분증 / 금융 / 기타 계정 식별, "없음" 포함), 값 미입력', mod: 'RESPOND', pr: 'P0', n: ['N4', 'N5'], d: ['D4'], ac: ['AC-5'] },
  { id: 'FR-9', name: '대응 계획 planFor: 유형·사건별로 과제가 달라짐. 과제마다 이유·방법·장소·상태·담당·출처', mod: 'RESPOND', pr: 'P0', n: ['N4'], d: ['D2', 'D4'], ac: ['AC-5'] },
  { id: 'FR-10', name: '출처는 검증된 공식 창구만 링크(https). 미검증은 링크 없이 "확인 필요". 외부 조치가 자동 수행된 것처럼 표현 금지', mod: 'RESPOND', pr: 'P0', n: ['N4'], d: ['D1'], ac: ['AC-6'] },
  { id: 'FR-11', name: '사건 보고: 멱등 키(client_request_id), 오프라인 보관함(outbox), "전송 대기" 표시', mod: 'RECOVER', pr: 'P0', n: ['N6', 'N9'], d: ['D6', 'D10'], ac: ['AC-7', 'AC-15'] },
  { id: 'FR-12', name: 'Command 실시간 사건 목록, 새 사건 등장 알림(aria-live)', mod: 'RECOVER', pr: 'P0', n: ['N6'], d: ['D6'], ac: ['AC-8'] },
  { id: 'FR-13', name: '담당자 대응 계획 구성: 엔진 제안 → 선택·수정·추가 → "직원에게 보내기"', mod: 'RESPOND', pr: 'P0', n: ['N4', 'N6'], d: ['D7'], ac: ['AC-9', 'AC-6'] },
  { id: 'FR-14', name: '휴대폰 계획 수신, 과제별 "했어요" 보고와 메모', mod: 'RECOVER', pr: 'P0', n: ['N6', 'N8'], d: ['D6'], ac: ['AC-10'] },
  { id: 'FR-15', name: '상태 파이프라인 5단계(보고됨→확인함→조치 안내됨→직원 조치 보고→검증 완료), 전이는 서버가 강제', mod: 'RECOVER', pr: 'P0', n: ['N8'], d: ['D7'], ac: ['AC-11'] },
  { id: 'FR-16', name: '과제 검증·재요청·해당 없음. 모든 과제 처리 전에는 종결 불가. 직원 완료와 담당자 검증 구분', mod: 'RECOVER', pr: 'P0', n: ['N8'], d: ['D7'], ac: ['AC-12'] },
  { id: 'FR-17', name: '관계망: 요청→의도→신호→노출 정보→잠재 피해(가능성)→조치→담당자→검증, 노드 선택 시 근거·관련 조치', mod: 'UNDERSTAND', pr: 'P1', n: ['N7'], d: ['D5', 'D1'], ac: ['AC-13'] },
  { id: 'FR-18', name: '노출 확실성 전환(의심/확인). 확인은 보안 담당자만', mod: 'UNDERSTAND', pr: 'P1', n: ['N7', 'N8'], d: ['D5', 'D7'], ac: ['AC-14'] },
  { id: 'FR-19', name: '사건 타임라인(append-only)과 협업 메모', mod: 'RECOVER', pr: 'P1', n: ['N6', 'N8'], d: ['D6'], ac: ['AC-18'] },
  { id: 'FR-20', name: '연결 상태·마지막 동기화 시각·저장 상태(저장 중/서버에 저장됨/전송 대기/실패·다시 시도) 표시', mod: '공통', pr: 'P0', n: ['N9'], d: ['D6'], ac: ['AC-15'] },
  { id: 'FR-21', name: '조직 생성, 직원·담당자 초대 코드와 QR 참여(표시 이름만 입력)', mod: '조직', pr: 'P0', n: ['N10'], d: ['D7'], ac: ['AC-16'] },
  { id: 'FR-22', name: '구성원 관리: 초대 코드 재발급, 내보내기, 마지막 담당자 보호', mod: '조직', pr: 'P1', n: ['N10'], d: ['D7'], ac: ['AC-17'] },
  { id: 'FR-23', name: '현황 수치는 실제 데이터에서 계산한 것만, 없으면 빈 상태(가짜 차트 금지)', mod: 'UNDERSTAND', pr: 'P1', n: ['N7'], d: ['D1'], ac: ['AC-18'] },
  { id: 'FR-24', name: '백업 시연 모드: 같은 API·같은 전이 규칙, 화면에 "서버 미연결 · 이 브라우저 안에서만" 표시', mod: '공통', pr: 'P1', n: ['N9'], d: ['D6'], ac: ['AC-19'] },
  { id: 'FR-25', name: '모바일 PWA: 매니페스트, 서비스워커(앱 셸 오프라인, 데이터는 네트워크 우선), 설치 안내', mod: '공통', pr: 'P1', n: ['N9'], d: ['D9'], ac: ['AC-19', 'AC-26'] },
  { id: 'FR-26', name: '실서버 PC↔휴대폰 양방향 흐름(보고→수신→계획→도착→조치 보고→집계 갱신)', mod: 'RECOVER', pr: 'P0', n: ['N6', 'N9'], d: ['D6'], ac: ['AC-8', 'AC-9', 'AC-10', 'AC-21'] },
  { id: 'FR-27', name: '공유용 사건 요약 복사(개인정보 제외)', mod: 'UNDERSTAND', pr: 'P2', n: ['N7'], d: ['D4'], ac: [] },
];
// 코드 확인이 가능한 P2 기능: 빌드 시 Command 코드에 클립보드 복사가 없으면 '향후 계획'으로 표시(구현 주장 금지).
{ const f27 = FRS.find(f => f.id === 'FR-27');
  if (f27 && !/clipboard/.test(readRel('apps/command/app.js'))) f27.name += ' — 빌드 시 코드에서 확인 안 됨: 향후 계획'; }
const NFRS = [
  { id: 'NFR-1', cat: '보안', text: 'anon은 v3 테이블·RPC 권한 없음. authenticated는 SELECT만(RLS로 범위 제한), 모든 쓰기는 SECURITY DEFINER RPC', how: 'DB 권한 시험', n: ['N10'], d: ['D7'], ac: ['AC-16'] },
  { id: 'NFR-2', cat: '보안', text: '조직 간 격리. 직원은 자기가 보고한 사건만, 담당자는 자기 조직 전체', how: '교차 조직 조회 시도', n: ['N10'], d: ['D7'], ac: ['AC-16'] },
  { id: 'NFR-3', cat: '보안', text: '비공개 키(service_role, sb_secret_, DB 비밀번호)는 저장소·프런트엔드에 없음, publishable 키만', how: '비밀 정보 검사 스크립트', n: ['N10'], d: ['D7'], ac: ['AC-22'] },
  { id: 'NFR-4', cat: '남용 방지', text: '초대 코드 추측 1시간 10회, 사건 보고 1시간 20건, 조직 생성 하루 5개 제한', how: '경계값 시험', n: ['N10'], d: ['D7'], ac: ['AC-17'] },
  { id: 'NFR-5', cat: '감사', text: 'audit_events는 누구도 수정·삭제·비우기 불가(DB 소유자 포함, 트리거). incident_events는 수정 불가, 삭제는 사건·조직 삭제에 따른 연쇄 삭제만 허용', how: '수정·삭제 시도', n: ['N8'], d: ['D7'], ac: ['AC-17'] },
  { id: 'NFR-6', cat: '정합성', text: '멱등 보고, 동시 수정은 버전 비교(stale_version), 허용되지 않은 전이 거부', how: 'DB 시험', n: ['N9'], d: ['D6', 'D7'], ac: ['AC-7', 'AC-11'] },
  { id: 'NFR-7', cat: '회복력', text: '오프라인 보고 보관·재연결 자동 재전송, 서버 미준비(RPC 없음) 시 "서버 준비 중" 안내와 백업 모드 안내', how: '네트워크 차단 시험', n: ['N9'], d: ['D6'], ac: ['AC-15'] },
  { id: 'NFR-8', cat: '프라이버시', text: '실제 비밀번호·인증번호·주민번호·계좌·카드번호를 받지도 저장하지도 않음, 서버 마스킹', how: '단위·DB 시험', n: ['N5'], d: ['D4'], ac: ['AC-4'] },
  { id: 'NFR-9', cat: '접근성', text: '키보드 조작·포커스 표시·대비 4.5:1 목표·터치 44px·모션 감소 존중·관계망 대체 목록', how: 'axe 자동 검사 + 수동 점검', n: ['N2'], d: ['D5', 'D9'], ac: ['AC-20'] },
  { id: 'NFR-10', cat: '성능', text: '초기 로딩·조작 반응·동기화 지연을 측정해 기록. 측정 전에는 수치를 쓰지 않음', how: '실서버 시험에서 측정', n: ['N9'], d: ['D6'], ac: ['AC-21'] },
  { id: 'NFR-11', cat: '배포', text: '내부 링크는 상대 경로(GitHub Pages 하위 경로·Netlify 루트 모두 동작), 기존 제출 링크 유지', how: '공개 주소 확인', n: ['N6'], d: ['D6'], ac: ['AC-23'] },
  { id: 'NFR-12', cat: '보존', text: '기존 버전(한번더 v1 /v1/, 레거시 스냅샷)을 지우지 않음. v2 테이블 비수정, v3 롤백 SQL', how: '회귀 시험', n: ['N9'], d: ['D7'], ac: ['AC-24'] },
  { id: 'NFR-13', cat: '공급망', text: '외부 CDN 없음(폰트·라이브러리 로컬), CSP \'self\'', how: '정적 점검(향후 자동화)', n: ['N10'], d: ['D7'], ac: [] },
];
const ACS = [
  { id: 'AC-1', text: '로그인 승인 + "안 했어요" → 불일치 수준, 권장 행동 "승인하지 말고 거부한 뒤 보안팀에 알리기". 반복 3회 이상이면 MFA 피로 신호', s: ['unit'] },
  { id: 'AC-2', text: '필수 정보가 없으면 "모름" 수준과 필요한 정보 1개만 묻는 질문', s: ['unit'] },
  { id: 'AC-3', text: '엔진의 모든 결과 문구에 안전 보증·최종 판정 표현이 없다', s: ['unit'] },
  { id: 'AC-4', text: '전화·주민번호·카드·이메일 형태가 저장 전에 가려진다(클라이언트·서버)', s: ['unit', 'db_local'] },
  { id: 'AC-5', text: '노출 유형 조합이 바뀌면 대응 과제 목록이 실제로 달라진다', s: ['unit'] },
  { id: 'AC-6', text: '과제 출처 링크는 https이며 검증된 출처만. 미검증 출처는 링크 없이 표시', s: ['unit', 'db_local'] },
  { id: 'AC-7', text: '같은 client_request_id를 다시 보내도 사건은 1건(멱등)', s: ['db_local', 'e2e_cross'] },
  { id: 'AC-8', text: '휴대폰에서 만든 사건이 PC 사건 목록에 나타난다', s: ['e2e_cross', 'e2e_live'] },
  { id: 'AC-9', text: 'PC에서 보낸 대응 계획이 휴대폰에 도착한다', s: ['e2e_cross', 'e2e_live'] },
  { id: 'AC-10', text: '휴대폰 조치 보고가 PC 상태·집계·타임라인을 갱신한다', s: ['e2e_cross', 'e2e_live'] },
  { id: 'AC-11', text: '허용되지 않은 상태 전이(invalid_transition)와 오래된 버전 수정(stale_version)을 서버가 거부', s: ['db_local'] },
  { id: 'AC-12', text: '모든 과제가 검증·해당 없음이 되기 전에는 종결 불가, 직원 완료는 검증이 아니다', s: ['db_local'] },
  { id: 'AC-13', text: '관계망이 확인·의심·가능성을 선 모양과 라벨로 구분하고, 키보드 순회와 대체 목록을 제공', s: ['e2e_command'] },
  { id: 'AC-14', text: '확인(confirmed) 노출은 보안 담당자만 설정, 보고자는 의심만', s: ['db_local'] },
  { id: 'AC-15', text: '오프라인 보고는 "전송 대기"로 표시되고 재연결 뒤 자동 전송된다', s: ['e2e_mobile', 'e2e_cross'] },
  { id: 'AC-16', text: '비로그인 차단, 조직 간 격리, 직원의 담당자 RPC 거부, 역할 위조 불가', s: ['db_local', 'db_live'] },
  { id: 'AC-17', text: '초대 코드 추측 제한, 보고 속도 제한, 마지막 담당자 보호, 감사 기록 수정 불가', s: ['db_local', 'db_live'] },
  { id: 'AC-18', text: 'Command 핵심 흐름(백업 모드): 확인 → 계획 → 검증 → 종결, 타임라인·현황 갱신', s: ['e2e_command'] },
  { id: 'AC-19', text: 'Mobile 핵심 흐름(백업 모드): 검토 → 결과 → 노출 선택 → 보고 → 계획 확인 → 조치 보고, 백업 모드 표시', s: ['e2e_mobile'] },
  { id: 'AC-20', text: '자동 접근성 검사(axe, WCAG 2.2 A·AA 태그)에서 위반 0건 — 자동 검사 범위에 한함', s: ['e2e_mobile', 'e2e_command'] },
  { id: 'AC-21', text: '실서버에서 두 기기 1~6단계 양방향 흐름 성공, 동기화 지연 측정값 기록', s: ['e2e_live'] },
  { id: 'AC-22', text: '저장소·배포본에 비공개 키가 없다', s: ['secrets'] },
  { id: 'AC-23', text: '공개 주소(GitHub Pages 경로)가 응답한다', s: ['live'] },
  { id: 'AC-24', text: '이전 버전(한번더 v1)의 실서버 기능이 회귀하지 않는다', s: ['v1_live'] },
  { id: 'AC-25', text: '처음 쓰는 사람이 도움 없이 핵심 과제를 끝낸다(사용자 실증)', s: ['usability'] },
  { id: 'AC-26', text: '실기기에서 PWA 설치와 두 기기 시연이 된다(수동 기록)', s: ['device_manual'] },
];
const AC_BY = Object.fromEntries(ACS.map(a => [a.id, a]));
const uniq = a => [...new Set(a)];
const evOfNeeds = ns => uniq(ns.flatMap(n => (NEEDS.find(x => x.id === n) || { p: [] }).p).flatMap(p => (PROBLEMS.find(x => x.id === p) || { ev: [] }).ev));
const pOfNeeds = ns => uniq(ns.flatMap(n => (NEEDS.find(x => x.id === n) || { p: [] }).p));
const sOfAcs = acs => uniq(acs.flatMap(a => (AC_BY[a] ? AC_BY[a].s : [])));
const compactE = es => {
  const nums = uniq(es).map(e => +e.slice(1)).sort((a, b) => a - b); const out = []; let i = 0;
  while (i < nums.length) { let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++; out.push(j > i + 1 ? `E${nums[i]}–E${nums[j]}` : (j === i + 1 ? `E${nums[i]}, E${nums[j]}` : `E${nums[i]}`)); i = j + 1; }
  return out.join(', ');
};

/* ------------------------------------------------------------------ */
/* 섹션 목록(30) — 목차와 index.html에 함께 쓴다                       */
/* ------------------------------------------------------------------ */
const SECTIONS = [
  ['01', 'Executive Summary', '핵심 요약'], ['02', 'Problem Definition', '문제 정의'], ['03', 'Research & Evidence', '조사와 근거'],
  ['04', 'National Security Context', '국가 안보 맥락'], ['05', 'Market & Competitor Analysis', '시장·경쟁 분석'], ['06', 'Product Vision', '제품 비전'],
  ['07', 'Product Strategy', '제품 전략'], ['08', 'Target Users & Personas', '대상 사용자와 페르소나'], ['09', 'Jobs To Be Done', '사용자 과업'],
  ['10', 'User Journey Map', '사용자 여정'], ['11', 'Product Philosophy', '제품 철학'], ['12', 'HCI Principles', 'HCI 원칙'],
  ['13', 'Functional Requirements', '기능 요구사항'], ['14', 'Non-functional Requirements', '비기능 요구사항'], ['15', 'Information Architecture', '정보 구조'],
  ['16', 'Design System', '디자인 시스템'], ['17', 'Interaction & Motion Design', '인터랙션·모션'], ['18', 'Technical Architecture', '기술 아키텍처'],
  ['19', 'Data Model', '데이터 모델'], ['20', 'Security & Privacy', '보안·개인정보'], ['21', 'AI Governance', 'AI 거버넌스'],
  ['22', 'Accessibility', '접근성'], ['23', 'Risk Analysis', '위험 분석'], ['24', 'Acceptance Criteria', '인수 기준과 추적성'],
  ['25', 'QA & Validation', '품질 검증'], ['26', 'Deployment Strategy', '배포 전략'], ['27', 'Business Model', '비즈니스 모델'],
  ['28', 'Product Roadmap', '제품 로드맵'], ['29', 'Limitations', '한계'], ['30', 'References', '참고 자료'],
];
const SEC_Q = {
  '01': '무엇을, 누구에게, 왜 지금, 어디까지 검증했나', '02': 'P1–P5 다섯 구조 문제', '03': 'E1–E27 근거 등록부와 가설', '04': '국가 차원의 위협과 BEFORE의 위치',
  '05': '기존 제품이 하는 일과 남은 틈', '06': 'PREVENT→UNDERSTAND→RESPOND→RECOVER', '07': '보완 포지셔닝, P0/P1/P2', '08': '가상 페르소나 4명',
  '09': '상황→동기→기대 결과', '10': '하루마켓 훈련 시나리오 9단계', '11': '설계 원칙 D1–D10', '12': '6가지 가치와 이론 적용',
  '13': 'FR-1–FR-27', '14': 'NFR-1–NFR-13', '15': '경로와 화면 구조', '16': 'Quiet Intelligence 토큰·컴포넌트',
  '17': '정보 전달로서의 모션', '18': '구성과 의사결정 기록(DEC)', '19': '테이블·상태 전이·RPC', '20': '위협 모델과 통제',
  '21': '규칙 우선 원칙과 AI 도입 관문', '22': '목표와 검증 범위', '23': '위험 등록부 R1–R14', '24': 'AC-1–AC-26과 추적성 매트릭스(결과 자동 반영)',
  '25': '시험 묶음 T1–T12와 품질 평가표(결과 자동 반영)', '26': '배포 구조와 공개 주소 확인(결과 자동 반영)', '27': '과금 구조 가설(수치 없음)', '28': '상용화 전 관문',
  '29': '미검증·미구현 목록(결과 자동 반영)', '30': '출처·공식 창구·내부 문서',
};
const secTitle = num => { const s = SECTIONS.find(x => x[0] === num); return s; };
const H = num => { const s = secTitle(num); return H1(s[0], s[2], s[1]); };

/* ================================================================== */
/* 표지                                                                */
/* ================================================================== */
add(new Paragraph({ spacing: { before: 900, after: 120 }, children: [new TextRun({ text: '최종 제품 기획서(PRD) · 기업 실무 양식', color: GRAY, size: 22 })] }),
  new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: '▌●  ', color: CLAR, size: 56, bold: true }), new TextRun({ text: 'BEFORE', bold: true, size: 80, color: INK, characterSpacing: 40 })] }),
  new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: 'Human-Centered Cyber Defense', size: 28, color: GRAY })] }),
  new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: '클릭하기 전에, 이해할 권리.', size: 36, color: CLAR, bold: true })] }),
  new Paragraph({ spacing: { after: 320 }, children: [new TextRun({ text: 'Protecting human judgment in the age of AI.', size: 22, color: GRAY, italics: true })] }),
  P('기업 직원이 받은 로그인 승인·인증번호 요구·앱 권한·동의·의심 메시지를 **자신의 원래 의도와 대조**해 이해하도록 돕고, 노출된 정보 **유형**에 맞는 대응 계획을 보안 담당자와 **같은 사건 기록**으로 이어서 처리하는 휴대폰 PWA(BEFORE Mobile)와 PC 웹앱(BEFORE Command).'));
add(T([1.2, 3.4], ['문서 관리', '내용'], [
  ['제품 / 문서', `BEFORE / 최종 제품 기획서 ${DOC_VERSION} (작성일 ${DOC_DATE})`],
  ['작성', 'BEFORE 팀(제품·기술 문서). 초안 작성 지원: Claude(문서·코드·시험 작성). 팀 검토 전 기준.'],
  ['제품 단계', 'MVP · 프로토타입. 상용 출시 준비 미완료(외부 보안 감사·개인정보 법률 검토·사용자 실증·운영 준비 미완료).'],
  ['결과 반영', `reports/results.json 갱신 시각: ${R_UPDATED}${R_NOTE ? '\n' + R_NOTE : ''}\n1·22·24·25·26·28·29장의 검증 현황은 이 파일에서 빌드 때 자동 생성.`],
  ['기준 문서', 'ARCHITECTURE.md(계약), research/before_evidence.md, research/competitors.md, research/sources.json'],
  ['데이터 원칙', '모든 시연·예시는 가상 훈련 데이터(가상 쇼핑몰 "하루마켓", 가상 직원 "민지"). 실존 사고·기업명은 근거 인용에만 사용.'],
]));
add(...CAUTION(['**이 문서의 정직성 규칙** — 구현하지 않은 것은 "향후 계획", 검증하지 않은 것은 "미검증"으로 쓴다. 측정하지 않은 성능·효과 수치, 인증·표준 충족 주장, 안전 보증 문구를 쓰지 않는다. 시험 결과 숫자는 results.json에 실제 실행 결과가 있을 때만 표시된다.']));

/* ---------- 읽는 법 + 목차 ---------- */
add(H1pb('이 문서를 읽는 법'));
add(P('각 장은 아래의 사슬로 서로 연결된다. 모든 요구사항은 앞 단계의 ID를 근거로 갖고, 뒤 단계의 ID로 검증된다. 24장의 추적성 매트릭스가 이 사슬 전체를 한 표로 보여 주며, 마지막 열(실제 검증 결과)은 빌드 때 결과 파일에서 채워진다.'));
add(T([1, 1, 1, 1, 1, 1, 1.15], ['문제', '근거', '사용자 요구', '설계 원칙', '기능', '검증 기준', '실제 검증'], [
  ['P1–P5\n2장', 'E1–E27\n3·4장', 'N1–N10\n8·9장', 'D1–D10\n11·12장', 'FR-1–27\nNFR-1–13\n13·14장', 'AC-1–26\n24장', 'T1–T12 결과\n25장(자동)'],
], { firstCol: false }));
add(H2('상태 표기'));
add(T([1, 3.2], ['표기', '뜻'], [
  ['사실 / 분석 / 가설', '사실은 출처가 있는 것(E#). 분석은 사실에서 끌어낸 팀의 추론. 가설은 BEFORE의 효과에 대한 주장으로, 이 문서의 모든 가설은 검증 전이다.'],
  ['근거 수준', '[공식] 기관·기업 원문 발췌 확인 · [복수] 공식 발표를 인용한 보도 2건 이상 일치 · [단일] 한 매체 · (확인 필요) 수치·날짜 엇갈림'],
  [{ t: '✓ 통과 / 충족', color: RES, bold: true, fill: RES_BG }, 'results.json에 pass로 기록된 시험 묶음. 숫자는 기록된 passed/total 그대로.'],
  [{ t: '! 실패', color: CRIT, bold: true, fill: CRIT_BG }, 'fail로 기록되었거나 통과 수가 전체보다 적음.'],
  [{ t: '△ 부분 검증', color: CAUT, bold: true, fill: CAUT_BG }, '연결된 시험 중 일부만 통과, 나머지는 미실행.'],
  [{ t: '? 미검증', color: GRAY, bold: true, fill: UNK_BG }, '결과 파일이 없거나 not_run. 숫자를 표시하지 않는다.'],
  ['향후 계획', '이번 MVP 범위 밖. 구현했다고 주장하지 않는다.'],
]));
add(H2('목차'));
add(T([0.5, 1.6, 1.1, 2.4], ['장', 'Section', '한국어', '핵심 질문 · 연결'], SECTIONS.map(s => [s[0], s[1], s[2], SEC_Q[s[0]]])));

/* ================================================================== */
/* 01 Executive Summary                                               */
/* ================================================================== */
add(H('01'));
add(...NOTE(['**한 문장 요약** BEFORE는 직원이 승인 버튼 앞에서 "이 요청이 내 의도와 맞는가"를 이해하도록 돕고, 이상하면 한 번에 보안팀에 알리며, 보안 담당자는 같은 사건을 관계망으로 파악해 노출 유형별 대응 계획을 보내고 직원의 이행을 검증하는 **사람 중심 사이버 방어 MVP**다.']));
add(H2('누구의, 어떤 문제인가'));
add(P('**대상** 보안팀과 협업해야 하는 기업의 일반 직원(BEFORE Mobile)과 보안 담당자·IT 관리자(BEFORE Command).'));
add(P('**문제** 공격자는 시스템보다 사람의 판단 순간을 노린다. 반복되는 승인 요청에 지친 직원이 승인하고(P1, E2), 권한과 동의의 의미를 모른 채 허용하며(P2, E6·E7), 사고 뒤에는 흩어진 창구 앞에서 무엇부터 할지 모르고(P3, E9), 첫 신호를 가진 직원과 대응 권한을 가진 담당자가 연결되지 않으며(P4, E14), 하나의 계정·키가 고객 수천만 명의 정보로 번진다(P5, E17·E18).'));
add(P('**왜 지금인가(사실)** 2025년 보이스피싱 피해액은 1조 2,578억 원으로 통계 작성 이후 처음 1조 원을 넘었다(E26, 경찰청 집계). 퇴사자가 관리하던 인증 서명키 하나로 3,367만 3,817건이 유출됐다(E18, 정부 잠정 조사). 국내 모의훈련에서 임직원 41.6%가 해킹메일을 열었다(E15). 정부 전략도 "침해 이전" 선제 대응으로 방향을 잡았다(E25). 이 연결은 팀의 해석이다(4장).'));
add(H2('무엇이 다른가'));
add(T([1, 3.2], ['차별 요소', '내용과 근거'], [
  ['의도 대조', '요청 내용보다 "지금 하려던 일"을 먼저 묻고 불일치를 핵심 신호로 쓴다(D3). 숫자 일치 같은 인증 통제가 닿지 않는 요청(인증번호 요구 전화, 앱 권한, 전체 동의)까지 같은 틀로 다룬다(5장).'],
  ['하나의 사건, 끝까지', 'PREVENT→UNDERSTAND→RESPOND→RECOVER를 같은 사건 기록으로 잇는다. 휴대폰 보고가 PC에 실시간으로 나타나고, PC의 대응 계획이 휴대폰에 도착한다(FR-26).'],
  ['유형 기반 대응', '실제 개인정보 값 대신 노출 유형만 고르면 과제 목록이 달라지고, 각 과제는 이유·방법·장소·상태·담당·공식 출처를 가진다(FR-8·9·10, D4).'],
  ['정직한 상태', '규칙 결과는 판정이 아니다(D1). 서버가 받은 것만 완료로 표시한다(D6). 직원의 "했어요"와 담당자의 검증을 구분한다(FR-16).'],
]));
add(H2('이번 MVP의 범위와 검증 현황(결과 파일 기준, 자동 생성)'));
const coreRows = [
  ['PREVENT 규칙 엔진·마스킹', 'FR-1–7', ['unit']],
  ['DB 권한·상태 전이(로컬)', 'NFR-1–6, FR-15·16', ['db_local']],
  ['실서버 보안(조직 격리·역할 위조)', 'NFR-1·2·4', ['db_live']],
  ['Mobile·Command 화면(백업 모드)', 'FR-11–25', ['e2e_mobile', 'e2e_command', 'e2e_cross']],
  ['실서버 PC↔휴대폰 양방향', 'FR-26', ['e2e_live']],
  ['공개 주소 배포', 'NFR-11', ['live']],
  ['사용자 실증', 'AC-25', ['usability']],
];
add(T([1.6, 1.1, 1.1, 1.3], ['범위', '요구', '시험', '결과'], coreRows.map(([a, b, s]) => [a, b, s.map(tOf).join(', '), chip(combine(s))])));
add(...CAUTION(['**출시 준비 상태** 상용 출시 준비 미완료. 외부 보안 감사, 개인정보 관련 법률 검토, 실제 사용자 실증, 운영(모니터링·장애 대응·고객 지원) 준비가 수행되지 않았다. 위 표에서 "충족"이어도 이 판단은 바뀌지 않는다(28장 관문).']));
add(H2('핵심 의사결정 요약'));
add(T([0.7, 1.6, 2.6], ['ID', '결정', '이유(상세는 18장)'], [
  ['DEC-1', '바닐라 ES 모듈 PWA, 빌드 단계 없음', '기존 한번더 코드·CI·Pages 배포가 검증돼 있어 프레임워크 이전의 이득보다 위험이 크다.'],
  ['DEC-2', 'Supabase RLS + SECURITY DEFINER RPC', '읽기는 RLS로 범위 제한, 쓰기는 RPC로만 → 역할·상태 전이를 서버가 강제(클라이언트 role 불신).'],
  ['DEC-3', '규칙 우선, 외부 AI 호출 없음', '설명 가능, 오프라인 동작, 민감정보 외부 전송 없음, 오판 책임을 사람에게 남김.'],
  ['DEC-4', '노출 정보는 유형만', '도움을 받으려고 민감정보를 다시 입력하게 하는 것 자체가 새 위험이다(데이터 최소화).'],
  ['DEC-5', 'SVG 결정적 관계망, 3D는 발표에서만', '같은 입력이면 같은 배치, 접근성 트리 제공. 3D는 이해에 기여할 때만, 실패 시 2D.'],
]));

/* ================================================================== */
/* 02 Problem Definition                                              */
/* ================================================================== */
add(H('02'));
add(P('**문제 진술** 기업 직원은 업무 중 반복되는 승인·인증·권한·동의 요청을 짧은 시간에 혼자 판단한다. 요청이 자신의 의도와 맞는지 확인할 장치가 없어 잘못 승인하거나 정보를 알려 주고, 그 뒤에는 무엇을 어디에 알려야 할지 몰라 보고가 늦어진다. 보안 담당자는 첫 신호를 늦게 받거나 받지 못하며, 하나의 승인이 어디까지 번질 수 있는지 한눈에 보지 못한다.'));
add(T([0.45, 0.95, 2.1, 1.1, 0.95], ['ID', '구조 문제', '정의와 현장의 모습', '근거', 'BEFORE 개입'], PROBLEMS.map(p => [p.id, `${p.name}\n${p.en}`, `${p.def}\n현장: ${p.where}`, compactE(p.ev), p.mod])));
add(H2('문제 사이의 연결'));
add(P('다섯 문제는 하나의 사슬이다. 판단 피로(P1)와 정보 비대칭(P2)이 잘못된 승인을 만들고, 대응의 파편화(P3)와 협업의 단절(P4)이 그 승인을 늦게 발견하게 하며, 그동안 피해의 연쇄(P5)가 진행된다. 그래서 BEFORE는 한 지점(탐지)만이 아니라 순간의 판단부터 검증·종결까지를 같은 사건으로 잇는다.'));
add(H2('문제 → 요구 → 원칙 → 기능 (요약, 자동 생성)'));
add(T([0.5, 1.3, 1.2, 1.6], ['문제', '사용자 요구', '설계 원칙', '대표 기능'], PROBLEMS.map(p => {
  const ns = NEEDS.filter(n => n.p.includes(p.id)).map(n => n.id);
  const ds = uniq(PRINC.filter(d => ns.some(n => d.n.split('·').includes(n))).map(d => d.id));
  const fs_ = FRS.filter(f => f.n.some(n => ns.includes(n))).map(f => f.id);
  return [p.id, ns.join(', '), ds.join(', '), fs_.join(', ')];
})));
add(H2('사실·분석·가설의 구분'));
add(T([0.8, 3.4], ['구분', '예'], [
  ['사실', '정부는 2023년 112·1332·118로 나뉜 신고 창구를 통합했다(E9). 클릭한 사용자 중 신고한 비율은 11%였다(E14, 모의훈련).'],
  ['분석', '통합 창구가 생겨도 "지금 내 상황에서 무엇을, 어디에, 어떤 순서로"를 알려 주는 개인 단위 안내는 비어 있다.'],
  ['가설', '노출 유형별 과제 목록이 조치 누락을 줄일 수 있다(H3-1). — 측정 전, 효과 수치를 쓰지 않는다.'],
]));

/* ================================================================== */
/* 03 Research & Evidence                                             */
/* ================================================================== */
add(H('03'));
add(LEAD('근거 등록부. 자세한 원문 발췌와 교차 확인은 research/before_evidence.md에 있다.'));
add(P('**방법과 한계** 2022~2026년 자료(2024~2026년 우선)를 대상으로 공식 자료와 이를 인용한 복수 보도를 교차 확인했다. 조사 환경에서 일부 원문 페이지 직접 열기가 막혀 있어 검색 엔진이 돌려준 원문 발췌로 확인했다. 발표·외부 제출 전에 각 URL을 열어 숫자를 다시 대조해야 한다.'));
add(T([0.45, 2.6, 1.0, 0.5, 0.55], ['ID', '주장(사실)', '출처', '수준', '문제'], EVID.map(e => [e.id, `${e.claim} (${e.y})`, e.src, e.lv, e.p])));
add(H2('가설 등록부 (모두 검증 전)'));
add(T([0.5, 2.6, 1.6], ['ID', '가설', '검증 방법(향후)'], [
  ['H1-1', '승인 요청마다 의도를 먼저 묻고 질문 1개·행동 1개만 보여 주면 반복 요청 속 잘못된 승인이 줄 수 있다.', '훈련 시나리오 A/B: 잘못된 승인률, 결정 시간(T11)'],
  ['H1-2', '반복 요청을 MFA 피로 수법으로 설명하면 단순 경고보다 거부·신고가 늘 수 있다.', '같은 시나리오 비교(T11)'],
  ['H2-1', '앱 목적과 요청 권한을 나란히 놓고 목적과 무관한 강한 권한을 짚으면 권한 이해가 나아질 수 있다.', '이해도 문항 전후 비교'],
  ['H3-1', '노출 유형별 과제 목록이 여러 창구 중 필요한 곳과 순서를 줄여 조치 누락을 줄일 수 있다.', '필수 조치 완료율, 첫 조치까지 시간'],
  ['H4-1', '"거부하고 보안팀에 알리기"를 한 행동으로 묶으면 보안팀 전달 비율이 오를 수 있다.', '보고 전달률 비교'],
  ['H5-1', '관계망으로 잠재 피해 범위를 보여 주면 담당자가 번질 범위를 더 빨리 판단할 수 있다.', '그래프 vs 목록 화면 비교'],
]));
add(H2('쓰지 않는 주장'));
add(T([2, 2.2], ['주장', '이유'], [
  ['"BEFORE를 쓰면 피해가 N% 줄어든다", "승인 실수를 막는다"', '측정하지 않음. 모든 효과는 가설로만 쓴다.'],
  ['공공분야 해킹 시도 162만 건을 최신 수치처럼 쓰기', '2023년 데이터. 반드시 "2023년 기준"으로 표기.'],
  ['쿠팡 "3,370만 명"', '정부 조사는 3,367만 3,817건(계정·건 기준).'],
  ['SKT "2,696만 명"', '2,696만은 IMSI 건수, 피해자 수는 2,324만 4,649명.'],
  ['반복 동의 88%를 "국민 88%"로 쓰기', '자발적 온라인 토론 참여자 1,333명, 대표 표본 아님.'],
  ['"클릭까지 21초"를 실제 공격 통계처럼 쓰기', 'Verizon 모의훈련 데이터임을 밝혀야 한다.'],
  ['조사가 진행 중인 2026.12 사고를 원인 확정 사례로 쓰기', '조사 진행 중.'],
]));

/* ================================================================== */
/* 04 National Security Context                                       */
/* ================================================================== */
add(H('04'));
add(T([0.45, 3.2, 1.1], ['ID', '사실', '기준 시점'], EVID.filter(e => ['E19', 'E20', 'E22', 'E23', 'E24', 'E25', 'E26'].includes(e.id)).map(e => [e.id, e.claim, e.y])));
add(H2('분석: 안보의 최전선이 업무 접점으로 이동했다'));
add(P('국가 배후 공격은 군사·외교 표적만이 아니라 기업 계정, 개발자 PC, 공무원 인증서 같은 일상 업무의 접점을 노린다(E19·E20). 탈취한 인증서와 비밀번호로 원격근무 시스템을 합법 사용자처럼 통과한 사례(E19)는 "사람의 승인·자격증명"이 국가 시스템의 출입문이라는 점을 보여 준다. 정부 전략은 침해 이전 탐지·차단으로 방향을 잡았지만(E25), 그 단위는 기관과 기반시설이다. 직원 한 사람이 승인 버튼 앞에서 내리는 판단을 돕는 도구는 별도로 필요하다.'));
add(...CAUTION(['**해석의 범위** 위 연결은 팀의 해석이다. 정부 문서가 BEFORE 같은 도구를 언급하거나 권고한 것은 아니다. BEFORE가 국가 안보에 기여했다고 주장하지 않으며, 시연에서 실제 국민 개인정보 보호 성과를 말하지 않는다.']));
add(H2('BEFORE가 다루는 것과 다루지 않는 것'));
add(T([1.5, 1.5], ['다루는 것(MVP)', '다루지 않는 것'], [
  ['직원이 받은 요청의 의미 이해와 의도 대조', '네트워크 침입 탐지, 악성코드 분석, 위협 인텔리전스'],
  ['직원 → 보안 담당자 보고와 대응 계획 전달', '정부·KISA·개인정보위에 대한 대리 신고(창구 안내만)'],
  ['노출 유형별 공식 창구 안내와 이행 확인', '금융 지급정지·명의도용 차단의 자동 실행'],
  ['조직 단위 사건 기록과 검증', '국가 기반시설 운영, 민방위 기능(AEGIS 범위는 개발하지 않음)'],
]));

/* ================================================================== */
/* 05 Market & Competitor                                             */
/* ================================================================== */
add(H('05'));
add(LEAD('출처: research/competitors.md(공식 자료 기준, 확인일 2026-12-14). "공개 자료에서 확인하지 못함"은 "기능이 없음"이 아니다.'));
add(P('**원칙** 시장 규모·사용자 수·매출 추정은 출처 있는 수치가 없어 쓰지 않는다. 경쟁 제품에 어떤 기능이 없다고 단정하지 않는다. BEFORE는 기존 보안 기술을 대체하지 않고 기술 통제와 사람의 판단·대응 사이의 틈을 보완하는 제품으로 포지셔닝한다.'));
const COMP_FALLBACK = [
  ['Microsoft Authenticator / Entra ID (IdP·MFA)', '●', '◐', '●', '◐', '회사 계정 로그인'],
  ['Okta Verify · FastPass (IdP·MFA)', '●', '◐', '●', '—', '회사 계정 로그인, 보안 알림 메일'],
  ['Cisco Duo Verified Push (MFA)', '●', '—', '?', '—', '회사 계정 로그인'],
  ['KnowBe4 PAB · PhishER (신고·분류)', '◐', '●', '●', '—', '회사 메일, Teams'],
  ['Proofpoint PhishAlarm · CLEAR (신고·분류)', '—', '●', '●', '◐', '회사 메일'],
  ['Microsoft Defender for Office 365 신고', '—', '◐', '●', '◐', 'Outlook 메일'],
  ['Google Workspace 보안 알림', '◐', '●', '●', '◐', 'Gmail, Google 계정'],
  ['털린 내 정보 찾기 (공공, 개인)', '—', '●', '◐', '—', '개인 계정 정보'],
  ['금융권 안심차단 3종 · 엠세이퍼 (공공, 개인)', '●', '◐', '◐', '—', '개인 금융·통신 명의'],
  ['모의훈련(KISA·국내 업체)', '◐', '—', '◐', '—', '회사 메일(훈련)'],
  [{ t: 'BEFORE (설계 기준, 검증은 24장)', bold: true }, '◐ 판단 지원(차단 없음)', '● 관계망', '● 유형별 과제·보고', '● 이행·검증·종결', '직원이 받은 요청 전반(자기 보고 기반)'],
];
const COMP_ROWS = competitorMatrix();
add(T([1.35, 0.78, 0.98, 0.82, 0.78, 1.3], ['제품·서비스', 'PREVENT', 'UNDERSTAND', 'RESPOND', 'RECOVER', '다루는 채널(문서 기준)'],
  COMP_ROWS ? COMP_ROWS.map(r => r.map((c, k) => (k === 0 && /BEFORE/.test(c)) ? { t: mdPlain(c), bold: true } : mdPlain(c))) : COMP_FALLBACK));
add(SMALL(COMP_ROWS ? 'research/competitors.md §5 표를 빌드 때 그대로 옮겼다(행 합치기·값 변경 없음).' : 'research/competitors.md §5 표를 읽지 못해 요약표를 사용했다.'));
add(SMALL('범례: ● 공식 자료로 확인된 기능이 직접 다룸 · ◐ 조건부·간접 · — 공개 자료에서 확인하지 못함 · ? 비공식 자료로만 확인. 출처 URL은 research/competitors.md §9.'));
add(H2('포지셔닝: 무엇을 보완하는가'));
add(T([1.3, 3], ['틈', 'BEFORE가 이어 붙는 방식'], [
  ['기술 통제가 닿지 않는 요청', '숫자 일치·피싱 저항 인증은 잘못된 승인을 기술로 막는 더 강한 통제다. BEFORE는 이를 대체하지 않고, 인증번호를 묻는 전화·과한 앱 권한·전체 동의·회사 메일 밖 메시지 앞의 판단을 같은 틀(의도 대조)로 돕는다.'],
  ['신고 이후의 조율', '신고 버튼과 분류·격리는 이미 여러 제품이 제공한다. BEFORE의 시도는 신고 뒤 "무엇이 이미 노출됐는지"를 유형으로 정리하고 그 유형에 맞는 개인·조직 조치를 직원과 담당자가 함께 진행·검증하는 흐름이다(효과는 가설).'],
  ['공공 서비스의 순서', '털린 내 정보 찾기·안심차단·엠세이퍼 같은 무료 공공 수단은 이미 많다. BEFORE는 이를 대체하지 않고 상황에 맞는 순서로 연결한다(sources.json의 검증된 창구만).'],
]));
add(H2('약점과 대응'));
add(T([1.3, 3], ['약점', '대응'], [
  ['막지 못한다', '규칙 기반 판단 지원이며 차단 기능이 없다. 인증 통제와 함께 쓰는 보완재로만 설명한다.'],
  ['자기 보고에 의존', '직원이 앱을 열어야 작동한다. 향후 IdP·메일 보안의 신고 이벤트를 사건 입력으로 받는 연동을 우선 검토(27·28장, 미구현).'],
  ['결정 하나를 더 늘릴 위험', '이미 신고 버튼이 있는 조직에서 "어디로 신고하지?" 혼란 가능 → 독립 앱보다 연동이 우선.'],
  ['판정 금지가 약해 보일 수 있음', '자동 판정 제품과 비교될 수 있으나 의도된 설계다(D1, 21장).'],
]));

/* ================================================================== */
/* 06 Product Vision                                                  */
/* ================================================================== */
add(H('06'));
add(...NOTE(['**비전** 클릭하기 전에, 이해할 권리. — 누구도 이해하지 못한 채 승인하지 않고, 실수한 뒤에도 혼자 남지 않게 한다.', '**미션** 한 사람의 잘못된 판단이 기업과 사회 전체의 사이버 위협으로 번지는 위험을 줄인다.', '**철학** 기존 보안 기술이 시스템의 취약점을 보호한다면, BEFORE는 시스템을 사용하는 사람의 판단과 대응 과정을 보호한다. 사람을 가장 약한 고리로 보지 않고, 충분한 정보로 스스로 판단하고 실수 뒤에도 대응할 수 있도록 지원받아야 할 존재로 본다.']));
add(H2('하나의 연속된 경험'));
add(T([0.9, 1.4, 1.6, 1, 0.8], ['단계', '사용자의 질문', 'BEFORE의 응답', '주 화면', '기능'], [
  ['PREVENT', '"이 요청, 내가 한 게 맞나?"', '핵심 의미 1문장 · 판단 질문 1개 · 권장 행동 1개 · 불확실성', 'Mobile 검토하기', 'FR-1–7'],
  ['UNDERSTAND', '"어디까지 번질 수 있나?"', '요청→의도→신호→노출→잠재 피해→조치→담당→검증 관계망', 'Command 사건 상세', 'FR-17·18·23'],
  ['RESPOND', '"무엇을, 어디서, 어떤 순서로?"', '노출 유형별 과제(이유·방법·장소·상태·담당·출처)', 'Mobile 노출 선택 / Command 계획', 'FR-8–10·13'],
  ['RECOVER', '"끝났다고 말할 수 있나?"', '상태 파이프라인, 직원 보고와 담당자 검증 구분, 타임라인, 종결', '양쪽 사건 화면', 'FR-11·14–16·19'],
]));
add(H2('감정 곡선: 혼란 → 이해 → 판단 → 통제 → 안도'));
add(T([0.8, 1.8, 1.8], ['단계', '화면 장치', '디자인 표현'], [
  ['혼란', '큰 선택지 하나씩: "무엇을 받았나요?"', '여백 넓게, 정보량 최소, 경고색 없음'],
  ['이해', '핵심 의미 한 문장', '굵은 본문 크기 문장, 쉬운 말'],
  ['판단', '질문 하나 + 의도 대조 결과', '주의 상태는 삼각형 아이콘+문구(색만 쓰지 않음)'],
  ['통제', '권장 행동 하나(하단 고정 버튼), 보고 상태', '명료함 강조색(clarity), 저장 상태 문구'],
  ['안도', '담당자 확인·계획 도착·검증 완료', '해결 상태(체크), 짧은 완료 피드백'],
]));
add(H2('BEFORE가 아닌 것'));
['피싱 문자 탐지기나 악성 URL 검사기가 아니다(메시지 신호는 판단 보조의 일부).', '개인정보 유출 조회 서비스가 아니다(공식 조회 서비스로 안내).', '일반 보안 교육 앱이나 AI 챗봇이 아니다.', '위험 점수 계산기나 보안 정보를 나열하는 대시보드가 아니다.'].forEach(t => add(BUL(t)));

/* ================================================================== */
/* 07 Product Strategy                                                */
/* ================================================================== */
add(H('07'));
add(P('**포지셔닝** 기업이 이미 쓰는 인증·메일 보안과 공공 대응 서비스 사이의 "사람의 판단과 대응 조율" 공백을 메우는 보완재. 대체재로 주장하지 않는다(5장).'));
add(P('**초기 시장** 보안팀과 일반 직원 사이의 협업이 필요한 기업. 중견·중소기업은 모의훈련 열람률이 대기업보다 높았고(E15 세부), 민간기업의 유출 대응 매뉴얼 보유율이 낮다(E6). 이는 시장 규모가 아니라 필요의 근거다. 향후 확장: 금융·통신, 학교·공공기관, 가족 단위(28장).'));
add(H2('우선순위와 범위'));
add(T([0.5, 1.4, 2.4], ['등급', '정의(지시문 §28)', 'BEFORE MVP의 요구'], [
  ['P0', '제품의 존재 이유', `${FRS.filter(f => f.pr === 'P0').map(f => f.id).join(', ')} — 의도 대조, 사건 보고, 실서버 양방향, 유형별 대응, 담당자 계획 전달, 인증·권한`],
  ['P1', '제품 완성도', `${FRS.filter(f => f.pr === 'P1').map(f => f.id).join(', ')} — 관계망, 타임라인, PWA, 오프라인·백업 모드, 구성원 관리`],
  ['P2', '차별화·연출', `${FRS.filter(f => f.pr === 'P2').map(f => f.id).join(', ')} — 요약 공유. 고급 모션·3D는 발표에서만, AI 분석은 향후(21장)`],
]));
add(P('**시간 부족 시 축소 순서(가속 지시문 §6)** ① 부가 AI 기능 ② 추가 시연 시나리오 ③ 장식용 3D·복잡한 애니메이션 ④ 부가 통계·보조 화면 ⑤ 핵심 가치와 무관한 기능. 완성하지 못한 기능은 29장과 28장 "향후 계획"으로 분리한다.'));
add(H2('전략적 선택'));
add(T([1.2, 1.7, 1.5], ['선택', '이유', '포기한 것'], [
  ['하나의 사건을 처음부터 끝까지', '기능 수보다 핵심 경험의 완결이 제품의 존재 이유를 증명한다.', '시나리오·화면의 폭'],
  ['직원과 담당자, 두 화면', '협업 단절(P4)은 한쪽 화면으로 풀 수 없다. 모바일은 축소판이 아니다(D9).', '단일 반응형 화면의 단순함'],
  ['차단하지 않고 이해시키기', '웹앱이 OS 인증 버튼을 차단·감시할 수 있다고 가정하지 않는다.', '자동 차단의 강한 효과'],
  ['훈련 모드부터', '실제 데이터 없이 가상 조직으로 도입 경험을 시작해 개인정보 위험을 낮춘다.', '실제 운영 데이터 검증(향후)'],
]));
add(H2('측정할 지표(측정 전 — 수치 없음)'));
add(T([1.4, 1.6, 1.2], ['지표', '정의', '연결'], [
  ['잘못된 승인률', '의도와 다른 요청을 승인한 비율(훈련 시나리오)', 'P1, H1-1, T11'],
  ['보고 전달률', '의심 요청 중 보안팀까지 보고된 비율', 'P4, H4-1'],
  ['확인까지 걸린 시간', '보고 → 담당자 확인(이벤트 시각으로 계산)', 'P4, FR-23'],
  ['필수 조치 완료율', '직원 과제 중 검증 완료 비율', 'P3, H3-1'],
]));

/* ================================================================== */
/* 08 Personas                                                        */
/* ================================================================== */
add(H('08'));
add(...CAUTION(['**모두 가상 인물이다.** 실제 사용자 관찰·인터뷰는 아직 하지 않았다. 아래 내용은 근거(E#)에서 출발한 가설이며, 사용자 실증(T11, 향후)으로 확인해야 한다.']));
const persona = (name, rows) => { add(H2(name)); add(T([1, 3.2], null, rows)); };
persona('P-A 민지 — 하루마켓 고객지원 직원(가상)', [
  ['상황', '가상 쇼핑몰 하루마켓의 고객지원 직원. 회사 계정 로그인에 휴대폰 승인 앱을 쓴다. 새벽에 본인이 요청하지 않은 로그인 승인 요청이 세 번째로 온다.'],
  ['목표', '빨리 알림을 끄고 잠들고 싶다. 하지만 회사에 문제를 만들고 싶지 않다.'],
  ['어려움(가설)', '승인/거부 두 버튼만 보인다(P1). 누구에게 알려야 하는지, 알리면 귀찮아질지 모른다(P4). 이미 비밀번호를 어딘가에 입력했는지 기억이 흐리다(P3).'],
  ['기기·제약', '휴대폰 한 손 조작, 짧은 집중, 어두운 환경, 불안한 감정 상태.'],
  ['요구', 'N1, N2, N6, N9'],
]);
persona('P-B 서준 — 하루마켓 정보보호 담당(가상)', [
  ['상황', '보안 담당 1~2명이 수백 명의 계정·권한을 관리한다. 직원 신고는 메신저·전화로 흩어져 온다.'],
  ['목표', '의심 사건을 빨리 확인하고, 직원이 무엇을 했는지 정확히 알고, 조치 이행을 검증해 기록을 남긴다.'],
  ['어려움(가설)', '첫 신호가 늦다(P4). 하나의 승인이 어디까지 번질 수 있는지 그리기 어렵다(P5). 직원의 "했어요"를 검증할 근거가 없다.'],
  ['기기·제약', 'PC 대형 화면, 여러 사건 동시 처리, 기록·감사 요구.'],
  ['요구', 'N7, N8, N10'],
]);
persona('P-C 하은 — IT 관리자(가상)', [
  ['상황', '계정 잠금·세션 종료·권한 회수를 실제로 실행하는 사람. BEFORE에서는 보안 담당자 역할(security_admin)로 함께 사용.'],
  ['목표', '담당자 과제(예: 세션 종료)를 받아 처리하고 검증 상태를 남긴다.'],
  ['요구', 'N8, N10. 별도 IT 관리자 역할 분리는 향후 계획.'],
]);
persona('P-D 노출 의심 개인(가상)', [
  ['상황', '인증번호를 알려 달라는 전화를 받고 이미 일부를 말했을 수 있다.'],
  ['목표', '실제 번호를 다시 입력하지 않고, 지금 해야 할 일을 순서대로 알고 싶다.'],
  ['범위', 'MVP에서는 조직 구성원으로만 사용 가능. 개인·가족 단위 단독 사용은 향후 계획.'],
  ['요구', 'N3, N4, N5'],
]);
add(H2('이해관계자'));
add(T([1.2, 3], ['이해관계자', '관심과 영향'], [
  ['도입 결정자(CISO·대표)', '도입 비용, 기존 시스템과의 관계, 책임 소재'],
  ['개인정보 보호책임자', '수집 항목, 보존 기간, 처리 근거 — 법률 검토 필요(미완료)'],
  ['직원 대표·노무', '감시 도구로 오용될 우려(R11) — 직원이 직접 고른 요청만 보고, 자동 수집 없음'],
]));

/* ================================================================== */
/* 09 JTBD                                                            */
/* ================================================================== */
add(H('09'));
add(T([0.45, 1.5, 1.4, 1.4, 0.55, 0.75], ['ID', '상황(When)', '동기(I want to)', '기대 결과(So I can)', '요구', '기능'], [
  ['J1', '요청하지 않은 로그인 승인 알림이 반복될 때', '내가 시작한 것인지 바로 확인하고', '잘못 승인하지 않고 알림을 끝낼 수 있다', 'N1·N2', 'FR-1–4'],
  ['J2', '"인증번호를 알려 달라"는 전화를 받을 때', '정상적인 요청인지 알고', '알려 주지 않고 대화를 끊을 수 있다', 'N3', 'FR-3'],
  ['J3', '손전등 앱이 SMS 읽기 권한을 요구할 때', '그 권한이 허용하는 일을 알고', '필요 없는 권한을 거절할 수 있다', 'N3', 'FR-3'],
  ['J4', '회원가입 화면에 전체 동의가 미리 체크돼 있을 때', '필수와 선택을 구분하고', '필수 항목만 동의할 수 있다', 'N3', 'FR-3'],
  ['J5', '이미 정보를 알려 줬을지 모를 때', '값을 다시 쓰지 않고 유형만 고르고', '지금 해야 할 일을 순서대로 할 수 있다', 'N4·N5', 'FR-8–10'],
  ['J6', '이상한 요청을 받았을 때', '한 번에 보안팀에 알리고', '담당자가 확인했는지 볼 수 있다', 'N6·N9', 'FR-11·20'],
  ['J7', '새 사건이 들어왔을 때(담당자)', '번질 수 있는 범위를 보고', '맞춤 계획을 직원에게 보낼 수 있다', 'N7', 'FR-12·13·17'],
  ['J8', '직원이 "했어요"를 보냈을 때(담당자)', '이행을 확인하고', '근거를 남기고 종결할 수 있다', 'N8', 'FR-15·16·19'],
]));
add(H2('채택을 움직이는 힘(가설)'));
add(T([1, 3.2], ['힘', '내용'], [
  ['밀어내는 힘', '반복 승인 알림의 피로, 누구에게 알려야 할지 모르는 불안'],
  ['끌어당기는 힘', '한 문장 의미와 한 개의 행동, 보고 뒤 상태가 돌아온다는 확신'],
  ['불안', '"보고하면 내 실수가 드러날까", "회사가 내 휴대폰을 보나" → 직원이 고른 정보만, 자동 수집 없음을 화면에 명시'],
  ['습관', '메신저로 캡처 보내기 → 같은 한 번의 행동으로 대체할 만큼 빨라야 함'],
]));

/* ================================================================== */
/* 10 User Journey                                                    */
/* ================================================================== */
add(H('10'));
add(LEAD('훈련 시나리오(가상): 하루마켓 직원 민지에게 본인이 요청하지 않은 로그인 승인 요청(새벽 2:14, 해외 위치, 세 번째)이 도착한다. 화면에는 "훈련 시나리오 · 가상 데이터"를 표시한다.'));
add(T([0.35, 1.3, 1.1, 0.55, 1.4, 0.6], ['#', '사용자 행동', '화면', '감정', '제품 응답', '기능'], [
  ['1', '민지가 승인 요청을 BEFORE에서 검토', 'Mobile 검토하기', '혼란', '"무엇을 받았나요?" 큰 선택지, 시나리오면 내용 미리 채움', 'FR-1'],
  ['2', '"안 했어요" 선택', 'Mobile', '혼란→이해', '의도 입력', 'FR-2'],
  ['3', '불일치와 권장 행동 확인', 'Mobile 결과', '이해→판단', '"누군가 당신의 비밀번호로 로그인하려는 중일 수 있어요" + 질문 1개 + "거부 후 보안팀에 알리기" + MFA 피로 신호', 'FR-3·4·6'],
  ['4', '노출 정보 유형 선택 후 보고', 'Mobile', '판단→통제', '맞춤 대응 미리보기, 저장 상태 "서버에 저장됨/전송 대기"', 'FR-8·9·11'],
  ['5', '담당자 화면에 새 사건 등장', 'Command 사건 목록', '—', '실시간 등장 + 알림', 'FR-12'],
  ['6', '담당자가 관계망 확인', 'Command 사건 상세', '—', '확인/의심/가능성 구분 관계망', 'FR-17'],
  ['7', '담당자가 대응 계획 전송', 'Command', '—', '엔진 제안 → 수정 → 보내기', 'FR-13'],
  ['8', '휴대폰에 계획 도착', 'Mobile 사건', '통제', '과제 목록, 담당자 확인 상태', 'FR-14'],
  ['9', '민지가 조치 보고 → PC 갱신 → 검증·종결', '양쪽', '안도', '타임라인·집계 갱신, 직원 보고와 검증 구분', 'FR-15·16·19'],
]));
add(H2('예외 상태 설계'));
add(T([1.1, 1.6, 1.6], ['상황', '화면 표현', '원칙'], [
  ['오프라인', '"전송 대기" + 재연결 시 자동 전송, 다른 조작은 "연결되면 다시 시도"', 'D6, FR-11'],
  ['서버 준비 안 됨(RPC 없음)', '"서버 준비 중" + 백업 시연 모드 안내', 'NFR-7'],
  ['다른 곳에서 먼저 바뀜', '"다른 곳에서 먼저 바뀌었어요" 후 최신 데이터로 갱신', 'NFR-6'],
  ['권한 없음', '역할에 맞지 않는 조작은 서버가 거부하고 이유 안내', 'D7'],
  ['정보 부족', '"모름" 수준 + 필요한 정보 1개만 질문', 'FR-5'],
  ['백업 시연 모드', '"백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만" 상시 표시', 'FR-24'],
]));

/* ================================================================== */
/* 11 Product Philosophy                                              */
/* ================================================================== */
add(H('11'));
add(P('**제품 철학 한 문장** 판단은 사람에게, 이해는 BEFORE가 — 사용자는 무엇이 서버에 갔고 누가 확인했는지 정확히 알며, BEFORE는 모르는 것을 안다고 말하지 않는다.'));
add(T([0.45, 1.1, 2.6, 0.7, 1.1], ['ID', '원칙', '화면·코드에서의 규칙', '요구', '근거 이론'], PRINC.map(d => [d.id, d.name, d.rule, d.n.replace(/·/g, ', '), d.th])));
add(H2('원칙이 충돌할 때의 결정'));
add(T([1.3, 3], ['갈등', '선택과 이유'], [
  ['풍부한 근거 vs 인지 부담', '휴대폰은 의미·질문·행동 먼저, 근거는 펼쳐 보기. PC는 요약·관계망·계획을 한 화면 분할로(D2, D9).'],
  ['강한 경고 vs 경고 피로', '확인된 위험에만 붉은색. 불일치는 주의 상태(삼각형+문구). 반복 경고 최소화(D8).'],
  ['빠른 보고 vs 정보 보호', '자유 입력은 "개인정보를 지우세요" 안내 + 저장 전 마스킹. 노출은 유형만(D4).'],
  ['자동화 vs 책임', 'AI 판정을 넣지 않는다. 틀린 안심이 피해로 이어질 수 있어 결과는 판단 보조로만(D1, 21장).'],
  ['멋진 연출 vs 조작 안정성', '3D·영화적 연출은 발표에서만, 앱은 상태 변화를 알리는 짧은 모션만(17장).'],
]));

/* ================================================================== */
/* 12 HCI Principles                                                  */
/* ================================================================== */
add(H('12'));
add(H2('제품의 헌법: 여섯 가지 가치'));
add(T([0.85, 1.4, 2, 0.9], ['가치', '질문', 'BEFORE의 결정', '검증'], [
  ['유용성', '실제로 중요한 문제를 해결하는가?', 'P1–P5에 근거한 한 사건의 끝까지 흐름만 P0', 'AC-21, AC-25'],
  ['사용성', '설명 없이 핵심 과제를 하는가?', '탭 3개, 주 행동 하나, 단계별 큰 선택지', 'AC-19, AC-25'],
  ['감성', '신뢰·안정감·통제감을 주는가?', 'Quiet Intelligence, 감정 곡선 설계', 'AC-25(향후)'],
  ['신뢰성', '근거와 불확실성을 이해할 수 있는가?', '신호마다 관찰/추론 구분, 불확실성 한 줄, 출처·검증일', 'AC-3, AC-6'],
  ['보안성', '정보와 권한을 적절히 보호하는가?', 'RLS+RPC, 유형만 수집, 마스킹, 감사 기록', 'AC-16, AC-17, AC-22'],
  ['회복력', '오류·장애·외부 실패에 대응하는가?', 'outbox, 전송 대기, 서버 미준비 안내, 백업 모드', 'AC-15'],
]));
add(H2('이론의 적용 — 장식이 아니라 결정과 시험으로'));
add(T([1, 1.75, 1.5, 0.75], ['이론', '적용한 결정', '기계적 적용을 피한 지점', '검증'], [
  ["Hick's Law", '결과 화면의 권장 행동은 하나', '메뉴를 무조건 줄이지 않음: Command는 분석 공간이라 정보 밀도를 유지', 'AC-19'],
  ["Fitts's Law", '모바일 주 버튼 하단 고정 56px, 터치 44px 이상', 'PC는 포인터 정밀도에 맞춘 밀도', 'AC-20'],
  ["Jakob's Law", '하단 탭, 드로어, 대화상자 등 익숙한 패턴', '보안 대시보드 관습(붉은 경보판)은 따르지 않음', '—'],
  ["Miller's Law", '결과는 의미·질문·행동 3요소', '"7±2"를 항목 수 제한으로 쓰지 않음', '—'],
  ['게슈탈트', '관계망 열 배치(왼→오 인과), 선 모양으로 확실성 구분', '—', 'AC-13'],
  ['인지부하·점진적 공개', '"자세한 근거" 펼치기, 단계별 질문', '긴급 상황 정보는 숨기지 않음', 'AC-19'],
  ['Nielsen 휴리스틱', '상태 가시성(연결·저장), 오류 예방(서버 전이 강제), 회복(재시도)', '—', 'AC-15'],
  ['Doherty Threshold', '조작 피드백 0.4초 이내를 목표(미측정)', '측정 전 수치 주장 없음', 'AC-21'],
  ['심미적 사용성·Peak-End', '끝 경험을 "검증 완료·안도"로 설계', '장식 그라데이션·글래스모피즘 금지', 'AC-25(향후)'],
  ['Norman 어포던스·피드백', '버튼 모양·상태 문구, 저장 결과 즉시 표시', '—', 'AC-19'],
  ['WCAG 2.2', '대비·포커스·대체 텍스트·모션 감소', '전체 충족을 주장하지 않음(22장)', 'AC-20'],
  ['유니버설 디자인', '큰 글씨(모바일 본문 17px), 쉬운 말, 색 외 단서', '—', 'AC-25(향후)'],
]));

/* ================================================================== */
/* 13 Functional Requirements                                         */
/* ================================================================== */
add(H('13'));
add(LEAD('각 요구는 사용자 요구(N)와 설계 원칙(D)에 근거하고 인수 기준(AC)으로 검증된다. 검증 결과는 24장.'));
add(T([0.55, 2.5, 0.95, 0.42, 0.6, 0.55, 0.75], ['ID', '요구사항', '모듈', '등급', '요구', '원칙', '기준'], FRS.map(f => [f.id, f.name, f.mod, f.pr, f.n.join(', '), f.d.join(', '), f.ac.length ? f.ac.join(', ') : '향후 검증'])));
add(H2('구현 근거 파일 (빌드 시점 저장소 확인, 자동 생성)'));
add(SMALL('파일이 있다는 것은 구현이 완성됐다는 증거가 아니다. 완성 여부는 24·25장의 시험 결과로만 판단한다.'));
const CODE = [
  ['shared/engine.js', '규칙 엔진(PREVENT·RESPOND)', 'FR-1–10'], ['shared/graph.js', '관계망 모델(UNDERSTAND)', 'FR-17'],
  ['shared/mask.js', '개인정보 형태 마스킹', 'FR-7'], ['shared/sources.js', '검증된 공식 창구 목록', 'FR-10'],
  ['shared/data.js', '데이터 계층(Supabase·outbox·구독)', 'FR-11·20·26'], ['shared/mock.js', '백업 시연 백엔드', 'FR-24'],
  ['shared/transitions.js', '공용 상태 전이 규칙', 'FR-15'], ['shared/ui.js', '공용 컴포넌트 동작', 'FR-20'],
  ['shared/outbox.js', '오프라인 보고 보관함(outbox)', 'FR-11'], ['shared/errors.js', '오류 표준화(한국어 문구)', 'FR-20, NFR-7'],
  ['shared/config.js', 'Supabase 주소·publishable 키, 백업 모드 선택', 'FR-24, NFR-3'],
  ['apps/mobile/index.html', 'BEFORE Mobile', 'FR-1–11·14'], ['apps/mobile/sw.js', 'PWA 서비스워커', 'FR-25'],
  ['apps/command/index.html', 'BEFORE Command', 'FR-12·13·16–19·22·23'], ['apps/web/index.html', '소개 웹사이트', '—'],
  ['supabase/before_v3.sql', 'v3 스키마·RLS·RPC', 'FR-15·16·21·22, NFR-1–6'], ['supabase/before_v3_rollback.sql', 'v3 롤백', 'NFR-12'],
  ['tests/unit/engine.test.mjs', '엔진 단위 시험', 'T1'],
  ['tests/db/rls_v3_test.py', 'DB 권한 시험', 'T2'], ['tests/db/live_v3_security.py', '실서버 보안 시험', 'T3'],
  ['tests/e2e/mobile_mock.js', 'Mobile 화면 시험(백업 모드)', 'T4'], ['tests/e2e/command_mock.js', 'Command 화면 시험(백업 모드)', 'T5'],
  ['tests/e2e/before_mock.js', '통합 흐름 시험(백업 모드)', 'T6'], ['tests/e2e/before_live.js', '실서버 양방향 시험', 'T7'],
];
add(T([1.6, 1.7, 1.2, 0.9], ['파일', '역할', '관련 요구', '빌드 시 존재'], CODE.map(([f, r, q]) => [f, r, q, exists(f) ? { t: '있음', color: RES } : { t: '없음', color: GRAY }])));
add(H2('향후 계획 (이번 MVP에서 구현하지 않음)'));
[
  'OS 인증 버튼의 직접 차단, 다른 앱 자동 감시(일반 웹앱으로는 불가능하다고 보고 가정하지 않음)',
  '브라우저 확장, 기업 IdP·메일 보안 신고 이벤트 연동(Entra·Okta·Google·Defender 등, 5장)',
  '화면 공유·이미지 분석, 푸시 알림, 계정 복구·정식 로그인(현재 익명 인증 + 초대 코드)',
  'IT 관리자 별도 역할, 다조직 관리, 보존 기간 자동 삭제, 다국어',
  'AI 보조 설명(21장의 관문 통과 후에만)',
].forEach(t => add(BUL(t)));

/* ================================================================== */
/* 14 NFR                                                             */
/* ================================================================== */
add(H('14'));
add(T([0.6, 0.6, 2.6, 1, 0.6], ['ID', '범주', '요구', '검증 방법', '기준'], NFRS.map(n => [n.id, n.cat, n.text, n.how, n.ac.length ? n.ac.join(', ') : '향후'])));
add(H2('성능 측정 항목 (측정 전 수치 없음)'));
add(T([1.3, 1.8, 1.2], ['항목', '측정 방법', '측정값'], [
  ['초기 페이지 로딩', 'Playwright 탐색 타이밍(휴대폰 에뮬레이션, 캐시 없음)', '미측정'],
  ['조작 반응성', '주요 버튼 → 화면 갱신까지', '미측정'],
  ['실시간 동기화 지연', '휴대폰 보고 시각 → PC 목록 등장 시각(T7)', suiteResult('e2e_live').kind === 'pass' ? 'T7 증거 참조' : '미측정'],
  ['네트워크 장애 복구', '오프라인 → 재연결 후 보관함 전송 완료까지', '미측정'],
  ['메모리·리소스', '브라우저 성능 도구', '미측정'],
]));
add(SMALL('측정값은 실제 측정 결과가 reports/에 기록될 때만 채운다. 목표치는 설계 기준이며 달성 주장이 아니다.'));

/* ================================================================== */
/* 15 IA                                                              */
/* ================================================================== */
add(H('15'));
add(H2('배포 경로 구조'));
add(T([1.6, 1.2, 2], ['산출물', '소스', '경로'], [
  ['소개 웹사이트 + 시연 진입', 'apps/web/', '/ (구 ?join=CODE는 /v1/로, /about/은 /로 이동)'],
  ['BEFORE Mobile(직원 PWA)', 'apps/mobile/', '/m/ (서비스워커 scope /m/)'],
  ['BEFORE Command(담당자 PC)', 'apps/command/', '/command/'],
  ['시연 진입', 'apps/web/start/', '/start/ (Command 열기, 휴대폰 QR, 백업 모드)'],
  ['공용 디자인 시스템·엔진·데이터 계층', 'shared/', '/shared/'],
  ['HTML 발표', 'deck/', '/deck/'],
  ['최종 기획서', 'prd/', '/prd/'],
  ['한번더 v1(보존)', 'app/', '/v1/'],
]));
add(H2('BEFORE Mobile — 하단 탭 3개(엄지 영역)'));
add(T([0.9, 1.6, 2], ['탭', '화면', '목적과 주 행동'], [
  ['오늘', '보안 상태, 진행 중 사건, 지금 할 일 1~3개, 연결 상태, 훈련 시나리오', '다음 할 일로 바로 이동'],
  ['검토하기(가운데)', '① 무엇을 받았나요 ② 요청 내용 ③ 지금 하려던 일 → 결과 → 노출 선택 → 보고', '주 행동: 하단 고정 버튼 하나'],
  ['기록', '내 사건 목록 → 사건 화면(파이프라인·계획·과제·메모·타임라인)', '과제 "했어요"'],
  ['시작(최초)', '초대 코드/QR 참여, 표시 이름만 입력', '실명·연락처를 받지 않음'],
]));
add(H2('BEFORE Command — 좌측 레일'));
add(T([0.9, 1.9, 1.7], ['레일', '화면', '목적'], [
  ['현황', '상태별 사건 수, 확인 대기, 직원 조치 대기, 확인까지 걸린 시간(이벤트로 계산)', '상황 인식. 데이터 없으면 빈 상태'],
  ['사건', '실시간 목록(필터) → 분할 상세: 요약·관계망·노출·대응 계획·과제 검증·타임라인·메모·요약 복사·종결', '분석에서 행동으로'],
  ['구성원', '초대 코드·QR, 재발급, 내보내기', '조직 범위 관리'],
  ['상단 막대', '조직 이름, 연결 상태, 마지막 동기화, 훈련 배지', '항상 보이는 상태'],
]));
add(P('**공유 객체 모델** 두 앱은 같은 사건(incident)을 중심으로 이벤트·노출·과제를 공유한다. 화면 구조는 다르지만 상태 이름·아이콘·문구는 같다(16장).'));

/* ================================================================== */
/* 16 Design System                                                   */
/* ================================================================== */
add(H('16'));
add(P('**Quiet Intelligence — 고요한 지능** 보안 제품의 관습(공포, 경고음, 붉은색, 해커 이미지, 네온)을 거부하고, 불안한 순간에 명료함과 통제감을 준다. 모바일은 따뜻한 종이 바탕의 인간적 분위기, Command는 차가운 회색의 정제된 분석 공간. 두 화면은 같은 토큰을 공유해 하나의 브랜드로 느껴진다. 소스: shared/tokens.css, base.css, components.css, ui.js.'));
add(H2('색과 의미 상태 (색만으로 구분하지 않음)'));
add(T([1.1, 0.8, 1, 2.1], ['토큰', '값', '모양·아이콘', '의미와 규칙'], [
  ['--ink-900 / 700 / 500', '#121417 / #2B2F36 / #5A616B', '—', '본문·보조 글자'],
  [{ t: '--clarity-600', color: CLAR, bold: true }, '#2F54D9', '—', '브랜드 강조(명료함), 진행·통제 상태'],
  [{ t: '확인 필요·모름', color: GRAY, bold: true, fill: UNK_BG }, '#5A616B', '점선 테두리 + 물음표', '정보 부족, 미검증'],
  [{ t: '주의·불일치', color: CAUT, bold: true, fill: CAUT_BG }, '#9A5B00 / #FFF3DF', '삼각형', '의도와 다른 요청'],
  [{ t: '확인된 위험', color: CRIT, bold: true, fill: CRIT_BG }, '#B42318 / #FDECEA', '느낌표', '아껴 쓴다(확인된 것만)'],
  [{ t: '해결·안도', color: RES, bold: true, fill: RES_BG }, '#1E7A4C / #E7F4EC', '체크', '검증 완료'],
  ['바탕', '#F7F5F0(모바일) / #F4F5F7(Command)', '—', '다크: #0F1114 바탕, 상태색 밝기 보정(대비 4.5:1 목표)'],
]));
add(H2('타이포·간격·형태'));
add(T([1, 3.2], ['항목', '규칙'], [
  ['글꼴', 'Pretendard Variable(로컬 vendor/, 외부 CDN 없음). 영문은 꼭 필요할 때만.'],
  ['크기', '12/14/16/18/22/28/36/48/64px. 본문 16(모바일 17), 행간 1.55, 숫자는 tabular-nums.'],
  ['간격', '4pt 체계: 4/8/12/16/24/32/48/64.'],
  ['반경·그림자', '컨트롤 6px, 패널 10px(그 이상 금지). 그림자 거의 없음, 1px 선과 여백으로 구분.'],
  ['터치', '최소 44px, 모바일 주 버튼 56px 하단 고정.'],
]));
add(H2('컴포넌트(모바일·Command 공용)'));
add(T([1.3, 3], ['컴포넌트', '쓰임'], [
  ['버튼', 'primary / secondary / quiet / danger-quiet'],
  ['입력·선택칩·세그먼트', '유형·의도·노출 선택'],
  ['상태 배지 · 파이프라인', '아이콘+문구, 5단계 진행 표시'],
  ['타임라인 · 드로어/모달(<dialog>)', '사건 이력, 상세 열기'],
  ['토스트', 'aria-live, 최대 2개'],
  ['빈·로딩(스켈레톤)·오류·오프라인 상태', '가짜 데이터 없이 상태를 설명'],
  ['연결 상태 · 저장 상태', '"실시간 연결됨 · 마지막 동기화 hh:mm:ss", "저장 중… / 서버에 저장됨 / 전송 대기 / 실패·다시 시도"'],
]));
add(P('**브랜드 심볼 "The Pause"** 세로 막대 하나(멈춤) 뒤의 원 하나(클릭 지점). 클릭 직전의 한 박자를 뜻한다. 워드마크 BEFORE(굵게, 자간 0.04em). 파비콘·PWA 아이콘은 심볼에서 생성.'));
add(P('**금지 목록** 과도한 라운드·카드 반복, 범용 AI 대시보드, 무의미한 그라데이션, 장식 글래스모피즘, 모든 영역의 같은 강조, 지나치게 작은 글씨, 기능과 무관한 3D, 가짜 차트, 집중을 방해하는 애니메이션, 빨간색만의 위험 표현, 불필요한 영문 용어.'));
if (exists('apps/mobile/DESIGN.md') || exists('apps/command/DESIGN.md')) add(SMALL(`화면별 상세 설계: ${['apps/mobile/DESIGN.md', 'apps/command/DESIGN.md'].filter(exists).join(', ')}`));

/* ================================================================== */
/* 17 Interaction & Motion                                            */
/* ================================================================== */
add(H('17'));
add(P('모션은 장식이 아니라 정보 전달 수단이다. 사용자가 상태 변화를 놓치지 않게 하고, 그 외에는 움직이지 않는다.'));
add(T([1, 0.9, 2.3], ['토큰', '값', '용도'], [
  ['--dur-1', '120ms', '누름·선택 피드백'], ['--dur-2', '200ms', '상태 전환'], ['--dur-3', '320ms', '패널·드로어 열기'],
  ['--ease', 'cubic-bezier(.2,.8,.2,1)', '공통 감속 곡선'], ['모션 감소', '0.01ms', 'prefers-reduced-motion이면 사실상 끔'],
]));
add(T([1.2, 1.5, 1.4, 1.1], ['이벤트', '모션', '전달하는 정보', '모션 감소 시'], [
  ['신규 사건 수신(Command)', '목록 위에서 부드럽게 등장', '"방금 들어왔다"', '즉시 표시 + aria-live 알림'],
  ['상태 변경', '파이프라인 단계 채움', '어디까지 왔는가', '즉시 변경'],
  ['휴대폰→PC 전달', '저장 상태 문구 전환', '서버가 받았는가', '문구만'],
  ['대응 계획 도착(Mobile)', '과제 목록 등장 + 지원 기기 짧은 진동', '할 일이 생겼다', '진동 없음, 문구'],
  ['관계망 확장', '노드 선택 시 관련 경로 강조', '무엇과 연결되는가', '강조만'],
  ['완료 피드백', '체크 표시', '끝났다(안도)', '정적 체크'],
  ['오류·연결 끊김', '상태 막대 문구 변경', '무엇이 안 됐고 어떻게 다시 하나', '같음'],
]));
add(P('**제약** 강한 점멸·광과민성 효과 금지. 저성능 휴대폰에서도 핵심 기능이 동작해야 한다. 3D·WebGL은 발표 연출에서만 쓰고 실패 시 2D 대체 화면을 둔다. 햅틱은 navigator.vibrate 지원 기기에서만 짧게.'));

/* ================================================================== */
/* 18 Technical Architecture                                          */
/* ================================================================== */
add(H('18'));
const fx = (f, label) => exists(f) ? (label || f.replace(/^shared\//, '')) : `${label || f.replace(/^shared\//, '')}[빌드 시 없음]`;
add(SMALL('계약(ARCHITECTURE.md) 기준 구성이다. "[빌드 시 없음]"은 이 문서를 만든 시점에 저장소에 그 파일이 없었다는 뜻이며, 해당 부분은 구현 완료로 보지 않는다(13장 표 참조).'));
add(T([1.1, 1.8, 2], ['계층', '구성', '책임'], [
  ['표현', 'apps/mobile(PWA), apps/command, apps/web, deck', '화면, 접근성, 상태 표시'],
  ['공용 모듈', ['shared/engine.js', 'shared/graph.js', 'shared/mask.js', 'shared/sources.js', 'shared/ui.js', 'shared/tokens.css'].map(f => fx(f)).map((x, i) => i ? x : 'shared/' + x).join(', '), '규칙 엔진, 관계망, 마스킹, 출처, 컴포넌트'],
  ['데이터 계층', ['shared/data.js', 'shared/mock.js', 'shared/transitions.js', 'shared/outbox.js', 'shared/errors.js'].map(f => fx(f, f === 'shared/data.js' ? 'data.js(createBackend)' : undefined)).map((x, i) => i ? x : 'shared/' + x).join(', '), 'RPC 호출, 실시간 구독, outbox, 오류 표준화, 백업 모드'],
  ['서버', 'Supabase: Postgres + RLS + SECURITY DEFINER RPC + Realtime + 익명 인증', '권한·전이·검증·감사의 최종 판정'],
  ['배포', 'GitHub Actions → docs/ → GitHub Pages, Netlify(docs/ 게시)', '시험 후 배포, 기존 링크 유지'],
]));
add(P('**데이터 흐름** 휴대폰 보고 → before_report_incident RPC(멱등·마스킹·검증) → incidents·incident_events 기록 → Realtime(RLS로 구독자별 필터) → Command 목록 갱신. 담당자 계획 → before_send_plan → response_tasks → 휴대폰 구독 갱신. 클라이언트는 테이블에 직접 쓰지 못한다.'));
add(H2('의사결정 기록 (DEC)'));
add(T([0.5, 1.1, 1.7, 1.2, 1.2], ['ID', '결정', '이유', '검토한 대안', '대가·위험'], [
  ['DEC-1', '바닐라 ES 모듈 PWA, 빌드 없음', '기존 한번더 코드와 CI·Pages 배포가 검증됨. 지시문 §16도 안정적 구현의 불필요한 이전을 금지. 의존성 공급망이 작다.', 'React+Vite+TypeScript', '타입 안정성 부족 → 단위 시험과 계약 문서로 보완'],
  ['DEC-2', 'Supabase RLS + SECURITY DEFINER RPC, 쓰기는 RPC만', '읽기 범위는 RLS로, 상태 전이·역할·입력 검증은 한 곳(RPC)에서 강제. 클라이언트 role 불신(지시문 §19).', '테이블 직접 쓰기 + 정책, 별도 API 서버', 'SQL 복잡도 → 로컬 Postgres 시험(T2)으로 보완'],
  ['DEC-3', '규칙 우선 엔진, 외부 AI 호출 없음', '설명 가능, 오프라인 동작, 민감정보 외부 전송 없음, 비용·키 관리 없음, 오판을 "판정"으로 보이지 않게.', 'LLM 분류·설명', '새로운 수법에 늦음 → 규칙 버전 관리, 향후 AI는 관문 통과 후(21장)'],
  ['DEC-4', '노출 정보는 유형만', '민감정보를 다시 입력하게 하는 것 자체가 새 위험. 대응 과제는 유형으로 충분히 달라진다.', '값 입력 후 조회', '정밀 진단 불가 → 공식 조회 서비스로 안내'],
  ['DEC-5', 'SVG 결정적 관계망', '같은 입력이면 같은 배치, 접근성 트리·키보드 순회 가능, 저사양에서 안정.', '물리 시뮬레이션 그래프, 3D', '연출 효과 감소 → 발표에서만 3D'],
  ['DEC-6', '익명 인증 + 초대 코드', '훈련 도입 마찰 최소, 실명·연락처 미수집. v2에서 검증된 방식.', '이메일·SSO 로그인', '기기 분실 시 계정 복구 불가 → 향후 정식 인증'],
  ['DEC-7', 'outbox는 보고만', '가장 중요한 첫 신호는 잃지 않게, 나머지 조작은 충돌 위험 때문에 온라인에서만.', '모든 조작 오프라인 큐', '오프라인 조작 범위 제한'],
  ['DEC-8', '백업 시연 모드(mock)', '발표장 네트워크 실패에 대비. 같은 API·같은 전이 규칙.', '녹화 영상만', '실서버로 오인 위험 → 상시 표시(R13)'],
  ['DEC-9', 'v2 비수정, v3 추가 + 롤백 SQL', '제출된 이전 버전 보존, 복구 가능성 확보.', 'v2 테이블 변경', '스키마 공존 복잡도'],
  ['DEC-10', 'GitHub Pages 주 배포 + Netlify 기존 주소 유지', '제출 링크 유지. Netlify는 발표가 제출됐으므로 루트를 /deck/로.', '단일 호스팅', 'Pages는 HTTP 헤더 설정 불가 → Netlify에서만 보안 헤더'],
]));

/* ================================================================== */
/* 19 Data Model                                                      */
/* ================================================================== */
add(H('19'));
add(LEAD('소스: supabase/before_v3.sql. v2 테이블(teams·members·items·join_attempts)은 건드리지 않는다. 롤백: before_v3_rollback.sql.'));
add(T([1.1, 2.3, 1.3], ['테이블', '핵심 열', '접근 범위'], [
  ['organizations', 'id(서버 생성 uuid), name 1..60, created_by', '그 조직 구성원'],
  ['org_invites', 'org_id, role, code(8자, 헷갈리는 글자 제외, 암호학적 난수)', '보안 담당자만'],
  ['profiles', 'user_id, display_name 1..20', '본인 + (담당자) 같은 조직 전원 + (직원) 자기 조직 담당자'],
  ['memberships', 'org_id, user_id, role(employee/security_admin)', '본인 행 + (담당자) 조직 전체 + (직원) 담당자 행. 클라이언트 쓰기 금지'],
  ['incidents', 'kind, intent, level, status, version, client_request_id, request≤4KB, analysis≤8KB, 단계별 시각', '담당자는 조직 전체, 직원은 자기가 보고한 사건(그 조직 구성원인 동안만)'],
  ['incident_events', 'type, payload, actor_id, created_at', '사건 열람 범위(before_can_view_incident). 수정 불가 타임라인'],
  ['exposure_types', 'code, label(시드 6종)', '로그인 사용자 누구나(참조 데이터)'],
  ['incident_exposures', 'incident_id, org_id, code, certainty(suspected/confirmed)', '사건 열람 범위. confirmed 설정은 담당자만(RPC)'],
  ['response_tasks', 'rule_id, title, why, how, where(https), source(https), owner_role, status, version', '사건 열람 범위'],
  ['audit_events', 'action, target_type, target_id, detail', '담당자만 조회, 누구도 수정·삭제 불가'],
  ['org_join_attempts', 'user_id, at', '추측 제한용(아무도 조회 불가)'],
]));
add(H2('상태 전이(서버 강제)'));
add(T([1.2, 1.6, 1.2, 1], ['현재', '동작(RPC)', '다음', '호출자'], [
  ['—', 'before_report_incident(멱등)', 'reported 보고됨', '조직 구성원'],
  ['reported', 'before_acknowledge', 'acknowledged 확인함', '보안 담당자'],
  ['reported·acknowledged·action_assigned·employee_reported', 'before_send_plan', 'action_assigned 조치 안내됨', '보안 담당자'],
  ['action_assigned', 'before_report_task(직원 과제 전부 완료)', 'employee_reported 직원 조치 보고', '사건 보고자'],
  ['employee_reported', 'before_verify_task(reopen)', 'action_assigned', '보안 담당자'],
  ['모든 과제 verified/해당 없음', 'before_close_incident', 'verified 검증 완료', '보안 담당자'],
]));
add(P('**오류 계약** 권한 없음 forbidden, 허용되지 않은 전이 invalid_transition, 동시 수정 stale_version(p_expected_version 불일치), 입력 오류 invalid_input. 클라이언트는 이를 한국어 문구와 다음 행동으로 바꿔 보여 준다.'));
add(H2('RPC 계약(13)'));
add(T([1.5, 0.9, 2.2], ['함수', '호출자', '핵심 동작'], [
  ['before_create_org', '로그인 사용자', '생성자는 security_admin, 하루 5개 제한'],
  ['before_join_org', '로그인 사용자', '코드의 역할로 가입, 승격·강등 없음, 실패 기록, 1시간 10회 제한'],
  ['before_rotate_invite / before_remove_member', '보안 담당자', '코드 재발급 / 마지막 담당자 제거 불가'],
  ['before_set_display_name', '본인', '표시 이름 갱신'],
  ['before_report_incident', '구성원', '멱등, 마스킹, 노출은 suspected, 이벤트 reported'],
  ['before_acknowledge / before_send_plan', '보안 담당자', '확인·담당 지정 / 과제 검증(길이·https·owner_role) 후 추가'],
  ['before_report_task', '사건 보고자', '직원 과제 todo↔employee_done, 전부 완료 시 employee_reported'],
  ['before_verify_task', '보안 담당자', 'verified / not_applicable / reopen'],
  ['before_set_exposures', '보고자(의심만) / 담당자', '교체 방식, 이벤트 exposure_updated'],
  ['before_add_note / before_close_incident', '보고자·담당자 / 담당자', '협업 메모 / 전 과제 처리 후 종결'],
]));

/* ================================================================== */
/* 20 Security & Privacy                                              */
/* ================================================================== */
add(H('20'));
add(P('보안 제품이므로 제품 자체의 보안과 개인정보 보호는 부가 기능이 아니다. 아래 원칙은 설계 기준이며, OWASP ASVS 등은 참고 기준일 뿐 인증·준수를 주장하지 않는다.'));
add(T([1.2, 2.3, 1], ['원칙', 'BEFORE의 구현', '검증'], [
  ['Security / Privacy by Design', '역할·전이·검증을 서버에 두고, 수집 항목을 유형으로 한정', 'AC-4, AC-16'],
  ['Zero Trust 접근 검증', '모든 RPC가 auth.uid()와 memberships로 매번 판정, 클라이언트 role 불신', 'AC-16'],
  ['최소 권한 · 기본 거부', 'anon 무권한, authenticated SELECT만, 내부 도우미 실행 차단', 'AC-16'],
  ['심층 방어', '클라이언트 마스킹 + 서버 마스킹, 입력 길이·https 검증, 속도 제한', 'AC-4, AC-17'],
  ['Secure by Default', '새 조직은 초대 코드로만 참여, 초대 코드는 담당자만 조회', 'AC-16'],
  ['감사 이력', 'audit_events 수정·삭제 차단(트리거), incident_events 수정 차단(삭제는 상위 행 연쇄 삭제만)', 'AC-17'],
  ['비밀 관리', 'publishable 키만 클라이언트, 비공개 키 저장소 금지, 배포 전 검사', 'AC-22'],
  ['XSS 방어', 'textContent 렌더링, CSP \'self\', 외부 스크립트 없음', '정적 점검(향후 자동화)'],
]));
add(H2('위협 모델(요약)'));
add(T([1.1, 1.8, 1.7, 0.7], ['위협', '시나리오', '통제', '기준'], [
  ['역할 위조', '직원이 요청에 role=admin을 넣음', '역할은 memberships만 근거, 클라이언트 쓰기 불가', 'AC-16'],
  ['조직 간 열람', '다른 조직 사건 id로 조회', 'RLS: 구성원·보고자만', 'AC-16'],
  ['초대 코드 추측', '무차별 대입', '1시간 10회 제한, 실패 기록', 'AC-17'],
  ['상태 조작', '검증 없이 종결', 'RPC 전이 규칙, 전 과제 처리 조건', 'AC-11, AC-12'],
  ['재전송·중복', '네트워크 재시도로 사건 중복', 'client_request_id 멱등', 'AC-7'],
  ['민감정보 유입', '자유 입력에 전화·주민번호', '이중 마스킹, 안내 문구', 'AC-4'],
  ['기록 변조', '감사 기록 삭제', '트리거로 수정·삭제 차단', 'AC-17'],
  ['악성 링크 주입', '과제 링크에 javascript: 등', 'https만 허용, 검증된 출처', 'AC-6'],
  ['키 유출', '비공개 키 커밋', '검사 스크립트, .gitignore', 'AC-22'],
]));
add(H2('데이터 목록'));
add(T([1.3, 0.8, 2.2], ['데이터', '수집', '이유·처리'], [
  ['표시 이름', '예', '협업 식별. 실명 요구 안 함(1..20자)'],
  ['요청 유형·의도·요청 요약', '예', '분석·대응. 자유 입력은 마스킹 후 저장'],
  ['노출 정보 유형', '예(유형만)', '대응 과제 생성'],
  ['실제 비밀번호·인증번호·주민번호·계좌·카드번호', '아니오', '입력받지도 저장하지도 않음'],
  ['스크린샷·이미지', '아니오', '민감정보 포함 가능성 때문에 MVP에서 받지 않음'],
  ['사용자 기기의 위치·연락처·기기 식별자', '아니오', '권한 요청 없음. 단, 승인 요청 화면에 표시된 위치·기기 문구를 사용자가 고르면 요청 내용(request)으로 저장된다'],
]));
add(...CAUTION(['**하지 않은 것** 외부 보안 감사·침투 시험, 개인정보 영향평가와 법률 검토(처리 근거·보존 기간·고지), 보존 기간 자동 삭제, 운영 중 보안 모니터링. 이 항목이 끝나기 전에는 실제 직원 데이터로 운영하지 않는다.']));

/* ================================================================== */
/* 21 AI Governance                                                   */
/* ================================================================== */
add(H('21'));
add(P('**원칙: 규칙 우선(DEC-3)** 핵심 위험 판단과 대응 계획은 설명 가능한 규칙(shared/engine.js, ENGINE_VERSION before-rules-1)으로 만든다. 이번 MVP에는 외부 AI 호출이 없다. AI를 쓰기 위해 AI 기능을 만들지 않는다.'));
add(T([1.5, 2.2, 0.8], ['지시문 §20의 질문', '현재 답', '근거'], [
  ['사용자의 의도를 존중하는가?', '의도를 먼저 묻고 그 대조가 핵심 신호. 결과는 행동을 강요하지 않고 권장 하나만', 'D3, FR-2'],
  ['분석 결과의 출처가 있는가?', '신호마다 근거 문장과 관찰/추론 구분, 과제마다 공식 출처·검증일', 'FR-3, FR-10'],
  ['불확실성을 표시하는가?', '모든 결과에 "이 결과가 확실하지 않은 이유" 한 줄, 잠재 피해는 "가능성"', 'FR-6, D5'],
  ['잘못된 결과를 수정할 수 있는가?', '담당자가 엔진 제안 과제를 선택·수정·추가, 노출 확실성 전환, 과제 재요청', 'FR-13, FR-18'],
  ['민감정보가 외부로 나가지 않는가?', '엔진은 순수 함수로 기기 안에서 실행, 외부 전송 없음', 'DEC-3'],
  ['AI가 실패해도 대체 기능이 있는가?', '해당 없음(AI 미사용). 엔진은 오프라인에서도 동작', 'NFR-7'],
]));
add(P('**MCP에 대한 입장** MCP는 도구 연결 규약이지 데이터 동기화 기술이 아니다. 기기 간 동기화는 Supabase Realtime이 담당한다.'));
add(H2('향후 AI 도입 관문 (모두 통과 전에는 도입하지 않음)'));
add(T([1.3, 3], ['관문', '조건'], [
  ['필요성', '규칙으로 해결되지 않는 구체적 실패 사례가 기록돼 있다'],
  ['데이터', '민감정보가 외부 모델로 나가지 않는 구조(온디바이스 또는 마스킹·최소 입력)'],
  ['표현', 'AI 결과는 "설명 보조"로만, 최종 보안 판정 표현 금지, 불확실성 표시'],
  ['대체', 'AI 실패·지연 시 규칙 결과로 동작'],
  ['평가', '가상 시나리오 세트로 오답·과신 사례를 측정하고 공개'],
]));

/* ================================================================== */
/* 22 Accessibility                                                   */
/* ================================================================== */
add(H('22'));
const axeR = combine(['e2e_mobile', 'e2e_command']);
// 시험이 통과해도 시험이 다룬 범위 밖까지 '충족'으로 쓰지 않는다(키보드는 시험한 흐름만, 포커스 육안·모션 감소는 시험 항목 없음).
const kbR = axeR.kind === 'pass' ? { label: '시험한 흐름만 확인(전체 조작 미확인)', kind: 'partial' } : axeR;
const NOT_TESTED = { t: '? 미검증(시험 항목 없음)', color: GRAY, fill: UNK_BG, bold: true };
add(T([1, 2.1, 1.2, 1], ['영역', '구현 기준', '검증 방법', '상태'], [
  ['자동 검사', 'WCAG 2.2 A·AA 태그 규칙 위반 0건 목표', 'axe-core(Playwright, T4·T5)', chip(axeR)],
  ['키보드', '모든 조작 키보드 가능, 관계망 노드 순회', 'Playwright 키보드 흐름(T4·T5)', chip(kbR)],
  ['포커스', '포커스 링 항상 표시(--focus)', '육안 점검(기록 없음)', NOT_TESTED],
  ['대비', '본문·상태색 4.5:1 이상 목표(다크 포함)', 'axe 대비 규칙', chip(axeR)],
  ['색 외 단서', '상태는 아이콘+문구, 관계망은 선 모양+라벨', '설계 검토', '설계 반영'],
  ['스크린리더', 'aria-live 알림, 관계망 대체 목록(role=list)', '수동 점검(VoiceOver·TalkBack)', { t: '? 미검증', color: GRAY, fill: UNK_BG, bold: true }],
  ['모션 감소', 'prefers-reduced-motion 존중, 점멸 없음', '에뮬레이션(향후)', NOT_TESTED],
  ['터치·가독성', '44px 이상, 모바일 본문 17px, 어절 단위 줄바꿈', '설계 검토 + 사용자 실증', { t: '? 미검증', color: GRAY, fill: UNK_BG, bold: true }],
]));
add(...CAUTION(['**주장하지 않는 것** 자동 검사는 기준의 일부만 확인한다. 자동 검사 위반 0건이어도 WCAG 2.2 전체를 충족한다고 말하지 않으며, 접근성 인증을 받았다고 말하지 않는다. 보조기기 사용자와의 실증은 향후 계획이다.']));

/* ================================================================== */
/* 23 Risk Analysis                                                   */
/* ================================================================== */
add(H('23'));
add(SMALL('가능성·영향은 팀의 정성 판단(높음/중간/낮음)이며 측정값이 아니다.'));
add(T([0.4, 1.6, 0.45, 0.45, 2, 0.5], ['ID', '위험', '가능성', '영향', '완화', '연결'], [
  ['R1', '사용자가 규칙 결과를 최종 판정으로 오해', '중간', '높음', '"판정 아님" 문구, 불확실성 한 줄, 안전 보증 금지', 'D1, AC-3'],
  ['R2', '"일치" 결과가 거짓 안심을 줌', '중간', '높음', '일치에도 확인 질문을 남김, "찾지 못했다"까지만', 'FR-6'],
  ['R3', '경고 피로', '중간', '중간', '주의 상태 아껴 쓰기, 반복 경고 최소화', 'D8'],
  ['R4', '자유 입력에 민감정보', '중간', '높음', '이중 마스킹, 안내 문구', 'AC-4'],
  ['R5', '익명 계정의 기기 분실·브라우저 초기화', '중간', '중간', '훈련 범위 한정, 정식 인증은 향후', 'DEC-6'],
  ['R6', '초대 코드 유출', '중간', '중간', '재발급, 내보내기, 추측 제한', 'FR-22, AC-17'],
  ['R7', '발표장 네트워크·실시간 연결 실패', '중간', '높음', '백업 시연 모드, 캡처, 연결 상태 표시', 'DEC-8'],
  ['R8', '외부 서비스(Supabase) 한도·장애', '낮음', '높음', '"서버 준비 중" 안내, 백업 모드', 'NFR-7'],
  ['R9', '공식 창구 주소·번호 변경', '중간', '중간', '검증일 기록, 미검증은 링크 없음, 정기 재확인', 'FR-10'],
  ['R10', '개인정보 처리 근거·고지 미비', '중간', '높음', '실데이터 운영 전 법률 검토(28장 관문)', '20장'],
  ['R11', '직원 감시 도구로 오용', '낮음', '높음', '직원이 고른 요청만, 자동 수집 없음, 화면 명시', '8장'],
  ['R12', '발표·문서의 과잉 주장', '중간', '높음', '결과 파일 기반 자동 표기, 미검증 표시', '24·25장'],
  ['R13', '백업 모드를 실서버로 오인', '중간', '중간', '상시 "서버 미연결" 표시', 'FR-24'],
  ['R14', '스크린샷·화면 공유로 민감정보 노출', '중간', '중간', '가상 데이터만 시연, 이미지 미수집', '20장'],
]));

/* ================================================================== */
/* 24 Acceptance Criteria + Traceability                              */
/* ================================================================== */
add(H('24'));
add(LEAD(`결과 열은 빌드 때 reports/results.json(갱신 ${R_UPDATED})에서 생성된다. 결과가 없거나 not_run이면 "미검증"으로 표시하고 숫자를 쓰지 않는다.`));
add(T([0.55, 2.4, 0.8, 1.3, 0.85], ['ID', '인수 기준', '관련 요구', '시험별 결과', '종합'], ACS.map(a => {
  const rel = [...FRS, ...NFRS].filter(x => x.ac.includes(a.id)).map(x => x.id);
  return [a.id, a.text, rel.length ? rel.join(', ') : '—', a.s.map(s => `${tOf(s)} ${suiteResult(s).label}`).join('\n'), chip(combine(a.s))];
})));
add(H2('추적성 매트릭스: 문제 → 근거 → 요구 → 원칙 → 기능 → 기준 → 시험 → 실제 결과'));
add(SMALL('기능·비기능 요구 하나당 한 행. 근거(E)는 요구가 다루는 문제의 근거 묶음이다. 모든 열은 이 문서의 데이터에서 자동 생성되며, 마지막 열은 results.json에서 온다.'));
const MROWS = [...FRS, ...NFRS].map(x => {
  const ps = pOfNeeds(x.n); const es = evOfNeeds(x.n); const ss = sOfAcs(x.ac);
  return [ps.join(', '), compactE(es), x.n.join(', '), x.d.join(', '), x.id, x.ac.length ? x.ac.join(', ') : '—', ss.length ? ss.map(tOf).join(', ') : '—', chip(ss.length ? combine(ss) : { label: '향후 검증', kind: 'unknown' })];
});
add(T([0.55, 1.05, 0.65, 0.6, 0.65, 0.95, 0.7, 0.95], ['문제', '근거', '요구', '원칙', '기능', '기준', '시험', '실제 결과'], MROWS, { firstCol: true }));

/* ================================================================== */
/* 25 QA & Validation                                                 */
/* ================================================================== */
add(H('25'));
add(LEAD(`시험 묶음과 결과(reports/results.json, 갱신 ${R_UPDATED}). 통과·실패·미검증을 구분하고, 미검증은 숫자를 쓰지 않는다.`));
add(T([0.4, 1.9, 1.1, 1, 1.4], ['ID', '시험 묶음', '환경', '결과', '증거'], SUITES.map(s => {
  const m = suiteMeta(s.id); const r = suiteResult(s.id);
  return [s.t, m.name || s.name, m.env || s.env, chip(r), m.evidence || s.evidence];
})));
add(H2('지시문 §30 시험 영역의 담당 시험'));
const COV = [
  ['기능', '정상 승인 요청 / 의도와 불일치 / 정보 부족 / 잘못된 입력', ['unit']],
  ['기능', '노출 유형 변경 / 대응 계획 생성', ['unit', 'e2e_mobile']],
  ['기능', '사건 보고·확인 / 상태 전환', ['db_local', 'e2e_cross']],
  ['통합', '실제 두 기기 간 양방향 동기화', ['e2e_live', 'device_manual']],
  ['통합', '네트워크 단절·재연결 / 중복 요청 / 저장 실패', ['e2e_mobile', 'e2e_cross', 'db_local']],
  ['통합', '동시 상태 변경', ['db_local']],
  ['보안', '비인가 사용자 / 다른 조직 데이터 / 직원의 관리자 기능 / 허용 안 된 전이 / 잘못된 입력', ['db_local', 'db_live']],
  ['보안', '클라이언트 비밀 키 노출', ['secrets']],
  ['UX', '처음 쓰는 사람의 과제 수행 / 핵심 정보 이해 / 한 손 조작 / 정보 과부하', ['usability']],
  ['UX', '키보드·터치 / 가독성 / 접근성(자동 검사)', ['e2e_mobile', 'e2e_command']],
  ['발표', '180초 / 실제 PC·휴대폰 시연 / 전체화면 / 오프라인 백업', ['device_manual']],
];
add(T([0.5, 2.4, 1, 1], ['영역', '시험 항목', '담당 시험', '종합'], COV.map(([a, b, s]) => [a, b, s.map(tOf).join(', '), chip(combine(s))])));
add(H2('내부 품질 평가표(지시문 §29)'));
const RUBRIC = [['유용성', 15], ['사용성', 15], ['디자인 및 감성', 15], ['독창성', 10], ['실제 기능 완성도', 15], ['정보 신뢰성', 5], ['보안 및 개인정보', 10], ['안정성 및 성능', 5], ['PC·모바일 연결성', 5], ['발표 전달력', 5]];
const rItems = R && R.rubric && Array.isArray(R.rubric.items) ? R.rubric.items : [];
add(T([1.3, 0.5, 0.6, 2.4], ['항목', '배점', '점수', '근거(실제 시험·관찰)'], [
  ...RUBRIC.map(([n, mx]) => { const it = rItems.find(i => i && i.name === n); const ok = it && Number.isFinite(it.score); return [n, String(mx), ok ? `${it.score}` : { t: '미평가', color: GRAY }, ok ? (it.reason || '') : '실제 시험·관찰 결과가 기록되면 채운다']; }),
  [{ t: '총점', bold: true }, '100', (R && R.rubric && Number.isFinite(R.rubric.total)) ? { t: String(R.rubric.total), bold: true } : { t: '미평가', color: GRAY }, '자체 평가. 문제를 숨기지 않는다.'],
]));
const core = ['db_local', 'db_live', 'e2e_live'].map(suiteResult);
const coreOk = core.every(r => r.kind === 'pass');
add(...(coreOk
  ? CAUTION(['**출시 준비 판정** 핵심 검증(T2 DB 권한, T3 실서버 보안, T7 실서버 양방향)은 결과 파일상 통과했다. 그러나 외부 보안 감사·법률 검토·사용자 실증·운영 준비가 끝나지 않았으므로 **상용 출시 준비 미완료**다.'])
  : CAUTION(['**출시 준비 판정: 미완료** 지시문 §29에 따라 인증·권한 분리·실제 데이터 동기화 같은 핵심 기능이 검증되지 않았거나 실패하면 총점과 관계없이 출시 준비 미완료로 분류한다. 현재 핵심 검증 상태: ' + ['T2', 'T3', 'T7'].map((t, i) => `${t} ${core[i].label}`).join(' · ') + '. 외부 감사·법률 검토·사용자 실증·운영 준비도 미완료다.'])));
add(P('**결과 갱신 방법** 시험을 실행한 사람이 reports/results.json의 해당 묶음에 status(pass/fail/not_run)·passed·total·env·evidence를 기록하고 bash prd/build.sh를 다시 실행한다. 공개 주소는 live.urls[{url, status}](status는 HTTP 코드), 품질 평가표는 rubric.items[{name, score, reason}]와 rubric.total로 기록한다(name은 위 표의 항목 이름 그대로). 이 문서는 숫자를 직접 고치지 않는다.'));

/* ================================================================== */
/* 26 Deployment                                                      */
/* ================================================================== */
add(H('26'));
add(P('**구조** push → GitHub Actions(비밀 정보 검사 → 단위 시험 → 로컬 PostgreSQL 권한 시험 → 화면·접근성 시험) → tools/build_all.sh가 웹사이트·Mobile·Command·발표·기획서·v1을 docs/로 빌드 → GitHub Pages 배포 → 실제 주소 확인. 시험이 실패하면 배포하지 않는다. Netlify는 같은 저장소의 docs/를 게시만 하며, 기존 제출물이 발표였으므로 루트를 /deck/로 보낸다(사이트 연결은 사용자 작업).'));
add(H2(`공개 주소 확인 (results.json live${R && R.live && R.live.checked_at ? ', 확인 ' + R.live.checked_at : ''}, 자동 생성)`));
const extraLive = (R && R.live && Array.isArray(R.live.urls) ? R.live.urls : []).filter(x => x && x.url && !LIVE_URLS.find(([u]) => normUrl(u) === normUrl(x.url))).map(x => [x.url, '추가 확인 주소']);
add(T([2.6, 1.1, 1.1], ['주소', '용도', '상태'], [...LIVE_URLS, ...extraLive].map(([u, n]) => [u, n, chip(liveStatus(u))])));
add(H2('보존과 되돌리기'));
add(T([1.3, 3], ['대상', '방법'], [
  ['한번더 v1', 'app/ → /v1/ 로 계속 배포, 구 초대 링크(?join=)는 /v1/로 이동. 제출 버전은 release/v1.0-submit 브랜치로 보존(README 기준. 이 작업 사본에는 그 브랜치가 없어 원격 존재는 확인하지 못함)'],
  ['레거시 스냅샷', 'legacy/netlify-before-deck/, legacy/before-prototype/ 보존'],
  ['구 서비스워커', '루트 sw.js가 구 캐시(ib-*)를 지우고 등록 해제(kill switch)'],
  ['데이터베이스', 'v2 비수정, v3는 추가만, supabase/before_v3_rollback.sql로 v3 객체만 제거'],
  ['배포 되돌리기', 'Actions의 되돌리기 요청으로 지정 버전 소스로 다시 빌드(소스 기록 유지)'],
]));
add(P('**보안 헤더** GitHub Pages는 HTTP 헤더를 설정할 수 없어 페이지 내 CSP 메타 태그에 의존한다. Netlify에서는 nosniff, Referrer-Policy, Permissions-Policy, frame-ancestors를 헤더로 보낸다(netlify.toml).'));

/* ================================================================== */
/* 27 Business Model                                                  */
/* ================================================================== */
add(H('27'));
add(...CAUTION(['시장 규모·매출·가격 수치는 출처 있는 근거가 없어 쓰지 않는다. 아래는 과금 **구조**에 대한 가설이며 검증 전이다. 비교 제품의 과금 구조 근거는 research/competitors.md §7.']));
add(T([1.2, 1.7, 1.5], ['옵션', '구조(가설)', '근거와 위험'], [
  ['A. B2B SaaS 좌석 단위', '직원용 Mobile 좌석 과금 + 담당자용 Command 포함, 훈련 모드는 체험판', '비교 제품 다수가 사용자·좌석당 과금. 위험: 직원이 열어야 작동 → 좌석만큼 쓰이지 않을 수 있음'],
  ['B. IdP·메일 보안 연동 애드온(우선 검토)', '기존 신고·위험 이벤트를 BEFORE 사건 입력으로 받아 노출 질문→과제→이행 확인', '"어디로 신고하지?" 혼란 감소, 기존 투자 보완. 위험: 고객 테넌트 권한 필요, 도입 절차 김. 미구현'],
  ['C. 교육·훈련 번들', '모의훈련 이후 "신고→노출 유형→과제→완료" 연습 모듈', '법정 교육·인증 요건 충족을 주장할 근거 없음 → "교육훈련 활동의 하나"로만'],
  ['D. 공공·학교·중소기업 저가판 + 파트너', '훈련 모드·공공 창구 길잡이를 저가로, 보안관제 업체 채널', '무료 공공 서비스와 겹쳐 보일 위험 → "순서대로 연결 + 보안팀 조율" 강조'],
]));
add(H2('비용 구조와 검증 계획'));
add(BUL('비용 요소: 데이터베이스·실시간 서버(Supabase), 정적 호스팅, 공식 창구 정보 재검증 인력, 고객 지원. 요금은 사용량에 따라 바뀌므로 도입 전 확인한다. 외부 AI 호출 비용은 없다(DEC-3).'));
add(BUL('지불 의사 검증: 파일럿 조직 인터뷰, 도입 결정자가 중요하게 보는 지표(보고 전달률, 확인까지 시간) 확인.'));
add(BUL('개인 대상 유료 모델은 고려하지 않는다: 국내 개인 방어 수단 다수가 무료 공공·통신사 서비스다.'));

/* ================================================================== */
/* 28 Roadmap                                                         */
/* ================================================================== */
add(H('28'));
add(T([0.8, 1.6, 2], ['단계', '목표', '내용'], [
  ['지금(MVP)', '한 사건의 끝까지 흐름을 실제 두 기기에서', 'P0·P1 기능, 백업 모드, 시험 자동화, 공개 배포. 결과는 24·25장'],
  ['다음(파일럿 준비)', '실제 조직에서 써도 되는 상태', '외부 보안 감사·침투 시험, 개인정보 법률 검토·영향평가, 정식 인증·계정 복구, 보존 기간 정책, 사용자 실증(T11), 운영 체계'],
  ['파일럿', '가상 → 실제 소규모 조직', '측정 지표(7장) 수집, 오해·운영 부담 관찰, 규칙 개선'],
  ['확장', '연동과 시장 확대', 'IdP·메일 보안 신고 연동, IT 관리자 역할, 금융·통신·학교·공공·가족 단위, AI 보조 설명(관문 통과 시)'],
]));
add(H2('상용 출시 전 관문'));
const gate = (name, s) => [name, s ? chip(suiteResult(s)) : { t: '? 미완료', color: GRAY, fill: UNK_BG, bold: true }];
add(T([3, 1.3], ['관문', '상태'], [
  gate('핵심 권한·격리 검증(로컬)', 'db_local'), gate('실서버 보안 검증', 'db_live'), gate('실서버 양방향 동기화', 'e2e_live'),
  gate('외부 보안 감사·침투 시험'), gate('개인정보 법률 검토·영향평가'), gate('사용자 실증(처음 쓰는 사람)'),
  gate('운영 준비(모니터링·장애 대응·지원·백업)'), gate('공식 창구 정보 정기 재검증 체계'),
]));

/* ================================================================== */
/* 29 Limitations                                                     */
/* ================================================================== */
add(H('29'));
add(H2('검증 상태로 본 한계 (results.json 기준, 자동 생성)'));
const notPass = SUITES.map(s => ({ s, r: suiteResult(s.id) })).filter(x => x.r.kind !== 'pass');
if (notPass.length) add(T([0.45, 2.4, 1.1], ['ID', '시험 묶음', '상태'], notPass.map(({ s, r }) => [s.t, suiteMeta(s.id).name || s.name, chip(r)])));
else add(...OK(['결과 파일의 모든 시험 묶음이 통과로 기록되었다. 아래의 구조적 한계는 그대로 남는다.']));
const DOC_LIMITS = [
  ['supabase/README_v3.md', /알려진 한계/], ['apps/mobile/DESIGN.md', /알려진 한계/], ['apps/command/DESIGN.md', /하지 않은 것|알려진 한계/],
].flatMap(([f, re]) => mdBullets(f, re).map(b => [f, b]));
if (DOC_LIMITS.length) {
  add(H2('알려진 기술적 한계 (설계·DB 문서에서 빌드 때 읽음)'));
  add(T([1.15, 3.4], ['출처', '한계'], DOC_LIMITS));
}
add(H2('구조적 한계'));
[
  '**막지 못한다** BEFORE는 판단 지원이며 OS 인증 버튼을 차단하거나 다른 앱을 감시하지 않는다. 인증 통제(숫자 일치·피싱 저항 인증)를 대체하지 않는다.',
  '**자기 보고에 의존** 직원이 앱을 열어 요청을 입력해야 작동한다.',
  '**규칙의 한계** 규칙에 없는 새로운 수법은 "찾지 못했다"로만 표시된다. 결과는 판정이 아니다.',
  '**효과 미측정** 잘못된 승인 감소, 보고율 향상 같은 효과는 모두 가설이다(3장).',
  '**사용자 실증 없음** 페르소나와 여정은 가상이며 실제 관찰이 없다.',
  '**계정** 익명 인증 + 초대 코드라 기기 분실 시 복구가 안 된다.',
  '**근거 확인 방식** 일부 원문 페이지를 직접 열지 못하고 검색 발췌로 확인했다. 외부 제출 전 재대조가 필요하다.',
  '**공식 창구 정보의 시효** 검증일 기준 정보이며 바뀔 수 있다. 미검증 출처는 링크 없이 표시한다.',
  '**성능 수치 없음** 측정하지 않은 성능 값은 쓰지 않았다.',
  '**상용화 미완료** 외부 보안 감사, 개인정보 법률 검토, 사용자 실증, 운영 준비가 수행되지 않았다.',
].forEach(t => add(BUL(t)));

/* ================================================================== */
/* 30 References                                                      */
/* ================================================================== */
add(H('30'));
add(H2('근거 자료(E1–E27)'));
add(T([0.45, 1.3, 2.9], ['ID', '출처', 'URL'], EVID.map(e => [e.id, `${e.src} (${e.y})`, e.url])));
add(H2('대응 과제에 쓰는 공식 창구(research/sources.json, 빌드 시 반영)'));
let SRC = [];
try { SRC = JSON.parse(fs.readFileSync(path.join(ROOT, 'research', 'sources.json'), 'utf8')); } catch (e) { SRC = []; }
if (SRC.length) {
  add(T([1.8, 0.55, 1.8, 0.85], ['창구', '전화', 'URL', '검증'], SRC.map(s => [s.label || s.id, s.phone || '—', s.url || '링크 없음', s.verified ? { t: `검증 ${s.checked_at || ''}`, color: RES } : { t: '확인 필요', color: CAUT }])));
} else add(P('research/sources.json을 읽지 못했다 — 미검증.'));
add(H2('기준·방법론'));
add(T([1.6, 3], ['자료', 'URL'], [
  ['WCAG 2.2 (W3C)', 'https://www.w3.org/TR/WCAG22/'],
  ['OWASP ASVS', 'https://owasp.org/www-project-application-security-verification-standard/'],
  ['CISA 숫자 일치 팩트시트', 'https://www.cisa.gov/sites/default/files/publications/fact-sheet-implement-number-matching-in-mfa-applications-508c.pdf'],
  ['Supabase Row Level Security 문서', 'https://supabase.com/docs/guides/database/postgres/row-level-security'],
]));
add(H2('내부 문서'));
add(T([1.6, 3], ['문서', '내용'], [
  ['ARCHITECTURE.md', '제품·설계·엔지니어링 계약(단일 기준 문서)'],
  ['research/before_evidence.md', '다섯 문제의 근거, 사실·분석·가설, 쓰지 말 것'],
  ['research/competitors.md', '경쟁·시장 지형, 포지셔닝, 비즈니스 옵션'],
  ['supabase/before_v3.sql · before_v3_rollback.sql', 'v3 스키마·RLS·RPC와 롤백'],
  ...[['supabase/README_v3.md', 'v3 적용·시험 방법과 알려진 한계'], ['apps/mobile/DESIGN.md', 'BEFORE Mobile 설계 기록'], ['apps/command/DESIGN.md', 'BEFORE Command 설계 결정과 근거'], ['shared/README.md', '공용 모듈 설명']].filter(([f]) => exists(f)),
  ['reports/results.json', '시험 결과(이 문서 1·22·24·25·26·28·29장의 입력)'],
  ['prd/build_prd.js · prd/build.sh', '이 문서의 생성기'],
]));
add(SMALL(`BEFORE 최종 제품 기획서 ${DOC_VERSION} · 결과 반영 ${R_UPDATED} · 모든 시연 데이터는 가상(하루마켓).`));

/* ================================================================== */
/* 문서 조립                                                            */
/* ================================================================== */
const fontSpec = { ascii: FONT, eastAsia: FONT, hAnsi: FONT, cs: FONT };
const header = new Header({ children: [new Paragraph({
  tabStops: [{ type: TabStopType.RIGHT, position: W }],
  border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } },
  spacing: { after: 0 },
  children: [
    new TextRun({ text: '▌● BEFORE', bold: true, size: 16, color: INK }),
    new TextRun({ text: `   제품 기획서(PRD) ${DOC_VERSION}`, size: 16, color: GRAY }),
    new TextRun({ children: [new Tab(), 'MVP · 가상 훈련 데이터(하루마켓)'], size: 16, color: GRAY }),
  ] })] });
const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
  new TextRun({ text: `BEFORE 제품 기획서 ${DOC_VERSION} · 상용 출시 전 프로토타입 · `, size: 16, color: GRAY }),
  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRAY })] })] });
const empty = () => new Paragraph({ children: [] });

const doc = new Document({
  creator: 'BEFORE 팀', title: 'BEFORE 최종 제품 기획서(PRD)', description: 'Human-Centered Cyber Defense — PRD ' + DOC_VERSION,
  styles: {
    default: { document: { run: { font: fontSpec, size: 21, color: INK } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 32, bold: true, color: INK, font: fontSpec },
        paragraph: { spacing: { before: 120, after: 200 }, outlineLevel: 0, keepNext: true,
          border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: INK, space: 6 } } } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 23, bold: true, color: INK, font: fontSpec },
        paragraph: { spacing: { before: 220, after: 100 }, outlineLevel: 1, keepNext: true } },
    ],
  },
  numbering: { config: [{ reference: 'bul', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 400, hanging: 240 } } } }] }] },
  sections: [{
    properties: { titlePage: true, page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 600, footer: 600 } } },
    headers: { default: header, first: new Header({ children: [empty()] }) },
    footers: { default: footer, first: new Footer({ children: [empty()] }) },
    children: C,
  }],
});

/* ------------------------------------------------------------------ */
/* index.html (읽기 페이지) — 같은 섹션 목록에서 생성                    */
/* ------------------------------------------------------------------ */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function indexHtml() {
  const summary = [
    '직원이 받은 로그인 승인·인증번호 요구·앱 권한·동의·의심 메시지를 원래 의도와 대조해 핵심 의미 하나, 질문 하나, 권장 행동 하나로 보여 줍니다.',
    '이상하면 한 번에 보안팀에 알리고, 보안 담당자 PC 화면(BEFORE Command)에 같은 사건이 실시간으로 나타납니다.',
    '담당자는 요청부터 잠재 피해 가능성, 조치, 검증까지 이어지는 관계망으로 사건을 파악합니다.',
    '실제 개인정보 값 대신 노출된 정보 유형만 고르면 유형별 대응 계획이 만들어지고, 각 과제에는 공식 출처가 붙습니다.',
    '직원의 "했어요"와 담당자의 검증을 구분해 기록하며, 서버가 받은 것만 완료로 표시합니다.',
    'MVP·프로토타입입니다. 외부 보안 감사, 개인정보 법률 검토, 사용자 실증, 운영 준비가 끝나지 않아 상용 출시 준비는 미완료입니다.',
  ];
  return `<!doctype html>
<html lang="ko" data-app="command">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'none'; object-src 'none'; base-uri 'self'">
<title>BEFORE 최종 제품 기획서(PRD)</title>
<meta name="description" content="BEFORE — Human-Centered Cyber Defense. 최종 제품 기획서 PDF·DOCX 내려받기와 30개 섹션 목록.">
<link rel="stylesheet" href="../shared/tokens.css">
<link rel="stylesheet" href="../shared/base.css">
<style>
  .wrap { max-width: 760px; margin: 0 auto; padding: 48px 24px 64px; }
  .skip { position: absolute; left: -9999px; } .skip:focus { left: 16px; top: 16px; background: var(--surface); padding: 8px 12px; border: 1px solid var(--line-strong); border-radius: 6px; z-index: 10; }
  .eyebrow { color: var(--text-muted); font-size: 14px; letter-spacing: .02em; margin-bottom: 12px; }
  .mark { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; letter-spacing: .04em; }
  .mark i { display: inline-block; width: 4px; height: 22px; background: var(--text); border-radius: 1px; }
  .mark b { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); }
  h1 { font-size: clamp(28px, 5vw, 40px); line-height: 1.2; letter-spacing: -0.02em; margin: 8px 0 8px; }
  .slogan { color: var(--accent); font-weight: 700; font-size: 20px; margin-bottom: 28px; }
  ol.summary { padding-left: 1.3em; margin: 0 0 28px; } ol.summary li { margin: 6px 0; }
  .status { border-left: 4px solid var(--state-caution); background: var(--state-caution-bg); color: var(--text); padding: 12px 16px; border-radius: 6px; margin: 0 0 28px; }
  .dl { display: flex; flex-wrap: wrap; gap: 12px; margin: 0 0 36px; }
  .dl a { display: inline-flex; align-items: center; min-height: 48px; padding: 0 20px; border-radius: 6px; font-weight: 700; text-decoration: none; border: 1px solid var(--line-strong); color: var(--text); background: var(--surface); }
  .dl a.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
  .dl a:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  h2 { font-size: 20px; margin: 0 0 12px; }
  ol.sections { list-style: none; padding: 0; margin: 0; columns: 2; column-gap: 24px; }
  ol.sections li { break-inside: avoid; padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 15px; }
  ol.sections span { font-variant-numeric: tabular-nums; color: var(--text-muted); display: inline-block; width: 2.2em; }
  ol.sections small { color: var(--text-muted); }
  footer { margin-top: 40px; color: var(--text-muted); font-size: 14px; }
  @media (max-width: 560px) { ol.sections { columns: 1; } }
</style>
</head>
<body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<main id="main" class="wrap">
  <p class="eyebrow"><span class="mark" aria-hidden="true"><i></i><b></b></span> 최종 제품 기획서(PRD) ${esc(DOC_VERSION)} · ${esc(DOC_DATE)}</p>
  <h1>BEFORE — Human-Centered Cyber Defense</h1>
  <p class="slogan">클릭하기 전에, 이해할 권리.</p>
  <h2 id="summary-h">요약</h2>
  <p>아래는 제품이 하도록 설계된 일입니다. 실제로 구현·검증된 범위는 문서 13장(구현 근거 파일)과 24·25장(시험 결과)을 따릅니다.</p>
  <ol class="summary" aria-labelledby="summary-h">
${summary.map(s => `    <li>${esc(s)}</li>`).join('\n')}
  </ol>
  <p class="status" role="note"><strong>검증 상태</strong>: 시험 결과는 문서 24·25장에 결과 파일(갱신 ${esc(R_UPDATED)}) 기준으로 표시됩니다. 실행되지 않은 시험은 "미검증"으로 표시하고 숫자를 쓰지 않습니다. 모든 시연 데이터는 가상(하루마켓)입니다.</p>
  <div class="dl">
    <a class="primary" href="BEFORE_PRD.pdf" download>PDF 내려받기</a>
    <a href="BEFORE_PRD.docx" download>DOCX(편집용) 내려받기</a>
  </div>
  <h2 id="toc-h">30개 섹션</h2>
  <ol class="sections" aria-labelledby="toc-h">
${SECTIONS.map(s => `    <li><span>${esc(s[0])}</span>${esc(s[2])} <small lang="en">${esc(s[1])}</small></li>`).join('\n')}
  </ol>
  <footer>
    <p><a href="../">BEFORE 소개</a> · <a href="../deck/">발표</a> · <a href="../start/">시연 시작</a></p>
  </footer>
</main>
</body>
</html>
`;
}

fs.mkdirSync(DIST, { recursive: true });
Packer.toBuffer(doc).then(b => {
  fs.writeFileSync(path.join(DIST, 'BEFORE_PRD.docx'), b);
  fs.writeFileSync(path.join(DIST, 'index.html'), indexHtml());
  const counts = SUITES.reduce((a, s) => { const k = suiteResult(s.id).kind; a[k] = (a[k] || 0) + 1; return a; }, {});
  console.log(`BEFORE_PRD.docx ${b.length} bytes · results: ${R ? 'loaded' : 'missing'} (updated ${R_UPDATED}) · suites ${JSON.stringify(counts)}`);
}).catch(e => { console.error(e); process.exit(1); });
