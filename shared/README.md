# shared/ — BEFORE 공용 코어 + 디자인 시스템

BEFORE Mobile(`apps/mobile`, `/m/`)과 BEFORE Command(`apps/command`, `/command/`)가 함께 쓰는 코드입니다.
빌드 단계 없음(바닐라 ES 모듈) · 외부 CDN 없음 · `default-src 'self'` CSP에서 동작(인라인 스크립트·스타일 없음, 클래스만 사용).
계약은 저장소 루트 `ARCHITECTURE.md`가 정본이고, 이 문서와 다르면 ARCHITECTURE가 맞습니다. 계약에서 벗어난 점은 ARCHITECTURE.md 끝 `## 변경 기록 > ### 공용 코어(shared/)`에 적었습니다.

배포: `tools/build_all.sh`가 이 폴더를 사이트의 `/shared/`로 복사합니다(이 README와 `*.stub.js`는 제외). 앱에서는 `../shared/…`(또는 `/shared/…`)로 불러옵니다.

## 1. 파일

| 파일 | 하는 일 | DOM 필요 |
|---|---|---|
| `tokens.css` | 색·글자·간격·모서리·그림자·움직임 토큰. 라이트 기본, 다크는 `prefers-color-scheme` 또는 `<html data-theme="dark">`. `data-app="mobile"`(본문 17px), `data-app="command"`(차가운 배경) | – |
| `base.css` | 리셋, Pretendard 로컬 글꼴(`vendor/PretendardVariable.woff2`), 포커스 링, `.sr-only`, `.skip-link`, 레이아웃 도우미 | – |
| `components.css` | 버튼·입력·칩·세그먼트·선택지·배지·처리 단계·타임라인·배너·연결/저장 상태·토스트·대화상자·서랍·빈/오류/오프라인/로딩·관계망·브랜드 | – |
| `ui.js` | DOM 도우미와 위 컴포넌트를 만드는 함수 | 예 |
| `engine.js` | 요청 분석(`analyzeRequest`) · 대응 계획 후보(`planFor`) · 신호·피해·노출 메타데이터 · 훈련 시나리오 | 아니요 |
| `mask.js` | 민감정보 가리기(●●●) — 엔진·데이터 계층이 같이 씀 | 아니요 |
| `transitions.js` | 상태 전이·권한·입력 검사(서버 RPC와 같은 순서·같은 오류). 화면의 버튼 활성/비활성 판단 | 아니요 |
| `errors.js` | `BeforeError` 와 서버/네트워크 오류 → 표준 코드 변환, 한국어 안내 문구 | 아니요 |
| `config.js` | Supabase URL·publishable 키(브라우저 공개용), 백엔드 모드 선택 | 아니요 |
| `outbox.js` | 사건 보고 전송 대기함(오프라인·실패 시 같은 `client_request_id`로 자동 재전송) | 아니요 |
| `data.js` | `createBackend()` — Supabase 백엔드(RPC·읽기·실시간·익명 로그인) | 브라우저 |
| `mock.js` | 백업 시연용 Mock 백엔드(같은 API, localStorage + BroadcastChannel) | 브라우저(테스트에선 주입) |
| `graph.js` | 사건 관계망 모델(`buildGraph`)과 SVG/목록 렌더러 | 렌더러만 |
| `sources.js` | 공식 대응 창구 출처(리서치 담당 작성 · 데이터만) | 아니요 |
| `brand/` | 심볼·워드마크·파비콘·앱 아이콘 | – |
| `vendor/` | `supabase.js`(supabase-js 2.120.0 UMD), `PretendardVariable.woff2`, `qrcode.js` | – |

CSS는 `tokens.css → base.css → components.css` 순서로 링크합니다.

```html
<link rel="stylesheet" href="../shared/tokens.css">
<link rel="stylesheet" href="../shared/base.css">
<link rel="stylesheet" href="../shared/components.css">
<script type="module" src="./app.js"></script>
```

## 2. 백엔드: `createBackend()`

```js
import { createBackend } from '../shared/data.js';
const be = createBackend();          // 동기 반환. 모드: ?backend= > localStorage('before:backend') > 'supabase'
await be.ready();                    // 세션 확인 → 없으면 익명 로그인 → 서버 준비 확인
```

- `createBackend({ mode })` — `mode: 'supabase' | 'mock'`. Mock은 화면에 반드시 `ui.banner('mock')`(“백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만”)을 띄웁니다.
- `setBackendMode('mock' | 'supabase' | null)`(`config.js`) — 다음 로드부터 적용.

### 2.1 공통 API (Supabase·Mock 동일, 모두 `async`)

