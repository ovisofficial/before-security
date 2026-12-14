// =====================================================================
// BEFORE 상태 전이 규칙 (순수 함수) — supabase/before_v3.sql의 RPC와 같은 규칙
//  - 서버가 최종 판단한다. 이 파일은 (1) 화면에서 버튼을 켜고 끄는 데, (2) Mock 백엔드가
//    서버와 똑같이 거절하도록 흉내 내는 데 쓴다. 보안 장치가 아니다.
//  - 검사 순서도 서버와 같다: 로그인 → 권한 → 입력 → 버전(stale_version) → 전이(invalid_transition)
//  - actor = { uid, role }  // role은 해당 조직의 memberships.role (구성원이 아니면 null)
//  - 결과: { ok:true, ...다음 상태 } | { ok:false, code, message }
//    code: 'auth' | 'forbidden' | 'invalid_input' | 'stale_version' | 'invalid_transition'
// =====================================================================

export const ROLES = {
  employee: { label: '직원' },
  security_admin: { label: '보안 담당자' },
};

export const INCIDENT_STATUSES = ['reported', 'acknowledged', 'action_assigned', 'employee_reported', 'verified'];
export const INCIDENT_STATUS = {
  reported: { label: '보고됨', short: '보고됨', tone: 'active', icon: 'alert-circle', step: 1 },
  acknowledged: { label: '보안 담당자 확인함', short: '확인함', tone: 'active', icon: 'check', step: 2 },
  action_assigned: { label: '조치 안내됨', short: '조치 안내', tone: 'active', icon: 'arrow', step: 3 },
  employee_reported: { label: '직원 조치 보고', short: '조치 보고', tone: 'active', icon: 'user', step: 4 },
  verified: { label: '검증 완료', short: '검증 완료', tone: 'resolved', icon: 'check', step: 5 },
};

export const TASK_STATUSES = ['todo', 'employee_done', 'verified', 'not_applicable'];
export const TASK_STATUS = {
  todo: { label: '할 일', tone: 'unknown', icon: 'dot' },
  employee_done: { label: '직원이 했다고 보고함', short: '직원 보고', tone: 'active', icon: 'user' },
  verified: { label: '검증됨', tone: 'resolved', icon: 'check' },
  not_applicable: { label: '해당 없음', tone: 'neutral', icon: 'dot' },
};
const FINAL_TASK = new Set(['verified', 'not_applicable']);
const EMPLOYEE_SETTLED = new Set(['employee_done', 'verified', 'not_applicable']);

export const EVENT_TYPES = {
  reported: { label: '사건이 보고됐어요' },
  acknowledged: { label: '보안 담당자가 확인했어요' },
  plan_sent: { label: '대응 계획을 보냈어요' },
  task_reported: { label: '직원이 조치를 보고했어요' },
  task_verified: { label: '조치를 검증했어요' },
  task_reopened: { label: '조치를 다시 열었어요' },
  exposure_updated: { label: '노출 정보가 바뀌었어요' },
  note: { label: '메모' },
  verified: { label: '사건을 종결했어요(검증 완료)' },
};

export const LIMITS = {
  orgName: [1, 60], displayName: [1, 20], title: [1, 120], summary: [0, 2000],
  request: 4096, analysis: 8192, message: [0, 1000], note: [0, 500], body: [1, 500], closeSummary: [0, 1000],
  tasksPerPlan: 20, tasksPerIncident: 50,
  task: { title: [1, 120], why: [0, 500], how: [0, 1000], where_label: [0, 80], source_label: [0, 80], rule_id: [0, 64], url: 500 },
  reportsPerHour: 20, joinFailuresPerHour: 10, orgsPerDay: 5,
};
export const EXPOSURE_CODES = ['name_phone', 'email', 'password', 'id_card', 'financial', 'account_id'];
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 서버와 같음(I·O·0·1 제외)

const ok = extra => ({ ok: true, ...(extra || {}) });
const MSG = {
  auth: '로그인이 필요해요.',
  forbidden: '이 작업을 할 권한이 없어요.',
  invalid_input: '입력값을 확인해 주세요.',
  stale_version: '다른 곳에서 먼저 바뀌었어요. 최신 내용으로 다시 불러올게요.',
  invalid_transition: '지금 상태에서는 할 수 없는 작업이에요.',
};
const no = (code, detail) => ({ ok: false, code, message: MSG[code], detail: detail || null });

