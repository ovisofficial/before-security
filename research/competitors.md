# BEFORE 경쟁·시장 지형 — 기술 통제와 사람의 판단·대응 사이

- 작성일: 2026-12-14 · 범위: 실제 제품의 **공식 자료에 적힌 내용만** 정리(2023~2026년 자료 우선, 모든 항목에 기준 연도 또는 확인일 표기)
- 기준 문서: `ARCHITECTURE.md` §0(절대 규칙), §5(엔진 PREVENT·UNDERSTAND·RESPOND), §7(화면, RECOVER 사건 화면). 이 문서는 ARCHITECTURE.md를 고치지 않습니다.
- 함께 볼 자료: `research/before_evidence.md`(문제 근거), `research/sources.json`(대응 과제에 쓰는 공공 서비스 출처). 이 문서에서 다시 확인한 항목은 §8 표에 표시했습니다.

### 표기 규칙
- **FACT** = 출처가 있는 사실 · **ANALYSIS** = 사실에서 끌어낸 우리 추론 · **HYPOTHESIS** = BEFORE의 효과에 대한 주장(이 문서의 HYPOTHESIS는 **모두 검증하지 않았음**)
- 검증 태그
  - **[공식]** 제조사·기관의 공식 문서, 보도자료, 공식 뉴스룸 문구를 검색 결과의 원문 발췌로 확인
  - **[공식·등록정보]** 제조사가 앱 마켓·마켓플레이스에 올린 소개 문구
  - **[보도]** 공식 발표를 인용한 언론 보도(매체 이름 표기). **[단일]** 은 한 매체만 확인
  - **(확인 필요)** 공식 자료로 확인하지 못했거나 자료끼리 엇갈림 → §8의 'verified' 집합에서 뺌
- **"공개 자료에서 확인하지 못함"** 은 "그 기능이 없다"는 뜻이 아닙니다. 경쟁 제품에 기능이 없다고 쓰는 것은 그 제품 문서가 범위를 분명히 한정한 경우에만 합니다.

### 검증 방법의 한계 (중요)
- 이 환경에서는 원문 페이지 직접 열기(WebFetch)가 막혀 있었습니다. `learn.microsoft.com`, `kidc.eprivacy.go.kr` 접속이 "세션 네트워크 허용 목록 밖"으로 실패해 다른 사이트 시도도 중단했습니다. 직접 열어 대조하려면 이 호스트들을 세션 네트워크 설정에서 허용해야 합니다.
- 그래서 모든 항목은 **검색 엔진이 돌려준 공식 페이지 원문 발췌**와 여러 자료 교차 확인으로 검증했습니다. 발표·심사 자료에 넣기 전에 각 URL을 한 번 열어 문구를 대조하세요.
- 제품 기능과 이름은 자주 바뀝니다(예: Proofpoint PhishAlarm → "ZenGuide Report Suspicious", T전화 → 에이닷 전화). 아래 내용은 확인일(2026-12-14) 기준입니다.

### BEFORE의 네 단계 (이 문서에서 쓰는 뜻, ARCHITECTURE.md 기준)
| 단계 | BEFORE 설계(ARCHITECTURE.md) | 이 문서에서 경쟁 제품을 분류하는 기준 |
|---|---|---|
| **PREVENT** | 요청(로그인 승인, 인증번호 요구, 앱 권한, 동의, 메시지)을 받은 순간 "의도"를 묻고 핵심 의미 1문장·판단 질문 1개·권장 행동 1개를 보여 줌(§5.1). 차단하지 않고 판단을 돕는 방식 | 요청 순간에 사람의 판단을 돕거나, 잘못된 승인·설치를 기술적으로 막는 기능 |
| **UNDERSTAND** | 요청→의도→신호→노출 정보→잠재 피해→조치→담당자→검증 관계망(§5.2) | 무엇이 노출됐는지, 어떤 피해가 가능한지 파악하게 해 주는 기능(개인용 조회, 관리자용 경보 상세) |
| **RESPOND** | 노출 정보 **유형**에 따라 달라지는 대응 과제 목록, 직원 → 보안 담당자 보고, 담당자가 계획을 직원에게 보냄(§5.3, §7) | 신고·전달·격리·세션 종료·차단 신청 등 대응 행동 |
| **RECOVER** | 사건 화면: 상태 파이프라인, 담당자 확인 여부, 과제 "했어요" 체크와 담당자 검증 구분, 타임라인, 종결(§7.1-5, §7.2-4) | 조치 이행을 추적·검증·종결하거나 계정 상태를 되돌리는 기능 |

> BEFORE 쪽 내용은 **설계 문서 기준**입니다. 구현·검증 상태는 이 조사 범위가 아니며, 화면·발표에서는 §0-1에 따라 "계획/구현/검증"을 따로 표기해야 합니다.

---

## 0. 한눈에 보기

| # | 제품·서비스 | 제공 주체 | 주 사용자 | 공식 자료로 확인한 핵심 기능 | 주로 다루는 BEFORE 단계 | 태그 · 기준 시점 |
|---|---|---|---|---|---|---|
| 1 | Microsoft Authenticator / Entra ID | Microsoft | 기업 직원·관리자 | 숫자 일치(2023.5.8부터 모든 푸시), 앱 이름·위치 표시, "의심 활동 보고" → 사용자 위험 '높음' | PREVENT · RESPOND (+UNDERSTAND·RECOVER 조건부) | [공식] 2023~2025 |
| 2 | Okta Verify · FastPass | Okta | 기업 직원·관리자 | 숫자 챌린지, 피싱 저항 FastPass, 보안 알림 메일의 "의심 활동 보고", "This wasn't me" 탐지 | PREVENT · RESPOND | [공식] 확인일 2026-12 |
| 3 | Cisco Duo (Verified Duo Push) | Cisco | 기업 직원·관리자 | 로그인 화면의 3~6자리 코드를 앱에 입력해야 승인 | PREVENT | [공식] 확인일 2026-12 |
| 4 | KnowBe4 PAB · PhishER | KnowBe4 | 직원(신고) · 보안팀(분류) | 메일·Teams 메시지 원클릭 신고, 신고 메시지 우선순위·격리·훈련 전환 | RESPOND · UNDERSTAND | [공식] Teams PAB 2026.3 |
| 5 | Proofpoint PhishAlarm(현 ZenGuide Report Suspicious) · CLEAR | Proofpoint | 직원 · 보안팀 | 원클릭 신고, 신고 메일 분석, 자동 격리와 사용자 피드백 | RESPOND · UNDERSTAND | [공식] CLEAR 2018, 명칭 2026 등록정보 |
| 6 | Cofense Reporter · Triage | Cofense | 직원 · 보안팀 | 원클릭 신고(대응팀용 정보 표준화), 직원 신고 수집·우선순위 | RESPOND · UNDERSTAND | [공식] 게시 시점 불명 → 일부 확인 필요 |
| 7 | Microsoft Defender for Office 365 사용자 신고 설정 | Microsoft | 직원 · 보안팀 | Outlook 내장 신고, 신고 사서함/Microsoft 전송, Plan 2 자동 조사·신고자 피드백 | RESPOND · UNDERSTAND | [공식] 확인일 2026-12 |
| 8 | Google Workspace 보안 알림 | Google | 관리자 · 사용자 | 알림 센터 "사용자 신고 피싱" 경보, 조사 도구, 계정 보안 알림("아니요, 계정 보호") | UNDERSTAND · RESPOND (+PREVENT) | [공식] 확인일 2026-12 |
| 9 | 털린 내 정보 찾기 | 개인정보보호위원회·KISA | 개인 | 아이디·이메일·비밀번호 유출 여부 조회(2026.1.29 개편) | UNDERSTAND | [공식] 2026.1 |
| 10 | 시티즌코난 (iPhone: 피싱아이즈) | 운영 주체 보도 엇갈림 | 개인 | 악성 앱·원격제어 앱 검사(Android) | PREVENT · UNDERSTAND | [보도] 2025 · 운영 주체 확인 필요 |
| 11 | 후후 | (주)브이피 | 개인 | 스팸 번호 표시, 메시지 속 URL 위험 경고, 악성 앱 탐지 알림 | PREVENT | [공식·등록정보]+[보도] 2025 |
| 12 | 에이닷 전화(구 T전화) | SK텔레콤 | 개인 | 통화 중 AI 보이스피싱 탐지, 보호자 알림 '가족 케어' | PREVENT (+RESPOND 보호자 알림) | [공식] 2024.10~2026.4 |
| 13 | 금융권 안심차단 3종 | 금융위원회·금융감독원 등 | 개인 | 여신거래·비대면 계좌개설·오픈뱅킹을 미리 차단 | PREVENT · RESPOND | [공식] 2024.8~2025.11 |
| 14 | 엠세이퍼(Msafer) | 한국정보통신진흥협회(KAIT) | 개인 | 내 명의 통신 가입 조회, 신규 가입 제한(2026.11.20부터 신규 개통 시 기본 제공) | UNDERSTAND · PREVENT | [공식] 2026.11 |
| 15 | 사이버 위기대응 모의훈련 | 과기정통부·KISA | 기업 | 임직원 해킹메일 훈련 등 4개 분야, 결과 보고서 | PREVENT(훈련) | [보도] 2026 |
| 16 | 국내 악성메일 모의훈련 업체 | 이글루코퍼레이션, 지란지교시큐리티, 파수 등 | 기업 | 훈련 메일 발송·결과 분석, 일부는 신고 단계·교육 포함 | PREVENT(훈련) · RESPOND(신고 연습) | [공식]/[보도] 2024~2026 |