인자 순서는 ARCHITECTURE §4.2 RPC 인자 순서와 같습니다. `expectedVersion`은 화면이 가진 `incident.version`(작업이면 `task.version`)을 넘깁니다.

| 메서드 | 반환 |
|---|---|
| `ready()` | `{ uid }` · 서버 미준비면 `BeforeError('not_ready')` |
| `uid` (getter) | 현재 사용자 id |
| `status()` / `onStatus(cb) → off` | `{ mode, conn, lastSyncAt, pending, uid }` (Mock은 `notice` 추가) |
| `setDisplayName(name)` | 서버 반환 그대로 |
| `createOrg(orgName, displayName)` | `{ org_id, name, admin_code, employee_code }` |
| `joinOrg(code, displayName)` | `{ org_id, name, role }` · 틀린 코드면 `null`(서버가 실패 횟수 기록) |
| `myMemberships()` | `[{ org_id, user_id, role, joined_at, name, org_name, display_name }]` · 오프라인이면 마지막 목록 + `cached:true`(표시용) |
| `invites(orgId)` | `[{ org_id, role, code, created_at }]` (보안 담당자만 보임) |
| `rotateInvite(orgId, role)` | 새 코드 |
| `members(orgId)` | `[{ org_id, user_id, role, joined_at, display_name }]` |
| `removeMember(orgId, userId)` | 서버 반환 |
| `exposureTypes()` | `[{ code, label, description, sort }]` · 오프라인이면 내장 목록 + `fallback:true` |
| `listIncidents(orgId)` | 사건 행 배열(최신순, 최대 500) — RLS: 담당자는 조직 전체, 직원은 자기 보고만 |
| `getIncident(id)` | 사건 행 또는 `null` |
| `listTasks(incidentId)` / `listEvents(incidentId)` / `listExposures(incidentId)` | 행 배열 |
| `reportIncident(payload)` | 아래 2.3 |
| `acknowledge(incidentId, v)` | 갱신된 사건 |
| `sendPlan(incidentId, v, tasks, message)` | 서버 반환 · `tasks: [{ title, why, how, done_criteria, owner_role, priority, source_id, source_url, sort }]` |
| `reportTask(taskId, v, done, note)` | 서버 반환(작업·사건 version 모두 올라감) |
| `verifyTask(taskId, v, result, note)` | `result: 'verified' \| 'not_applicable' \| 'reopen'` |
| `setExposures(incidentId, v, codes, certainty)` | `certainty: 'suspected' \| 'confirmed'` |
| `addNote(incidentId, body)` | 메모(version 안 올라감) |
| `closeIncident(incidentId, v, summary)` | 모든 작업이 verified/not_applicable일 때만 |
| `subscribe(orgId, handlers) → unsubscribe` | 아래 2.4 |
| `outbox.list() / retry() / discard(id) / onChange(cb)` | 아래 2.3 |
| `destroy()` | 타이머·리스너 정리 |

자유 입력(메모·요약·메시지·작업 문구)은 보내기 전에 ●●●로 가립니다(규칙 0.2). 서버도 다시 가립니다.
Mock 전용: `be.mock.reset()`, `be.mock.dump()`, `be.mock.uidFromName(name)`.

### 2.2 연결 상태 `status().conn`

| 값 | 뜻 | 화면 문구(`ui.connIndicator`) |
|---|---|---|
| `live` | 실시간 채널 구독됨 | 실시간 연결됨 |
| `ready` | 서버 연결됨, 구독한 채널 없음(계약 외 추가) | 서버 연결됨 · 실시간 구독 전 |
| `connecting` | 채널 연결/재연결 중 | 연결 중… |
| `offline` | 브라우저 오프라인 또는 채널 오류 | 오프라인 |
| `not_ready` | 서버 스키마 없음(v3 SQL 미적용) | 서버 준비 중 |
| `mock` | Mock 백엔드 | 백업 시연 모드 · 서버 미연결 · 이 브라우저 안에서만 |

`pending`은 전송 대기함의 건수입니다. 0보다 크면 “전송 대기 N건”을 함께 보여 줍니다.

### 2.3 사건 보고와 전송 대기함(규칙 0.7)

```js
const res = await be.reportIncident({ org_id, kind, intent, level, title, summary, request, analysis, exposures });
// 서버가 받음:  { state:'sent',    pending:false, queued:false, incident }
// 대기함에 넣음: { state:'pending', pending:true,  queued:true,  client_request_id, clientRequestId, error }
```

