/* BEFORE 시연 진입(/start/) — BEFORE Mobile 주소 QR 코드.
   qrcode-generator(전역 'qrcode', ../shared/vendor/qrcode.js)로 모듈 행렬을 받아 SVG를 직접 그린다.
   QR이 가리키는 주소: 이 페이지 기준 '../m/'의 절대 주소(배포 위치가 달라도 동작). */

const target = new URL('../m/', window.location.href);
target.search = '';
target.hash = '';
const url = target.href;

const box = document.getElementById('qr-code');
const urlEl = document.getElementById('qr-url');
const warn = document.getElementById('qr-warn');

const SVG_NS = 'http://www.w3.org/2000/svg';

function renderQr() {
  if (!box) return;
  if (typeof window.qrcode !== 'function') {
    box.replaceChildren();
    const p = document.createElement('p');
    p.className = 'qr__fallback';
    p.textContent = 'QR 코드를 만들지 못했어요. 아래 주소를 휴대폰에 직접 입력해 주세요.';
    box.append(p);
    box.removeAttribute('role');
    box.removeAttribute('aria-label');
    return;
  }
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const size = n + quiet * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', String(size));
  bg.setAttribute('height', String(size));
  bg.setAttribute('fill', '#ffffff');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', 'qr-dark');
  svg.append(bg, path);
  box.replaceChildren(svg);
  box.setAttribute('aria-label', `BEFORE Mobile 주소 QR 코드: ${url}`);
}

function renderUrl() {
  if (urlEl) {
    const a = document.createElement('a');
    a.href = url;
    a.textContent = url;
    urlEl.replaceChildren(a);
  }
  // localhost·사설 주소면 휴대폰에서 열 수 없다는 점을 알려 준다
  const host = target.hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host.endsWith('.local') || target.protocol === 'file:';
  if (warn) warn.hidden = !local;
}

renderUrl();
renderQr();
