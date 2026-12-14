// BEFORE — 공식 대응 창구 출처 목록 (자동 생성: research/sources.json 과 같은 내용)
// 조사일 2026-12-14, 적대적 재검증 2026-12-14. 이 파일은 데이터만 담는다(다른 코드 없음).
//
// 표기 규칙
// - label / org / url / phone / what / caveat / evidence_* : FACT — 공식 기관 페이지 근거.
// - when_to_use (노출 유형 코드 매핑)                         : ANALYSIS — 사실을 바탕으로 한 우리 판단.
// - verified=true : verification_method='official_page_fetched'. 재검증 때 evidence_urls 중 최소 한 곳의
//   공식 페이지(.go.kr / .or.kr, 정책브리핑 첨부 보도자료 포함)를 직접 열어 번호·기능 문구를 대조했다.
//   url_status: 'loaded' = url 자체를 열어 확인 / 'named_by_official_page' = url은 이 환경에서 열리지 않았지만
//   직접 연 다른 공식 페이지가 그 주소를 안내함 / 'title_only' = 접속은 되나 본문은 프레임이라 제목만 확인 / null = url 없음.
// - not_loaded_urls : 재검증 때 열지 못해 근거에서 뺀 주소(프록시 차단·연결 끊김). 깨진 링크라는 뜻은 아니다.
// - verified=false : url·phone 을 비워 두고 화면에는 "공식 안내 확인 필요"로 표시(ARCHITECTURE.md 5.3).
// - 발표 전 사람이 링크를 한 번 열어 볼 것.

export const SOURCES_CHECKED_AT = '2026-12-14';

