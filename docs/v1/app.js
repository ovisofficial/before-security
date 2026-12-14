// =====================================================================
// 안보 정보 보드: 앱 로직
//  - 백엔드 두 가지: Supabase(실제 서버, 기기 간 실시간 동기화)와 로컬 데모(이 브라우저 안에서만)
//  - 쓰기는 낙관적으로 먼저 화면에 반영하고, 실패하면 되돌립니다(Doherty Threshold).
//  - 오프라인에서 쓴 내용은 기기의 대기열(outbox)에 보관했다가 다시 연결되면 보냅니다(Resilience).
//  - 사용자 입력은 textContent로만 화면에 넣습니다(innerHTML 사용 안 함: XSS 방지).
// =====================================================================
import { CONFIG as C } from './config.js';
import { scan, RULES } from './risk.js';

/* ---------------- 작은 도구 ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
// replaceChildren(null)은 'null' 글자를 넣으므로, 빈 값을 걸러 내는 fill을 씀
Element.prototype.fill = function (...kids) { this.replaceChildren(...kids.flat().filter(c => c != null && c !== false)); return this; };
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) { if (k === 'text') el.textContent = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); }
  kids.flat().forEach(c => c && el.append(c));
  return el;
}
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)));
const nowISO = () => new Date().toISOString();
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const label = (list, id) => (list.find(x => String(x.id) === String(id)) || {}).label || id;
const typeLabel = id => label(C.types, id);
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
function rel(iso) {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 45) return '방금';
  if (d < 3600) return `${Math.round(d / 60)}분 전`;
  if (d < 86400) return `${Math.round(d / 3600)}시간 전`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)}일 전`;
  return new Date(iso).toLocaleDateString('ko-KR');
}
const daysSince = dateStr => dateStr ? (Date.now() - new Date(dateStr + 'T00:00:00').getTime()) / 86400000 : null;
function toast(msg, bad) {
  const t = h('div', { class: 'toast' + (bad ? ' bad' : ''), text: msg });
  const box = $('.toasts'); while (box.children.length >= 2) box.firstElementChild.remove(); box.append(t); setTimeout(() => t.remove(), bad ? 5200 : 3200);
}

/* ---------------- 오류 구분 ---------------- */
class AppError extends Error { constructor(kind, detail) { super(kind); this.kind = kind; this.detail = detail; } }
const MSG = {
  network: '네트워크에 연결할 수 없어요. 연결되면 자동으로 다시 시도합니다.',
  permission: '권한이 없어요. 팀장만 할 수 있는 작업이에요.',
  code: '초대 코드가 맞지 않아요. 다시 확인해 주세요.',
  rate: '초대 코드를 여러 번 틀려서 잠시 막혔어요. 1시간 뒤에 다시 시도해 주세요.',
  invalid: '입력값을 다시 확인해 주세요.',
  auth: '로그인하지 못했어요. Supabase에서 익명 로그인(Anonymous sign-ins)이 켜져 있는지 확인하세요.',
  unknown: '문제가 생겼어요. 잠시 후 다시 시도해 주세요.',
};
const isNet = e => !navigator.onLine || /fetch|network|load failed|timeout/i.test((e && (e.message || e.details)) || '');
function wrap(e) {
  if (e instanceof AppError) return e;
  if (isNet(e)) return new AppError('network', e);
  const m = `${e.code || ''} ${e.message || ''}`;
  if (/42501|row-level security|only the team owner|permission/i.test(m)) return new AppError('permission', e);
  if (/invalid invite code/i.test(m)) return new AppError('code', e);
  if (/too many attempts/i.test(m)) return new AppError('rate', e);
  if (/23514|check constraint|22P02/i.test(m)) return new AppError('invalid', e);
  if (/anonymous|auth/i.test(m)) return new AppError('auth', e);
  return new AppError('unknown', e);
}

/* ---------------- 백엔드 1: Supabase ---------------- */
class SupaBackend {
  mode = 'supabase';
  constructor() { this.sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }); }
  async init() {
    let { data: { session } } = await this.sb.auth.getSession();
    if (!session) { const { data, error } = await this.sb.auth.signInAnonymously(); if (error) throw wrap(error); session = data.session; }
    this.uid = session.user.id; return session.user;
  }
  async createTeam(name, nick) { const { data, error } = await this.sb.rpc('create_team', { p_name: name, p_nickname: nick }); if (error) throw wrap(error); return data[0]; }
  async joinTeam(code, nick) { const { data, error } = await this.sb.rpc('join_team', { p_code: code, p_nickname: nick }); if (error) throw wrap(error); if (!data || !data.length) throw new AppError('code'); return data[0]; } // 틀린 코드는 빈 결과(서버가 실패 횟수 기록)
  async getTeam(id) {
    const { data, error } = await this.sb.from('teams').select('id,name,invite_code').eq('id', id).maybeSingle();
    if (error) throw wrap(error); if (!data) return null;
    const { data: m, error: e2 } = await this.sb.from('members').select('role,nickname').eq('team_id', id).eq('user_id', this.uid).maybeSingle();
    if (e2) throw wrap(e2); if (!m) return null;
    return { team: data, role: m.role, nickname: m.nickname };
  }
  async listItems(teamId) { const { data, error } = await this.sb.from('items').select('*').eq('team_id', teamId).order('created_at', { ascending: false }).limit(500); if (error) throw wrap(error); return data; }
  async listMembers(teamId) { const { data, error } = await this.sb.from('members').select('user_id,nickname,role,joined_at').eq('team_id', teamId).order('joined_at'); if (error) throw wrap(error); return data; }
  async insert(row) {
    const { created_at, updated_at, ...send } = row;
    const { data, error } = await this.sb.from('items').insert(send).select().single();
    if (error) { if (error.code === '23505') return null; throw wrap(error); } // 이미 올라간 항목(재시도)
    return data;
  }
  async update(id, patch) { const { data, error } = await this.sb.from('items').update(patch).eq('id', id).select(); if (error) throw wrap(error); if (!data.length) throw new AppError('permission'); return data[0]; }
  async remove(id) { const { data, error } = await this.sb.from('items').delete().eq('id', id).select('id'); if (error) throw wrap(error); if (!data.length) throw new AppError('permission'); }
  async leave(teamId) { await this.sb.from('members').delete().eq('team_id', teamId).eq('user_id', this.uid); }
  subscribe(teamId, onChange, onStatus) {
    if (this.ch) this.sb.removeChannel(this.ch);
    onStatus('connecting');
    const ch = this.ch = this.sb.channel('team:' + teamId);
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'team_id=eq.' + teamId }, p => onChange({ t: 'items', type: p.eventType, row: p.new, old: p.old }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: 'team_id=eq.' + teamId }, () => onChange({ t: 'members' }))
      .subscribe(st => { if (this.ch !== ch) return; // 지난 채널의 늦은 CLOSED는 무시
        this.chState = st; onStatus(st === 'SUBSCRIBED' ? 'live' : 'connecting'); });
  }
  isLive() { return this.chState === 'SUBSCRIBED' && navigator.onLine; }
}