---

## 1. 기업용 인증(IdP·MFA) — "승인 버튼 앞의 순간"

### 1.1 Microsoft Authenticator / Microsoft Entra ID
**FACT**
- **숫자 일치(number matching)** — Microsoft 문서: "2023년 5월 8일부터 모든 Authenticator 푸시 알림에 숫자 일치가 적용"되며, 사용자는 끌 수 없습니다. Apple Watch·Android 웨어러블 푸시에서는 숫자 일치를 지원하지 않는다고 적혀 있습니다. [공식] (2023)
  - https://learn.microsoft.com/en-us/entra/identity/authentication/how-to-mfa-number-match
- **추가 맥락(additional context)** — 푸시 알림에 승인을 요청한 **앱 이름**과 로그인 IP 기준 **위치**를 보여 줍니다. 두 항목은 따로 켜고 끌 수 있고, 숫자 일치와 함께 쓸 수 있습니다. [공식] (확인일 2026-12)
  - https://learn.microsoft.com/en-us/entra/identity/authentication/how-to-mfa-additional-context
- **의심 활동 보고(Report suspicious activity)** — 모르는 MFA 요청을 받은 사용자가 Authenticator나 전화로 신고할 수 있습니다. 신고한 사용자는 **사용자 위험 '높음'** 으로 설정되고, 관리자는 위험 기반 정책으로 접근을 제한하거나 SSPR(셀프 비밀번호 재설정)로 사용자가 스스로 해결하게 할 수 있습니다. 이 기능은 기존 '차단/차단 해제', '사기 경고', '알림' 기능을 대체했고, 기존 기능은 **2025.3.1에 제거**됐습니다. 비밀번호 없는 인증을 쓰는 사용자는 '높음'으로 표시되지 않는다는 설명도 있습니다. [공식] (2025)
  - https://learn.microsoft.com/en-us/entra/identity/authentication/howto-mfa-mfasettings
- 신고는 Identity Protection의 위험 탐지 유형 `userReportedSuspiciousActivity`(오프라인 계산, Premium)로 기록되고, Microsoft Graph `identityProtection/riskDetections` API로 조회할 수 있습니다. 이 API는 Microsoft Entra ID **P1 또는 P2 라이선스**가 필요하다고 적혀 있습니다. [공식] (확인일 2026-12)
  - https://learn.microsoft.com/entra/id-protection/concept-identity-protection-risks
  - https://learn.microsoft.com/en-us/graph/api/resources/riskdetection , https://learn.microsoft.com/en-us/graph/api/resources/identityprotection-overview

**BEFORE 단계**: PREVENT ●(숫자 일치·맥락 표시) · RESPOND ●(의심 활동 보고) · UNDERSTAND ◐(관리자용 위험 탐지 보고서·로그인 로그) · RECOVER ◐(관리자가 SSPR을 허용한 경우의 위험 해소)

### 1.2 Okta Verify · Okta FastPass
**FACT**
- **숫자 챌린지(number challenge)** — 로그인 화면에 나온 숫자를 Okta Verify에서 고르게 합니다. 관리자는 모든 푸시에 적용하거나 **위험도가 높은 로그인에만** 적용할 수 있습니다. Okta 문서는 숫자 일치가 패스키(FIDO2 WebAuthn)나 Okta FastPass 같은 **피싱 저항 인증만큼 강하지 않다**고 밝히고, LDAPi·RADIUS 연동에서는 지원하지 않는다고 적었습니다. [공식] (확인일 2026-12)
  - https://help.okta.com/oie/en-us/content/topics/identity-engine/authenticators/configure-okta-verify-options.htm
- **Okta FastPass** — 피싱 저항·비밀번호 없는 인증기. 인증 요청이 악성 사이트에서 오지 않았는지 확인하고, 공개키 암호를 씁니다. 관리자는 기기 보증(device assurance) 정책으로 OS 버전·화면 잠금 같은 기기 속성에 따라 접근을 정할 수 있습니다. [공식] (확인일 2026-12)
  - https://help.okta.com/oie/en-us/Content/topics/identity-engine/devices/fp/fp-main.htm
- **의심 활동 보고(Suspicious Activity Reporting)** — 사용자가 보안 알림 메일(새 로그인 알림, 인증기 등록, 인증기 재설정, 비밀번호 변경)의 "Report Suspicious Activity" 버튼이나 최종 사용자 대시보드의 최근 활동에서 신고합니다. 메일 링크는 7일간 유효하고, 신고는 System Log 이벤트 `user.account.report_suspicious_activity_by_enduser`로 남습니다. [공식] (확인일 2026-12)
  - https://help.okta.com/oie/en-us/Content/Topics/Security/suspicious-activity-reporting.htm
- **"This wasn't me" 탐지**(Identity Threat Protection) — Okta는 이를 계정이 공격받고 있다는 **높은 신뢰도의 신호**로 보고, 정책에 따른 Universal Logout(세션 종료)과 해당 IP 차단 등을 대응으로 제시합니다. [공식] (확인일 2026-12)
  - https://help.okta.com/oie/en-us/content/topics/itp/detections-this-wasnt-me.htm

**BEFORE 단계**: PREVENT ●(숫자 챌린지·FastPass) · RESPOND ●(의심 활동 보고, 세션 종료) · UNDERSTAND ◐(System Log, 관리자 화면) · RECOVER —(공개 자료에서 확인하지 못함)

### 1.3 Cisco Duo — Verified Duo Push
**FACT**
- **Verified Duo Push** — 로그인 화면에 표시된 숫자 코드를 Duo Mobile에 입력해야 푸시가 승인됩니다. 관리자는 인증 방법 정책에서 "Require a Verified Duo Push"를 켜고 코드 길이를 **3~6자리**로 정합니다. 전통적 Duo Prompt에서는 지원하지 않고 Universal Prompt가 필요하다고 안내합니다. [공식] (확인일 2026-12)
  - https://duo.com/docs/authentication-methods-security-guide , https://guide.duo.com/universal-prompt
- Duo 블로그는 이 기능을 푸시 폭탄(push-bombing) 공격을 막기 위한 것으로 설명합니다. [공식] (게시일 확인 필요)
  - https://duo.com/blog/verified-duo-push-makes-mfa-more-secure
- 위험 기반 인증 문서에는 "Verified Duo Push Code Length" 설정(기본 6자리)이 있습니다. [공식] — https://duo.com/docs/risk-based-auth

**확인 필요**
- 푸시를 거부한 뒤 "사기로 보이는 요청"으로 **신고**하는 흐름과, 신고 시 푸시를 일정 시간 멈추는 기능은 여러 대학 IT 안내서(Manitoba, Purdue, Cornell 등)에만 나왔고 **Duo 공식 문서로는 이번 조사에서 확인하지 못했습니다.** verified 집합에서 뺐습니다.

**BEFORE 단계**: PREVENT ● · RESPOND (확인 필요) · UNDERSTAND·RECOVER —(공개 자료에서 확인하지 못함)