- 서버가 응답하기 전에는 절대 “전송 완료”를 보여 주지 않습니다. `pending`이면 “전송 대기 · 연결되면 자동으로 보내요”.
- 재시도는 항상 같은 `client_request_id`로 보내므로 서버에는 사건이 하나만 생깁니다(서버 멱등).
- 자동 재시도: 지수 백오프(2초~60초) · `online` 이벤트 · 실시간 재연결 시 바로.
- 다시 보내도 소용없는 오류(`validation`, `forbidden`, `conflict`)는 대기함에 넣지 않고 바로 throw.
- `request`는 4 KB, `analysis`는 8 KB를 넘으면 긴 문자열부터 줄이고 `truncated:true`를 붙입니다.
- `outbox.onChange(list => …)`: 항목 `{ client_request_id, org_id, params, created_at, attempts, state:'pending'|'failed', last_error, next_at }`.

### 2.4 실시간

```js
const off = be.subscribe(orgId, {
  incident: p => …, event: p => …, task: p => …, exposure: p => …, membership: p => …,
  resync: () => …,   // 재연결 직후: 놓친 변경이 있을 수 있으니 목록을 다시 읽으세요
});
// p = { type:'INSERT'|'UPDATE'|'DELETE', eventType, table, new, old, record, row }   (DELETE면 new === null)
```

5개 표(incidents, incident_events, incident_exposures, response_tasks, memberships)를 `org_id=eq.<orgId>`로 듣습니다.
실시간 메시지는 화면 갱신 신호로만 쓰고, 권한·상태 판단은 항상 서버에서 다시 읽은 값으로 합니다.

### 2.5 오류

모든 메서드는 `BeforeError { code, message(한국어), reason, detail }`를 throw합니다.

| code | 언제 | reason 예 |
|---|---|---|
| `network` | 오프라인·요청 실패 | – |
| `not_ready` | 서버 함수/표 없음 | – |
| `auth` | 로그인 안 됨·익명 로그인 꺼짐 | `anonymous_disabled` |
| `forbidden` | 권한 없음(대상이 없을 때도) | – |
| `validation` | `invalid_input: <field>` 또는 앱 검사 | 필드 이름, `invalid_code` |
| `conflict` | `stale_version` / `invalid_transition` | `invalid_transition`, `last_admin` |
| `rate` | 요청 한도 초과 | `org_rate`, `join_rate`, `report_rate` |
| `server` | 그 밖 | – |

`isRetriable(err)`는 `network / not_ready / server / auth / rate`에 참입니다. `conflict`면 다시 읽고 사용자에게 보여 주세요(덮어쓰지 않음).

## 3. 엔진(`engine.js`)

```js
import * as E from '../shared/engine.js';
E.intentOptions(kind)                            // [{ value, label }] — 직원 첫 질문 “지금 하려던 일은?”
const a = E.analyzeRequest({ kind, intent, request }); // { engine_version, kind, intent, level, meaning, question, action, signals[], uncertainty, harms[], … }
E.speechText(a)                                  // 음성 읽기용 문장
const tasks = E.planFor({ kind, intent, level, exposures:[{code,certainty}], context, max }); // 최대 20개(서버 한도)
E.scenarioById('login-0214')                     // 훈련 시나리오(가상 데이터)
```

- `level`: `mismatch`(의도와 다름) · `caution`(주의 필요) · `unknown`(정보가 더 필요해요) · `consistent`(의도와 같아 보임 · 계속 확인). “안전/정상” 판정은 없습니다(규칙 0.5).
- 출처는 `sources.js`의 `verified:true` 항목만 링크로 씁니다. `E.sourceRef(id)`는 확인 안 된 출처에 `{ verified:false, source_url:null, where_url:null, phone:null, source_label:'공식 안내 확인 필요' … }`를 줍니다.

## 4. 관계망(`graph.js`)

```js
import * as G from '../shared/graph.js';
const graph = G.buildGraph(incident, exposures, tasks, events, { suggestedTasks });
// { nodes:[{ id, column, label, typeLabel, columnLabel, certainty, evidence, taskIds, ref, taskId, … }], edges, columns, meta }
const { el, select, focus } = G.renderGraph(graph, { onSelect: node => …, selectedId, title });  // <svg class="graph">
const list = G.renderGraphList(graph, { onSelect, selectedId });                                  // 같은 내용의 목록(모바일·스크린리더)
G.describeNode(graph, node)                                                                         // 상세 패널 문장
```

- 열: 요청 · 직원 답변 → 신호 → 노출 정보 → 가능한 피해 → 조치 → 담당.
- 확실성은 색만으로 구분하지 않습니다: 확인(채움 + “확인됨”) · 의심(점선 + “의심”) · 가능성(점 + “가능성”) · 관찰(실선).
- 키보드: 노드마다 `role="button"`(roving tabindex). ←/→ 열 이동, ↑/↓ 같은 열, Home/End, Enter/Space 선택.
- 접근성 구조: `<svg role="group">`(title·desc) 안에 노드 버튼, 연결선 층은 `role="img"` + 요약 라벨. `role="img"`는 포커스 가능한 자식을 가질 수 없어서 계약의 표현을 이렇게 바꿨습니다(변경 기록 참고).