/* ---------------- 백엔드 2: 로컬 데모(서버 없음) ---------------- */
// 이 브라우저의 저장소에만 저장합니다. 같은 브라우저의 다른 탭끼리만 동기화됩니다.
// 권한 규칙은 Supabase와 같게 흉내 내지만, 화면 코드에서 검사하는 것이므로 보안 장치가 아닙니다.
class LocalBackend {
  mode = 'local';
  key = 'ib:local:db';
  bc = 'BroadcastChannel' in window ? new BroadcastChannel('ib-local') : null;
  db() { return lsGet(this.key, { teams: [], members: [], items: [] }); }
  save(db, evt) { lsSet(this.key, db); this.bc && this.bc.postMessage(evt); }
  role(db, teamId) { const m = db.members.find(m => m.team_id === teamId && m.user_id === this.uid); return m ? m.role : null; }
  async init() { let uid = lsGet('ib:local:uid'); if (!uid) { uid = uuid(); lsSet('ib:local:uid', uid); } this.uid = uid; return { id: uid }; }
  async createTeam(name, nick) {
    const db = this.db(), A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => A[b % 32]).join('');
    const t = { id: uuid(), name, invite_code: code, created_by: this.uid };
    db.teams.push(t); db.members.push({ team_id: t.id, user_id: this.uid, nickname: nick, role: 'owner', joined_at: nowISO() });
    this.save(db, { t: 'members' }); return t;
  }
  async joinTeam(code, nick) {
    const db = this.db(), t = db.teams.find(t => t.invite_code === code.toUpperCase());
    if (!t) throw new AppError('code');
    const m = db.members.find(m => m.team_id === t.id && m.user_id === this.uid);
    if (m) m.nickname = nick; else db.members.push({ team_id: t.id, user_id: this.uid, nickname: nick, role: 'member', joined_at: nowISO() });
    this.save(db, { t: 'members' }); return t;
  }
  async getTeam(id) { const db = this.db(), t = db.teams.find(t => t.id === id), r = this.role(db, id); if (!t || !r) return null; return { team: t, role: r, nickname: db.members.find(m => m.team_id === id && m.user_id === this.uid).nickname }; }
  async listItems(teamId) { const db = this.db(); if (!this.role(db, teamId)) throw new AppError('permission'); return db.items.filter(i => i.team_id === teamId).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
  async listMembers(teamId) { return this.db().members.filter(m => m.team_id === teamId); }
  async insert(row) { const db = this.db(); if (!['owner', 'member'].includes(this.role(db, row.team_id))) throw new AppError('permission'); if (db.items.some(i => i.id === row.id)) return null; if (this.role(db, row.team_id) !== 'owner') Object.assign(row, { status: 'new', confidence: row.confidence === 'confirmed' ? 'likely' : row.confidence, response: '' }); db.items.push(row); this.save(db, { t: 'items', type: 'INSERT', row }); return row; }
  async update(id, patch) {
    const db = this.db(), it = db.items.find(i => i.id === id); if (!it) throw new AppError('permission');
    const r = this.role(db, it.team_id);
    if (!(r === 'owner' || (r === 'member' && it.created_by === this.uid))) throw new AppError('permission');
    if (('status' in patch && patch.status !== it.status || 'confidence' in patch && patch.confidence !== it.confidence || 'response' in patch && patch.response !== (it.response ?? '')) && r !== 'owner') throw new AppError('permission');
    Object.assign(it, patch, { updated_at: nowISO() }); this.save(db, { t: 'items', type: 'UPDATE', row: it }); return it;
  }
  async remove(id) { const db = this.db(), it = db.items.find(i => i.id === id); if (!it) return; const r = this.role(db, it.team_id); if (!(r === 'owner' || it.created_by === this.uid)) throw new AppError('permission'); db.items = db.items.filter(i => i.id !== id); this.save(db, { t: 'items', type: 'DELETE', old: { id } }); }
  async leave(teamId) { const db = this.db(); db.members = db.members.filter(m => !(m.team_id === teamId && m.user_id === this.uid)); this.save(db, { t: 'members' }); }
  isLive() { return false; }
  subscribe(teamId, onChange, onStatus) { onStatus('local'); if (this.bc) this.bc.onmessage = e => onChange(e.data); }
}

/* ---------------- 상태 ---------------- */
const S = { be: null, uid: null, team: null, role: null, nick: '', members: [], items: new Map(), view: 'all', type: null, q: '', sel: null, sync: 'connecting', outbox: [], lastSync: null, editing: null };
const K = { team: () => `ib:team:${S.be.mode}`, cache: () => `ib:cache:${S.be.mode}:${S.team.id}`, outbox: () => `ib:outbox:${S.be.mode}:${S.team.id}` };
const canWrite = () => S.role === 'owner' || S.role === 'member';
const canEdit = it => S.role === 'owner' || (S.role === 'member' && it.created_by === S.uid);
const isOwner = () => S.role === 'owner';

/* ---------------- 시작 ---------------- */
async function boot() {
  $$('.app-name').forEach(e => e.textContent = C.appName);
  $$('.tagline').forEach(e => e.textContent = C.tagline);
  document.title = C.appName;
  $('.fab-label').textContent = `새 ${C.itemNoun}`; $('.fab').setAttribute('aria-label', `새 ${C.itemNoun} 올리기`);
  $('#cmp-title').textContent = `새 ${C.itemNoun}`;
  const useSupa = !!(C.supabaseUrl && C.supabaseAnonKey && window.supabase);
  S.be = useSupa ? new SupaBackend() : new LocalBackend();
  $('.ob-title').textContent = `${C.teamNoun}에 들어가서 시작하세요`;
  $('.mode-note').textContent = useSupa
    ? '이메일이나 전화번호를 받지 않아요. 이 기기에 익명 계정이 만들어지고, 초대 코드를 아는 팀원만 같은 정보를 봅니다.'
    : '로컬 데모 모드: 서버가 연결되지 않아 이 브라우저 안에만 저장됩니다. 다른 기기와 동기화되지 않습니다.';
  bindStatic();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  const teamId = lsGet(K.team());
  try { S.uid = (await S.be.init()).id; }
  catch (e) {
    const err = wrap(e);
    if (err.kind === 'network' && teamId && lsGet(`ib:cache:${S.be.mode}:${teamId}`)) { const c = lsGet(`ib:cache:${S.be.mode}:${teamId}`); S.uid = c.uid; return enterTeam(c.team, c.role, c.nick, true); }
    showOnboard(MSG[err.kind]); return;
  }
  if (teamId) {
    try { const t = await S.be.getTeam(teamId); if (t) return enterTeam(t.team, t.role, t.nickname); lsSet(K.team(), null); }
    catch (e) { const c = lsGet(`ib:cache:${S.be.mode}:${teamId}`); if (wrap(e).kind === 'network' && c) return enterTeam(c.team, c.role, c.nick, true); }
  }
  showOnboard();
}