### ANALYSIS (1장)
- 세 회사 모두 MFA 피로 공격에 대해 **"사용자가 실제로 로그인 화면 앞에 있는가"를 기술로 확인**하는 방향(숫자 일치·코드 입력·피싱 저항 인증)으로 갔습니다. 이것은 BEFORE가 묻는 "이 요청을 직접 시작했나요?"보다 **강한 통제**입니다. BEFORE는 이를 대체할 수 없고, 대체하려 해서도 안 됩니다.
- Microsoft와 Okta는 "모르는 요청 신고"까지 제공하지만, 신고의 결과는 **관리자 쪽 위험 신호**(위험 '높음', System Log 이벤트, 세션 종료)입니다. 신고한 직원에게 "그전에 이 비밀번호를 어디에 입력했는지, 무엇을 더 해야 하는지"를 묻고 안내하는 단계는 **공개 자료에서 확인하지 못했습니다.** 바로 이 지점이 BEFORE가 이어 붙을 수 있는 자리입니다.
- 이 인증 제품들은 **회사 계정 로그인**이라는 채널을 다룹니다. 직원이 받은 "인증번호 알려 달라는 전화", "앱 권한 요청", "회원가입 전체 동의" 같은 요청은 이 문서들이 설명하는 범위 밖입니다(범위 한정은 문서 설명 기준).

---

## 2. 직원 신고 → 보안팀 분류 — "신고 버튼과 그 뒤"

### 2.1 KnowBe4 — Phish Alert Button(PAB) · PhishER
**FACT**
- **PAB**: 직원이 의심 메일과 **Microsoft Teams 메시지**를 한 번의 클릭으로 보안팀에 신고하는 도구. Outlook(데스크톱·웹·모바일)과 Gmail(Chrome 확장·Google Workspace 부가기능)을 지원합니다. [공식] (확인일 2026-12)
  - https://www.knowbe4.com/free-cybersecurity-tools/phish-alert-button
- **Teams용 PAB 출시**: 2026.3 발표. [공식] (2026)
  - https://www.knowbe4.com/press/knowbe4-expands-critical-security-defenses-with-phish-alert-button-for-microsoft-teams
- **PhishER(PhishER Plus)**: 직원이 신고한 메시지를 관리하는 플랫폼. 우선순위(Unknown~Critical), 머신러닝 분류 PhishML(Clean/Threat/Spam), 비슷한 신고를 묶는 Emergency Rooms, 조직 전체 메일함에서 같은 메시지를 찾아 격리하는 **PhishRIP**, 실제 신고된 공격을 안전한 **모의 피싱 훈련으로 바꾸는 PhishFlip**을 설명합니다. [공식] (확인일 2026-12)
  - https://www.knowbe4.com/products/phisher , https://support.knowbe4.com/hc/en-us/articles/360010802673

**BEFORE 단계**: RESPOND ●(신고·격리) · UNDERSTAND ●(보안팀용 분류) · PREVENT ◐(훈련 전환을 통한 간접 예방) · RECOVER —(공개 자료에서 확인하지 못함)

### 2.2 Proofpoint — PhishAlarm(현 "ZenGuide Report Suspicious") · CLEAR
**FACT**
- **PhishAlarm**: 메일 클라이언트 부가기능. 직원이 의심 메일을 버튼 한 번으로 보안·사고대응팀에 알리고, 신고하면 팝업으로 감사 메시지를 보여 줍니다. **PhishAlarm Analyzer**는 Proofpoint 위협 인텔리전스와 URL·첨부파일 샌드박스로 신고 메일을 분석합니다. [공식] (확인일 2026-12)
  - https://www.proofpoint.com/uk/products/security-awareness-training/phishalarm-email-reporting
- **이름 변경**: Google Workspace Marketplace 등록정보는 이 도구를 "Proofpoint ZenGuide Report Suspicious (formerly PhishAlarm)"로 소개하고 라이선스가 필요하다고 적었습니다. [공식·등록정보] (2026)
  - https://workspace.google.com/marketplace/app/report_suspicious/939483390031
- **CLEAR**(Closed-Loop Email Analysis and Response): PhishAlarm + PhishAlarm Analyzer + Threat Response Auto-Pull(TRAP)을 묶어, 직원이 신고한 악성 메일을 격리하고 **사용자에게 맞춤 피드백**을 주는 자동화 흐름. 2018년 발표. [공식] (2018 발표, 현재 구성은 확인 필요)
  - https://www.proofpoint.com/clear
  - https://www.proofpoint.com/us/newsroom/press-releases/proofpoint-launches-closed-loop-email-analysis-and-response-solution

**BEFORE 단계**: RESPOND ● · UNDERSTAND ●(분석) · RECOVER ◐(신고자 피드백으로 고리를 닫음) · PREVENT —(공개 자료에서 확인하지 못함; 별도 보안 인식 교육 제품은 있음)

### 2.3 Cofense — Reporter · Triage
**FACT**
- **Cofense Reporter**: 메일 도구 모음 버튼으로 의심 메일을 한 번에 신고하고, **사고대응팀에 가는 정보를 표준화**한다고 설명합니다. 신고하는 사용자 수를 추적한다는 설명도 있습니다. [공식] (Cofense 사이트 게시물, 게시 시점 불명)
  - https://cofense.com/?p=634
- **Cofense Triage**: 직원이 신고한 위협의 수집과 우선순위 지정을 운영 체계로 만드는 플랫폼으로 소개됩니다. [공식] (2020 솔루션 브리프 등, 최신 공식 제품 페이지는 확인 필요)
  - https://cofense.com/wp-content/uploads/2020/04/Cofense-SolutionBrief_IntelligentClustering.pdf

**확인 필요**: 현재 공식 제품 페이지(cofense.com/product-services/…)의 문구와 최신 구성(2025.12 'Triage 1.30' 발표 보도 등)은 원문을 열지 못해 확인하지 못했습니다.

**BEFORE 단계**: RESPOND ● · UNDERSTAND ◐ · PREVENT·RECOVER —(공개 자료에서 확인하지 못함)

### 2.4 Microsoft Defender for Office 365 — 사용자 신고 설정
**FACT**
- Outlook의 Microsoft 기본 신고 기능을 Defender 포털 "User reported settings"에서 관리합니다. 신고 메시지를 **조직의 신고 사서함, Microsoft, 또는 둘 다**로 보낼 수 있습니다. 관리자는 제출(Submissions) 페이지에서 신고를 검토하고 판정을 내려 사용자에게 알릴 수 있습니다. [공식] (확인일 2026-12)
  - https://learn.microsoft.com/en-us/defender-office-365/submissions-user-reported-messages-custom-mailbox
  - https://learn.microsoft.com/en-us/defender-office-365/submissions-admin-review-user-reported-messages
- **Defender for Office 365 Plan 2**에서는 사용자가 피싱으로 신고하면 자동 조사(AIR)가 만들어지고, AIR 판정에 따라 신고자에게 자동 피드백 메일을 보내도록 설정할 수 있습니다. [공식] (확인일 2026-12)
  - https://learn.microsoft.com/defender-office-365/air-user-automatic-feedback-response

**BEFORE 단계**: RESPOND ● · UNDERSTAND ◐(Plan 2 자동 조사) · RECOVER ◐(판정 피드백) · PREVENT —

### 2.5 Google Workspace 보안 알림
**FACT (관리자)**
- 알림 센터의 **"사용자 신고 피싱(User reported phishing)"** 경보: Google은 사용자 신고 피싱이 급증하면 조직이 피싱 공격을 받고 있을 수 있다고 설명합니다. 경보에는 날짜·시간, 총 신고 수, 수신자 목록이 나오고, 조사 도구로 비슷한 메시지를 찾아 재분류·삭제하라고 권합니다. Gmail 경보 알림은 규칙이 작동한 뒤 **최대 4시간** 늦게 올 수 있다고 적혀 있습니다. [공식] (확인일 2026-12)
  - https://support.google.com/a/answer/9104586 , https://knowledge.workspace.google.com/admin/security/view-alert-details
- 경보에서 바로 조치하는 "권장 조치" 기능은 지원 에디션이 정해져 있습니다(Enterprise Plus, Education Standard·Plus 등으로 표기). [공식] — https://support.google.com/a/answer/11123535
- Alert Center API에도 "User reported phishing" 경보 유형이 있습니다(`MailPhishing` 데이터). [공식] — https://developers.google.com/admin-sdk/alertcenter/reference/alert-types