## 5. UI(`ui.js`) 요약

- `h(tag, attrs, ...children)` / `s(…)`(SVG): 문자열 자식은 항상 텍스트 노드. `innerHTML`, 문자열 `style`, 문자열 `on*` 속성은 throw(CSP·XSS 방지). `href`/`src`는 `safeUrl`로 http(s)·상대경로만.
- 배지: `levelBadge(level)`, `statusBadge(status)`, `taskBadge(status)`, `certaintyBadge(c)`, `trainingBadge()`.
- `pipeline(incident)` 처리 단계(보고됨 → 보안 담당자 확인함 → 조치 안내됨 → 직원 조치 보고 → 검증 완료), `timeline(events, { nameOf })`.
- 피드백: `toast(msg, { tone })`(동시에 최대 2개, aria-live), `announce(text)`, `openDialog({ title, body, actions:[{ label, variant:'primary'|'secondary'|'danger', onClick, value }] }) → { el, body, close }`, `openDrawer(…)`, `confirmDialog(…) → Promise<boolean>`.
- 선택: `chipGroup`(다중, aria-pressed), `segmented` / `choiceList`(라디오, 화살표 키). `choiceList` 옵션은 `{ value, title | label, desc, icon }`.
- 상태: `emptyState`, `errorState({ onRetry })`, `offlineState`, `skeleton`, `banner('mock' | 'training' | 'offline' | 'not_ready')`, `connIndicator() → { el, update(status) }`, `saveState() → { el, set('saving'|'saved'|'pending'|'failed', { onRetry }) }`.
- 브랜드: `brandMark({ href, label, sub })` — 인라인 심볼 + 글자 워드마크(테마 색을 따름).
- 기타: `fmtTime`, `fmtDateTime`, `fmtRelative`, `fmtDuration`, `copyText`, `haptic`, `speak`/`stopSpeaking`/`canSpeak`, `setTheme('light'|'dark'|null)`, `icon(name, { label, size })`.

터치 대상은 44px 이상, 본문 대비 4.5:1 이상을 목표로 만들었고 `tests/e2e/shared_ui_mock.js`에서 axe(wcag2a/aa/21aa/22aa)로 점검합니다. 이것은 자동 점검 결과일 뿐 WCAG 전체 준수 주장이 아닙니다(규칙 0.8).

## 6. 브랜드 자산(`brand/`)

| 파일 | 용도 |
|---|---|
| `symbol.svg` / `symbol-inverse.svg` | 심볼(막대 + 점). 밝은 배경 / 어두운 배경용(색 고정) |
| `wordmark.svg` / `wordmark-inverse.svg` | 심볼 + BEFORE(Pretendard 800 윤곽선, 자간 0.04em) |
| `favicon.svg` | 파비콘(다크 모드 대응 포함) |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` | PWA·홈 화면 아이콘 |

어두운 배경에서 `<img>`로 쓸 때는 `<picture><source media="(prefers-color-scheme: dark)" srcset="…-inverse.svg"><img …></picture>`를 쓰거나 `ui.brandMark()`를 쓰세요.

## 7. Mock(백업 시연)

- 켜기: `?backend=mock` 또는 `setBackendMode('mock')`.
- 탭마다 다른 사용자: `?as=admin`, `?as=minji` → 이름에서 정해지는 고정 uid. 같은 브라우저의 탭끼리 BroadcastChannel로 실시간 전달.
- 오프라인 흉내: 브라우저가 오프라인이면 쓰기는 `network` 오류, 보고는 전송 대기함으로. `?mocknet=off`면 `navigator.onLine`을 무시.
- 서버(before_v3.sql)의 권한·전이·한도·version·마스킹 규칙을 그대로 흉내 내지만, 실제 서버 검증을 대신하지 않습니다.

## 8. 테스트

```bash
node --test tests/unit/                                   # 단위 테스트(엔진·전이·Mock·데이터·관계망). SQL 드리프트 검사 포함
NODE_PATH=$(npm root -g) node tests/e2e/shared_ui_mock.js # 브라우저 점검(Playwright + axe, 자체 정적 서버 + CSP 헤더)
```

브라우저 점검 화면은 `tests/e2e/shared_ui/index.html`(컴포넌트 갤러리)입니다. 스크린샷은 `reports/screens/shared-gallery-*.png`.
실제 Supabase 서버를 상대로 한 테스트는 여기 포함되어 있지 않습니다.
