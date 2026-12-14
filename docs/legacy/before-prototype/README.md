# BEFORE 프로토타입 (보존용 스냅샷)

이전에 만든 단일 HTML 프로토타입을 **바꾸지 않고 그대로** 보관한 것입니다(규칙 0.9 "이전 버전 보존").
현재 제품은 `apps/mobile`, `apps/command`, `shared/`입니다. 이 파일은 참고용이며 새 화면에서 불러오지 않습니다.

- `index.html` — 원본 그대로(539줄, sha256 `d5411ff9e524456b…`).

## 현재 제품과 다른 점(그대로 두었음)

- 외부 CDN을 씁니다: Google Fonts(Space Grotesk, Noto Sans KR), `cdn.jsdelivr.net`의 tesseract.js 5.1.1(실행 중에 OCR 모델을 내려받음). 현재 제품은 외부 CDN 없이 `shared/vendor/`만 씁니다.
- 인라인 `<script>`·`<style>`, 북마클릿, 화면 공유(`getDisplayMedia`)를 씁니다. 현재 제품의 CSP(`default-src 'self'`)에서는 동작하지 않습니다.
- 예시 링크는 모두 `*.example` 가상 주소입니다.

## 이식한 규칙

`shared/engine.js`에 아래 규칙을 옮겼고, 해당 위치에 `ported from legacy/before-prototype` 주석을 남겼습니다.

- 로그인 승인 반복 요청(MFA 피로) 신호
- 회원가입 동의: 선택 항목이 미리 체크되었거나 '전체 동의'에 묶인 경우
- 가짜 닫기 버튼(광고·팝업의 X 모양 유도)
- 음성 읽기(`shared/ui.js`의 `speak()`)