function showOnboard(err) {
  $('#shell').hidden = true; $('#onboard').hidden = false;
  const join = new URLSearchParams(location.search).get('join');
  if (join) { $('#form-join [name=code]').value = clean(join, 6).toUpperCase(); $('#form-join [name=nick]').focus(); }
  if (err) $('#join-err').textContent = err;
}

async function enterTeam(team, role, nick, offline) {
  S.team = team; S.role = role; S.nick = nick || '';
  lsSet(K.team(), team.id);
  $('#onboard').hidden = true; $('#shell').hidden = false;
  $$('.team-name').forEach(e => e.textContent = team.name);
  $('.role-badge').textContent = role === 'owner' ? '팀장' : role === 'member' ? '팀원' : '보기 전용';
  $('#team .code').textContent = team.invite_code;
  const banner = $('.mode-banner');
  if (S.be.mode === 'local') { banner.hidden = false; banner.fill(h('b', { text: '로컬 데모 모드' }), ' · 서버가 연결되지 않아 이 브라우저 안에만 저장됩니다. 다른 기기와 동기화되지 않고, 권한 검사는 화면에서만 흉내 냅니다.'); }
  // 1) 기기에 남아 있는 마지막 데이터로 즉시 그리기
  const c = lsGet(K.cache());
  if (c) { S.items = new Map(c.items.map(i => [i.id, i])); S.members = c.members || []; S.lastSync = c.at; }
  S.outbox = lsGet(K.outbox(), []);
  S.outbox.forEach(op => { if (op.kind === 'insert') S.items.set(op.row.id, { ...op.row, _pending: true }); });
  const sp = new URLSearchParams(location.search), shared = (sp.has('text') || sp.has('url')) ? [sp.get('title'), sp.get('text'), sp.get('url')].filter(Boolean).join('\n') : '';
  history.replaceState(null, '', location.pathname);
  render();
  if (shared && canWrite()) setTimeout(() => openComposer(null, { title: clean(shared.split('\n')[0], 60), body: clean(shared, 2000), type: 'sms' }), 300);
  // 2) 서버에서 최신 데이터 받기 + 실시간 구독
  S.be.subscribe(team.id, onRemote, onStatus);
  if (!offline) await refresh();
  else setSync('offline');
}

async function refresh() {
  try {
    const [items, members] = await Promise.all([S.be.listItems(S.team.id), S.be.listMembers(S.team.id)]);
    const pend = [...S.items.values()].filter(i => i._pending);
    S.items = new Map(items.map(i => [i.id, i])); pend.forEach(p => S.items.has(p.id) || S.items.set(p.id, p));
    S.members = members; S.lastSync = nowISO();
    saveCache(); render();
    await flush();
    if (S.be.mode !== 'local') setSync(S.be.isLive() ? 'live' : 'connecting');
  } catch (e) {
    const err = wrap(e);
    if (err.kind === 'permission') { toast('이 팀에 접근할 권한이 없어요.', true); return leaveTeam(true); }
    if (err.kind === 'network') setSync('offline');
  }
}
let cacheT; function saveCache() { clearTimeout(cacheT); cacheT = setTimeout(() => lsSet(K.cache(), { team: S.team, role: S.role, nick: S.nick, uid: S.uid, items: [...S.items.values()].filter(i => !i._pending), members: S.members, at: S.lastSync }), 200); }

/* ---------------- 동기화 ---------------- */
function onStatus(st) {
  const was = S.sync;
  if (!navigator.onLine && S.be.mode !== 'local') st = 'offline';
  setSync(st);
  if (st === 'live' && was !== 'live' && was !== 'connecting-first') refresh();
}
function setSync(st) {
  S.sync = st;
  const n = S.outbox.length;
  const text = { live: '실시간 연결됨', connecting: '연결 중…', offline: '오프라인', local: '로컬 데모 모드' }[st] || st;
  const full = text + (n ? ` · 보내기 대기 ${n}건` : '') + (st === 'offline' && S.lastSync ? ` · 마지막 동기화 ${rel(S.lastSync)}` : '');
  $$('.sync').forEach(e => { e.dataset.state = st; e.querySelector('.sync-text').textContent = e.classList.contains('small') ? (n ? `${text} · ${n}` : text) : full; e.title = full; });
}
function onRemote(evt) {
  if (evt.t === 'members') { S.be.listMembers(S.team.id).then(m => { S.members = m; saveCache(); renderTeam(); }).catch(() => {}); return; }
  if (evt.type === 'DELETE') { const id = evt.old && evt.old.id; if (id && S.items.delete(id)) { if (S.sel === id) S.sel = null; saveCache(); render(); } return; }
  const row = evt.row; if (!row || row.team_id !== S.team.id) return;
  const prev = S.items.get(row.id);
  S.items.set(row.id, row);
  S.lastSync = nowISO(); saveCache(); render();
  if (!prev && row.created_by !== S.uid) { const li = $(`.item[data-id="${CSS.escape(row.id)}"]`); li && li.classList.add('flash'); toast(`새 ${C.itemNoun}: ${row.title}`); }
}
function queue(op) { S.outbox.push(op); lsSet(K.outbox(), S.outbox); setSync(S.sync); }
let flushing = false;
async function flush() {
  if (flushing || !S.outbox.length) return; flushing = true;
  try {
    while (S.outbox.length) {
      const op = S.outbox[0];
      try {
        if (op.kind === 'insert') { const r = await S.be.insert(op.row); const cur = S.items.get(op.row.id); S.items.set(op.row.id, r || { ...cur, _pending: false }); if (!r && cur) delete S.items.get(op.row.id)._pending; }
        if (op.kind === 'update') S.items.set(op.id, await S.be.update(op.id, op.patch));
        if (op.kind === 'remove') await S.be.remove(op.id);
      } catch (e) {
        const err = wrap(e);
        if (err.kind === 'network') { setSync('offline'); break; }
        toast(`보내지 못한 작업을 취소했어요: ${MSG[err.kind]}`, true);
        if (op.kind === 'insert') S.items.delete(op.row.id);
      }
      S.outbox.shift(); lsSet(K.outbox(), S.outbox);
    }
  } finally { flushing = false; saveCache(); render(); setSync(S.sync === 'offline' && navigator.onLine ? 'connecting' : S.sync); }
}
addEventListener('online', () => {
  if (!S.team || S.be.mode === 'local') return;
  // 채널이 끊겼으면 즉시 다시 붙고(재시도 대기시간을 기다리지 않음), 살아 있으면 상태만 바로잡음
  if (S.be.isLive()) setSync('live'); else S.be.subscribe(S.team.id, onRemote, onStatus);
  refresh();
});
addEventListener('offline', () => { if (S.team && S.be.mode !== 'local') setSync('offline'); });

