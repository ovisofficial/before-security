// 모듈(app.js)이나 공용 파일을 불러오지 못하면 빈 화면 대신 안내를 보여 줘요(CSP 'self' 호환, 데이터 없음).
(function () {
  var timer = setTimeout(function () {
    if (window.__beforeMobileBooted) return;
    var main = document.getElementById('main');
    if (!main || main.querySelector('h1')) return;
    var h1 = document.createElement('h1'); h1.textContent = '화면을 불러오지 못했어요';
    var p = document.createElement('p'); p.textContent = '연결 상태를 확인한 뒤 다시 열어 주세요. 계속 안 되면 백업 시연 모드를 써 보세요.';
    var a = document.createElement('a'); a.className = 'btn btn--primary btn--lg btn--block'; a.href = './'; a.textContent = '다시 열기';
    var b = document.createElement('a'); b.className = 'btn btn--quiet btn--block'; b.href = './?backend=mock'; b.textContent = '백업 시연 모드로 열기';
    main.replaceChildren(h1, p, a, b);
  }, 6000);
  window.addEventListener('before-mobile-booted', function () { clearTimeout(timer); });
})();