**FACT (사용자)**
- Google 계정 보안 알림: 기기·시간·위치를 확인하고, 내 활동이 아니면 **"아니요, 계정 보호"** 를 고르라고 안내합니다. 보안 활동 페이지에서 최근 **28일** 활동을 볼 수 있고, 알림과 맞는 활동이 페이지에 없으면 **알림 자체가 가짜일 수 있으니 아무것도 누르지 말라**고 안내합니다. [공식] (확인일 2026-12)
  - https://support.google.com/accounts/answer/2590353 , https://support.google.com/accounts/answer/6076895

**BEFORE 단계**: UNDERSTAND ●(경보 상세·활동 내역) · RESPOND ●(조사 도구, 계정 보호) · PREVENT ◐(사용자 알림 확인 안내) · RECOVER ◐(계정 보호 흐름)

### ANALYSIS (2장)
- "직원이 신고 → 보안팀이 분류·격리 → (일부는) 신고자에게 피드백"이라는 고리는 이미 여러 제품이 제공합니다. BEFORE가 **신고 버튼 자체로 경쟁할 이유는 없습니다.** 오히려 회사에 이미 깔린 버튼과 겹치면 직원이 "어느 버튼을 눌러야 하나"라는 결정을 하나 더 떠안게 됩니다(판단 피로를 줄이려는 BEFORE의 취지와 반대).
- KnowBe4 PAB는 문서상 **메일과 Teams 메시지**, Google 경보는 **Gmail 신고**, Proofpoint·Cofense는 **메일 신고**를 다룹니다. 즉 이 제품군은 **회사 메일·메신저 채널**이 중심입니다. 전화·문자·개인 앱 권한처럼 회사 메일 밖에서 온 요청을 같은 흐름에 넣는 기능은 공개 자료에서 확인하지 못했습니다.
- 신고 이후 "직원이 **이미 무엇을 입력하거나 알려 줬는지**(노출 정보 유형)"를 구조화해 받고, 그 유형에 따라 **직원이 직접 해야 할 개인 조치**(비밀번호 변경, 안심차단, 명의도용 방지 등)를 과제로 보내 이행을 확인하는 흐름은 공개 자료에서 확인하지 못했습니다. 이것이 BEFORE의 RESPOND·RECOVER가 차별화를 시도할 지점입니다(효과는 HYPOTHESIS).

---

## 3. 국내 개인용 서비스 — 직원이 "회사 밖에서" 쓰는 방어 수단

> 이 서비스들은 BEFORE의 경쟁자라기보다 **BEFORE가 대응 과제에서 연결해야 할 목적지**입니다(`sources.json`에 이미 일부 등록). 기업 보안팀이 직접 대신 해 줄 수 없는, 직원 본인 명의의 조치가 대부분입니다.

### 3.1 털린 내 정보 찾기 — UNDERSTAND
**FACT**
- 개인정보보호위원회·KISA가 운영하는 무료 서비스로, 내 계정 정보가 다크웹 등에서 불법 유통되는지 조회합니다. **2026.1.29 확대 개편**으로 이메일 주소 조회가 추가되고, 아이디·이메일·비밀번호 교차 조회가 도입됐으며, 하루 이용 횟수가 1회에서 3회로 늘었습니다. 이용 시 이메일 인증을 거칩니다. 개편 배경으로 크리덴셜 스터핑 공격 증가를 들었습니다. [공식] (2026)
  - https://kidc.eprivacy.go.kr/ (직접 열기 실패, 확인 필요)
  - https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221 · 보도: 바이라인네트워크 https://byline.network/2026/01/30-497/
- 개인정보위는 입력한 계정 정보를 암호화해 비교하고 원문 그대로 저장하지 않는다고 안내합니다. [보도] (바이라인네트워크, 2026.1)

**BEFORE 단계**: UNDERSTAND ● · RESPOND ◐(유출 확인 시 비밀번호 변경·2단계 인증 권고는 안내 수준)
- ANALYSIS: 비밀번호를 입력하는 서비스이므로 BEFORE는 **링크 안내만** 하고 값을 받지 않아야 합니다(§0-2). `sources.json`의 caveat과 같습니다.

### 3.2 시티즌코난 (iPhone용 자매 앱: 피싱아이즈) — PREVENT · UNDERSTAND
**FACT**
- Android 휴대폰에 설치된 **악성 앱·원격제어 앱을 검사**하는 앱. 앱 마켓에서 '시티즌코난'을 내려받아 첫 화면의 '검사하기'를 누르는 방식으로 소개됩니다. [보도·복수] (머니투데이 2025.2, KB국민은행 콘텐츠)
  - https://www.mt.co.kr/society/2025/02/23/2025022109073027378 , https://kbthink.com/fraud/malicious-app-protection.html
- 보이스피싱 조직이 '시티즌코난'을 **사칭한 악성 앱**을 만들어 유포한 사실이 드러났다는 보도(2024.11 사례). [보도·복수] (머니투데이 2025.2, YTN 2025.2)
  - https://www.ytn.co.kr/_ln/0103_202502240519035466

**확인 필요**
- **운영 주체**: 머니투데이(2025.2)는 "경찰청이 직접 운영하는" 앱으로 썼지만, 프레시안(2026.10)은 개발 경위(국비 과제 결과물 여부)를 두고 개발사 해명과 보고서 내용이 엇갈린다고 보도했고, 개발사 대표 인터뷰(ditoday.com)는 경찰대학 요청으로 이름을 바꿔 출시했다고 전합니다. 경찰청 공식 보도자료는 이번 조사에서 찾지 못했습니다. → 화면·발표에서 "경찰청 앱"이라고 쓰지 말고 앱 이름만 쓰는 것을 권합니다.
  - https://www.pressian.com/pages/articles/2026101617111694963 , https://ditoday.com/?p=81402

**BEFORE 단계**: PREVENT ●(설치된 위험 앱 검사) · UNDERSTAND ●(검사 결과) — 단, 태그는 [보도]

### 3.3 후후 — PREVENT
**FACT**
- 앱스토어 소개: 스팸 차단과 메시지 필터링, "후후DB"를 통한 URL·상호 정보 확인. 개발사는 (주)브이피. [공식·등록정보] (확인일 2026-12)
  - https://apps.apple.com/kr/app/id1033450260
- 2025.3 보도: SNS(카카오톡)로 받은 메시지 속 **URL 위험 여부를 분석해 경고**하고 전화번호의 사기 신고 이력을 확인하는 기능 추가. [보도·단일] (데일리안, 회사 발표 인용) — https://www.dailian.co.kr/news/view/1473689
- 2025.7 보도: 민생쿠폰 사칭 사기에 맞춰 **악성 앱 탐지 알림** 기능 도입, 악성 앱 확인 시 삭제 기능. [보도·단일] (보안뉴스) — https://m.boannews.com/html/detail.html?idx=138309

**확인 필요**: 회사 공식 홈페이지와 보도자료 원문은 찾지 못했습니다. 회사명이 '후후앤컴퍼니'와 '브이피'로 섞여 나옵니다.

**BEFORE 단계**: PREVENT ●(번호·URL·앱 위험 경고)

### 3.4 에이닷 전화 (구 T전화, SK텔레콤) — PREVENT (+RESPOND)
**FACT**
- **2024.10.14** SK텔레콤이 'T전화'에 AI 기능을 더해 서비스 이름을 **'에이닷 전화'** 로 바꿨다고 발표. 스팸·피싱 탐지 기능이 포함됩니다. [공식] (2024)
  - https://news.sktelecom.com/207708
- **통화 중 AI 보이스피싱 탐지**: 통화 중 위험 징후를 실시간 분석해 팝업·알림음으로 알림(2025.12 보도). [보도·복수] (바이라인네트워크, 파이낸셜뉴스) — https://byline.network/2025/12/1-1385/
- **가족 케어**: 통화 중 보이스피싱 의심 정황을 탐지하면 등록된 보호자에게 알림을 보냄(2026.4 발표). [공식] (2026)
  - https://news.sktelecom.com/224228
- SKT는 2025년 한 해 통신 사기 시도 **약 11억 건**을 선제 차단했다고 발표(회사 자체 집계). [보도·복수] (2026.1.13, 시대·일간스포츠 등) — https://www.sidae.com/article/2026011309510245746