/* ---------------- 쓰기 ---------------- */
function validate(f) {
  const errs = {};
  const d = {
    type: C.types.some(t => t.id === f.type) ? f.type : null,
    title: clean(f.title, 120), body: clean(f.body, 2000),
    severity: [1, 2, 3].includes(+f.severity) ? +f.severity : 2,
    source_name: clean(f.source_name, 80), source_url: clean(f.source_url, 500) || null,
    observed_at: /^\d{4}-\d{2}-\d{2}$/.test(f.observed_at || '') ? f.observed_at : null,
    confidence: C.confidences.some(c => c.id === f.confidence) ? f.confidence : 'unverified',
    tags: [...new Set(String(f.tags || '').split(',').map(t => clean(t, 20)).filter(Boolean))].slice(0, 8),
  };
  if (!d.type) errs.type = '분류를 골라 주세요.';
  if (!d.title) errs.title = '제목을 적어 주세요.';
  if (d.source_url) { try { const u = new URL(d.source_url); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { errs.url = 'http:// 또는 https://로 시작하는 주소만 쓸 수 있어요.'; } }
  return { d, errs };
}
async function createItem(d) {
  const row = { id: uuid(), team_id: S.team.id, ...d, status: 'new', created_by: S.uid, created_by_name: S.nick, created_at: nowISO(), updated_at: nowISO() };
  S.items.set(row.id, { ...row, _pending: true }); S.sel = row.id; render();
  if (S.sync === 'offline') { queue({ kind: 'insert', row }); toast('오프라인이라 기기에 보관했어요. 연결되면 자동으로 올립니다.'); return; }
  try { const r = await S.be.insert(row); S.items.set(row.id, r || { ...row }); saveCache(); render(); toast(`${C.itemNoun}를 올렸어요.`); }
  catch (e) { const err = wrap(e); if (err.kind === 'network') { queue({ kind: 'insert', row }); setSync('offline'); toast('연결이 끊겨 기기에 보관했어요. 연결되면 자동으로 올립니다.'); } else { S.items.delete(row.id); S.sel = null; render(); toast(MSG[err.kind], true); } }
}
async function updateItem(id, patch) {
  const before = S.items.get(id); if (!before) return;
  S.items.set(id, { ...before, ...patch }); render();
  if (S.sync === 'offline') { queue({ kind: 'update', id, patch }); toast('오프라인이라 기기에 보관했어요.'); return; }
  try { S.items.set(id, await S.be.update(id, patch)); saveCache(); render(); }
  catch (e) { const err = wrap(e); if (err.kind === 'network') { queue({ kind: 'update', id, patch }); setSync('offline'); } else { S.items.set(id, before); render(); toast(MSG[err.kind], true); } }
}
async function removeItem(id) {
  const before = S.items.get(id); if (!before || !confirm(`이 ${C.itemNoun}를 삭제할까요? 팀원 모두에게서 사라집니다.`)) return;
  S.items.delete(id); S.sel = null; render();
  if (before._pending) { S.outbox = S.outbox.filter(o => !(o.kind === 'insert' && o.row.id === id)); lsSet(K.outbox(), S.outbox); setSync(S.sync); return; }
  if (S.sync === 'offline') return queue({ kind: 'remove', id });
  try { await S.be.remove(id); saveCache(); toast('삭제했어요.'); }
  catch (e) { const err = wrap(e); if (err.kind === 'network') queue({ kind: 'remove', id }); else { S.items.set(id, before); render(); toast(MSG[err.kind], true); } }
}
async function leaveTeam(silent) {
  if (!silent && !confirm('이 기기에서 팀을 나갈까요? 다시 들어오려면 초대 코드가 필요합니다.')) return;
  try { if (!silent) await S.be.leave(S.team.id); } catch {}
  localStorage.removeItem(K.cache()); localStorage.removeItem(K.outbox()); lsSet(K.team(), null);
  location.reload();
}

/* ---------------- 그리기 ---------------- */
function filtered() {
  const q = S.q.trim().toLowerCase();
  return [...S.items.values()].filter(i =>
    (S.view !== 'open' || i.status !== 'resolved') &&
    (S.view !== 'mine' || i.created_by === S.uid) &&
    (!S.type || i.type === S.type) &&
    (!q || [i.title, i.body, i.source_name, typeLabel(i.type), ...(i.tags || [])].join(' ').toLowerCase().includes(q))
  ).sort((a, b) => (b._pending ? 1 : 0) - (a._pending ? 1 : 0) || String(b.created_at).localeCompare(String(a.created_at)));
}
function render() { renderSummary(); renderNav(); renderList(); renderDetail(); renderTeam(); setSync(S.sync); }

function renderSummary() {
  const all = [...S.items.values()], open = all.filter(i => i.status !== 'resolved').length, high = all.filter(i => i.severity === 3 && i.status !== 'resolved').length;
  const unver = all.filter(i => i.confidence === 'unverified').length;
  const today = all.filter(i => Date.now() - new Date(i.created_at).getTime() < 86400000).length;
  const tile = (k, v, act, cls) => h(act ? 'button' : 'div', { class: 'stat' + (cls ? ' ' + cls : ''), onclick: act || null, 'aria-label': `${k} ${v}` }, h('div', { class: 'k', text: k }), h('div', { class: 'v', text: v }));
  $('.summary').fill(
    tile('오늘 새로 들어온', today),
    tile('검토 대기', open, () => setView('open')),
    tile('심각도 높음(미조치)', high, null, high ? 'alert' : ''),
    tile('미확인 정보', all.length ? `${Math.round(unver / all.length * 100)}%` : '0%'),
  );
}
function renderNav() {
  const all = [...S.items.values()];
  const n = { all: all.length, open: all.filter(i => i.status !== 'resolved').length, mine: all.filter(i => i.created_by === S.uid).length };
  $$('.nav button, .tabbar button[data-view]').forEach(b => {
    b.setAttribute('aria-current', b.dataset.view === S.view ? 'page' : 'false');
    if (b.closest('.nav') && n[b.dataset.view] != null) { let c = b.querySelector('.n'); if (!c) { c = h('span', { class: 'n' }); b.append(c); } c.textContent = n[b.dataset.view]; }
  });
  $('.view-title').textContent = { all: '전체', open: '검토 대기', mine: '내가 올린 것', graph: '관계 보기' }[S.view];
  const counts = Object.fromEntries(C.types.map(t => [t.id, all.filter(i => i.type === t.id).length]));
  $$('.type-filters').forEach(box => box.fill(
    h('button', { 'aria-pressed': String(!S.type), onclick: () => { S.type = null; render(); } }, '모든 분류'),
    ...C.types.map(t => h('button', { 'aria-pressed': String(S.type === t.id), onclick: () => { S.type = S.type === t.id ? null : t.id; render(); } }, h('span', { text: t.label }), box.closest('.sidebar') ? h('span', { class: 'n', text: counts[t.id] }) : null))
  ));
}
function badgeSev(v) { return h('span', { class: `sev s${v}`, text: `심각도 ${label(C.severities, v)}` }); }
function badgeConf(v) { const sym = { confirmed: '✓', likely: '~', unverified: '?' }[v]; return h('span', { class: `conf ${v}`, title: label(C.confidences, v) }, h('i', { 'aria-hidden': 'true', text: sym }), label(C.confidences, v)); }
function freshness(i) { const d = daysSince(i.observed_at); return d != null && d > C.staleAfterDays ? h('span', { class: 'stale', text: `오래된 정보 · ${Math.floor(d)}일 전 확인` }) : null; }
const seen = new Set();
function renderList() {
  const graph = S.view === 'graph';
  $('.graph').hidden = !graph; $('.items').hidden = graph; $('.summary').hidden = graph;
  if (graph) { $('.empty').hidden = true; return renderGraph(); }
  const list = filtered();
  $('.items').fill(...list.map(i => h('li', {
    // 접근 가능한 카드 패턴: 목록 의미(li)는 유지, 키보드·화면낭독기는 제목 버튼으로, 마우스·터치는 카드 어디든
    class: `item s${i.severity}` + (seen.has(i.id) ? '' : ' enter'), 'data-id': i.id, 'aria-current': String(S.sel === i.id), onclick: () => select(i.id),
  }, h('span', { class: 'bar', 'aria-hidden': 'true' }), h('div', {},
    h('h3', {}, h('button', { class: 'item-btn', type: 'button', text: i.title, 'aria-label': `${i.title}, 심각도 ${label(C.severities, i.severity)}` })),
    h('div', { class: 'meta' }, h('span', { class: 'typechip', text: typeLabel(i.type) }), badgeConf(i.confidence), h('span', { class: `status ${i.status}`, text: label(C.statuses, i.status) }),
      i._pending ? h('span', { class: 'pending', text: '보내기 대기' }) : h('span', { text: `${i.created_by_name || '팀원'} · ${rel(i.created_at)}` }), freshness(i))))));
  list.forEach(i => seen.add(i.id));
  const empty = $('.empty');
  empty.hidden = list.length > 0;
  if (!list.length) empty.fill(h('h2', { text: S.items.size ? '조건에 맞는 항목이 없어요' : `아직 ${C.itemNoun}가 없어요` }), h('p', { text: S.items.size ? '검색어나 분류 필터를 바꿔 보세요.' : (canWrite() ? `오른쪽 아래 ‘새 ${C.itemNoun}’ 버튼으로 첫 ${C.itemNoun}를 올려 보세요.` : '팀원이 올리면 여기에 바로 나타납니다.') }));
}
function select(id) {
  S.sel = id; renderList(); renderDetail();
  const d = $('.detail'); d.classList.add('open');
  if (matchMedia('(max-width:1180px)').matches) setTimeout(() => d.querySelector('.back-btn')?.focus(), 50);
}
function closeDetail() { $('.detail').classList.remove('open'); const b = S.sel && $(`.item[data-id="${CSS.escape(S.sel)}"] .item-btn`); b && b.focus(); }
function renderDetail() {
  const d = $('.detail'), i = S.items.get(S.sel);
  if (!i) { d.classList.remove('open'); d.fill(h('p', { class: 'ph', text: `왼쪽 목록에서 ${C.itemNoun}를 고르면 자세히 보여요.` })); return; }
  const back = h('button', { class: 'icon-btn back-btn', 'aria-label': '목록으로', onclick: closeDetail }, svgIcon('M15 6l-6 6 6 6'));
  const seg = (list, cur, key, allowed) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': key === 'status' ? '처리 상태' : '확실도' }, ...list.map(o => h('button', {
    role: 'radio', 'aria-checked': String(cur === o.id), disabled: !allowed || null,
    onclick: () => cur !== o.id && updateItem(i.id, { [key]: o.id }) }, o.label)));
  const url = i.source_url && /^https?:\/\//.test(i.source_url) ? i.source_url : null;
  let host = ''; try { host = url ? new URL(url).hostname : ''; } catch {}
  const age = daysSince(i.observed_at);
  d.fill(
    h('div', { class: 'd-top' }, back, h('span', { class: 'typechip', text: typeLabel(i.type) }), h('span', { style: null })),
    h('h2', { class: 'd-title', text: i.title }),
    h('div', { class: 'd-badges' }, badgeSev(i.severity), badgeConf(i.confidence), h('span', { class: `status ${i.status}`, text: label(C.statuses, i.status) }), i._pending ? h('span', { class: 'pending', text: '보내기 대기' }) : null),
    resultCard(i),
    i.body ? h('p', { class: 'd-body' }, ...highlight(i.body)) : h('p', { class: 'd-body muted', text: '내용 없음' }),
    riskSection(i.title + '\n' + (i.body || '')),
    h('section', { class: 'd-sec' }, h('h3', { text: '출처와 최신성' }), h('dl', { class: 'kv' },
      h('dt', { text: '출처' }), h('dd', { text: i.source_name || '적지 않음' }),
      h('dt', { text: '링크' }), h('dd', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow', text: host + ' ↗' }) : '없음'),
      h('dt', { text: '확인한 날' }), h('dd', { text: i.observed_at ? `${i.observed_at} (${Math.floor(age)}일 전)` : '모름' }),
      h('dt', { text: '확실도' }), h('dd', {}, badgeConf(i.confidence), h('div', { class: 'hint', text: (C.confidences.find(c => c.id === i.confidence) || {}).hint || '' })),
    ), freshness(i) ? h('p', { class: 'hint' }, freshness(i), ' 지금도 맞는지 다시 확인해 주세요.') : null),
    i.tags && i.tags.length ? h('section', { class: 'd-sec' }, h('h3', { text: '태그' }), h('div', { class: 'tags' }, ...i.tags.map(t => h('button', { class: 'tag', onclick: () => { S.q = t; $('.q').value = t; S.view = 'all'; render(); }, text: '#' + t })))) : null,
    h('section', { class: 'd-sec' }, h('h3', { text: '검토' }),
      h('div', { class: 'field' }, h('span', { text: '처리 상태' }), seg(C.statuses, i.status, 'status', isOwner() && !i._pending)),
      h('div', { class: 'field' }, h('span', { text: '확실도' }), seg(C.confidences, i.confidence, 'confidence', isOwner() && !i._pending)),
      isOwner() ? responseEditor(i) : null,
      isOwner() ? null : h('p', { class: 'hint', text: '처리 상태, 확실도, 대응 안내는 팀장만 바꿀 수 있어요. 서버에서도 같은 규칙으로 막습니다.' })),
    h('section', { class: 'd-sec' }, h('h3', { text: '기록' }), h('dl', { class: 'kv' },
      h('dt', { text: '올린 사람' }), h('dd', { text: i.created_by_name || '팀원' }),
      h('dt', { text: '올린 시간' }), h('dd', { text: i.created_at ? new Date(i.created_at).toLocaleString('ko-KR') : '' }),
      h('dt', { text: '마지막 수정' }), h('dd', { text: i.updated_at ? rel(i.updated_at) : '' }))),
    h('div', { class: 'd-actions' },
      canEdit(i) || i._pending ? h('button', { class: 'btn', onclick: () => openComposer(i) }, '수정') : null,
      canEdit(i) || i._pending ? h('button', { class: 'btn danger', onclick: () => removeItem(i.id) }, '삭제') : null,
      h('button', { class: 'btn', onclick: () => shareItem(i) }, '요약 복사')),
  );
}
/* 위험 신호 표시(규칙 기반, 판정 아님) */
function highlight(text) {
  const { spans } = scan(text), out = []; let at = 0;
  for (const x of spans) { if (x.start > at) out.push(text.slice(at, x.start)); const r = RULES.find(r => r.id === x.rule); out.push(h('mark', { class: 'sig', title: r.label, text: text.slice(x.start, x.end) })); at = x.end; }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
function riskSection(text) {
  const { found } = scan(text);
  return h('section', { class: 'd-sec risk' }, h('h3', { text: `위험 신호 자동 점검 · ${found.length}가지` }),
    found.length ? h('ul', { class: 'sigs' }, ...found.map(r => h('li', {}, h('strong', { text: r.label }), h('span', { class: 'muted', text: ' ' + r.tip })))) : h('p', { class: 'muted', text: '알려진 수법의 신호는 찾지 못했어요. 그래도 안전하다는 뜻은 아니에요.' }),
    h('p', { class: 'hint', text: '정해진 규칙으로 표시한 신호일 뿐, 사기인지 판정하지 않아요. 결과는 팀장 검토로 확정됩니다.' }));
}
function resultCard(i) {
  const done = i.status === 'resolved', conf = i.confidence;
  const tone = !done ? 'wait' : conf === 'confirmed' ? 'danger' : conf === 'likely' ? 'warn' : 'info';
  const head = !done ? (i.status === 'review' ? '팀장이 확인하고 있어요' : '확인을 기다리는 중이에요') : conf === 'confirmed' ? '사기로 확인됐어요' : conf === 'likely' ? '사기일 가능성이 높아요' : '확실하지 않아요, 조심하세요';
  return h('div', { class: `result ${tone}`, role: 'status' }, h('strong', { class: 'r-head', text: head }),
    i.response ? h('p', { class: 'r-body', text: i.response }) : h('p', { class: 'r-body muted', text: done ? '팀장 안내가 아직 없어요.' : '그동안 링크를 누르거나 답장, 송금하지 마세요.' }));
}
function responseEditor(i) {
  const ta = h('textarea', { maxlength: '1000', rows: '3', placeholder: '예: 링크 누르지 말고 삭제. 택배는 공식 앱에서 직접 조회. 이미 눌렀다면 118 상담.', 'aria-label': '대응 안내' }); ta.value = i.response || '';
  return h('div', { class: 'field resp' }, h('span', { text: '대응 안내 (제보한 팀원 화면에 그대로 보여요)' }), ta,
    h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', disabled: i._pending || null, onclick: () => { const v = clean(ta.value, 1000); updateItem(i.id, v && i.status !== 'resolved' ? { response: v, status: 'resolved' } : { response: v }); } }, '안내 보내기')));
}
function svgIcon(d) { return s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d })); }
async function shareItem(i) {
  const text = `[${typeLabel(i.type)} · 심각도 ${label(C.severities, i.severity)} · ${label(C.confidences, i.confidence)}] ${i.title}\n${i.body}\n출처: ${i.source_name || '없음'}${i.source_url ? ' ' + i.source_url : ''}`;
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('요약을 복사했어요.'); } } catch {}
}