/* ------------------------------------------------------------------ */
/* 공통 판정                                                            */
/* ------------------------------------------------------------------ */
export const isAdmin = actor => Boolean(actor && actor.uid && actor.role === 'security_admin');
export const isMember = actor => Boolean(actor && actor.uid && (actor.role === 'employee' || actor.role === 'security_admin'));
export const isReporter = (actor, incident) => Boolean(actor && actor.uid && incident && incident.reporter_id === actor.uid && isMember(actor));
/** 사건을 볼 수 있나: 같은 조직 보안 담당자 또는 (구성원인) 보고자 — before_can_view_incident */
export const canViewIncident = (actor, incident) => Boolean(incident) && (isAdmin(actor) || isReporter(actor, incident));

const versionOk = (current, expected) => expected === undefined || Number(current) === Number(expected);
const needVersion = expected => expected === null; // null을 보내면 서버는 invalid_input

const textLen = (v, [min, max]) => { const t = String(v ?? '').trim(); return t.length >= min && t.length <= max; };
// eslint-disable-next-line no-control-regex
const hasCtrl = (v, multiline) => (multiline ? String(v ?? '').replace(/[\n\r\t]/g, '') : String(v ?? '')).match(/[\u0000-\u001F\u007F]/);
const isHttpsUrl = u => typeof u === 'string' && u.length <= LIMITS.task.url && /^https:\/\/[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:[0-9]{1,5})?([/?#][^\s<>"'`\\]*)?$/.test(u);

/** 텍스트 필드 검사(서버 before_text와 같은 규칙: 제어 문자 거부, 앞뒤 공백 제거 후 길이) */
export function checkText(value, field, [min, max], multiline = false) {
  if (hasCtrl(value, multiline)) return no('invalid_input', `${field}: control characters`);
  if (!textLen(value, [min, max])) return no('invalid_input', `${field}: length must be ${min}..${max}`);
  return ok();
}
const byteLen = obj => { try { return new TextEncoder().encode(JSON.stringify(obj ?? {})).length; } catch { return Infinity; } };

/* ------------------------------------------------------------------ */
/* 조직·구성원                                                          */
/* ------------------------------------------------------------------ */
export function checkRotateInvite(actor, role) {
  if (!actor || !actor.uid) return no('auth');
  if (!isAdmin(actor)) return no('forbidden');
  if (!ROLES[role]) return no('invalid_input', 'role');
  return ok();
}
/** members: 그 조직의 memberships 행들 */
export function checkRemoveMember(actor, members, targetUserId) {
  if (!actor || !actor.uid) return no('auth');
  if (!isAdmin(actor)) return no('forbidden');
  const target = (members || []).find(m => m.user_id === targetUserId);
  if (!target) return no('invalid_input', 'user_id: not a member');
  if (target.role === 'security_admin' && (members || []).filter(m => m.role === 'security_admin').length <= 1) {
    return no('invalid_transition', 'cannot remove the last security_admin');
  }
  return ok();
}

/* ------------------------------------------------------------------ */
/* 사건 보고                                                            */
/* ------------------------------------------------------------------ */
const KINDS = ['login_approval', 'mfa_code', 'app_permission', 'consent', 'message', 'other'];
const INTENTS = ['initiated', 'not_initiated', 'unsure'];
const LEVELS = ['mismatch', 'caution', 'consistent', 'unknown'];
/** before_report_incident의 입력 검사(멱등 확인 뒤, 속도 제한 전) */
export function checkReportInput(p) {
  if (!p || !p.client_request_id) return no('invalid_input', 'client_request_id');
  if (!KINDS.includes(p.kind)) return no('invalid_input', 'kind');
  if (!INTENTS.includes(p.intent)) return no('invalid_input', 'intent');
  if (!LEVELS.includes(p.level)) return no('invalid_input', 'level');
  let r = checkText(p.title, 'title', LIMITS.title); if (!r.ok) return r;
  r = checkText(p.summary ?? '', 'summary', LIMITS.summary, true); if (!r.ok) return r;
  for (const [k, max] of [['request', LIMITS.request], ['analysis', LIMITS.analysis]]) {
    const v = p[k] ?? {};
    if (typeof v !== 'object' || Array.isArray(v)) return no('invalid_input', k);
    if (byteLen(v) > max) return no('invalid_input', `${k}: max ${max} bytes`);
  }
  const codes = p.exposures ?? [];
  if (!Array.isArray(codes) || codes.some(c => !EXPOSURE_CODES.includes(c))) return no('invalid_input', 'exposures');
  return ok();
}

/* ------------------------------------------------------------------ */
/* 사건 상태 전이                                                        */
/* ------------------------------------------------------------------ */
/** before_acknowledge: reported → acknowledged (보안 담당자) */
export function checkAcknowledge(actor, incident, expectedVersion) {
  if (!actor || !actor.uid) return no('auth');
  if (!incident || !isAdmin(actor)) return no('forbidden');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  if (!versionOk(incident.version, expectedVersion)) return no('stale_version');
  if (incident.status !== 'reported') return no('invalid_transition');
  return ok({ status: 'acknowledged', assigned_to: actor.uid });
}

/** 과제 목록 입력 검사(before_send_plan). existingCount: 이미 있는 과제 수 */
export function checkPlanTasks(tasks, existingCount = 0) {
  if (!Array.isArray(tasks)) return no('invalid_input', 'tasks: must be a JSON array');
  if (tasks.length > LIMITS.tasksPerPlan) return no('invalid_input', `tasks: max ${LIMITS.tasksPerPlan} tasks per plan`);
  for (const t of tasks) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return no('invalid_input', 'tasks: each task must be an object');
    for (const k of ['title', 'why', 'how', 'where_label', 'source_label', 'rule_id', 'where_url', 'source_url', 'owner_role']) {
      if (t[k] != null && typeof t[k] !== 'string') return no('invalid_input', `tasks.${k}: must be a string`);
    }
    if (!ROLES[t.owner_role]) return no('invalid_input', 'tasks.owner_role');
    for (const [k, lim] of Object.entries({ title: LIMITS.task.title, rule_id: LIMITS.task.rule_id, why: LIMITS.task.why, how: LIMITS.task.how, where_label: LIMITS.task.where_label, source_label: LIMITS.task.source_label })) {
      const r = checkText(t[k] ?? '', `tasks.${k}`, lim, k === 'why' || k === 'how'); if (!r.ok) return r;
    }
    for (const k of ['where_url', 'source_url']) {
      const u = (t[k] ?? '').trim();
      if (u && !isHttpsUrl(u)) return no('invalid_input', `tasks.${k}: https only`);
    }
  }
  return ok();
}
/** before_send_plan: reported/acknowledged/action_assigned/employee_reported → action_assigned (보안 담당자) */
export function checkSendPlan(actor, incident, expectedVersion, tasks = [], message = '', existingCount = 0) {
  if (!actor || !actor.uid) return no('auth');
  if (!incident || !isAdmin(actor)) return no('forbidden');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  if (!Array.isArray(tasks)) return no('invalid_input', 'tasks: must be a JSON array');
  if (tasks.length > LIMITS.tasksPerPlan) return no('invalid_input', `tasks: max ${LIMITS.tasksPerPlan} tasks per plan`);
  let r = checkText(message ?? '', 'message', LIMITS.message, true); if (!r.ok) return r;
  if (!versionOk(incident.version, expectedVersion)) return no('stale_version');
  if (!['reported', 'acknowledged', 'action_assigned', 'employee_reported'].includes(incident.status)) return no('invalid_transition');
  if (existingCount + tasks.length > LIMITS.tasksPerIncident) return no('invalid_input', `tasks: max ${LIMITS.tasksPerIncident} tasks per incident`);
  r = checkPlanTasks(tasks, existingCount); if (!r.ok) return r;
  return ok({ status: 'action_assigned', assigned_to: incident.assigned_to || actor.uid });
}

/**
 * before_report_task (사건 보고자, 직원 과제만): todo ↔ employee_done.
 * tasks: 그 사건의 모든 과제(바뀌기 전). 결과에 바뀐 과제 상태와 사건 상태를 담는다.
 */
export function checkReportTask(actor, incident, task, done, expectedVersion, tasks = []) {
  if (!actor || !actor.uid) return no('auth');
  if (!incident || !task || !isReporter(actor, incident)) return no('forbidden');
  if (task.owner_role !== 'employee') return no('forbidden', 'only employee-owned tasks can be reported');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  if (typeof done !== 'boolean') return no('invalid_input', 'done');
  if (!versionOk(task.version, expectedVersion)) return no('stale_version');
  if (!['action_assigned', 'employee_reported'].includes(incident.status)) return no('invalid_transition');
  if (!((done && task.status === 'todo') || (!done && task.status === 'employee_done'))) return no('invalid_transition');
  const taskStatus = done ? 'employee_done' : 'todo';
  const after = tasks.map(t => (t.id === task.id ? { ...t, status: taskStatus } : t));
  let status = incident.status;
  if (done && status === 'action_assigned' && !after.some(t => t.owner_role === 'employee' && t.status === 'todo')) status = 'employee_reported';
  else if (!done && status === 'employee_reported') status = 'action_assigned';
  return ok({ taskStatus, status });
}

/**
 * before_verify_task (보안 담당자). result: 'verified' | 'not_applicable' | 'reopen'
 *  verified: 직원 과제 employee_done→verified, 보안 담당자 과제 todo→verified
 *  not_applicable: todo/employee_done → not_applicable
 *  reopen: employee_done → todo (사건이 employee_reported면 action_assigned로)
 */
export function checkVerifyTask(actor, incident, task, result, expectedVersion) {
  if (!actor || !actor.uid) return no('auth');
  if (!incident || !task || !isAdmin(actor)) return no('forbidden');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  if (!['verified', 'not_applicable', 'reopen'].includes(result)) return no('invalid_input', 'result');
  if (!versionOk(task.version, expectedVersion)) return no('stale_version');
  if (!['action_assigned', 'employee_reported'].includes(incident.status)) return no('invalid_transition');
  let taskStatus = null;
  if (result === 'verified' && ((task.owner_role === 'employee' && task.status === 'employee_done') || (task.owner_role === 'security_admin' && task.status === 'todo'))) taskStatus = 'verified';
  else if (result === 'not_applicable' && ['todo', 'employee_done'].includes(task.status)) taskStatus = 'not_applicable';
  else if (result === 'reopen' && task.status === 'employee_done') taskStatus = 'todo';
  if (!taskStatus) return no('invalid_transition');
  const status = result === 'reopen' && incident.status === 'employee_reported' ? 'action_assigned' : incident.status;
  return ok({ taskStatus, status, event: result === 'reopen' ? 'task_reopened' : 'task_verified' });
}

/**
 * before_set_exposures — "p_certainty 단계 안에서 교체":
 *  suspected: 호출 뒤 suspected 목록 = codes. (보안 담당자는 목록의 confirmed를 suspected로 낮춤, 보고자는 confirmed를 못 건드림)
 *  confirmed: 보안 담당자만. 호출 뒤 confirmed 목록 = codes. 목록에 없던 confirmed는 suspected로 낮춤.
 *  보고자는 사건이 verified 되기 전까지만.
 * current: [{code, certainty}] → 결과 exposures(새 목록)
 */
export function checkSetExposures(actor, incident, codes, certainty, expectedVersion, current = []) {
  if (!actor || !actor.uid) return no('auth');
  if (!incident) return no('forbidden');
  const admin = isAdmin(actor), reporter = isReporter(actor, incident);
  if (!admin && !reporter) return no('forbidden');
  if (!['suspected', 'confirmed'].includes(certainty)) return no('invalid_input', 'certainty');
  if (certainty === 'confirmed' && !admin) return no('forbidden', 'only security_admin can confirm exposures');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  const list = [...new Set(codes || [])].sort();
  if (list.some(c => !EXPOSURE_CODES.includes(c))) return no('invalid_input', 'exposures: unknown exposure code');
  if (!versionOk(incident.version, expectedVersion)) return no('stale_version');
  if (!admin && incident.status === 'verified') return no('invalid_transition');
  return ok({ exposures: applyExposures(current, list, certainty, admin) });
}
/** 교체 규칙을 적용한 새 노출 목록(순수 함수, 서버와 같은 결과) */
export function applyExposures(current, codes, certainty, admin) {
  const map = new Map((current || []).map(e => [e.code, e.certainty]));
  const set = new Set(codes);
  if (certainty === 'suspected') {
    for (const [code, c] of [...map]) if (c === 'suspected' && !set.has(code)) map.delete(code);
    for (const code of set) {
      if (!map.has(code)) map.set(code, 'suspected');
      else if (admin) map.set(code, 'suspected'); // 보안 담당자는 confirmed → suspected로 낮출 수 있음
    }
  } else {
    for (const [code, c] of [...map]) if (c === 'confirmed' && !set.has(code)) map.set(code, 'suspected');
    for (const code of set) map.set(code, 'confirmed');
  }
  return EXPOSURE_CODES.filter(c => map.has(c)).map(code => ({ code, certainty: map.get(code) }));
}

/** before_add_note: 보안 담당자 또는 (구성원인) 보고자. 상태·버전은 바뀌지 않음 */
export function checkAddNote(actor, incident, body) {
  if (!actor || !actor.uid) return no('auth');
  if (!canViewIncident(actor, incident)) return no('forbidden');
  return checkText(body, 'body', LIMITS.body, true);
}

/** before_close_incident: 모든 과제가 verified/not_applicable일 때만 → verified (보안 담당자) */
export function checkCloseIncident(actor, incident, tasks = [], expectedVersion, summary = '') {
  if (!actor || !actor.uid) return no('auth');
  if (!incident || !isAdmin(actor)) return no('forbidden');
  if (needVersion(expectedVersion)) return no('invalid_input', 'expected_version');
  const r = checkText(summary ?? '', 'summary', LIMITS.closeSummary, true); if (!r.ok) return r;
  if (!versionOk(incident.version, expectedVersion)) return no('stale_version');
  if (incident.status === 'verified') return no('invalid_transition');
  if (tasks.some(t => !FINAL_TASK.has(t.status))) return no('invalid_transition', 'all tasks must be verified or not_applicable');
  return ok({ status: 'verified' });
}

/* ------------------------------------------------------------------ */
/* 화면용: 지금 할 수 있는 일                                              */
/* ------------------------------------------------------------------ */
/**
 * 사건 단위 버튼 상태. 버전 검사는 하지 않는다(서버가 최종 확인).
 * @returns {{acknowledge, sendPlan, close, addNote, setSuspected, setConfirmed}}
 */
export function incidentActions(actor, incident, tasks = []) {
  const v = undefined;
  return {
    acknowledge: checkAcknowledge(actor, incident, v).ok,
    sendPlan: checkSendPlan(actor, incident, v, [], '', 0).ok,
    close: checkCloseIncident(actor, incident, tasks, v).ok,
    addNote: Boolean(canViewIncident(actor, incident)),
    setSuspected: checkSetExposures(actor, incident, [], 'suspected', v).ok,
    setConfirmed: checkSetExposures(actor, incident, [], 'confirmed', v).ok,
  };
}
/** 과제 단위 버튼 상태 */
export function taskActions(actor, incident, task) {
  const v = undefined;
  return {
    markDone: checkReportTask(actor, incident, task, true, v).ok,
    undoDone: checkReportTask(actor, incident, task, false, v).ok,
    verify: checkVerifyTask(actor, incident, task, 'verified', v).ok,
    notApplicable: checkVerifyTask(actor, incident, task, 'not_applicable', v).ok,
    reopen: checkVerifyTask(actor, incident, task, 'reopen', v).ok,
  };
}
/** 직원 과제가 모두 끝났나(employee_done/verified/not_applicable) */
export const employeeTasksSettled = tasks => (tasks || []).filter(t => t.owner_role === 'employee').every(t => EMPLOYEE_SETTLED.has(t.status));
/** 모든 과제가 검증/해당 없음인가(종결 가능) */
export const allTasksFinal = tasks => (tasks || []).every(t => FINAL_TASK.has(t.status));

/** 파이프라인 단계별 시각 */
export function pipelineTimes(incident) {
  if (!incident) return {};
  return {
    reported: incident.created_at || null,
    acknowledged: incident.acknowledged_at || null,
    action_assigned: incident.plan_sent_at || null,
    employee_reported: incident.employee_reported_at || null,
    verified: incident.verified_at || null,
  };
}