**BEFORE 단계**: PREVENT ● · RESPOND ◐(보호자 알림 — "혼자 판단하지 않고 다른 사람에게 알린다"는 점에서 BEFORE의 '보안팀에 알리기'와 같은 구조)
- ANALYSIS: 통신사 서비스가 **개인→가족**으로 이어 주는 것을, BEFORE는 **직원→회사 보안팀**으로 이어 주려는 것입니다. 대상 조직과 대응 내용이 다르므로 겹치지 않고 함께 쓸 수 있습니다.

### 3.5 금융권 안심차단 3종 — PREVENT · RESPOND
**FACT**
- **여신거래 안심차단**: 2024.8.23 시행(내 명의 신규 대출 등 차단). [공식] (2024) — https://www.korea.kr/news/policyNewsView.do?newsId=148932996 , https://www.fsc.go.kr/no010101/83151
- **비대면 계좌개설 안심차단**: 2025.3.12 시행. 은행·저축은행·상호금융·우체국 등 **3,613개사** 참여. 가입하면 한국신용정보원에 등록돼 신규 수시입출식 계좌 개설이 실시간 차단되고, 해제는 영업점 방문. [공식] (2025) — https://www.fsc.go.kr/no010101/84123
- **오픈뱅킹 안심차단**: 2025.11.14 시행. 여신거래·비대면 계좌개설에 이은 세 번째 안심차단으로, 오픈뱅킹을 통한 무단 조회·이체를 막기 위해 오픈뱅킹 자체를 차단. 가입 금융회사는 연 1회 가입 사실을 통지. 신청 전 본인이 쓰는 서비스를 확인하라고 안내. [공식] (2025) — https://www.fsc.go.kr/no010101/85644

**BEFORE 단계**: PREVENT ●(사전 차단) · RESPOND ◐(신분증·계좌 정보 노출 뒤 대응 수단으로 쓸 수 있음 — ANALYSIS)

### 3.6 엠세이퍼(Msafer) 명의도용방지서비스 — UNDERSTAND · PREVENT
**FACT**
- 내 명의로 가입된 통신 서비스를 조회(가입사실현황조회)하고, 신규 가입을 막는 **가입제한서비스**를 신청할 수 있습니다. [공식] — https://www.msafer.or.kr/
- 전기통신사업법 제32조의6에 따라 **2026.11.20부터** 이동통신 신규가입·번호이동·명의변경 시 가입제한서비스를 기본 제공합니다. 기존 가입자에게는 자동 적용되지 않아 별도 신청이 필요하고, 한 통신사에서 신청하면 전체 통신사에 적용됩니다. 가입제한 신청·해지는 09:00~22:00. [공식] (통신사 공지·엠세이퍼 안내, 2026) — https://www.lguplus.com/support/service/notice/2000060565

**BEFORE 단계**: UNDERSTAND ●(가입 현황 조회) · PREVENT ●(가입 제한)

### ANALYSIS (3장)
- 한국에는 개인이 쓸 수 있는 **무료 공공·통신사 방어 수단이 이미 많습니다.** 문제는 수단의 부족보다 **"지금 내 상황에서 어느 것을, 어떤 순서로 써야 하는지"** 를 알기 어렵다는 점입니다. 예: 신분증 사진을 보냈다면 엠세이퍼·안심차단이, 비밀번호를 입력했다면 털린 내 정보 찾기·비밀번호 변경이 먼저입니다.
- BEFORE의 RESPOND(§5.3)는 노출 정보 **유형**에 따라 과제를 바꾸고 출처를 `sources.js`에서만 가져오게 설계돼 있습니다. 이 공공 서비스들을 **대체하지 않고 순서대로 안내하는 길잡이**가 BEFORE의 현실적인 역할입니다.
- 이 서비스들은 **개인 대상**입니다. 공개 자료 범위에서, 회사 보안팀이 직원의 개인 조치 진행 상황을 함께 확인하는 기능은 확인하지 못했습니다(개인정보 측면에서 그래야 할 수도 있음). BEFORE도 직원의 "했어요" 자기 보고와 담당자 검증을 구분하고, 외부 조치를 대신 했다고 표시하지 않아야 합니다(§5.3).

---

## 4. 국내 보안 인식·훈련 시장

### 4.1 과기정통부·KISA 사이버 위기대응 모의훈련 (공공)
**FACT**
- 민간 기업 대상 훈련으로 ① 임직원 해킹메일 대응 ② 디도스 ③ 홈페이지 모의 침투 ④ 서버 취약점 탐지·대응 4개 분야. 참여 기업에 결과 보고서와 대응 가이드를 주고, 훈련 내용을 **정보보호 공시**의 정보보호 활동 현황에 적을 수 있다고 안내. [보도·복수] (MTN 2026.9.1, 바이라인네트워크 2026.4.6)
  - https://news.mtn.co.kr/news-detail/2026090115521166525 , https://byline.network/2026/04/6-362/
- 2026년 하반기 훈련(10월, 2주): 496개 기업, 19만 7,600명 참여. AI 에이전트 모의 침투를 시범 운영. [보도] (바이라인네트워크 2026.12.3) — https://byline.network/2026/12/3-482/
- 2026년 상반기 훈련: 임직원 25만 5,460명, 해킹메일 **열람 41.6%, 첨부파일 클릭(감염) 12.7%**. [보도·복수] (이투데이·보안뉴스, 2026.6) — https://etoday.co.kr/news/view/2597594
- 정기 훈련 참여가 어려운 중소기업용 상시 훈련 체계 '사이버 시큐리티 훈련 플랫폼'이 있다고 안내. [보도] (2026, 위 모집 보도) — 플랫폼 공식 페이지는 확인 필요

**확인 필요**: 상반기 참여 기업 수가 자료마다 다름(`before_evidence.md`는 569개, 이번 검색 요약은 "630개 신청기업"). 신청 대 실제 참여 차이일 수 있어 숫자는 쓰지 않는 것을 권합니다.

### 4.2 이글루코퍼레이션 — 악성메일 모의훈련(서비스/구축)
**FACT**: 가상 계정으로 직원에게 악성메일 형태의 훈련 메일을 보내고, 첨부 열람·링크 클릭 시 경고창을 띄운 뒤, **열람자가 감염 사실을 인지하고 신고하도록** 하는 3단계 방식. 규모별로 단기 서비스형(100인 이하), 장기 서비스형(100~500인), 구축형(500인 이상)을 제공. [공식] (확인일 2026-12)
- https://www.igloo.co.kr/service/malignity-mail/

### 4.3 지란지교시큐리티 — 머드픽스(MudFix)
**FACT**: 최신 악성메일 경향을 반영한 훈련 메일을 임직원에게 보내는 악성 이메일 모의훈련 솔루션. 대상·기간·콘텐츠 설정과 결과 분석. [공식] (확인일 2026-12) — https://jiransecurity.com/products/2/files/1982
- 2026.9 머드픽스 운영 데이터를 바탕으로 한 임직원 보안 위험도 측정 플랫폼 '머드스코프(MudScope)' 출시 보도. [보도·단일] (바이라인네트워크) — https://byline.network/2026/09/30-603/

### 4.4 파수 — 마인드셋(Mind-SAT)
**FACT**: 시나리오 기반 악성메일 모의훈련, **실제 악성메일 여부를 확인하는 신고센터**, 맞춤형 교육으로 구성된 보안 수준 강화 훈련 서비스로 소개됨. 2025.7 관리자 화면에서 교육 영상(파수 제공·직접 업로드)을 고를 수 있게 기능 강화. [보도·복수] (보안뉴스, 아시아경제) + 영문 공식 페이지 요약
- https://m.boannews.com/html/detail.html?idx=110394 , https://www.asiae.co.kr/en/article/2025071610102135969 , https://en.fasoo.com/?p=67352

### 4.5 기타
- 시큐와우 '와우엠티스(WMTS)' 악성메일 훈련 솔루션(2026 PIS FAIR 공개) — [보도·단일] (보안뉴스) → **확인 필요**. https://m.boannews.com/html/detail.html?idx=144007