/* 관계 보기: 분류·태그·항목의 연결을 한눈에(같은 태그를 가진 제보끼리 모입니다) */
function renderGraph() {
  const box = $('.graph'), W = box.clientWidth || 900, H = box.clientHeight || 600;
  const items = filtered().slice(0, 160);
  if (!items.length) { box.fill(h('div', { class: 'empty' }, h('h2', { text: '연결할 항목이 없어요' }), h('p', { text: '항목이 쌓이면 같은 분류와 태그끼리 이어서 보여 줍니다.' }))); return; }
  const nodes = [], idx = new Map(), edges = [];
  const add = (id, kind, data) => { if (!idx.has(id)) { idx.set(id, nodes.length); nodes.push({ id, kind, data, x: W / 2 + (Math.random() - .5) * W * .6, y: H / 2 + (Math.random() - .5) * H * .6, vx: 0, vy: 0 }); } return idx.get(id); };
  items.forEach(i => {
    const a = add('i:' + i.id, 'item', i), t = add('t:' + i.type, 'type', typeLabel(i.type)); edges.push([a, t, 90]);
    (i.tags || []).forEach(tag => edges.push([a, add('g:' + tag, 'tag', '#' + tag), 60]));
  });
  for (let it = 0; it < 260; it++) {
    const alpha = 1 - it / 260;
    for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
      const A = nodes[a], B = nodes[b]; let dx = B.x - A.x, dy = B.y - A.y, d2 = dx * dx + dy * dy + .01; const f = 1800 / d2 * alpha; const d = Math.sqrt(d2); dx /= d; dy /= d;
      A.vx -= dx * f; A.vy -= dy * f; B.vx += dx * f; B.vy += dy * f;
    }
    edges.forEach(([a, b, L]) => { const A = nodes[a], B = nodes[b]; const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, f = (d - L) * .04 * alpha; A.vx += dx / d * f; A.vy += dy / d * f; B.vx -= dx / d * f; B.vy -= dy / d * f; });
    nodes.forEach(n => { n.vx += (W / 2 - n.x) * .004 * alpha; n.vy += (H / 2 - n.y) * .004 * alpha; n.x = Math.max(30, Math.min(W - 30, n.x + n.vx)); n.y = Math.max(30, Math.min(H - 50, n.y + n.vy)); n.vx *= .55; n.vy *= .55; });
  }
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `분류와 태그로 연결한 ${items.length}개 항목의 관계도` },
    ...edges.map(([a, b]) => s('line', { class: 'edge', x1: nodes[a].x, y1: nodes[a].y, x2: nodes[b].x, y2: nodes[b].y })),
    ...nodes.filter(n => n.kind !== 'item').map(n => s('g', { class: n.kind === 'type' ? 'n-type' : 'n-tag', transform: `translate(${n.x},${n.y})` }, s('circle', { r: n.kind === 'type' ? 16 : 8 }), s('text', { x: n.kind === 'type' ? 22 : 12, y: 4, text: n.data }))),
    ...nodes.filter(n => n.kind === 'item').map(n => s('g', { class: `n-item s${n.data.severity}`, transform: `translate(${n.x},${n.y})`, tabindex: '0', role: 'button', 'aria-label': n.data.title,
      onclick: () => select(n.data.id), onkeydown: e => { if (e.key === 'Enter') select(n.data.id); } }, s('circle', { r: 7 + (n.data.severity - 1) * 2 }), s('title', { text: n.data.title }))));
  box.fill(svg, h('div', { class: 'graph-legend' }, h('span', { text: '큰 원: 분류' }), h('span', { text: '작은 원: 태그' }), h('span', { text: '색 점: 제보(빨강 높음 · 노랑 보통 · 회색 낮음)' })));
}

