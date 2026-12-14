/* BEFORE 웹사이트 — 가장 먼저 실행되는 작은 스크립트(일반 스크립트, <head>에서 동기 로드).
   1) 예전 한번더 v1 초대 링크 호환: '/?join=CODE' → './v1/?join=CODE' 로 즉시 이동.
      코드에는 영문·숫자·하이픈만 남기고(최대 64자) URL 인코딩해서 넘긴다.
   2) 자바스크립트가 켜져 있음을 표시(html.js) — 등장 모션과 화면 캡처 대체 표시에 사용.
   CSP(script-src 'self')를 지키기 위해 인라인 스크립트 대신 이 파일을 쓴다. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  try {
    var params = new URLSearchParams(window.location.search);
    if (!params.has('join')) return;
    var code = String(params.get('join') || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 64);
    var target = './v1/' + (code ? '?join=' + encodeURIComponent(code) : '');
    root.classList.add('is-redirecting');
    window.location.replace(target);
  } catch (e) {
    /* URLSearchParams가 없는 아주 오래된 브라우저: 소개 페이지를 그대로 보여 준다 */
  }
})();
