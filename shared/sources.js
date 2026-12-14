// BEFORE — 공식 대응 창구 출처 목록 (자동 생성: research/sources.json 과 같은 내용)
// 조사·확인일: 2026-12-14. 이 파일은 데이터만 담는다(다른 코드 없음).
//
// 표기 규칙
// - label / org / url / phone / what / caveat / evidence_* : FACT — 공식 기관 페이지 근거.
// - when_to_use (노출 유형 코드 매핑)                         : ANALYSIS — 사실을 바탕으로 한 우리 판단.
// - verified=true : 공식 도메인 페이지(.go.kr / .or.kr) 내용으로 확인됨.
//   verification_method='official_page_via_search_excerpt' 는 이 환경에서 페이지를 직접 열 수 없어
//   (WebFetch 차단) 웹 검색 도구가 읽은 공식 페이지 발췌로 확인했다는 뜻이다. 발표 전 사람이 링크를 한 번 열어 볼 것.
// - verified=false : 링크·번호를 화면에 노출하지 말고 "확인 필요"로 표시(ARCHITECTURE.md 5.3).

export const SOURCES_CHECKED_AT = '2026-12-14';

export const SOURCES = {
  "police_112": {
    "id": "police_112",
    "label": "경찰 112 (긴급 범죄 신고)",
    "org": "경찰청",
    "url": null,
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
      "https://www.fsc.go.kr/no010101/87882",
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "경찰청 1394 운영 개시 보도자료(2026.2)는 '긴급 피해 상황에서는 112로 신고'라고 안내. 금융위·금감원 소비자경보 2026-26호(2026.10.6)는 금전 피해 시 즉시 경찰(112)이나 금융회사 콜센터에 지급정지 요청을 안내. 금감원 '보이스피싱 피해 시 대처방법'도 112·1332·금융회사 콜센터 지급정지 요청을 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "긴급·실제 피해용 번호예요. 피해 없이 상담·제보만 할 때는 1394(통합대응단)를 쓰라고 안내돼 있어요."
  },
  "counterscam": {
    "id": "counterscam",
    "label": "전기통신금융사기 통합대응단 (보이스피싱·스미싱 통합신고 1394)",
    "org": "경찰청 전기통신금융사기 통합대응단 (범정부 합동기구)",
    "url": "https://www.counterscam112.go.kr/",
    "phone": "1394",
    "what": "보이스피싱·스미싱 문자·발신번호 거짓표시를 한 곳에 신고·제보하고 24시간 피해 상담을 받을 수 있어요.",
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
      "https://www.counterscam112.go.kr/",
      "https://www.korea.kr/news/policyNewsView.do?newsId=148950963",
      "https://www.kisa.or.kr/1020601"
    ],
    "evidence_date": "2026-02-01",
    "evidence_note": "통합대응단 개소 2025.10.15(정책브리핑). 대표번호 1394는 2026.2.1부터 운영(경찰청 보도자료, 정책브리핑 게재). counterscam112.go.kr 메인에 '국번없이 1394(24시간)로 피해 상담과 전화번호 제보가 가능' 문구. KISA 스미싱 대응 페이지도 counterscam112.go.kr의 '통합신고 → 스미싱 문자 신고'를 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "긴급한 피해 상황은 112로 신고하라고 안내돼 있어요. 예전 대표번호(1566-XXXX)는 자료마다 표기가 달라 싣지 않았어요(확인 필요)."
  },
  "fss_1332": {
    "id": "fss_1332",
    "label": "금융감독원 콜센터 1332",
    "org": "금융감독원",
    "url": "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
    "phone": "1332",
    "what": "보이스피싱 피해 상담·지급정지 안내를 받고, 신분증·계좌 정보가 노출됐을 때 '개인정보노출자' 등록도 요청할 수 있어요.",
    "when_to_use": [
      "financial",
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/87882",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/87882",
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
      "https://www.fss.or.kr/fss/main/contents.do?menuNo=201178"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "소비자경보 2026-26호(2026.10.6)는 개인정보노출자 등록을 '금융감독원 민원센터(☎1332) 또는 금융회사 영업점'에서 할 수 있다고 안내. 금감원 금융민원상담 안내 페이지: '금감원콜센터 1332(유료, 통화료 발신자 부담), 휴대전화는 (02)1332'.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "유료 전화(통화료 발신자 부담)이고 휴대전화에서는 (02)1332로 걸어요. 지급정지는 돈이 들어간 금융회사 콜센터에 바로 요청하는 것이 가장 빠르다고 안내돼 있어요. ARS 메뉴 번호는 바뀔 수 있어요."
  },
  "kisa_118": {
    "id": "kisa_118",
    "label": "KISA 118 상담센터",
    "org": "한국인터넷진흥원(KISA)",
    "url": "https://www.kisa.or.kr/118",
    "phone": "118",
    "what": "해킹·악성코드, 개인정보 침해, 불법 스팸·스미싱 문제를 무료로 상담하고 알맞은 신고 창구를 안내받을 수 있어요.",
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
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000"
    ],
    "evidence_date": "2026-01-19",
    "evidence_note": "KISA 118 안내: 해킹·바이러스 긴급상담 365일 24시간, 개인정보 등 일반상담 평일 09:00~18:00. KISA 보도자료(2026.1.19 등록)로 118 상담서비스 개편(채팅·챗봇 상담, '118내비게이션' 웹페이지 신설) 발표. 개인정보위 침해신고제도 페이지도 신고 접수 전문기관 KISA·118을 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "개인정보 등 일반상담은 평일 낮 시간만 운영해요. ARS 메뉴 번호는 페이지마다 다르게 적혀 있어 음성 안내를 따라 주세요."
  },
  "boho": {
    "id": "boho",
    "label": "KISA 보호나라 (KrCERT/CC)",
    "org": "한국인터넷진흥원(KISA)",
    "url": "https://www.boho.or.kr/",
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
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2025",
    "evidence_note": "보호나라 보안공지에 2025년 사건(유심 교환 사칭, 쿠팡 유출 악용 스미싱 등) 관련 주의 공지와 '카카오톡 보호나라 채널 스미싱·피싱 확인서비스', 118 상담 안내가 게시됨. 경찰청 '사이버금융범죄 피해 통합안내'도 피싱 링크를 눌렀을 때 인터넷보호나라·118을 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "검색으로 들어갈 때는 가짜 사이트에 주의하고 주소(boho.or.kr)를 직접 확인하세요. 개별 공지의 정확한 게시일은 확인 필요."
  },
  "krcert_incident_report": {
    "id": "krcert_incident_report",
    "label": "보호나라 침해사고 신고 (기업·기관)",
    "org": "한국인터넷진흥원(KISA) / 과학기술정보통신부",
    "url": "https://www.boho.or.kr/kr/subPage.do?menuNo=205033",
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
      "https://www.boho.or.kr/kr/subPage.do?menuNo=205033"
    ],
    "evidence_date": null,
    "evidence_note": "보호나라 '신고안내 > 침해사고 신고' 페이지: 정보통신망법 제48조의3에 따라 침해사고를 알게 된 때부터 24시간 이내 신고, 온라인 신고 경로와 118 안내. 개인정보 유출 신고와 침해사고 신고는 각각 접수해야 한다고 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "의무 주체·기한·과태료 금액은 KISA 자료마다 표현이 달라요(확인 필요). 신고 여부 판단은 보안 담당자·법무와 함께 하세요. 개인정보가 함께 유출됐다면 개인정보 유출 신고(72시간)를 따로 해야 해요."
  },
  "privacy_report": {
    "id": "privacy_report",
    "label": "KISA 개인정보침해 신고센터",
    "org": "한국인터넷진흥원(KISA) — 개인정보보호위원회 지정 신고 접수기관",
    "url": "https://privacy.kisa.or.kr/main.do",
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
    "evidence_url": "https://pipc.go.kr/np/default/page.do?mCode=D030050000",
    "evidence_urls": [
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000",
      "https://privacy.kisa.or.kr/main.do"
    ],
    "evidence_date": null,
    "evidence_note": "개인정보위 '개인정보 침해신고제도' 페이지: 신고 접수 전문기관으로 KISA 지정, 전화 118·사이트 privacy.kisa.or.kr 안내, 인터넷·전자우편 상담은 원칙적으로 14일 이내 답변. 신고 시 사실관계 서술과 증거자료 필요.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "증거자료(문자·메일 캡처, 유출 통지 등)가 있어야 처리가 쉬워요. 손해배상 같은 분쟁은 개인정보 분쟁조정위원회가 따로 다뤄요."
  },
  "pipc": {
    "id": "pipc",
    "label": "개인정보보호위원회",
    "org": "개인정보보호위원회",
    "url": "https://pipc.go.kr/np/",
    "phone": null,
    "what": "개인정보 보호를 총괄하는 정부 기관으로, 침해신고·분쟁조정·유출신고 제도와 '털린 내 정보 찾기' 같은 조회 서비스를 안내해요.",
    "when_to_use": [
      "name_phone",
      "email",
      "id_card",
      "account_id"
    ],
    "audience": "both",
    "verified": true,
    "evidence_url": "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
    "evidence_urls": [
      "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
      "https://pipc.go.kr/np/default/page.do?mCode=D030050000",
      "https://pipc.go.kr/np/default/page.do?mCode=D030030000"
    ],
    "evidence_date": "2026-01",
    "evidence_note": "개인정보위 2026년 1월 보도자료('털린 내정보' 이메일 주소로도 확인)가 pipc.go.kr에 게시됨. 침해신고제도·분쟁조정제도 안내 페이지 운영(분쟁조정위원회 1833-6972 안내).",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "개인 침해 신고·상담 전화는 KISA 118이 받아요. 대표번호는 이번 조사에서 확인하지 않아 싣지 않았어요."
  },
  "pipc_breach_report": {
    "id": "pipc_breach_report",
    "label": "개인정보 유출신고 (개인정보처리자용)",
    "org": "개인정보보호위원회 / 한국인터넷진흥원(KISA)",
    "url": "https://pipc.go.kr/np/default/page.do?mCode=D030040000",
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
    "evidence_url": "https://pipc.go.kr/np/default/page.do?mCode=D030040000",
    "evidence_urls": [
      "https://pipc.go.kr/np/default/page.do?mCode=D030040000",
      "https://www.kisa.or.kr/1030402"
    ],
    "evidence_date": null,
    "evidence_note": "개인정보위 '개인정보 유출신고제도' 및 KISA '개인정보 침해사고 신고 및 상담' 페이지: 개인정보보호법 제34조·시행령 제40조에 따라 해당 시 72시간 이내 신고, 미신고 시 3천만원 이하 과태료. 대상 예: 1천명 이상 유출, 민감정보·고유식별정보 유출, 외부 불법 접근에 의한 유출. 신용정보는 신용정보법 별도 적용.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "신고 대상 여부·기한 판단은 개인정보 보호책임자와 법무가 해야 해요. 온라인 신고 시스템 점검 공지(2026년 12월)가 검색에 나왔으나 원문 미확인이라 확인 필요. 해킹이 원인이면 침해사고 신고도 별도로 해야 해요."
  },
  "kidc": {
    "id": "kidc",
    "label": "털린 내 정보 찾기",
    "org": "개인정보보호위원회 · 한국인터넷진흥원(KISA)",
    "url": "https://kidc.eprivacy.go.kr/",
    "phone": null,
    "what": "내 아이디·이메일·비밀번호 조합이 다크웹 등에 유출돼 돌고 있는지 확인할 수 있어요.",
    "when_to_use": [
      "password",
      "email",
      "account_id",
      "login_approval"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
    "evidence_urls": [
      "https://pipc.go.kr/np/cop/bbs/selectBoardArticle.do?bbsId=BS074&mCode=C020010000&nttId=11781",
      "https://www.korea.kr/briefing/pressReleaseView.do?newsId=156742221",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2026-01-29",
    "evidence_note": "개인정보위 보도자료(2026.1): 2026.1.29부터 확대 개편 운영 — 이메일 주소 조회 추가, ID·이메일·비밀번호 교차조회, 일일 이용 횟수 1회→3회. 이용 시 이메일 인증번호로 본인 확인. 2025년 국가정보자원관리원 화재로 일시 중단 후 재개된 이력 있음.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "비밀번호를 입력하는 서비스이므로 반드시 주소(kidc.eprivacy.go.kr)를 직접 입력해 접속하고, BEFORE에는 비밀번호를 입력하지 마세요. 조회되지 않는다고 유출되지 않았다는 뜻은 아니에요. 경찰청 안내 페이지의 문의 번호는 게시 시점이 불명확해 싣지 않았어요."
  },
  "eprivacy_clean": {
    "id": "eprivacy_clean",
    "label": "e프라이버시 클린서비스",
    "org": "개인정보보호위원회 · 한국인터넷진흥원(KISA)",
    "url": "https://www.eprivacy.go.kr/cleanService.do",
    "phone": null,
    "what": "내 명의로 본인확인(휴대폰·아이핀 등)을 거친 웹사이트 내역을 조회하고, 쓰지 않는 사이트의 회원 탈퇴를 대신 요청할 수 있어요.",
    "when_to_use": [
      "account_id",
      "email",
      "password"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.eprivacy.go.kr/cleanService.do",
    "evidence_urls": [
      "https://www.eprivacy.go.kr/cleanService.do",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": null,
    "evidence_note": "서비스 소개 페이지: 본인확인 내역(주민번호·아이핀·휴대폰 등) 통합 조회, 웹사이트 회원 탈퇴 및 개인정보 열람·처리정지 지원. 경찰청 사이버금융범죄 피해 통합안내 페이지도 이 서비스를 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "탈퇴 신청 시 이름·생년월일·이메일·전화번호가 해당 사이트 운영자에게 전달되고, 포인트 소멸 등 불이익이 생길 수 있어요. 2025–2026년 날짜가 적힌 공식 게시물은 따로 확인하지 못했어요(서비스 페이지 기준)."
  },
  "ecrm": {
    "id": "ecrm",
    "label": "경찰민원24 사이버범죄 신고 (구 사이버범죄 신고시스템 ECRM)",
    "org": "경찰청",
    "url": "https://minwon24.police.go.kr/cvlcpt/cvlcptGdInfo.do?cvlcptId=MW-701",
    "phone": "182",
    "what": "해킹·사이버사기·피싱·스미싱 등 사이버범죄 피해를 온라인으로 신고하고 증거자료를 제출할 수 있어요.",
    "when_to_use": [
      "financial",
      "message",
      "account_id",
      "login_approval"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://minwon24.police.go.kr/cvlcpt/cvlcptGdInfo.do?cvlcptId=MW-701",
    "evidence_urls": [
      "https://minwon24.police.go.kr/cvlcpt/cvlcptGdInfo.do?cvlcptId=MW-701",
      "https://ecrm.police.go.kr/minwon/main"
    ],
    "evidence_date": "2026-07-20",
    "evidence_note": "ECRM 공지: 사이버범죄신고시스템(ECRM)과 민원24 통합에 따른 서비스 전환 작업(2026.7.20 15:00~7.21 20:00). 경찰민원24 '사이버범죄 신고하기' 안내: 피해자 본인만 신청, 준비물 신분증·이체확인서·대화내역, 처리기간 14일, 수수료 없음. ECRM 메인: 긴급 112, 민원상담 182(유료, 24시간).",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "온라인 접수 뒤에도 경찰서 출석을 요구받을 수 있어요. 대리 신고·환불·배송지연 같은 민사 사안은 접수되지 않아요. 182는 유료예요. 통합 이후 기존 ecrm.police.go.kr 주소가 어디로 연결되는지는 확인 필요."
  },
  "msafer": {
    "id": "msafer",
    "label": "엠세이퍼(Msafer) 명의도용방지서비스",
    "org": "한국정보통신진흥협회(KAIT)",
    "url": "https://www.msafer.or.kr/",
    "phone": null,
    "what": "내 명의로 개통된 휴대전화 등 통신 회선을 한 번에 조회하고, 내 명의의 신규 개통을 막는 '가입제한'을 걸 수 있어요.",
    "when_to_use": [
      "id_card",
      "name_phone"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.msafer.or.kr/",
    "evidence_urls": [
      "https://www.msafer.or.kr/",
      "https://www.msafer.or.kr/protection_use/guide.do",
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365"
    ],
    "evidence_date": "2026-11-20",
    "evidence_note": "엠세이퍼 공지: 전기통신사업법 제32조의6 개정으로 2026.11.20부터 신규가입·번호이동·명의변경 시 가입제한서비스 기본 제공(기존 가입자는 자동 적용 아님, 별도 신청). 한 통신사에서 신청하면 전체 통신사에 적용. 금감원 대처방법 페이지도 명의도용 확인처로 msafer.or.kr 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "본인확인이 필요하고 가입제한 신청·해지는 09:00~22:00에만 돼요. 해지는 본인만 할 수 있어요. 상담 전화번호는 공지 한 곳에서만 보여 확인 필요로 두었어요."
  },
  "pd_fss": {
    "id": "pd_fss",
    "label": "개인정보노출자 사고예방시스템",
    "org": "금융감독원",
    "url": "https://pd.fss.or.kr/",
    "phone": "1332",
    "what": "신분증·계좌 정보 등이 노출됐을 때 등록하면 금융회사에 공유돼, 내 명의의 신규 계좌 개설·카드 발급 같은 거래에서 본인확인이 강화되거나 제한돼요.",
    "when_to_use": [
      "id_card",
      "financial"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.fsc.go.kr/no010101/87882",
    "evidence_urls": [
      "https://www.fsc.go.kr/no010101/87882",
      "https://pd.fss.or.kr/fss/acdt/acdt_inqui_info.do",
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": "2026-10-06",
    "evidence_note": "소비자경보 2026-26호(2026.10.6)가 '개인정보노출자 사고예방시스템' 등록을 권고(파인 fine.fss.or.kr, 1332, 금융회사 영업점). pd.fss.or.kr 유의사항: 신규계좌 개설·신용카드 발급·오픈뱅킹 등 일부 거래 제한, 등록·해제 내역은 본인인증으로 확인, 해제 후 1년 보존.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "등록하면 내 신규 금융거래도 제한될 수 있어요. 금융회사마다 반영이 늦을 수 있어요. 최근 금융위 자료는 등록 경로를 금감원 '파인(fine.fss.or.kr)'으로 안내해요."
  },
  "payinfo": {
    "id": "payinfo",
    "label": "계좌정보통합관리서비스 어카운트인포 (내 계좌 한눈에 · 본인계좌 일괄지급정지)",
    "org": "금융결제원",
    "url": "https://www.payinfo.or.kr/",
    "phone": "1577-5500",
    "what": "내 명의의 모든 계좌를 한 번에 조회하고, 피해가 의심되면 본인 계좌의 출금을 한꺼번에 정지할 수 있어요.",
    "when_to_use": [
      "financial",
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
    "evidence_urls": [
      "https://fss.or.kr/fss/main/contents.do?menuNo=200365",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12",
      "https://www.fsc.go.kr/no010101/85644"
    ],
    "evidence_date": "2025-11-14",
    "evidence_note": "금감원 대처방법: 다른 휴대전화나 PC에서 payinfo.or.kr 접속해 본인 계좌 일괄·부분 지급정지, 본인확인은 공동인증서+휴대전화 인증. 경찰청 통합안내: 계좌·대출·카드 정보 조회, 문의 1577-5500(금융결제원). 금융위(2025.11.14 오픈뱅킹 안심차단 시행)·2025.3 비대면 계좌개설 안심차단 자료가 어카운트인포 앱을 신청 경로로 안내.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "공동인증서와 휴대전화 인증이 필요해요. 일괄지급정지 해제는 어카운트인포에서 안 되고 금융회사 영업점에서만 돼요. 감염이 의심되는 휴대전화 대신 다른 기기로 접속하라고 안내돼 있어요."
  },
  "nonface_block": {
    "id": "nonface_block",
    "label": "비대면 계좌개설 안심차단",
    "org": "금융위원회 · 금융감독원 (한국신용정보원 등록, 은행 등 참여)",
    "url": "https://www.fsc.go.kr/no010101/84123",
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
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "evidence_date": "2025-03-12",
    "evidence_note": "금융위·금감원 보도자료: 2025.3.12 시행, 은행·저축은행·상호금융·우체국 등 3,613개사 참여. 신청은 거래 금융회사 영업점, 은행 앱·인터넷뱅킹, 금융결제원 어카운트인포 앱. 신청 내역은 신용정보원 credit4u.or.kr에서 확인. 소비자경보 2026-26호(2026.10)도 금융거래 안심차단서비스 가입을 권고.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "해제는 영업점 방문으로만 가능해요(사기범의 무단 해제 방지). 새 계좌가 필요하면 영업점에서 해제 후 개설해야 해요. 전용 신청 사이트가 따로 있는 것이 아니라 금융회사·어카운트인포를 통해 신청해요."
  },
  "credit_block": {
    "id": "credit_block",
    "label": "여신거래 안심차단",
    "org": "금융위원회 · 금융감독원 (한국신용정보원 등록, 금융회사 참여)",
    "url": "https://www.fsc.go.kr/no010101/84607",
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
      "https://www.fsc.go.kr/no010101/87882"
    ],
    "evidence_date": "2025-05",
    "evidence_note": "2024.8.23 시행. 2025년 5월 금융위 보도참고: 신용카드 신규 발급을 구분해 차단 선택 가능, 위임받은 가족도 영업점에서 신청·해제 가능, 5.12 기준 누적 가입자 255만 명. 소비자경보 2026-26호(2026.10)도 가입 권고.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "기본은 거래 금융회사 영업점 방문 신청이고, 비대면 신청은 일부 금융회사 앱에서만 돼요. 해제는 영업점 방문으로만 가능해요."
  },
  "openbanking_block": {
    "id": "openbanking_block",
    "label": "오픈뱅킹 안심차단",
    "org": "금융위원회 · 금융감독원 · 금융결제원",
    "url": "https://www.fsc.go.kr/no010101/85644",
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
    "evidence_date": "2025-11-14",
    "evidence_note": "금융위 보도자료: 2025.11.14 시행, 3,608개 금융회사 참여. 신청은 영업점, 금융결제원 어카운트인포 앱, 은행 모바일뱅킹. 해제는 영업점 대면 본인확인 시에만 가능. 가입 대상 만 19세 이상 내국인 개인.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "가입하면 오픈뱅킹 기반 간편결제·송금이 멈출 수 있어 먼저 쓰는 서비스를 확인하세요. 개인사업자·외국인·미성년자는 가입할 수 없다고 안내돼 있어요."
  },
  "gov24_id_lost": {
    "id": "gov24_id_lost",
    "label": "주민등록증 분실신고 (정부24)",
    "org": "행정안전부 (정부24)",
    "url": "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019",
    "phone": null,
    "what": "잃어버리거나 사진이 유출된 주민등록증을 분실 신고해 다른 사람이 쓰지 못하게 하고, 이어서 재발급을 신청할 수 있어요.",
    "when_to_use": [
      "id_card"
    ],
    "audience": "individual",
    "verified": true,
    "evidence_url": "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019",
    "evidence_urls": [
      "https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000019",
      "https://ecrm.police.go.kr/minwon/crs/quick/minwon_notice_detail/12"
    ],
    "evidence_date": null,
    "evidence_note": "정부24 '주민등록증분실신고(철회)': 인터넷·방문 신청, 온라인은 본인만, 수수료 없음, 인터넷 24시간 신고(야간·휴일은 '분실신고 접수' 후 읍·면·동 확인). 정부24 진위확인 서비스나 ARS 1382로 처리현황 확인. 모바일 주민등록증은 모바일 신분증 홈페이지 또는 주민센터에서 신고. 경찰청 통합안내도 신분증 사진 노출 시 즉시 재발급을 권고.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "운전면허증 등 다른 신분증은 별도 기관에 신고해야 해요(이번 조사 범위 밖, 확인 필요). 재발급은 수수료가 있어요."
  },
  "rrn_change": {
    "id": "rrn_change",
    "label": "주민등록번호 변경 신청 (정부24)",
    "org": "행정안전부 주민등록번호변경위원회 (정부24·주민센터 접수)",
    "url": "https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A08006&CappBizCD=17410000043&tp_seq=01",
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
    "evidence_date": null,
    "evidence_note": "정부24 '주민등록번호 변경신청': 방문(본인·대리인) 또는 정부24(본인만), 유출 입증자료(유출확인서·판결문 등)와 피해 또는 피해 우려 소명 자료 필요, 주민등록번호변경위원회 심의.",
    "verification_method": "official_page_via_search_excerpt",
    "checked_at": "2026-12-14",
    "caveat": "유출과 피해(우려)를 증명해야 하고 심사 기간이 길어요(정부24 안내 기준 처리기간 확인 필요). 변경 뒤 신분증·금융·통신 정보도 바꿔야 해요. 첫 대응이 아니라 장기 대응 수단이에요."
  },
  "card_lost": {
    "id": "card_lost",
    "label": "신용·체크카드 분실·도난 신고 (카드사, 분실 일괄신고)",
    "org": "각 카드사 · 여신금융협회",
    "url": null,
    "phone": null,
    "what": "카드나 카드번호·CVC가 노출됐을 때 카드사 분실신고센터에 신고해 사용을 정지할 수 있고, 한 곳에서 여러 카드사 카드를 함께 신고하는 일괄신고 서비스도 있어요.",
    "when_to_use": [
      "financial"
    ],
    "audience": "individual",
    "verified": false,
    "evidence_url": "https://www.korea.kr/news/policyNewsView.do?newsId=148822547",
    "evidence_urls": [
      "https://www.korea.kr/news/policyNewsView.do?newsId=148822547",
      "https://customer.crefia.or.kr/common/forward.xx?url=/customer/guard/guardCreditcardLoss"
    ],
    "evidence_date": null,
    "evidence_note": "확인 필요: 분실 일괄신고 서비스 안내는 과거 정책브리핑 기사(게시 연도 확인 필요)와 여신금융협회 페이지에서만 확인했고, 2025–2026년 날짜가 있는 공식 게시물은 찾지 못함. 자료마다 참여 은행 수가 다름.",
    "verification_method": "search_excerpt_not_current",
    "checked_at": "2026-12-14",
    "caveat": "카드사별 분실신고 번호는 카드 뒷면이나 카드사 공식 앱·홈페이지에서 직접 확인하세요. 분실신고하면 그 카드의 자동이체도 멈춰요."
  }
};