function renderTeam() {
  $('#team .members').fill(...S.members.map(m => h('li', {}, h('span', { text: m.nickname + (m.user_id === S.uid ? ' (나)' : '') }), h('span', { class: 'muted', text: m.role === 'owner' ? '팀장' : m.role === 'member' ? '팀원' : '보기 전용' }))));
  $('.fab').hidden = !canWrite();
}

/* ---------------- 작성 시트 ---------------- */
function buildComposer() {
  const f = $('#composer form');
  $('.types-radio', f).fill(...C.types.map(t => h('label', {}, h('input', { type: 'radio', name: 'type', value: t.id }), t.label)));
  $('.sev-radio', f).fill(...C.severities.map(v => h('label', {}, h('input', { type: 'radio', name: 'severity', value: v.id }), v.label)));
  $('.conf-radio', f).fill(...C.confidences.map(c => h('label', {}, h('input', { type: 'radio', name: 'confidence', value: c.id }), h('span', {}, h('b', { text: c.label }), h('small', { text: c.hint })))));
  const cnt = (name, id, max) => { const el = f.elements[name]; el.addEventListener('input', () => { $('#' + id).textContent = `${el.value.length} / ${max}`; el.removeAttribute('aria-invalid'); }); };
  cnt('title', 'title-cnt', 120); cnt('body', 'body-cnt', 2000);
  const live = () => { const { found } = scan(f.elements.title.value + '\n' + f.elements.body.value); $('#risk-live').fill(found.length ? h('span', {}, h('b', { text: `위험 신호 ${found.length}가지: ` }), found.map(r => r.label).join(', ')) : h('span', { class: 'muted', text: '붙여넣으면 위험 신호를 바로 표시해요(판정 아님).' })); };
  f.elements.title.addEventListener('input', live); f.elements.body.addEventListener('input', live); f._live = live;
  f.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); } });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const { d, errs } = validate(fd);
    $('#title-err').textContent = errs.title || errs.type || ''; $('#url-err').textContent = errs.url || '';
    f.elements.title.toggleAttribute('aria-invalid', !!errs.title);
    if (errs.url) { f.querySelector('details').open = true; f.elements.source_url.setAttribute('aria-invalid', 'true'); }
    if (Object.keys(errs).length) { (errs.type ? f.querySelector('[name=type]') : errs.title ? f.elements.title : f.elements.source_url).focus(); return; }
    $('#composer').close();
    if (S.editing) { const id = S.editing.id; S.editing = null; const { confidence, ...rest } = d; const patch = isOwner() ? d : rest; const it = S.items.get(id); if (it && it._pending) { const op = S.outbox.find(o => o.kind === 'insert' && o.row.id === id); if (op) Object.assign(op.row, patch); lsSet(K.outbox(), S.outbox); S.items.set(id, { ...it, ...patch }); render(); } else updateItem(id, patch); }
    else createItem(d);
  });
}
function openComposer(edit, prefill) {
  if (!canWrite()) return toast('보기 전용 권한이에요.', true);
  const f = $('#composer form'); f.reset(); S.editing = edit || null;
  $$('.err', f).forEach(e => e.textContent = ''); $$('[aria-invalid]', f).forEach(e => e.removeAttribute('aria-invalid'));
  $('#cmp-title').textContent = edit ? `${C.itemNoun} 수정` : `새 ${C.itemNoun}`;
  f.querySelector('[type=submit]').textContent = edit ? '저장' : '올리기';
  const v = edit || { severity: 2, confidence: 'unverified', observed_at: new Date().toISOString().slice(0, 10), ...prefill };
  ['title', 'body', 'source_name', 'source_url', 'observed_at'].forEach(k => f.elements[k].value = v[k] || '');
  f.elements.tags.value = (v.tags || []).join(', ');
  f.querySelectorAll('[name=type]').forEach(r => r.checked = r.value === v.type);
  f.querySelectorAll('[name=severity]').forEach(r => r.checked = +r.value === +v.severity);
  f.querySelectorAll('[name=confidence]').forEach(r => { r.checked = r.value === v.confidence; r.disabled = !!edit && !isOwner(); });
  f.querySelector('details').open = !!(edit && (v.source_name || v.source_url));
  $('#title-cnt').textContent = `${f.elements.title.value.length} / 120`; $('#body-cnt').textContent = `${f.elements.body.value.length} / 2000`;
  f._live && f._live();
  $('#composer').showModal();
  (edit ? f.elements.title : f.querySelector('[name=type]')).focus();
}