### 4.6 제도적 수요 근거
- **ISMS-P 인증기준 2.2.4(인식제고 및 교육훈련)**: 임직원과 관련 외부자를 대상으로 **연간 인식제고 활동 및 교육훈련 계획을 수립·운영하고, 결과의 효과성을 평가해 다음 계획에 반영**하도록 요구. [공식] (KISA ISMS-P 인증제도 안내서, 공공데이터포털 게재본 발췌; 원문 대조 권장) — https://www.data.go.kr/data/15159539/fileData.do
- **개인정보 보호법 제28조 제2항**: 개인정보처리자가 개인정보취급자에게 정기적으로 필요한 교육을 실시하도록 규정. → **확인 필요**(이번에는 2차 자료로만 확인, 국가법령정보센터 원문 대조 필요). https://www.law.go.kr/법령/개인정보보호법
- **교육을 하는 기업은 소수**: 「2025 정보보호 실태조사」(10인 이상 사업체 5,500곳)에서 정보보호를 중요하게 여기는 기업 80.6%, 정책·규정 보유 52.6%, **교육 실시 32.7%**, 가장 큰 애로는 예산 확보(49.1%). [단일] (바이라인네트워크 2026.3, 과기정통부 발표 인용) — https://byline.network/2026/03/27-592/
- **신고하는 사람은 소수**: Verizon 2024 DBIR 모의 피싱 데이터(2023년)에서 신고한 사용자 20%, **클릭한 사용자 중 신고 11%**. 열람 후 클릭까지 중간값 21초. [공식] (2024판; 실제 공격이 아닌 모의훈련 데이터) — https://www.verizon.com/business/resources/reports/dbir/2024/summary-of-findings/

### ANALYSIS (4장)
- 국내 훈련 시장은 **"훈련 메일 발송 → 열람·클릭률 측정 → 교육"** 이 중심이고, 일부(이글루, 파수)는 **신고 단계**까지 훈련에 넣습니다. 훈련은 "속았는가"를 재지만, 실제 사건에서 **"속은 뒤 무엇을, 누구와, 어떤 순서로 하는가"** 를 연습시키는 구성은 공개 자료에서 확인하지 못했습니다.
- ISMS-P 2.2.4가 **효과성 평가**를 요구하므로, 기업은 훈련 결과(열람률·클릭률) 외에 "신고까지 걸린 시간", "대응 과제 완료율" 같은 지표에 관심을 가질 수 있습니다. BEFORE Command의 현황 지표(§7.2-2: 확인까지 걸린 시간 등)가 여기에 맞닿습니다. 단, BEFORE가 ISMS-P 요건을 충족시킨다고 주장할 근거는 없습니다.

---

## 5. 단계별 커버리지 매트릭스

범례: **●** 공식 자료로 확인된 기능이 그 단계를 직접 다룸 · **◐** 조건부(관리자 설정·상위 라이선스·특정 에디션) 또는 간접 · **—** 공개 자료에서 확인하지 못함(기능이 없다는 뜻 아님) · **?** 비공식 자료로만 봄(확인 필요)

| 제품·서비스 | PREVENT | UNDERSTAND | RESPOND | RECOVER | 다루는 채널(문서 기준) |
|---|---|---|---|---|---|
| Microsoft Authenticator / Entra ID | ● | ◐ | ● | ◐ | 회사 계정 로그인(MFA 푸시·전화) |
| Okta Verify · FastPass | ● | ◐ | ● | — | 회사 계정 로그인, 보안 알림 메일 |
| Cisco Duo | ● | — | ? | — | 회사 계정 로그인 |
| KnowBe4 PAB · PhishER | ◐ | ● | ● | — | 회사 메일, Teams 메시지 |
| Proofpoint PhishAlarm · CLEAR | — | ● | ● | ◐ | 회사 메일 |
| Cofense Reporter · Triage | — | ◐ | ● | — | 회사 메일 |
| Microsoft Defender for Office 365 신고 | — | ◐ | ● | ◐ | Outlook 메일(Teams는 별도 설정) |
| Google Workspace 보안 알림 | ◐ | ● | ● | ◐ | Gmail, Google 계정 |
| 털린 내 정보 찾기 | — | ● | ◐ | — | 개인 계정 정보 |
| 시티즌코난 | ●[보도] | ●[보도] | — | — | 개인 Android 휴대폰 |
| 후후 | ● | — | — | — | 개인 전화·문자·메신저 |
| 에이닷 전화 | ● | — | ◐ | — | 개인 통화 |
| 금융권 안심차단 3종 | ● | — | ◐ | — | 개인 금융 명의 |
| 엠세이퍼 | ● | ● | — | — | 개인 통신 명의 |
| 모의훈련(KISA·국내 업체) | ◐ | — | ◐ | — | 회사 메일(훈련) |
| **BEFORE (설계 기준, 구현·검증 별도)** | ◐ 판단 지원(차단 없음) | ● 관계망 | ● 유형별 과제·보고 | ● 이행·검증·종결 | 직원이 받은 요청 전반(로그인 승인, 인증번호 요구, 앱 권한, 동의, 메시지) — 자기 보고 기반 |

---

## 6. 포지셔닝 — BEFORE는 무엇을 보완하는가

### 정직한 포지셔닝 문단
BEFORE는 위 제품들을 **대체하지 않습니다.** 숫자 일치·Verified Duo Push·FastPass 같은 인증 통제는 잘못된 승인을 **기술적으로 막고**, PAB·PhishAlarm·Cofense·Microsoft·Google의 신고 체계는 의심 메일을 보안팀으로 **보내고 분류·격리**합니다. 국내에는 털린 내 정보 찾기, 안심차단, 엠세이퍼처럼 개인이 쓸 수 있는 무료 방어 수단도 이미 많습니다. BEFORE가 노리는 것은 그 **사이의 틈**입니다. ① 기술 통제가 닿지 않는 요청(인증번호를 묻는 전화, 과한 앱 권한, 전체 동의, 회사 메일 밖 메시지) 앞에서 사람이 내리는 판단, ② 신고 **이후** "무엇이 이미 노출됐는지"를 유형으로 정리하고 그 유형에 맞는 개인·조직 조치를 보안 담당자와 직원이 **함께 진행하고 확인하는** 조율이 그것입니다. 우리가 확인한 공개 자료 범위에서는 경쟁 제품들이 **노출 정보 유형에 따라 국내 공공 대응 서비스로 이어지는 과제 목록을 만들어 직원에게 보내고 이행을 검증하는** 기능을 설명하지 않았습니다. 다만 이것은 "공개 자료에서 확인하지 못함"이지 "없음"이 아닙니다. 또한 Microsoft AIR나 Proofpoint CLEAR처럼 **신고자에게 피드백을 돌려주는 고리**는 이미 있으므로, BEFORE가 "신고 후 피드백"만으로 차별화된다고 말해서는 안 됩니다.

### BEFORE의 약점과 위험 (ANALYSIS)
- **막지 못한다**: BEFORE는 규칙 기반 판단 지원이며 차단 기능이 없습니다(§2, §5). 인증 통제보다 약한 방어입니다.
- **자기 보고에 의존**: 직원이 앱을 열고 요청을 입력해야 작동합니다. 직원이 BEFORE를 떠올리지 못하면 아무 일도 일어나지 않습니다.
- **결정 하나를 더 늘릴 위험**: 회사에 PAB 등 신고 버튼이 이미 있으면 "어디로 신고하지?"라는 혼란이 생길 수 있습니다. → 기존 신고·위험 이벤트를 **입력으로 받는 연동**이 독립 앱보다 우선입니다(§7-B).
- **판정 금지 원칙**: BEFORE는 "안전합니다"라고 말하지 않습니다(§0-5). 경쟁 제품의 자동 판정(PhishML 등)과 비교될 때 약해 보일 수 있으나, 이는 의도된 설계입니다.