export const SOURCES = {
  "police_112": {
    "id": "police_112",
    "label": "경찰 112 (긴급 범죄 신고)",
    "org": "경찰청",
    "url": null,
    "url_status": null,
    "phone": "112",
    "what": "이미 돈을 보냈거나 지금 피해가 진행 중일 때 경찰에 바로 신고하고 지급정지 등 긴급 조치를 요청하는 번호예요.",
    "when_to_use": [
      "financial",
      "mfa_code",
      "message"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742450",
    "evidence_urls": [
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742450",
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "not_loaded_urls": [
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "경찰청 보도자료(2026.2.1 배포, 정책브리핑 게재 첨부 PDF): '피싱 피해가 발생하는 등 긴급 상황에는 112로 전화'. 금융위 소비자경보 2026-26호(2026.10.6, 금융위 누리집): 실제 금전 피해가 생기면 즉시 경찰(112)이나 금융회사 콜센터에 연락해 지급정지를 요청하라고 안내.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "긴급·실제 피해용 번호예요. 피해 없이 보이스피싱이 의심될 때의 상담·제보는 1394(통합대응단)로 하라고 안내돼 있어요."
  },
  "counterscam": {
    "id": "counterscam",
    "label": "전기통신금융사기 통합대응단 (보이스피싱·스미싱 통합신고 1394)",
    "org": "경찰청 전기통신금융사기 통합대응단",
    "url": "https://www.counterscam112.go.kr/main.do",
    "url_status": "named_by_official_page",
    "phone": "1394",
    "what": "보이스피싱·스미싱 같은 전기통신금융사기가 의심될 때 365일 24시간 피해 상담, 전화번호·사이트 제보, 관계기관 연계를 받을 수 있는 통합 신고 창구예요.",
    "when_to_use": [
      "message",
      "mfa_code",
      "financial",
      "name_phone"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742450",
    "evidence_urls": [
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742450",
      "https://www.korea.kr/news/policyNewsView.do?newsId=148950963",
      "https://www.kisa.or.kr/1020601",
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "not_loaded_urls": [
      "https://www.counterscam112.go.kr/",
      "https://www.counterscam112.go.kr/main.do"
    ],
    "evidence_date": "2026-02-01",
    "evidence_note": "경찰청 보도자료(2026.2.1): 2.1부터 특수번호 1394를 통합 신고 대표번호로 운영, 365일 24시간 피해 상담·전화번호·사이트 제보·관계기관 연계, 기존 번호 1566-1688 병행 사용. 정책브리핑(2025.10.15): 통합대응단 개소식. KISA 스미싱 대응 안내 페이지가 counterscam112.go.kr/main.do의 '통합신고 → 스미싱 문자 신고'를 안내. 소비자경보 2026-26호(2026.10.6)도 '경찰청 전기통신금융사기 통합대응단(1394)'을 안내. 사이트 자체는 이 환경에서 연결이 끊겨 직접 열지 못했고, 주소는 KISA 공식 페이지에 적힌 것을 썼음.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "긴급한 피해 상황은 112로 신고하라고 안내돼 있어요. 기존 번호 1566-1688도 당분간 함께 쓰고 1394로 단계적으로 바꾼다고 안내됐어요."
  },
  "fss_1332": {
    "id": "fss_1332",
    "label": "금융감독원 콜센터 1332",
    "org": "금융감독원",
    "url": "https://www.fss.or.kr/fss/main/contents.do?menuNo=201178",
    "url_status": "loaded",
    "phone": "1332",
    "what": "은행·보험·증권 등 금융 분야 피해와 불만을 상담하는 금융감독원 콜센터예요. ARS 0번이 '보이스피싱 피해 상담 및 신고'로 안내돼 있어요.",
    "when_to_use": [
      "financial"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fss.or.kr/fss/main/contents.do?menuNo=201178",
    "evidence_urls": [
      "https://www.fss.or.kr/fss/main/contents.do?menuNo=201178",
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "not_loaded_urls": [
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "금감원 '금융민원상담 안내' 페이지: 전화상담 국번없이 1332, ARS 0번 '보이스피싱 피해 상담 및 신고', 전화·내방 상담 평일 09:00~18:00, '금감원콜센터 1332 (유료, 통화료 발신자 부담)'. 소비자경보 2026-26호(2026.10.6) 하단에도 '금감원콜센터 : 1332(유료, 통화료는 발신자 부담)'.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "유료 전화(통화료 발신자 부담)이고, 안내된 상담시간은 평일 09:00~18:00이에요. 돈을 이미 보냈다면 112나 송금한 금융회사 콜센터에 바로 지급정지를 요청하라고 안내돼 있어요. ARS 메뉴 번호는 바뀔 수 있어요."
  },
  "kisa_118": {
    "id": "kisa_118",
    "label": "KISA 118 상담센터",
    "org": "한국인터넷진흥원(KISA)",
    "url": "https://www.kisa.or.kr/118",
    "url_status": "loaded",
    "phone": "118",
    "what": "해킹·바이러스, 개인정보 침해, 불법 스팸, 스미싱 조치 방법 등을 무료로 상담하고 알맞은 신고 창구를 안내받을 수 있어요.",
    "when_to_use": [
      "login_approval",
      "password",
      "email",
      "account_id",
      "message",
      "name_phone"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://www.kisa.or.kr/118",
    "evidence_urls": [
      "https://www.kisa.or.kr/118",
      "https://www.kisa.or.kr/402/form?postSeq=2570"
    ],
    "not_loaded_urls": [
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000"
    ],
    "evidence_date": "2026-01-19",
    "evidence_note": "KISA 118 안내 페이지: 국번없이 118(무료), 해킹·바이러스 긴급상담 365일 24시간, 개인정보 등 일반상담 평일 09:00~18:00, 채팅상담 평일 09:00~17:30, 챗봇 365일 24시간. 챗봇 상담분야에 보이스피싱 신고방법·스미싱 조치방법·발신번호 거짓표시 신고방법 등. KISA 보도자료(2026.1.19 등록): 118 상담서비스 개편(채팅·챗봇, '118내비게이션').",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "개인정보 등 일반상담은 평일 낮 시간만 운영해요. ARS 메뉴 번호는 바뀔 수 있으니 음성 안내를 따라 주세요."
  },
  "boho": {
    "id": "boho",
    "label": "KISA 보호나라 (KrCERT/CC)",
    "org": "한국인터넷진흥원(KISA)",
    "url": "https://www.boho.or.kr/",
    "url_status": "loaded",
    "phone": "118",
    "what": "해킹·랜섬웨어 피해 상담과 신고, 스미싱 의심 문자 확인(카카오톡 보호나라 채널) 등 개인과 기업의 침해 대응을 돕는 KISA 사이트예요.",
    "when_to_use": [
      "login_approval",
      "password",
      "message",
      "account_id"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://www.boho.or.kr/kr/bbs/view.do?bbsId=B0000133&pageIndex=1&nttId=71727&menuNo=205020",
    "evidence_urls": [
      "https://www.boho.or.kr/kr/bbs/view.do?bbsId=B0000133&pageIndex=1&nttId=71727&menuNo=205020",
      "https://www.boho.or.kr/kr/subPage.do?menuNo=205033",
      "https://www.boho.or.kr/"
    ],
    "not_loaded_urls": [
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2025-04-27",
    "evidence_note": "보호나라 보안공지(2025.4.27): 유심 관련 피싱·스미싱 주의, '카카오톡 보호나라 채널 스미싱 확인 서비스', 118 상담 안내. 보호나라 '침해사고 신고' 페이지: '해킹·스팸·개인정보침해 상담은 118'.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "검색으로 들어갈 때는 가짜 사이트에 주의하고 주소(boho.or.kr)를 직접 확인하세요."
  },
  "krcert_incident_report": {
    "id": "krcert_incident_report",
    "label": "보호나라 침해사고 신고 (기업·기관)",
    "org": "한국인터넷진흥원(KISA) / 과학기술정보통신부",
    "url": "https://www.boho.or.kr/kr/subPage.do?menuNo=205033",
    "url_status": "loaded",
    "phone": "118",
    "what": "회사 시스템이 해킹·랜섬웨어 등 침해사고를 당했을 때 정보통신서비스 제공자가 법정 신고를 하는 창구예요.",
    "when_to_use": [
      "login_approval",
      "password",
      "account_id"
    ],
    "audience": "organization",
    "verified": true,
    "evidence_url": "https://www.boho.or.kr/kr/subPage.do?menuNo=205033",
    "evidence_urls": [
      "https://www.boho.or.kr/kr/subPage.do?menuNo=205033",
      "https://www.kisa.or.kr/1030402",
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156783725"
    ],
    "not_loaded_urls": [],
    "evidence_date": "2026-09-30",
    "evidence_note": "보호나라 '침해사고 신고' 페이지: 정보통신망법 제48조의3에 따라 정보통신서비스 제공자는 침해사고 발생 사실을 알게 된 때부터 24시간 이내 과기정통부장관이나 KISA에 신고, 상담은 118. KISA '개인정보 침해사고 신고 및 상담' 페이지(최종수정 2024-08-16): 개인정보 유출 신고와 침해사고 신고를 각각 접수해야 함. 개정 정보통신망법·시행령 2026.10.1 시행(과기정통부 보도자료, 2026.9.30).",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "미신고 과태료 금액은 KISA 페이지마다 다르게 적혀 있고(1천만원·5천만원) 2026.10.1 법 개정도 있어 확인 필요예요. 신고 여부 판단은 보안 담당자·법무와 함께 하세요. 개인정보가 함께 유출됐다면 개인정보 유출 신고(72시간)를 따로 해야 해요."
  },
  "privacy_report": {
    "id": "privacy_report",
    "label": "KISA 개인정보침해 신고센터",
    "org": "한국인터넷진흥원(KISA) 개인정보침해신고센터",
    "url": "https://privacy.kisa.or.kr/main.do",
    "url_status": "loaded",
    "phone": "118",
    "what": "내 개인정보가 동의 없이 쓰이거나 유출돼 권리를 침해당했을 때 신고하고 상담받을 수 있어요.",
    "when_to_use": [
      "name_phone",
      "email",
      "id_card",
      "account_id"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.kisa.or.kr/1030402",
    "evidence_urls": [
      "https://www.kisa.or.kr/1030402",
      "https://privacy.kisa.or.kr/main.do",
      "https://www.kisa.or.kr/118"
    ],
    "not_loaded_urls": [
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000"
    ],
    "evidence_date": "2024-08-16",
    "evidence_note": "KISA '개인정보 침해사고 신고 및 상담' 페이지(최종수정 2024-08-16): 일반이용자(정보주체)는 개인정보보호법 제62조에 따라 KISA 개인정보침해신고센터(privacy.kisa.or.kr)에 신고. privacy.kisa.or.kr 접속 확인(제목 'KISA 개인정보침해 신고센터'). KISA 118 페이지에 '개인정보 침해신고' 바로가기.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "증거자료(문자·메일 캡처, 유출 통지 등)가 있으면 상담이 쉬워요. 손해배상 같은 분쟁은 별도 분쟁조정 제도가 있어요."
  },
  "pipc": {
    "id": "pipc",
    "label": "개인정보보호위원회",
    "org": "개인정보보호위원회",
    "url": "https://www.pipc.go.kr/",
    "url_status": "named_by_official_page",
    "phone": null,
    "what": "개인정보 보호를 총괄하는 정부 기관이에요. '털린 내 정보 찾기' 서비스 개편이나 대형 유출 사건 처분 결과를 발표해요.",
    "when_to_use": [
      "name_phone",
      "email",
      "id_card",
      "account_id"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221",
    "evidence_urls": [
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221",
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156733808",
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "not_loaded_urls": [
      "https://pipc.go.kr/np/",
      "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000",
      "https://pipc.go.kr/np/default/page.do?mCode=D030030000"
    ],
    "evidence_date": "2026-01-29",
    "evidence_note": "개인정보위 보도자료(정책브리핑 게재, 2026.1): '털린 내 정보 찾기' 확대 개편. 개인정보위 보도자료(2025.8.28): SK텔레콤 처분. pipc.go.kr 자체는 이 환경에서 열지 못했고, 주소는 금융위·KISA 공식 누리집의 관련 사이트 목록에 적힌 것(https://www.pipc.go.kr)을 썼음.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "개인 침해 신고·상담 전화는 KISA 118이 받아요. 대표번호·분쟁조정 번호는 이번에 공식 페이지로 확인하지 못해 싣지 않았어요."
  },
  "pipc_breach_report": {
    "id": "pipc_breach_report",
    "label": "개인정보 유출신고 (개인정보처리자용)",
    "org": "개인정보보호위원회 / 한국인터넷진흥원(KISA)",
    "url": "https://www.kisa.or.kr/1030402",
    "url_status": "loaded",
    "phone": null,
    "what": "회사가 처리하던 개인정보가 유출됐을 때, 개인정보처리자가 법에 따라 72시간 안에 유출 사실을 신고하는 제도예요.",
    "when_to_use": [
      "name_phone",
      "email",
      "id_card",
      "financial",
      "account_id"
    ],
    "audience": "organization",
    "verified": true,
    "evidence_url": "https://www.kisa.or.kr/1030402",
    "evidence_urls": [
      "https://www.kisa.or.kr/1030402"
    ],
    "not_loaded_urls": [
      "https://pipc.go.kr/np/default/page.do?mCode=D030040000"
    ],
    "evidence_date": "2024-08-16",
    "evidence_note": "KISA '개인정보 침해사고 신고 및 상담' 페이지(최종수정 2024-08-16): 개인정보처리자는 개인정보보호법 제34조에 따라 72시간 이내 개인정보보호위원회 및 KISA에 신고, 과태료 3천만원 이하. 기준: 1천명 이상 유출, 민감정보·고유식별정보 유출, 외부 불법 접근에 의한 유출. 신용정보는 신용정보법 제39조의4(1만명 이상, 72시간). 개인정보 유출 신고와 침해사고 신고는 각각 접수.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "신고 대상 여부·기한 판단은 개인정보 보호책임자와 법무가 해야 해요. 해킹이 원인이면 침해사고 신고(24시간)도 따로 해야 해요. 개인정보위 유출신고 페이지는 이 환경에서 열지 못해 KISA 안내 페이지로 연결했어요."
  },
  "kidc": {
    "id": "kidc",
    "label": "털린 내 정보 찾기",
    "org": "개인정보보호위원회 · 한국인터넷진흥원(KISA)",
    "url": "https://kidc.eprivacy.go.kr/",
    "url_status": "loaded",
    "phone": null,
    "what": "내 아이디·이메일·비밀번호 조합이 다크웹 등에 유출돼 돌고 있는지 본인인증 후 확인할 수 있어요.",
    "when_to_use": [
      "password",
      "email",
      "account_id",
      "login_approval"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221",
    "evidence_urls": [
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221",
      "https://kidc.eprivacy.go.kr/"
    ],
    "not_loaded_urls": [
      "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2026-01-29",
    "evidence_note": "개인정보위 보도자료(정책브리핑 게재 PDF, 2026.1): kidc.eprivacy.go.kr, 1.29부터 확대 운영 — 이메일 주소 조회 추가, 아이디·이메일·비밀번호 교차조회, 하루 이용 횟수 1회→3회. 서비스 페이지: '다크웹 등에서 내 계정정보(아이디/이메일, 패스워드)' 확인, 본인인증 후 조회.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "비밀번호를 입력하는 서비스이므로 반드시 주소(kidc.eprivacy.go.kr)를 직접 입력해 접속하고, BEFORE에는 비밀번호를 입력하지 마세요. 조회되지 않는다고 유출되지 않았다는 뜻은 아니에요."
  },
  "eprivacy_clean": {
    "id": "eprivacy_clean",
    "label": "e프라이버시 클린서비스",
    "org": "개인정보보호위원회 · 한국인터넷진흥원(KISA)",
    "url": null,
    "url_status": "not_loaded",
    "phone": null,
    "what": "내 명의로 본인확인(휴대폰·아이핀 등)을 거친 웹사이트 내역을 조회하고, 쓰지 않는 사이트의 회원 탈퇴를 대신 요청할 수 있어요.",
    "when_to_use": [
      "account_id",
      "email",
      "password"
    ],
    "audience": "individual",
    "verified": false,
    "evidence_url": null,
    "evidence_urls": [],
    "not_loaded_urls": [
      "https://www.eprivacy.go.kr/cleanService.do",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": null,
    "evidence_note": "확인 필요: 서비스 페이지(www.eprivacy.go.kr)는 이 환경에서 접속이 거부돼 열지 못했고, 열어 본 공식 페이지 중 이 서비스를 이름으로 안내한 곳을 찾지 못함. 기능 설명은 이전 조사의 검색 발췌 기준.",
    "verification_method": "not_verified",
    "checked_at": "2026-12-14",
    "caveat": "공식 페이지로 다시 확인하기 전에는 링크를 보여 주지 않아요. 탈퇴 대행 시 개인정보가 해당 사이트 운영자에게 전달될 수 있다는 점도 원문에서 확인해야 해요."
  },
  "ecrm": {
    "id": "ecrm",
    "label": "경찰민원24 사이버범죄 신고 (구 사이버범죄 신고시스템 ECRM)",
    "org": "경찰청",
    "url": null,
    "url_status": "not_loaded",
    "phone": null,
    "what": "해킹·사이버사기·피싱·스미싱 등 사이버범죄 피해를 온라인으로 신고하고 증거자료를 제출할 수 있어요.",
    "when_to_use": [
      "financial",
      "message",
      "account_id",
      "login_approval"
    ],
    "audience": "individual",
    "verified": false,
    "evidence_url": null,
    "evidence_urls": [],
    "not_loaded_urls": [
      "https://minwon24.police.go.kr/cvlcpt/cvlcptGdInfo.do?cvlcptId=MW-701",
      "https://ecrm.police.go.kr/minwon/main",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": null,
    "evidence_note": "확인 필요: 경찰민원24(minwon24.police.go.kr)는 이 환경에서 접속이 거부됐고 ecrm.police.go.kr는 연결이 끊겨 열지 못함. 182 번호, ECRM→경찰민원24 통합 일정, 처리기간 14일은 이전 조사의 검색 발췌로만 봄.",
    "verification_method": "not_verified",
    "checked_at": "2026-12-14",
    "caveat": "공식 페이지로 다시 확인하기 전에는 링크·번호를 보여 주지 않아요. 긴급한 피해는 112로 신고하라고 안내돼 있어요."
  },
  "msafer": {
    "id": "msafer",
    "label": "엠세이퍼(Msafer) 명의도용방지서비스",
    "org": "한국정보통신진흥협회(KAIT)",
    "url": "https://www.msafer.or.kr/",
    "url_status": "loaded",
    "phone": "1670-1382",
    "what": "내 명의로 개통된 휴대전화 등 통신 회선을 한 번에 조회하고, 내 명의의 신규 개통을 막는 '가입제한'을 걸 수 있어요.",
    "when_to_use": [
      "id_card",
      "name_phone"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.msafer.or.kr/notice/detail.do?serial=1245",
    "evidence_urls": [
      "https://www.msafer.or.kr/notice/detail.do?serial=1245",
      "https://www.msafer.or.kr/",
      "https://www.msafer.or.kr/protection_use/guide.do"
    ],
    "not_loaded_urls": [
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365"
    ],
    "evidence_date": "2026-11-12",
    "evidence_note": "엠세이퍼 공지(작성일 2026-11-12): 전기통신사업법 제32조의6 개정으로 2026.11.20부터 신규가입·번호이동·명의변경 시 가입제한서비스 기본 제공, 기존 가입자는 자동 적용 아님(별도 신청), 통신사별 방식에서 전체 통신사 일괄 제한·해지로 변경, 문의 부정가입/명의도용 방지 상담센터 1670-1382. 엠세이퍼 첫 화면: 상담센터 1670-1382 평일 09:00~18:00, 운영시간 09:00~22:00.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "본인확인이 필요하고 가입제한 신청·해지는 09:00~22:00에만 돼요. 해지는 본인만 할 수 있어요. 상담센터(1670-1382)는 평일 09:00~18:00이에요. 가입제한을 걸어 두면 내가 새로 개통할 때도 먼저 해지해야 해요."
  },
  "pd_fss": {
    "id": "pd_fss",
    "label": "개인정보노출자 사고예방시스템",
    "org": "금융감독원",
    "url": "https://pd.fss.or.kr/",
    "url_status": "title_only",
    "phone": null,
    "what": "신분증·계좌 정보 등이 노출됐을 때 등록하면 금융회사에 실시간으로 공유돼, 내 명의의 신규 계좌 개설·카드 발급 같은 거래가 제한돼요.",
    "when_to_use": [
      "id_card",
      "financial"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/87882",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/87882",
      "https://pd.fss.or.kr/"
    ],
    "not_loaded_urls": [
      "https://pd.fss.or.kr/fss/acdt/acdt_inqui_info.do",
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "소비자경보 2026-26호(2026.10.6): 개인정보 노출이 의심되면 금융감독원 '파인'(fine.fss.or.kr)에서 개인정보노출자로 등록하도록 권고, 등록 정보는 금융회사에 실시간 공유돼 신규 계좌 개설·카드 발급 등이 제한. pd.fss.or.kr는 접속되지만(제목 '개인정보노출자 사고예방시스템') 본문은 프레임이라 이 환경에서 내용을 읽지 못함.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "등록하면 내 신규 금융거래도 제한돼요. 최근 금융위·금감원 자료는 등록 경로를 금감원 '파인'(fine.fss.or.kr)으로 안내해요. 해제 방법도 함께 확인해 두세요."
  },
  "payinfo": {
    "id": "payinfo",
    "label": "계좌정보통합관리서비스 어카운트인포 (내 계좌 한눈에 · 본인계좌 일괄지급정지)",
    "org": "금융결제원",
    "url": "https://www.payinfo.or.kr/",
    "url_status": "loaded",
    "phone": "1577-5500",
    "what": "내 명의의 모든 계좌를 한 번에 조회하고, 피해가 의심되면 본인 계좌의 출금을 한꺼번에 정지할 수 있어요.",
    "when_to_use": [
      "financial",
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.payinfo.or.kr/cs/faq/qryListWebFaq.do",
    "evidence_urls": [
      "https://www.payinfo.or.kr/cs/faq/qryListWebFaq.do",
      "https://www.payinfo.or.kr/",
      "https://www.fsc.go.kr/no010101/81526",
      "https://www.fsc.go.kr/no010101/85644"
    ],
    "not_loaded_urls": [
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2025-11-14",
    "evidence_note": "어카운트인포 첫 화면: '내 계좌 한눈에! 어카운트인포 서비스', 고객센터 1577-5500. 어카운트인포 FAQ: 본인계좌 일괄지급정지는 어카운트인포에서 해제할 수 없고 각 금융회사(또는 참여 금융회사 창구의 일괄 해제)로 해제, 이용 시 금융인증서 또는 공동인증서와 휴대폰 인증 필요. 금융위(2024.1.22): 2022.12 본인계좌 일괄지급정지 서비스 시작. 금융위(2025.11.14): 오픈뱅킹 안심차단 신청 경로로 어카운트인포 앱 안내.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "금융인증서 또는 공동인증서와 휴대폰 인증이 필요해요. 일괄지급정지 해제는 어카운트인포에서 안 되고 금융회사를 통해 해야 해요."
  },
  "nonface_block": {
    "id": "nonface_block",
    "label": "비대면 계좌개설 안심차단",
    "org": "금융위원회 · 금융감독원 (한국신용정보원 등록, 은행 등 참여)",
    "url": "https://www.fsc.go.kr/no010101/84123",
    "url_status": "loaded",
    "phone": null,
    "what": "내가 원하지 않는 입출금 계좌가 비대면(앱·인터넷)으로 새로 개설되지 않도록 미리 막아 둘 수 있어요.",
    "when_to_use": [
      "id_card",
      "financial"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/84123",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/84123",
      "https://www.korea.kr/news/policyNewsView.do?newsId=148940461",
      "https://www.payinfo.or.kr/cs/faq/qryListWebFaq.do"
    ],
    "not_loaded_urls": [],
    "evidence_date": "2025-03-12",
    "evidence_note": "금융위 보도자료(2025.3.12): 2025.3.12 시행, 은행·저축은행·상호금융·우체국 등 3,613개사 참여. 가입 즉시 한국신용정보원에 등록돼 신규 수시입출식 계좌의 비대면 개설이 실시간 차단. 신청은 거래 금융회사 영업점 방문 또는 은행 모바일·인터넷뱅킹, 금융결제원 어카운트인포. 해제는 가까운 금융회사 영업점 방문. 신청 내역은 신청·해제 시와 반기 1회 통지, credit4u.or.kr에서 확인.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "해제는 영업점 방문으로만 가능해요. 새 계좌가 필요하면 영업점에서 해제한 뒤 개설해야 해요. 전용 신청 사이트가 따로 있는 것이 아니라 금융회사·어카운트인포를 통해 신청해요."
  },
  "credit_block": {
    "id": "credit_block",
    "label": "여신거래 안심차단",
    "org": "금융위원회 · 금융감독원 (한국신용정보원 등록, 금융회사 참여)",
    "url": "https://www.fsc.go.kr/no010101/84607",
    "url_status": "loaded",
    "phone": null,
    "what": "내 명의로 신용대출·카드론 같은 새 대출이 실행되지 않도록 미리 막아 둘 수 있어요.",
    "when_to_use": [
      "id_card",
      "financial"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/84607",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/84607",
      "https://www.korea.kr/news/policyNewsView.do?newsId=148943360",
      "https://www.fsc.go.kr/no010101/83151",
      "https://www.fsc.go.kr/no010101/84123",
      "https://www.payinfo.or.kr/cs/faq/qryListWebFaq.do"
    ],
    "not_loaded_urls": [],
    "evidence_date": "2025-05-16",
    "evidence_note": "금융위 보도자료(2025.5.16): 신용카드 신규 발급을 차단 대상에서 따로 뺄 수 있게 개선, 위임받은 가족도 신청·해제 가능, 5.12 기준 누적 가입자 255만 명. 금융위(2024.9.30)·정책브리핑: 2024.8.23 시행. 금융위(2025.3.12): 가입 시 신용정보원에 등록돼 신용대출·카드론 등 신규 여신거래 실시간 차단.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "영업점 외에 어카운트인포의 '내 금융 안심차단' 메뉴 등 비대면 신청 경로도 있어요. 해제는 영업점 방문으로만 가능해요."
  },
  "openbanking_block": {
    "id": "openbanking_block",
    "label": "오픈뱅킹 안심차단",
    "org": "금융위원회 · 금융감독원 · 금융결제원",
    "url": "https://www.fsc.go.kr/no010101/85644",
    "url_status": "loaded",
    "phone": null,
    "what": "선택한 금융회사의 내 계좌가 오픈뱅킹에 새로 등록되거나 오픈뱅킹으로 출금·조회되지 않도록 막을 수 있어요.",
    "when_to_use": [
      "financial",
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/85644",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/85644",
      "https://www.korea.kr/news/policyNewsView.do?newsId=148954752"
    ],
    "not_loaded_urls": [],
    "evidence_date": "2025-11-14",
    "evidence_note": "금융위 보도자료(2025.11.14): 2025.11.14 시행, 3,608개 금융회사 참여. 신청은 영업점, 금융결제원 어카운트인포 앱, 은행 모바일뱅킹. 해제는 영업점 대면 본인확인 시에만 가능. 가입 사실은 연 1회 통지. 가입하면 간편결제·지역사랑상품권 등 오픈뱅킹 기반 서비스가 멈출 수 있음.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "가입하면 오픈뱅킹 기반 간편결제·지역사랑상품권 등이 멈출 수 있어 먼저 쓰는 서비스를 확인하세요. 해제는 영업점 대면 본인확인으로만 돼요."
  },
  "gov24_id_lost": {
    "id": "gov24_id_lost",
    "label": "주민등록증 분실신고 (정부24)",
    "org": "행정안전부 (정부24)",
    "url": "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019",
    "url_status": "loaded",
    "phone": null,
    "what": "주민등록증을 잃어버렸을 때 분실 사실을 신고(또는 철회)하는 정부24 민원이에요. 인터넷(본인만) 또는 읍·면·동 주민센터 방문으로 신청하고 수수료는 없어요.",
    "when_to_use": [
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019",
    "evidence_urls": [
      "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019"
    ],
    "not_loaded_urls": [
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2026-06-24",
    "evidence_note": "정부24 '주민등록증분실신고(철회)'(최근 내용 변경일 2026-06-24): 인터넷·방문 신청, 본인 또는 대리인(온라인은 대리인 불가), 처리기간 즉시(근무시간 내 3시간), 구비서류·수수료 없음, 근거 주민등록법 시행령 제42조. 모바일 주민등록증 분실신고는 모바일 신분증 누리집(mobileid.go.kr) 또는 주민센터.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "신분증 사진만 넘어간 경우에 이 신고가 맞는지는 공식 안내에 없어요(우리 판단으로 연결함). 모바일 주민등록증은 따로 신고하고, 운전면허증 등 다른 신분증은 별도 절차예요(이번 조사 범위 밖)."
  },
  "rrn_change": {
    "id": "rrn_change",
    "label": "주민등록번호 변경 신청 (정부24)",
    "org": "행정안전부 주민등록번호변경위원회 (정부24·주민센터 접수)",
    "url": "https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A08006&CappBizCD=17410000043&tp_seq=01",
    "url_status": "loaded",
    "phone": null,
    "what": "주민등록번호 유출로 생명·신체·재산 피해를 입었거나 입을 우려가 있을 때 번호 변경을 신청할 수 있어요.",
    "when_to_use": [
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A08006&CappBizCD=17410000043&tp_seq=01",
    "evidence_urls": [
      "https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A08006&CappBizCD=17410000043&tp_seq=01"
    ],
    "not_loaded_urls": [],
    "evidence_date": null,
    "evidence_note": "정부24 '주민등록번호 변경신청': 방문(본인·대리인) 또는 정부24(본인만), 처리기간 총 100일, 수수료 없음, 유출 입증자료와 피해 또는 피해 우려 소명 자료 필요, 주민등록번호변경위원회 심의.",
    "verification_method": "official_page_fetched",
    "checked_at": "2026-12-14",
    "caveat": "유출과 피해(우려)를 증명해야 하고, 정부24 안내 기준 처리기간이 총 100일이에요. 변경 뒤 신분증·금융·통신 정보도 바꿔야 해요. 첫 대응이 아니라 장기 대응 수단이에요."
  },
  "card_lost": {
    "id": "card_lost",
    "label": "신용·체크카드 분실·도난 신고 (카드사, 분실 일괄신고)",
    "org": "각 카드사 · 여신금융협회",
    "url": null,
    "url_status": null,
    "phone": null,
    "what": "카드나 카드번호·CVC가 노출됐을 때 카드사 분실신고센터에 신고해 사용을 정지할 수 있고, 한 곳에서 여러 카드사 카드를 함께 신고하는 일괄신고 서비스도 있어요.",
    "when_to_use": [
      "financial"
    ],
    "audience": "individual",
    "verified": false,
    "evidence_url": "https://www.korea.kr/news/policyNewsView.do?newsId=148822547",
    "evidence_urls": [
      "https://www.korea.kr/news/policyNewsView.do?newsId=148822547"
    ],
    "not_loaded_urls": [
      "https://customer.crefia.or.kr/common/forward.xx?url=/customer/guard/guardCreditcardLoss"
    ],
    "evidence_date": null,
    "evidence_note": "확인 필요: 분실 일괄신고 안내는 정책브리핑 기사(2016.10.4 게재, 오래됨)에서만 확인했고, 여신금융협회 페이지는 이 환경에서 접속이 거부됨. 2025–2026년 날짜가 있는 공식 게시물은 찾지 못함.",
    "verification_method": "search_excerpt_not_current",
    "checked_at": "2026-12-14",
    "caveat": "카드사별 분실신고 번호는 카드 뒷면이나 카드사 공식 앱·홈페이지에서 직접 확인하세요. 분실신고하면 그 카드의 자동이체도 멈춰요."
  }
};