/* ---------------- 검색·명령 팔레트 ---------------- */
let palSel = 0, palRows = [];
function openPalette() { const d = $('#palette'); d.showModal(); const q = $('.pal-q'); q.value = ''; palRender(''); q.focus(); }
function palRender(q) {
  q = q.trim().toLowerCase();
  const cmds = [
    { t: `새 ${C.itemNoun} 올리기`, k: 'N', run: () => openComposer(), show: canWrite() },
    { t: '검토 대기 보기', k: '보기', run: () => setView('open') },
    { t: '관계 보기', k: '보기', run: () => setView('graph') },
    { t: '초대 코드 복사', k: S.team ? S.team.invite_code : '', run: copyCode },
    { t: '팀 정보', k: '팀', run: () => $('#team').showModal() },
  ].filter(c => c.show !== false && (!q || c.t.includes(q)));
  const its = q ? [...S.items.values()].filter(i => [i.title, i.body, ...(i.tags || [])].join(' ').toLowerCase().includes(q)).slice(0, 8).map(i => ({ t: i.title, k: typeLabel(i.type), run: () => { setView('all'); select(i.id); } })) : [];
  palRows = [...its, ...cmds]; palSel = 0;
  $('.pal-list').fill(...palRows.map((r, n) => h('li', { role: 'option', id: 'pal-' + n, 'aria-selected': String(n === palSel), onclick: () => palRun(n) }, h('span', { class: 't', text: r.t }), h('span', { class: 'k', text: r.k }))));
  if (!palRows.length) $('.pal-list').fill(h('li', { class: 'muted', text: '결과가 없어요' }));
}
function palRun(n) { const r = palRows[n]; $('#palette').close(); r && r.run(); }