### HYPOTHESIS (검증 안 됨)
- **H-C1**: Entra "의심 활동 보고"나 Okta "Report Suspicious Activity" 직후 직원에게 "최근 이 비밀번호를 다른 곳에 입력했나요?" 같은 질문 1개와 노출 유형 선택을 붙이면, 보안팀이 원인(자격증명 유출 경로)을 파악하는 시간이 줄어든다.
- **H-C2**: 노출 유형별 과제(예: 신분증 노출 → 엠세이퍼 가입제한·비대면 계좌개설 안심차단)를 보안팀이 보내고 이행을 확인하면, 직원이 혼자 검색해 조치할 때보다 **필요한 개인 조치의 완료율**이 높아진다.
- **H-C3**: 모의훈련 직후 같은 시나리오로 "신고 → 대응 과제 → 완료" 흐름을 연습시키면, 다음 훈련에서 **클릭 후 신고 비율**(DBIR 기준 11% 같은 지표)이 올라간다.
- 검증 방법 제안: 가상 훈련 조직(하루마켓)에서 ① 기존 신고 버튼만 쓰는 집단과 ② BEFORE 흐름을 쓰는 집단을 비교해 **신고까지 걸린 시간, 노출 유형 기재율, 과제 완료율, 담당자 검증까지 걸린 시간**을 측정. 측정 전에는 효과 수치를 쓰지 않음(§0-1, §0-8).

---

## 7. 비즈니스 모델 옵션 (시장 규모·매출 수치 없음)

> 이 장은 **ANALYSIS**입니다. 시장 규모·매출 전망은 출처 있는 수치가 없어 쓰지 않았습니다. 비교 제품 가격 숫자도 시점·통화·약정에 따라 달라 싣지 않았고, **과금 구조**만 적었습니다.

### 참고 FACT — 비교 제품의 과금 구조
- Cisco Duo 공식 가격 페이지는 에디션별 **사용자당 월** 가격을 공개합니다(소규모 무료 에디션 포함). [공식] (확인일 2026-12) — https://duo.com/editions-and-pricing
- KnowBe4 견적 페이지는 보안 인식 교육을 **좌석(seat) 수 구간별 좌석당 가격**으로 안내합니다. [공식] (확인일 2026-12) — https://www.knowbe4.com/pricing
- Proofpoint는 모든 보안 인식 교육 패키지에 PhishAlarm 부가기능이 포함된다고 설명합니다(신고 버튼을 교육 패키지에 묶는 방식). [공식] — https://www.proofpoint.com/uk/products/security-awareness-training/phishalarm-email-reporting
- Microsoft의 위험 탐지 API는 Entra ID P1/P2, Defender의 신고 자동 조사는 Plan 2 등 **상위 라이선스에 기능을 묶는** 구조입니다. [공식] (§1.1, §2.4 출처)

### 옵션 A. B2B SaaS — 직원 좌석(seat) 단위
- 구조: 직원용 BEFORE Mobile 좌석당 과금 + 보안 담당자용 Command 포함. 훈련 모드(가상 시나리오)는 체험판으로.
- 근거: 비교 제품 다수가 사용자·좌석당 과금(위 FACT). 구매 담당자가 익숙한 구조.
- 위험: 단독 앱으로는 "직원이 열어야 작동"하는 약점(§6)이 그대로 남아, 좌석 수만큼 사용되지 않을 수 있음.

### 옵션 B. IdP·메일 보안 연동 애드온 (우선 검토 권장)
- 구조: 이미 쓰는 시스템의 **신고·위험 이벤트를 BEFORE 사건의 입력으로** 받는 연동. 신고 직후 노출 유형 질문 → `planFor` 과제 → 이행 확인.
- 공식 문서로 확인한 연동 지점(모두 **BEFORE에서는 미구현·계획**):
  - Microsoft Graph `identityProtection/riskDetections`의 `userReportedSuspiciousActivity`(Entra ID P1/P2 필요) — §1.1
  - Okta System Log 이벤트 `user.account.report_suspicious_activity_by_enduser` — §1.2 (이 이벤트를 이벤트 훅 등으로 받을 수 있는지는 **확인 필요**)
  - Google Alert Center API "User reported phishing" — §2.5
  - Microsoft Defender 신고 사서함(조직 사서함으로 신고 메시지 수신) — §2.4
- MDM: BEFORE Mobile(PWA)을 MDM으로 배포·고정할 수 있는지는 MDM 제품별로 **확인 필요**. 공식 근거 없이 "MDM 지원"이라고 쓰지 않음.
- 장점: "어디로 신고하지?" 혼란을 줄이고, 기존 투자(인증·메일 보안)를 대체하지 않고 보완한다는 메시지가 명확.
- 위험: 연동은 고객 테넌트 권한(API 권한·라이선스)이 필요해 도입 절차가 길어짐. 개인정보·로그 최소 수집 원칙(§0-2)을 연동 데이터에도 적용해야 함.

### 옵션 C. 교육·훈련 번들
- 구조: 국내 모의훈련(KISA 훈련, 이글루·지란지교·파수 등) **이후 단계**로 "신고 → 노출 유형 → 대응 과제 → 완료" 연습 모듈을 묶어 판매·제휴.
- 근거: ISMS-P 2.2.4의 연간 교육훈련 계획·효과성 평가 요구(§4.6), 교육 실시 기업이 소수라는 조사(32.7%, 단일 보도), KISA 훈련 내용을 정보보호 공시에 기재할 수 있다는 안내(보도).
- 위험: BEFORE가 법정 의무교육이나 ISMS-P 요건을 **충족시킨다고 주장할 근거가 없음**. "교육훈련 계획의 한 활동으로 쓸 수 있다" 수준으로만 표현.

### 옵션 D. 공공·학교·중소기업용 무료/저가판 + 파트너 채널
- 구조: 훈련 모드와 공공 대응 서비스 길잡이(RESPOND 과제)는 무료 또는 저가로, 보안관제·MSSP 업체가 고객사에 묶어 제공하는 화이트라벨 채널.
- 근거: 중소기업의 최대 애로가 예산(49.1%, 단일 보도), KISA도 중소기업용 상시 훈련 플랫폼을 운영(보도).
- 위험: 무료 공공 서비스(§3)와 기능이 겹쳐 보이면 가치 설명이 어려움 → "공공 서비스를 **순서대로 연결**하고 **회사 보안팀과 조율**한다"는 점을 분명히.

### 고려하지 않은 것
- **개인 대상 유료(B2C)**: 국내 개인 방어 수단 다수가 무료 공공·통신사 서비스(§3)라 유료화 근거가 약함. BEFORE의 목표 사용자(기업 직원·보안 담당자)와도 맞지 않음.

---

## 8. 검증 상태 표

