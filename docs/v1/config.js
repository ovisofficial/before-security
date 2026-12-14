// =====================================================================
// 주제가 정해지면 바꿀 곳: 이 파일 하나입니다.
// =====================================================================
export const CONFIG = {
  appName: '한번더',
  tagline: '누르기 전에, 같이 한 번 더.',

  // Supabase 프로젝트 정보(대시보드 → Project Settings → API).
  // anon(publishable) 키는 브라우저에 공개되는 키입니다. 데이터는 RLS 정책이 지킵니다.
  // service_role 키는 절대 여기에 넣지 마세요.
  supabaseUrl: 'https://nmfxgbdyqivvatbisadm.supabase.co',
  supabaseAnonKey: 'sb_publishable_-t0Sg1O7i2Qlkg3e-YVc1Q_wL3ZSR7J',

  // 화면에서 쓰는 이름
  itemNoun: '의심 메시지',          // 예: 제보, 위협, 신고, 사건
  teamNoun: '팀',

  // 분류(주제에 맞게 바꾸세요). id는 영문, label은 화면에 보이는 이름
  types: [
    { id: 'sms',      label: '문자(스미싱)' },
    { id: 'messenger', label: '메신저 사칭' },
    { id: 'call',     label: '전화(보이스피싱)' },
    { id: 'other',    label: '이메일·기타' },
  ],

  // 확실도: 정보의 불확실성을 숨기지 않고 표시합니다
  confidences: [
    { id: 'confirmed',  label: '확인됨', hint: '공식 출처나 두 개 이상의 출처로 확인' },
    { id: 'likely',     label: '추정',   hint: '믿을 만하지만 아직 확인 전' },
    { id: 'unverified', label: '미확인', hint: '들은 이야기, 출처 없음' },
  ],
  severities: [
    { id: 3, label: '높음' },
    { id: 2, label: '보통' },
    { id: 1, label: '낮음' },
  ],
  statuses: [
    { id: 'new',      label: '확인 요청' },
    { id: 'review',   label: '검토 중' },
    { id: 'resolved', label: '안내 완료' },
  ],

  // 정보가 오래되었다고 표시할 기준(일)
  staleAfterDays: 30,
};