/* ---------------- 팀, 설치 ---------------- */
async function copyCode() {
  const link = `${location.origin}${location.pathname}?join=${S.team.invite_code}`;
  try { await navigator.clipboard.writeText(`${C.appName} 팀 초대 코드: ${S.team.invite_code}\n${link}`); toast('초대 코드와 링크를 복사했어요.'); } catch { toast(`초대 코드: ${S.team.invite_code}`); }
}
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('[data-act=install]').hidden = false; });
function installHint() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  $('.install-hint').textContent = standalone ? '앱으로 실행 중이에요.' : ios ? 'iPhone: Safari 아래쪽 공유 버튼 → ‘홈 화면에 추가’로 앱처럼 설치할 수 있어요.' : (installEvt ? '' : '브라우저 메뉴의 ‘앱 설치’ 또는 ‘홈 화면에 추가’로 설치할 수 있어요.');
}

/* ---------------- 이벤트 연결 ---------------- */
function setView(v) { S.view = v; if (v !== 'graph') S.type = S.type; render(); $('#list').focus({ preventScroll: true }); }
function bindStatic() {
  // 시작 화면 탭
  const tabs = { join: $('#tab-join'), create: $('#tab-create') };
  Object.entries(tabs).forEach(([k, b]) => b.addEventListener('click', () => {
    Object.entries(tabs).forEach(([k2, b2]) => { b2.setAttribute('aria-selected', String(k === k2)); $('#form-' + k2).hidden = k !== k2; });
    $(`#form-${k} input`).focus();
  }));
  const busy = (f, on) => { const b = f.querySelector('[type=submit]'); b.disabled = on; b.dataset.t = b.dataset.t || b.textContent; b.textContent = on ? '잠시만요…' : b.dataset.t; };
  $('#form-join').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, code = clean(f.code.value, 6).toUpperCase(), nick = clean(f.nick.value, 20);
    $('#join-err').textContent = !/^[A-Z0-9]{6}$/.test(code) ? '초대 코드는 영문과 숫자 6자리예요.' : !nick ? '이름을 적어 주세요.' : '';
    if ($('#join-err').textContent) return (!/^[A-Z0-9]{6}$/.test(code) ? f.code : f.nick).focus();
    busy(f, true);
    try { if (!S.uid) S.uid = (await S.be.init()).id; const t = await S.be.joinTeam(code, nick); const info = await S.be.getTeam(t.id); await enterTeam(info.team, info.role, nick); toast(`${t.name}에 들어왔어요.`); }
    catch (err) { $('#join-err').textContent = MSG[wrap(err).kind]; } finally { busy(f, false); }
  });
  $('#form-create').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, name = clean(f.team.value, 40), nick = clean(f.nick.value, 20);
    $('#create-err').textContent = !name ? '팀 이름을 적어 주세요.' : !nick ? '이름을 적어 주세요.' : '';
    if ($('#create-err').textContent) return (!name ? f.team : f.nick).focus();
    busy(f, true);
    try { if (!S.uid) S.uid = (await S.be.init()).id; const t = await S.be.createTeam(name, nick); await enterTeam(t, 'owner', nick); toast('팀을 만들었어요. 초대 코드를 팀원에게 알려 주세요.'); $('#team').showModal(); }
    catch (err) { $('#create-err').textContent = MSG[wrap(err).kind]; } finally { busy(f, false); }
  });
  // 메뉴
  document.addEventListener('click', e => {
    const v = e.target.closest('[data-view]'); if (v) { setView(v.dataset.view); return; }
    const a = e.target.closest('[data-act]'); if (!a) return;
    const act = a.dataset.act;
    if (act === 'new') openComposer();
    if (act === 'palette') openPalette();
    if (act === 'team') { installHint(); $('#team').showModal(); }
    if (act === 'copy-code') copyCode();
    if (act === 'share-code') navigator.share({ title: C.appName, text: `팀 초대 코드: ${S.team.invite_code}`, url: `${location.origin}${location.pathname}?join=${S.team.invite_code}` }).catch(() => {});
    if (act === 'leave') leaveTeam();
    if (act === 'install' && installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; a.hidden = true; }); }
  });
  if (navigator.share) $('[data-act=share-code]').hidden = false;
  $$('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  $$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); })); // 바깥 누르면 닫기
  $('.q').addEventListener('input', e => { S.q = e.target.value; renderList(); });
  $('.pal-q').addEventListener('input', e => palRender(e.target.value));
  $('.pal-q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palRows.length) % Math.max(1, palRows.length); $$('.pal-list li').forEach((li, n) => li.setAttribute('aria-selected', String(n === palSel))); e.target.setAttribute('aria-activedescendant', 'pal-' + palSel); }
    if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); }
    if (e.key === 'Escape') { e.preventDefault(); $('#palette').close(); } // 검색칸이 Esc를 먼저 가져가므로 직접 닫음
  });
  document.addEventListener('keydown', e => {
    if (!S.team || document.querySelector('dialog[open]')) return;
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openPalette(); }
    else if ((e.key === 'n' || e.key === 'N') && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); openComposer(); }
    else if (e.key === 'Escape' && $('.detail').classList.contains('open')) closeDetail();
  });
  buildComposer();
  let rT; addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => S.view === 'graph' && renderGraph(), 200); });
  setInterval(() => S.team && S.view !== 'graph' && renderList(), 60000); // 'n분 전' 갱신
}

boot();