| ID | 항목 | 태그 | verified 집합 |
|---|---|---|---|
| C1 | MS 숫자 일치 2023.5.8 전면 적용, 사용자 해제 불가 | [공식] | 예 |
| C2 | MS 추가 맥락(앱 이름·위치) | [공식] | 예 |
| C3 | MS 의심 활동 보고 → 사용자 위험 '높음', 레거시 기능 2025.3.1 제거 | [공식] | 예 |
| C4 | MS `userReportedSuspiciousActivity` 위험 탐지, Graph API P1/P2 필요 | [공식] | 예 |
| C5 | Okta 숫자 챌린지(전체/고위험), 피싱 저항 인증보다 약하다는 Okta 설명 | [공식] | 예 |
| C6 | Okta FastPass 피싱 저항·비밀번호 없음·기기 보증 | [공식] | 예 |
| C7 | Okta 의심 활동 보고(메일 4종, 7일 링크, System Log 이벤트) | [공식] | 예 |
| C8 | Okta "This wasn't me" 탐지 → Universal Logout 등 | [공식] | 예 |
| C9 | Duo Verified Push(3~6자리, Universal Prompt 필요) | [공식] | 예 |
| C10 | Duo 거부 후 사기 신고·푸시 일시 중지 | 대학 안내서만 | **아니오 (확인 필요)** |
| C11 | KnowBe4 PAB(메일·Teams, Outlook·Gmail) / Teams PAB 2026.3 | [공식] | 예 |
| C12 | KnowBe4 PhishER(PhishML, PhishRIP, PhishFlip) | [공식] | 예 |
| C13 | Proofpoint PhishAlarm·Analyzer, CLEAR(2018) | [공식] | 예 (CLEAR 현 구성은 확인 필요) |
| C14 | PhishAlarm → ZenGuide Report Suspicious 명칭 | [공식·등록정보] | 예 (마켓 등록정보 기준) |
| C15 | Cofense Reporter 원클릭·정보 표준화 | [공식] 게시 시점 불명 | 예 (최신 페이지 대조 권장) |
| C16 | Cofense Triage 최신 구성 | 3자 자료·구버전 | **아니오 (확인 필요)** |
| C17 | Defender 사용자 신고 설정, Plan 2 AIR·자동 피드백 | [공식] | 예 |
| C18 | Google "사용자 신고 피싱" 경보, 최대 4시간 지연, 권장 조치 에디션 제한 | [공식] | 예 |
| C19 | Google 계정 보안 알림("아니요, 계정 보호", 28일 활동) | [공식] | 예 |
| C20 | 털린 내 정보 찾기 2026.1.29 개편(이메일 조회, 하루 3회) | [공식] | 예 |
| C21 | 시티즌코난 악성·원격제어 앱 검사(Android) | [보도·복수] | 예 (보도 기준) |
| C22 | 시티즌코난 운영 주체(경찰청 직접 운영 여부) | 보도 엇갈림 | **아니오 (확인 필요)** |
| C23 | 후후 URL 경고(2025.3)·악성 앱 탐지 알림(2025.7) | [보도·단일] | **아니오 (확인 필요: 각 단일 보도)** |
| C24 | 후후 스팸 차단·메시지 필터링(앱스토어 소개) | [공식·등록정보] | 예 |
| C25 | T전화 → 에이닷 전화 2024.10.14 | [공식] | 예 |
| C26 | 에이닷 전화 가족 케어(2026.4) | [공식] | 예 |
| C27 | 에이닷 전화 통화 중 AI 보이스피싱 탐지(2025.12) | [보도·복수] | 예 |
| C28 | SKT 2025년 통신 사기 시도 약 11억 건 차단 | [보도·복수], 회사 자체 집계 | 예 (회사 발표로 표기) |
| C29 | 여신거래 2024.8.23 / 비대면 계좌개설 2025.3.12(3,613개사) / 오픈뱅킹 2025.11.14 안심차단 | [공식] | 예 |
| C30 | 엠세이퍼 가입제한 2026.11.20 신규 개통 기본 제공 | [공식](통신사 공지) | 예 |
| C31 | KISA 모의훈련 4개 분야, 정보보호 공시 기재 가능 | [보도·복수] | 예 (보도 기준) |
| C32 | 2026 하반기 훈련 496개 기업·19만 7,600명 | [보도·단일] | **아니오 (확인 필요)** |
| C33 | 2026 상반기 훈련 참여 기업 수(569 vs 630) | 자료 불일치 | **아니오 (확인 필요)** |
| C34 | 2026 상반기 해킹메일 열람 41.6%·클릭 12.7%(25만 5,460명) | [보도·복수] | 예 |
| C35 | 이글루 악성메일 모의훈련 3단계·규모별 3형태 | [공식] | 예 |
| C36 | 지란지교 머드픽스 | [공식] | 예 |
| C37 | 파수 마인드셋 구성(훈련·신고센터·교육) | [보도·복수] | 예 (보도 기준) |
| C38 | 시큐와우 WMTS | [보도·단일] | **아니오 (확인 필요)** |
| C39 | ISMS-P 2.2.4 요구 문구 | [공식] 안내서 발췌 | 예 (원문 대조 권장) |
| C40 | 개인정보 보호법 제28조 제2항 정기 교육 | 2차 자료 | **아니오 (확인 필요: 법령 원문)** |
| C41 | 2025 정보보호 실태조사 교육 실시 32.7% | [단일] | **아니오 (확인 필요: 공식 보도자료 미확인)** |
| C42 | Verizon 2024 DBIR 신고 20%·클릭자 중 신고 11%·21초 | [공식] | 예 |
| C43 | Duo 사용자당 월 과금 / KnowBe4 좌석당 과금 구조 | [공식] | 예 (숫자는 싣지 않음) |

---

## 9. 출처 목록 (확인일 2026-12-14)

**Microsoft**
- https://learn.microsoft.com/en-us/entra/identity/authentication/how-to-mfa-number-match
- https://learn.microsoft.com/en-us/entra/identity/authentication/how-to-mfa-additional-context
- https://learn.microsoft.com/en-us/entra/identity/authentication/howto-mfa-mfasettings
- https://learn.microsoft.com/entra/id-protection/concept-identity-protection-risks
- https://learn.microsoft.com/en-us/graph/api/resources/riskdetection
- https://learn.microsoft.com/en-us/graph/api/resources/identityprotection-overview
- https://learn.microsoft.com/en-us/defender-office-365/submissions-user-reported-messages-custom-mailbox
- https://learn.microsoft.com/en-us/defender-office-365/submissions-admin-review-user-reported-messages
- https://learn.microsoft.com/defender-office-365/air-user-automatic-feedback-response

**Okta**
- https://help.okta.com/oie/en-us/content/topics/identity-engine/authenticators/configure-okta-verify-options.htm
- https://help.okta.com/oie/en-us/Content/topics/identity-engine/devices/fp/fp-main.htm
- https://help.okta.com/oie/en-us/Content/Topics/Security/suspicious-activity-reporting.htm
- https://help.okta.com/oie/en-us/content/topics/itp/detections-this-wasnt-me.htm

**Cisco Duo**
- https://duo.com/docs/authentication-methods-security-guide
- https://guide.duo.com/universal-prompt
- https://duo.com/blog/verified-duo-push-makes-mfa-more-secure
- https://duo.com/docs/risk-based-auth
- https://duo.com/editions-and-pricing

**KnowBe4 · Proofpoint · Cofense**
- https://www.knowbe4.com/free-cybersecurity-tools/phish-alert-button
- https://www.knowbe4.com/press/knowbe4-expands-critical-security-defenses-with-phish-alert-button-for-microsoft-teams
- https://www.knowbe4.com/products/phisher
- https://www.knowbe4.com/pricing
- https://www.proofpoint.com/uk/products/security-awareness-training/phishalarm-email-reporting
- https://workspace.google.com/marketplace/app/report_suspicious/939483390031
- https://www.proofpoint.com/clear
- https://www.proofpoint.com/us/newsroom/press-releases/proofpoint-launches-closed-loop-email-analysis-and-response-solution
- https://cofense.com/?p=634
- https://cofense.com/wp-content/uploads/2020/04/Cofense-SolutionBrief_IntelligentClustering.pdf

**Google**
- https://support.google.com/a/answer/9104586
- https://knowledge.workspace.google.com/admin/security/view-alert-details
- https://support.google.com/a/answer/11123535
- https://developers.google.com/admin-sdk/alertcenter/reference/alert-types
- https://support.google.com/accounts/answer/2590353
- https://support.google.com/accounts/answer/6076895

**국내 공공·통신·금융**
- https://kidc.eprivacy.go.kr/ · https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221 · https://byline.network/2026/01/30-497/
- https://www.mt.co.kr/society/2025/02/23/2025022109073027378 · https://kbthink.com/fraud/malicious-app-protection.html · https://www.ytn.co.kr/_ln/0103_202502240519035466 · https://www.pressian.com/pages/articles/2026101617111694963 · https://ditoday.com/?p=81402
- https://apps.apple.com/kr/app/id1033450260 · https://www.dailian.co.kr/news/view/1473689 · https://m.boannews.com/html/detail.html?idx=138309
- https://news.sktelecom.com/207708 · https://news.sktelecom.com/224228 · https://byline.network/2025/12/1-1385/ · https://www.sidae.com/article/2026011309510245746
- https://www.korea.kr/news/policyNewsView.do?newsId=148932996 · https://www.fsc.go.kr/no010101/83151 · https://www.fsc.go.kr/no010101/84123 · https://www.fsc.go.kr/no010101/85644
- https://www.msafer.or.kr/ · https://www.lguplus.com/support/service/notice/2000060565

**국내 보안 인식·훈련, 제도, 통계**
- https://news.mtn.co.kr/news-detail/2026090115521166525 · https://byline.network/2026/04/6-362/ · https://byline.network/2026/12/3-482/ · https://etoday.co.kr/news/view/2597594
- https://www.igloo.co.kr/service/malignity-mail/
- https://jiransecurity.com/products/2/files/1982 · https://byline.network/2026/09/30-603/
- https://m.boannews.com/html/detail.html?idx=110394 · https://www.asiae.co.kr/en/article/2025071610102135969 · https://en.fasoo.com/?p=67352
- https://m.boannews.com/html/detail.html?idx=144007
- https://www.data.go.kr/data/15159539/fileData.do · https://www.law.go.kr/법령/개인정보보호법
- https://byline.network/2026/03/27-592/
- https://www.verizon.com/business/resources/reports/dbir/2024/summary-of-findings/
