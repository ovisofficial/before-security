// 위험 신호 자동 점검: 규칙 기반(정규식)입니다. AI 판정이 아니며, "사기다/아니다"를 결정하지 않습니다.
// 붙여넣은 글에서 흔한 사기 수법의 '신호'만 찾아 위치를 표시하고, 최종 판단은 팀장 검토로 넘깁니다.
export const RULES = [
  { id: 'link',    label: '링크·단축 URL', tip: '모르는 링크는 누르지 말고 공식 앱이나 직접 검색으로 확인하세요.',
    re: /\b(?:https?:\/\/|www\.)\S+|\b(?:bit\.ly|me2\.kr|han\.gl|vo\.la|t\.ly|tinyurl\.com|url\.kr|buly\.kr|c11\.kr)\/\S*/gi },
  { id: 'urgent',  label: '서두르게 함', tip: '"오늘까지", "즉시" 같은 말은 생각할 시간을 빼앗는 수법이에요.',
    re: /오늘\s?(?:까지|중)|즉시|긴급|지금\s?바로|당일|마감|정지\s?예정|미납|연체|24시간/g },
  { id: 'imperson', label: '기관·택배·지인 사칭', tip: '기관과 택배사는 문자 링크로 결제나 개인정보를 요구하지 않아요.',
    re: /검찰|경찰청?|금융감독원|금감원|국세청|건강보험|법원|택배|배송|우체국|CJ대한통운|카드사|은행|엄마|아빠|딸|아들/g },
  { id: 'install', label: '앱 설치 요구', tip: '문자로 받은 앱(apk) 설치는 원격 조종·정보 탈취로 이어질 수 있어요.',
    re: /\.apk|앱\s?(?:을\s?)?설치|설치\s?(?:해|하)|원격|팀뷰어|보안\s?앱/gi },
  { id: 'money',   label: '송금·인증번호·개인정보 요구', tip: '인증번호, 계좌·카드 정보, 송금 요청은 어떤 경우에도 먼저 끊고 확인하세요.',
    re: /송금|입금|이체|계좌|인증\s?번호|비밀\s?번호|OTP|문화상품권|기프트\s?카드|상품권|주민(?:등록)?\s?번호|카드\s?번호|폰\s?(?:이|이가)?\s?고장/gi },
];

export function scan(text = '') {
  const hits = [];
  for (const r of RULES) { r.re.lastIndex = 0; let m; while ((m = r.re.exec(text))) { if (!m[0]) { r.re.lastIndex++; continue; } hits.push({ rule: r.id, start: m.index, end: m.index + m[0].length }); } }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const spans = []; let last = -1; for (const x of hits) if (x.start >= last) { spans.push(x); last = x.end; }
  const found = RULES.filter(r => hits.some(x => x.rule === r.id));
  const level = found.length >= 3 ? 3 : found.length >= 1 ? 2 : 1;
  return { spans, found, level };
}
